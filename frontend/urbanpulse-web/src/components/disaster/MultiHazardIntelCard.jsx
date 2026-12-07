import { useState } from 'react'
import {
  HiChevronDown,
  HiChevronUp,
  HiExclamation,
  HiRefresh,
  HiShieldExclamation,
  HiInformationCircle,
} from 'react-icons/hi'

const SEVERITY_BADGE = {
  critical: 'border-rose-900 bg-rose-900 text-white',
  high: 'border-amber-700 bg-amber-50 text-amber-900',
  moderate: 'border-neutral-400 bg-neutral-100 text-neutral-800',
  low: 'border-neutral-300 bg-white text-neutral-600',
}

/**
 * Multi-Hazard Intelligence Card -- renders Features #2 (Road-Network Cut-Set
 * & Ambulance Detour), #3 (USGS ShakeMap, Vs30 & Aftershock Collapse Risk),
 * #5 (NASA LHASA Landslide Trigger / Pothole Washout Acceleration), and
 * #7 (Compound Multi-Hazard & Utility Cascades + Copernicus GloFAS River Surge).
 *
 * Supports `variant="admin"` (full technical telemetry + refresh action, matching
 * FloodRetentionCard) and `variant="citizen"` (concise, high-clarity safety
 * advisories for residents).
 */
export default function MultiHazardIntelCard({
  incident,
  defaultOpen = true,
  variant = 'admin',
  onAnalyze = null,
  analyzing = false,
}) {
  const [expanded, setExpanded] = useState(defaultOpen)
  if (!incident) return null

  const net = incident.network_isolation_intel
  const seismic = incident.seismic_risk_intel
  const slope = incident.landslide_washout_intel
  const cascadesObj = incident.compound_cascades
  const cascades = Array.isArray(cascadesObj?.cascades) ? cascadesObj.cascades : []

  const hasAnySignal = Boolean(
    cascades.length > 0 ||
    net?.available ||
    seismic?.available ||
    slope?.available
  )

  // Citizen view: only render when there is actionable safety intelligence
  if (variant === 'citizen') {
    const citizenAlerts = []
    for (const c of cascades) {
      citizenAlerts.push({
        severity: c.severity,
        title: c.title,
        text: c.basis,
      })
    }
    if (net?.available && (net.isTopologicalCutSet || net.isCompoundCutSet || (net.compoundDetourExtraMinutes || net.singleDetourExtraMinutes || 0) >= 3)) {
      const extra = net.compoundDetourExtraMinutes ?? net.singleDetourExtraMinutes
      citizenAlerts.push({
        severity: net.isTopologicalCutSet || net.isCompoundCutSet ? 'critical' : 'high',
        title: net.isCompoundCutSet
          ? 'Compound Route Cut-Off'
          : net.isTopologicalCutSet
            ? 'Emergency Corridor Cut-Off'
            : `Emergency Detour (+${extra} min)`,
        text: net.basis,
      })
    }
    if (seismic?.available && (seismic.secondaryCollapseRisk || seismic.liquefactionAnomalyFlag)) {
      citizenAlerts.push({
        severity: 'critical',
        title: seismic.secondaryCollapseRisk ? 'Aftershock Collapse Warning' : 'Soft-Soil Liquefaction Risk',
        text: seismic.basis,
      })
    }
    if (slope?.available && (slope.riskTier === 'high' || slope.riskTier === 'critical')) {
      citizenAlerts.push({
        severity: slope.riskTier,
        title: slope.mode === 'pavement_washout' ? 'Rapid Pavement Washout Warning' : 'Slope / Landslide Safety Warning',
        text: slope.advisory || slope.basis,
      })
    }

    if (citizenAlerts.length === 0) return null

    return (
      <div className="rounded-[20px] bg-white ring-1 ring-black/[0.06] p-5 mb-5 space-y-3">
        <div className="flex items-center gap-2 text-[15px] font-bold text-[#1d1d1f]">
          <HiShieldExclamation className="w-5 h-5 text-rose-700 flex-shrink-0" />
          <span>Live Safety &amp; Hazard Advisories</span>
        </div>
        <div className="space-y-2.5">
          {citizenAlerts.map((item, idx) => (
            <div
              key={idx}
              className={`rounded-[14px] p-3.5 border text-[13px] leading-relaxed ${
                item.severity === 'critical'
                  ? 'border-rose-300 bg-rose-50 text-rose-950'
                  : item.severity === 'high'
                    ? 'border-amber-300 bg-amber-50 text-amber-950'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-800'
              }`}
            >
              <div className="font-semibold mb-0.5">{item.title}</div>
              <div className="text-[12.5px] opacity-90">{item.text}</div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  // Admin editorial dossier view
  const isCutSet = Boolean(net?.available && (net.isTopologicalCutSet || net.isCompoundCutSet))
  const hasSeismicAlert = Boolean(seismic?.available && (seismic.secondaryCollapseRisk || seismic.liquefactionAnomalyFlag))
  const hasSlopeAlert = Boolean(slope?.available && (slope.riskTier === 'high' || slope.riskTier === 'critical'))

  return (
    <div className="border border-neutral-300 bg-white">
      <div className="flex items-center justify-between gap-2 p-4 sm:p-6">
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="flex-1 flex flex-wrap items-center gap-2 text-left"
        >
          <span className="flex items-center gap-2 font-serif font-bold text-sm uppercase text-neutral-900">
            <HiShieldExclamation className="w-5 h-5" />
            Multi-Hazard Intelligence
          </span>
          {cascades.length > 0 && (
            <span className={`font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 border ${SEVERITY_BADGE[cascadesObj?.highestSeverity] || SEVERITY_BADGE.moderate}`}>
              {cascades.length} cascade{cascades.length > 1 ? 's' : ''}
            </span>
          )}
          {isCutSet && (
            <span className="font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 border border-rose-900 bg-rose-900 text-white">
              {net.isCompoundCutSet ? 'compound cut-set' : 'route cut-set'}
            </span>
          )}
          {hasSeismicAlert && (
            <span className="font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 border border-rose-900 bg-rose-900 text-white">
              aftershock risk
            </span>
          )}
          {hasSlopeAlert && (
            <span className={`font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 border ${SEVERITY_BADGE[slope.riskTier]}`}>
              {slope.mode === 'pavement_washout' ? `washout: ${slope.riskTier}` : `landslide: ${slope.riskTier}`}
            </span>
          )}
        </button>

        <div className="flex items-center gap-2">
          {onAnalyze && (
            <button
              type="button"
              onClick={onAnalyze}
              disabled={analyzing}
              className="inline-flex items-center gap-1 px-2.5 py-1 border border-neutral-300 hover:border-black text-[10px] font-mono uppercase font-bold text-neutral-700 disabled:opacity-50"
            >
              <HiRefresh className={`w-3 h-3 ${analyzing ? 'animate-spin' : ''}`} />
              {analyzing ? 'Analyzing…' : 'Refresh Intel'}
            </button>
          )}
          <button type="button" onClick={() => setExpanded((e) => !e)} className="p-1 text-neutral-500">
            {expanded ? <HiChevronUp className="w-4 h-4" /> : <HiChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-neutral-200 p-4 sm:p-6 space-y-5">
          {!hasAnySignal && (
            <div className="flex items-start gap-2 border border-neutral-200 bg-neutral-50 p-3 font-mono text-xs text-neutral-500">
              <HiInformationCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>Multi-hazard intelligence has not been computed for this incident yet. Click &ldquo;Refresh Intel&rdquo; to evaluate OSM routing, USGS seismic, NASA slope/washout, and compound cascades.</span>
            </div>
          )}

          {/* 1. Compound Life-Safety & Utility Cascades (#7) */}
          {cascades.length > 0 && (
            <div className="space-y-2">
              <div className="font-mono text-[10px] uppercase tracking-wider text-neutral-500">
                Active Compound Cascades (Open-Meteo · Copernicus GloFAS · Spatial Co-Occurrence)
              </div>
              {cascades.map((c, idx) => (
                <div
                  key={`${c.type}-${idx}`}
                  className={`border p-3 text-xs font-sans leading-relaxed ${
                    c.severity === 'critical'
                      ? 'border-rose-900 bg-rose-50 text-rose-950'
                      : c.severity === 'high'
                        ? 'border-amber-700 bg-amber-50 text-amber-950'
                        : 'border-neutral-300 bg-neutral-50 text-neutral-800'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <span className="font-bold flex items-center gap-1.5">
                      <HiExclamation className="w-4 h-4 flex-shrink-0" /> {c.title}
                    </span>
                    <span className={`font-mono text-[10px] uppercase px-1.5 py-0.5 border ${SEVERITY_BADGE[c.severity] || SEVERITY_BADGE.moderate}`}>
                      {c.severity} · {c.recommendedAgency}
                    </span>
                  </div>
                  <p>{c.basis}</p>
                </div>
              ))}
            </div>
          )}

          {/* 2. Road-Network Cut-Set & Ambulance Detour (#2) */}
          {net && (
            <div className="border border-neutral-200 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-wider text-neutral-500">
                  Road-Network Cut-Set &amp; Emergency Detour (#2)
                </span>
                {net.available && (
                  <span className={`font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 border ${
                    isCutSet ? SEVERITY_BADGE.critical : SEVERITY_BADGE.low
                  }`}>
                    {net.isCompoundCutSet
                      ? 'COMPOUND CUT-SET'
                      : net.isTopologicalCutSet
                        ? 'TOPOLOGICAL CUT-SET'
                        : `isolation ${(net.networkIsolationScore * 100).toFixed(0)}%`}
                  </span>
                )}
              </div>
              {net.available ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-xs">
                    <div className="border border-neutral-200 p-2">
                      <div className="text-[10px] uppercase text-neutral-400">Baseline</div>
                      <div className="font-bold">{net.baselineMinutes} min</div>
                    </div>
                    <div className="border border-neutral-200 p-2">
                      <div className="text-[10px] uppercase text-neutral-400">Single Detour</div>
                      <div className="font-bold">
                        {net.isTopologicalCutSet ? 'CUT OFF' : net.singleDetourExtraMinutes != null ? `+${net.singleDetourExtraMinutes} min` : '—'}
                      </div>
                    </div>
                    <div className="border border-neutral-200 p-2">
                      <div className="text-[10px] uppercase text-neutral-400">Compound Detour</div>
                      <div className="font-bold">
                        {net.isCompoundCutSet ? 'CUT OFF' : net.compoundDetourExtraMinutes != null ? `+${net.compoundDetourExtraMinutes} min` : '—'}
                      </div>
                    </div>
                    <div className="border border-neutral-200 p-2">
                      <div className="text-[10px] uppercase text-neutral-400">Peer Blockers</div>
                      <div className="font-bold">{net.compoundingIncidentCount ?? 0}</div>
                    </div>
                  </div>
                  <p className="font-sans text-xs text-neutral-700 leading-relaxed">{net.basis}</p>
                  <div className="font-mono text-[10px] text-neutral-400">Source: {net.source}</div>
                </>
              ) : (
                <div className="font-mono text-xs text-neutral-400">
                  {net.applicable === false ? 'Not applicable' : 'Unavailable'} — {net.reason}
                </div>
              )}
            </div>
          )}

          {/* 3. Seismic ShakeMap, Vs30 & Aftershock Collapse Risk (#3) */}
          {seismic && (
            <div className="border border-neutral-200 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-wider text-neutral-500">
                  Seismic ShakeMap, Vs30 Site Class &amp; Aftershock Risk (#3)
                </span>
                {seismic.available && seismic.vs30 && (
                  <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 border border-neutral-300 text-neutral-700">
                    NEHRP Class {seismic.vs30.siteClass} · Vs30 ~{seismic.vs30.vs30Ms} m/s
                  </span>
                )}
              </div>
              {seismic.available ? (
                <>
                  {seismic.hasRecentQuake && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-xs">
                      <div className="border border-neutral-200 p-2">
                        <div className="text-[10px] uppercase text-neutral-400">Nearest Quake</div>
                        <div className="font-bold">M{seismic.dominantQuake?.mag} ({seismic.dominantQuake?.distanceKm}km)</div>
                      </div>
                      <div className="border border-neutral-200 p-2">
                        <div className="text-[10px] uppercase text-neutral-400">Est. Site MMI</div>
                        <div className="font-bold">MMI {seismic.estimatedMmi}</div>
                      </div>
                      <div className="border border-neutral-200 p-2">
                        <div className="text-[10px] uppercase text-neutral-400">7d Aftershock Prob</div>
                        <div className="font-bold">
                          {seismic.aftershock ? `${Math.round(seismic.aftershock.probability * 100)}% (M≥${seismic.aftershock.targetMag})` : '—'}
                        </div>
                      </div>
                      <div className="border border-neutral-200 p-2">
                        <div className="text-[10px] uppercase text-neutral-400">Collapse / Liquefaction</div>
                        <div className="font-bold">
                          {seismic.secondaryCollapseRisk ? 'COLLAPSE RISK' : seismic.liquefactionAnomalyFlag ? 'LIQUEFACTION' : 'Nominal'}
                        </div>
                      </div>
                    </div>
                  )}
                  <p className="font-sans text-xs text-neutral-700 leading-relaxed">{seismic.basis}</p>
                </>
              ) : (
                <div className="font-mono text-xs text-neutral-400">Unavailable — {seismic.reason}</div>
              )}
            </div>
          )}

          {/* 4. NASA LHASA Landslide Trigger OR Pothole Washout Acceleration (#5) */}
          {slope && (
            <div className="border border-neutral-200 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-wider text-neutral-500">
                  {slope.mode === 'pavement_washout'
                    ? 'Pavement Subgrade Washout Acceleration (#5)'
                    : 'Cascading Landslide / Slope-Failure Trigger (#5)'}
                </span>
                {slope.available && slope.riskTier && (
                  <span className={`font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 border ${SEVERITY_BADGE[slope.riskTier] || SEVERITY_BADGE.low}`}>
                    {slope.riskTier} ({Math.round((slope.riskScore || 0) * 100)}%)
                  </span>
                )}
              </div>
              {slope.available ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-xs">
                    {slope.inputs?.slopeDeg != null && (
                      <div className="border border-neutral-200 p-2">
                        <div className="text-[10px] uppercase text-neutral-400">SRTM Slope</div>
                        <div className="font-bold">{slope.inputs.slopeDeg}°</div>
                      </div>
                    )}
                    {slope.inputs?.rootWetness != null && (
                      <div className="border border-neutral-200 p-2">
                        <div className="text-[10px] uppercase text-neutral-400">Soil Wetness</div>
                        <div className="font-bold">{Math.round(slope.inputs.rootWetness * 100)}%</div>
                      </div>
                    )}
                    {slope.inputs?.cumulativeRainfallMm != null && (
                      <div className="border border-neutral-200 p-2">
                        <div className="text-[10px] uppercase text-neutral-400">14d Rainfall</div>
                        <div className="font-bold">{slope.inputs.cumulativeRainfallMm}mm</div>
                      </div>
                    )}
                    {slope.inputs?.potholeDepthCm != null && (
                      <div className="border border-neutral-200 p-2">
                        <div className="text-[10px] uppercase text-neutral-400">Measured Depth</div>
                        <div className="font-bold">{slope.inputs.potholeDepthCm} cm</div>
                      </div>
                    )}
                  </div>
                  <p className="font-sans text-xs text-neutral-700 leading-relaxed">{slope.basis}</p>
                </>
              ) : (
                <div className="font-mono text-xs text-neutral-400">
                  {slope.applicable === false ? 'Not applicable' : 'Unavailable'} — {slope.reason}
                </div>
              )}
            </div>
          )}

          {/* 5. Copernicus GloFAS / Open-Meteo Telemetry footnote */}
          {cascadesObj?.telemetry && (
            <div className="font-mono text-[10px] text-neutral-400 flex flex-wrap gap-x-4 gap-y-1">
              {cascadesObj.telemetry.weather?.maxGust48hKmh != null && (
                <span>48h Peak Gust: {cascadesObj.telemetry.weather.maxGust48hKmh} km/h (Open-Meteo)</span>
              )}
              {cascadesObj.telemetry.weather?.maxApparent48hC != null && (
                <span>48h Peak Heat Index: {cascadesObj.telemetry.weather.maxApparent48hC}°C</span>
              )}
              {cascadesObj.telemetry.glofas?.peakDischargeM3s != null && (
                <span>
                  Copernicus GloFAS Discharge: {cascadesObj.telemetry.glofas.peakDischargeM3s} m³/s
                  {cascadesObj.telemetry.glofas.surgeRatio != null ? ` (${cascadesObj.telemetry.glofas.surgeRatio}× mean)` : ''}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

