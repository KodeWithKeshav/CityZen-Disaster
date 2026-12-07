import { useState, useEffect, useCallback } from 'react'
import toast from 'react-hot-toast'
import { HiRefresh, HiExclamation } from 'react-icons/hi'
import { makeApiCall, apiClient, authStorage } from '../../services/api'

const SOURCE_LABELS = { 'open-meteo': 'Open-Meteo (Weather)', usgs: 'USGS (Seismic)', gdacs: 'GDACS (Flood/Cyclone)' }
const SEVERITY_BADGE = {
  extreme: 'border border-black bg-neutral-900 text-white',
  severe: 'border border-rose-900 bg-rose-900 text-white',
  moderate: 'border border-amber-600 bg-amber-50 text-amber-900',
  minor: 'border border-neutral-300 bg-neutral-100 text-neutral-700',
}

export default function Alerts() {
  const [alerts, setAlerts] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [sourceFilter, setSourceFilter] = useState('all')
  const user = authStorage.getUser()
  const canRefresh = user && ['admin', 'responder'].includes(user.userType || user.role)

  const load = useCallback(async () => {
    try {
      const res = await makeApiCall(canRefresh ? apiClient.disaster.alertsAll : apiClient.disaster.alertsActive)
      if (res?.success) setAlerts(res.alerts || [])
      else toast.error(res?.message || 'Failed to load alerts')
    } catch {
      toast.error('Failed to load alerts')
    } finally {
      setLoading(false)
    }
  }, [canRefresh])

  useEffect(() => { load() }, [load])

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      const res = await makeApiCall(apiClient.disaster.alertsRefresh, { method: 'POST' })
      if (res?.success) {
        toast.success('Alert sources polled')
        load()
      } else toast.error(res?.message || 'Refresh failed')
    } catch {
      toast.error('Refresh failed')
    } finally {
      setRefreshing(false)
    }
  }

  const filtered = sourceFilter === 'all' ? alerts : alerts.filter((a) => a.source === sourceFilter)

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div>
          <div className="font-mono text-xs text-neutral-500 uppercase tracking-widest mb-0.5">Real-Time Intelligence</div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-neutral-900 uppercase">Disaster Alerts</h1>
          <p className="text-xs text-neutral-600 font-sans mt-0.5">
            Live feed from Open-Meteo severe weather, USGS earthquakes (M≥2.5), and GDACS flood/cyclone events.
          </p>
        </div>
        {canRefresh && (
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-black bg-white hover:bg-black hover:text-white text-xs font-mono uppercase tracking-wider font-bold transition-colors disabled:opacity-50"
          >
            <HiRefresh className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Poll Now
          </button>
        )}
      </div>

      <div className="flex gap-1.5 flex-wrap font-mono text-xs mb-4">
        {['all', 'open-meteo', 'usgs', 'gdacs'].map((f) => (
          <button
            key={f}
            onClick={() => setSourceFilter(f)}
            className={`px-2.5 sm:px-3 py-1.5 border uppercase tracking-wider transition-colors ${
              sourceFilter === f ? 'bg-neutral-900 text-white border-black font-bold' : 'border-neutral-300 text-neutral-700 hover:border-black bg-white'
            }`}
          >
            {f === 'all' ? 'All' : SOURCE_LABELS[f]}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="font-mono text-xs text-neutral-500 py-10 text-center">Loading alerts…</div>
      ) : filtered.length === 0 ? (
        <div className="font-mono text-xs text-neutral-400 py-10 text-center border border-dashed border-neutral-300">
          No active alerts in this view.
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((alert) => (
            <div key={alert.id} className="border border-neutral-300 bg-white p-4 flex items-start gap-3">
              <HiExclamation className="w-5 h-5 text-neutral-400 flex-shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-neutral-500">{SOURCE_LABELS[alert.source] || alert.source}</span>
                  <span className={`font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 ${SEVERITY_BADGE[(alert.severity || '').toLowerCase()] || SEVERITY_BADGE.minor}`}>
                    {alert.severity || 'unknown'}
                  </span>
                  <span className="font-mono text-[10px] text-neutral-400">{alert.event_time ? new Date(alert.event_time).toLocaleString() : ''}</span>
                </div>
                <h3 className="font-serif font-bold text-sm text-neutral-900 mb-1">{alert.title}</h3>
                {alert.description && <p className="text-xs text-neutral-600 font-sans leading-relaxed">{alert.description}</p>}
                {Number.isFinite(Number(alert.latitude)) && (
                  <div className="font-mono text-[11px] text-neutral-400 mt-1">
                    {Number(alert.latitude).toFixed(3)}, {Number(alert.longitude).toFixed(3)} · radius {alert.radius_km || 50}km
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
