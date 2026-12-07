// Script-based language detection for typed text, mirroring the backend's
// EmotionAnalysisService.detectLanguageSync so both agree on the language.
export function detectLanguage(text) {
  if (typeof text !== 'string') return 'en'
  if (/[ऀ-ॿ]/.test(text)) return 'hi'
  if (/[஀-௿]/.test(text)) return 'ta'
  if (/[ఀ-౿]/.test(text)) return 'te'
  if (/[ಀ-೿]/.test(text)) return 'kn'
  if (/[ഀ-ൿ]/.test(text)) return 'ml'
  return 'en'
}

// Uploads an image to Cloudinary with real upload progress (fetch has none).
export function uploadToCloudinary(file, onProgress) {
  const url = import.meta.env.VITE_CLOUDINARY_URL || 'https://api.cloudinary.com/v1_1/dsvc9y4rq/image/upload'
  const preset = import.meta.env.VITE_CLOUDINARY_PRESET || 'damage'

  return new Promise((resolve, reject) => {
    const data = new FormData()
    data.append('file', file)
    data.append('upload_preset', preset)

    const xhr = new XMLHttpRequest()
    xhr.open('POST', url)
    xhr.timeout = 60000
    xhr.upload.onprogress = e => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total)
    }
    xhr.onload = () => {
      let body = {}
      try { body = JSON.parse(xhr.responseText) } catch { /* ignore */ }
      if (xhr.status >= 200 && xhr.status < 300 && body.secure_url) resolve(body.secure_url)
      else reject(new Error(body?.error?.message || 'Image upload failed'))
    }
    xhr.onerror = () => reject(new Error('Image upload failed. Check your connection.'))
    xhr.ontimeout = () => reject(new Error('Image upload timed out. Check your connection.'))
    xhr.send(data)
  })
}

// Reverse-geocodes coordinates with OpenStreetMap Nominatim.
// Returns { address, place } where place is a short locality for titles.
export async function reverseGeocode(lat, lng, signal) {
  const fallback = { address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, place: '' }
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&zoom=18&addressdetails=1`,
      { signal, headers: { Accept: 'application/json' } }
    )
    if (!r.ok) return fallback
    const d = await r.json()
    const a = d.address || {}
    const place = a.road || a.neighbourhood || a.suburb || a.village || a.town || a.city || ''
    return { address: d.display_name || fallback.address, place }
  } catch (err) {
    if (err?.name === 'AbortError') throw err
    return fallback
  }
}

export const formatSeconds = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

// ---- Report integrity (location tampering) ----
const isNative = fn => {
  try {
    return typeof fn === 'function' && /\{\s*\[native code\]\s*\}/.test(Function.prototype.toString.call(fn))
  } catch {
    return false
  }
}

/**
 * Detects common location-spoofing techniques used by browser extensions.
 * Returns a list of signal codes (empty when nothing suspicious is found).
 * Pass the last GeolocationPosition received, if any.
 */
export function detectLocationTampering(position) {
  const signals = []
  if (typeof navigator === 'undefined' || !navigator.geolocation) return signals

  // 1. Function.prototype.toString itself patched to hide overrides.
  if (!isNative(Function.prototype.toString)) signals.push('tostring_patched')

  // 2. getCurrentPosition / watchPosition replaced on the object or prototype.
  const proto = typeof Geolocation !== 'undefined' ? Geolocation.prototype : null
  const geo = navigator.geolocation
  for (const name of ['getCurrentPosition', 'watchPosition']) {
    const fn = geo[name]
    const ownOverride = Object.prototype.hasOwnProperty.call(geo, name)
    if (!isNative(fn) || ownOverride || (proto && fn !== proto[name])) {
      signals.push('geolocation_overridden')
      break
    }
  }

  // 3. A position object that isn't a real browser GeolocationPosition.
  if (position && typeof GeolocationPosition !== 'undefined' && typeof GeolocationCoordinates !== 'undefined') {
    if (!(position instanceof GeolocationPosition) || !(position.coords instanceof GeolocationCoordinates)) {
      signals.push('position_not_native')
    }
  }
  return [...new Set(signals)]
}

export const browserTimezone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null
  } catch {
    return null
  }
}
