const { logit, expit, initState, predict, update, standardizedInnovation, forecastUpperBound, daysToCritical } = require('../trendFilter');

describe('trendFilter', () => {
  test('logit/expit are inverses', () => {
    for (const x of [0.05, 0.2, 0.5, 0.8, 0.95]) {
      expect(expit(logit(x))).toBeCloseTo(x, 5);
    }
  });

  test('a trusted measurement pulls the state further than a low-trust one', () => {
    const base = initState(0.2, 0.03);
    const predicted = predict(base, 10);

    const highTrust = update(predicted, 0.6, 1.0);
    const lowTrust = update(predicted, 0.6, 0.1);

    const innovation = logit(0.6) - predicted.level;
    const highTrustMove = highTrust.level - predicted.level;
    const lowTrustMove = lowTrust.level - predicted.level;

    // Both move toward the measurement, but the high-trust reading moves
    // the estimate further (smaller observation variance -> larger Kalman
    // gain), and neither overshoots the innovation itself.
    expect(Math.sign(innovation)).toBe(Math.sign(highTrustMove));
    expect(Math.abs(highTrustMove)).toBeGreaterThan(Math.abs(lowTrustMove));
    expect(Math.abs(highTrustMove)).toBeLessThanOrEqual(Math.abs(innovation) + 1e-9);
  });

  test('standardizedInnovation is ~0 for a measurement matching the current level', () => {
    const state = initState(0.3, 0.02);
    const { standardized } = standardizedInnovation(state, 0.3, 1.0);
    expect(Math.abs(standardized)).toBeLessThan(0.5);
  });

  test('standardizedInnovation grows with how far the measurement is from the level', () => {
    const state = initState(0.3, 0.02);
    const near = standardizedInnovation(state, 0.35, 1.0);
    const far = standardizedInnovation(state, 0.95, 1.0);
    expect(Math.abs(far.standardized)).toBeGreaterThan(Math.abs(near.standardized));
  });

  test('standardizedInnovation shrinks for the same measurement at lower trust (wider tolerance)', () => {
    const state = initState(0.3, 0.02);
    const trusted = standardizedInnovation(state, 0.9, 1.0);
    const untrusted = standardizedInnovation(state, 0.9, 0.1);
    expect(Math.abs(untrusted.standardized)).toBeLessThan(Math.abs(trusted.standardized));
  });

  test('standardizedInnovation matches update()\'s own innovation/variance before fusion', () => {
    const state = initState(0.3, 0.02);
    const { innovation, innovationVariance } = standardizedInnovation(state, 0.5, 0.8, 0.35);
    // Recompute update()'s internal innovation/S the same way, independently.
    const rho = 0.8;
    const obsVariance = (0.35 * 0.35) / rho;
    expect(innovation).toBeCloseTo(logit(0.5) - state.level, 9);
    expect(innovationVariance).toBeCloseTo(state.varLevel + obsVariance, 9);
  });

  test('forecast upper bound is at least the expected value and grows with horizon', () => {
    const state = initState(0.3, 0.02);
    const near = forecastUpperBound(state, 3, 1.64);
    const far = forecastUpperBound(state, 20, 1.64);

    expect(near.upperBoundSeverity).toBeGreaterThanOrEqual(near.expectedSeverity);
    expect(far.upperBoundSeverity).toBeGreaterThanOrEqual(far.expectedSeverity);
    expect(far.varianceAtHorizon).toBeGreaterThan(near.varianceAtHorizon);
  });

  test('daysToCritical is null for a flat/falling trend and positive for a rising one', () => {
    const flat = initState(0.3, 0);
    expect(daysToCritical(flat, 0.6)).toBeNull();

    const rising = initState(0.3, 0.05);
    const t = daysToCritical(rising, 0.6);
    expect(t).not.toBeNull();
    expect(t).toBeGreaterThan(0);

    // Forecasting exactly t days ahead should land almost exactly on the
    // critical threshold.
    const atT = forecastUpperBound(rising, t, 0).expectedSeverity;
    expect(atT).toBeCloseTo(0.6, 2);
  });

  test('repeated measurements detect real growth that a first-photo-only baseline misses', () => {
    // "First photo only" baseline (the paper's weakest comparison method):
    // a single reading on day 0, no slope assumed, never updated again.
    let firstPhotoOnly = initState(0.15, 0);
    firstPhotoOnly = predict(firstPhotoOnly, 30);

    // Same starting point, but three repeat photos show the hazard is
    // actually growing steadily.
    let withRepeats = initState(0.15, 0);
    const readings = [[7, 0.25], [8, 0.4], [11, 0.55]]; // (days since previous reading, severity)
    for (const [daysSincePrev, severity] of readings) {
      withRepeats = predict(withRepeats, daysSincePrev);
      withRepeats = update(withRepeats, severity, 0.8);
    }
    withRepeats = predict(withRepeats, 30 - 26);

    const baselineForecast = forecastUpperBound(firstPhotoOnly, 7, 1.64).expectedSeverity;
    const repeatedForecast = forecastUpperBound(withRepeats, 7, 1.64).expectedSeverity;
    expect(repeatedForecast).toBeGreaterThan(baselineForecast);
  });
});
