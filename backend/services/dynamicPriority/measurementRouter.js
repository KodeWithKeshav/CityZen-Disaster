/**
 * One entry point routes/complaints.js calls for every photo (initial
 * submission or a duplicate's repeat photo) that might be worth measuring
 * for the dynamic priority engine -- picks between the two measurement
 * paths that exist today based on the complaint's category:
 *
 *  - GROWING_MEASURABLE (pothole): true homography/depth geometry via
 *    potholeGeometryService.js (services/potholeGeometryMath.js) -- the
 *    only category with a dedicated Roboflow geometry workflow today.
 *  - GROWING_TIME (waterlogging, garbage dumping, etc.): the weaker
 *    detection-instance-count proxy via detectionMeasurement.js.
 *  - CHRONIC / TRANSIENT: no per-photo measurement needed -- their
 *    severity is a deterministic function of elapsed time
 *    (severityIndex.js), computed directly by recomputeJob.js.
 *
 * Adding true geometry for a GROWING_TIME category later (once its
 * Roboflow workflow is extended to emit real instances) is then just
 * moving it from one branch below to the other -- hazardClassConfig.js's
 * HAZARD_CLASS_MAP already describes every category's intended treatment
 * independent of which measurement path backs it today.
 */

const potholeGeometryService = require('../potholeGeometryService');
const { recordDetectionBasedMeasurement } = require('./detectionMeasurement');
const { getHazardClass, HAZARD_CLASSES } = require('./hazardClassConfig');

const GEOMETRY_PIPELINE_CATEGORIES = new Set(['pothole']);

/**
 * @param source - 'initial_report' | 'duplicate_photo'
 * @param deviceHeading - compass heading (degrees) at capture time, used
 *   only by the pothole geometry pipeline to project a world position (see
 *   potholeGeometryService.js / geoProjection.js). Optional.
 * @param latitude/longitude/accuracyMeters - the submitting phone's own GPS
 *   fix, forwarded so the pothole pipeline can turn a ground offset into an
 *   absolute estimated position. Optional.
 */
async function recordRepeatPhotoMeasurement({
  complaintId, category, imageUrl, imageValidation, deviceTilt, source,
  deviceHeading, latitude, longitude, accuracyMeters,
}) {
  if (!complaintId || !imageUrl) return;

  const hazardClass = getHazardClass(category);
  const normCategory = typeof category === 'string' ? category.trim().toLowerCase() : '';

  if (hazardClass === HAZARD_CLASSES.GROWING_MEASURABLE && GEOMETRY_PIPELINE_CATEGORIES.has(normCategory)) {
    await potholeGeometryService.estimateAndPersistGeometry({
      complaintId,
      imageUrl,
      category,
      primaryClass: imageValidation?.primaryClass || null,
      deviceTilt,
      deviceHeading,
      phoneLatitude: latitude,
      phoneLongitude: longitude,
      gpsAccuracyM: accuracyMeters,
      measurementSource: source,
    });
    return;
  }

  if (hazardClass === HAZARD_CLASSES.GROWING_TIME) {
    await recordDetectionBasedMeasurement({ complaintId, category, imageUrl, imageValidation, source });
  }

  // CHRONIC/TRANSIENT and any GROWING_MEASURABLE category without a real
  // geometry pipeline yet (e.g. the generic "road_damage" fallback):
  // nothing to measure from this photo -- recomputeJob.js derives their
  // severity from elapsed time directly.
}

module.exports = { recordRepeatPhotoMeasurement };
