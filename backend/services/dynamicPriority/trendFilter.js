/**
 * ============================================================================
 * TREND FILTER -- real (non-simulated) version of the paper's local-linear-
 * trend state-space model (Kalman filter on the logit-severity scale).
 * ============================================================================
 * Pure functions over an explicit state object, no I/O -- same
 * directly-unit-testable discipline as potholeGeometryMath.js. The state is
 * persisted as plain JSON on complaints.dynamic_state between cron ticks
 * (see recomputeJob.js), since there is exactly one live filter per open
 * complaint and no need for a separate table.
 *
 * State: { level, slope, varLevel, varSlope, covLevelSlope, lastMeasuredAt }
 * level/slope are tracked on logit(severity), not severity itself, so that
 * steady real-world growth looks like a straight line and the filter's
 * additive Gaussian-noise assumption is reasonable even though severity
 * itself is bounded to (0,1).
 * ============================================================================
 */

function logit(x) {
  const clamped = Math.min(0.999, Math.max(0.001, x));
  return Math.log(clamped / (1 - clamped));
}

function expit(y) {
  return 1 / (1 + Math.exp(-y));
}

/**
 * Converts a growth rate expressed in severity-units-per-day (the paper's
 * and this app's class-level prior, e.g. 0.045/day) into the equivalent
 * logit-units-per-day rate at a given operating point x0, via the chain
 * rule (d/dx logit(x) = 1/(x(1-x))). Only needed once, to seed a prior
 * slope before any measurement exists.
 */
function severityRateToLogitRate(severityRatePerDay, atX) {
  const x = Math.min(0.999, Math.max(0.001, atX));
  return severityRatePerDay / (x * (1 - x));
}

/**
 * @param priorSeverityX - initial severity estimate (0-1), e.g. from the
 *   complaint's first measurement or a category default.
 * @param priorGrowthRatePerDay - class-level prior growth rate in
 *   severity-units/day (hazardClassConfig.js CLASS_CONSTANTS), converted to
 *   the logit scale internally.
 * @param opts.varLevel0 / opts.varSlope0 - initial state uncertainty.
 */
function initState(priorSeverityX, priorGrowthRatePerDay = 0, opts = {}) {
  const level = logit(priorSeverityX);
  const slope = severityRateToLogitRate(priorGrowthRatePerDay, priorSeverityX);
  return {
    level,
    slope,
    varLevel: opts.varLevel0 ?? 1.0,
    varSlope: opts.varSlope0 ?? 0.01,
    covLevelSlope: 0,
  };
}

/**
 * Time-evolution step (no new measurement): advances the level by
 * slope*deltaDays and grows the covariance via F P F^T + Q, F = [[1,d],[0,1]].
 * qLevelPerDay/qSlopePerDay are process-noise rates (variance added per day
 * elapsed) -- kept small relative to measurement noise so the filter trusts
 * real readings over its own extrapolation.
 */
function predict(state, deltaDays, qLevelPerDay = 0.001, qSlopePerDay = 0.0001) {
  const d = Math.max(0, deltaDays);
  const { level, slope, varLevel: Pll, varSlope: Pss, covLevelSlope: Pls } = state;

  const newLevel = level + slope * d;
  const newPll = Pll + 2 * d * Pls + d * d * Pss + qLevelPerDay * d;
  const newPls = Pls + d * Pss;
  const newPss = Pss + qSlopePerDay * d;

  return {
    level: newLevel,
    slope,
    varLevel: newPll,
    varSlope: newPss,
    covLevelSlope: newPls,
  };
}

/**
 * How far a candidate measurement is from what the filter currently
 * expects, in standard deviations of the innovation (measurement minus
 * predicted level, scaled by the combined level+observation uncertainty) --
 * the same "innovation" and "S" the Kalman update below computes, just
 * exposed before the fusion step so a caller can decide whether to trust a
 * reading at all (see recomputeJob.js's innovation gating) or use it as a
 * same-hazard consistency signal (see duplicateComplaintService.js's
 * severity-consistency match score) without having to fuse it first.
 */
function standardizedInnovation(state, measuredSeverityX, trustRho, sigmaM = 0.35) {
  const rho = Math.max(0.01, Math.min(1, trustRho ?? 1));
  const obsVariance = (sigmaM * sigmaM) / rho;
  const y = logit(measuredSeverityX);
  const innovation = y - state.level;
  const innovationVariance = state.varLevel + obsVariance;
  return {
    innovation,
    innovationVariance,
    standardized: innovation / Math.sqrt(Math.max(1e-9, innovationVariance)),
  };
}

/**
 * Measurement-update step: a new trust-weighted severity reading arrives.
 * Observation noise variance is sigmaM^2 / trustRho (eq. 7 in the paper) --
 * a low-trust reading (assumed camera tilt, few rim points, etc. -- see
 * potholeGeometryMath.js's confidence penalties) is treated as noisier, not
 * discarded outright.
 */
function update(state, measuredSeverityX, trustRho, sigmaM = 0.35) {
  const rho = Math.max(0.01, Math.min(1, trustRho ?? 1));
  const obsVariance = (sigmaM * sigmaM) / rho;

  const y = logit(measuredSeverityX);
  const { level, slope, varLevel: Pll, varSlope: Pss, covLevelSlope: Pls } = state;

  const innovation = y - level;
  const S = Pll + obsVariance;
  const kLevel = Pll / S;
  const kSlope = Pls / S;

  return {
    level: level + kLevel * innovation,
    slope: slope + kSlope * innovation,
    varLevel: Pll - kLevel * Pll,
    varSlope: Pss - kSlope * Pls,
    covLevelSlope: Pls - kLevel * Pls,
  };
}

/**
 * Forecast at horizonDays ahead, with a cautious upper confidence bound
 * (paper eq. 9) -- ranking on this rather than the raw expected value means
 * a hazard nobody has re-photographed isn't pushed down just because it's
 * uncertain; its wide uncertainty band lifts it instead.
 */
function forecastUpperBound(state, horizonDays, kappa = 1.64, qLevelPerDay = 0.001) {
  const h = Math.max(0, horizonDays);
  const { level, slope, varLevel: Pll, varSlope: Pss, covLevelSlope: Pls } = state;

  const meanY = level + slope * h;
  const varY = Pll + 2 * h * Pls + h * h * Pss + qLevelPerDay * h;
  const upperY = meanY + kappa * Math.sqrt(Math.max(0, varY));

  return {
    expectedSeverity: expit(meanY),
    upperBoundSeverity: expit(upperY),
    varianceAtHorizon: varY,
  };
}

/**
 * Days until the forecast expected value crosses a critical severity
 * threshold (paper eq. 8). Returns null when the trend isn't rising
 * (slope <= 0) -- "not currently forecast to reach critical" rather than a
 * meaningless negative/infinite number.
 */
function daysToCritical(state, criticalSeverityX) {
  const EPS = 1e-6;
  if (state.slope <= EPS) return null;
  const criticalY = logit(criticalSeverityX);
  const t = (criticalY - state.level) / state.slope;
  return t > 0 ? t : 0;
}

module.exports = {
  logit,
  expit,
  severityRateToLogitRate,
  initState,
  predict,
  standardizedInnovation,
  update,
  forecastUpperBound,
  daysToCritical,
};
