/**
 * Population-impact dimension -- a coarse, explicitly-labelled proxy, not a
 * ground-truth population count. The research proposal (section 7) warns
 * against false precision here and explicitly requires exposing
 * uncertainty rather than defaulting missing data to zero risk ("the
 * system should expose that uncertainty instead of silently treating
 * missing information as zero risk"). This module implements both:
 *
 *  - An `available: false` result (excluded from the priority weighted sum,
 *    not zeroed) whenever no real signal exists.
 *  - An authorised-reviewer manual-override escape hatch
 *    (incidents.population_impact_estimate +
 *    incidents.population_impact_manual_override) that always takes
 *    priority over the proxy once a human has entered a real figure -- see
 *    routes/disaster/incidents.js's PATCH handler.
 *
 * Reuses LocationPriorityService.detectAreaType() (a facility-density probe
 * already built for the civic app's dynamic search-radius calculation) as
 * the coarse density signal -- no new external dependency.
 */

const LocationPriorityService = require('../LocationPriorityService');

const locationService = new LocationPriorityService();

// Order-of-magnitude banding by area-type density tier -- a coarse proxy,
// not a cited demographic figure. Engineering default, documented as such.
// 'unknown' intentionally has no numeric value: genuinely unknown, not
// guessed.
const AREA_TYPE_IMPACT_VALUE = {
  dense_urban: 0.9,
  urban: 0.7,
  suburban: 0.45,
  rural: 0.25,
};

// A raw headcount is treated as "maximal" impact at this scale for
// normalizing into [0,1] -- an engineering default for this version, not a
// cited threshold.
const MANUAL_ESTIMATE_SATURATION_PEOPLE = 5000;

async function computePopulationImpact(incident) {
  // Authorised-reviewer override always wins -- a real figure a human
  // entered beats any proxy.
  if (incident?.population_impact_manual_override && Number.isFinite(Number(incident.population_impact_estimate))) {
    const estimate = Number(incident.population_impact_estimate);
    const value = Math.max(0, Math.min(1, 1 - Math.exp(-estimate / MANUAL_ESTIMATE_SATURATION_PEOPLE)));
    return { value, available: true, basis: `manual reviewer-entered estimate: ~${estimate} people affected` };
  }

  const lat = Number(incident?.centroid_latitude);
  const lon = Number(incident?.centroid_longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { value: 0, available: false, basis: 'incident has no location yet' };
  }

  try {
    const areaType = await locationService.detectAreaType(lat, lon);
    const value = AREA_TYPE_IMPACT_VALUE[areaType?.type];
    if (value === undefined) {
      return { value: 0, available: false, basis: 'area-density probe inconclusive -- population impact unknown, not assumed zero' };
    }
    return {
      value,
      available: true,
      basis: `coarse proxy from facility-density area-type detection ("${areaType.type}") -- NOT a population count; enter a manual estimate for a precise figure`,
    };
  } catch (err) {
    return { value: 0, available: false, basis: `area-density probe failed: ${err.message}` };
  }
}

module.exports = { computePopulationImpact, AREA_TYPE_IMPACT_VALUE, MANUAL_ESTIMATE_SATURATION_PEOPLE };
