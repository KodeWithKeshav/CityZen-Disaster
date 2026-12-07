/**
 * Orchestrates the time-aware priority engine: for every complaint still in
 * the pre-action queue (hazardClassConfig.DYNAMIC_QUEUE_STATUSES), advances
 * its trend filter with any new measurements (trendFilter.js +
 * severityIndex.js, rain-adjusted via weatherPrior.js), blends that
 * forecast with the complaint's existing static signals (priority_breakdown,
 * computed once at submission by LocationPriorityService -- reused here,
 * not recomputed, since infrastructure proximity/text emotion don't change
 * over time), and produces a final rank via fairScheduler.js's aging
 * (bounded, matching the paper, by default -- see hazardClassConfig.AGING_MODE).
 *
 * Writes straight into the EXISTING priority_score / priority_breakdown
 * columns, so routes/adminComplaints.js and routes/adminEnhanced.js (both
 * already `.order('priority_score', ...)`) start reflecting dynamic
 * re-ranking with zero changes on their end.
 */

const cron = require('node-cron');
const { supabase } = require('../../config/supabase');
const priorityConfig = require('../priorityConfig');
const {
  getHazardClass,
  HAZARD_CLASSES,
  CLASS_CONSTANTS,
  CRITICAL_SEVERITY_THRESHOLD,
  FORECAST_HORIZON_DAYS,
  FORECAST_UCB_KAPPA,
  DYNAMIC_SIGNAL_WEIGHTS,
  AGING_MODE,
  DYNAMIC_QUEUE_STATUSES,
} = require('./hazardClassConfig');
const severityIndex = require('./severityIndex');
const trendFilter = require('./trendFilter');
const measurementGate = require('./measurementGate');
const { getWeatherAdjustedGrowthRate } = require('./weatherPrior');
const fairScheduler = require('./fairScheduler');

const RECOMPUTE_INTERVAL_MINUTES = Math.max(1, Number(process.env.DYNAMIC_PRIORITY_INTERVAL_MIN) || 15);

/**
 * Resolves the aging anchor timestamp for fairScheduler.js's bounded aging
 * formula: the complaint's first report (created_at), UNLESS an officer has
 * since recorded a real status transition for it in complaint_updates
 * (old_status != new_status, by a user whose user_type is 'admin') -- in
 * which case aging restarts from that transition's timestamp, per the
 * "resets only when an officer changes the status" requirement.
 *
 * Deliberately excludes:
 *  - the initial-submission logging row (routes/complaints.js's /submit --
 *    old_status is null, not a transition at all)
 *  - a citizen's own actions, e.g. reopening a resolved complaint
 *    (routes/complaints.js's /reopen -- old_status is set, but
 *    updated_by_id is the citizen, not an admin)
 *  - the feedback fallback row (routes/feedback.js -- old_status equals
 *    new_status when the dedicated feedback table/RPC is unavailable, so
 *    it's filtered out as "not a real transition" before the actor check
 *    even runs)
 *
 * Repeat photos and votes never write to complaint_updates at all, so they
 * can't reset this by construction. Falls back to complaint.created_at on
 * any lookup failure or when no qualifying transition exists yet.
 */
async function getAgingAnchorIso(complaint) {
  const { data: rows, error } = await supabase
    .from('complaint_updates')
    .select('updated_by_id, old_status, new_status, created_at')
    .eq('complaint_id', complaint.id)
    .not('old_status', 'is', null)
    .order('created_at', { ascending: false })
    .limit(10);

  if (error) {
    console.error(`⚠️ complaint_updates lookup for aging anchor failed for ${complaint.id} (falling back to created_at):`, error.message);
  }
  if (error || !rows || rows.length === 0) return complaint.created_at;

  const transitions = rows.filter((r) => r.old_status !== r.new_status && r.updated_by_id);
  if (transitions.length === 0) return complaint.created_at;

  const actorIds = [...new Set(transitions.map((r) => r.updated_by_id))];
  const { data: actors, error: actorsError } = await supabase
    .from('users')
    .select('id, user_type')
    .in('id', actorIds);

  if (actorsError || !actors) return complaint.created_at;

  const adminIds = new Set(actors.filter((u) => u.user_type === 'admin').map((u) => u.id));
  const officerTransition = transitions.find((r) => adminIds.has(r.updated_by_id));
  return officerTransition ? officerTransition.created_at : complaint.created_at;
}

function voteScoreFromCount(voteCount) {
  const v = Number(voteCount);
  if (!Number.isFinite(v) || v <= 0) return 0;
  // Same saturating curve as LocationPriorityService.calculateComprehensivePriority
  // (kept identical so the dynamic engine's vote signal doesn't silently
  // diverge from the static one it's extending).
  return Math.min(1, 1 - Math.exp(-v / 5));
}

/**
 * Advances (or initializes) a growing-class complaint's trend filter with
 * any measurements recorded since the last tick, then forecasts forward to
 * FORECAST_HORIZON_DAYS. See trendFilter.js for the filter itself.
 */
async function computeGrowingForecast({ complaint, hazardClass, dynamicState, nowMs }) {
  const classConfig = CLASS_CONSTANTS[hazardClass];
  // Nudge one second before created_at on the very first tick so a
  // measurement recorded in the same instant as the complaint's creation
  // (the initial-submission geometry read) is never excluded by a
  // strict-greater-than comparison.
  const since = complaint.dynamic_priority_computed_at
    || new Date(new Date(complaint.created_at).getTime() - 1000).toISOString();

  const { data: newMeasurements, error } = await supabase
    .from('hazard_measurements')
    .select('id, severity_x, trust_rho, measured_at')
    .eq('complaint_id', complaint.id)
    .gt('measured_at', since)
    .order('measured_at', { ascending: true });

  if (error) {
    console.error(`⚠️ hazard_measurements fetch failed for ${complaint.id} (continuing with no new readings):`, error.message);
  }

  let state = dynamicState;
  let lastTimeIso = complaint.dynamic_priority_computed_at || complaint.created_at;

  if (!state) {
    const measurements = newMeasurements || [];
    const seedSeverity = measurements.length > 0
      ? Number(measurements[0].severity_x)
      : priorityConfig.getFallbackPriorityScore(complaint.category);

    const { adjustedRatePerDay } = await getWeatherAdjustedGrowthRate({
      hazardClass,
      baseGrowthRatePerDay: classConfig.priorGrowthRatePerDay,
      latitude: Number(complaint.location_latitude),
      longitude: Number(complaint.location_longitude),
    });

    state = trendFilter.initState(seedSeverity, adjustedRatePerDay);
    lastTimeIso = complaint.created_at;
  }

  // Innovation gating (measurementGate.js): a reading wildly inconsistent
  // with the trend so far is held out of the filter instead of blindly
  // fused -- most often the result of the duplicate matcher
  // (duplicateComplaintService.js) merging two distinct nearby hazards
  // despite its position/hash checks. Still recorded in hazard_measurements
  // (nothing here deletes or edits that row); just not trusted for the
  // forecast, and the complaint gets flagged for review (see
  // recomputeAndPersistOne).
  const gatedMeasurements = [];
  for (const m of (newMeasurements || [])) {
    const deltaDays = fairScheduler.elapsedDays(lastTimeIso, new Date(m.measured_at).getTime());
    state = trendFilter.predict(state, deltaDays);

    const applied = measurementGate.applyMeasurement({
      state, hazardClass, measuredSeverityX: Number(m.severity_x), trustRho: Number(m.trust_rho),
    });
    state = applied.state;
    if (applied.gated) {
      gatedMeasurements.push({
        measurementId: m.id,
        measuredAt: m.measured_at,
        standardizedInnovation: applied.standardized,
        reason: applied.reason,
      });
    }
    lastTimeIso = m.measured_at;
  }

  const finalDeltaDays = fairScheduler.elapsedDays(lastTimeIso, nowMs);
  state = trendFilter.predict(state, finalDeltaDays);

  const { expectedSeverity, upperBoundSeverity } = trendFilter.forecastUpperBound(
    state, FORECAST_HORIZON_DAYS, FORECAST_UCB_KAPPA
  );
  const daysToCritical = trendFilter.daysToCritical(state, CRITICAL_SEVERITY_THRESHOLD);

  return { expectedSeverity, upperBoundSeverity, daysToCritical, state, gatedMeasurements };
}

/**
 * Pure-ish core (one Supabase read for new measurements) -- exported
 * separately from the batch/persist wrapper below so tests can exercise the
 * blending logic without touching the database for every signal.
 */
async function recomputeComplaint(complaint, nowMs = Date.now()) {
  const category = complaint.category;
  const hazardClass = getHazardClass(category);
  const breakdown = complaint.priority_breakdown || {};

  const latestImageEvidence = Number(breakdown.imageValidationScore) || 0;
  const facilityProximity = Number(breakdown.infrastructureScore) || 0;
  const textUrgency = Number(breakdown.emotionScore) || 0;
  const communityVotes = voteScoreFromCount(complaint.vote_count);

  let severityForecast;
  let dynamicState = complaint.dynamic_state || null;
  let gatedMeasurements = [];

  if (hazardClass === HAZARD_CLASSES.GROWING_MEASURABLE || hazardClass === HAZARD_CLASSES.GROWING_TIME) {
    severityForecast = await computeGrowingForecast({ complaint, hazardClass, dynamicState, nowMs });
    dynamicState = severityForecast.state;
    gatedMeasurements = severityForecast.gatedMeasurements || [];
  } else if (hazardClass === HAZARD_CLASSES.CHRONIC) {
    const ageDays = fairScheduler.elapsedDays(complaint.created_at, nowMs);
    const baseSeverity = priorityConfig.getFallbackPriorityScore(category);
    const x = severityIndex.chronicSeverity(baseSeverity, ageDays);
    severityForecast = { expectedSeverity: x, upperBoundSeverity: x, daysToCritical: null };
  } else {
    // TRANSIENT
    const ageDays = fairScheduler.elapsedDays(complaint.updated_at || complaint.created_at, nowMs);
    const baseSeverity = priorityConfig.getFallbackPriorityScore(category);
    const x = severityIndex.transientSeverity(baseSeverity, ageDays);
    severityForecast = { expectedSeverity: x, upperBoundSeverity: x, daysToCritical: null };
  }

  const W = DYNAMIC_SIGNAL_WEIGHTS;
  const dynamicBaseScore =
    latestImageEvidence * W.latestImageEvidence +
    severityForecast.upperBoundSeverity * W.projectedSeverity +
    facilityProximity * W.facilityProximity +
    textUrgency * W.textUrgency +
    communityVotes * W.communityVotes;

  const agingAnchorIso = await getAgingAnchorIso(complaint);
  const { debt, elapsedDays: debtElapsedDays, tauDays } = fairScheduler.computeNeglectDebt({
    sinceIso: agingAnchorIso,
    hazardClass,
    nowMs,
  });
  const rankScore = fairScheduler.computeRankScore({
    dynamicBaseScore, debt, elapsedDays: debtElapsedDays, tauDays,
  });

  return {
    rankScore,
    dynamicState,
    dynamicBreakdown: {
      hazardClass,
      signals: {
        latestImageEvidence,
        projectedSeverity: severityForecast.upperBoundSeverity,
        facilityProximity,
        textUrgency,
        communityVotes,
      },
      weights: W,
      dynamicBaseScore,
      agingMode: AGING_MODE,
      neglectDebt: debt,
      debtElapsedDays,
      tauDays,
      forecast: {
        expectedSeverity: severityForecast.expectedSeverity,
        daysToCritical: severityForecast.daysToCritical,
      },
      gatedMeasurements,
      computedAt: new Date(nowMs).toISOString(),
    },
  };
}

async function recomputeAndPersistOne(complaint, nowMs = Date.now()) {
  const { rankScore, dynamicState, dynamicBreakdown } = await recomputeComplaint(complaint, nowMs);

  const oldScore = Number(complaint.priority_score) || 0;
  const oldBand = priorityConfig.getPriorityLevel(oldScore);
  const newBand = priorityConfig.getPriorityLevel(rankScore);

  const newBreakdown = {
    ...(complaint.priority_breakdown || {}),
    dynamic: dynamicBreakdown,
  };

  // A gated (statistically inconsistent) measurement this tick is grounds
  // to flag the complaint for a human to look at -- most often because the
  // duplicate matcher merged two distinct hazards (duplicateComplaintService.js)
  // despite its position/hash checks. flagged_for_review is already in
  // DYNAMIC_QUEUE_STATUSES, so the complaint keeps getting recomputed, not
  // removed from the queue -- an admin clearing the flag (e.g. by moving it
  // to under_review/resolved) is what actually takes it out.
  const gatedMeasurements = dynamicBreakdown.gatedMeasurements || [];
  const shouldFlagForReview = gatedMeasurements.length > 0 && complaint.status !== 'flagged_for_review';

  const { error: updateError } = await supabase
    .from('complaints')
    .update({
      priority_score: Math.round(rankScore * 100) / 100,
      priority_breakdown: newBreakdown,
      dynamic_state: dynamicState,
      dynamic_priority_computed_at: new Date(nowMs).toISOString(),
      ...(shouldFlagForReview ? { status: 'flagged_for_review' } : {}),
    })
    .eq('id', complaint.id);

  if (updateError) {
    throw new Error(`persist failed: ${updateError.message}`);
  }

  if (oldBand !== newBand || gatedMeasurements.length > 0) {
    const { error: historyError } = await supabase
      .from('priority_history')
      .insert([{
        complaint_id: complaint.id,
        old_score: oldScore,
        new_score: rankScore,
        old_band: oldBand,
        new_band: newBand,
        reason: gatedMeasurements.length > 0
          ? gatedMeasurements[0].reason // 'severity_outlier' | 'severity_drop_outlier'
          : (dynamicBreakdown.neglectDebt >= 1 ? 'neglect_debt_ceiling' : 'forecast_or_evidence_update'),
        dynamic_breakdown: dynamicBreakdown,
      }]);
    if (historyError) {
      console.error(`⚠️ priority_history insert failed for ${complaint.id} (continuing; run database/create_priority_history_table.sql?):`, historyError.message);
    }
  }

  return { rankScore, oldBand, newBand, dynamicBreakdown, flaggedForReview: shouldFlagForReview };
}

async function recomputeAllOpenComplaints() {
  const nowMs = Date.now();
  const { data: complaints, error } = await supabase
    .from('complaints')
    .select('id, category, status, created_at, updated_at, vote_count, location_latitude, location_longitude, priority_score, priority_breakdown, dynamic_state, dynamic_priority_computed_at')
    .in('status', DYNAMIC_QUEUE_STATUSES);

  if (error) {
    console.error('❌ Dynamic priority recompute: failed to fetch open complaints:', error.message);
    return { processed: 0, errors: 1 };
  }
  if (!complaints || complaints.length === 0) {
    return { processed: 0, errors: 0 };
  }

  let processed = 0;
  let errors = 0;
  for (const complaint of complaints) {
    try {
      await recomputeAndPersistOne(complaint, nowMs);
      processed++;
    } catch (err) {
      errors++;
      console.error(`❌ Dynamic priority recompute failed for complaint ${complaint.id}:`, err.message);
    }
  }
  console.log(`✅ Dynamic priority recompute tick: ${processed} updated, ${errors} errors`);
  return { processed, errors };
}

let scheduledTask = null;

function startDynamicPriorityScheduler() {
  if (scheduledTask) return scheduledTask;
  const cronExpr = `*/${RECOMPUTE_INTERVAL_MINUTES} * * * *`;
  scheduledTask = cron.schedule(cronExpr, () => {
    recomputeAllOpenComplaints().catch((err) => console.error('❌ Dynamic priority scheduler tick failed:', err.message));
  });
  console.log(`🕒 Dynamic priority recompute scheduled every ${RECOMPUTE_INTERVAL_MINUTES} minute(s)`);
  return scheduledTask;
}

module.exports = {
  recomputeComplaint,
  recomputeAndPersistOne,
  recomputeAllOpenComplaints,
  startDynamicPriorityScheduler,
  voteScoreFromCount,
  getAgingAnchorIso,
  RECOMPUTE_INTERVAL_MINUTES,
};
