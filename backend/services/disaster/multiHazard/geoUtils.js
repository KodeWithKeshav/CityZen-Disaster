/**
 * Shared geospatial and bounded-cache utilities for multi-hazard intelligence
 * services (services/disaster/multiHazard/*). Pure math + lightweight TTL map,
 * no external dependencies.
 */

const EARTH_RADIUS_M = 6371000;
const METERS_PER_DEG_LAT = 111320;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function haversineKm(lat1, lon1, lat2, lon2) {
  return haversineMeters(lat1, lon1, lat2, lon2) / 1000;
}

/**
 * Shortest distance in meters from point P(lat, lon) to a polyline of
 * GeoJSON [lon, lat] coordinates (local equirectangular projection -- accurate
 * to <0.5% over city-scale <50km routes).
 */
function minDistanceToPolylineMeters(lat, lon, coordsLonLat) {
  if (!Array.isArray(coordsLonLat) || coordsLonLat.length === 0) return Infinity;
  const cosLat = Math.cos(toRad(lat));
  const toXY = (la, lo) => ({
    x: (lo - lon) * METERS_PER_DEG_LAT * cosLat,
    y: (la - lat) * METERS_PER_DEG_LAT,
  });

  if (coordsLonLat.length === 1) {
    const [lo, la] = coordsLonLat[0];
    return haversineMeters(lat, lon, la, lo);
  }

  let best = Infinity;
  for (let i = 0; i < coordsLonLat.length - 1; i++) {
    const [lo1, la1] = coordsLonLat[i];
    const [lo2, la2] = coordsLonLat[i + 1];
    const a = toXY(la1, lo1);
    const b = toXY(la2, lo2);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0) {
      t = Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / lenSq));
    }
    const px = a.x + t * dx;
    const py = a.y + t * dy;
    const dist = Math.sqrt(px * px + py * py);
    if (dist < best) best = dist;
  }
  return best;
}

/**
 * Build a small square GeoJSON Polygon ring ([[lon, lat], ...]) around a
 * point, used for OpenRouteService `options.avoid_polygons`.
 */
function buildBlockingPolygonRing(lat, lon, radiusM = 75) {
  const dLat = radiusM / METERS_PER_DEG_LAT;
  const cosLat = Math.max(0.1, Math.cos(toRad(lat)));
  const dLon = radiusM / (METERS_PER_DEG_LAT * cosLat);
  return [
    [lon - dLon, lat - dLat],
    [lon + dLon, lat - dLat],
    [lon + dLon, lat + dLat],
    [lon - dLon, lat + dLat],
    [lon - dLon, lat - dLat],
  ];
}

/**
 * Offset a coordinate away from a target point by `distanceM` meters along
 * the opposite bearing (used to pick a realistic neighborhood origin point
 * on the far side of a road-blocking incident relative to a hospital).
 */
function offsetOpposite(lat, lon, targetLat, targetLon, distanceM = 450) {
  const cosLat = Math.max(0.1, Math.cos(toRad(lat)));
  const dx = (targetLon - lon) * METERS_PER_DEG_LAT * cosLat;
  const dy = (targetLat - lat) * METERS_PER_DEG_LAT;
  const norm = Math.sqrt(dx * dx + dy * dy);
  if (norm < 1) {
    return { lat: lat + distanceM / METERS_PER_DEG_LAT, lon };
  }
  const ux = -dx / norm;
  const uy = -dy / norm;
  return {
    lat: lat + (uy * distanceM) / METERS_PER_DEG_LAT,
    lon: lon + (ux * distanceM) / (METERS_PER_DEG_LAT * cosLat),
  };
}

function createTtlCache(ttlMs = 10 * 60 * 1000, maxEntries = 100) {
  const store = new Map();
  return {
    get(key) {
      const entry = store.get(key);
      if (!entry) return null;
      if (Date.now() - entry.ts > ttlMs) {
        store.delete(key);
        return null;
      }
      return entry.value;
    },
    set(key, value) {
      if (store.size >= maxEntries && !store.has(key)) {
        store.delete(store.keys().next().value);
      }
      store.set(key, { value, ts: Date.now() });
    },
    clear() {
      store.clear();
    },
  };
}

module.exports = {
  haversineMeters,
  haversineKm,
  minDistanceToPolylineMeters,
  buildBlockingPolygonRing,
  offsetOpposite,
  createTtlCache,
};

