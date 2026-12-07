import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { MapContainer, TileLayer, Circle, CircleMarker, Popup } from 'react-leaflet'
import toast from 'react-hot-toast'
import 'leaflet/dist/leaflet.css'
import {
  HiRefresh,
  HiShieldExclamation,
  HiExclamation,
  HiArrowRight,
  HiStatusOffline,
} from 'react-icons/hi'
import { makeApiCall, apiClient } from '../../services/api'
import { getHazardLabel } from '../../utils/hazardTypes'

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
const TILE_LAYER = GOOGLE_MAPS_API_KEY
  ? { url: `https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}&key=${GOOGLE_MAPS_API_KEY}`, attribution: '&copy; Google Maps' }
  : { url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '&copy; OpenStreetMap contributors' }

const DEFAULT_CENTER = [13.0827, 80.2707]

const TIER_STYLE = {
  critical: 'border-rose-900 bg-rose-900 text-white',
  high: 'border-amber-700 bg-amber-50 text-amber-900',
  moderate: 'border-neutral-400 bg-neutral-100 text-neutral-800',
  monitored: 'border-neutral-300 bg-white text-neutral-600',
  covered: 'border-emerald-700 bg-emerald-50 text-emerald-900',
}

/**
 * Admin Multi-Hazard Intelligence Hub -- unifies:
 *  - Feature #1: Information Dark-Zone Detector (unreported high-exposure zones)
 *  - Feature #2: Compound Road-Network Cut-Sets & Ambulance Detour Corridors
 *  - Feature #3: USGS ShakeMap / Vs30 / Aftershock Secondary-Collapse Warnings
 *  - Feature #5: NASA LHASA Landslide Triggers & Pothole Washout Acceleration
 *  - Feature #7: Cross-Hazard Utility & Environmental Cascades + GloFAS Surge
 */
export default function MultiHazardIntel() {
  const navigate = useNavigate()
  const [darkZonesData, setDarkZonesData] = useState(null)
  const [corridorsData, setCorridorsData] = useState(null)
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [activeTab, setActiveTab] = useState('dark-zones')

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true)
    try {
      const [dzRes, corrRes, sumRes] = await Promise.all([
        makeApiCall(apiClient.disaster.darkZones),
        makeApiCall(apiClient.disaster.corridors),
        makeApiCall(apiClient.disaster.intelSummary),
      ])
      if (dzRes?.success) setDarkZonesData(dzRes)
      if (corrRes?.success) setCorridorsData(corrRes)
      if (sumRes?.success) setSummary(sumRes)
    } catch {
      toast.error('Failed to load multi-hazard intelligence')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => { load(false) }, [load])

  const zones = darkZonesData?.zones || []
  const darkZonesOnly = zones.filter((z) => z.isDarkZone)
  const corridors = corridorsData?.corridors || []
  const cascades = summary?.activeCascades || []
  const seismicWarnings = summary?.seismicWarnings || []
  const slopeAlerts = summary?.landslideWashoutAlerts || []

  const mapCenter = darkZonesOnly.length > 0
    ? [darkZonesOnly[0].latitude, darkZonesOnly[0].longitude]
    : corridors.length > 0
      ? [corridors[0].latitude, corridors[0].longitude]
      : DEFAULT_CENTER

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-mono text-xs text-neutral-500 uppercase tracking-widest mb-0.5">
            Multi-Hazard Operational Intelligence
          </div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-neutral-900 uppercase flex items-center gap-2">
            <HiShieldExclamation className="w-6 h-6" /> Multi-Hazard Intelligence
          </h1>
          <p className="text-xs text-neutral-600 font-sans mt-1 max-w-2xl">
            Combines USGS ShakeMap/ComCat, NASA SRTM &amp; POWER, OpenStreetMap/OSRM road-network routing,
            Copernicus GloFAS river discharge, Open-Meteo gusts/heat, and reporting-silence detection across all hazard types.
          </p>
        </div>
        <button
          type="button"
          onClick={() => load(true)}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-3 py-2 border border-black bg-white hover:bg-black hover:text-white text-xs font-mono uppercase tracking-wider font-bold transition-colors disabled:opacity-50"
        >
          <HiRefresh className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Scanning…' : 'Rescan Now'}
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <KpiBox label="Dark Zones" value={darkZonesData?.darkZoneCount ?? '—'} emphasis={(darkZonesData?.darkZoneCount || 0) > 0} onClick={() => setActiveTab('dark-zones')} />
        <KpiBox label="Cut-Set Corridors" value={corridorsData?.cutSetCount ?? '—'} emphasis={(corridorsData?.cutSetCount || 0) > 0} onClick={() => setActiveTab('corridors')} />
        <KpiBox label="Active Cascades" value={summary?.counts?.activeCascades ?? '—'} emphasis={(summary?.counts?.criticalCascades || 0) > 0} onClick={() => setActiveTab('cascades')} />
        <KpiBox label="Seismic Alerts" value={summary?.counts?.seismicWarnings ?? '—'} onClick={() => setActiveTab('terrain')} />
        <KpiBox label="Slope / Washout" value={summary?.counts?.landslideWashoutAlerts ?? '—'} onClick={() => setActiveTab('terrain')} />
      </div>

      {/* Geospatial Radar Map */}
      <div className="border border-neutral-300 bg-white">
        <div className="p-3 sm:p-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2">
          <span className="font-serif font-bold text-sm uppercase text-neutral-900">
            Dark-Zone &amp; Cut-Set Geospatial Radar
          </span>
          <div className="flex flex-wrap gap-3 font-mono text-[10px] text-neutral-500">
            <span className="flex items-center gap-1">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-rose-900" /> Information Dark Zone
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-600" /> Blocked Corridor / Cut-Set
            </span>
            {darkZonesData?.iodaStatus && (
              <span className="flex items-center gap-1">
                <HiStatusOffline className="w-3 h-3" />
                IODA: {darkZonesData.iodaStatus.available ? `${darkZonesData.iodaStatus.activeGlobalAlerts} global alerts` : 'offline fallback'}
              </span>
            )}
          </div>
        </div>
        <div className="h-[340px] w-full">
          <MapContainer center={mapCenter} zoom={9} className="w-full h-full">
            <TileLayer url={TILE_LAYER.url} attribution={TILE_LAYER.attribution} />
            {zones.map((z) => (
              <Circle
                key={z.id}
                center={[z.latitude, z.longitude]}
                radius={(z.evalRadiusKm || 15) * 1000}
                pathOptions={{
                  color: z.darkZoneTier === 'critical' ? '#881337' : z.darkZoneTier === 'high' ? '#B45309' : '#6B7280',
                  fillColor: z.darkZoneTier === 'critical' ? '#881337' : '#D97706',
                  fillOpacity: z.isDarkZone ? 0.16 : 0.05,
                  dashArray: z.isDarkZone ? '6 4' : undefined,
                  weight: z.isDarkZone ? 2 : 1,
                }}
              >
                <Popup>
                  <div className="font-sans text-xs max-w-[230px] space-y-1">
                    <div className="font-bold">{z.name}</div>
                    <div className="font-mono text-[10px] uppercase">
                      {z.darkZoneTier} · {z.observationCount} reports in {z.evalRadiusKm}km
                    </div>
                    <div className="text-[11px] text-neutral-600">{z.recommendation}</div>
                  </div>
                </Popup>
              </Circle>
            ))}
            {corridors.map((c) => {
              const isCut = c.networkIsolation?.isTopologicalCutSet || c.networkIsolation?.isCompoundCutSet
              return (
                <CircleMarker
                  key={c.incidentId}
                  center={[c.latitude, c.longitude]}
                  radius={isCut ? 9 : 6}
                  pathOptions={{
                    color: '#111827',
                    fillColor: isCut ? '#881337' : '#D97706',
                    fillOpacity: 0.9,
                    weight: 2,
                  }}
                >
                  <Popup>
                    <div className="font-sans text-xs max-w-[220px] space-y-1">
                      <div className="font-bold">{getHazardLabel(c.hazardTypeCode)}</div>
                      <div className="text-[11px] text-neutral-600">
                        {c.networkIsolation?.basis || 'Pending corridor analysis'}
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate(`/admin/disaster/incidents/${c.incidentId}`)}
                        className="font-mono text-[10px] uppercase font-bold underline"
                      >
                        Open Dossier →
                      </button>
                    </div>
                  </Popup>
                </CircleMarker>
              )
            })}
          </MapContainer>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-neutral-300 pb-2 font-mono text-xs">
        {[
          { id: 'dark-zones', label: `Information Dark Zones (${zones.length})` },
          { id: 'corridors', label: `Road Cut-Sets & Detours (${corridors.length})` },
          { id: 'cascades', label: `Compound Cascades (${cascades.length})` },
          { id: 'terrain', label: `Seismic & Slope/Washout (${seismicWarnings.length + slopeAlerts.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3 py-1.5 border uppercase tracking-wider transition-colors ${
              activeTab === tab.id
                ? 'bg-neutral-900 text-white border-black font-bold'
                : 'bg-white text-neutral-700 border-neutral-300 hover:border-black'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="font-mono text-xs text-neutral-500 py-8 text-center">Scanning authoritative datasets…</div>
      ) : (
        <>
          {activeTab === 'dark-zones' && (
            <div className="border border-neutral-300 bg-white divide-y divide-neutral-100">
              {zones.length === 0 && (
                <div className="p-6 font-mono text-xs text-neutral-400">
                  No active severe/moderate physical alerts or high-retention watch points to scan right now.
                </div>
              )}
              {zones.map((z) => (
                <div key={z.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 border ${TIER_STYLE[z.darkZoneTier] || TIER_STYLE.monitored}`}>
                        {z.darkZoneTier}
                      </span>
                      <span className="font-serif font-bold text-sm text-neutral-900">{z.name}</span>
                      <span className="font-mono text-[10px] text-neutral-400 uppercase">{z.alertType}</span>
                    </div>
                    <p className="font-sans text-xs text-neutral-700 leading-relaxed">{z.recommendation}</p>
                    <div className="font-mono text-[10px] text-neutral-500">
                      {z.observationCount} citizen report(s) within {z.evalRadiusKm}km (48h) · Area: {z.areaType} · Dark-Zone Score: {Math.round(z.darkZoneScore * 100)}%
                    </div>
                  </div>
                  <div className="font-mono text-[10px] text-neutral-400 flex-shrink-0">
                    {z.latitude.toFixed(3)}, {z.longitude.toFixed(3)}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'corridors' && (
            <div className="border border-neutral-300 bg-white divide-y divide-neutral-100">
              {corridors.length === 0 && (
                <div className="p-6 font-mono text-xs text-neutral-400">
                  No open route-blocking incidents currently active.
                </div>
              )}
              {corridors.map((c) => {
                const ni = c.networkIsolation
                const isCut = ni?.isTopologicalCutSet || ni?.isCompoundCutSet
                return (
                  <button
                    key={c.incidentId}
                    type="button"
                    onClick={() => navigate(`/admin/disaster/incidents/${c.incidentId}`)}
                    className="w-full text-left p-4 sm:p-5 hover:bg-neutral-50 transition-colors flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 border ${isCut ? TIER_STYLE.critical : TIER_STYLE.moderate}`}>
                          {ni?.isCompoundCutSet ? 'COMPOUND CUT-SET' : ni?.isTopologicalCutSet ? 'CUT-SET' : ni?.available ? `ISOLATION ${Math.round(ni.networkIsolationScore * 100)}%` : 'UNANALYZED'}
                        </span>
                        <span className="font-serif font-bold text-sm text-neutral-900">{getHazardLabel(c.hazardTypeCode)}</span>
                      </div>
                      <p className="font-sans text-xs text-neutral-600 leading-relaxed">
                        {ni?.available ? ni.basis : (ni?.reason || 'Click to open dossier and run analysis')}
                      </p>
                    </div>
                    <HiArrowRight className="w-4 h-4 text-neutral-400 flex-shrink-0 mt-1" />
                  </button>
                )
              })}
            </div>
          )}

          {activeTab === 'cascades' && (
            <div className="border border-neutral-300 bg-white divide-y divide-neutral-100">
              {cascades.length === 0 && (
                <div className="p-6 font-mono text-xs text-neutral-400">
                  No active cross-hazard utility or environmental cascades detected across open incidents.
                </div>
              )}
              {cascades.map((c, idx) => (
                <button
                  key={`${c.incidentId}-${c.type}-${idx}`}
                  type="button"
                  onClick={() => navigate(`/admin/disaster/incidents/${c.incidentId}`)}
                  className="w-full text-left p-4 sm:p-5 hover:bg-neutral-50 transition-colors flex items-start justify-between gap-3"
                >
                  <div className="space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 border ${TIER_STYLE[c.severity] || TIER_STYLE.moderate}`}>
                        {c.severity}
                      </span>
                      <span className="font-serif font-bold text-sm text-neutral-900 flex items-center gap-1">
                        <HiExclamation className="w-4 h-4 text-rose-800" /> {c.title}
                      </span>
                      <span className="font-mono text-[10px] text-neutral-500">
                        ({getHazardLabel(c.hazardTypeCode)}) · {c.recommendedAgency}
                      </span>
                    </div>
                    <p className="font-sans text-xs text-neutral-700 leading-relaxed">{c.basis}</p>
                  </div>
                  <HiArrowRight className="w-4 h-4 text-neutral-400 flex-shrink-0 mt-1" />
                </button>
              ))}
            </div>
          )}

          {activeTab === 'terrain' && (
            <div className="border border-neutral-300 bg-white divide-y divide-neutral-100">
              {seismicWarnings.length === 0 && slopeAlerts.length === 0 && (
                <div className="p-6 font-mono text-xs text-neutral-400">
                  No active seismic secondary-collapse, landslide trigger, or high pothole-washout warnings.
                </div>
              )}
              {seismicWarnings.map((s) => (
                <button
                  key={`seis-${s.incidentId}`}
                  type="button"
                  onClick={() => navigate(`/admin/disaster/incidents/${s.incidentId}`)}
                  className="w-full text-left p-4 sm:p-5 hover:bg-neutral-50 transition-colors flex items-start justify-between gap-3"
                >
                  <div className="space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 border border-rose-900 bg-rose-900 text-white">
                        {s.secondaryCollapseRisk ? 'AFTERSHOCK COLLAPSE' : 'LIQUEFACTION'}
                      </span>
                      <span className="font-serif font-bold text-sm text-neutral-900">{getHazardLabel(s.hazardTypeCode)}</span>
                    </div>
                    <p className="font-sans text-xs text-neutral-700 leading-relaxed">{s.basis}</p>
                  </div>
                  <HiArrowRight className="w-4 h-4 text-neutral-400 flex-shrink-0 mt-1" />
                </button>
              ))}
              {slopeAlerts.map((l) => (
                <button
                  key={`slope-${l.incidentId}`}
                  type="button"
                  onClick={() => navigate(`/admin/disaster/incidents/${l.incidentId}`)}
                  className="w-full text-left p-4 sm:p-5 hover:bg-neutral-50 transition-colors flex items-start justify-between gap-3"
                >
                  <div className="space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 border ${TIER_STYLE[l.riskTier] || TIER_STYLE.high}`}>
                        {l.mode === 'pavement_washout' ? `WASHOUT: ${l.riskTier}` : `LANDSLIDE: ${l.riskTier}`}
                      </span>
                      <span className="font-serif font-bold text-sm text-neutral-900">{getHazardLabel(l.hazardTypeCode)}</span>
                    </div>
                    <p className="font-sans text-xs text-neutral-700 leading-relaxed">{l.basis}</p>
                  </div>
                  <HiArrowRight className="w-4 h-4 text-neutral-400 flex-shrink-0 mt-1" />
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function KpiBox({ label, value, emphasis, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left border p-3.5 transition-colors ${
        emphasis ? 'border-rose-900 bg-rose-900 text-white hover:bg-rose-800' : 'border-neutral-300 bg-white hover:border-black'
      }`}
    >
      <div className="font-mono text-2xl font-bold">{value}</div>
      <div className={`font-mono text-[10px] uppercase tracking-wider mt-1 ${emphasis ? 'text-rose-200' : 'text-neutral-500'}`}>
        {label}
      </div>
    </button>
  )
}

