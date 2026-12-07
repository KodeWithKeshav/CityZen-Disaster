/**
 * Flood Retention Index -- criticality judgments and tier thresholds.
 * Same AHP convention as services/disaster/priorityConfig.js: a documented
 * 1-9 judgment per factor, run through services/ahp.js's Saaty computation
 * for a reported consistency ratio, rather than a hand-picked weight.
 */

const { ahpFromScores } = require('../../ahp');

// Criterion: "How much does this factor change how long floodwater will
// physically sit at this exact point, given it is available?"
const RETENTION_FACTOR_CRITICALITY_SCORES = {
  soilSaturation: 8,
  // The most direct available answer to "how much more water can the
  // ground here absorb right now" (NASA POWER GWETROOT, a live
  // satellite/land-surface-model reading) -- scored highest.
  slope: 7,
  // A real, DEM-measured physical fact (flatter ground drains slower) --
  // just one step behind saturation because it says nothing about how much
  // water is actually present yet.
  rainfallLoading: 5,
  // Recent cumulative rainfall matters, but it's already a secondary
  // driver once the other two are known -- a dry, flat area with no recent
  // rain isn't "retentive" just because it would drain slowly if it ever
  // got wet.
  drainageDistance: 6,
  // Distance to the nearest mapped waterway/drain (OpenStreetMap, via
  // Overpass -- see drainageProximityService.js) is a fairly direct
  // physical signal when it resolves -- just below slope, since OSM
  // drainage-tag coverage is patchy and this factor is often unavailable.
  historicalPattern: 3,
  // How prior incidents near this exact point actually drained (this
  // app's OWN incident history -- see localFloodHistoryService.js; no
  // external historical-flood dataset had a usable point-query API, see
  // that file's module doc). Scored lowest: it's an empirical correlate,
  // not a physical measurement, and it's sparse/unavailable until the
  // deployment has accumulated real history nearby.
};

const RETENTION_FACTOR_AHP = ahpFromScores(RETENTION_FACTOR_CRITICALITY_SCORES);
const RETENTION_FACTOR_WEIGHTS = RETENTION_FACTOR_AHP.weights;

// Same equal-interval convention priorityConfig.js's PRIORITY_LEVELS uses --
// an explicit interim convention, not a fitted threshold.
const RETENTION_TIERS = [
  { tier: 'prolonged', min: 0.75 },
  { tier: 'slow', min: 0.5 },
  { tier: 'moderate', min: 0.25 },
  { tier: 'quick', min: 0 },
];

function getRetentionTier(index) {
  const num = Number(index);
  if (!Number.isFinite(num)) return null;
  for (const { tier, min } of RETENTION_TIERS) {
    if (num >= min) return tier;
  }
  return 'quick';
}

// Expected observed drain-time band per predicted tier, in hours --
// engineering defaults, NOT a fitted/calibrated value. This is exactly
// what retention_validation_log exists to eventually calibrate against
// real resolved-incident outcomes (see routes/disaster/incidents.js's
// resolve handler and routes/disaster/floodIntelligence.js's GET
// /validation).
const EXPECTED_DRAIN_HOURS = {
  quick: { min: 0, max: 6 },
  moderate: { min: 6, max: 24 },
  slow: { min: 24, max: 72 },
  prolonged: { min: 72, max: Infinity },
};

function isWithinExpectedBand(tier, actualHours) {
  const band = EXPECTED_DRAIN_HOURS[tier];
  const hours = Number(actualHours);
  if (!band || !Number.isFinite(hours)) return null;
  return hours >= band.min && hours <= band.max;
}

// Minimum nearby computed-retention prior incidents before
// localFloodHistoryService.js treats the historicalPattern factor as
// available -- below this, "history" is too sparse to mean anything
// (documented, not a fitted value).
const MIN_PRIOR_INCIDENTS_FOR_HISTORY = 2;

module.exports = {
  RETENTION_FACTOR_CRITICALITY_SCORES,
  RETENTION_FACTOR_AHP,
  RETENTION_FACTOR_WEIGHTS,
  RETENTION_TIERS,
  getRetentionTier,
  EXPECTED_DRAIN_HOURS,
  isWithinExpectedBand,
  MIN_PRIOR_INCIDENTS_FOR_HISTORY,
};
