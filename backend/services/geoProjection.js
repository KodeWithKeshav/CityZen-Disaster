/**
 * Turns a pothole's camera-relative ground offset (potholeGeometryMath.js's
 * groundOffsetRightM/groundOffsetForwardM -- "X meters to the phone's right,
 * Z meters in front of it") plus the phone's compass heading at capture time
 * into a world-frame offset (meters north/east), then into an absolute
 * lat/lng. This is what lets duplicateComplaintService.js compare a
 * pothole's own estimated position instead of just the submitting phone's
 * raw GPS fix -- see its module doc for why that matters.
 *
 * Pure functions, no I/O -- same "directly unit-testable" discipline as
 * potholeGeometryMath.js.
 */

const METERS_PER_DEGREE_LAT = 111320;

function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

/**
 * Rotates a camera-relative (right, forward) offset into world-frame
 * (east, north) meters, given the compass heading (degrees, 0 = north,
 * clockwise) the phone's camera was facing at capture time.
 *
 * Derivation: facing due north (heading 0), "forward" IS north and "right"
 * IS east, so north=forward, east=right. Rotating the heading clockwise by
 * theta rotates (right, forward) by the same angle: east = right*cos(theta)
 * + forward*sin(theta), north = -right*sin(theta) + forward*cos(theta).
 */
function rotateGroundOffsetToWorld({ rightM, forwardM, headingDeg }) {
  if (
    !Number.isFinite(rightM) || !Number.isFinite(forwardM) || !Number.isFinite(headingDeg)
  ) {
    return null;
  }
  const theta = degToRad(headingDeg);
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  return {
    eastM: rightM * cosT + forwardM * sinT,
    northM: -rightM * sinT + forwardM * cosT,
  };
}

/**
 * Offsets a lat/lng by a world-frame (north, east) meter displacement.
 * Flat-earth approximation (fine at the scale of a single photo's ground
 * offset, a few meters at most) -- same convention as
 * duplicateComplaintService.js's own METERS_PER_DEGREE_LAT.
 */
function projectWorldPosition({ latitude, longitude, northM, eastM }) {
  if (
    !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
    !Number.isFinite(northM) || !Number.isFinite(eastM)
  ) {
    return null;
  }
  const metersPerDegreeLon = METERS_PER_DEGREE_LAT * Math.cos(degToRad(latitude));
  const deltaLat = northM / METERS_PER_DEGREE_LAT;
  const deltaLon = Math.abs(metersPerDegreeLon) < 1e-6 ? 0 : eastM / metersPerDegreeLon;
  return {
    latitude: latitude + deltaLat,
    longitude: longitude + deltaLon,
  };
}

module.exports = { rotateGroundOffsetToWorld, projectWorldPosition, METERS_PER_DEGREE_LAT };
