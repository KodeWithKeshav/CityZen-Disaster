/**
 * Whole-photo perceptual similarity (average hash / aHash), used by
 * duplicateComplaintService.js as a visual safety check alongside the
 * position-based match: two different hazards a few meters apart (see that
 * file's module doc) usually just don't look alike, even from different
 * angles, so a large hash distance is real evidence against merging two
 * reports, on top of (not instead of) the position check.
 *
 * Deliberately hashes the WHOLE submitted photo rather than cropping to the
 * Roboflow-detected bounding box: the box is only available after running
 * the (pothole-only) geometry workflow or isn't available at all for other
 * categories' general validation detections, and the match decision in
 * duplicateComplaintService.js has to run before that workflow would run
 * for a brand-new submission (see that file and potholeGeometryService.js
 * for why - reordering the submit flow to always run geometry first was
 * explicitly scoped out as a separate, riskier change). Hashing the whole
 * photo uniformly keeps both sides of every comparison on the same basis
 * and needs no bbox at all, at the cost of being a coarser signal than a
 * tight crop would be - a stated tradeoff, not a hidden one.
 *
 * No new external service - just sharp (already a dependency) resizing to a
 * tiny grayscale thumbnail.
 */

const sharp = require('sharp');

// 8x8 -> 64-bit hash, the standard aHash size (enough bits to be a
// meaningful signal, small enough that near-identical photos taken a few
// seconds apart under slightly different light/angle still land close).
const HASH_SIZE = 8;
const HASH_BIT_COUNT = HASH_SIZE * HASH_SIZE;

// Maximum Hamming distance (out of 64 bits) still treated as "looks like the
// same hazard". Conventionally, aHash distances under ~10 (≈15% of bits)
// indicate genuinely similar images; beyond ~20 they're typically unrelated
// photos. 12 is a deliberately cautious middle value - this is a guard
// against obviously-different hazards, not a precise same/different
// classifier, so it leans toward not blocking a legitimate duplicate over a
// photo taken from an unusual angle. Engineering default, tunable.
const PERCEPTUAL_HASH_MAX_DISTANCE = 12;

/**
 * Packs a flat array of HASH_BIT_COUNT grayscale samples (0-255) into a hex
 * hash string: each bit is 1 if its pixel is >= the sample mean, else 0 -
 * the classic average-hash algorithm. Pure, no I/O - directly unit-testable
 * without image generation.
 */
function computeAverageHashFromGrayscale(pixels) {
  if (!Array.isArray(pixels) && !(pixels instanceof Uint8Array) && !Buffer.isBuffer(pixels)) {
    throw new TypeError('computeAverageHashFromGrayscale expects an array-like of grayscale samples');
  }
  const n = pixels.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += pixels[i];
  const mean = sum / n;

  let bits = '';
  for (let i = 0; i < n; i++) bits += pixels[i] >= mean ? '1' : '0';

  let hex = '';
  for (let i = 0; i < bits.length; i += 4) {
    hex += parseInt(bits.slice(i, i + 4).padEnd(4, '0'), 2).toString(16);
  }
  return hex;
}

/**
 * Hamming distance (bit differences) between two hex hash strings produced
 * by computeAverageHashFromGrayscale. Returns Infinity for anything
 * incomparable (missing/malformed hash) so callers never mistake "we don't
 * know" for "these match" - same fail-safe convention as
 * computeEffectiveRadius's fallback in duplicateComplaintService.js.
 */
function hammingDistance(hashA, hashB) {
  if (typeof hashA !== 'string' || typeof hashB !== 'string' || hashA.length !== hashB.length || hashA.length === 0) {
    return Infinity;
  }
  let distance = 0;
  for (let i = 0; i < hashA.length; i++) {
    const a = parseInt(hashA[i], 16);
    const b = parseInt(hashB[i], 16);
    if (Number.isNaN(a) || Number.isNaN(b)) return Infinity;
    let x = a ^ b;
    while (x) {
      distance += x & 1;
      x >>= 1;
    }
  }
  return distance;
}

/**
 * Computes the whole-photo average hash for one image buffer. Resizes with
 * `fit: 'fill'` (ignoring aspect ratio) since aHash only cares about the
 * relative light/dark pattern, not true proportions.
 *
 * @param {Buffer} imageBuffer
 * @returns {Promise<string|null>} hex hash, or null if the image can't be
 *   decoded (caller should treat this the same as "no hash available").
 */
async function computeImageHash(imageBuffer) {
  try {
    const { data } = await sharp(imageBuffer)
      .resize(HASH_SIZE, HASH_SIZE, { fit: 'fill' })
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return computeAverageHashFromGrayscale(data);
  } catch (err) {
    console.error('❌ Perceptual hash computation failed:', err.message);
    return null;
  }
}

module.exports = {
  HASH_SIZE,
  HASH_BIT_COUNT,
  PERCEPTUAL_HASH_MAX_DISTANCE,
  computeAverageHashFromGrayscale,
  hammingDistance,
  computeImageHash,
};
