// The proposal's explicit evidence-provenance state machine (see
// backend/database/disaster/001_core_schema.sql observations.evidence_state
// CHECK constraint): reported -> ai_assessed -> corroborated ->
// human_reviewed. Rendered everywhere an observation appears so the 4
// states are never visually conflated into one generic "verified" badge.
export const EVIDENCE_STATES = {
  reported: { label: 'Reported', color: '#4B5563', bgColor: '#F3F4F6' },
  ai_assessed: { label: 'AI-Assessed', color: '#1D4ED8', bgColor: '#EFF6FF' },
  corroborated: { label: 'Corroborated', color: '#92400E', bgColor: '#FEF3C7' },
  human_reviewed: { label: 'Human-Reviewed', color: '#047857', bgColor: '#ECFDF5' },
};

export function getEvidenceStateMeta(state) {
  return EVIDENCE_STATES[state] || { label: state || 'Unknown', color: '#6B7280', bgColor: '#F9FAFB' };
}
