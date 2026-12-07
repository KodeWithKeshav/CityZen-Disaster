/**
 * Local Flood History -- "has this exact location flooded before, and how
 * did it behave" sourced from THIS app's own `incidents` table, not an
 * external historical-flood dataset.
 *
 * I looked for a free, keyless, simple point-query API for historical
 * flood occurrence and found none: the Dartmouth Flood Observatory is a
 * real, citable, CC0 global flood-event archive, but it's a MediaWiki site
 * with no confirmed lat/lon field and only a bulk Zenodo download of
 * unverified format -- not a point API. The Global Surface Water Explorer
 * (NASA/JRC) is real satellite data, but it's delivered as 10x10 degree
 * GeoTIFF tiles or via Google Earth Engine, not a REST point query -- a
 * GIS-processing lift out of proportion to this feature. NASA's Global
 * Flood Monitoring System's site was unreachable and unverifiable.
 *
 * So instead: as this deployment accumulates real incidents, THEY become
 * the "previous data in this location" signal -- genuinely real, growing,
 * and honestly sparse at first (see MIN_PRIOR_INCIDENTS_FOR_HISTORY in
 * floodRetentionConfig.js). Never throws.
 */

const { MIN_PRIOR_INCIDENTS_FOR_HISTORY } = require('./floodRetentionConfig');

const EARTH_RADIUS_KM = 6371;
const HISTORY_RADIUS_KM = 1;

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * @param {object} supabase - the app's Supabase client
 * @param {number} lat
 * @param {number} lon
 * @param {string} [excludeIncidentId] - don't let an incident count as its
 *   own history when it's the one currently being scored.
 */
async function getLocalFloodHistory(supabase, lat, lon, excludeIncidentId) {
  const latitude = Number(lat);
  const longitude = Number(lon);
  if (!supabase || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return { available: false, reason: 'invalid coordinates or no supabase client' };
  }

  try {
    const { data, error } = await supabase
      .from('incidents')
      .select('id, centroid_latitude, centroid_longitude, retention_index')
      .not('retention_index', 'is', null);
    if (error) throw error;

    const nearby = (data || []).filter((row) => {
      if (excludeIncidentId && row.id === excludeIncidentId) return false;
      const rLat = Number(row.centroid_latitude);
      const rLon = Number(row.centroid_longitude);
      if (!Number.isFinite(rLat) || !Number.isFinite(rLon)) return false;
      return haversineKm(latitude, longitude, rLat, rLon) <= HISTORY_RADIUS_KM;
    });

    if (nearby.length < MIN_PRIOR_INCIDENTS_FOR_HISTORY) {
      return {
        available: false,
        reason: `only ${nearby.length} prior incident(s) with a computed retention index within ${HISTORY_RADIUS_KM}km -- need at least ${MIN_PRIOR_INCIDENTS_FOR_HISTORY} for a meaningful local history signal`,
        priorIncidentCount: nearby.length,
      };
    }

    const averageRetentionIndex = nearby.reduce((sum, r) => sum + Number(r.retention_index), 0) / nearby.length;

    return {
      available: true,
      priorIncidentCount: nearby.length,
      averageRetentionIndex,
      radiusKm: HISTORY_RADIUS_KM,
    };
  } catch (err) {
    return { available: false, reason: err.message };
  }
}

module.exports = { getLocalFloodHistory, HISTORY_RADIUS_KM };
