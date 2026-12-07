/**
 * Weak, resolution-independent severity measurement for GROWING_TIME
 * categories (road_waterlogging, flooding, garbage_dumping, etc. -- see
 * hazardClassConfig.js's DETECTION_PROXY for why this exists and its
 * stated limitations). Reads instance_count straight from the `detections`
 * array that services/imageAnalysisService.js's validateImageWithRoboflow
 * already returns on EVERY submission -- initial or duplicate -- so this
 * needs no extra Roboflow call and no new infrastructure.
 */

const axios = require('axios');
const priorityConfig = require('../priorityConfig');
const { getHazardClass, HAZARD_CLASSES, DETECTION_PROXY } = require('./hazardClassConfig');
const { detectionCountSeverity } = require('./severityIndex');
const { recordHazardMeasurement } = require('./hazardMeasurementStore');
const { computeImageHash } = require('../perceptualHash');

/**
 * Best-effort whole-photo hash for the duplicate matcher (see
 * perceptualHash.js and duplicateComplaintService.js) -- same fail-soft
 * convention as potholeGeometryService.js's identical helper.
 */
async function safeComputeImageHash(imageUrl) {
  try {
    const res = await axios.get(imageUrl, { responseType: 'arraybuffer', timeout: 15000 });
    return await computeImageHash(Buffer.from(res.data));
  } catch (err) {
    console.error('⚠️ Could not hash image for duplicate matching (continuing without it):', err.message);
    return null;
  }
}

/**
 * @param complaintId
 * @param category - normalized complaint category
 * @param imageUrl - the submitted photo's URL, hashed for the duplicate
 *   matcher's visual-similarity check (see perceptualHash.js). Optional --
 *   skips hashing (not the measurement) when omitted.
 * @param imageValidation - the same object routes/complaints.js already
 *   has in scope (from validateImageWithRoboflow, forwarded by the client
 *   from its earlier call to /api/image-analysis/validate-image)
 * @param source - 'initial_report' | 'duplicate_photo'
 * @returns true if a measurement was recorded, false if this category/photo
 *   doesn't apply (not a GROWING_TIME category, or no matching detection).
 */
async function recordDetectionBasedMeasurement({ complaintId, category, imageUrl, imageValidation, source }) {
  if (getHazardClass(category) !== HAZARD_CLASSES.GROWING_TIME) return false;

  const detections = Array.isArray(imageValidation?.detections) ? imageValidation.detections : [];
  const normCategory = typeof category === 'string' ? category.trim().toLowerCase() : '';
  const matching = detections.find((d) => d?.class === normCategory);
  if (!matching) return false; // nothing to measure from this photo

  const baseSeverity = priorityConfig.getFallbackPriorityScore(category);
  const severityX = detectionCountSeverity(baseSeverity, matching.instance_count);
  const cropPhash = imageUrl ? await safeComputeImageHash(imageUrl) : null;

  await recordHazardMeasurement({
    complaintId,
    severityX,
    trustRho: DETECTION_PROXY.TRUST_RHO,
    source,
    rawPayload: {
      proxyType: 'detection_instance_count',
      instanceCount: matching.instance_count ?? 1,
      confidence: matching.confidence ?? null,
    },
    cropPhash,
  });
  return true;
}

module.exports = { recordDetectionBasedMeasurement };
