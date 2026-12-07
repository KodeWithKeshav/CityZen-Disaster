/**
 * ReportIntegrityService
 *
 * Blocks complaint submissions that come through a VPN/proxy/Tor, whose
 * device timezone doesn't match the GPS location, or whose browser reports
 * that the location API has been tampered with (spoofing extensions).
 *
 * - VPN: the client IP is checked with proxycheck.io (proxy === 'yes' covers
 *   VPNs, proxies and Tor). Results are cached per IP for 10 minutes.
 * - Timezone: timezone at the GPS point (offline lookup) vs the browser's
 *   timezone; their current UTC offsets must agree within 45 minutes.
 * - Tampering: signals collected by the browser (see the web submit flow).
 *
 * Fails open: if proxycheck.io is unreachable or unconfigured, the VPN check
 * is skipped rather than blocking every citizen. Private/local IPs (local
 * development) are never checked. Set INTEGRITY_CHECKS=off to disable all
 * checks (e.g. for a demo).
 */

const axios = require('axios');
const tzlookup = require('@photostructure/tz-lookup');

const CACHE_TTL_MS = 10 * 60 * 1000;
const TIMEZONE_TOLERANCE_MIN = 45;
const KNOWN_TAMPER_SIGNALS = new Set([
  'geolocation_overridden',
  'tostring_patched',
  'position_not_native',
]);

const vpnCache = new Map();

function checksEnabled() {
  return String(process.env.INTEGRITY_CHECKS || 'on').toLowerCase() !== 'off';
}

function getClientIp(req) {
  const header = name => {
    const v = req.headers?.[name];
    return typeof v === 'string' ? v.trim() : '';
  };
  // Cloudflare (in front of Render) sets these and they can't be spoofed
  // through it; X-Forwarded-For is the generic fallback.
  const ip = header('cf-connecting-ip')
    || header('true-client-ip')
    || header('x-forwarded-for').split(',')[0].trim()
    || req.ip
    || req.socket?.remoteAddress
    || '';
  return ip.replace(/^::ffff:/, '');
}

function isPrivateIp(ip) {
  if (!ip) return true;
  if (ip === '::1' || ip === 'localhost') return true;
  if (/^(127\.|10\.|192\.168\.|169\.254\.)/.test(ip)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
  if (/^(fc|fd|fe80)/i.test(ip)) return true;
  return false;
}

async function checkVpn(ip) {
  const key = (process.env.PROXYCHECK_API_KEY || '').trim();
  if (!key) return { checked: false, reason: 'not_configured' };
  if (isPrivateIp(ip)) return { checked: false, reason: 'private_ip' };

  const cached = vpnCache.get(ip);
  if (cached && cached.expires > Date.now()) return cached.result;

  try {
    const { data } = await axios.get(`https://proxycheck.io/v2/${encodeURIComponent(ip)}`, {
      params: { key, vpn: 1, asn: 1 },
      timeout: 4000,
    });
    const info = data && data[ip];
    if (!data || (data.status !== 'ok' && data.status !== 'warning') || !info) {
      return { checked: false, reason: 'bad_response' };
    }
    const result = {
      checked: true,
      vpn: info.proxy === 'yes',
      type: info.type || null,
      country: info.isocode || null,
    };
    vpnCache.set(ip, { result, expires: Date.now() + CACHE_TTL_MS });
    if (vpnCache.size > 5000) vpnCache.delete(vpnCache.keys().next().value);
    return result;
  } catch (error) {
    console.warn('ReportIntegrityService: proxycheck.io unavailable, skipping VPN check:', error.message);
    return { checked: false, reason: 'unavailable' };
  }
}

/** Current UTC offset of an IANA timezone, in minutes (null if invalid). */
function utcOffsetMinutes(timeZone, date = new Date()) {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
      .formatToParts(date)
      .find(p => p.type === 'timeZoneName');
    const m = part && part.value.match(/GMT(?:([+-])(\d{1,2})(?::?(\d{2}))?)?/);
    if (!m) return null;
    if (!m[1]) return 0;
    const minutes = Number(m[2]) * 60 + Number(m[3] || 0);
    return m[1] === '-' ? -minutes : minutes;
  } catch {
    return null;
  }
}

function checkTimezone({ latitude, longitude, browserTimezone }) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!browserTimezone || !Number.isFinite(lat) || !Number.isFinite(lng)) return { checked: false };
  let gpsTimezone;
  try {
    gpsTimezone = tzlookup(lat, lng);
  } catch {
    return { checked: false };
  }
  const gpsOffset = utcOffsetMinutes(gpsTimezone);
  const browserOffset = utcOffsetMinutes(browserTimezone);
  if (gpsOffset === null || browserOffset === null) return { checked: false };
  return {
    checked: true,
    mismatch: Math.abs(gpsOffset - browserOffset) > TIMEZONE_TOLERANCE_MIN,
    gpsTimezone,
    browserTimezone,
  };
}

/**
 * @returns {Promise<{ blocked: boolean, reasons: string[], details: object }>}
 *   reasons: any of VPN_DETECTED, TIMEZONE_MISMATCH, LOCATION_TAMPERED
 */
async function evaluate({ req, latitude, longitude, browserTimezone, tampered } = {}) {
  if (!checksEnabled()) return { blocked: false, reasons: [], details: { disabled: true } };

  const reasons = [];
  let ip = getClientIp(req);
  // Local testing: a browser on localhost reaches the backend as 127.0.0.1,
  // so VPN use can't be seen. INTEGRITY_TEST_IP substitutes an IP to check
  // (e.g. a known VPN IP). Ignored in production.
  const testIp = (process.env.INTEGRITY_TEST_IP || '').trim();
  if (testIp && process.env.NODE_ENV !== 'production' && isPrivateIp(ip)) ip = testIp;
  const vpn = await checkVpn(ip);
  if (vpn.checked && vpn.vpn) reasons.push('VPN_DETECTED');

  const timezone = checkTimezone({ latitude, longitude, browserTimezone });
  if (timezone.checked && timezone.mismatch) reasons.push('TIMEZONE_MISMATCH');

  const tamperSignals = Array.isArray(tampered)
    ? tampered.filter(s => typeof s === 'string' && KNOWN_TAMPER_SIGNALS.has(s))
    : [];
  if (tamperSignals.length > 0) reasons.push('LOCATION_TAMPERED');

  if (reasons.length > 0) {
    console.warn('🚫 Report integrity check failed:', { reasons, vpnType: vpn.type, timezone, tamperSignals });
  }

  return {
    blocked: reasons.length > 0,
    reasons,
    details: {
      vpn: vpn.checked ? { detected: vpn.vpn, type: vpn.type } : { skipped: vpn.reason },
      timezone: timezone.checked ? { mismatch: timezone.mismatch } : { skipped: true },
      tampered: tamperSignals,
    },
  };
}

module.exports = { evaluate, getClientIp, isPrivateIp, checkTimezone, utcOffsetMinutes };
