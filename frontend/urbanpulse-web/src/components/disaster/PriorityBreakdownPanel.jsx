import { useState } from 'react'
import { HiChevronDown, HiChevronUp, HiChartBar, HiInformationCircle } from 'react-icons/hi'
import { DIMENSION_LABELS } from '../../utils/disasterPriorityUtils'

function pct(n) {
  const v = Number(n)
  return Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : '—'
}

/**
 * Collapsible "how was this incident's priority computed" panel -- renders
 * the incident's stored `priority_breakdown` (see
 * backend/services/disaster/priorityEngine.js computePriority()). This is
 * the redesigned 6-dimension successor to the civic app's
 * ScoreBreakdownPanel: it must show an "unavailable" dimension as excluded
 * from the renormalized weight, never as a silently-zeroed risk -- directly
 * surfacing the proposal's missing-data-transparency requirement.
 */
export default function PriorityBreakdownPanel({ breakdown, defaultOpen = false }) {
  const [expanded, setExpanded] = useState(defaultOpen)

  if (!breakdown || typeof breakdown !== 'object' || !breakdown.dimensions) return null

  const dims = breakdown.dimensions
  const weights = breakdown.weights || {}
  const weightSum = breakdown.renormalizedWeightSum || 0
  const dimensionKeys = Object.keys(DIMENSION_LABELS).filter((k) => dims[k])

  return (
    <div className="border border-neutral-200 bg-white">
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        className="w-full flex items-center justify-between gap-2 p-4 sm:p-6 text-left hover:bg-neutral-50 transition-colors"
      >
        <div className="flex items-center gap-2 font-serif font-bold text-sm uppercase text-neutral-900">
          <HiChartBar className="w-5 h-5" />
          <span>Priority Breakdown</span>
        </div>
        {expanded ? <HiChevronUp className="w-4 h-4 text-neutral-500" /> : <HiChevronDown className="w-4 h-4 text-neutral-500" />}
      </button>

      {expanded && (
        <div className="border-t border-neutral-200 p-4 sm:p-6 space-y-5">
          <div className="flex items-start gap-2 border border-neutral-200 p-3 bg-neutral-50 font-sans text-xs text-neutral-700 leading-relaxed">
            <HiInformationCircle className="w-4 h-4 flex-shrink-0 text-neutral-500 mt-0.5" />
            <span>
              Each dimension below is independently 1–9 Saaty-weighted (AHP, consistency ratio ≤ 0.10). A dimension
              marked <strong>unavailable</strong> is excluded entirely and the remaining weights are renormalized —
              it is never silently treated as zero risk.
            </span>
          </div>

          <table className="w-full text-left font-mono text-xs border-collapse">
            <thead className="text-neutral-500 uppercase text-[10px] tracking-wider border-b border-neutral-200">
              <tr>
                <th className="py-2 pr-2">Dimension</th>
                <th className="py-2 pr-2">Value</th>
                <th className="py-2 pr-2">Weight</th>
                <th className="py-2">Basis</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 text-neutral-800">
              {dimensionKeys.map((key) => {
                const dim = dims[key]
                const renormalizedWeight = dim.available && weightSum > 0 ? (weights[key] || 0) / weightSum : null
                return (
                  <tr key={key} className={!dim.available ? 'opacity-50' : ''}>
                    <td className="py-2 pr-2 font-sans font-semibold whitespace-nowrap">{DIMENSION_LABELS[key]}</td>
                    <td className="py-2 pr-2">{dim.available ? pct(dim.value) : 'UNAVAILABLE'}</td>
                    <td className="py-2 pr-2">{renormalizedWeight !== null ? pct(renormalizedWeight) : '—'}</td>
                    <td className="py-2 font-sans text-[11px] text-neutral-600 max-w-xs">{dim.basis || '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          {dims.criticalInfrastructure?.facilityAnalysis && (
            <div>
              <span className="font-mono text-xs uppercase tracking-wider text-neutral-500 block mb-2">
                Nearby Critical Facilities
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-xs">
                {Object.entries(dims.criticalInfrastructure.facilityAnalysis)
                  .filter(([, v]) => v && v.count > 0)
                  .map(([type, info]) => (
                    <div key={type} className="border border-neutral-200 p-2.5 bg-neutral-50">
                      <div className="flex items-center justify-between">
                        <span className="uppercase text-[10px] text-neutral-500">{type.replace(/_/g, ' ')}</span>
                        <span className="font-bold">{info.count}</span>
                      </div>
                      {Array.isArray(info.facilities) && info.facilities[0] && (
                        <div className="text-neutral-500 mt-0.5 truncate">
                          Nearest: {info.facilities[0].name}
                          {typeof info.facilities[0].distance === 'number' && ` (${Math.round(info.facilities[0].distance)}m)`}
                        </div>
                      )}
                    </div>
                  ))}
              </div>
            </div>
          )}

          {typeof breakdown.renormalizedWeightSum === 'number' && (
            <div className="font-mono text-[11px] text-neutral-400">
              Renormalized weight coverage: {pct(breakdown.renormalizedWeightSum)} of the full 6-dimension model
            </div>
          )}
        </div>
      )}
    </div>
  )
}
