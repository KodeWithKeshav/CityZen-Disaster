const { scoreCandidate, getConsolidationRadius, MATCH_SCORE_THRESHOLD, DEFAULT_CONSOLIDATION_RADIUS_M } = require('../../services/disaster/incidentConsolidation');
const { textSimilarity } = require('../../services/disaster/textSimilarity');

describe('incidentConsolidation.getConsolidationRadius', () => {
  test('a diffuse hazard (flooded_road) gets a wider radius than a point hazard (fallen_tree)', () => {
    expect(getConsolidationRadius('flooded_road')).toBeGreaterThan(getConsolidationRadius('fallen_tree'));
  });

  test('an unknown hazard type falls back to the default radius', () => {
    expect(getConsolidationRadius('something_unseeded')).toBe(DEFAULT_CONSOLIDATION_RADIUS_M);
  });
});

describe('incidentConsolidation.scoreCandidate', () => {
  test('a candidate at distance 0 with an identical hash and identical text scores near 1', () => {
    const { matchScore } = scoreCandidate({
      distance: 0,
      radius: 150,
      photoHash: 'ffffffffffffffff',
      candidateHash: 'ffffffffffffffff',
      newText: 'flooding on main street near the bridge',
      candidateText: 'flooding on main street near the bridge',
    });
    expect(matchScore).toBeGreaterThan(0.95);
  });

  test('a candidate at half the radius with no hash/text evidence lands at the no-evidence breakeven point (all 3 signals neutral at 0.5)', () => {
    const { matchScore } = scoreCandidate({ distance: 75, radius: 150, photoHash: null, candidateHash: null, newText: null, candidateText: null });
    expect(matchScore).toBeCloseTo(0.5, 5);
    expect(matchScore).toBeCloseTo(MATCH_SCORE_THRESHOLD, 5);
  });

  test('a candidate right at the radius edge with no other evidence scores below threshold (distance alone is not neutral there)', () => {
    const { matchScore } = scoreCandidate({ distance: 150, radius: 150, photoHash: null, candidateHash: null, newText: null, candidateText: null });
    expect(matchScore).toBeLessThan(MATCH_SCORE_THRESHOLD);
  });

  test('a far-away candidate with a completely different hash scores low even with unrelated text', () => {
    const { matchScore } = scoreCandidate({
      distance: 149,
      radius: 150,
      photoHash: '0000000000000000',
      candidateHash: 'ffffffffffffffff', // max Hamming distance
      newText: 'flooded road near the hospital',
      candidateText: 'completely unrelated garbage pile',
    });
    expect(matchScore).toBeLessThan(MATCH_SCORE_THRESHOLD);
  });
});

describe('textSimilarity', () => {
  test('identical descriptions score 1', () => {
    expect(textSimilarity('flooded road near bridge', 'flooded road near bridge')).toBeCloseTo(1, 5);
  });

  test('completely disjoint descriptions score 0', () => {
    expect(textSimilarity('collapsed building debris', 'fallen electric pole wires')).toBeCloseTo(0, 5);
  });

  test('missing text on either side is neutral (0.5), not penalized', () => {
    expect(textSimilarity(null, 'something')).toBe(0.5);
    expect(textSimilarity('something', undefined)).toBe(0.5);
  });

  test('partial overlap scores strictly between 0 and 1', () => {
    const score = textSimilarity('flooded road near the market', 'flooded road near the school');
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThan(1);
  });
});
