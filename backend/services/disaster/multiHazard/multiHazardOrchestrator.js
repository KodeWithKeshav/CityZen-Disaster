/**
 * Multi-Hazard Intelligence Orchestrator
 *
 * Coordinates Features #2 (Road-Network Cut-Set Isolation), #3 (USGS ShakeMap
 * & Aftershock Secondary-Collapse Risk), #5 (NASA LHASA Cascading Landslide &
 * Pothole Washout Acceleration), and #7 (Compound Utility-Environment Cascades)
 * in a single parallel pass that reuses already-fetched NASA SRTM slope,
 * NASA POWER soil wetness/rainfall, and Open-Meteo forecasts -- avoiding
 * duplicate external API calls.
 *
 * Strictly best-effort: individual feature failures resolve to
 * `{ available: false, reason }` and never block observation submission.
 */

const { computeRoadNetworkIsolation, ROUTE_BLOCKING_HAZARDS } = require('./roadNetworkIsolation');
const { assessSeismicRisk } = require('./seismicRiskService');
const { assessLandslideOrWashout } = require('./landslideWashoutService');
const { assessCompoundCascades } = require('./compoundCascadesService');
const { getLocalSlope } = require('../floodEnvironment/elevationService');
const { getSoilMoistureAndRainfall } = require('../floodEnvironment/soilMoistureService');
const { getWeather } = require('../../weather_service');

/**
 * Extract already-computed NASA SRTM / NASA POWER metrics from a retention
 * result (if available) so we never double-query those endpoints.
 */
function extractFloodEnvSignals(retention) {
  const inputs = retention?.basis?.inputs || retention?.retention_basis?.inputs || {};
  return {
    slopeDeg: Number.isFinite(Number(inputs?.slope?.slopeDeg)) ? Number(inputs.slope.slopeDeg) : null,
    rootWetness: Number.isFinite(Number(inputs?.soil?.rootWetness)) ? Number(inputs.soil.rootWetness) : null,
    surfaceWetness: Number.isFinite(Number(inputs?.soil?.surfaceWetness)) ? Number(inputs.soil.surfaceWetness) : null,
    cumulativeRainfallMm: Number.isFinite(Number(inputs?.soil?.cumulativeRainfallMm))
      ? Number(inputs.soil.cumulativeRainfallMm)
      : null,
    retentionTier: retention?.retentionTier || retention?.retention_tier || null,
  };
}

/**
 * Compute all applicable multi-hazard intelligence dimensions for an incident.
 *
 * @param {object} incident - incidents table row (id, hazard_type_code, centroid_latitude, centroid_longitude, status, retention_tier, retention_basis)
 * @param {object} [options]
 * @param {object} [options.supabase] - Supabase client (used to fetch nearby open incidents for compound cut-sets & cascades)
 * @param {object} [options.retention] - already-computed output of computeFloodRetentionIndex()
 * @param {object} [options.geometry] - already-computed output of estimatePotholeGeometry()
 * @param {Array<object>} [options.openIncidents] - optional pre-loaded open incidents list
 */
async function computeMultiHazardIntelligence(incident, options = {}) {
  const lat = Number(incident?.centroid_latitude);
  const lon = Number(incident?.centroid_longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return {
      networkIsolation: { available: false, reason: 'invalid coordinates' },
      seismicRisk: { available: false, reason: 'invalid coordinates' },
      landslideWashout: { available: false, reason: 'invalid coordinates' },
      compoundCascades: { available: false, activeCount: 0, cascades: [], reason: 'invalid coordinates' },
      computedAt: new Date().toISOString(),
    };
  }

  // 1. Gather shared environmental signals (reusing retention inputs if already computed!)
  const env = extractFloodEnvSignals(options.retention || incident);
  const [slopeFallback, soilFallback, weatherForecast, openIncidents] = await Promise.all([
    env.slopeDeg === null ? getLocalSlope(lat, lon) : Promise.resolve(null),
    env.rootWetness === null && env.cumulativeRainfallMm === null ? getSoilMoistureAndRainfall(lat, lon) : Promise.resolve(null),
    getWeather(lat, lon).catch(() => null),
    Array.isArray(options.openIncidents)
      ? Promise.resolve(options.openIncidents)
      : options.supabase
        ? options.supabase
            .from('incidents')
            .select('id, hazard_type_code, centroid_latitude, centroid_longitude, status')
            .neq('status', 'resolved')
            .limit(200)
            .then(({ data }) => data || [])
            .catch(() => [])
        : Promise.resolve([]),
  ]);

  const slopeDeg = env.slopeDeg ?? (slopeFallback?.available ? slopeFallback.slopeDeg : null);
  const rootWetness = env.rootWetness ?? (soilFallback?.available ? soilFallback.rootWetness : null);
  const surfaceWetness = env.surfaceWetness ?? (soilFallback?.available ? soilFallback.surfaceWetness : null);
  const cumulativeRainfallMm = env.cumulativeRainfallMm ?? (soilFallback?.available ? soilFallback.cumulativeRainfallMm : null);
  const isHeavyRainExpected = Boolean(weatherForecast?.isHeavyRainExpected);
  const retentionTier = env.retentionTier || incident?.retention_tier || null;

  const openBlockingIncidents = openIncidents.filter((i) => ROUTE_BLOCKING_HAZARDS.has(i.hazard_type_code));

  // 2. Run Feature #2 (Road Cut-Set), Feature #3 (Seismic), and Feature #7 (Compound Cascades) in parallel
  const [networkIsolation, seismicRisk, compoundCascades] = await Promise.all([
    computeRoadNetworkIsolation(incident, { openBlockingIncidents }),
    assessSeismicRisk(incident, { slopeDeg, rootWetness }),
    assessCompoundCascades(incident, {
      nearbyOpenIncidents: openIncidents,
      rootWetness,
      surfaceWetness,
      retentionTier,
    }),
  ]);

  // 3. Run Feature #5 (Landslide / Pothole Washout), incorporating seismic shaking MMI if any!
  const landslideWashout = assessLandslideOrWashout({
    hazardTypeCode: incident.hazard_type_code,
    slopeDeg,
    rootWetness,
    cumulativeRainfallMm,
    isHeavyRainExpected,
    nearbyQuakeMmi: seismicRisk?.available && seismicRisk.hasRecentQuake ? seismicRisk.estimatedMmi : null,
    retentionTier,
    geometry: options.geometry || null,
  });

  return {
    networkIsolation,
    seismicRisk,
    landslideWashout,
    compoundCascades,
    computedAt: new Date().toISOString(),
  };
}

module.exports = { computeMultiHazardIntelligence, extractFloodEnvSignals };

