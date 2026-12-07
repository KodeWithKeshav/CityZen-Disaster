// Tier/score utilities for the redesigned 6-dimension disaster priority
// engine (backend/services/disaster/priorityEngine.js + priorityConfig.js).
// Unlike the civic app's priorityUtils.js, the new `incidents` schema
// always stores priority_score on a 0..1 float and priority_tier as one of
// the engine's own 5 tier strings -- no scale-guessing needed here.

export const PRIORITY_TIER_STYLES = {
  CRITICAL: { label: 'CRITICAL', badgeClass: 'border border-black bg-neutral-900 text-white font-bold', dot: '#111827' },
  HIGH: { label: 'HIGH', badgeClass: 'border border-neutral-700 bg-neutral-800 text-neutral-100 font-bold', dot: '#374151' },
  MEDIUM: { label: 'MEDIUM', badgeClass: 'border border-amber-700 bg-amber-50 text-amber-900 font-bold', dot: '#B45309' },
  LOW: { label: 'LOW', badgeClass: 'border border-neutral-300 bg-neutral-100 text-neutral-700', dot: '#9CA3AF' },
  MINIMAL: { label: 'MINIMAL', badgeClass: 'border border-neutral-200 bg-neutral-50 text-neutral-500', dot: '#D1D5DB' },
}

export function getPriorityTierStyle(tier) {
  return PRIORITY_TIER_STYLES[tier] || { label: tier || 'UNSCORED', badgeClass: 'border border-neutral-200 bg-neutral-50 text-neutral-500', dot: '#D1D5DB' }
}

export function formatScore(score) {
  const n = Number(score)
  return Number.isFinite(n) ? Math.round(n * 100) : null
}

export const DIMENSION_LABELS = {
  severity: 'Severity',
  evidenceConfidence: 'Evidence Confidence',
  populationImpact: 'Population Impact',
  criticalInfrastructure: 'Critical Infrastructure Proximity',
  accessibilityIsolation: 'Access-Loss Index',
  timeAndChange: 'Time & Change',
}

export const INCIDENT_STATUS_STYLES = {
  open: { label: 'OPEN', badgeClass: 'border border-neutral-300 bg-white text-neutral-700' },
  assessed: { label: 'ASSESSED', badgeClass: 'border border-blue-300 bg-blue-50 text-blue-800' },
  responding: { label: 'RESPONDING', badgeClass: 'border border-amber-300 bg-amber-50 text-amber-800' },
  resolved: { label: 'RESOLVED', badgeClass: 'border border-emerald-300 bg-emerald-50 text-emerald-800' },
}

export function getIncidentStatusStyle(status) {
  return INCIDENT_STATUS_STYLES[status] || INCIDENT_STATUS_STYLES.open
}
