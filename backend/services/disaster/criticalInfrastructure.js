/**
 * Critical-infrastructure proximity dimension -- a thin adapter around the
 * civic app's services/LocationPriorityService.js, which already implements
 * exactly this (Google Places facility search + AHP facility-criticality
 * weights + exponential distance decay, hospitals/fire stations weighted
 * highest). Reused UNCHANGED -- this file only reshapes its output into the
 * {value, available, basis} contract the disaster priority engine expects.
 *
 * Note: Google Places has no native "emergency shelter" place type, so this
 * version scopes critical infrastructure to the facility types
 * LocationPriorityService already searches (hospital, fire_station, police,
 * school, transit_station, government, bank, pharmacy) rather than
 * approximating shelters with a keyword search that could misfire -- an
 * explicit, documented scope limit instead of a guess.
 */

const LocationPriorityService = require('../LocationPriorityService');

const locationService = new LocationPriorityService();

async function computeCriticalInfrastructure(incident) {
  const lat = Number(incident?.centroid_latitude);
  const lon = Number(incident?.centroid_longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { value: 0, available: false, basis: 'incident has no location yet' };
  }

  try {
    const result = await locationService.calculateLocationPriority(lat, lon, incident.hazard_type_code, {});
    const score = Number(result?.priorityScore);
    if (!Number.isFinite(score)) {
      return { value: 0, available: false, basis: 'facility search returned no usable result' };
    }
    return {
      value: Math.max(0, Math.min(1, score)),
      available: true,
      basis: 'Google Places facility search (hospital/fire station/police/school/transit proximity, AHP-weighted, exponential distance decay)',
      facilityAnalysis: result.facilityAnalysis || null,
    };
  } catch (err) {
    return { value: 0, available: false, basis: `facility search failed: ${err.message}` };
  }
}

module.exports = { computeCriticalInfrastructure };
