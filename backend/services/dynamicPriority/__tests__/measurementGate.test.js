const { applyMeasurement } = require('../measurementGate');
const { initState, logit } = require('../trendFilter');
const { HAZARD_CLASSES } = require('../hazardClassConfig');

describe('applyMeasurement', () => {
  test('a normal, consistent measurement is fused into the state', () => {
    const state = initState(0.3, 0.02);
    const result = applyMeasurement({
      state, hazardClass: HAZARD_CLASSES.GROWING_TIME, measuredSeverityX: 0.33, trustRho: 1.0,
    });
    expect(result.gated).toBe(false);
    expect(result.reason).toBeNull();
    // Fused -> level moved toward the new reading, away from the input state.
    expect(result.state.level).not.toBe(state.level);
    expect(result.state.level).toBeGreaterThan(state.level);
  });

  test('a large outlier measurement is gated (not fused) and flagged', () => {
    const state = initState(0.2, 0.01, { varLevel0: 0.05 }); // tight/confident state
    const result = applyMeasurement({
      state, hazardClass: HAZARD_CLASSES.GROWING_TIME, measuredSeverityX: 0.97, trustRho: 1.0,
    });
    expect(result.gated).toBe(true);
    expect(result.reason).toBe('severity_outlier');
    // Gated -> state passed through completely unchanged.
    expect(result.state).toBe(state);
  });

  test('a clean measurement right after a gated one still fuses normally (filter state unaffected by the skip)', () => {
    const original = initState(0.2, 0.01, { varLevel0: 0.05 });

    const outlierResult = applyMeasurement({
      state: original, hazardClass: HAZARD_CLASSES.GROWING_TIME, measuredSeverityX: 0.97, trustRho: 1.0,
    });
    expect(outlierResult.gated).toBe(true);
    expect(outlierResult.state).toBe(original); // untouched

    // A normal follow-up measurement, applied to the (unchanged) state.
    const cleanResult = applyMeasurement({
      state: outlierResult.state, hazardClass: HAZARD_CLASSES.GROWING_TIME, measuredSeverityX: 0.22, trustRho: 1.0,
    });
    expect(cleanResult.gated).toBe(false);
    expect(cleanResult.state.level).toBeCloseTo(
      // Same result as fusing straight off the ORIGINAL state, proving the
      // gated reading never leaked into the filter.
      require('../trendFilter').update(original, 0.22, 1.0).level,
      9
    );
  });

  test('a severity drop for a pothole is held to a stricter threshold than a rise', () => {
    const state = initState(0.5, 0.01, { varLevel0: 0.05 });

    // A ~1.8 SD move either way: below the symmetric 2.5-SD gate (so a rise
    // of this size passes), but above the pothole-specific 1.5-SD
    // (MAX_STANDARDIZED_INNOVATION * 0.6) drop threshold.
    const drop = applyMeasurement({
      state, hazardClass: HAZARD_CLASSES.GROWING_MEASURABLE, measuredSeverityX: 0.322, trustRho: 1.0,
    });
    const sameSizeRise = applyMeasurement({
      state, hazardClass: HAZARD_CLASSES.GROWING_MEASURABLE, measuredSeverityX: 0.678, trustRho: 1.0,
    });

    expect(Math.abs(drop.standardized)).toBeCloseTo(Math.abs(sameSizeRise.standardized), 2);
    expect(Math.abs(drop.standardized)).toBeGreaterThan(1.5);
    expect(Math.abs(drop.standardized)).toBeLessThan(2.5);
    expect(drop.gated).toBe(true);
    expect(drop.reason).toBe('severity_drop_outlier');
    expect(sameSizeRise.gated).toBe(false);
  });

  test('the same drop size is NOT held to the stricter threshold for a non-pothole growing class', () => {
    const state = initState(0.5, 0.01, { varLevel0: 0.05 });
    const drop = applyMeasurement({
      state, hazardClass: HAZARD_CLASSES.GROWING_TIME, measuredSeverityX: 0.322, trustRho: 1.0,
    });
    expect(drop.gated).toBe(false);
  });
});
