/**
 * Free, keyless USGS earthquake feed -- one of the 3 confirmed disaster
 * alert sources (Open-Meteo + USGS + GDACS, no paid API keys). Uses the
 * public GeoJSON summary feed: magnitude >= 2.5, past day. Field names
 * below (mag, place, time in epoch ms, geometry.coordinates as
 * [lon, lat, depthKm]) were confirmed live against
 * https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson
 * before writing this file.
 */

const axios = require('axios');

const USGS_FEED_URL = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson';
const REQUEST_TIMEOUT_MS = 10000;

async function fetchEarthquakeAlerts() {
  const response = await axios.get(USGS_FEED_URL, { timeout: REQUEST_TIMEOUT_MS });
  const features = Array.isArray(response.data?.features) ? response.data.features : [];

  return features
    .map((feature) => {
      const coords = feature.geometry?.coordinates || [];
      const [lon, lat, depthKm] = coords;
      const mag = Number(feature.properties?.mag);
      const timeMs = Number(feature.properties?.time);

      return {
        source: 'usgs',
        alert_type: 'earthquake',
        severity: mag >= 6 ? 'severe' : mag >= 5 ? 'moderate' : 'minor',
        title: feature.properties?.title || `M${mag} earthquake`,
        description: Number.isFinite(depthKm)
          ? `Magnitude ${mag} earthquake, depth ${depthKm.toFixed(1)}km. ${feature.properties?.place || ''}`.trim()
          : `Magnitude ${mag} earthquake. ${feature.properties?.place || ''}`.trim(),
        latitude: Number(lat),
        longitude: Number(lon),
        // Felt-radius grows with magnitude -- an engineering default, not a
        // seismological attenuation model.
        radius_km: Number.isFinite(mag) ? Math.max(20, mag * 25) : 50,
        event_time: Number.isFinite(timeMs) ? new Date(timeMs).toISOString() : null,
        raw_payload: feature,
        external_id: `usgs:${feature.id}`,
      };
    })
    .filter((a) => Number.isFinite(a.latitude) && Number.isFinite(a.longitude));
}

module.exports = { fetchEarthquakeAlerts, USGS_FEED_URL };
