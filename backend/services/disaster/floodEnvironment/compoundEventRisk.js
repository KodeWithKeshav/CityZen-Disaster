/**
 * Compound-event risk: saturated/slow-draining ground that gets hit by
 * NEW incoming heavy rain is a well-documented worse-than-either-alone
 * scenario in flood hydrology (the ground has no spare absorption
 * capacity left). This needs no new data source -- it reuses the
 * existing, already-proven `getWeather()` 7-day forecast
 * (services/weather_service.js, unchanged) crossed with this incident's
 * already-computed retention tier.
 *
 * A boolean flag with a plain-language basis, not a blended score --
 * there's no established formula to combine "already slow-draining" with
 * "more rain coming" into a single number worth the false precision.
 */

const { getWeather } = require('../../weather_service');

const COMPOUND_RISK_RETENTION_TIERS = new Set(['slow', 'prolonged']);

/**
 * @param {{ latitude: number, longitude: number }} location
 * @param {string} retentionTier - from computeFloodRetentionIndex()
 * @param {string} incidentStatus - incidents.status; only open incidents matter
 */
async function assessCompoundEventRisk(location, retentionTier, incidentStatus) {
  if (incidentStatus === 'resolved') {
    return { available: true, compoundRisk: false, basis: 'incident already resolved -- not applicable' };
  }
  if (!COMPOUND_RISK_RETENTION_TIERS.has(retentionTier)) {
    return {
      available: true,
      compoundRisk: false,
      basis: `retention tier "${retentionTier || 'unknown'}" is not already slow-draining -- compound risk only applies to slow/prolonged incidents`,
    };
  }

  const lat = Number(location?.latitude);
  const lon = Number(location?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { available: false, reason: 'invalid coordinates' };
  }

  try {
    const weather = await getWeather(lat, lon);
    if (weather.isHeavyRainExpected) {
      return {
        available: true,
        compoundRisk: true,
        basis: `already ${retentionTier}-draining AND heavy rain forecast in the next 48 hours (${weather.alertMessage || 'Open-Meteo'}) -- the ground has little spare absorption capacity left`,
      };
    }
    return { available: true, compoundRisk: false, basis: `already ${retentionTier}-draining, but no heavy rain currently forecast` };
  } catch (err) {
    return { available: false, reason: err.message };
  }
}

module.exports = { assessCompoundEventRisk, COMPOUND_RISK_RETENTION_TIERS };
