// Tier/score utilities for the redesigned 6-dimension disaster priority
// engine (backend/services/disaster/priorityEngine.js). The `incidents`
// table always stores priority_score on a 0..1 float and priority_tier as
// one of the engine's own 5 tier strings -- no scale-guessing needed, unlike
// the civic app's priorityUtils.js.
export const PRIORITY_TIER_STYLES = {
  CRITICAL: { label: 'CRITICAL', color: '#FFFFFF', bgColor: '#111827', borderColor: '#000000' },
  HIGH: { label: 'HIGH', color: '#F3F4F6', bgColor: '#374151', borderColor: '#1F2937' },
  MEDIUM: { label: 'MEDIUM', color: '#92400E', bgColor: '#FEF3C7', borderColor: '#FDE68A' },
  LOW: { label: 'LOW', color: '#4B5563', bgColor: '#F3F4F6', borderColor: '#D1D5DB' },
  MINIMAL: { label: 'MINIMAL', color: '#6B7280', bgColor: '#F9FAFB', borderColor: '#E5E7EB' },
};

export function getPriorityTierStyle(tier) {
  return PRIORITY_TIER_STYLES[tier] || { label: tier || 'UNSCORED', color: '#6B7280', bgColor: '#F9FAFB', borderColor: '#E5E7EB' };
}

export function formatScore(score) {
  const n = Number(score);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

export const DIMENSION_LABELS = {
  severity: 'Severity',
  evidenceConfidence: 'Evidence Confidence',
  populationImpact: 'Population Impact',
  criticalInfrastructure: 'Critical Infrastructure Proximity',
  accessibilityIsolation: 'Access-Loss Index',
  timeAndChange: 'Time & Change',
};

export const INCIDENT_STATUS_STYLES = {
  open: { label: 'OPEN', color: '#374151', bgColor: '#F3F4F6' },
  assessed: { label: 'ASSESSED', color: '#1D4ED8', bgColor: '#EFF6FF' },
  responding: { label: 'RESPONDING', color: '#B45309', bgColor: '#FFFBEB' },
  resolved: { label: 'RESOLVED', color: '#047857', bgColor: '#ECFDF5' },
};

export function getIncidentStatusStyle(status) {
  return INCIDENT_STATUS_STYLES[status] || INCIDENT_STATUS_STYLES.open;
}
