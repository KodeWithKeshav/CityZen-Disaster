import { useState } from 'react'
import { HiChevronDown, HiChevronUp, HiOutlineCloud, HiInformationCircle, HiExclamation } from 'react-icons/hi'

const RETENTION_TIER_STYLE = {
  prolonged: 'border-rose-900 bg-rose-900 text-white',
  slow: 'border-amber-600 bg-amber-50 text-amber-900',
  moderate: 'border-neutral-400 bg-neutral-100 text-neutral-700',
  quick: 'border-neutral-300 bg-white text-neutral-600',
}

const IMPACT_TIER_STYLE = {
  critical: 'border-black bg-neutral-900 text-white',
  severe: 'border-rose-900 bg-rose-900 text-white',
  moderate: 'border-amber-600 bg-amber-50 text-amber-900',
  low: 'border-neutral-300 bg-white text-neutral-600',
}

function pct(n) {
  const v = Number(n)
  return Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : '—'
}

/**
 * "Flood Retention" card -- renders incidents.retention_index/retention_tier
 * and impact_severity_tier (see backend/services/disaster/floodEnvironment/*
 * for the actual method: real NASA SRTM slope + live NASA POWER soil
 * saturation/rainfall, AHP-combined). Same collapsible-panel language as
 * PriorityBreakdownPanel, with the same "show unavailable honestly, never
 * hide the raw inputs" discipline.
 */
export default function FloodRetentionCard({ incident, defaultOpen = false }) {
  const [expanded, setExpanded] = useState(defaultOpen)
  if (!incident) return null

  const basis = incident.retention_basis
  const impactBasis = incident.impact_severity_basis
  const unavailable = !basis || basis.available === false

  return (
    <div className="border border-neutral-200 bg-white">
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        className="w-full flex items-center justify-between gap-2 p-4 sm:p-6 text-left hover:bg-neutral-50 transition-colors"
      >
        <div className="flex items-center gap-2 font-serif font-bold text-sm uppercase text-neutral-900">
          <HiOutlineCloud className="w-5 h-5" />
          <span>Flood Retention</span>
          {incident.retention_tier && (
            <span className={`font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 border ${RETENTION_TIER_STYLE[incident.retention_tier] || RETENTION_TIER_STYLE.quick}`}>
              {incident.retention_tier}
            </span>
          )}
          {incident.impact_severity_tier && (
            <span className={`font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 border ${IMPACT_TIER_STYLE[incident.impact_severity_tier] || IMPACT_TIER_STYLE.low}`}>
              impact: {incident.impact_severity_tier}
            </span>
          )}
          {incident.compound_event_risk && (
            <span className="font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 border border-rose-900 bg-rose-900 text-white flex items-center gap-1">
              <HiExclamation className="w-3 h-3" /> compound risk
            </span>
          )}
          {incident.extended_isolation_risk && (
            <span className="font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 border border-amber-700 bg-amber-50 text-amber-900">
              extended isolation
            </span>
          )}
        </div>
        {expanded ? <HiChevronUp className="w-4 h-4 text-neutral-500" /> : <HiChevronDown className="w-4 h-4 text-neutral-500" />}
      </button>

      {expanded && (
        <div className="border-t border-neutral-200 p-4 sm:p-6 space-y-4">
          <div className="flex items-start gap-2 border border-neutral-200 p-3 bg-neutral-50 font-sans text-xs text-neutral-700 leading-relaxed">
            <HiInformationCircle className="w-4 h-4 flex-shrink-0 text-neutral-500 mt-0.5" />
            <span>
              Real local slope (NASA SRTM) and live soil saturation + recent rainfall (NASA POWER), AHP-combined into
              a retention index. No live global soil-texture dataset is used — NASA POWER's soil-wetness fraction
              substitutes for it, documented below.
            </span>
          </div>

          {unavailable ? (
            <div className="font-mono text-xs text-neutral-400">
              Unavailable — {basis?.reason || 'not yet computed for this incident'}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 font-mono text-xs">
                <div className="border border-neutral-200 p-2.5">
                  <div className="uppercase text-[10px] text-neutral-500">Retention Index</div>
                  <div className="font-bold text-sm">{pct(incident.retention_index)}</div>
                </div>
                {basis.inputs?.slope?.slopeDeg !== undefined && (
                  <div className="border border-neutral-200 p-2.5">
                    <div className="uppercase text-[10px] text-neutral-500">Local Slope</div>
                    <div className="font-bold text-sm">{Number(basis.inputs.slope.slopeDeg).toFixed(2)}°</div>
                  </div>
                )}
                {basis.inputs?.soil?.rootWetness !== undefined && (
                  <div className="border border-neutral-200 p-2.5">
                    <div className="uppercase text-[10px] text-neutral-500">Soil Saturation</div>
                    <div className="font-bold text-sm">{pct(basis.inputs.soil.rootWetness)}</div>
                  </div>
                )}
                {basis.inputs?.soil?.cumulativeRainfallMm !== undefined && (
                  <div className="border border-neutral-200 p-2.5">
                    <div className="uppercase text-[10px] text-neutral-500">14d Rainfall</div>
                    <div className="font-bold text-sm">{Number(basis.inputs.soil.cumulativeRainfallMm).toFixed(1)}mm</div>
                  </div>
                )}
                {basis.inputs?.drainage?.nearestDistanceM != null && (
                  <div className="border border-neutral-200 p-2.5">
                    <div className="uppercase text-[10px] text-neutral-500">Nearest Drainage</div>
                    <div className="font-bold text-sm">{Math.round(basis.inputs.drainage.nearestDistanceM)}m</div>
                  </div>
                )}
                {basis.inputs?.history?.priorIncidentCount !== undefined && (
                  <div className="border border-neutral-200 p-2.5">
                    <div className="uppercase text-[10px] text-neutral-500">Prior Local Incidents</div>
                    <div className="font-bold text-sm">{basis.inputs.history.priorIncidentCount} within {basis.inputs.history.radiusKm}km</div>
                  </div>
                )}
              </div>

              <div className="font-mono text-[11px] text-neutral-500">
                Factors used: {(basis.factorsUsed || []).join(', ') || '—'}
              </div>
              {basis.inputs?.slope?.source && (
                <div className="font-mono text-[10px] text-neutral-400">Slope source: {basis.inputs.slope.source}</div>
              )}
              {basis.inputs?.soil?.source && (
                <div className="font-mono text-[10px] text-neutral-400">Soil/rainfall source: {basis.inputs.soil.source}</div>
              )}
              {basis.inputs?.drainage?.available === false && (
                <div className="font-mono text-[10px] text-neutral-400">Drainage proximity (OSM/Overpass): unavailable — {basis.inputs.drainage.reason}</div>
              )}
              {basis.inputs?.history?.available === false && (
                <div className="font-mono text-[10px] text-neutral-400">Local history: unavailable — {basis.inputs.history.reason}</div>
              )}
            </>
          )}

          {impactBasis?.available !== false && impactBasis?.meaning && (
            <div className="border border-neutral-200 p-3 bg-neutral-50 font-sans text-xs text-neutral-700 leading-relaxed">
              <span className="font-mono text-[10px] uppercase tracking-wider text-neutral-500 block mb-1">Impact meaning</span>
              {impactBasis.meaning}
            </div>
          )}

          {incident.compound_event_risk && incident.compound_event_basis?.basis && (
            <div className="border border-rose-900 p-3 bg-rose-50 font-sans text-xs text-rose-900 leading-relaxed flex items-start gap-2">
              <HiExclamation className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span><strong>Compound-event risk:</strong> {incident.compound_event_basis.basis}</span>
            </div>
          )}

          {incident.extended_isolation_risk && incident.extended_isolation_basis && (
            <div className="border border-amber-700 p-3 bg-amber-50 font-sans text-xs text-amber-900 leading-relaxed">
              <strong>Extended isolation risk:</strong> {incident.extended_isolation_basis}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
