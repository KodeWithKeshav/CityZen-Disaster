/**
 * Incident API -- consolidated real-world damage events (see
 * services/disaster/incidentConsolidation.js). This is the "geospatial
 * damage intelligence" surface the research proposal calls for (section 8.D):
 * a ranked, explainable, map-able view built from many observations.
 */

const express = require('express');
const router = express.Router();

const { authorizeUserType } = require('../../middleware/auth');
const { computePriority } = require('../../services/disaster/priorityEngine');
const { isWithinExpectedBand } = require('../../services/disaster/floodEnvironment/floodRetentionConfig');
const { computeMultiHazardIntelligence } = require('../../services/disaster/multiHazard/multiHazardOrchestrator');

function getSupabase(req) {
  return req.app.get('supabase');
}

/**
 * GET / - filterable incident list (status / hazard type / priority tier /
 * bounding box) for the map and priority-queue views.
 */
router.get('/', async (req, res) => {
  try {
    const supabase = getSupabase(req);
    const { status, hazardTypeCode, priorityTier, minLat, maxLat, minLon, maxLon, limit = 200 } = req.query;

    let query = supabase.from('incidents').select('*').order('priority_score', { ascending: false }).limit(Number(limit));
    if (status) query = query.eq('status', status);
    if (hazardTypeCode) query = query.eq('hazard_type_code', hazardTypeCode);
    if (priorityTier) query = query.eq('priority_tier', priorityTier);
    if (minLat) query = query.gte('centroid_latitude', Number(minLat));
    if (maxLat) query = query.lte('centroid_latitude', Number(maxLat));
    if (minLon) query = query.gte('centroid_longitude', Number(minLon));
    if (maxLon) query = query.lte('centroid_longitude', Number(maxLon));

    const { data, error } = await query;
    if (error) throw error;
    res.json({ success: true, incidents: data });
  } catch (error) {
    console.error('❌ GET /incidents error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to list incidents', error: error.message });
  }
});

/**
 * GET /:id - full incident dossier: the incident row, every linked
 * observation (each retaining its own evidence, per the proposal's
 * observation/incident distinction), the evidence log, and the priority
 * band-change history.
 */
router.get('/:id', async (req, res) => {
  try {
    const supabase = getSupabase(req);
    const { id } = req.params;

    const [{ data: incident, error: incErr }, { data: observations, error: obsErr }, { data: evidenceLog, error: evErr }, { data: history, error: histErr }, { data: corroboration, error: corrErr }] =
      await Promise.all([
        supabase.from('incidents').select('*').eq('id', id).single(),
        supabase.from('observations').select('*').eq('incident_id', id).order('created_at', { ascending: true }),
        supabase.from('incident_evidence_log').select('*').eq('incident_id', id).order('measured_at', { ascending: true }),
        supabase.from('priority_history').select('*').eq('incident_id', id).order('changed_at', { ascending: false }),
        supabase.from('external_corroboration').select('*').eq('incident_id', id).order('created_at', { ascending: false }),
      ]);

    if (incErr || !incident) return res.status(404).json({ success: false, message: 'Incident not found' });
    if (obsErr) throw obsErr;
    if (evErr) throw evErr;

    res.json({
      success: true,
      incident,
      observations: observations || [],
      evidenceLog: evidenceLog || [],
      priorityHistory: histErr ? [] : history || [],
      externalCorroboration: corrErr ? [] : corroboration || [],
    });
  } catch (error) {
    console.error('❌ GET /incidents/:id error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to load incident', error: error.message });
  }
});

/**
 * PATCH /:id - authorised reviewer actions: status/response assignment,
 * resolution notes, and the population-impact manual override (see
 * services/disaster/populationImpact.js). Admin/responder only.
 */
router.patch('/:id', authorizeUserType(['admin', 'responder']), async (req, res) => {
  try {
    const supabase = getSupabase(req);
    const { id } = req.params;
    const { status, assignedAgencyId, responseStatus, resolutionNotes, populationImpactEstimate } = req.body || {};

    const updates = { updated_at: new Date().toISOString() };
    if (status) updates.status = status;
    if (assignedAgencyId !== undefined) updates.assigned_agency_id = assignedAgencyId;
    if (responseStatus !== undefined) updates.response_status = responseStatus;
    if (resolutionNotes !== undefined) updates.resolution_notes = resolutionNotes;
    if (status === 'resolved') updates.resolved_at = new Date().toISOString();
    if (Number.isFinite(Number(populationImpactEstimate))) {
      updates.population_impact_estimate = Number(populationImpactEstimate);
      updates.population_impact_manual_override = true;
    }

    const { data: updated, error: updateErr } = await supabase.from('incidents').update(updates).eq('id', id).select().single();
    if (updateErr) throw updateErr;

    // A manual population override or a status change can change priority
    // -- recompute immediately so the dashboard reflects it without waiting
    // for the next observation.
    const { data: latestObservation } = await supabase
      .from('observations')
      .select('*')
      .eq('incident_id', id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data: evidenceLog } = await supabase
      .from('incident_evidence_log')
      .select('*')
      .eq('incident_id', id)
      .order('measured_at', { ascending: true });

    const priorityResult = await computePriority(updated, latestObservation, evidenceLog || []);
    const previousTier = updated.priority_tier;

    const { data: rescored, error: rescoreErr } = await supabase
      .from('incidents')
      .update({
        priority_score: priorityResult.priorityScore,
        priority_tier: priorityResult.priorityTier,
        priority_breakdown: priorityResult.breakdown,
        population_impact_basis: priorityResult.breakdown.dimensions.populationImpact.basis,
      })
      .eq('id', id)
      .select()
      .single();
    if (rescoreErr) throw rescoreErr;

    if (previousTier !== priorityResult.priorityTier) {
      await supabase.from('priority_history').insert({
        incident_id: id,
        old_score: updated.priority_score,
        new_score: priorityResult.priorityScore,
        old_tier: previousTier,
        new_tier: priorityResult.priorityTier,
        reason: 'reviewer update (status/assignment/population estimate)',
        breakdown: priorityResult.breakdown,
      });
    }

    // Retention Index validation loop: the incident just closed and had a
    // predicted retention tier, so log the actual observed drain time
    // against that tier's documented expected band (floodRetentionConfig.
    // EXPECTED_DRAIN_HOURS) -- see routes/disaster/floodIntelligence.js's
    // GET /validation for the aggregate accuracy this feeds. Best-effort,
    // never blocks the status update.
    if (status === 'resolved' && rescored.retention_tier && rescored.first_observed_at && rescored.resolved_at) {
      try {
        const actualDrainHours = (new Date(rescored.resolved_at) - new Date(rescored.first_observed_at)) / (1000 * 60 * 60);
        const withinBand = isWithinExpectedBand(rescored.retention_tier, actualDrainHours);
        if (withinBand !== null) {
          await supabase.from('retention_validation_log').insert({
            incident_id: id,
            predicted_tier: rescored.retention_tier,
            predicted_index: rescored.retention_index,
            actual_drain_hours: actualDrainHours,
            within_expected_band: withinBand,
          });
        }
      } catch (validationErr) {
        console.warn('⚠️ Failed to log retention validation row (continuing):', validationErr.message);
      }
    }

    res.json({ success: true, incident: rescored });
  } catch (error) {
    console.error('❌ PATCH /incidents/:id error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to update incident', error: error.message });
  }
});

/**
 * POST /:id/recompute - manual priority recompute trigger (e.g. after an
 * external_corroboration row is added, or facility data might have changed).
 */
router.post('/:id/recompute', authorizeUserType(['admin', 'responder']), async (req, res) => {
  try {
    const supabase = getSupabase(req);
    const { id } = req.params;

    const { data: incident, error: incErr } = await supabase.from('incidents').select('*').eq('id', id).single();
    if (incErr || !incident) return res.status(404).json({ success: false, message: 'Incident not found' });

    const { data: latestObservation } = await supabase
      .from('observations')
      .select('*')
      .eq('incident_id', id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data: evidenceLog } = await supabase
      .from('incident_evidence_log')
      .select('*')
      .eq('incident_id', id)
      .order('measured_at', { ascending: true });

    // Refresh multi-hazard intelligence first so computePriority can use the
    // latest routed OSM road-network isolation score when available.
    let multiHazard = null;
    try {
      multiHazard = await computeMultiHazardIntelligence(incident, {
        supabase,
        geometry: latestObservation?.verification_result?.geometry || null,
      });
    } catch (mhErr) {
      console.warn('⚠️ Multi-hazard recompute failed (continuing with existing):', mhErr.message);
    }

    const incidentForPriority = multiHazard
      ? { ...incident, network_isolation_intel: multiHazard.networkIsolation }
      : incident;
    const priorityResult = await computePriority(incidentForPriority, latestObservation, evidenceLog || []);

    const updatePayload = {
      priority_score: priorityResult.priorityScore,
      priority_tier: priorityResult.priorityTier,
      priority_breakdown: priorityResult.breakdown,
      accessibility_isolation_score: priorityResult.breakdown.dimensions.accessibilityIsolation.available
        ? priorityResult.breakdown.dimensions.accessibilityIsolation.value
        : null,
      accessibility_basis: priorityResult.breakdown.dimensions.accessibilityIsolation.basis,
    };
    if (multiHazard) {
      updatePayload.network_isolation_intel = multiHazard.networkIsolation;
      updatePayload.seismic_risk_intel = multiHazard.seismicRisk;
      updatePayload.landslide_washout_intel = multiHazard.landslideWashout;
      updatePayload.compound_cascades = multiHazard.compoundCascades;
      updatePayload.multi_hazard_intel_computed_at = multiHazard.computedAt;
    }

    const { data: updated, error: updateErr } = await supabase
      .from('incidents')
      .update(updatePayload)
      .eq('id', id)
      .select()
      .single();
    if (updateErr) throw updateErr;

    res.json({ success: true, incident: updated, priority: priorityResult, multiHazard });
  } catch (error) {
    console.error('❌ POST /incidents/:id/recompute error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to recompute priority', error: error.message });
  }
});

module.exports = router;
