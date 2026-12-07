import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, MotionConfig } from 'framer-motion'
import { makeApiCall, apiClient } from '../../services/api'
import { getHazardMeta } from '../../utils/hazardTypes'
import EvidenceStateBadge from '../../components/disaster/EvidenceStateBadge'

/**
 * "My Observations" (was PersonalReports) -- this citizen's own submitted
 * reports, each still showing its individual evidence state even after
 * merging into a shared incident (see backend/database/disaster/
 * 001_core_schema.sql module doc on the observation/incident distinction).
 */
export default function MyObservations() {
  const navigate = useNavigate()
  const [observations, setObservations] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    // `mine=true` is resolved server-side from the caller's own JWT (see
    // backend/routes/disaster/observations.js) -- never a client-supplied id.
    makeApiCall(`${apiClient.disaster.observations}?mine=true`)
      .then((res) => { if (!cancelled && res?.success) setObservations(res.observations || []) })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  return (
    <MotionConfig reducedMotion="user">
      <div className="cz-flow bg-[#f5f5f7] min-h-full pb-10">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-6">
          <h1 className="text-[24px] font-bold text-[#1d1d1f] mb-1">My Observations</h1>
          <p className="text-[15px] text-[#6e6e73] mb-4">Every report you've submitted, and its current evidence state.</p>

          {loading ? (
            <div className="space-y-3">{[0, 1].map((i) => <div key={i} className="h-24 rounded-[18px] bg-white ring-1 ring-black/[0.05] animate-pulse" />)}</div>
          ) : observations.length === 0 ? (
            <p className="text-[16px] text-[#6e6e73] py-10 text-center">You haven't submitted any reports yet.</p>
          ) : (
            <div className="space-y-3">
              {observations.map((obs) => {
                const meta = getHazardMeta(obs.hazard_type_code)
                const img = Array.isArray(obs.image_urls) ? obs.image_urls[0] : null
                return (
                  <motion.button
                    key={obs.id}
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onClick={() => obs.incident_id && navigate(`/citizen/complaint/${obs.incident_id}`)}
                    className="w-full rounded-[18px] bg-white ring-1 ring-black/[0.05] shadow-[0_2px_10px_rgba(0,0,0,0.04)] p-4 flex items-center gap-3 text-left"
                  >
                    <div className="w-12 h-12 rounded-[12px] bg-[#f5f5f7] flex items-center justify-center flex-shrink-0 overflow-hidden">
                      {img ? <img src={img} alt="" className="w-full h-full object-cover" /> : <meta.Icon className="w-6 h-6 text-[#6e6e73]" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[16px] font-medium text-[#1d1d1f] truncate">{obs.title || meta.label}</p>
                      <p className="text-[13px] text-[#86868b] mt-0.5">{new Date(obs.created_at).toLocaleDateString()}</p>
                    </div>
                    <EvidenceStateBadge state={obs.evidence_state} />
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
