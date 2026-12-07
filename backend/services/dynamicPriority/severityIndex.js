/**
 * Turns a raw measurement (pothole geometry, elapsed time, time since last
 * confirmation) into one comparable severity index x in (0,1), per hazard
 * class -- the quantity trendFilter.js tracks on the logit scale and
 * fairScheduler.js blends with neglect debt.
 *
 * Pure functions, no I/O -- same "directly unit-testable" discipline as
 * services/potholeGeometryMath.js.
 */

const { GEOMETRY_SEVERITY_BANDS, CLASS_CONSTANTS, HAZARD_CLASSES, DETECTION_PROXY } = require('./hazardClassConfig');

const MIN_X = 0.01;
const MAX_X = 0.99;

function clampX(x) {
  if (!Number.isFinite(x)) return MIN_X;
  return Math.max(MIN_X, Math.min(MAX_X, x));
}

/**
 * Depth-primary, area-secondary severity for a measured pothole.
 * Depth bands (shallow/medium/deep) are the standard pavement-condition
 * convention; area saturates on top of that rather than driving it, since
 * a wide-but-shallow patch is a much smaller safety risk than a
 * narrow-but-deep one.
 */
function geometryToSeverity({ depthCm, areaCm2 } = {}) {
  const d = Number.isFinite(depthCm) ? Math.max(0, depthCm) : 0;
  const a = Number.isFinite(areaCm2) ? Math.max(0, areaCm2) : 0;
  const { DEPTH_SHALLOW_CM, DEPTH_MEDIUM_CM, DEPTH_DEEP_CM, AREA_SATURATION_CM2 } = GEOMETRY_SEVERITY_BANDS;

  // Piecewise-linear base from depth: 0 at 0cm, 0.3 at "shallow", 0.55 at
  // "medium", 0.8 at "deep", continuing to climb (capped by clampX) beyond.
  let base;
  if (d <= DEPTH_SHALLOW_CM) {
    base = (d / DEPTH_SHALLOW_CM) * 0.3;
  } else if (d <= DEPTH_MEDIUM_CM) {
    base = 0.3 + ((d - DEPTH_SHALLOW_CM) / (DEPTH_MEDIUM_CM - DEPTH_SHALLOW_CM)) * 0.25;
  } else if (d <= DEPTH_DEEP_CM) {
    base = 0.55 + ((d - DEPTH_MEDIUM_CM) / (DEPTH_DEEP_CM - DEPTH_MEDIUM_CM)) * 0.25;
  } else {
    base = 0.8 + Math.min(0.19, ((d - DEPTH_DEEP_CM) / DEPTH_DEEP_CM) * 0.19);
  }

  // Area modifier: up to +0.1 extra severity, saturating, so a large
  // footprint nudges an already-deep hole higher without letting a huge
  // but shallow puddle-mark masquerade as severe on area alone.
  const areaBoost = 0.1 * (1 - Math.exp(-a / AREA_SATURATION_CM2));

  return clampX(base + areaBoost);
}

/**
 * Chronic hazards (fallen tree/pole, structural damage): the photo never
 * changes, but the risk of it causing an accident grows the longer it sits
 * unresolved. Matches the paper's chronic model: harm = min(1, x0*(1 +
 * ageDays/doublingDays)) -- severity doubles after `chronicDoublingDays`.
 *
 * @param baseSeverity - initial severity at first report (0-1), typically
 *   derived from the category's static criticality tier rather than a
 *   measurement, since there's nothing to measure.
 */
function chronicSeverity(baseSeverity, ageDays) {
  const x0 = clampX(baseSeverity);
  const days = Number.isFinite(ageDays) ? Math.max(0, ageDays) : 0;
  const { chronicDoublingDays } = CLASS_CONSTANTS[HAZARD_CLASSES.CHRONIC];
  return clampX(x0 * (1 + days / chronicDoublingDays));
}

/**
 * Transient hazards (stray cattle, dumped garbage): fade on their own
 * unless re-confirmed by a new report/vote. Exponential decay since the
 * last confirmation, same shape and constant as the paper's transient fade.
 */
function transientSeverity(baseSeverity, daysSinceLastConfirmation) {
  const x0 = clampX(baseSeverity);
  const days = Number.isFinite(daysSinceLastConfirmation) ? Math.max(0, daysSinceLastConfirmation) : 0;
  const { fadeConstantDays } = CLASS_CONSTANTS[HAZARD_CLASSES.TRANSIENT];
  return clampX(x0 * Math.exp(-days / fadeConstantDays));
}

/**
 * GROWING_TIME categories' per-photo severity proxy (see detectionMeasurement.js
 * and hazardClassConfig.js's DETECTION_PROXY for why this uses instance
 * count rather than mask area). More distinct instances of the category
 * found in the frame -- more flooded patches, more garbage piles --
 * pushes severity up from the category's baseline, saturating via clampX.
 *
 * @param baseSeverity - the category's static baseline (0-1), typically
 *   priorityConfig.getFallbackPriorityScore(category).
 * @param instanceCount - detections[].instance_count from the ordinary
 *   per-submission Roboflow validation call (services/imageAnalysisService.js).
 */
function detectionCountSeverity(baseSeverity, instanceCount) {
  const x0 = clampX(baseSeverity);
  const count = Number.isFinite(instanceCount) && instanceCount > 0 ? instanceCount : 1;
  const extraInstances = Math.max(0, count - 1);
  return clampX(x0 * (1 + DETECTION_PROXY.BOOST_PER_EXTRA_INSTANCE * extraInstances));
}

module.exports = {
  clampX,
  geometryToSeverity,
  chronicSeverity,
  transientSeverity,
  detectionCountSeverity,
};
