const { slopeDegFromElevations, buildOffsetPoints } = require('../../services/disaster/floodEnvironment/elevationService');
const { RETENTION_FACTOR_AHP, RETENTION_FACTOR_WEIGHTS, getRetentionTier } = require('../../services/disaster/floodEnvironment/floodRetentionConfig');
const { computeImpactSeverity, getImpactTier } = require('../../services/disaster/floodEnvironment/floodImpactSeverity');

describe("floodRetentionConfig's RETENTION_FACTOR_AHP passes Saaty's CR <= 0.10 acceptability threshold", () => {
  test('RETENTION_FACTOR_AHP is consistent', () => {
    expect(RETENTION_FACTOR_AHP.consistent).toBe(true);
    expect(RETENTION_FACTOR_AHP.consistencyRatio).toBeLessThanOrEqual(0.1);
  });

  test('RETENTION_FACTOR_WEIGHTS sums to 1 and ranks soilSaturation highest, rainfallLoading lowest', () => {
    const weights = RETENTION_FACTOR_WEIGHTS;
    const sum = Object.values(weights).reduce((s, w) => s + w, 0);
    expect(sum).toBeCloseTo(1, 6);
    expect(weights.soilSaturation).toBeGreaterThan(weights.slope);
    expect(weights.slope).toBeGreaterThan(weights.rainfallLoading);
  });
});

describe('floodRetentionConfig.getRetentionTier', () => {
  test.each([
    [0.9, 'prolonged'],
    [0.6, 'slow'],
    [0.3, 'moderate'],
    [0.1, 'quick'],
  ])('index %f maps to tier %s', (index, expected) => {
    expect(getRetentionTier(index)).toBe(expected);
  });

  test('a non-numeric index returns null rather than a fabricated tier', () => {
    expect(getRetentionTier(NaN)).toBeNull();
    expect(getRetentionTier(undefined)).toBeNull();
  });
});

describe('elevationService.slopeDegFromElevations', () => {
  test('perfectly flat ground (all elevations equal) has zero slope', () => {
    const slope = slopeDegFromElevations({ center: 10, north: 10, south: 10, east: 10, west: 10 });
    expect(slope).toBeCloseTo(0, 6);
  });

  test('a steep north-south drop produces a slope close to 45deg when rise equals run', () => {
    // dz/dy = (north - south) / (2 * SAMPLE_OFFSET_M); SAMPLE_OFFSET_M is 300m
    // in elevationService.js -- a 600m elevation drop over a 600m run (2*300)
    // gives dz/dy = 1 => atan(1) = 45deg.
    const slope = slopeDegFromElevations({ center: 300, north: 600, south: 0, east: 300, west: 300 });
    expect(slope).toBeCloseTo(45, 1);
  });

  test('a slope with both north-south and east-west components combines via the vector gradient magnitude, not a simple sum', () => {
    const nsOnly = slopeDegFromElevations({ center: 0, north: 300, south: -300, east: 0, west: 0 });
    const combined = slopeDegFromElevations({ center: 0, north: 300, south: -300, east: 300, west: -300 });
    expect(combined).toBeGreaterThan(nsOnly);
    expect(combined).toBeLessThan(nsOnly * 2); // never a naive sum of two 1:1 slopes
  });
});

describe('elevationService.buildOffsetPoints', () => {
  test('offsets are symmetric around the center point', () => {
    const points = buildOffsetPoints(13.08, 80.27);
    expect(points.north.latitude - points.center.latitude).toBeCloseTo(points.center.latitude - points.south.latitude, 6);
    expect(points.east.longitude - points.center.longitude).toBeCloseTo(points.center.longitude - points.west.longitude, 6);
    expect(points.north.longitude).toBe(points.center.longitude);
    expect(points.east.latitude).toBe(points.center.latitude);
  });
});

describe('floodImpactSeverity.computeImpactSeverity', () => {
  test('higher retention tier amplifies the same severity score to a higher impact tier', () => {
    const quickRetention = { available: true, retentionIndex: 0.1, retentionTier: 'quick' };
    const prolongedRetention = { available: true, retentionIndex: 0.9, retentionTier: 'prolonged' };
    const quickImpact = computeImpactSeverity(0.6, quickRetention);
    const prolongedImpact = computeImpactSeverity(0.6, prolongedRetention);
    expect(prolongedImpact.impactScore).toBeGreaterThan(quickImpact.impactScore);
  });

  test('amplification never exceeds the documented 40% cap', () => {
    const prolongedRetention = { available: true, retentionIndex: 1, retentionTier: 'prolonged' };
    const impact = computeImpactSeverity(1, prolongedRetention);
    expect(impact.basis.amplificationApplied).toBeLessThanOrEqual(1.4);
    expect(impact.impactScore).toBeLessThanOrEqual(1);
  });

  test('missing severity score is reported as unavailable, not defaulted to zero impact', () => {
    const result = computeImpactSeverity(undefined, { available: true, retentionIndex: 0.5, retentionTier: 'moderate' });
    expect(result.available).toBe(false);
  });

  test('missing retention index is reported as unavailable, not silently skipped', () => {
    const result = computeImpactSeverity(0.6, { available: false, reason: 'test' });
    expect(result.available).toBe(false);
    expect(result.reason).toMatch(/retention index unavailable/);
  });
});

describe('floodImpactSeverity.getImpactTier', () => {
  test.each([
    [0.9, 'critical'],
    [0.6, 'severe'],
    [0.4, 'moderate'],
    [0.1, 'low'],
  ])('score %f maps to tier %s', (score, expected) => {
    expect(getImpactTier(score).tier).toBe(expected);
  });
});
