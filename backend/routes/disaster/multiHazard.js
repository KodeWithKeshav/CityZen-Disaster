/**
 * Multi-Hazard Intelligence API (`/api/disaster/intel`)
 *
 * Exposes the 5 multi-hazard novelty capabilities to both the Web Situation
 * Room / Citizen UI and the Expo Mobile app:
 *  - GET  /dark-zones            -- Feature #1: Information Dark-Zone Detector
 *  - GET  /corridors             -- Feature #2: Network-wide compound road cut-sets & detours
 *  - GET  /summary               -- Situation Room aggregate strip (cascades, cut-sets, seismic, slope/washout, dark zones)
 *  - POST /incidents/:id/analyze -- On-demand multi-hazard refresh for a single incident
 */

const express = require('express');
const router = express.Router();

const { authorizeUserType } = require('../../middleware/auth');
const { detectInformationDarkZones } = require('../../services/disaster/multiHazard/darkZoneDetector');
const { computeMultiHazardIntelligence } = require('../../services/disaster/multiHazard/multiHazardOrchestrator');
const { computeRoadNetworkIsolation, ROUTE_BLOCKING_HAZARDS } = require('../../services/disaster/multiHazard/roadNetworkIsolation');
const { computeFloodRetentionIndex } = require('../../services/disaster/floodEnvironment/floodRetentionIndex');

function getSupabase(req) {
  return req.app.get('supabase');
}

/**
 * GET /dark-zones
 * Feature #1: Information Dark-Zone scan across active physical alerts and
 * vulnerable watch points vs recent citizen observations.
 */
router.get('/dark-zones', async (req, res) => {
  try {
    const supabase = getSupabase(req);
    const result = await detectInformationDarkZones(supabase);
    res.json({ success: true, ...result });
  } catch (error) {
    console.error('❌ GET /intel/dark-zones error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to scan dark zones', error: error.message });
  }
});

/**
 * GET /corridors
 * Feature #2: Active route-blocking incidents ranked by real OSM road-network
 * ambulance detour minutes & compound multi-incident cut-set risk.
 */
router.get('/corridors', async (req, res) => {
  try {
    const supabase = getSupabase(req);
    const { data: openIncidents, error } = await supabase
      .from('incidents')
      .select('id, hazard_type_code, centroid_latitude, centroid_longitude, status, priority_tier, priority_score, network_isolation_intel, last_observed_at')
      .neq('status', 'resolved')
      .in('hazard_type_code', Array.from(ROUTE_BLOCKING_HAZARDS))
      .order('priority_score', { ascending: false })
      .limit(50);
    if (error) throw error;

    const corridors = [];
    for (const inc of openIncidents || []) {
      let intel = inc.network_isolation_intel;
      // Compute on the fly for up to 5 incidents that haven't been analyzed yet
      if (!intel && corridors.length < 5) {
        intel = await computeRoadNetworkIsolation(inc, { openBlockingIncidents: openIncidents });
      }
      corridors.push({
        incidentId: inc.id,
        hazardTypeCode: inc.hazard_type_code,
        priorityTier: inc.priority_tier,
        latitude: Number(inc.centroid_latitude),
        longitude: Number(inc.centroid_longitude),
        status: inc.status,
        networkIsolation: intel || { available: false, reason: 'not yet analyzed' },
      });
    }

    corridors.sort((a, b) => {
      const aCut = a.networkIsolation?.isTopologicalCutSet || a.networkIsolation?.isCompoundCutSet ? 1 : 0;
      const bCut = b.networkIsolation?.isTopologicalCutSet || b.networkIsolation?.isCompoundCutSet ? 1 : 0;
      if (bCut !== aCut) return bCut - aCut;
      return (b.networkIsolation?.networkIsolationScore || 0) - (a.networkIsolation?.networkIsolationScore || 0);
    });

    const cutSetCount = corridors.filter(
      (c) => c.networkIsolation?.isTopologicalCutSet || c.networkIsolation?.isCompoundCutSet
    ).length;

    res.json({
      success: true,
      totalBlockingIncidents: corridors.length,
      cutSetCount,
      corridors,
    });
  } catch (error) {
    console.error('❌ GET /intel/corridors error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to analyze road corridors', error: error.message });
  }
});

/**
 * GET /summary
 * Lightweight Situation Room summary combining active cascades (#7), cut-set
 * corridors (#2), seismic collapse warnings (#3), slope/washout alerts (#5),
 * and high-priority dark zones (#1).
 */
router.get('/summary', async (req, res) => {
  try {
    const supabase = getSupabase(req);
    const [{ data: openIncidents, error: incErr }, darkZones] = await Promise.all([
      supabase
        .from('incidents')
        .select('id, hazard_type_code, centroid_latitude, centroid_longitude, status, priority_tier, priority_score, retention_tier, network_isolation_intel, seismic_risk_intel, landslide_washout_intel, compound_cascades, multi_hazard_intel_computed_at')
        .neq('status', 'resolved')
        .order('priority_score', { ascending: false })
        .limit(100),
      detectInformationDarkZones(supabase, { skipAreaProbe: true, skipIoda: true }).catch(() => ({
        available: false,
        darkZoneCount: 0,
        zones: [],
      })),
    ]);
    if (incErr) throw incErr;

    const incidents = openIncidents || [];
    const activeCascades = [];
    const cutSetCorridors = [];
    const seismicWarnings = [];
    const landslideWashoutAlerts = [];

    for (const inc of incidents) {
      const cascades = inc.compound_cascades?.cascades || [];
      for (const c of cascades) {
        activeCascades.push({
          incidentId: inc.id,
          hazardTypeCode: inc.hazard_type_code,
          latitude: Number(inc.centroid_latitude),
          longitude: Number(inc.centroid_longitude),
          ...c,
        });
      }

      if (inc.network_isolation_intel?.available && (
        inc.network_isolation_intel.isTopologicalCutSet ||
        inc.network_isolation_intel.isCompoundCutSet ||
        (inc.network_isolation_intel.compoundDetourExtraMinutes || inc.network_isolation_intel.singleDetourExtraMinutes || 0) >= 5
      )) {
        cutSetCorridors.push({
          incidentId: inc.id,
          hazardTypeCode: inc.hazard_type_code,
          priorityTier: inc.priority_tier,
          ...inc.network_isolation_intel,
        });
      }

      if (inc.seismic_risk_intel?.available && (
        inc.seismic_risk_intel.secondaryCollapseRisk || inc.seismic_risk_intel.liquefactionAnomalyFlag
      )) {
        seismicWarnings.push({
          incidentId: inc.id,
          hazardTypeCode: inc.hazard_type_code,
          ...inc.seismic_risk_intel,
        });
      }

      if (inc.landslide_washout_intel?.available && (
        inc.landslide_washout_intel.riskTier === 'high' || inc.landslide_washout_intel.riskTier === 'critical'
      )) {
        landslideWashoutAlerts.push({
          incidentId: inc.id,
          hazardTypeCode: inc.hazard_type_code,
          ...inc.landslide_washout_intel,
        });
      }
    }

    res.json({
      success: true,
      counts: {
        activeCascades: activeCascades.length,
        criticalCascades: activeCascades.filter((c) => c.severity === 'critical').length,
        cutSetCorridors: cutSetCorridors.length,
        seismicWarnings: seismicWarnings.length,
        landslideWashoutAlerts: landslideWashoutAlerts.length,
        darkZones: darkZones.darkZoneCount || 0,
      },
      activeCascades: activeCascades.slice(0, 20),
      cutSetCorridors: cutSetCorridors.slice(0, 15),
      seismicWarnings: seismicWarnings.slice(0, 15),
      landslideWashoutAlerts: landslideWashoutAlerts.slice(0, 15),
      darkZones: (darkZones.zones || []).filter((z) => z.isDarkZone).slice(0, 10),
    });
  } catch (error) {
    console.error('❌ GET /intel/summary error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to load multi-hazard summary', error: error.message });
  }
});

/**
 * POST /incidents/:id/analyze
 * On-demand full multi-hazard intelligence recompute for an incident (admin/responder).
 */
router.post('/incidents/:id/analyze', authorizeUserType(['admin', 'responder']), async (req, res) => {
  try {
    const supabase = getSupabase(req);
    const { id } = req.params;

    const { data: incident, error: incErr } = await supabase
      .from('incidents')
      .select('*')
      .eq('id', id)
      .single();
    if (incErr || !incident) {
      return res.status(404).json({ success: false, message: 'Incident not found' });
    }

    // Pull latest observation geometry (e.g. pothole depth/area) if present
    const { data: latestObs } = await supabase
      .from('observations')
      .select('verification_result')
      .eq('incident_id', id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const lat = Number(incident.centroid_latitude);
    const lon = Number(incident.centroid_longitude);
    const retention = incident.retention_basis?.inputs
      ? { retentionTier: incident.retention_tier, basis: incident.retention_basis }
      : await computeFloodRetentionIndex(lat, lon, { supabase, excludeIncidentId: id });

    const multiHazard = await computeMultiHazardIntelligence(incident, {
      supabase,
      retention,
      geometry: latestObs?.verification_result?.geometry || null,
    });

    const { data: updated, error: updateErr } = await supabase
      .from('incidents')
      .update({
        network_isolation_intel: multiHazard.networkIsolation,
        seismic_risk_intel: multiHazard.seismicRisk,
        landslide_washout_intel: multiHazard.landslideWashout,
        compound_cascades: multiHazard.compoundCascades,
        multi_hazard_intel_computed_at: multiHazard.computedAt,
      })
      .eq('id', id)
      .select()
      .single();

    if (updateErr) throw updateErr;

    res.json({ success: true, incident: updated, multiHazard });
  } catch (error) {
    console.error('❌ POST /intel/incidents/:id/analyze error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to analyze incident multi-hazard intelligence', error: error.message });
  }
});

module.exports = router;

