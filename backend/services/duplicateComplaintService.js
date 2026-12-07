/**
 * Finds an existing, still-open complaint that's plausibly the same real-
 * world issue as a new submission, so routes/complaints.js's /submit can
 * upvote it (see services/voteService.js's castUpvote) instead of creating
 * a duplicate row. V1 heuristic: same category, within an accuracy-aware
 * radius of each other (see computeEffectiveRadius below), not already
 * resolved/rejected.
 *
 * This is still a proximity+category proxy, not true same-issue detection -
 * two distinct potholes a few meters apart, both with poor GPS fixes, can
 * still incorrectly match. Two things narrow that false-merge window using
 * data this app already has or can cheaply compute, before falling back to
 * a flat 40m check:
 *
 *  1. Accuracy-aware radius: each report's own GPS accuracy (locationData.
 *     accuracy, stored as location_accuracy_m - see database/
 *     add_location_accuracy_to_complaints.sql) shrinks the match radius
 *     instead of using a flat 40m regardless of how precise the fix was.
 *  2. Ground-position matching (potholes only): once a prior geometry
 *     measurement has recorded a candidate's projected real-world position
 *     (pothole_estimated_latitude/longitude - see potholeGeometryService.js
 *     and geoProjection.js, database/add_pothole_estimated_position_columns.sql),
 *     that position (and its own uncertainty) is used for the distance
 *     check in place of the candidate's raw phone GPS fix, which can be a
 *     few meters off from where the pothole itself actually is.
 *
 * Neither eliminates the problem (two precise-GPS reports of two different
 * nearby potholes, or two geometrically similar ones, can still match);
 * trendFilter.js's innovation gating is the safety net for whatever slips
 * through.
 *
 * LIKELIHOOD-BASED ASSIGNMENT: when the new submission's photo hash is
 * available (see perceptualHash.js), this stops picking the single nearest
 * in-radius candidate unconditionally and instead scores every in-radius
 * candidate on three signals -- position, visual similarity, and whether
 * the new reading is consistent with that candidate's own forecast trend
 * (see scoreCandidate below) -- and only merges into the best-scoring one,
 * and only if that score clears MATCH_SCORE_THRESHOLD. Below threshold, a
 * new complaint is created instead, even if something was technically in
 * radius. Without a photo hash (no image, or hashing failed), this falls
 * back to the plain nearest-in-radius behavior from before this scoring
 * existed, so a text-only or photo-less submission still matches as it
 * always has.
 */

const { getFallbackPriorityScore } = require('./priorityConfig');
const { standardizedInnovation } = require('./dynamicPriority/trendFilter');
const { hammingDistance, HASH_BIT_COUNT } = require('./perceptualHash');

// Ceiling and fallback: matches this app's existing "street-level"
// location-privacy radius (~25m, see LocationService/ChatbotKnowledgeBase)
// with a little slack for GPS drift between two separate citizens'
// reports of the same spot. Used as-is whenever either report's GPS
// accuracy is unknown (older clients, GPS unavailable), same as the
// previous flat-40m behavior.
const DUPLICATE_RADIUS_M = 40;

// Floor: even if both reports have excellent GPS accuracy (e.g. ~1m), two
// genuinely distinct hazards are rarely closer than this, and a radius of
// a couple of meters would make the matcher too sensitive to ordinary GPS
// jitter between two reports of the very same spot.
const MIN_DUPLICATE_RADIUS_M = 8;

const EARTH_RADIUS_M = 6371000;
const METERS_PER_DEGREE_LAT = 111320;

// --- Likelihood-based assignment (scoreCandidate) -------------------------
// Three signals, weighted and summed to one 0-1 match score. Weights are
// engineering defaults (same documented-not-fitted convention as every
// other constant in this file), ordered by how directly verified each
// signal is: position is the most direct, visual similarity the next most
// direct real-world check, and severity-consistency is the weakest (the new
// submission's own severity isn't measured yet at match time - see below -
// so it's a proxy comparison, not a real reading-vs-reading check).
const MATCH_WEIGHT_DISTANCE = 0.45;
const MATCH_WEIGHT_HASH = 0.35;
const MATCH_WEIGHT_SEVERITY_CONSISTENCY = 0.20;

// Below this combined score, treat even the best in-radius candidate as not
// a real match and create a new complaint instead. 0.5 means "a candidate
// that's merely at the edge of its radius with no hash/severity signal
// available would land right at the threshold" - deliberately the
// no-extra-evidence breakeven point, so photo/severity evidence is what
// actually decides a borderline case either way.
const MATCH_SCORE_THRESHOLD = 0.5;

// Trust assigned to the new submission's own severity when scoring
// consistency against a candidate's trend filter (see scoreCandidate). Low
// and fixed: at match time we only have the category's static baseline
// severity (priorityConfig.getFallbackPriorityScore), not a real
// measurement of THIS photo -- the real measurement is recorded after the
// merge/create decision (see routes/complaints.js). This is a deliberately
// weak proxy, not a real reading, hence the low trust and low match weight
// above.
const NEW_SUBMISSION_SEVERITY_TRUST_PROXY = 0.3;

/**
 * Converts "how many standard deviations off" into a 0-1 score: 0 SDs -> 1,
 * growing SDs -> decaying toward 0. 1/(1+|z|/2) is a smooth, bounded decay
 * with no fitted meaning beyond "roughly consistent (z<1) scores high,
 * clearly inconsistent (z>4) scores low" -- same engineering-default
 * convention as the weights above.
 */
function severityConsistencyScore(standardizedZ) {
  if (!Number.isFinite(standardizedZ)) return 0.5; // unknown -> neutral, same as a missing hash
  return 1 / (1 + Math.abs(standardizedZ) / 2);
}

/**
 * Combined 0-1 match score for one in-radius candidate.
 * @param distance/radius - position signal (already accuracy-aware).
 * @param photoHash - the NEW submission's whole-photo hash, or null.
 * @param candidateHash - the candidate's latest stored hash, or null.
 * @param candidateDynamicState - the candidate's trendFilter state
 *   (complaints.dynamic_state), or null if it's never been recomputed yet.
 * @param category - used to derive the new submission's baseline severity
 *   proxy (see NEW_SUBMISSION_SEVERITY_TRUST_PROXY above).
 */
function scoreCandidate({ distance, radius, photoHash, candidateHash, candidateDynamicState, category }) {
  const distanceScore = Math.max(0, Math.min(1, 1 - distance / radius));

  let hashScore = 0.5; // neutral: no hash evidence either way
  let hashDistance = null;
  if (photoHash && candidateHash) {
    hashDistance = hammingDistance(photoHash, candidateHash);
    hashScore = Number.isFinite(hashDistance)
      ? Math.max(0, Math.min(1, 1 - hashDistance / HASH_BIT_COUNT))
      : 0.5;
  }

  let severityScore = 0.5; // neutral: candidate has no forecast yet
  let standardizedZ = null;
  if (candidateDynamicState) {
    const baselineSeverity = getFallbackPriorityScore(category);
    standardizedZ = standardizedInnovation(
      candidateDynamicState, baselineSeverity, NEW_SUBMISSION_SEVERITY_TRUST_PROXY
    ).standardized;
    severityScore = severityConsistencyScore(standardizedZ);
  }

  const matchScore =
    distanceScore * MATCH_WEIGHT_DISTANCE +
    hashScore * MATCH_WEIGHT_HASH +
    severityScore * MATCH_WEIGHT_SEVERITY_CONSISTENCY;

  return {
    matchScore,
    breakdown: { distanceScore, hashScore, hashDistance, severityScore, standardizedZ },
  };
}

/**
 * Accuracy-aware match radius for one candidate pair: the sum of both
 * reports' own GPS accuracy (how far off each one might really be),
 * clamped to [MIN_DUPLICATE_RADIUS_M, DUPLICATE_RADIUS_M]. Falls back to
 * the flat DUPLICATE_RADIUS_M ceiling when either side's accuracy isn't
 * known, matching this function's previous (pre-accuracy-aware) behavior.
 */
function computeEffectiveRadius(accuracyAMeters, accuracyBMeters) {
  const a = Number.isFinite(accuracyAMeters) && accuracyAMeters > 0 ? accuracyAMeters : null;
  const b = Number.isFinite(accuracyBMeters) && accuracyBMeters > 0 ? accuracyBMeters : null;
  if (a === null || b === null) return DUPLICATE_RADIUS_M;
  return Math.min(DUPLICATE_RADIUS_M, Math.max(MIN_DUPLICATE_RADIUS_M, a + b));
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.min(
    1,
    Math.max(
      0,
      Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
    )
  );
  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function parseFiniteCoord(val, min, max) {
  if (typeof val !== 'number' && (typeof val !== 'string' || val.trim() === '')) return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

/**
 * @param accuracyMeters - the NEW submission's own reported GPS accuracy
 *   (locationData.accuracy from routes/complaints.js), used to narrow the
 *   match radius per-candidate via computeEffectiveRadius. Omit/null when
 *   unknown - falls back to the flat DUPLICATE_RADIUS_M ceiling, same as
 *   before this parameter existed.
 * @param radiusMeters - explicit override that replaces accuracy-aware
 *   radius computation entirely (used by tests, and available to callers
 *   that want a fixed radius regardless of either report's GPS accuracy).
 * @param photoHash - the new submission's whole-photo perceptual hash (see
 *   perceptualHash.js), or null/omitted. When provided, enables
 *   likelihood-based scoring across ALL in-radius candidates (see module
 *   doc); when absent, falls back to picking the single nearest in-radius
 *   candidate as before.
 * @returns the matching complaint (with `_distanceMeters`,
 *   `_effectiveRadiusMeters`, and -- only when photoHash was provided --
 *   `_matchScore`/`_scoreBreakdown`/`_candidateScores` for audit), or null
 *   if none found within range (or, with photoHash, none scored above
 *   MATCH_SCORE_THRESHOLD).
 */
async function findNearbyDuplicateComplaint({
  supabase,
  category,
  latitude,
  longitude,
  accuracyMeters = null,
  radiusMeters,
  photoHash = null,
} = {}) {
  const lat = parseFiniteCoord(latitude, -90, 90);
  const lon = parseFiniteCoord(longitude, -180, 180);
  if (!supabase || !category || lat === null || lon === null) return null;

  const hasExplicitRadius = Number.isFinite(radiusMeters);
  // The widest radius any candidate could still match at, used only for
  // the cheap bounding-box pre-filter below - the real per-candidate check
  // (accuracy-aware unless radiusMeters was explicitly passed) happens in
  // the loop.
  const prefilterRadius = hasExplicitRadius ? radiusMeters : DUPLICATE_RADIUS_M;

  // Cheap bounding-box pre-filter in SQL (lat/lng deltas for the radius),
  // then exact Haversine distance in JS for the (small) candidate set -
  // this table has no PostGIS geometry column to do it server-side.
  const latDelta = prefilterRadius / METERS_PER_DEGREE_LAT;
  const metersPerDegreeLon = METERS_PER_DEGREE_LAT * Math.cos((lat * Math.PI) / 180);
  const lonDelta = Math.abs(metersPerDegreeLon) < 1e-6 ? 180 : Math.min(180, prefilterRadius / metersPerDegreeLon);

  const { data: candidates, error } = await supabase
    .from('complaints')
    .select('*')
    .eq('category', category)
    .not('status', 'in', '(resolved,completed,rejected,cancelled)')
    .gte('location_latitude', lat - latDelta)
    .lte('location_latitude', lat + latDelta)
    .gte('location_longitude', lon - lonDelta)
    .lte('location_longitude', lon + lonDelta);

  if (error) {
    console.error('❌ Duplicate-complaint lookup failed (continuing as no-duplicate):', error.message);
    return null;
  }
  if (!candidates || candidates.length === 0) return null;

  const inRange = []; // { candidate, distance, radius }
  for (const candidate of candidates) {
    // Prefer the candidate's own geometry-projected position (potholes
    // only, once a prior measurement computed one - see
    // potholeGeometryService.js/geoProjection.js) over its raw phone GPS fix,
    // since the pothole's actual position can be a few meters off from
    // where the citizen was standing. Falls back to the phone fix (and its
    // GPS accuracy) whenever no projected position has been recorded yet.
    const estimatedLat2 = parseFloat(candidate.pothole_estimated_latitude);
    const estimatedLon2 = parseFloat(candidate.pothole_estimated_longitude);
    const hasEstimatedPosition = !Number.isNaN(estimatedLat2) && !Number.isNaN(estimatedLon2);

    const lat2 = hasEstimatedPosition ? estimatedLat2 : parseFloat(candidate.location_latitude);
    const lon2 = hasEstimatedPosition ? estimatedLon2 : parseFloat(candidate.location_longitude);
    if (Number.isNaN(lat2) || Number.isNaN(lon2)) continue;

    const candidateAccuracy = hasEstimatedPosition
      ? Number(candidate.pothole_position_uncertainty_m)
      : Number(candidate.location_accuracy_m);

    const candidateRadius = hasExplicitRadius
      ? radiusMeters
      : computeEffectiveRadius(accuracyMeters, candidateAccuracy);

    const distance = haversineMeters(lat, lon, lat2, lon2);
    if (distance <= candidateRadius) {
      inRange.push({ candidate, distance, radius: candidateRadius });
    }
  }

  if (inRange.length === 0) return null;

  // No photo hash available (no image, or hashing failed upstream): keep
  // the original, simpler "nearest in-radius candidate wins" behavior
  // rather than scoring on signals we don't actually have.
  if (!photoHash) {
    const nearest = inRange.reduce((a, b) => (b.distance < a.distance ? b : a));
    return { ...nearest.candidate, _distanceMeters: nearest.distance, _effectiveRadiusMeters: nearest.radius };
  }

  // Likelihood-based assignment: one batched fetch of each in-range
  // candidate's latest stored measurement (for its photo hash), instead of
  // one query per candidate.
  const candidateIds = inRange.map((r) => r.candidate.id);
  const { data: latestMeasurements, error: measurementsError } = await supabase
    .from('hazard_measurements')
    .select('complaint_id, crop_phash, measured_at')
    .in('complaint_id', candidateIds)
    .order('measured_at', { ascending: false });

  if (measurementsError) {
    console.error('⚠️ hazard_measurements lookup for match scoring failed (scoring without hash evidence):', measurementsError.message);
  }

  const latestHashByComplaintId = {};
  for (const row of (latestMeasurements || [])) {
    if (!(row.complaint_id in latestHashByComplaintId)) {
      latestHashByComplaintId[row.complaint_id] = row.crop_phash || null;
    }
  }

  const candidateScores = inRange.map(({ candidate, distance, radius }) => {
    const { matchScore, breakdown } = scoreCandidate({
      distance,
      radius,
      photoHash,
      candidateHash: latestHashByComplaintId[candidate.id] || null,
      candidateDynamicState: candidate.dynamic_state || null,
      category,
    });
    return { candidate, distance, radius, matchScore, breakdown };
  });

  const best = candidateScores.reduce((a, b) => (b.matchScore > a.matchScore ? b : a));

  console.log(
    `🔎 Duplicate match scoring for a new ${category} report: ` +
    candidateScores.map((c) => `${c.candidate.id}=${c.matchScore.toFixed(2)}`).join(', ') +
    ` -> best=${best.candidate.id} (${best.matchScore.toFixed(2)}, threshold=${MATCH_SCORE_THRESHOLD})`
  );

  if (best.matchScore < MATCH_SCORE_THRESHOLD) return null;

  return {
    ...best.candidate,
    _distanceMeters: best.distance,
    _effectiveRadiusMeters: best.radius,
    _matchScore: best.matchScore,
    _scoreBreakdown: best.breakdown,
    _candidateScores: candidateScores.map((c) => ({ complaintId: c.candidate.id, matchScore: c.matchScore, breakdown: c.breakdown })),
  };
}

module.exports = {
  findNearbyDuplicateComplaint,
  computeEffectiveRadius,
  scoreCandidate,
  DUPLICATE_RADIUS_M,
  MIN_DUPLICATE_RADIUS_M,
  MATCH_SCORE_THRESHOLD,
};
