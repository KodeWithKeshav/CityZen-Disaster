import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { MapContainer, TileLayer, CircleMarker, Circle, Popup, useMap } from 'react-leaflet'
import L from 'leaflet'
import { makeApiCall, apiClient } from '../../services/api'
import toast from 'react-hot-toast'
import 'leaflet/dist/leaflet.css'
import { HiArrowRight } from 'react-icons/hi'
import { getPriorityTierStyle, formatScore, getIncidentStatusStyle } from '../../utils/disasterPriorityUtils'
import { getHazardLabel } from '../../utils/hazardTypes'
import AlertBanner from '../../components/disaster/AlertBanner'

delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
})

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
const TILE_LAYER = GOOGLE_MAPS_API_KEY
  ? { url: `https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}&key=${GOOGLE_MAPS_API_KEY}`, attribution: '&copy; <a href="https://maps.google.com">Google Maps</a>' }
  : { url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }

const TIER_DOT = {
  CRITICAL: '#111827',
  HIGH: '#374151',
  MEDIUM: '#B45309',
  LOW: '#9CA3AF',
  MINIMAL: '#D1D5DB',
}

function getCoordinates(incident) {
  const lat = Number(incident?.centroid_latitude)
  const lng = Number(incident?.centroid_longitude)
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null
  return [lat, lng]
}

function MapAutoCenter({ coordsList }) {
  const map = useMap()
  useEffect(() => {
    if (!coordsList || coordsList.length === 0) return
    if (coordsList.length === 1) {
      map.setView(coordsList[0], 13, { animate: true })
    } else {
      const bounds = L.latLngBounds(coordsList)
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14, animate: true })
    }
  }, [map, coordsList])
  return null
}

export default function IncidentMap({ basePath = '/admin/disaster/incidents', dossierLabel = 'Open Dossier' }) {
  const [incidents, setIncidents] = useState([])
  const [darkZones, setDarkZones] = useState([])
  const [showDarkZones, setShowDarkZones] = useState(false)
  const [loading, setLoading] = useState(true)
  const [tierFilter, setTierFilter] = useState('all')
  const navigate = useNavigate()

  useEffect(() => {
    let cancelled = false
    const fetchIncidents = async () => {
      try {
        const [res, dzRes] = await Promise.all([
          makeApiCall(apiClient.disaster.incidents),
          makeApiCall(apiClient.disaster.darkZones).catch(() => null),
        ])
        if (cancelled) return
        if (res?.success && Array.isArray(res.incidents)) {
          setIncidents(res.incidents)
        } else {
          toast.error(res?.message || 'Failed to load incidents')
        }
        if (dzRes?.success && Array.isArray(dzRes.zones)) {
          setDarkZones(dzRes.zones.filter((z) => z.isDarkZone))
        }
      } catch {
        if (!cancelled) toast.error('Failed to load incidents')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    fetchIncidents()
    return () => { cancelled = true }
  }, [])

  const mapped = useMemo(() => {
    return incidents
      .map((incident) => ({ incident, coords: getCoordinates(incident) }))
      .filter(({ incident, coords }) => {
        if (!coords) return false
        if (tierFilter === 'all') return true
        return (incident.priority_tier || 'MINIMAL') === tierFilter
      })
  }, [incidents, tierFilter])

  const coordsList = useMemo(() => mapped.map((m) => m.coords), [mapped])
  const center = coordsList.length > 0 ? coordsList[0] : [20.5937, 78.9629]

  return (
    <div className="flex flex-col h-full">
      <AlertBanner />
      <div className="p-3 sm:p-4 lg:p-6 min-h-[calc(100dvh-56px)] lg:h-[calc(100dvh-56px)] flex flex-col">
        <div className="flex-1 flex flex-col border border-neutral-300 bg-white min-h-[540px]">
          <div className="p-3 sm:p-4 border-b border-neutral-300 bg-white z-10">
            <div className="flex items-start justify-between flex-wrap gap-3 sm:gap-4 mb-3">
              <div>
                <div className="font-mono text-xs text-neutral-500 uppercase tracking-widest mb-0.5">
                  Geospatial Damage Intelligence
                </div>
                <h1 className="font-serif text-xl sm:text-2xl font-bold text-neutral-900 uppercase">Incident Map</h1>
                <p className="text-xs text-neutral-600 font-sans mt-0.5">{mapped.length} consolidated incident(s) plotted</p>
              </div>

              <div className="flex gap-1.5 flex-wrap font-mono text-xs">
                {['all', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'MINIMAL'].map((f) => (
                  <button
                    key={f}
                    onClick={() => setTierFilter(f)}
                    className={`px-2.5 sm:px-3 py-1.5 border uppercase tracking-wider transition-colors ${
                      tierFilter === f ? 'bg-neutral-900 text-white border-black font-bold' : 'border-neutral-300 text-neutral-700 hover:border-black bg-white'
                    }`}
                  >
                    {f}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setShowDarkZones((v) => !v)}
                  className={`px-2.5 sm:px-3 py-1.5 border uppercase tracking-wider transition-colors ${
                    showDarkZones ? 'bg-rose-900 text-white border-rose-900 font-bold' : 'border-neutral-300 text-rose-900 hover:border-rose-900 bg-white'
                  }`}
                >
                  Dark Zones ({darkZones.length})
                </button>
              </div>
            </div>

            <div className="flex gap-3 sm:gap-4 flex-wrap items-center font-mono text-xs border-t border-neutral-100 pt-2">
              <span className="text-neutral-400 text-[10px] uppercase">Priority Tiers</span>
              {Object.entries(TIER_DOT).map(([tier, color]) => (
                <div key={tier} className="flex items-center gap-1.5 text-[11px] text-neutral-600 uppercase">
                  <div className="w-2.5 h-2.5" style={{ backgroundColor: color }} />
                  <span>{tier}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex-1 relative z-0 min-h-[360px]">
            {loading ? (
              <div className="flex items-center justify-center h-full font-mono text-xs text-neutral-500">Loading incident map…</div>
            ) : (
              <MapContainer center={center} zoom={mapped.length > 0 ? 12 : 5} style={{ height: '100%', width: '100%' }}>
                <TileLayer attribution={TILE_LAYER.attribution} url={TILE_LAYER.url} />
                <MapAutoCenter coordsList={coordsList} />
                {showDarkZones && darkZones.map((z) => (
                  <Circle
                    key={z.id}
                    center={[z.latitude, z.longitude]}
                    radius={(z.evalRadiusKm || 15) * 1000}
                    pathOptions={{ color: '#881337', fillColor: '#881337', fillOpacity: 0.14, dashArray: '6 4', weight: 2 }}
                  >
                    <Popup>
                      <div className="font-mono text-xs max-w-[220px]">
                        <div className="text-[10px] uppercase font-bold text-rose-900 mb-0.5">
                          INFORMATION DARK ZONE ({z.darkZoneTier})
                        </div>
                        <div className="font-serif font-bold text-neutral-900">{z.name}</div>
                        <p className="font-sans text-[11px] text-neutral-600 mt-1">{z.recommendation}</p>
                      </div>
                    </Popup>
                  </Circle>
                ))}
                {mapped.map(({ incident, coords }) => {
                  const tier = incident.priority_tier || 'MINIMAL'
                  const color = TIER_DOT[tier] || TIER_DOT.MINIMAL
                  const tierStyle = getPriorityTierStyle(tier)
                  const statusStyle = getIncidentStatusStyle(incident.status)
                  const score = formatScore(incident.priority_score)
                  return (
                    <CircleMarker
                      key={incident.id}
                      center={coords}
                      radius={8}
                      fillColor={color}
                      color="#000000"
                      weight={1.5}
                      opacity={1}
                      fillOpacity={0.85}
                    >
                      <Popup>
                        <div className="font-mono text-xs p-1 max-w-[240px]">
                          <span className="text-neutral-400 text-[10px] block mb-1">
                            INCIDENT #{String(incident.id).slice(-6).toUpperCase()}
                          </span>
                          {score !== null && (
                            <div className={`text-[10px] font-bold tracking-wider uppercase mb-1 px-1.5 py-0.5 border ${tierStyle.badgeClass}`}>
                              {tierStyle.label} · {score}
                            </div>
                          )}
                          <h4 className="font-serif font-bold text-neutral-900 text-sm mb-1 leading-snug">
                            {getHazardLabel(incident.hazard_type_code)}
                          </h4>
                          <p className="text-neutral-500 font-sans text-xs mb-2">
                            {incident.observation_count || 0} observation(s) consolidated
                          </p>
                          {(incident.compound_cascades?.activeCount > 0 || incident.network_isolation_intel?.isTopologicalCutSet || incident.network_isolation_intel?.isCompoundCutSet) && (
                            <div className="flex flex-wrap gap-1 mb-2">
                              {incident.compound_cascades?.activeCount > 0 && (
                                <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 border border-rose-900 bg-rose-900 text-white">
                                  {incident.compound_cascades.activeCount} cascade(s)
                                </span>
                              )}
                              {(incident.network_isolation_intel?.isTopologicalCutSet || incident.network_isolation_intel?.isCompoundCutSet) && (
                                <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 border border-amber-700 bg-amber-50 text-amber-900">
                                  cut-set corridor
                                </span>
                              )}
                            </div>
                          )}
                          <div className="flex items-center justify-between border-t border-neutral-200 pt-2">
                            <span className={`uppercase text-[10px] font-bold px-1 ${statusStyle.badgeClass}`}>{statusStyle.label}</span>
                            <button
                              type="button"
                              onClick={() => navigate(`${basePath}/${incident.id}`)}
                              className="text-neutral-900 font-bold hover:underline text-[11px] flex items-center gap-1"
                            >
                              {dossierLabel} <HiArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </Popup>
                    </CircleMarker>
                  )
                })}
              </MapContainer>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
