/**
 * Disaster-side pothole geometry estimation -- reuses the civic app's
 * already-built, already-tested homography+depth pipeline instead of
 * reinventing it:
 *   - runPotholeGeometryWorkflow (imageAnalysisService.js): a read-only call
 *     to the existing, untouched "CityZen Pothole Geometry" Roboflow
 *     workflow (env ROBOFLOW_GEOMETRY_WORKFLOW, unchanged).
 *   - estimateGeometry / potholeGeometryConfig (potholeGeometryMath.js):
 *     pure math, no I/O, reused unchanged.
 *   - geometryToSeverity (dynamicPriority/severityIndex.js): pure scoring
 *     function only -- this does NOT reconnect the disconnected Kalman
 *     trend-filter engine (no cron, no hazardMeasurementStore writes here).
 *
 * Unlike potholeGeometryService.js (civic), this does not persist anything
 * itself -- it returns a result for routes/disaster/observations.js to fold
 * into the NEW schema's observations.verification_result and
 * incident_evidence_log rows, alongside the AHP priority engine.
 */

const { runPotholeGeometryWorkflow } = require('../imageAnalysisService');
const { estimateGeometry } = require('../potholeGeometryMath');
const geometryConfig = require('../potholeGeometryConfig');
const { geometryToSeverity } = require('../dynamicPriority/severityIndex');

const MIN_PLAUSIBLE_TILT_DEG = -10;
const MAX_PLAUSIBLE_TILT_DEG = 100;

function sanitizeDeviceTilt(deviceTilt) {
  if (typeof deviceTilt !== 'number' || !Number.isFinite(deviceTilt)) return null;
  if (deviceTilt < MIN_PLAUSIBLE_TILT_DEG || deviceTilt > MAX_PLAUSIBLE_TILT_DEG) return null;
  return deviceTilt;
}

/**
 * @param {string} imageUrl
 * @param {string} hazardTypeCode - only 'pothole' is applicable; any other
 *   value returns {status: 'not_applicable'} rather than silently skipping,
 *   so callers can tell "no geometry data" apart from "not attempted".
 * @param {number} [deviceTiltDeg] - real IMU tilt reading, if the client
 *   sent one; falls back to potholeGeometryConfig's assumed default.
 */
async function estimatePotholeGeometry(imageUrl, hazardTypeCode, deviceTiltDeg) {
  const normHazard = typeof hazardTypeCode === 'string' ? hazardTypeCode.trim().toLowerCase() : '';
  if (normHazard !== 'pothole') {
    return { status: 'not_applicable' };
  }
  if (!imageUrl) {
    return { status: 'failed', error: 'No image URL available' };
  }

  try {
    const instances = await runPotholeGeometryWorkflow(imageUrl);
    if (!Array.isArray(instances) || instances.length === 0) {
      return { status: 'failed', error: 'No pothole mask found by the geometry workflow' };
    }

    // Multiple pothole instances in one photo: use the highest-confidence
    // one, consistent with the civic app's convention.
    const best = instances.reduce((a, b) => ((b.confidence ?? 0) > (a.confidence ?? 0) ? b : a));

    const tilt = sanitizeDeviceTilt(deviceTiltDeg);
    const camera = tilt != null
      ? {
          CAMERA_HEIGHT_M: geometryConfig.CAMERA_HEIGHT_M,
          CAMERA_TILT_DEG: tilt,
          HORIZONTAL_FOV_DEG: geometryConfig.HORIZONTAL_FOV_DEG,
          VERTICAL_FOV_DEG: geometryConfig.VERTICAL_FOV_DEG,
          tiltSource: 'device_imu',
        }
      : {
          CAMERA_HEIGHT_M: geometryConfig.CAMERA_HEIGHT_M,
          CAMERA_TILT_DEG: geometryConfig.CAMERA_TILT_DEG,
          HORIZONTAL_FOV_DEG: geometryConfig.HORIZONTAL_FOV_DEG,
          VERTICAL_FOV_DEG: geometryConfig.VERTICAL_FOV_DEG,
          tiltSource: 'assumed_default',
        };

    const result = estimateGeometry(best, camera, geometryConfig);
    const severityX = geometryToSeverity({ depthCm: result.depthCm, areaCm2: result.areaCm2 });

    return {
      status: 'completed',
      result,
      severityX,
      geometryMethod: geometryConfig.GEOMETRY_METHOD_VERSION,
    };
  } catch (err) {
    return { status: 'failed', error: err.message };
  }
}

module.exports = { estimatePotholeGeometry };
