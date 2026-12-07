/**
 * Flood Environmental Intelligence API -- admin-curated "watch points"
 * (known-vulnerable localities) and the "hotspots" view that ranks them
 * (plus open incidents) by Flood Retention Index when a live GDACS
 * flood/cyclone alert is nearby. Backs the admin "Flood Intelligence" page.
 * See services/disaster/floodEnvironment/* for the actual data sources and
 * method, and services/disaster/alerts/alertsPoller.js for the automatic
 * refresh-on-alert behavior this endpoint's data also reflects.
 */

const express = require('express');
const router = express.Router();

const { authorizeUserType } = require('../../middleware/auth');
const { computeFloodRetentionIndex } = require('../../services/disaster/floodEnvironment/floodRetentionIndex');

const EARTH_RADIUS_KM = 6371;

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * GET /watch-points - list all watch points with their latest retention
 * snapshot.
 */
router.get('/watch-points', async (req, res) => {
  try {
    const supabase = req.app.get('supabase');
    const { data, error } = await supabase.from('flood_watch_points').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    res.json({ success: true, watchPoints: data });
  } catch (error) {
    console.error('❌ GET /flood-intel/watch-points error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to load watch points', error: error.message });
  }
});

/**
 * POST /watch-points - admin adds a known-vulnerable locality to track.
 * Computes an initial retention snapshot immediately so the point is
 * useful on the map right away, not just after the next alert.
 */
router.post('/watch-points', authorizeUserType(['admin', 'responder']), async (req, res) => {
  try {
    const supabase = req.app.get('supabase');
    const { name, latitude, longitude, notes } = req.body || {};
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      return res.status(400).json({ success: false, message: 'name, latitude and longitude are required' });
    }

    const retention = await computeFloodRetentionIndex(lat, lon, { supabase });

    const { data, error } = await supabase
      .from('flood_watch_points')
      .insert({
        name,
        latitude: lat,
        longitude: lon,
        notes: notes || null,
        created_by: req.user?.id || null,
        retention_index: retention.available ? retention.retentionIndex : null,
        retention_tier: retention.available ? retention.retentionTier : null,
        retention_basis: retention.available ? retention.basis : { available: false, reason: retention.reason },
        last_computed_at: new Date().toISOString(),
      })
      .select()
      .single();
    if (error) throw error;
    res.status(201).json({ success: true, watchPoint: data });
  } catch (error) {
    console.error('❌ POST /flood-intel/watch-points error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to create watch point', error: error.message });
  }
});

/**
 * POST /watch-points/:id/refresh - recompute a single watch point's
 * retention index on demand (e.g. right before a briefing, without
 * waiting for the next alert-triggered refresh).
 */
router.post('/watch-points/:id/refresh', authorizeUserType(['admin', 'responder']), async (req, res) => {
  try {
    const supabase = req.app.get('supabase');
    const { data: point, error: fetchErr } = await supabase
      .from('flood_watch_points')
      .select('*')
      .eq('id', req.params.id)
      .single();
    if (fetchErr || !point) return res.status(404).json({ success: false, message: 'Watch point not found' });

    const retention = await computeFloodRetentionIndex(Number(point.latitude), Number(point.longitude), { supabase });
    const { data: updated, error: updateErr } = await supabase
      .from('flood_watch_points')
      .update({
        retention_index: retention.available ? retention.retentionIndex : null,
        retention_tier: retention.available ? retention.retentionTier : null,
        retention_basis: retention.available ? retention.basis : { available: false, reason: retention.reason },
        last_computed_at: new Date().toISOString(),
      })
      .eq('id', point.id)
      .select()
      .single();
    if (updateErr) throw updateErr;
    res.json({ success: true, watchPoint: updated });
  } catch (error) {
    console.error('❌ POST /flood-intel/watch-points/:id/refresh error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to refresh watch point', error: error.message });
  }
});

/**
 * DELETE /watch-points/:id
 */
router.delete('/watch-points/:id', authorizeUserType(['admin', 'responder']), async (req, res) => {
  try {
    const supabase = req.app.get('supabase');
    const { error } = await supabase.from('flood_watch_points').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true });
  } catch (error) {
    console.error('❌ DELETE /flood-intel/watch-points/:id error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to delete watch point', error: error.message });
  }
});

/**
 * GET /hotspots - active flood/cyclone GDACS alerts (last 48h), each
 * annotated with the watch points and open incidents within its
 * radius_km, ranked by retention index -- "if this alert is real, here's
 * what's already known to be most at risk nearby." Not a forecast-track
 * overlay (no real source for that exists for this basin -- see
 * alertsPoller.js's refreshWatchPointsNearAlerts module doc).
 */
router.get('/hotspots', authorizeUserType(['admin', 'responder']), async (req, res) => {
  try {
    const supabase = req.app.get('supabase');
    const windowStart = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

    const [{ data: alerts, error: alertsErr }, { data: watchPoints, error: wpErr }, { data: incidents, error: incErr }] = await Promise.all([
      supabase
        .from('disaster_alerts')
        .select('*')
        .in('alert_type', ['flood', 'cyclone'])
        .gte('fetched_at', windowStart)
        .order('event_time', { ascending: false }),
      supabase.from('flood_watch_points').select('*'),
      supabase.from('incidents').select('*').neq('status', 'resolved'),
    ]);
    if (alertsErr) throw alertsErr;
    if (wpErr) throw wpErr;
    if (incErr) throw incErr;

    const hotspots = (alerts || []).map((alert) => {
      const alertLat = Number(alert.latitude);
      const alertLon = Number(alert.longitude);
      const radiusKm = Number(alert.radius_km || 100);
      const withinRadius = (lat, lon) =>
        Number.isFinite(lat) && Number.isFinite(lon) && Number.isFinite(alertLat) && Number.isFinite(alertLon) &&
        haversineKm(alertLat, alertLon, lat, lon) <= radiusKm;

      const nearbyWatchPoints = (watchPoints || [])
        .filter((p) => withinRadius(Number(p.latitude), Number(p.longitude)))
        .sort((a, b) => (b.retention_index || 0) - (a.retention_index || 0));

      const nearbyIncidents = (incidents || [])
        .filter((i) => withinRadius(Number(i.centroid_latitude), Number(i.centroid_longitude)))
        .sort((a, b) => (b.retention_index || 0) - (a.retention_index || 0));

      return { alert, nearbyWatchPoints, nearbyIncidents };
    });

    res.json({ success: true, hotspots });
  } catch (error) {
    console.error('❌ GET /flood-intel/hotspots error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to load hotspots', error: error.message });
  }
});

/**
 * GET /validation - aggregate accuracy of the Flood Retention Index's
 * predicted tier vs. actual observed drain time (retention_validation_log,
 * written by routes/disaster/incidents.js's resolve handler), grouped by
 * predicted tier. This is the Retention Index's own evaluation loop, not a
 * forecast of anything -- see floodRetentionConfig.js's EXPECTED_DRAIN_HOURS
 * module doc.
 */
router.get('/validation', authorizeUserType(['admin', 'responder']), async (req, res) => {
  try {
    const supabase = req.app.get('supabase');
    const { data, error } = await supabase.from('retention_validation_log').select('*').order('logged_at', { ascending: false });
    if (error) throw error;

    const byTier = {};
    for (const row of data || []) {
      const tier = row.predicted_tier;
      byTier[tier] ||= { tier, total: 0, withinBand: 0 };
      byTier[tier].total += 1;
      if (row.within_expected_band) byTier[tier].withinBand += 1;
    }
    const summary = Object.values(byTier).map((t) => ({ ...t, accuracy: t.total > 0 ? t.withinBand / t.total : null }));
    const overallTotal = data?.length || 0;
    const overallWithin = (data || []).filter((r) => r.within_expected_band).length;

    res.json({
      success: true,
      overall: { total: overallTotal, withinBand: overallWithin, accuracy: overallTotal > 0 ? overallWithin / overallTotal : null },
      byTier: summary,
      log: data,
    });
  } catch (error) {
    console.error('❌ GET /flood-intel/validation error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to load validation log', error: error.message });
  }
});

module.exports = router;
