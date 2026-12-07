// Shared helpers for the simple (311-style) citizen report screens.

// Plain-language status buckets. Colours meet WCAG AA as text on white.
export const STATUS_STYLES = {
  pending: { color: '#b25000', accent: '#ff9f0a' },
  in_progress: { color: '#0066cc', accent: '#0071e3' },
  resolved: { color: '#1d7a34', accent: '#34c759' },
  rejected: { color: '#6e6e73', accent: '#aeaeb2' },
}

export function normalizeStatus(raw) {
  const s = String(raw || 'pending').toLowerCase().replace(/[-\s]+/g, '_')
  if (['resolved', 'completed', 'closed_resolved', 'done'].includes(s)) return 'resolved'
  if (['rejected', 'cancelled', 'canceled', 'closed', 'invalid'].includes(s)) return 'rejected'
  if (['pending', 'submitted', 'new', 'open', 'received'].includes(s)) return 'pending'
  return 'in_progress'
}

export function statusStyle(raw) {
  return STATUS_STYLES[normalizeStatus(raw)]
}

export function reportId(r) {
  return r?._id || r?.id || ''
}

export function shortId(r) {
  return String(reportId(r)).replace(/-/g, '').slice(-6).toUpperCase()
}

export function reportTitle(r) {
  return r?.title || r?.complaintTitle || ''
}

export function reportAddress(r) {
  if (!r) return ''
  const loc = r.location
  return (
    r.location_address ||
    r.address ||
    (loc && typeof loc === 'object' ? loc.address : '') ||
    (typeof loc === 'string' ? loc : '') ||
    ''
  )
}

export function reportCoords(r) {
  if (!r) return null
  const loc = r.location && typeof r.location === 'object' ? r.location : {}
  const lat = Number(r.location_latitude ?? r.latitude ?? loc.latitude ?? loc.lat)
  const lng = Number(r.location_longitude ?? r.longitude ?? loc.longitude ?? loc.lng ?? loc.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null
  return { lat, lng }
}

export function reportCategory(r) {
  return String(r?.category || r?.issueType || '').toLowerCase()
}

export function reportDate(r) {
  return r?.createdAt || r?.created_at || null
}
