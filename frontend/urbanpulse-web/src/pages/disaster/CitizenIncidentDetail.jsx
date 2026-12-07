import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { motion, MotionConfig } from 'framer-motion'
import { LuArrowLeft, LuCheck } from 'react-icons/lu'
import toast from 'react-hot-toast'
import { makeApiCall, apiClient, authStorage } from '../../services/api'
import { getHazardMeta } from '../../utils/hazardTypes'
import { getPriorityTierStyle, getIncidentStatusStyle } from '../../utils/disasterPriorityUtils'
import EvidenceStateBadge from '../../components/disaster/EvidenceStateBadge'
import MultiHazardIntelCard from '../../components/disaster/MultiHazardIntelCard'

const BLUE = '#0071e3'

/**
 * Citizen-facing incident detail (was ComplaintDetail) -- a lighter,
 * consumer-friendly view of the same incident dossier the admin
 * IncidentDossier page shows, plus an "I can confirm this" button
 * (POST /:id/confirm) for citizens to corroborate what they're seeing too.
 */
export default function CitizenIncidentDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [confirming, setConfirming] = useState(null)
  const isLoggedIn = authStorage.isLoggedIn()

  const load = useCallback(async () => {
    try {
      const res = await makeApiCall(apiClient.disaster.incidentById(id))
      if (res?.success) setData(res)
      else toast.error(res?.message || 'Incident not found')
    } catch {
      toast.error('Failed to load incident')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => { load() }, [load])

  const handleConfirm = async (observationId) => {
    setConfirming(observationId)
    try {
      const res = await makeApiCall(apiClient.disaster.confirmObservation(observationId), {
        method: 'POST',
        body: JSON.stringify({ deviceId: isLoggedIn ? undefined : getDeviceId() }),
      })
      if (res?.success) toast.success(res.alreadyConfirmed ? 'Already confirmed' : 'Thanks for confirming')
      else toast.error(res?.message || 'Could not confirm')
    } catch {
      toast.error('Could not confirm')
    } finally {
      setConfirming(null)
    }
  }

  if (loading) {
    return <div className="cz-flow bg-[#f5f5f7] min-h-full flex items-center justify-center text-[15px] text-[#6e6e73]">Loading…</div>
  }
  if (!data?.incident) {
    return <div className="cz-flow bg-[#f5f5f7] min-h-full flex items-center justify-center text-[15px] text-[#6e6e73]">Incident not found.</div>
  }

  const { incident, observations } = data
  const meta = getHazardMeta(incident.hazard_type_code)
  const tier = getPriorityTierStyle(incident.priority_tier)
  const status = getIncidentStatusStyle(incident.status)

  return (
    <MotionConfig reducedMotion="user">
      <div className="cz-flow bg-[#f5f5f7] min-h-full pb-10">
        <div className="max-w-xl mx-auto px-4 sm:px-6 pt-6">
          <button onClick={() => navigate(-1)} className="flex items-center gap-1.5 text-[14px] text-[#6e6e73] mb-4">
            <LuArrowLeft className="w-4 h-4" /> Back
          </button>

          <div className="rounded-[20px] bg-white ring-1 ring-black/[0.05] p-5 mb-5">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-12 h-12 rounded-[12px] bg-[#f5f5f7] flex items-center justify-center flex-shrink-0">
                <meta.Icon className="w-6 h-6 text-[#6e6e73]" />
              </div>
              <div>
                <h1 className="text-[19px] font-bold text-[#1d1d1f]">{meta.label}</h1>
                <p className="text-[13px] text-[#86868b]">{incident.observation_count || 0} report(s) consolidated</p>
              </div>
            </div>
            <div className="flex gap-2">
              <span className={`text-[11px] font-bold uppercase px-2 py-1 border ${tier.badgeClass}`}>{tier.label}</span>
              <span className={`text-[11px] font-bold uppercase px-2 py-1 border ${status.badgeClass}`}>{status.label}</span>
            </div>
          </div>

          <MultiHazardIntelCard incident={incident} variant="citizen" />

          <h2 className="text-[18px] font-semibold text-[#1d1d1f] mb-3">Reports</h2>
          <div className="space-y-3">
            {observations.map((obs) => {
              const img = Array.isArray(obs.image_urls) ? obs.image_urls[0] : null
              return (
                <div key={obs.id} className="rounded-[18px] bg-white ring-1 ring-black/[0.05] p-4">
                  {img && <img src={img} alt="" className="w-full h-44 object-cover rounded-[12px] mb-3" />}
                  <div className="flex items-center justify-between mb-2">
                    <EvidenceStateBadge state={obs.evidence_state} />
                    <span className="text-[12px] text-[#86868b]">{new Date(obs.created_at).toLocaleDateString()}</span>
                  </div>
                  {obs.description && <p className="text-[14px] text-[#1d1d1f] leading-relaxed mb-3">{obs.description}</p>}
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={() => handleConfirm(obs.id)}
                    disabled={confirming === obs.id}
                    className="flex items-center gap-1.5 text-[13px] font-medium px-3 py-1.5 rounded-[9999px] ring-1 ring-black/[0.08] disabled:opacity-50"
                    style={{ color: BLUE }}
                  >
                    <LuCheck className="w-4 h-4" /> I can confirm this
                  </motion.button>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </MotionConfig>
  )
}

function getDeviceId() {
  const key = 'cz_device_id'
  let id = localStorage.getItem(key)
  if (!id) {
    id = `dev_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`
    try { localStorage.setItem(key, id) } catch { /* localStorage unavailable -- id stays session-only */ }
  }
  return id
}
