/**
 * Real-time disaster alerts API -- serves the rows services/disaster/
 * alerts/alertsPoller.js writes from Open-Meteo (severe weather), USGS
 * (earthquakes) and GDACS (floods/cyclones). Powers the AlertBanner
 * component on both the web dashboard and mobile app.
 */

const express = require('express');
const router = express.Router();

const { authorizeUserType } = require('../../middleware/auth');
const { runAlertsPollTick } = require('../../services/disaster/alerts/alertsPoller');

const EARTH_RADIUS_KM = 6371;

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * GET /active
 * Alerts from the last 48h, optionally geofiltered to a point (lat/lon) --
 * an alert is "nearby" when the requester's distance to it is within the
 * alert's own radius_km. With no lat/lon, returns every alert in the
 * window (used by the admin alerts page).
 */
router.get('/active', async (req, res) => {
  try {
    const supabase = req.app.get('supabase');
    const { latitude, longitude } = req.query;
    const windowStart = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

    const { data, error } = await supabase
      .from('disaster_alerts')
      .select('*')
      .gte('fetched_at', windowStart)
      .order('event_time', { ascending: false })
      .limit(200);
    if (error) throw error;

    const lat = Number(latitude);
    const lon = Number(longitude);
    const geofiltered = Number.isFinite(lat) && Number.isFinite(lon)
      ? (data || []).filter((alert) => {
          if (!Number.isFinite(Number(alert.latitude)) || !Number.isFinite(Number(alert.longitude))) return false;
          const distanceKm = haversineKm(lat, lon, Number(alert.latitude), Number(alert.longitude));
          return distanceKm <= Number(alert.radius_km || 50);
        })
      : data || [];

    res.json({ success: true, alerts: geofiltered });
  } catch (error) {
    console.error('❌ GET /alerts/active error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to load active alerts', error: error.message });
  }
});

/**
 * GET / - full alert history (admin only).
 */
router.get('/', authorizeUserType(['admin', 'responder']), async (req, res) => {
  try {
    const supabase = req.app.get('supabase');
    const { source, alertType, limit = 100 } = req.query;
    let query = supabase.from('disaster_alerts').select('*').order('fetched_at', { ascending: false }).limit(Number(limit));
    if (source) query = query.eq('source', source);
    if (alertType) query = query.eq('alert_type', alertType);
    const { data, error } = await query;
    if (error) throw error;
    res.json({ success: true, alerts: data });
  } catch (error) {
    console.error('❌ GET /alerts error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to list alerts', error: error.message });
  }
});

/**
 * POST /refresh - manual poll trigger (admin only), e.g. for a demo where
 * waiting for the next scheduled tick isn't practical.
 */
router.post('/refresh', authorizeUserType(['admin', 'responder']), async (req, res) => {
  try {
    const result = await runAlertsPollTick();
    res.json({ success: true, result });
  } catch (error) {
    console.error('❌ POST /alerts/refresh error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to refresh alerts', error: error.message });
  }
});

module.exports = router;
