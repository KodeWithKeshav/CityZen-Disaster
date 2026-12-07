// The proposal's explicit evidence-provenance state machine (see
// backend/database/disaster/001_core_schema.sql observations.evidence_state
// CHECK constraint): reported -> ai_assessed -> corroborated ->
// human_reviewed. Rendered everywhere an observation appears so the 4
// states are never visually conflated into one generic "verified" badge.

export const EVIDENCE_STATES = {
  reported: {
    label: 'Reported',
    description: 'Submitted by a citizen; not yet machine- or human-checked.',
    badgeClass: 'border border-neutral-300 bg-white text-neutral-600',
  },
  ai_assessed: {
    label: 'AI-Assessed',
    description: 'SAM-3 evidence verification and text-authenticity checks have run.',
    badgeClass: 'border border-blue-300 bg-blue-50 text-blue-800',
  },
  corroborated: {
    label: 'Corroborated',
    description: 'Matched against other independent reports or an external source.',
    badgeClass: 'border border-amber-400 bg-amber-50 text-amber-900',
  },
  human_reviewed: {
    label: 'Human-Reviewed',
    description: 'A responder or admin has confirmed this in the field or record.',
    badgeClass: 'border border-emerald-400 bg-emerald-50 text-emerald-900',
  },
}

export function getEvidenceStateMeta(state) {
  return EVIDENCE_STATES[state] || { label: state || 'Unknown', description: '', badgeClass: 'border border-neutral-200 bg-neutral-50 text-neutral-500' }
}
