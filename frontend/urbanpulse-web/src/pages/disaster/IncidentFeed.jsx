import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, MotionConfig } from 'framer-motion'
import { makeApiCall, apiClient } from '../../services/api'
import { getHazardMeta, HAZARD_TYPES } from '../../utils/hazardTypes'
import { getPriorityTierStyle, getIncidentStatusStyle } from '../../utils/disasterPriorityUtils'

/**
 * Citizen-facing public feed of tracked incidents (was ComplaintFeed) --
 * read-only, no auth required (mirrors GET /api/disaster/incidents).
 */
export default function IncidentFeed() {
  const navigate = useNavigate()
  const [incidents, setIncidents] = useState([])
  const [loading, setLoading] = useState(true)
  const [hazardFilter, setHazardFilter] = useState('all')

  useEffect(() => {
    let cancelled = false
    makeApiCall(apiClient.disaster.incidents)
      .then((res) => { if (!cancelled && res?.success) setIncidents(res.incidents || []) })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const filtered = useMemo(
    () => (hazardFilter === 'all' ? incidents : incidents.filter((i) => i.hazard_type_code === hazardFilter)),
    [incidents, hazardFilter]
  )

  return (
    <MotionConfig reducedMotion="user">
      <div className="cz-flow bg-[#f5f5f7] min-h-full pb-10">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-6">
          <h1 className="text-[24px] font-bold text-[#1d1d1f] mb-1">Incident Feed</h1>
          <p className="text-[15px] text-[#6e6e73] mb-4">Every consolidated, tracked damage incident -- public and transparent.</p>

          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-2 mb-4">
            <FilterChip active={hazardFilter === 'all'} onClick={() => setHazardFilter('all')} label="All" />
            {HAZARD_TYPES.map((h) => (
              <FilterChip key={h.code} active={hazardFilter === h.code} onClick={() => setHazardFilter(h.code)} label={h.label} />
            ))}
          </div>

          {loading ? (
            <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-24 rounded-[18px] bg-white ring-1 ring-black/[0.05] animate-pulse" />)}</div>
          ) : filtered.length === 0 ? (
            <p className="text-[16px] text-[#6e6e73] py-10 text-center">No incidents match this filter.</p>
          ) : (
            <div className="space-y-3">
              {filtered.map((incident) => {
                const meta = getHazardMeta(incident.hazard_type_code)
                const tier = getPriorityTierStyle(incident.priority_tier)
                const status = getIncidentStatusStyle(incident.status)
                return (
                  <motion.button
                    key={incident.id}
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onClick={() => navigate(`/citizen/complaint/${incident.id}`)}
                    className="w-full rounded-[18px] bg-white ring-1 ring-black/[0.05] shadow-[0_2px_10px_rgba(0,0,0,0.04)] p-4 flex items-center gap-3 text-left"
                  >
                    <div className="w-12 h-12 rounded-[12px] bg-[#f5f5f7] flex items-center justify-center flex-shrink-0">
                      <meta.Icon className="w-6 h-6 text-[#6e6e73]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[16px] font-medium text-[#1d1d1f] truncate">{meta.label}</p>
                      <p className="text-[13px] text-[#86868b] mt-0.5">{incident.observation_count || 0} report(s) · {incident.last_observed_at ? new Date(incident.last_observed_at).toLocaleDateString() : ''}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1 flex-shrink-0">
                      <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 border ${tier.badgeClass}`}>{tier.label}</span>
                      <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 border ${status.badgeClass}`}>{status.label}</span>
                    </div>
                  </motion.button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </MotionConfig>
  )
}

function FilterChip({ active, onClick, label }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-shrink-0 px-3.5 py-1.5 rounded-[9999px] text-[13px] font-medium whitespace-nowrap transition-colors ${
        active ? 'bg-[#1d1d1f] text-white' : 'bg-white text-[#1d1d1f] ring-1 ring-black/[0.08]'
      }`}
    >
      {label}
    </button>
  )
}
