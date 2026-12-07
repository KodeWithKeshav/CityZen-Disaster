/**
 * Local-slope service -- real NASA SRTM-derived elevation, sampled at a
 * point + 4 cardinal offsets to estimate ground slope (flatter ground
 * drains floodwater slower; this is the physical driver, not a novel
 * claim). Two data sources, chosen the same way the rest of this project
 * tiers a free-keyless default against an optional, higher-quality key:
 *
 * - Default (no setup required): Open-Elevation
 *   (https://api.open-elevation.com/api/v1/lookup), keyless, batches all 5
 *   points into a single POST. Its free `srtm-250m` dataset is NASA/USGS
 *   SRTM 1 Arc-Second Global V3, resampled to 250m by the service -- real
 *   SRTM data, just coarser than the original 30m.
 * - Optional upgrade: OpenTopography's Point Elevation API
 *   (https://portal.opentopography.org/API/v1/elevation), confirmed from
 *   its live OpenAPI spec (portal.opentopography.org/apidocs/openapi.json)
 *   to take longitude/latitude/dataset/API_Key and return native-resolution
 *   SRTM_GL1 (30m). Used automatically once OPENTOPOGRAPHY_API_KEY is set.
 *   Its point endpoint has no batch mode, so this still costs 5 sequential
 *   calls per estimate -- documented here because OpenTopography's free
 *   quota is tight (50/day non-academic, 250/day for a `.edu`/OT+ key), so
 *   this path should be reserved for occasional admin refreshes, not a
 *   per-observation call.
 *
 * Never throws: any failure (network, missing data, bad coordinates)
 * resolves to `{ available: false, reason }`, matching the contract every
 * other disaster/* external-data service in this app already uses (see
 * modelAuthenticity.js, populationImpact.js).
 */

const axios = require('axios');

const OPEN_ELEVATION_URL = 'https://api.open-elevation.com/api/v1/lookup';
const OPENTOPOGRAPHY_URL = 'https://portal.opentopography.org/API/v1/elevation';
const REQUEST_TIMEOUT_MS = 8000;

// Offset distance for the 4 cardinal sample points, in meters. Small
// enough to stay "local" (not averaging over a whole neighborhood), large
// enough to exceed Open-Elevation's own 250m resampled resolution so the
// 5 samples aren't just rounding noise on the same pixel.
const SAMPLE_OFFSET_M = 300;
const METERS_PER_DEGREE_LAT = 111320;

// Slope at or above this is treated as "drains fast" (engineering
// saturation point for the retention-index slope factor, not a cited
// hydrology threshold -- see floodRetentionIndex.js).
const STEEP_SLOPE_SATURATION_DEG = 15;

function buildOffsetPoints(lat, lon) {
  const latOffsetDeg = SAMPLE_OFFSET_M / METERS_PER_DEGREE_LAT;
  const lonOffsetDeg = SAMPLE_OFFSET_M / (METERS_PER_DEGREE_LAT * Math.cos((lat * Math.PI) / 180));
  return {
    center: { latitude: lat, longitude: lon },
    north: { latitude: lat + latOffsetDeg, longitude: lon },
    south: { latitude: lat - latOffsetDeg, longitude: lon },
    east: { latitude: lat, longitude: lon + lonOffsetDeg },
    west: { latitude: lat, longitude: lon - lonOffsetDeg },
  };
}

function slopeDegFromElevations(elevations) {
  const { center, north, south, east, west } = elevations;
  const dzdy = (north - south) / (2 * SAMPLE_OFFSET_M);
  const dzdx = (east - west) / (2 * SAMPLE_OFFSET_M);
  const slopeRad = Math.atan(Math.sqrt(dzdx * dzdx + dzdy * dzdy));
  return (slopeRad * 180) / Math.PI;
}

async function sampleViaOpenElevation(points) {
  const order = ['center', 'north', 'south', 'east', 'west'];
  const locations = order.map((k) => ({ latitude: points[k].latitude, longitude: points[k].longitude }));
  const response = await axios.post(
    OPEN_ELEVATION_URL,
    { locations, dataset: 'srtm-250m' },
    { timeout: REQUEST_TIMEOUT_MS }
  );
  const results = response.data?.results;
  if (!Array.isArray(results) || results.length !== order.length) {
    throw new Error('Open-Elevation returned an unexpected response shape');
  }
  const elevations = {};
  order.forEach((k, i) => { elevations[k] = Number(results[i]?.elevation); });
  if (!Object.values(elevations).every(Number.isFinite)) {
    throw new Error('Open-Elevation returned a non-numeric elevation for at least one sample point');
  }
  return { elevations, resolutionM: 250, source: 'open-elevation (NASA/USGS SRTM, resampled)' };
}

async function sampleViaOpenTopography(points, apiKey) {
  const order = ['center', 'north', 'south', 'east', 'west'];
  const elevations = {};
  for (const k of order) {
    const { data } = await axios.get(OPENTOPOGRAPHY_URL, {
      params: { longitude: points[k].longitude, latitude: points[k].latitude, dataset: 'SRTM_GL1', API_Key: apiKey },
      timeout: REQUEST_TIMEOUT_MS,
    });
    const value = Number(data?.Elevation);
    if (!Number.isFinite(value)) throw new Error(`OpenTopography returned no elevation for ${k}`);
    elevations[k] = value;
  }
  return { elevations, resolutionM: 30, source: 'opentopography (NASA SRTM_GL1, native 30m)' };
}

async function getLocalSlope(lat, lon) {
  const latitude = Number(lat);
  const longitude = Number(lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return { available: false, reason: 'invalid coordinates' };
  }

  const points = buildOffsetPoints(latitude, longitude);
  const apiKey = (process.env.OPENTOPOGRAPHY_API_KEY || '').trim();

  try {
    const { elevations, resolutionM, source } = apiKey
      ? await sampleViaOpenTopography(points, apiKey)
      : await sampleViaOpenElevation(points);

    const slopeDeg = slopeDegFromElevations(elevations);
    const slopeFactor = Math.max(0, Math.min(1, 1 - slopeDeg / STEEP_SLOPE_SATURATION_DEG));

    return {
      available: true,
      elevationM: elevations.center,
      slopeDeg,
      slopeFactor,
      resolutionM,
      source,
    };
  } catch (err) {
    return { available: false, reason: err.message };
  }
}

module.exports = { getLocalSlope, buildOffsetPoints, slopeDegFromElevations, STEEP_SLOPE_SATURATION_DEG, SAMPLE_OFFSET_M };
