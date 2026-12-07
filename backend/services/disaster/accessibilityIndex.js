/**
 * Access-Loss Index -- a novel contribution of this redesign (research
 * proposal, section 7 "Accessibility and isolation" dimension, and section
 * 8.C "Context-aware and dynamic prioritisation").
 *
 * Question asked: does this damage sever or threaten the ONLY nearby route
 * between people and a critical facility (hospital/fire station), or does a
 * redundant route/facility exist? This is a PROXY REDUNDANCY HEURISTIC, not
 * a routed path-network analysis -- no road-graph routing service is wired
 * up in this version -- and is labelled as such everywhere it is surfaced,
 * per the proposal's explicit caution against false precision (section 7:
 * "The model should avoid false precision").
 *
 * Only meaningful for hazard types that can plausibly block a route
 * (hazard_types.supports_isolation_index = true, seeded in
 * database/disaster/002_seed_data.sql: flooded_road, bridge_damage,
 * blocked_road_debris). For any other hazard type this dimension is marked
 * `available: false` (excluded from the priority weighted sum, never
 * zeroed) rather than guessed.
 */

const LocationPriorityService = require('../LocationPriorityService');

const locationService = new LocationPriorityService();

// Primary radius: "is there a hospital/fire station close enough that this
// route plausibly serves it". Secondary radius: "is there an ALTERNATE one
// far enough to be a plausibly different route, but still reachable".
// Engineering defaults (not fitted against real routing data) -- documented
// here, not hidden inside the computation.
const PRIMARY_RADIUS_M = 5000;
const SECONDARY_RADIUS_M = 15000;
const ISOLATION_FACILITY_TYPES = ['hospital', 'fire_station'];

const HAZARD_TYPES_SUPPORTING_ISOLATION = new Set(['flooded_road', 'bridge_damage', 'blocked_road_debris']);

// isolationScore when no redundant facility/route is found within the wider
// radius vs. when one is found -- engineering defaults, not calibrated
// probabilities (see module doc).
const ISOLATION_SCORE_NO_REDUNDANCY = 0.85;
const ISOLATION_SCORE_HAS_REDUNDANCY = 0.30;

async function computeAccessibilityIsolation(incident) {
  const hazardTypeCode = incident?.hazard_type_code;
  if (!HAZARD_TYPES_SUPPORTING_ISOLATION.has(hazardTypeCode)) {
    return {
      value: 0,
      available: false,
      basis: `access-loss index not applicable to hazard type "${hazardTypeCode}" (only road/bridge-blocking hazards)`,
    };
  }

  // Prefer real OSM road-network detour/cut-set analysis (Feature #2,
  // services/disaster/multiHazard/roadNetworkIsolation.js) when already
  // computed on this incident, falling back cleanly to the proxy heuristic.
  const netIntel = incident?.network_isolation_intel;
  if (netIntel?.available && Number.isFinite(Number(netIntel.networkIsolationScore))) {
    return {
      value: Math.max(0, Math.min(1, Number(netIntel.networkIsolationScore))),
      available: true,
      basis: netIntel.basis || `routed OSM network isolation (${netIntel.source || 'OSRM/ORS'})`,
    };
  }

  const lat = Number(incident?.centroid_latitude);
  const lon = Number(incident?.centroid_longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { value: 0, available: false, basis: 'incident has no location yet' };
  }

  try {
    let withinPrimary = 0;
    let withinSecondary = 0;
    for (const type of ISOLATION_FACILITY_TYPES) {
      const nearby = await locationService.queryGooglePlaces(lat, lon, type, SECONDARY_RADIUS_M);
      if (!Array.isArray(nearby)) continue;
      for (const facility of nearby) {
        const distance = Number(facility.distance);
        if (!Number.isFinite(distance)) continue;
        if (distance <= PRIMARY_RADIUS_M) withinPrimary += 1;
        else if (distance <= SECONDARY_RADIUS_M) withinSecondary += 1;
      }
    }

    // No critical facility found within range at all -- the isolation
    // question doesn't apply either way (nothing to be cut off FROM).
    if (withinPrimary === 0 && withinSecondary === 0) {
      return { value: 0, available: false, basis: 'no hospital/fire station found within range to assess isolation against' };
    }

    // A facility further out exists -> an alternate route likely exists ->
    // lower isolation risk. Only the primary-range facility and nothing in
    // the wider secondary range -> this route may be the only practical
    // access -> higher isolation risk.
    const hasRedundancy = withinSecondary > 0;
    const isolationScore = hasRedundancy ? ISOLATION_SCORE_HAS_REDUNDANCY : ISOLATION_SCORE_NO_REDUNDANCY;

    return {
      value: isolationScore,
      available: true,
      basis:
        'proxy redundancy heuristic, not a routed path analysis: ' +
        (hasRedundancy
          ? `an alternate hospital/fire station exists within ${SECONDARY_RADIUS_M / 1000}km, suggesting a redundant route likely exists`
          : `no alternate hospital/fire station found within ${SECONDARY_RADIUS_M / 1000}km -- this route may be the only practical access`),
    };
  } catch (err) {
    return { value: 0, available: false, basis: `facility search failed: ${err.message}` };
  }
}

module.exports = {
  computeAccessibilityIsolation,
  HAZARD_TYPES_SUPPORTING_ISOLATION,
  PRIMARY_RADIUS_M,
  SECONDARY_RADIUS_M,
  ISOLATION_SCORE_NO_REDUNDANCY,
  ISOLATION_SCORE_HAS_REDUNDANCY,
};
