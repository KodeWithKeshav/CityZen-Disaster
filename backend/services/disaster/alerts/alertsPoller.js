/**
 * Disaster alerts poller -- a `node-cron` data-ingestion job (same
 * dependency the civic app's dynamicPriority/recomputeJob.js used, reused
 * here for a different purpose). This is NOT the removed predictive/
 * forecasting engine: it only fetches already-published third-party alerts
 * and upserts them into disaster_alerts -- no extrapolation of its own.
 *
 * - USGS + GDACS are global feeds, fetched once per tick.
 * - Open-Meteo is per-coordinate, so it's polled once per distinct open
 *   incident location (plus one default/home location) rather than
 *   globally -- mirrors how the civic app's weather widget already calls
 *   per-location, just invoked on a server timer instead of per-request.
 */

const { supabase } = require('../../../config/supabase');
const { fetchWeatherAlerts } = require('./openMeteoAdapter');
const { fetchEarthquakeAlerts } = require('./usgsEarthquakeFeed');
const { fetchGdacsAlerts } = require('./gdacsFeed');
const { computeFloodRetentionIndex } = require('../floodEnvironment/floodRetentionIndex');
const { assessCompoundEventRisk, COMPOUND_RISK_RETENTION_TIERS } = require('../floodEnvironment/compoundEventRisk');

const DEFAULT_POLL_INTERVAL_MIN = Number(process.env.DISASTER_ALERTS_INTERVAL_MIN) || 30;
const EARTH_RADIUS_KM = 6371;

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Fallback location to keep a weather alert flowing even with zero open
// incidents yet (e.g. right after a fresh deploy) -- same default
// coordinates the civic app's weather_service.js already uses.
const DEFAULT_WATCH_LOCATION = { latitude: 13.0827, longitude: 80.2707 };

async function getWatchedLocations(supabase) {
  const { data, error } = await supabase
    .from('incidents')
    .select('centroid_latitude, centroid_longitude')
    .neq('status', 'resolved')
    .limit(50);

  if (error || !data || data.length === 0) return [DEFAULT_WATCH_LOCATION];

  const seen = new Set();
  const locations = [];
  for (const row of data) {
    const lat = Number(row.centroid_latitude);
    const lon = Number(row.centroid_longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const key = `${lat.toFixed(1)},${lon.toFixed(1)}`; // ~11km bucket -- avoid re-polling near-duplicate points
    if (seen.has(key)) continue;
    seen.add(key);
    locations.push({ latitude: lat, longitude: lon });
  }
  return locations.length > 0 ? locations : [DEFAULT_WATCH_LOCATION];
}

async function upsertAlerts(supabase, alerts) {
  if (!alerts.length) return { inserted: 0 };
  const { error } = await supabase
    .from('disaster_alerts')
    .upsert(alerts, { onConflict: 'source,external_id', ignoreDuplicates: false });
  if (error) {
    console.error('❌ Failed to upsert disaster alerts:', error.message);
    return { inserted: 0, error: error.message };
  }
  return { inserted: alerts.length };
}

/**
 * When a live GDACS flood/cyclone alert is active, refresh the Flood
 * Retention Index for every admin-curated watch point within the alert's
 * radius_km -- this is what makes the admin "hotspot" view reflect an
 * incoming storm ahead of landfall rather than only on manual refresh.
 * GDACS itself carries no forecast track/cone geometry (confirmed against
 * its live feeds), so this re-ranks already-known vulnerable points by
 * susceptibility near the storm's CURRENT reported position, not along a
 * predicted path.
 */
async function refreshWatchPointsNearAlerts(supabase, alerts) {
  const relevant = (alerts || []).filter((a) => a.alert_type === 'flood' || a.alert_type === 'cyclone');
  if (relevant.length === 0) return { refreshed: 0 };

  const { data: watchPoints, error } = await supabase.from('flood_watch_points').select('id, latitude, longitude');
  if (error || !watchPoints || watchPoints.length === 0) return { refreshed: 0, error: error?.message };

  let refreshed = 0;
  for (const point of watchPoints) {
    const lat = Number(point.latitude);
    const lon = Number(point.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const nearbyAlert = relevant.find(
      (a) => Number.isFinite(Number(a.latitude)) && Number.isFinite(Number(a.longitude)) &&
        haversineKm(lat, lon, Number(a.latitude), Number(a.longitude)) <= Number(a.radius_km || 100)
    );
    if (!nearbyAlert) continue;

    try {
      const retention = await computeFloodRetentionIndex(lat, lon, { supabase });
      await supabase
        .from('flood_watch_points')
        .update({
          retention_index: retention.available ? retention.retentionIndex : null,
          retention_tier: retention.available ? retention.retentionTier : null,
          retention_basis: retention.available
            ? { ...retention.basis, triggeredByAlert: nearbyAlert.external_id || nearbyAlert.title }
            : { available: false, reason: retention.reason },
          last_computed_at: new Date().toISOString(),
        })
        .eq('id', point.id);
      refreshed += 1;
    } catch (err) {
      console.error(`⚠️ Failed to refresh flood_watch_point ${point.id}:`, err.message);
    }
  }
  return { refreshed };
}

/**
 * Compound-event re-check (#3): when a fresh Open-Meteo heavy-rain alert
 * lands, re-assess compound risk for any OPEN incident near it whose
 * retention tier is already slow/prolonged -- see compoundEventRisk.js.
 * Only re-checks incidents already in that tier (cheap filter) rather than
 * every open incident on every tick.
 */
async function recheckCompoundEventRisk(supabase, weatherAlerts) {
  if (!weatherAlerts || weatherAlerts.length === 0) return { rechecked: 0 };

  const { data: candidates, error } = await supabase
    .from('incidents')
    .select('id, centroid_latitude, centroid_longitude, status, retention_tier')
    .neq('status', 'resolved')
    .in('retention_tier', Array.from(COMPOUND_RISK_RETENTION_TIERS));
  if (error || !candidates || candidates.length === 0) return { rechecked: 0, error: error?.message };

  let rechecked = 0;
  for (const incident of candidates) {
    const lat = Number(incident.centroid_latitude);
    const lon = Number(incident.centroid_longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const nearbyAlert = weatherAlerts.find(
      (a) => Number.isFinite(Number(a.latitude)) && Number.isFinite(Number(a.longitude)) &&
        haversineKm(lat, lon, Number(a.latitude), Number(a.longitude)) <= Number(a.radius_km || 25)
    );
    if (!nearbyAlert) continue;

    try {
      const compound = await assessCompoundEventRisk({ latitude: lat, longitude: lon }, incident.retention_tier, incident.status);
      await supabase
        .from('incidents')
        .update({
          compound_event_risk: compound.available ? compound.compoundRisk : false,
          compound_event_basis: compound.available ? { basis: compound.basis } : { available: false, reason: compound.reason },
        })
        .eq('id', incident.id);
      rechecked += 1;
    } catch (err) {
      console.error(`⚠️ Failed to recheck compound-event risk for incident ${incident.id}:`, err.message);
    }
  }
  return { rechecked };
}

async function runAlertsPollTick() {
  const results = { weather: 0, usgs: 0, gdacs: 0, watchPointsRefreshed: 0, compoundEventRechecked: 0, errors: [] };

  let weatherAlerts = [];
  try {
    const watchedLocations = await getWatchedLocations(supabase);
    for (const loc of watchedLocations) {
      try {
        const alerts = await fetchWeatherAlerts(loc.latitude, loc.longitude);
        weatherAlerts.push(...alerts);
      } catch (err) {
        results.errors.push(`open-meteo(${loc.latitude},${loc.longitude}): ${err.message}`);
      }
    }
    results.weather = (await upsertAlerts(supabase, weatherAlerts)).inserted;
  } catch (err) {
    results.errors.push(`open-meteo: ${err.message}`);
  }

  try {
    results.compoundEventRechecked = (await recheckCompoundEventRisk(supabase, weatherAlerts)).rechecked;
  } catch (err) {
    results.errors.push(`compoundEventRecheck: ${err.message}`);
  }

  try {
    const earthquakeAlerts = await fetchEarthquakeAlerts();
    results.usgs = (await upsertAlerts(supabase, earthquakeAlerts)).inserted;
  } catch (err) {
    results.errors.push(`usgs: ${err.message}`);
  }

  let gdacsAlerts = [];
  try {
    gdacsAlerts = await fetchGdacsAlerts();
    results.gdacs = (await upsertAlerts(supabase, gdacsAlerts)).inserted;
  } catch (err) {
    results.errors.push(`gdacs: ${err.message}`);
  }

  try {
    results.watchPointsRefreshed = (await refreshWatchPointsNearAlerts(supabase, gdacsAlerts)).refreshed;
  } catch (err) {
    results.errors.push(`watchPointsRefresh: ${err.message}`);
  }

  console.log(
    `🌐 Disaster alerts poll tick: weather=${results.weather} usgs=${results.usgs} gdacs=${results.gdacs} watchPointsRefreshed=${results.watchPointsRefreshed} compoundEventRechecked=${results.compoundEventRechecked}` +
      (results.errors.length ? ` errors=[${results.errors.join('; ')}]` : '')
  );
  return results;
}

let scheduledTask = null;

function startDisasterAlertsScheduler() {
  if (scheduledTask) return scheduledTask;
  const cron = require('node-cron');
  const intervalMin = Math.max(5, DEFAULT_POLL_INTERVAL_MIN);
  scheduledTask = cron.schedule(`*/${intervalMin} * * * *`, () => {
    runAlertsPollTick().catch((err) => console.error('❌ Disaster alerts poll tick failed:', err.message));
  });
  console.log(`🌐 Disaster alerts poller scheduled every ${intervalMin} minute(s)`);
  // Run once immediately on startup so the feed isn't empty for the first
  // interval.
  runAlertsPollTick().catch((err) => console.error('❌ Initial disaster alerts poll failed:', err.message));
  return scheduledTask;
}

module.exports = {
  runAlertsPollTick,
  startDisasterAlertsScheduler,
  getWatchedLocations,
  DEFAULT_WATCH_LOCATION,
  refreshWatchPointsNearAlerts,
  recheckCompoundEventRisk,
};
