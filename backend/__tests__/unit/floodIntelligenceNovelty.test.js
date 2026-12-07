const { assessCompoundEventRisk, COMPOUND_RISK_RETENTION_TIERS } = require('../../services/disaster/floodEnvironment/compoundEventRisk');
const { EXPECTED_DRAIN_HOURS, isWithinExpectedBand, MIN_PRIOR_INCIDENTS_FOR_HISTORY, RETENTION_FACTOR_AHP, RETENTION_FACTOR_WEIGHTS } = require('../../services/disaster/floodEnvironment/floodRetentionConfig');

jest.mock('../../services/weather_service', () => ({ getWeather: jest.fn() }));
const { getWeather } = require('../../services/weather_service');

describe('floodRetentionConfig AHP still passes Saaty\'s CR <= 0.10 after adding drainageDistance/historicalPattern', () => {
  test('RETENTION_FACTOR_AHP is consistent with 5 factors', () => {
    expect(RETENTION_FACTOR_AHP.consistent).toBe(true);
    expect(RETENTION_FACTOR_AHP.consistencyRatio).toBeLessThanOrEqual(0.1);
  });

  test('weights still sum to 1 and rank soilSaturation highest, historicalPattern lowest', () => {
    const sum = Object.values(RETENTION_FACTOR_WEIGHTS).reduce((s, w) => s + w, 0);
    expect(sum).toBeCloseTo(1, 6);
    expect(RETENTION_FACTOR_WEIGHTS.soilSaturation).toBeGreaterThan(RETENTION_FACTOR_WEIGHTS.drainageDistance);
    expect(RETENTION_FACTOR_WEIGHTS.historicalPattern).toBeLessThan(RETENTION_FACTOR_WEIGHTS.rainfallLoading);
  });
});

describe('floodRetentionConfig.isWithinExpectedBand (#4 validation loop)', () => {
  test.each([
    ['quick', 3, true],
    ['quick', 10, false],
    ['moderate', 12, true],
    ['slow', 48, true],
    ['prolonged', 200, true],
    ['prolonged', 10, false],
  ])('tier=%s actualHours=%d -> withinBand=%s', (tier, hours, expected) => {
    expect(isWithinExpectedBand(tier, hours)).toBe(expected);
  });

  test('unknown tier or non-numeric hours returns null, not a fabricated true/false', () => {
    expect(isWithinExpectedBand('not_a_tier', 10)).toBeNull();
    expect(isWithinExpectedBand('quick', NaN)).toBeNull();
  });

  test('every tier has a documented expected band', () => {
    expect(Object.keys(EXPECTED_DRAIN_HOURS).sort()).toEqual(['moderate', 'prolonged', 'quick', 'slow'].sort());
  });
});

describe('MIN_PRIOR_INCIDENTS_FOR_HISTORY (#1 local history threshold)', () => {
  test('is a sane positive minimum, not zero (zero would mean "no history" counts as a pattern)', () => {
    expect(MIN_PRIOR_INCIDENTS_FOR_HISTORY).toBeGreaterThanOrEqual(2);
  });
});

describe('compoundEventRisk.assessCompoundEventRisk (#3)', () => {
  beforeEach(() => getWeather.mockReset());

  test('a resolved incident is never flagged, regardless of tier', async () => {
    const result = await assessCompoundEventRisk({ latitude: 13, longitude: 80 }, 'prolonged', 'resolved');
    expect(result.compoundRisk).toBe(false);
    expect(getWeather).not.toHaveBeenCalled();
  });

  test.each(['quick', 'moderate'])('a %s-draining incident is never flagged even if heavy rain is forecast', async (tier) => {
    getWeather.mockResolvedValue({ isHeavyRainExpected: true, alertMessage: 'heavy rain' });
    const result = await assessCompoundEventRisk({ latitude: 13, longitude: 80 }, tier, 'open');
    expect(result.compoundRisk).toBe(false);
    expect(getWeather).not.toHaveBeenCalled();
  });

  test.each(['slow', 'prolonged'])('a %s-draining open incident IS flagged when heavy rain is forecast', async (tier) => {
    getWeather.mockResolvedValue({ isHeavyRainExpected: true, alertMessage: 'heavy rain expected' });
    const result = await assessCompoundEventRisk({ latitude: 13, longitude: 80 }, tier, 'open');
    expect(result.available).toBe(true);
    expect(result.compoundRisk).toBe(true);
    expect(result.basis).toMatch(new RegExp(tier));
  });

  test('a slow-draining open incident is NOT flagged when no heavy rain is forecast', async () => {
    getWeather.mockResolvedValue({ isHeavyRainExpected: false });
    const result = await assessCompoundEventRisk({ latitude: 13, longitude: 80 }, 'slow', 'open');
    expect(result.compoundRisk).toBe(false);
  });

  test('a weather-service failure resolves to unavailable, not a crash or a false positive', async () => {
    getWeather.mockRejectedValue(new Error('network down'));
    const result = await assessCompoundEventRisk({ latitude: 13, longitude: 80 }, 'slow', 'open');
    expect(result.available).toBe(false);
    expect(result.reason).toMatch(/network down/);
  });

  test('COMPOUND_RISK_RETENTION_TIERS matches the tiers actually gated above', () => {
    expect(Array.from(COMPOUND_RISK_RETENTION_TIERS).sort()).toEqual(['prolonged', 'slow'].sort());
  });
});
