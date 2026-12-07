const { createSupabaseMock } = require('../../test/utils/supabaseMock');
const {
  findNearbyDuplicateComplaint,
  computeEffectiveRadius,
  scoreCandidate,
  DUPLICATE_RADIUS_M,
  MIN_DUPLICATE_RADIUS_M,
  MATCH_SCORE_THRESHOLD,
} = require('../../services/duplicateComplaintService');

// Chennai, Anna Salai (used throughout as a fixed reference point)
const LAT = 13.0827;
const LNG = 80.2707;

function metersToLatDelta(m) { return m / 111320; }

describe('findNearbyDuplicateComplaint', () => {
  let supabase;
  beforeEach(() => { supabase = createSupabaseMock(); });

  test('returns null immediately for missing/invalid inputs without querying the database', async () => {
    const result = await findNearbyDuplicateComplaint({ supabase, category: null, latitude: LAT, longitude: LNG });
    expect(result).toBeNull();
    expect(supabase.getCalls()).toHaveLength(0);

    const result2 = await findNearbyDuplicateComplaint({ supabase, category: 'pothole', latitude: NaN, longitude: LNG });
    expect(result2).toBeNull();
  });

  test('returns null when no candidates are found nearby', async () => {
    supabase.queueResult('complaints', { data: [], error: null });
    const result = await findNearbyDuplicateComplaint({ supabase, category: 'pothole', latitude: LAT, longitude: LNG });
    expect(result).toBeNull();
  });

  test('returns null (fails soft) on a database error rather than throwing', async () => {
    supabase.queueResult('complaints', { data: null, error: { message: 'connection reset' } });
    const result = await findNearbyDuplicateComplaint({ supabase, category: 'pothole', latitude: LAT, longitude: LNG });
    expect(result).toBeNull();
  });

  test('picks the closest of several nearby candidates and attaches _distanceMeters', async () => {
    const near = { id: 'near', location_latitude: LAT + metersToLatDelta(10), location_longitude: LNG };
    const far = { id: 'far', location_latitude: LAT + metersToLatDelta(35), location_longitude: LNG };
    supabase.queueResult('complaints', { data: [far, near], error: null });

    const result = await findNearbyDuplicateComplaint({ supabase, category: 'pothole', latitude: LAT, longitude: LNG });
    expect(result.id).toBe('near');
    expect(result._distanceMeters).toBeGreaterThan(0);
    expect(result._distanceMeters).toBeLessThan(DUPLICATE_RADIUS_M);
  });

  test('excludes a candidate outside the duplicate radius (boundary case)', async () => {
    // ~41m away, just past the default 40m radius
    const tooFar = { id: 'too-far', location_latitude: LAT + metersToLatDelta(41), location_longitude: LNG };
    supabase.queueResult('complaints', { data: [tooFar], error: null });

    const result = await findNearbyDuplicateComplaint({ supabase, category: 'pothole', latitude: LAT, longitude: LNG });
    expect(result).toBeNull();
  });

  test('ignores a candidate with a non-numeric stored location instead of crashing', async () => {
    const malformed = { id: 'bad-coords', location_latitude: 'not-a-number', location_longitude: LNG };
    const valid = { id: 'ok', location_latitude: LAT + metersToLatDelta(5), location_longitude: LNG };
    supabase.queueResult('complaints', { data: [malformed, valid], error: null });

    const result = await findNearbyDuplicateComplaint({ supabase, category: 'pothole', latitude: LAT, longitude: LNG });
    expect(result.id).toBe('ok');
  });

  test('honors a custom radiusMeters override', async () => {
    const candidate = { id: 'c1', location_latitude: LAT + metersToLatDelta(80), location_longitude: LNG };
    supabase.queueResult('complaints', { data: [candidate], error: null });

    const resultDefaultRadius = await findNearbyDuplicateComplaint({ supabase, category: 'pothole', latitude: LAT, longitude: LNG });
    expect(resultDefaultRadius).toBeNull();

    supabase.queueResult('complaints', { data: [candidate], error: null });
    const resultWideRadius = await findNearbyDuplicateComplaint({
      supabase, category: 'pothole', latitude: LAT, longitude: LNG, radiusMeters: 100,
    });
    expect(resultWideRadius.id).toBe('c1');
  });
});

describe('computeEffectiveRadius', () => {
  test('sums both reports\' accuracy when both are known', () => {
    expect(computeEffectiveRadius(5, 5)).toBe(10);
  });

  test('clamps to the DUPLICATE_RADIUS_M ceiling for poor GPS on either/both sides', () => {
    expect(computeEffectiveRadius(30, 30)).toBe(DUPLICATE_RADIUS_M);
  });

  test('falls back to DUPLICATE_RADIUS_M when either accuracy is missing', () => {
    expect(computeEffectiveRadius(5, null)).toBe(DUPLICATE_RADIUS_M);
    expect(computeEffectiveRadius(undefined, 5)).toBe(DUPLICATE_RADIUS_M);
    expect(computeEffectiveRadius(NaN, 5)).toBe(DUPLICATE_RADIUS_M);
  });

  test('never goes below MIN_DUPLICATE_RADIUS_M even with excellent GPS on both sides', () => {
    expect(computeEffectiveRadius(1, 1)).toBe(MIN_DUPLICATE_RADIUS_M);
  });
});

describe('findNearbyDuplicateComplaint with accuracyMeters (accuracy-aware radius)', () => {
  let supabase;
  beforeEach(() => { supabase = createSupabaseMock(); });

  test('precise GPS on both sides tightens the radius below the flat 40m default', async () => {
    // ~15m away: would match under the old flat-40m rule, but two reports
    // this GPS-precise (5m each) should only merge within ~10m.
    const candidate = {
      id: 'precise-but-too-far',
      location_latitude: LAT + metersToLatDelta(15),
      location_longitude: LNG,
      location_accuracy_m: 5,
    };
    supabase.queueResult('complaints', { data: [candidate], error: null });

    const result = await findNearbyDuplicateComplaint({
      supabase, category: 'pothole', latitude: LAT, longitude: LNG, accuracyMeters: 5,
    });
    expect(result).toBeNull();
  });

  test('precise GPS on both sides still matches a genuinely close candidate', async () => {
    const candidate = {
      id: 'precise-and-close',
      location_latitude: LAT + metersToLatDelta(6),
      location_longitude: LNG,
      location_accuracy_m: 5,
    };
    supabase.queueResult('complaints', { data: [candidate], error: null });

    const result = await findNearbyDuplicateComplaint({
      supabase, category: 'pothole', latitude: LAT, longitude: LNG, accuracyMeters: 5,
    });
    expect(result.id).toBe('precise-and-close');
    expect(result._effectiveRadiusMeters).toBe(10);
  });

  test('poor GPS on both sides keeps the full 40m radius', async () => {
    const candidate = {
      id: 'poor-gps',
      location_latitude: LAT + metersToLatDelta(35),
      location_longitude: LNG,
      location_accuracy_m: 30,
    };
    supabase.queueResult('complaints', { data: [candidate], error: null });

    const result = await findNearbyDuplicateComplaint({
      supabase, category: 'pothole', latitude: LAT, longitude: LNG, accuracyMeters: 30,
    });
    expect(result.id).toBe('poor-gps');
    expect(result._effectiveRadiusMeters).toBe(DUPLICATE_RADIUS_M);
  });

  test('missing accuracy on the new submission falls back to the flat 40m radius', async () => {
    const candidate = {
      id: 'no-accuracy-known',
      location_latitude: LAT + metersToLatDelta(35),
      location_longitude: LNG,
      location_accuracy_m: 5,
    };
    supabase.queueResult('complaints', { data: [candidate], error: null });

    const result = await findNearbyDuplicateComplaint({
      supabase, category: 'pothole', latitude: LAT, longitude: LNG, accuracyMeters: null,
    });
    expect(result.id).toBe('no-accuracy-known');
    expect(result._effectiveRadiusMeters).toBe(DUPLICATE_RADIUS_M);
  });

  test('uses a candidate\'s geometry-projected position instead of its raw phone GPS when available', async () => {
    // Phone GPS says 35m away (outside a flat 40m check's safety margin if
    // accuracy were poor), but the pothole's own projected position is only
    // 5m away - e.g. the citizen stood well back from the actual hole.
    const candidate = {
      id: 'projected',
      location_latitude: LAT + metersToLatDelta(35),
      location_longitude: LNG,
      location_accuracy_m: 5,
      pothole_estimated_latitude: LAT + metersToLatDelta(5),
      pothole_estimated_longitude: LNG,
      pothole_position_uncertainty_m: 3,
    };
    supabase.queueResult('complaints', { data: [candidate], error: null });

    const result = await findNearbyDuplicateComplaint({
      supabase, category: 'pothole', latitude: LAT, longitude: LNG, accuracyMeters: 5,
    });
    expect(result.id).toBe('projected');
    // effective radius uses the projected position's own uncertainty (3),
    // not location_accuracy_m (5): min(40, max(8, 5+3)) = 8.
    expect(result._effectiveRadiusMeters).toBe(MIN_DUPLICATE_RADIUS_M);
  });

  test('falls back to phone GPS when no projected position has been recorded yet', async () => {
    const candidate = {
      id: 'no-projection-yet',
      location_latitude: LAT + metersToLatDelta(6),
      location_longitude: LNG,
      location_accuracy_m: 5,
      pothole_estimated_latitude: null,
      pothole_estimated_longitude: null,
      pothole_position_uncertainty_m: null,
    };
    supabase.queueResult('complaints', { data: [candidate], error: null });

    const result = await findNearbyDuplicateComplaint({
      supabase, category: 'pothole', latitude: LAT, longitude: LNG, accuracyMeters: 5,
    });
    expect(result.id).toBe('no-projection-yet');
    expect(result._effectiveRadiusMeters).toBe(10); // 5 + 5, same as the plain phone-GPS test above
  });

  test('an explicit radiusMeters override ignores accuracy entirely', async () => {
    const candidate = {
      id: 'override-wins',
      location_latitude: LAT + metersToLatDelta(15),
      location_longitude: LNG,
      location_accuracy_m: 5,
    };
    supabase.queueResult('complaints', { data: [candidate], error: null });

    const result = await findNearbyDuplicateComplaint({
      supabase, category: 'pothole', latitude: LAT, longitude: LNG, accuracyMeters: 5, radiusMeters: 20,
    });
    expect(result.id).toBe('override-wins');
    expect(result._effectiveRadiusMeters).toBe(20);
  });
});

describe('scoreCandidate', () => {
  test('a closer candidate with a matching hash scores higher than a farther one with a mismatched hash', () => {
    const close = scoreCandidate({
      distance: 2, radius: 40, photoHash: 'ffffffffffffffff', candidateHash: 'ffffffffffffffff',
      candidateDynamicState: null, category: 'pothole',
    });
    const far = scoreCandidate({
      distance: 38, radius: 40, photoHash: 'ffffffffffffffff', candidateHash: '0000000000000000',
      candidateDynamicState: null, category: 'pothole',
    });
    expect(close.matchScore).toBeGreaterThan(far.matchScore);
  });

  test('missing hash/severity evidence scores neutrally rather than penalizing', () => {
    const withEvidence = scoreCandidate({
      distance: 5, radius: 40, photoHash: 'ffffffffffffffff', candidateHash: 'ffffffffffffffff',
      candidateDynamicState: null, category: 'pothole',
    });
    const withoutEvidence = scoreCandidate({
      distance: 5, radius: 40, photoHash: null, candidateHash: null,
      candidateDynamicState: null, category: 'pothole',
    });
    // Same distance, but no hash evidence -> neutral (0.5) hash score
    // instead of a perfect one, so it should score lower, not equal.
    expect(withoutEvidence.matchScore).toBeLessThan(withEvidence.matchScore);
    expect(withoutEvidence.breakdown.hashScore).toBe(0.5);
  });

  test('a candidate whose forecast is way off from the new baseline severity scores lower on consistency', () => {
    const consistent = scoreCandidate({
      distance: 5, radius: 40, photoHash: null, candidateHash: null,
      candidateDynamicState: { level: 0, varLevel: 0.05, varSlope: 0.01, covLevelSlope: 0 }, // logit(0.5)=0
      category: 'pothole',
    });
    const inconsistent = scoreCandidate({
      distance: 5, radius: 40, photoHash: null, candidateHash: null,
      candidateDynamicState: { level: 4, varLevel: 0.05, varSlope: 0.01, covLevelSlope: 0 }, // far from any plausible baseline
      category: 'pothole',
    });
    expect(consistent.breakdown.severityScore).toBeGreaterThan(inconsistent.breakdown.severityScore);
  });
});

describe('findNearbyDuplicateComplaint with photoHash (likelihood-based assignment)', () => {
  let supabase;
  beforeEach(() => { supabase = createSupabaseMock(); });

  test('picks the visually-similar candidate over a nearer but visually-different one', async () => {
    const nearButDifferent = {
      id: 'near-different',
      location_latitude: LAT + metersToLatDelta(5),
      location_longitude: LNG,
    };
    const fartherButSimilar = {
      id: 'far-similar',
      location_latitude: LAT + metersToLatDelta(30),
      location_longitude: LNG,
    };
    supabase.queueResult('complaints', { data: [nearButDifferent, fartherButSimilar], error: null });
    supabase.queueResult('hazard_measurements', {
      data: [
        { complaint_id: 'near-different', crop_phash: '0000000000000000', measured_at: '2024-01-01T00:00:00Z' },
        { complaint_id: 'far-similar', crop_phash: 'ffffffffffffffff', measured_at: '2024-01-01T00:00:00Z' },
      ],
      error: null,
    });

    const result = await findNearbyDuplicateComplaint({
      supabase, category: 'pothole', latitude: LAT, longitude: LNG,
      photoHash: 'ffffffffffffffff',
    });
    expect(result.id).toBe('far-similar');
    expect(result._candidateScores).toHaveLength(2);
    expect(result._matchScore).toBeGreaterThanOrEqual(MATCH_SCORE_THRESHOLD);
  });

  test('creates a new complaint (returns null) when even the best in-radius candidate scores below threshold', async () => {
    const candidate = {
      id: 'weak-match',
      location_latitude: LAT + metersToLatDelta(39), // near the radius edge -> low distance score
      location_longitude: LNG,
    };
    supabase.queueResult('complaints', { data: [candidate], error: null });
    supabase.queueResult('hazard_measurements', {
      data: [{ complaint_id: 'weak-match', crop_phash: '0000000000000000', measured_at: '2024-01-01T00:00:00Z' }],
      error: null,
    });

    const result = await findNearbyDuplicateComplaint({
      supabase, category: 'pothole', latitude: LAT, longitude: LNG,
      photoHash: 'ffffffffffffffff', // maximally different from the stored hash
    });
    expect(result).toBeNull();
  });

  test('without a photoHash, falls back to plain nearest-in-radius matching (no scoring query at all)', async () => {
    const candidate = { id: 'plain-match', location_latitude: LAT + metersToLatDelta(10), location_longitude: LNG };
    supabase.queueResult('complaints', { data: [candidate], error: null });

    const result = await findNearbyDuplicateComplaint({
      supabase, category: 'pothole', latitude: LAT, longitude: LNG,
    });
    expect(result.id).toBe('plain-match');
    expect(result._matchScore).toBeUndefined();
    // Only the one 'complaints' query - no hazard_measurements lookup.
    expect(supabase.getCalls().filter((c) => c.table === 'hazard_measurements')).toHaveLength(0);
  });
});
