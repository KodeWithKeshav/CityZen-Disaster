/**
 * Decides whether one new hazard_measurements reading should be fused into
 * a complaint's trend filter, or held out as a statistical outlier instead
 * (see recomputeJob.js's computeGrowingForecast, which calls this once per
 * new measurement, in order, between predict() and the next measurement).
 *
 * Pure function over an explicit state object, no I/O -- same discipline as
 * trendFilter.js itself, so the gating POLICY (thresholds, the pothole
 * drop-asymmetry rule) is testable without a database or a full recompute
 * tick. See hazardClassConfig.js's MAX_STANDARDIZED_INNOVATION /
 * NEGATIVE_INNOVATION_STRICTNESS_GROWING_MEASURABLE for the tunable
 * constants this applies.
 */

const trendFilter = require('./trendFilter');
const {
  HAZARD_CLASSES,
  MAX_STANDARDIZED_INNOVATION,
  NEGATIVE_INNOVATION_STRICTNESS_GROWING_MEASURABLE,
} = require('./hazardClassConfig');

function effectiveGateThreshold(hazardClass, standardizedInnovationValue) {
  const isDrop = standardizedInnovationValue < 0;
  if (hazardClass === HAZARD_CLASSES.GROWING_MEASURABLE && isDrop) {
    return MAX_STANDARDIZED_INNOVATION * NEGATIVE_INNOVATION_STRICTNESS_GROWING_MEASURABLE;
  }
  return MAX_STANDARDIZED_INNOVATION;
}

/**
 * @param state - the trend filter state AFTER predict() has already
 *   advanced it to this measurement's timestamp (caller's responsibility --
 *   see recomputeJob.js).
 * @param hazardClass - from hazardClassConfig.js's HAZARD_CLASSES.
 * @param measuredSeverityX / trustRho - the new reading.
 * @returns { state, gated, standardized, reason } -- `state` is the fused
 *   (update()'d) state when not gated, or the UNCHANGED input state when
 *   gated (the reading is recorded elsewhere in hazard_measurements
 *   regardless -- see recomputeJob.js -- but never enters the filter).
 */
function applyMeasurement({ state, hazardClass, measuredSeverityX, trustRho }) {
  const { standardized } = trendFilter.standardizedInnovation(state, measuredSeverityX, trustRho);
  const threshold = effectiveGateThreshold(hazardClass, standardized);

  if (Math.abs(standardized) > threshold) {
    return {
      state,
      gated: true,
      standardized,
      reason: (hazardClass === HAZARD_CLASSES.GROWING_MEASURABLE && standardized < 0)
        ? 'severity_drop_outlier'
        : 'severity_outlier',
    };
  }

  return {
    state: trendFilter.update(state, measuredSeverityX, trustRho),
    gated: false,
    standardized,
    reason: null,
  };
}

module.exports = { applyMeasurement, effectiveGateThreshold };
