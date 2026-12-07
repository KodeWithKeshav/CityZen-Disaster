import { useState, useEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { MotionConfig } from 'framer-motion'
import { MapContainer, TileLayer, CircleMarker, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet.heat'
import 'leaflet/dist/leaflet.css'
import toast from 'react-hot-toast'
import { LuSearch, LuX, LuMapPin, LuLocateFixed, LuFlame, LuMapPinned, LuChevronRight } from 'react-icons/lu'
import { makeApiCall, apiClient } from '../../services/api'
import { useTranslatedList } from '../../context/TranslationContext'
import { formatLocalizedRelativeTime } from '../../utils/dateLocale'
import { normalizeStatus, statusStyle, shortId } from '../../components/simple/reportUi'
import '../../components/submit/submitFlow.css'

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY
const TILE = GOOGLE_MAPS_API_KEY
  ? { url: `https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}&key=${GOOGLE_MAPS_API_KEY}`, attribution: '&copy; Google Maps' }
  : { url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '&copy; OpenStreetMap contributors' }

const DEFAULT_MAP_LAT = Number(import.meta.env.VITE_MAP_DEFAULT_LAT) || 20.5937
const DEFAULT_MAP_LNG = Number(import.meta.env.VITE_MAP_DEFAULT_LNG) || 78.9629
const DEFAULT_MAP_ZOOM = Number(import.meta.env.VITE_MAP_DEFAULT_ZOOM) || 5
const FILTERS = ['all', 'pending', 'in_progress', 'resolved']

if (typeof window !== 'undefined' && !window.L) window.L = L

const coordsOf = (p) => {
  const lat = Number(p.lat ?? p.latitude)
  const lng = Number(p.lng ?? p.longitude)
  return Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0) ? [lat, lng] : null
}
const addressOf = (p) => (typeof p.location === 'string' ? p.location : p.location?.address) || ''
const titleOf = (p) => p.title || p.tooltip?.split('\n')[0] || ''

function HeatmapLayer({ points }) {
  const map = useMap()
  useEffect(() => {
    const data = points.map(p => { const c = coordsOf(p); return c ? [...c, Number(p.weight || 1)] : null }).filter(Boolean)
    if (!data.length || typeof L.heatLayer !== 'function') return
    const heat = L.heatLayer(data, { radius: 25, blur: 15, maxZoom: 17, max: 5 }).addTo(map)
    return () => { try { map.removeLayer(heat) } catch { /* ignore */ } }
  }, [map, points])
  return null
}

function FitToPoints({ points }) {
  const map = useMap()
  const done = useRef(false)
  useEffect(() => {
    if (done.current) return
    const all = points.map(coordsOf).filter(Boolean)
    if (!all.length) return
    done.current = true
    // Frame where most reports are: drop stray points far (>300 km) from the median.
    const median = (arr) => { const s = [...arr].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] }
    const mid = L.latLng(median(all.map(c => c[0])), median(all.map(c => c[1])))
    const near = all.filter(c => mid.distanceTo(c) < 300000)
    const coords = near.length ? near : all
    if (coords.length === 1) map.setView(coords[0], 15)
    else map.fitBounds(L.latLngBounds(coords), { paddingTopLeft: [40, 150], paddingBottomRight: [40, 150], maxZoom: 15 })
  }, [map, points])
  return null
}

function FlyTo({ target }) {
  const map = useMap()
  useEffect(() => {
    if (target) map.flyTo(target, Math.max(map.getZoom(), 15), { duration: 0.6 })
  }, [map, target])
  return null
}

/**
 * Issues near me: a full-screen map with a search bar, status chips, and a
 * swipeable row of cards along the bottom. Tapping a pin highlights its
 * card; tapping a card opens the full report.
 */
export default function ComplaintMap() {
  const { t, i18n } = useTranslation(['citizen', 'common'])
  const navigate = useNavigate()
  const lang = i18n.resolvedLanguage || i18n.language
  const [points, setPoints] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [viewMode, setViewMode] = useState('pins')
  const [selectedId, setSelectedId] = useState(null)
  const [flyTarget, setFlyTarget] = useState(null)
  const [me, setMe] = useState(null)
  const cardRefs = useRef({})

  useEffect(() => {
    let alive = true
    makeApiCall(apiClient.heatMap.data)
      .then(res => {
        if (!alive) return
        if (res.success && res.data) setPoints(res.data.points || [])
        else toast.error(res.message || t('citizen:complaintMap.loadFailed'))
      })
      .catch(() => alive && toast.error(t('citizen:complaintMap.loadFailed')))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [])

  const located = useMemo(() => points.filter(p => coordsOf(p)), [points])
  const translated = useTranslatedList(located, ['title', 'location', 'tooltip'])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, '')
    return (translated || [])
      .filter(p => filter === 'all' || normalizeStatus(p.status) === filter)
      .filter(p => !q || [titleOf(p), addressOf(p), shortId(p)].some(v => v.toLowerCase().includes(q)))
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
  }, [translated, filter, query])

  const selectPin = (p) => {
    setSelectedId(p.id)
    cardRefs.current[p.id]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
  }

  const locateMe = () => {
    if (!navigator.geolocation) return toast.error(t('citizen:simple.locationUnavailable'))
    navigator.geolocation.getCurrentPosition(
      pos => {
        const c = [pos.coords.latitude, pos.coords.longitude]
        setMe(c)
        setFlyTarget(c)
      },
      () => toast.error(t('citizen:simple.locationUnavailable')),
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="cz-flow relative h-full min-h-[480px] bg-[#e8e8ed] overflow-hidden">
        {/* Map */}
        <div className="absolute inset-0 z-0" data-tour="map-area">
          {!loading && (
            <MapContainer
              center={[DEFAULT_MAP_LAT, DEFAULT_MAP_LNG]}
              zoom={DEFAULT_MAP_ZOOM}
              zoomControl={false}
              style={{ height: '100%', width: '100%' }}
            >
              <TileLayer attribution={TILE.attribution} url={TILE.url} />
              <FitToPoints points={located} />
              <FlyTo target={flyTarget} />
              {viewMode === 'heatmap' && <HeatmapLayer points={visible} />}
              {viewMode === 'pins' && visible.map(p => {
                const selected = p.id === selectedId
                return (
                  <CircleMarker
                    key={p.id}
                    center={coordsOf(p)}
                    radius={selected ? 13 : 9}
                    pathOptions={{ fillColor: statusStyle(p.status).accent, color: '#ffffff', weight: 3, fillOpacity: 1 }}
                    eventHandlers={{ click: () => selectPin(p) }}
                  />
                )
              })}
              {me && <CircleMarker center={me} radius={8} pathOptions={{ fillColor: '#0071e3', color: '#ffffff', weight: 3, fillOpacity: 1 }} />}
            </MapContainer>
          )}
          {loading && (
            <div className="h-full flex items-center justify-center text-[17px] text-[#6e6e73]">{t('citizen:simple.loadingMap')}</div>
          )}
        </div>

        {/* Top: search + filters */}
        <div className="absolute top-0 inset-x-0 z-[500] p-3 sm:p-4 pointer-events-none">
          <div className="max-w-2xl mx-auto space-y-2.5">
            <div className="flex gap-2 pointer-events-auto">
              <label className="flex-1 min-w-0 flex items-center gap-3 h-14 px-4 rounded-[16px] bg-white shadow-[0_4px_18px_rgba(0,0,0,0.14)] focus-within:ring-2 focus-within:ring-[#0071e3]">
                <LuSearch className="w-5 h-5 text-[#6e6e73] flex-shrink-0" aria-hidden />
                <span className="sr-only">{t('citizen:simple.searchMap')}</span>
                <input
                  type="search"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder={t('citizen:simple.searchMap')}
                  className="flex-1 min-w-0 bg-transparent text-[17px] text-[#1d1d1f] placeholder:text-[#86868b] outline-none"
                />
                {query && (
                  <button type="button" onClick={() => setQuery('')} aria-label={t('citizen:simple.clear')}
                    className="w-8 h-8 rounded-[9999px] bg-[#e8e8ed] text-[#6e6e73] flex items-center justify-center">
                    <LuX className="w-4 h-4" />
                  </button>
                )}
              </label>
              <button
                type="button"
                data-tour="map-modes"
                onClick={() => { setViewMode(v => (v === 'pins' ? 'heatmap' : 'pins')); setSelectedId(null) }}
                aria-label={viewMode === 'pins' ? t('citizen:simple.showHeatmap') : t('citizen:simple.showPins')}
                title={viewMode === 'pins' ? t('citizen:simple.showHeatmap') : t('citizen:simple.showPins')}
                className={`w-14 h-14 flex-shrink-0 rounded-[16px] shadow-[0_4px_18px_rgba(0,0,0,0.14)] flex items-center justify-center
                  focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/35
                  ${viewMode === 'heatmap' ? 'bg-[#1d1d1f] text-white' : 'bg-white text-[#1d1d1f]'}`}
              >
                {viewMode === 'pins' ? <LuFlame className="w-6 h-6" /> : <LuMapPinned className="w-6 h-6" />}
              </button>
              <button
                type="button"
                onClick={locateMe}
                aria-label={t('citizen:simple.nearMe')}
                title={t('citizen:simple.nearMe')}
                className="pointer-events-auto w-14 h-14 flex-shrink-0 rounded-[16px] bg-white text-[#0071e3] shadow-[0_4px_18px_rgba(0,0,0,0.16)] flex items-center justify-center
                  focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/35"
              >
                <LuLocateFixed className="w-6 h-6" />
              </button>
            </div>
            <div data-tour="map-filters" className="flex gap-2 overflow-x-auto no-scrollbar pointer-events-auto -mx-3 px-3 sm:mx-0 sm:px-0">
              {FILTERS.map(f => {
                const active = filter === f
                return (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={active}
                    onClick={() => { setFilter(f); setSelectedId(null) }}
                    className={`flex-shrink-0 h-11 px-4 rounded-[9999px] text-[16px] font-medium whitespace-nowrap shadow-[0_2px_10px_rgba(0,0,0,0.12)]
                      flex items-center gap-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/30
                      ${active ? 'bg-[#1d1d1f] text-white' : 'bg-white text-[#1d1d1f]'}`}
                  >
                    {f !== 'all' && <span className="w-2.5 h-2.5 rounded-[9999px]" style={{ background: statusStyle(f).accent }} aria-hidden />}
                    {t(`citizen:simple.filters.${f}`)}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Bottom: report cards */}
        <div className="absolute bottom-0 inset-x-0 z-[500] pb-3 sm:pb-4 pointer-events-none">
          {!loading && viewMode === 'pins' && (
            <div data-tour="map-details"
              className="pointer-events-auto flex gap-3 overflow-x-auto no-scrollbar px-3 sm:px-4 scroll-pl-3 sm:scroll-pl-4 snap-x snap-mandatory">
              {visible.length === 0 && (
                <div className="w-full max-w-md rounded-[18px] bg-white shadow-[0_6px_24px_rgba(0,0,0,0.16)] px-5 py-4 text-[17px] text-[#6e6e73]">
                  {t('citizen:simple.noneOnMap')}
                </div>
              )}
              {visible.map(p => {
                const status = normalizeStatus(p.status)
                const style = statusStyle(p.status)
                const selected = p.id === selectedId
                return (
                  <button
                    key={p.id}
                    ref={el => { cardRefs.current[p.id] = el }}
                    type="button"
                    onClick={() => navigate(`/citizen/complaint/${p.id}`)}
                    onFocus={() => { setSelectedId(p.id); setFlyTarget(coordsOf(p)) }}
                    className={`snap-start flex-shrink-0 w-[86%] max-w-[340px] text-left rounded-[18px] bg-white overflow-hidden flex
                      shadow-[0_6px_24px_rgba(0,0,0,0.16)] focus:outline-none
                      ${selected ? 'ring-[3px] ring-[#0071e3]' : 'ring-1 ring-black/[0.05]'}`}
                  >
                    <span className="w-[5px] flex-shrink-0" style={{ background: style.accent }} aria-hidden />
                    <span className="flex-1 min-w-0 px-4 py-3.5">
                      <span className="flex items-start justify-between gap-2">
                        <span className="text-[17px] font-semibold leading-snug text-[#1d1d1f] line-clamp-1">{titleOf(p) || t('citizen:simple.untitled')}</span>
                        <span className="flex-shrink-0 mt-0.5 text-[12px] font-bold uppercase tracking-[0.04em]" style={{ color: style.color }}>
                          {t(`citizen:simple.status.${status}`)}
                        </span>
                      </span>
                      <span className="mt-1.5 flex items-start gap-1.5 text-[15px] text-[#1d1d1f]">
                        <LuMapPin className="w-4 h-4 mt-[3px] flex-shrink-0 text-[#ff3b30]" aria-hidden />
                        <span className="line-clamp-1">{addressOf(p) || t('citizen:simple.noAddress')}</span>
                      </span>
                      <span className="mt-1.5 flex items-center justify-between text-[14px] text-[#6e6e73]">
                        <span>{formatLocalizedRelativeTime(p.createdAt, '', lang)}</span>
                        <span className="flex items-center gap-0.5 font-mono">#{shortId(p)}<LuChevronRight className="w-4 h-4 text-[#aeaeb2]" /></span>
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </MotionConfig>
  )
}
