import { useEffect, useState } from 'react'
import { HiExclamation, HiX, HiChevronLeft, HiChevronRight } from 'react-icons/hi'
import { makeApiCall, apiClient } from '../../services/api'

const SOURCE_LABELS = {
  'open-meteo': 'Weather',
  usgs: 'Seismic',
  gdacs: 'GDACS',
}

const SEVERITY_STYLES = {
  extreme: 'bg-neutral-900 text-white border-black',
  severe: 'bg-rose-900 text-white border-black',
  moderate: 'bg-amber-600 text-white border-black',
  minor: 'bg-neutral-700 text-white border-black',
}

/**
 * Live multi-source disaster alert strip (Open-Meteo severe weather + USGS
 * earthquakes + GDACS floods/cyclones -- see services/disaster/alerts/*).
 * Polls GET /api/disaster/alerts/active, geofiltered when `latitude`/
 * `longitude` are given. Renders nothing while there are no active alerts,
 * rather than an empty shell.
 */
export default function AlertBanner({ latitude, longitude, dismissible = true }) {
  const [alerts, setAlerts] = useState([])
  const [index, setIndex] = useState(0)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const qs = Number.isFinite(latitude) && Number.isFinite(longitude)
          ? `?latitude=${latitude}&longitude=${longitude}`
          : ''
        const res = await makeApiCall(`${apiClient.disaster.alertsActive}${qs}`)
        if (!cancelled && res?.success) setAlerts(res.alerts || [])
      } catch {
        // Alerts are supplementary -- a failed fetch stays silent, no toast spam.
      }
    }
    load()
    const interval = setInterval(load, 5 * 60 * 1000)
    return () => { cancelled = true; clearInterval(interval) }
  }, [latitude, longitude])

  if (dismissed || alerts.length === 0) return null

  const alert = alerts[Math.min(index, alerts.length - 1)]
  const severityClass = SEVERITY_STYLES[(alert.severity || '').toLowerCase()] || SEVERITY_STYLES.moderate

  return (
    <div className={`flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-2 border-b font-mono text-xs ${severityClass}`}>
      <HiExclamation className="w-4 h-4 flex-shrink-0" />
      <span className="uppercase tracking-wider font-bold flex-shrink-0 border-r border-white/30 pr-2 sm:pr-3">
        {SOURCE_LABELS[alert.source] || alert.source}
      </span>
      <span className="truncate flex-1">{alert.title || alert.description}</span>
      {alerts.length > 1 && (
        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            type="button"
            onClick={() => setIndex((i) => (i - 1 + alerts.length) % alerts.length)}
            className="p-0.5 hover:bg-white/20"
            aria-label="Previous alert"
          >
            <HiChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="text-[10px] opacity-80">{index + 1}/{alerts.length}</span>
          <button
            type="button"
            onClick={() => setIndex((i) => (i + 1) % alerts.length)}
            className="p-0.5 hover:bg-white/20"
            aria-label="Next alert"
          >
            <HiChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {dismissible && (
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="p-0.5 hover:bg-white/20 flex-shrink-0"
          aria-label="Dismiss"
        >
          <HiX className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  )
}
