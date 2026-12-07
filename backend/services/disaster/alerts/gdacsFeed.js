/**
 * Free, keyless GDACS (Global Disaster Alert and Coordination System) feed
 * -- the third confirmed disaster alert source. Uses the public events-list
 * JSON API (no key/auth needed); field names below (eventtype, alertlevel,
 * fromdate/todate, geometry.coordinates as [lon, lat]) were confirmed live
 * against https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH
 * before writing this file.
 *
 * This feed is NOT limited to currently-active events (it returns a long
 * history, including events whose `todate` is far in the past, and
 * `iscurrent` is unreliable in practice) -- so unlike the USGS feed above,
 * this adapter filters client-side to flood/cyclone/earthquake events whose
 * date window plausibly still matters (todate within the last 3 days, or no
 * todate yet), matching the flood-first scope of this redesign.
 */

const axios = require('axios');

const GDACS_EVENTS_URL = 'https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH';
const REQUEST_TIMEOUT_MS = 10000;

// Flood-first scope: only these GDACS event types are surfaced (FL = flood,
// TC = tropical cyclone, EQ = earthquake). GDACS also reports drought (DR)
// and volcano (VO), out of scope for this version.
const RELEVANT_EVENT_TYPES = new Set(['FL', 'TC', 'EQ']);

const EVENT_TYPE_ALERT_TYPE = {
  FL: 'flood',
  TC: 'cyclone',
  EQ: 'earthquake',
};

const GDACS_ALERT_LEVEL_TO_SEVERITY = {
  Red: 'severe',
  Orange: 'moderate',
  Green: 'minor',
};

// Only surface events whose window plausibly still matters -- `iscurrent`
// on the live feed was observed false even for recent entries, so this
// adapter does its own recency filtering instead of trusting that field.
const STALE_EVENT_WINDOW_DAYS = 3;

function isRecentEnough(event) {
  const toDate = event?.properties?.todate ? new Date(event.properties.todate) : null;
  if (!toDate || Number.isNaN(toDate.getTime())) return true; // no end date yet -- still ongoing
  const daysSinceEnd = (Date.now() - toDate.getTime()) / (1000 * 60 * 60 * 24);
  return daysSinceEnd <= STALE_EVENT_WINDOW_DAYS;
}

async function fetchGdacsAlerts() {
  const response = await axios.get(GDACS_EVENTS_URL, { timeout: REQUEST_TIMEOUT_MS });
  const features = Array.isArray(response.data?.features) ? response.data.features : [];

  return features
    .filter((f) => RELEVANT_EVENT_TYPES.has(f.properties?.eventtype) && isRecentEnough(f))
    .map((feature) => {
      const props = feature.properties || {};
      const coords = feature.geometry?.coordinates || [];
      const [lon, lat] = coords;
      const alertType = EVENT_TYPE_ALERT_TYPE[props.eventtype] || 'other';
      const severity = GDACS_ALERT_LEVEL_TO_SEVERITY[props.alertlevel] || 'minor';
      const title = props.name || props.eventname || `${alertType} alert`;

      return {
        source: 'gdacs',
        alert_type: alertType,
        severity,
        title,
        description: props.description || props.htmldescription?.replace(/<[^>]+>/g, '') || `${title} (${props.country || 'location unknown'})`,
        latitude: Number(lat),
        longitude: Number(lon),
        radius_km: 100, // GDACS events span a country/region -- coarse, documented default
        event_time: props.fromdate ? new Date(props.fromdate).toISOString() : null,
        raw_payload: feature,
        external_id: `gdacs:${props.eventid}:${props.episodeid || ''}`,
      };
    })
    .filter((a) => Number.isFinite(a.latitude) && Number.isFinite(a.longitude));
}

module.exports = { fetchGdacsAlerts, GDACS_EVENTS_URL, RELEVANT_EVENT_TYPES };
