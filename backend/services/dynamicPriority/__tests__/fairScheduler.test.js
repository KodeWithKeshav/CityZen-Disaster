const {
  elapsedDays,
  computeNeglectDebt,
  boundedAgingScore,
  computeRankScore,
  guaranteedTopRankAfterDays,
} = require('../fairScheduler');
const { HAZARD_CLASSES, ALPHA_MAX } = require('../hazardClassConfig');

const DAY_MS = 24 * 60 * 60 * 1000;
const isoDaysAgo = (days, nowMs) => new Date(nowMs - days * DAY_MS).toISOString();

describe('fairScheduler', () => {
  test('elapsedDays measures whole-day differences correctly', () => {
    const now = Date.now();
    const tenDaysAgo = isoDaysAgo(10, now);
    expect(elapsedDays(tenDaysAgo, now)).toBeCloseTo(10, 5);
    expect(elapsedDays(new Date(now).toISOString(), now)).toBeCloseTo(0, 5);
  });

  test('neglect debt (the unbounded_debt auxiliary figure) grows linearly in elapsed time with no ceiling', () => {
    const now = Date.now();
    const hazardClass = HAZARD_CLASSES.CHRONIC; // tauDays = 10

    const at5Days = computeNeglectDebt({ sinceIso: isoDaysAgo(5, now), hazardClass, nowMs: now });
    const at10Days = computeNeglectDebt({ sinceIso: isoDaysAgo(10, now), hazardClass, nowMs: now });
    const at50Days = computeNeglectDebt({ sinceIso: isoDaysAgo(50, now), hazardClass, nowMs: now });

    expect(at5Days.debt).toBeCloseTo(0.5, 5);
    expect(at10Days.debt).toBeCloseTo(1.0, 5);
    // This raw figure keeps climbing past 1.0 regardless of AGING_MODE --
    // it's computeRankScore (below) that decides whether that's allowed to
    // actually move the score past the paper's cap or not.
    expect(at50Days.debt).toBeCloseTo(5.0, 5);
  });

  describe("AGING_MODE = 'bounded' (default -- matches the paper)", () => {
    test('never exceeds Pbar + (1 - Pbar) * ALPHA_MAX, no matter how large elapsedDays grows', () => {
      const tauDays = 20;
      const pBar = 0.1;
      const cap = pBar + (1 - pBar) * ALPHA_MAX;

      for (const days of [0, 1, 20, 100, 10000, 1e7]) {
        const rank = computeRankScore({ dynamicBaseScore: pBar, elapsedDays: days, tauDays });
        expect(rank).toBeLessThanOrEqual(cap + 1e-9);
      }
    });

    test('approaches but never reaches the cap, and keeps climbing toward it as elapsedDays grows', () => {
      const tauDays = 20;
      const pBar = 0.1;
      const cap = pBar + (1 - pBar) * ALPHA_MAX;

      const at1Tau = computeRankScore({ dynamicBaseScore: pBar, elapsedDays: tauDays, tauDays });
      const at10Tau = computeRankScore({ dynamicBaseScore: pBar, elapsedDays: tauDays * 10, tauDays });

      expect(at10Tau).toBeGreaterThan(at1Tau);
      expect(at10Tau).toBeLessThan(cap);
    });

    test('zero elapsed days leaves the base score untouched', () => {
      const rank = computeRankScore({ dynamicBaseScore: 0.42, elapsedDays: 0, tauDays: 20 });
      expect(rank).toBeCloseTo(0.42, 5);
    });

    test('a complaint that already scores 1.0 before aging stays at 1.0 (the cap is on the HEADROOM, not an absolute ceiling below 1)', () => {
      const rank = computeRankScore({ dynamicBaseScore: 1.0, elapsedDays: 10000, tauDays: 20 });
      expect(rank).toBeCloseTo(1.0, 9);
    });

    test('boundedAgingScore matches the paper\'s formula directly for a known input', () => {
      const pBar = 0.3;
      const tauDays = 20;
      const days = 20;
      const expected = pBar + (1 - pBar) * 0.5 * (1 - Math.exp(-days / tauDays));
      expect(boundedAgingScore({ baseScore: pBar, elapsedDays: days, tauDays })).toBeCloseTo(expected, 9);
    });
  });

  describe("AGING_MODE = 'unbounded_debt' (opt-in, this codebase's own departure)", () => {
    test('no-indefinite-starvation guarantee: a low-severity complaint reaches rank 1.0 after tauDays, regardless of how high-scoring its competitors are', () => {
      const now = Date.now();
      const hazardClass = HAZARD_CLASSES.GROWING_MEASURABLE; // tauDays = 20
      const tauDays = guaranteedTopRankAfterDays(hazardClass);
      expect(tauDays).toBe(20);

      // A perpetually low-severity complaint (e.g. dynamicBaseScore = 0.1,
      // the lowest end of a realistic blended score) that has waited
      // exactly tauDays in the pre-action queue.
      const { debt } = computeNeglectDebt({ sinceIso: isoDaysAgo(tauDays, now), hazardClass, nowMs: now });
      const rank = computeRankScore({ dynamicBaseScore: 0.1, debt, agingMode: 'unbounded_debt' });

      // Every possible competitor's own dynamicBaseScore is bounded to 1.0
      // (an AHP-weighted blend of signals each already in [0,1]) -- so a
      // rank of 1.0 is guaranteed to be >= any complaint that has not also
      // exhausted its own debt budget, no matter how many high-scoring
      // complaints arrived in the meantime. This guarantee is specific to
      // 'unbounded_debt' -- the 'bounded' describe block above shows the
      // default mode explicitly does NOT have this property.
      expect(rank).toBeCloseTo(1.0, 5);

      const MAX_POSSIBLE_COMPETITOR_SCORE = 1.0;
      expect(rank).toBeGreaterThanOrEqual(MAX_POSSIBLE_COMPETITOR_SCORE - 1e-9);
    });

    test('a fresh complaint with zero debt is ranked purely on its own score', () => {
      const rank = computeRankScore({ dynamicBaseScore: 0.42, debt: 0, agingMode: 'unbounded_debt' });
      expect(rank).toBeCloseTo(0.42, 5);
    });

    test('rank is always clamped to [0,1] even for extreme debt', () => {
      const rank = computeRankScore({ dynamicBaseScore: 0.9, debt: 500, agingMode: 'unbounded_debt' });
      expect(rank).toBe(1);
    });

    test('a flood of newly-arriving high-scoring complaints never prevents an old one from eventually out-ranking all of them', () => {
      const now = Date.now();
      const hazardClass = HAZARD_CLASSES.TRANSIENT; // tauDays = 60
      const neglected = { createdDaysAgo: 60, dynamicBaseScore: 0.05 };

      // Simulate 1000 competitors arriving continuously, every one scoring
      // at the theoretical maximum (1.0) with zero debt (freshly arrived).
      const competitorRanks = Array.from(
        { length: 1000 },
        () => computeRankScore({ dynamicBaseScore: 1.0, debt: 0, agingMode: 'unbounded_debt' })
      );

      const { debt } = computeNeglectDebt({ sinceIso: isoDaysAgo(neglected.createdDaysAgo, now), hazardClass, nowMs: now });
      const neglectedRank = computeRankScore({ dynamicBaseScore: neglected.dynamicBaseScore, debt, agingMode: 'unbounded_debt' });

      expect(neglectedRank).toBeGreaterThanOrEqual(Math.max(...competitorRanks));
    });
  });
});
