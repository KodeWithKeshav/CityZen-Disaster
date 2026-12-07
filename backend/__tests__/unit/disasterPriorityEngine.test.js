const { computePriority } = require('../../services/disaster/priorityEngine');
const disasterPriorityConfig = require('../../services/disaster/priorityConfig');

describe("disaster priorityConfig's DIMENSION_AHP passes Saaty's CR <= 0.10 acceptability threshold", () => {
  test('DIMENSION_AHP is consistent', () => {
    expect(disasterPriorityConfig.DIMENSION_AHP.consistent).toBe(true);
    expect(disasterPriorityConfig.DIMENSION_AHP.consistencyRatio).toBeLessThanOrEqual(0.10);
  });

  test('DIMENSION_WEIGHTS sums to 1 and ranks severity highest, time_and_change lowest', () => {
    const weights = disasterPriorityConfig.DIMENSION_WEIGHTS;
    const sum = Object.values(weights).reduce((s, w) => s + w, 0);
    expect(sum).toBeCloseTo(1, 6);
    const maxWeight = Math.max(...Object.values(weights));
    expect(weights.severity).toBeCloseTo(maxWeight, 6);
    expect(weights.timeAndChange).toBeLessThan(weights.severity);
    expect(weights.timeAndChange).toBeLessThan(weights.evidenceConfidence);
  });
});

describe('priorityConfig.getBaselineSeverity', () => {
  test('life-safety-critical hazard types score higher than low-impact ones', () => {
    expect(disasterPriorityConfig.getBaselineSeverity('building_damage')).toBeGreaterThan(
      disasterPriorityConfig.getBaselineSeverity('public_facility_damage')
    );
  });

  test('unknown hazard type falls back to the moderateImpact tier, not a crash', () => {
    const score = disasterPriorityConfig.getBaselineSeverity('unknown_hazard_type');
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThan(1);
  });
});

describe('priorityConfig.getPriorityLevel', () => {
  test.each([
    [0.85, 'CRITICAL'],
    [0.65, 'HIGH'],
    [0.45, 'MEDIUM'],
    [0.25, 'LOW'],
    [0.05, 'MINIMAL'],
  ])('%s -> %s', (score, expected) => {
    expect(disasterPriorityConfig.getPriorityLevel(score)).toBe(expected);
  });
});

// computePriority calls out to LocationPriorityService (Google Places),
// which has no API key in the test environment -- every network-backed
// dimension (criticalInfrastructure, accessibilityIsolation,
// populationImpact) is expected to gracefully resolve to
// `available: false` rather than throw, exercising exactly the
// renormalization path this test suite cares about.
describe('priorityEngine.computePriority', () => {
  const baseIncident = {
    hazard_type_code: 'building_damage',
    centroid_latitude: 13.08,
    centroid_longitude: 80.27,
    last_observed_at: new Date().toISOString(),
  };

  test('returns a score in [0,1] and a valid tier even when network-backed dimensions are unavailable', async () => {
    const observation = { hazard_type_code: 'building_damage', verification_result: { confidence: 0.8 }, text_authenticity_score: 0.9 };
    const result = await computePriority(baseIncident, observation, []);
    expect(result.priorityScore).toBeGreaterThanOrEqual(0);
    expect(result.priorityScore).toBeLessThanOrEqual(1);
    expect(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'MINIMAL']).toContain(result.priorityTier);
  });

  test('severity and evidenceConfidence dimensions are always available given an observation', async () => {
    const observation = { hazard_type_code: 'building_damage', verification_result: { confidence: 0.8 }, text_authenticity_score: 0.9 };
    const result = await computePriority(baseIncident, observation, []);
    expect(result.breakdown.dimensions.severity.available).toBe(true);
    expect(result.breakdown.dimensions.evidenceConfidence.available).toBe(true);
  });

  test('accessibilityIsolation is marked unavailable (not zeroed) for a hazard type it does not apply to', async () => {
    const observation = { hazard_type_code: 'fallen_tree', verification_result: { confidence: 0.6 } };
    const result = await computePriority({ ...baseIncident, hazard_type_code: 'fallen_tree' }, observation, []);
    expect(result.breakdown.dimensions.accessibilityIsolation.available).toBe(false);
  });

  test('a higher-confidence, independently-corroborated incident scores a higher or equal evidenceConfidence than a single uncorroborated report', async () => {
    const observation = { hazard_type_code: 'building_damage', verification_result: { confidence: 0.9 }, text_authenticity_score: 0.9 };
    const singleReport = await computePriority(baseIncident, observation, [
      { severity_x: 0.6, source: 'citizen_report', measured_at: new Date().toISOString() },
    ]);
    const corroborated = await computePriority(baseIncident, observation, [
      { severity_x: 0.6, source: 'citizen_report', measured_at: new Date().toISOString() },
      { severity_x: 0.62, source: 'duplicate_photo', measured_at: new Date().toISOString() },
      { severity_x: 0.6, source: 'duplicate_photo', measured_at: new Date().toISOString() },
    ]);
    expect(corroborated.breakdown.dimensions.evidenceConfidence.value).toBeGreaterThanOrEqual(
      singleReport.breakdown.dimensions.evidenceConfidence.value
    );
  });

  test('renormalizes weights over only the available dimensions (they still sum close to the full weighted contribution)', async () => {
    const observation = { hazard_type_code: 'fallen_tree', verification_result: { confidence: 0.7 } };
    const result = await computePriority({ ...baseIncident, hazard_type_code: 'fallen_tree' }, observation, []);
    expect(result.breakdown.renormalizedWeightSum).toBeGreaterThan(0);
    expect(result.breakdown.renormalizedWeightSum).toBeLessThanOrEqual(1);
  });
});
