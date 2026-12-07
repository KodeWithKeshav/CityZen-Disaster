/**
 * Thin adapter around the civic app's existing services/weather_service.js
 * (Open-Meteo, reused UNCHANGED) -- turns its isHeavyRainExpected /
 * alertMessage output into a disaster_alerts-shaped row for the alerts
 * poller (see alertsPoller.js), instead of duplicating the weather-fetch
 * logic.
 */

const { getWeather } = require('../../weather_service');

async function fetchWeatherAlerts(latitude, longitude) {
  const weather = await getWeather(latitude, longitude);
  if (!weather.isHeavyRainExpected) return [];

  const lat = Number(latitude);
  const lon = Number(longitude);
  return [
    {
      source: 'open-meteo',
      alert_type: 'severe_rain',
      severity: 'advisory',
      title: 'Heavy rainfall expected',
      description: weather.alertMessage || 'Heavy rainfall expected in the next 48 hours.',
      latitude: lat,
      longitude: lon,
      radius_km: 25, // a forecast point is coarse -- treat as regional, not hyper-local
      event_time: new Date().toISOString(),
      raw_payload: weather,
      // One alert per watched location per day, so a 15-min poll doesn't
      // insert the same still-active advisory repeatedly.
      external_id: `open-meteo:${lat.toFixed(2)},${lon.toFixed(2)}:${new Date().toISOString().slice(0, 10)}`,
    },
  ];
}

module.exports = { fetchWeatherAlerts };
