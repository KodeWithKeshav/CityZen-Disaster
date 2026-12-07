import { useState, useEffect, useCallback } from 'react'
import { MapContainer, TileLayer, CircleMarker, Popup } from 'react-leaflet'
import toast from 'react-hot-toast'
import 'leaflet/dist/leaflet.css'
import { HiPlus, HiRefresh, HiTrash, HiOutlineCloud, HiExclamation } from 'react-icons/hi'
import { makeApiCall, apiClient, authStorage } from '../../services/api'
import { getHazardLabel } from '../../utils/hazardTypes'

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
const TILE_LAYER = GOOGLE_MAPS_API_KEY
  ? { url: `https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}&key=${GOOGLE_MAPS_API_KEY}`, attribution: '&copy; <a href="https://maps.google.com">Google Maps</a>' }
  : { url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }

const DEFAULT_CENTER = [13.0827, 80.2707]

const TIER_DOT = { prolonged: '#881337', slow: '#B45309', moderate: '#6B7280', quick: '#D1D5DB' }
const TIER_STYLE = {
  prolonged: 'border-rose-900 bg-rose-900 text-white',
  slow: 'border-amber-600 bg-amber-50 text-amber-900',
  moderate: 'border-neutral-400 bg-neutral-100 text-neutral-700',
  quick: 'border-neutral-300 bg-white text-neutral-600',
}

function pct(n) {
  const v = Number(n)
  return Number.isFinite(v) ? `${(v * 100).toFixed(0)}%` : '—'
}

/**
 * Admin "Flood Intelligence" page -- backend/services/disaster/
 * floodEnvironment/* computes each watch point's Flood Retention Index
 * from real NASA SRTM slope + live NASA POWER soil-saturation/rainfall.
 * The "Active Hotspots" panel ranks watch points & open incidents near any
 * live GDACS flood/cyclone alert by that index -- "what's already known to
 * be most at risk nearby," not a fabricated predicted storm track (no real
 * forecast-track data source exists for this basin -- see
 * backend/services/disaster/alerts/alertsPoller.js's module doc).
 */
export default function FloodIntelligence() {
  const [watchPoints, setWatchPoints] = useState([])
  const [hotspots, setHotspots] = useState([])
  const [validation, setValidation] = useState(null)
  const [loading, setLoading] = useState(true)
  const [showAddForm, setShowAddForm] = useState(false)
  const [form, setForm] = useState({ name: '', latitude: '', longitude: '', notes: '' })
  const [submitting, setSubmitting] = useState(false)
  const [refreshingId, setRefreshingId] = useState(null)
  const user = authStorage.getUser()
  const canManage = user && ['admin', 'responder'].includes(user.userType || user.role)

  const load = useCallback(async () => {
    try {
      const [wpRes, hsRes, valRes] = await Promise.all([
        makeApiCall(apiClient.disaster.watchPoints),
        canManage ? makeApiCall(apiClient.disaster.floodHotspots) : Promise.resolve({ success: true, hotspots: [] }),
        canManage ? makeApiCall(apiClient.disaster.floodValidation) : Promise.resolve({ success: true, overall: null, byTier: [] }),
      ])
      if (wpRes?.success) setWatchPoints(wpRes.watchPoints || [])
      if (hsRes?.success) setHotspots(hsRes.hotspots || [])
      if (valRes?.success) setValidation(valRes)
    } catch {
      toast.error('Failed to load flood intelligence data')
    } finally {
      setLoading(false)
    }
  }, [canManage])

  useEffect(() => { load() }, [load])

  const handleAdd = async (e) => {
    e.preventDefault()
    const lat = Number(form.latitude)
    const lon = Number(form.longitude)
    if (!form.name.trim() || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      toast.error('Name, latitude and longitude are required')
      return
    }
    setSubmitting(true)
    try {
      const res = await makeApiCall(apiClient.disaster.createWatchPoint, {
        method: 'POST',
        body: JSON.stringify({ name: form.name.trim(), latitude: lat, longitude: lon, notes: form.notes.trim() || null }),
      })
      if (res?.success) {
        toast.success('Watch point added')
        setForm({ name: '', latitude: '', longitude: '', notes: '' })
        setShowAddForm(false)
        load()
      } else toast.error(res?.message || 'Failed to add watch point')
    } catch {
      toast.error('Failed to add watch point')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRefresh = async (id) => {
    setRefreshingId(id)
    try {
      const res = await makeApiCall(apiClient.disaster.refreshWatchPoint(id), { method: 'POST' })
      if (res?.success) { toast.success('Retention index refreshed'); load() }
      else toast.error(res?.message || 'Refresh failed')
    } catch {
      toast.error('Refresh failed')
    } finally {
      setRefreshingId(null)
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Remove this watch point?')) return
    try {
      const res = await makeApiCall(apiClient.disaster.deleteWatchPoint(id), { method: 'DELETE' })
      if (res?.success) { toast.success('Watch point removed'); load() }
      else toast.error(res?.message || 'Delete failed')
    } catch {
      toast.error('Delete failed')
    }
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div>
          <div className="font-mono text-xs text-neutral-500 uppercase tracking-widest mb-0.5">Environmental Intelligence</div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-neutral-900 uppercase flex items-center gap-2">
            <HiOutlineCloud className="w-6 h-6" /> Flood Intelligence
          </h1>
          <p className="text-xs text-neutral-600 font-sans mt-0.5 max-w-2xl">
            Flood Retention Index from real NASA SRTM slope + live NASA POWER soil-saturation and rainfall data.
            Watch points near a live GDACS flood/cyclone alert are ranked below by susceptibility — not a predicted
            storm path (no verified forecast-track source exists for this basin).
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowAddForm((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-black bg-white hover:bg-black hover:text-white text-xs font-mono uppercase tracking-wider font-bold transition-colors"
          >
            <HiPlus className="w-3.5 h-3.5" /> Add Watch Point
          </button>
        )}
      </div>

      {showAddForm && (
        <form onSubmit={handleAdd} className="border border-neutral-300 bg-white p-4 mb-5 grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input
            placeholder="Locality name"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            className="border border-neutral-300 px-2.5 py-2 text-sm font-sans sm:col-span-2"
          />
          <input
            placeholder="Latitude" value={form.latitude}
            onChange={(e) => setForm((f) => ({ ...f, latitude: e.target.value }))}
            className="border border-neutral-300 px-2.5 py-2 text-sm font-mono"
          />
          <input
            placeholder="Longitude" value={form.longitude}
            onChange={(e) => setForm((f) => ({ ...f, longitude: e.target.value }))}
            className="border border-neutral-300 px-2.5 py-2 text-sm font-mono"
          />
          <input
            placeholder="Notes (optional)" value={form.notes}
            onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            className="border border-neutral-300 px-2.5 py-2 text-sm font-sans sm:col-span-3"
          />
          <button
            type="submit" disabled={submitting}
            className="border border-black bg-neutral-900 text-white hover:bg-black text-xs font-mono uppercase tracking-wider font-bold disabled:opacity-50"
          >
            {submitting ? 'Adding…' : 'Save'}
          </button>
        </form>
      )}

      {canManage && hotspots.length > 0 && (
        <div className="border border-rose-900 bg-rose-50 p-4 mb-5">
          <h2 className="font-serif font-bold text-sm uppercase text-rose-900 flex items-center gap-1.5 mb-2">
            <HiExclamation className="w-4 h-4" /> Active Hotspots ({hotspots.length})
          </h2>
          <div className="space-y-3">
            {hotspots.map(({ alert, nearbyWatchPoints, nearbyIncidents }) => (
              <div key={alert.id} className="border border-rose-200 bg-white p-3">
                <div className="font-mono text-xs font-bold text-neutral-900">{alert.title}</div>
                <div className="font-mono text-[11px] text-neutral-500 mb-2">
                  {alert.event_time ? new Date(alert.event_time).toLocaleString() : ''} · radius {alert.radius_km}km
                </div>
                {nearbyWatchPoints.length === 0 && nearbyIncidents.length === 0 ? (
                  <div className="font-mono text-[11px] text-neutral-400">No tracked watch points or open incidents within this alert's radius yet.</div>
                ) : (
                  <div className="font-mono text-[11px] space-y-1">
                    {nearbyWatchPoints.map((p) => (
                      <div key={p.id} className="flex items-center justify-between">
                        <span>{p.name} (watch point)</span>
                        <span className={`px-1.5 py-0.5 border uppercase font-bold text-[10px] ${TIER_STYLE[p.retention_tier] || TIER_STYLE.quick}`}>
                          {p.retention_tier || 'not computed'}
                        </span>
                      </div>
                    ))}
                    {nearbyIncidents.map((i) => (
                      <div key={i.id} className="flex items-center justify-between">
                        <span>{getHazardLabel(i.hazard_type_code)} incident</span>
                        <span className={`px-1.5 py-0.5 border uppercase font-bold text-[10px] ${TIER_STYLE[i.retention_tier] || TIER_STYLE.quick}`}>
                          {i.retention_tier || 'not computed'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {canManage && validation?.overall && validation.overall.total > 0 && (
        <div className="border border-neutral-300 bg-white p-4 mb-5">
          <h2 className="font-serif font-bold text-sm uppercase text-neutral-900 mb-2">
            Retention Index Validation ({validation.overall.total} resolved incident{validation.overall.total === 1 ? '' : 's'} logged)
          </h2>
          <p className="text-xs text-neutral-600 font-sans mb-3">
            How often a resolved incident's actual drain time fell inside its predicted tier's expected band
            (an engineering default, not yet a fitted value — this log is what would let it be calibrated).
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono text-xs">
            <div className="border border-neutral-900 bg-neutral-900 text-white p-2.5">
              <div className="uppercase text-[10px] text-neutral-300">Overall</div>
              <div className="font-bold text-sm">{(validation.overall.accuracy * 100).toFixed(0)}%</div>
            </div>
            {validation.byTier.map((t) => (
              <div key={t.tier} className="border border-neutral-200 p-2.5">
                <div className="uppercase text-[10px] text-neutral-500">{t.tier}</div>
                <div className="font-bold text-sm">{t.accuracy !== null ? `${(t.accuracy * 100).toFixed(0)}%` : '—'}</div>
                <div className="text-[10px] text-neutral-400">{t.withinBand}/{t.total}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="border border-neutral-300 bg-white mb-5" style={{ height: 420 }}>
        <MapContainer center={DEFAULT_CENTER} zoom={11} style={{ height: '100%', width: '100%' }}>
          <TileLayer url={TILE_LAYER.url} attribution={TILE_LAYER.attribution} />
          {watchPoints.map((p) => {
            const lat = Number(p.latitude)
            const lon = Number(p.longitude)
            if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
            return (
              <CircleMarker
                key={p.id}
                center={[lat, lon]}
                radius={8}
                pathOptions={{ color: TIER_DOT[p.retention_tier] || TIER_DOT.quick, fillColor: TIER_DOT[p.retention_tier] || TIER_DOT.quick, fillOpacity: 0.8 }}
              >
                <Popup>
                  <div className="font-sans text-xs">
                    <strong>{p.name}</strong>
                    <br />Retention: {p.retention_tier || 'not computed'} ({pct(p.retention_index)})
                    {p.notes && <><br />{p.notes}</>}
                  </div>
                </Popup>
              </CircleMarker>
            )
          })}
        </MapContainer>
      </div>

      {loading ? (
        <div className="font-mono text-xs text-neutral-500 py-10 text-center">Loading watch points…</div>
      ) : watchPoints.length === 0 ? (
        <div className="font-mono text-xs text-neutral-400 py-10 text-center border border-dashed border-neutral-300">
          No watch points tracked yet. Add a known-vulnerable locality above.
        </div>
      ) : (
        <div className="space-y-2">
          {watchPoints.map((p) => (
            <div key={p.id} className="border border-neutral-300 bg-white p-4 flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <h3 className="font-serif font-bold text-sm text-neutral-900">{p.name}</h3>
                  <span className={`font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 border ${TIER_STYLE[p.retention_tier] || TIER_STYLE.quick}`}>
                    {p.retention_tier || 'not computed'} ({pct(p.retention_index)})
                  </span>
                  <span className="font-mono text-[10px] text-neutral-400">
                    {p.last_computed_at ? `updated ${new Date(p.last_computed_at).toLocaleString()}` : 'never computed'}
                  </span>
                </div>
                {p.notes && <p className="text-xs text-neutral-600 font-sans">{p.notes}</p>}
                <div className="font-mono text-[11px] text-neutral-400 mt-1">
                  {Number(p.latitude).toFixed(4)}, {Number(p.longitude).toFixed(4)}
                </div>
              </div>
              {canManage && (
                <div className="flex gap-1.5 flex-shrink-0">
                  <button
                    type="button" onClick={() => handleRefresh(p.id)} disabled={refreshingId === p.id}
                    className="p-2 border border-neutral-300 hover:border-black transition-colors disabled:opacity-50"
                    title="Refresh retention index"
                  >
                    <HiRefresh className={`w-3.5 h-3.5 ${refreshingId === p.id ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button" onClick={() => handleDelete(p.id)}
                    className="p-2 border border-neutral-300 hover:border-rose-900 hover:text-rose-900 transition-colors"
                    title="Remove"
                  >
                    <HiTrash className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
