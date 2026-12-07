/**
 * ============================================================================
 * FAIR SCHEDULER -- aging, in two interchangeable forms.
 * ============================================================================
 * The starvation problem described by the user ("a low-priority complaint
 * gets permanently buried under newer high-priority ones") is, structurally,
 * the exact problem CPU process schedulers solve, and also exactly what the
 * paper's own aging term targets. This module implements BOTH the paper's
 * formula and this codebase's own earlier, stronger-guarantee departure from
 * it, selected via hazardClassConfig.AGING_MODE ('bounded' | 'unbounded_debt',
 * default 'bounded' -- matches the paper).
 *
 * 'bounded' (default, the paper's formula):
 *
 *   P = Pbar + (1 - Pbar) * ALPHA_MAX * (1 - e^-elapsedDays/tauDays)
 *
 * Pbar is the complaint's blended score before aging (dynamicBaseScore --
 * the AHP-weighted blend of image evidence, projected severity, facility
 * proximity, text urgency and community votes; hazardClassConfig.
 * DYNAMIC_SIGNAL_WEIGHTS). ALPHA_MAX=0.5 caps how much aging can raise a
 * score by waiting alone: at most half the remaining distance to a perfect
 * score, regardless of how long a complaint waits. elapsedDays counts from
 * the complaint's first report, and resets only when an officer (not a
 * citizen, and not a repeat photo or vote) changes its status -- see
 * recomputeJob.js's getAgingAnchorIso, which resolves this from
 * complaint_updates before calling computeNeglectDebt below.
 *
 * As the paper itself states, this is a real limitation: under sustained
 * high load a low-severity complaint can be mathematically incapable of
 * ever reaching the top, no matter how long it waits ("aging by itself can
 * never push a minor complaint above a serious one"). Kept as the default
 * so this engine's output matches the paper's documented model.
 *
 * 'unbounded_debt' (opt-in): lets neglect debt grow UNBOUNDED and LINEARLY
 * in elapsed time instead, normalized per hazard class so that debt reaches
 * exactly 1.0 after `tauDays` days (hazardClassConfig.CLASS_CONSTANTS):
 *
 *   debt(t) = elapsedDays / tauDays
 *   rank    = clamp01(dynamicBaseScore + DEBT_WEIGHT * debt(t))
 *
 * PROOF SKETCH (no-indefinite-starvation guarantee, 'unbounded_debt' only):
 * Every other signal feeding `dynamicBaseScore` is itself bounded to [0,1].
 * So for ANY complaint i with DEBT_WEIGHT = 1.0, once elapsedDays_i >=
 * tauDays_i, debt_i >= 1.0, which makes rank_i = 1.0 (the clamp), which is
 * >= rank_j for every complaint j that has not *also* reached its own debt
 * ceiling. In other words: no complaint of hazard class C can be neglected
 * for more than tauDays_C without being guaranteed to reach the very top of
 * the queue, regardless of how many higher-scoring complaints arrive in the
 * meantime. That is a finite, provable worst-case wait bound -- the thing
 * the bounded formula above cannot claim, at the cost of no longer matching
 * the paper. See __tests__/fairScheduler.test.js for this property
 * demonstrated against an adversarial stream of high-scoring arrivals.
 *
 * (Ties at the 1.0 ceiling, which only arise after very sustained neglect
 * under 'unbounded_debt', fall back to admin routes' existing secondary
 * sort by created_at -- see routes/adminEnhanced.js -- which already favors
 * the older complaint, the correct tie-break for a debt-based scheduler.)
 * ============================================================================
 */

const { CLASS_CONSTANTS, DEBT_WEIGHT, AGING_MODE, ALPHA_MAX } = require('./hazardClassConfig');

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function clamp01(v) {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function elapsedDays(sinceIso, nowMs = Date.now()) {
  const sinceMs = new Date(sinceIso).getTime();
  if (!Number.isFinite(sinceMs)) return 0;
  return Math.max(0, (nowMs - sinceMs) / MS_PER_DAY);
}

/**
 * Raw aging inputs for a complaint: elapsed days since its aging anchor
 * (first report, or the last officer status change -- see
 * recomputeJob.js's getAgingAnchorIso) and its class's tauDays. Also
 * returns the 'unbounded_debt' mode's `debt` value (elapsedDays/tauDays) as
 * an always-available auxiliary figure -- useful for the admin UI's
 * "neglect debt" display and for tests, even when AGING_MODE is 'bounded'
 * and this value isn't what drives the score.
 */
function computeNeglectDebt({ sinceIso, hazardClass, nowMs }) {
  const tauDays = CLASS_CONSTANTS[hazardClass]?.tauDays ?? CLASS_CONSTANTS.chronic.tauDays;
  const days = elapsedDays(sinceIso, nowMs);
  return { debt: days / tauDays, elapsedDays: days, tauDays };
}

/**
 * The paper's bounded aging formula. Never raises baseScore by more than
 * (1 - baseScore) * alphaMax, however large elapsedDays gets.
 */
function boundedAgingScore({ baseScore, elapsedDays: days, tauDays, alphaMax = ALPHA_MAX }) {
  const pBar = clamp01(baseScore);
  const agingFactor = 1 - Math.exp(-Math.max(0, days) / Math.max(1e-9, tauDays));
  return clamp01(pBar + (1 - pBar) * alphaMax * agingFactor);
}

/**
 * Final rank used to overwrite complaints.priority_score for complaints
 * still in the dynamic engine's queue. Clamped to [0,1] to respect both the
 * existing numeric(3,2) column and the admin UI's existing "0-1 score"
 * convention. Branches on agingMode (default hazardClassConfig.AGING_MODE,
 * overridable per call -- see __tests__/fairScheduler.test.js for the
 * 'unbounded_debt' no-starvation property test).
 */
function computeRankScore({ dynamicBaseScore, debt, elapsedDays: days, tauDays, debtWeight = DEBT_WEIGHT, agingMode = AGING_MODE }) {
  const base = clamp01(dynamicBaseScore);
  if (agingMode === 'unbounded_debt') {
    return clamp01(base + debtWeight * Math.max(0, debt));
  }
  return boundedAgingScore({ baseScore: base, elapsedDays: days, tauDays });
}

/**
 * The number of days after which a complaint of this hazard class is
 * guaranteed to reach rank 1.0 (the top of the queue) regardless of its own
 * severity score -- the quotable "no indefinite starvation" bound. Only a
 * real guarantee under AGING_MODE = 'unbounded_debt'; under 'bounded' (the
 * default), a complaint can approach but never actually reach 1.0 through
 * aging alone unless its pre-aging score already was 1.0 -- see module doc.
 */
function guaranteedTopRankAfterDays(hazardClass, debtWeight = DEBT_WEIGHT) {
  const tauDays = CLASS_CONSTANTS[hazardClass]?.tauDays ?? CLASS_CONSTANTS.chronic.tauDays;
  return tauDays / debtWeight;
}

module.exports = {
  elapsedDays,
  computeNeglectDebt,
  boundedAgingScore,
  computeRankScore,
  guaranteedTopRankAfterDays,
  clamp01,
};
