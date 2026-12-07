import { getEvidenceStateMeta } from '../../utils/evidenceState'

/**
 * Renders one of the 4 evidence-provenance states (reported -> ai_assessed
 * -> corroborated -> human_reviewed) as a small badge. Used everywhere an
 * observation appears so these states are never visually conflated into a
 * single generic "verified" look (see backend/database/disaster/
 * 001_core_schema.sql module doc).
 */
export default function EvidenceStateBadge({ state, size = 'sm', showTooltip = true }) {
  const meta = getEvidenceStateMeta(state)
  const sizeClass = size === 'lg' ? 'px-2.5 py-1 text-[11px]' : 'px-1.5 py-0.5 text-[10px]'
  return (
    <span
      className={`inline-flex items-center gap-1 font-mono uppercase tracking-wider font-bold ${sizeClass} ${meta.badgeClass}`}
      title={showTooltip ? meta.description : undefined}
    >
      {meta.label}
    </span>
  )
}
