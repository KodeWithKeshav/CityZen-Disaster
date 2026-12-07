/**
 * Drainage proximity -- distance to the nearest OpenStreetMap-mapped
 * waterway (stream/drain/canal) or water body, via the free, keyless
 * Overpass API. Closer to real mapped drainage = water drains away
 * faster = lower retention.
 *
 * NOTE on reliability: I could not get a successful response from
 * Overpass in the session this was built -- tried the main instance
 * (overpass-api.de, including its own /api/status), its load-balanced
 * lz4 endpoint, and the overpass.kumi.systems mirror; all failed (timeout
 * or server-side error), while unrelated OSM infra (nominatim) and DNS
 * resolution both worked fine. This looks like public-instance
 * overload/instability, not a broken integration. Built with the same
 * short-timeout, never-throws discipline as every other external call in
 * this app (see elevationService.js/soilMoistureService.js) specifically
 * so it degrades to `available: false` honestly when Overpass is down and
 * starts working again automatically once it recovers -- nothing here
 * should be read as a confirmed-working live test.
 */

const axios = require('axios');

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const REQUEST_TIMEOUT_MS = 8000;
const SEARCH_RADIUS_M = 300;

// Saturation distance for the drainage factor -- at or beyond this, OSM
// drainage proximity is treated as "no nearby mapped drainage found"
// (factor = 1, i.e. doesn't speed up retention). Engineering default,
// same documented-round-number convention as this module's siblings.
const DRAINAGE_FACTOR_SATURATION_M = SEARCH_RADIUS_M;

function buildQuery(lat, lon) {
  return `[out:json][timeout:6];(way["waterway"](around:${SEARCH_RADIUS_M},${lat},${lon});way["natural"="water"](around:${SEARCH_RADIUS_M},${lat},${lon});)->.a;.a out tags center;`;
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function getDrainageProximity(lat, lon) {
  const latitude = Number(lat);
  const longitude = Number(lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return { available: false, reason: 'invalid coordinates' };
  }

  try {
    const response = await axios.post(OVERPASS_URL, `data=${encodeURIComponent(buildQuery(latitude, longitude))}`, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      timeout: REQUEST_TIMEOUT_MS,
    });

    const elements = Array.isArray(response.data?.elements) ? response.data.elements : [];
    if (elements.length === 0) {
      return {
        available: true,
        nearestDistanceM: null,
        drainageFactor: 1,
        note: `no mapped waterway/water feature found within ${SEARCH_RADIUS_M}m`,
        source: 'OpenStreetMap via Overpass API',
      };
    }

    const distances = elements
      .map((el) => {
        const center = el.center || (el.lat != null ? { lat: el.lat, lon: el.lon } : null);
        if (!center) return null;
        return haversineMeters(latitude, longitude, center.lat, center.lon);
      })
      .filter((d) => Number.isFinite(d));

    if (distances.length === 0) {
      return { available: true, nearestDistanceM: null, drainageFactor: 1, note: 'features found but none had usable coordinates', source: 'OpenStreetMap via Overpass API' };
    }

    const nearestDistanceM = Math.min(...distances);
    const drainageFactor = Math.max(0, Math.min(1, nearestDistanceM / DRAINAGE_FACTOR_SATURATION_M));

    return {
      available: true,
      nearestDistanceM,
      drainageFactor,
      featureCount: elements.length,
      source: 'OpenStreetMap via Overpass API',
    };
  } catch (err) {
    return { available: false, reason: err.message };
  }
}

module.exports = { getDrainageProximity, SEARCH_RADIUS_M, DRAINAGE_FACTOR_SATURATION_M };
