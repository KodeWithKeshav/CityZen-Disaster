/**
 * Flood Retention Index: combines real local slope (elevationService.js)
 * and live soil-saturation + rainfall (soilMoistureService.js) into a
 * single 0-1 index (higher = water is expected to sit longer at this
 * point), via the AHP weights in floodRetentionConfig.js.
 *
 * Same discipline as priorityEngine.js's dimensions: any unavailable input
 * is EXCLUDED and the remaining weights renormalized -- never silently
 * treated as zero retention. The raw inputs are always returned in
 * `basis.inputs`, never hidden behind the single index number.
 */

const { getLocalSlope } = require('./elevationService');
const { getSoilMoistureAndRainfall, CUMULATIVE_RAINFALL_SATURATION_MM } = require('./soilMoistureService');
const { getDrainageProximity } = require('./drainageProximityService');
const { getLocalFloodHistory } = require('./localFloodHistoryService');
const { RETENTION_FACTOR_WEIGHTS, getRetentionTier } = require('./floodRetentionConfig');

/**
 * @param {number} lat
 * @param {number} lon
 * @param {object} [options]
 * @param {object} [options.supabase] - enables the historicalPattern
 *   factor (this app's own incident history, see
 *   localFloodHistoryService.js's module doc for why there's no external
 *   dataset here); omitted entirely (not just unavailable) when no
 *   supabase client is passed, e.g. from a context with no DB access.
 * @param {string} [options.excludeIncidentId] - don't let an incident
 *   count as its own history when it's the one being scored.
 */
async function computeFloodRetentionIndex(lat, lon, options = {}) {
  const { supabase, excludeIncidentId } = options;
  const [slope, soil, drainage, history] = await Promise.all([
    getLocalSlope(lat, lon),
    getSoilMoistureAndRainfall(lat, lon),
    getDrainageProximity(lat, lon),
    supabase ? getLocalFloodHistory(supabase, lat, lon, excludeIncidentId) : Promise.resolve({ available: false, reason: 'no supabase client passed' }),
  ]);

  const factors = {};

  if (slope.available) {
    factors.slope = { value: slope.slopeFactor, detail: { slopeDeg: slope.slopeDeg, resolutionM: slope.resolutionM, source: slope.source } };
  }

  if (soil.available && soil.rootWetness !== null) {
    // GWETROOT is already 0-1, already "higher = more saturated = more
    // retentive" -- no inversion needed, unlike slope.
    factors.soilSaturation = { value: Math.max(0, Math.min(1, soil.rootWetness)), detail: { rootWetness: soil.rootWetness, surfaceWetness: soil.surfaceWetness, source: soil.source } };
  }

  if (soil.available) {
    const rainfallFactor = Math.max(0, Math.min(1, soil.cumulativeRainfallMm / CUMULATIVE_RAINFALL_SATURATION_MM));
    factors.rainfallLoading = {
      value: rainfallFactor,
      detail: { cumulativeRainfallMm: soil.cumulativeRainfallMm, windowDays: soil.rainfallDaysSampled, saturationReferenceMm: CUMULATIVE_RAINFALL_SATURATION_MM },
    };
  }

  if (drainage.available) {
    // drainageFactor is already "higher = more retentive" (far from
    // drainage = factor near 1) -- see drainageProximityService.js.
    factors.drainageDistance = {
      value: drainage.drainageFactor,
      detail: { nearestDistanceM: drainage.nearestDistanceM, source: drainage.source },
    };
  }

  if (history.available) {
    factors.historicalPattern = {
      value: Math.max(0, Math.min(1, history.averageRetentionIndex)),
      detail: { priorIncidentCount: history.priorIncidentCount, averageRetentionIndex: history.averageRetentionIndex, radiusKm: history.radiusKm },
    };
  }

  const availableKeys = Object.keys(factors);
  if (availableKeys.length === 0) {
    return {
      available: false,
      reason: `no retention inputs available (slope: ${slope.reason || 'ok but unused'}; soil: ${soil.reason || 'ok but unused'}; drainage: ${drainage.reason || 'ok but unused'}; history: ${history.reason || 'ok but unused'})`,
    };
  }

  let weightSum = 0;
  let scoreSum = 0;
  for (const key of availableKeys) {
    const w = RETENTION_FACTOR_WEIGHTS[key] || 0;
    weightSum += w;
    scoreSum += w * factors[key].value;
  }
  const retentionIndex = weightSum > 0 ? Math.max(0, Math.min(1, scoreSum / weightSum)) : 0;
  const retentionTier = getRetentionTier(retentionIndex);

  return {
    available: true,
    retentionIndex,
    retentionTier,
    basis: {
      method: 'AHP-weighted sum over available factors only (floodRetentionConfig.RETENTION_FACTOR_WEIGHTS); unavailable factors excluded and remaining weights renormalized, never treated as zero retention.',
      factorsUsed: availableKeys,
      renormalizedWeightSum: weightSum,
      inputs: {
        slope: slope.available ? { slopeDeg: slope.slopeDeg, elevationM: slope.elevationM, resolutionM: slope.resolutionM, source: slope.source } : { available: false, reason: slope.reason },
        soil: soil.available ? { rootWetness: soil.rootWetness, surfaceWetness: soil.surfaceWetness, cumulativeRainfallMm: soil.cumulativeRainfallMm, windowStart: soil.windowStart, windowEnd: soil.windowEnd, source: soil.source } : { available: false, reason: soil.reason },
        drainage: drainage.available ? { nearestDistanceM: drainage.nearestDistanceM, source: drainage.source } : { available: false, reason: drainage.reason },
        history: history.available ? { priorIncidentCount: history.priorIncidentCount, averageRetentionIndex: history.averageRetentionIndex, radiusKm: history.radiusKm } : { available: false, reason: history.reason },
      },
      note: 'No live global soil-texture/hydrologic-soil-group source is used here (ISRIC SoilGrids REST API is currently paused) -- soilSaturation is NASA POWER live soil-wetness instead, which plays the same "how much more water can the ground absorb" role as the USDA SCS method\'s Antecedent Moisture Condition.',
    },
  };
}

module.exports = { computeFloodRetentionIndex };
