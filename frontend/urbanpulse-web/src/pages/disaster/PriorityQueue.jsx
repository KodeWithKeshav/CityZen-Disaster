import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { HiArrowRight } from 'react-icons/hi'
import { makeApiCall, apiClient } from '../../services/api'
import { getPriorityTierStyle, formatScore, getIncidentStatusStyle } from '../../utils/disasterPriorityUtils'
import { getHazardLabel } from '../../utils/hazardTypes'

const TIER_ORDER = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'MINIMAL']

export default function PriorityQueue() {
  const [incidents, setIncidents] = useState([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('all')
  const navigate = useNavigate()

  useEffect(() => {
    let cancelled = false
    makeApiCall(apiClient.disaster.incidents)
      .then((res) => {
        if (cancelled) return
        if (res?.success) setIncidents(res.incidents || [])
        else toast.error(res?.message || 'Failed to load priority queue')
      })
      .catch(() => { if (!cancelled) toast.error('Failed to load priority queue') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const filtered = useMemo(() => {
    const list = statusFilter === 'all' ? incidents : incidents.filter((i) => i.status === statusFilter)
    return [...list].sort((a, b) => {
      const ta = TIER_ORDER.indexOf(a.priority_tier || 'MINIMAL')
      const tb = TIER_ORDER.indexOf(b.priority_tier || 'MINIMAL')
      if (ta !== tb) return ta - tb
      return (b.priority_score || 0) - (a.priority_score || 0)
    })
  }, [incidents, statusFilter])

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto">
      <div className="mb-5">
        <div className="font-mono text-xs text-neutral-500 uppercase tracking-widest mb-0.5">Response Prioritisation</div>
        <h1 className="font-serif text-xl sm:text-2xl font-bold text-neutral-900 uppercase">Priority Queue</h1>
        <p className="text-xs text-neutral-600 font-sans mt-0.5">
          Ranked by the 6-dimension AHP-weighted engine (severity, evidence confidence, population impact, critical
          infrastructure, access-loss index, time &amp; change).
        </p>
      </div>

      <div className="flex gap-1.5 flex-wrap font-mono text-xs mb-4">
        {['all', 'open', 'assessed', 'responding', 'resolved'].map((f) => (
          <button
            key={f}
            onClick={() => setStatusFilter(f)}
            className={`px-2.5 sm:px-3 py-1.5 border uppercase tracking-wider transition-colors ${
              statusFilter === f ? 'bg-neutral-900 text-white border-black font-bold' : 'border-neutral-300 text-neutral-700 hover:border-black bg-white'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="font-mono text-xs text-neutral-500 py-10 text-center">Loading priority queue…</div>
      ) : filtered.length === 0 ? (
        <div className="font-mono text-xs text-neutral-400 py-10 text-center border border-dashed border-neutral-300">No incidents in this view.</div>
      ) : (
        <div className="border border-neutral-300 bg-white divide-y divide-neutral-100">
          {filtered.map((incident, idx) => {
            const tierStyle = getPriorityTierStyle(incident.priority_tier)
            const statusStyle = getIncidentStatusStyle(incident.status)
            const score = formatScore(incident.priority_score)
            return (
              <button
                key={incident.id}
                type="button"
                onClick={() => navigate(`/admin/disaster/incidents/${incident.id}`)}
                className="w-full flex items-center gap-3 sm:gap-4 p-3 sm:p-4 text-left hover:bg-neutral-50 transition-colors"
              >
                <span className="font-mono text-xs text-neutral-300 font-bold w-6 flex-shrink-0">{idx + 1}</span>
                <span className={`text-[10px] font-bold tracking-wider uppercase px-2 py-1 border flex-shrink-0 ${tierStyle.badgeClass}`}>
                  {tierStyle.label}
                </span>
                <span className="font-mono text-xs font-bold text-neutral-900 w-10 flex-shrink-0">{score !== null ? score : '—'}</span>
                <div className="flex-1 min-w-0">
                  <div className="font-serif font-bold text-sm text-neutral-900 truncate">{getHazardLabel(incident.hazard_type_code)}</div>
                  <div className="font-mono text-[11px] text-neutral-400">
                    {incident.observation_count || 0} observation(s) · {incident.last_observed_at ? new Date(incident.last_observed_at).toLocaleString() : '—'}
                  </div>
                </div>
                <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 border flex-shrink-0 hidden sm:inline-block ${statusStyle.badgeClass}`}>
                  {statusStyle.label}
                </span>
                <HiArrowRight className="w-4 h-4 text-neutral-400 flex-shrink-0" />
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
