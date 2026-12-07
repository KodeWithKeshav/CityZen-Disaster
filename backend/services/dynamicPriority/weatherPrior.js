/**
 * Weather-conditioned growth prior -- the one piece of this engine the
 * paper's simulation *couldn't* do, because it had no real weather data to
 * condition on (its rainfall covariate was itself simulated). CityZen
 * already has a live weather integration (services/weather_service.js,
 * wired to routes/weather.js) that nothing else in the codebase consumes.
 * This makes the paper's abstract "beta_c^T z_k" exogenous-regressor term
 * concrete: rain measurably accelerates pothole/waterlogging growth, so the
 * trend filter's prior growth rate is scaled by real, current precipitation
 * at the complaint's own location instead of using one fixed class-average
 * rate for every complaint regardless of weather.
 *
 * Deliberately best-effort and non-blocking: a weather API failure must
 * never stop the priority recompute job, so every failure path here falls
 * back to the plain class-level prior rather than throwing.
 */

const { getWeather } = require('../weather_service');
const { CLASS_CONSTANTS } = require('./hazardClassConfig');

// How strongly rainfall scales the prior growth rate. Engineering default,
// not fitted to real pothole-growth-vs-rainfall data (none exists yet in
// this system) -- same documented-default convention as every other
// non-AHP constant in this codebase. Chosen so that a day with heavy rain
// roughly doubles the prior growth rate, and a dry day leaves it unchanged.
const RAIN_GROWTH_GAMMA = 1.0;

/**
 * Maps the weather service's current-conditions + forecast into a single
 * "rain pressure" factor in [0, ~1.5]: 0 for dry conditions, climbing with
 * current precipitation (mm) and today/tomorrow's rain probability, capped
 * so one data point can't dominate the prior.
 */
function computeRainPressure(weather) {
  if (!weather) return 0;
  const currentPrecipMm = Number(weather.current?.precipitation) || 0;
  const todayRainProb = Number(weather.forecast?.[0]?.rainProbability) || 0;
  const tomorrowRainProb = Number(weather.forecast?.[1]?.rainProbability) || 0;

  // Current precipitation dominates (it's actually raining right now);
  // forecast probability is a softer, secondary signal.
  const precipTerm = Math.min(1, currentPrecipMm / 10); // 10mm/hr saturates the term
  const forecastTerm = Math.max(todayRainProb, tomorrowRainProb) / 100;

  return Math.min(1.5, precipTerm + 0.5 * forecastTerm);
}

/**
 * @param hazardClass - from hazardClassConfig.getHazardClass()
 * @param baseGrowthRatePerDay - the class's documented prior
 *   (CLASS_CONSTANTS[...].priorGrowthRatePerDay)
 * @param latitude / longitude - complaint location
 * @returns the (possibly rain-adjusted) growth rate, plus the rain
 *   pressure used, for transparency in the stored dynamic breakdown.
 */
async function getWeatherAdjustedGrowthRate({ hazardClass, baseGrowthRatePerDay, latitude, longitude }) {
  const classConfig = CLASS_CONSTANTS[hazardClass];
  if (!classConfig || !classConfig.weatherSensitive) {
    return { adjustedRatePerDay: baseGrowthRatePerDay, rainPressure: 0, source: 'base_rate_not_weather_sensitive' };
  }
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return { adjustedRatePerDay: baseGrowthRatePerDay, rainPressure: 0, source: 'base_rate_no_location' };
  }

  try {
    const weather = await getWeather(latitude, longitude);
    const rainPressure = computeRainPressure(weather);
    const adjustedRatePerDay = baseGrowthRatePerDay * (1 + RAIN_GROWTH_GAMMA * rainPressure);
    return { adjustedRatePerDay, rainPressure, source: 'weather_adjusted' };
  } catch (err) {
    console.error('⚠️ Weather-adjusted growth prior failed (falling back to base rate):', err.message);
    return { adjustedRatePerDay: baseGrowthRatePerDay, rainPressure: 0, source: 'base_rate_weather_unavailable' };
  }
}

module.exports = {
  RAIN_GROWTH_GAMMA,
  computeRainPressure,
  getWeatherAdjustedGrowthRate,
};
