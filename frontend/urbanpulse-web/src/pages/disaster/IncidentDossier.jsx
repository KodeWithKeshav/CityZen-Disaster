import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { HiArrowLeft, HiRefresh, HiSparkles, HiCheckCircle } from 'react-icons/hi'
import { makeApiCall, apiClient, authStorage } from '../../services/api'
import { getPriorityTierStyle, formatScore, getIncidentStatusStyle } from '../../utils/disasterPriorityUtils'
import { getHazardLabel } from '../../utils/hazardTypes'
import PriorityBreakdownPanel from '../../components/disaster/PriorityBreakdownPanel'
import FloodRetentionCard from '../../components/disaster/FloodRetentionCard'
import MultiHazardIntelCard from '../../components/disaster/MultiHazardIntelCard'
import EvidenceStateBadge from '../../components/disaster/EvidenceStateBadge'
import ExplainAiModal from '../../components/ExplainAiModal'

const STATUS_OPTIONS = ['open', 'assessed', 'responding', 'resolved']

export default function IncidentDossier() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [recomputing, setRecomputing] = useState(false)
  const [analyzingIntel, setAnalyzingIntel] = useState(false)
  const [agencies, setAgencies] = useState([])
  const [explainModal, setExplainModal] = useState({ isOpen: false, imageUrl: null, title: '', category: undefined })
  const user = authStorage.getUser()
  const canReview = user && ['admin', 'responder'].includes(user.userType || user.role)

  const load = useCallback(async () => {
    try {
      const res = await makeApiCall(apiClient.disaster.incidentById(id))
      if (res?.success) setData(res)
      else toast.error(res?.message || 'Failed to load incident')
    } catch {
      toast.error('Failed to load incident')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!canReview) return
    makeApiCall(apiClient.disaster.agencies).then((res) => {
      if (res?.success) setAgencies(res.agencies || [])
    }).catch(() => {})
  }, [canReview])

  const handleRecompute = async () => {
    setRecomputing(true)
    try {
      const res = await makeApiCall(apiClient.disaster.recomputeIncident(id), { method: 'POST' })
      if (res?.success) {
        toast.success('Priority recomputed')
        load()
      } else toast.error(res?.message || 'Recompute failed')
    } catch {
      toast.error('Recompute failed')
    } finally {
      setRecomputing(false)
    }
  }

  const handleAnalyzeIntel = async () => {
    setAnalyzingIntel(true)
    try {
      const res = await makeApiCall(apiClient.disaster.analyzeIncidentIntel(id), { method: 'POST' })
      if (res?.success) {
        toast.success('Multi-hazard intelligence refreshed')
        load()
      } else toast.error(res?.message || 'Intelligence analysis failed')
    } catch {
      toast.error('Intelligence analysis failed')
    } finally {
      setAnalyzingIntel(false)
    }
  }

  const handleUpdate = async (updates) => {
    try {
      const res = await makeApiCall(apiClient.disaster.updateIncident(id), { method: 'PATCH', body: JSON.stringify(updates) })
      if (res?.success) {
        toast.success('Incident updated')
        load()
      } else toast.error(res?.message || 'Update failed')
    } catch {
      toast.error('Update failed')
    }
  }

  const handleReviewObservation = async (observationId) => {
    try {
      const res = await makeApiCall(apiClient.disaster.reviewObservation(observationId), { method: 'POST' })
      if (res?.success) {
        toast.success('Marked human-reviewed')
        load()
      } else toast.error(res?.message || 'Review failed')
    } catch {
      toast.error('Review failed')
    }
  }

  if (loading) {
    return <div className="p-6 font-mono text-xs text-neutral-500">Loading incident dossier…</div>
  }
  if (!data?.incident) {
    return <div className="p-6 font-mono text-xs text-neutral-500">Incident not found.</div>
  }

  const { incident, observations, evidenceLog, priorityHistory, externalCorroboration } = data
  const tierStyle = getPriorityTierStyle(incident.priority_tier)
  const statusStyle = getIncidentStatusStyle(incident.status)
  const score = formatScore(incident.priority_score)

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <button onClick={() => navigate(-1)} className="flex items-center gap-1.5 text-xs font-mono text-neutral-500 hover:text-neutral-900">
        <HiArrowLeft className="w-3.5 h-3.5" /> Back
      </button>

      <div className="border border-neutral-300 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div>
            <div className="font-mono text-[10px] text-neutral-400 uppercase tracking-widest mb-1">
              INCIDENT #{String(incident.id).slice(-8).toUpperCase()}
            </div>
            <h1 className="font-serif text-2xl font-bold text-neutral-900">{getHazardLabel(incident.hazard_type_code)}</h1>
          </div>
          <div className="flex gap-2 flex-wrap">
            {score !== null && (
              <span className={`text-xs font-bold tracking-wider uppercase px-2.5 py-1 border ${tierStyle.badgeClass}`}>
                {tierStyle.label} · {score}
              </span>
            )}
            <span className={`text-xs font-bold tracking-wider uppercase px-2.5 py-1 border ${statusStyle.badgeClass}`}>
              {statusStyle.label}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 font-mono text-xs text-neutral-600 border-t border-neutral-100 pt-4">
          <div><div className="text-neutral-400 uppercase text-[10px]">Observations</div><div className="text-neutral-900 font-bold">{incident.observation_count || 0}</div></div>
          <div><div className="text-neutral-400 uppercase text-[10px]">First Observed</div><div className="text-neutral-900">{incident.first_observed_at ? new Date(incident.first_observed_at).toLocaleString() : '—'}</div></div>
          <div><div className="text-neutral-400 uppercase text-[10px]">Last Observed</div><div className="text-neutral-900">{incident.last_observed_at ? new Date(incident.last_observed_at).toLocaleString() : '—'}</div></div>
          <div><div className="text-neutral-400 uppercase text-[10px]">Location</div><div className="text-neutral-900">{Number(incident.centroid_latitude).toFixed(4)}, {Number(incident.centroid_longitude).toFixed(4)}</div></div>
        </div>

        {canReview && (
          <div className="mt-4 pt-4 border-t border-neutral-100 flex flex-wrap items-center gap-2">
            <select
              value={incident.status}
              onChange={(e) => handleUpdate({ status: e.target.value })}
              className="border border-neutral-300 px-2 py-1.5 text-xs font-mono uppercase bg-white"
            >
              {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select
              value={incident.assigned_agency_id || ''}
              onChange={(e) => handleUpdate({ assignedAgencyId: e.target.value || null })}
              className="border border-neutral-300 px-2 py-1.5 text-xs font-mono bg-white"
            >
              <option value="">Assign agency…</option>
              {agencies.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.agency_type})</option>)}
            </select>
            <button
              type="button"
              onClick={handleRecompute}
              disabled={recomputing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-black bg-white hover:bg-black hover:text-white text-xs font-mono uppercase tracking-wider font-bold transition-colors disabled:opacity-50"
            >
              <HiRefresh className={`w-3.5 h-3.5 ${recomputing ? 'animate-spin' : ''}`} /> Recompute Priority
            </button>
          </div>
        )}
      </div>

      <PriorityBreakdownPanel breakdown={incident.priority_breakdown} />

      <FloodRetentionCard incident={incident} />

      <MultiHazardIntelCard
        incident={incident}
        onAnalyze={canReview ? handleAnalyzeIntel : null}
        analyzing={analyzingIntel}
      />

      <div className="border border-neutral-300 bg-white">
        <div className="p-4 sm:p-6 border-b border-neutral-200">
          <h2 className="font-serif font-bold text-sm uppercase text-neutral-900">Observation Timeline ({observations.length})</h2>
        </div>
        <div className="divide-y divide-neutral-100">
          {observations.length === 0 && <div className="p-6 text-xs font-mono text-neutral-400">No observations yet.</div>}
          {observations.map((obs) => {
            const img = Array.isArray(obs.image_urls) ? obs.image_urls[0] : null
            return (
              <div key={obs.id} className="p-4 sm:p-6 flex flex-col sm:flex-row gap-4">
                {img && (
                  <img src={img} alt="" className="w-full sm:w-32 h-32 object-cover border border-neutral-200 flex-shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <EvidenceStateBadge state={obs.evidence_state} />
                    <span className="font-mono text-[10px] text-neutral-400">{new Date(obs.created_at).toLocaleString()}</span>
                    {obs.verification_result?.confidence !== undefined && (
                      <span className="font-mono text-[10px] text-neutral-500">
                        AI confidence: {Math.round(Number(obs.verification_result.confidence) * 100)}%
                      </span>
                    )}
                  </div>
                  {obs.title && <h3 className="font-serif font-bold text-sm text-neutral-900 mb-1">{obs.title}</h3>}
                  {obs.description && <p className="text-xs text-neutral-600 font-sans leading-relaxed mb-2">{obs.description}</p>}
                  <div className="flex flex-wrap gap-2">
                    {img && (
                      <button
                        type="button"
                        onClick={() => setExplainModal({ isOpen: true, imageUrl: img, title: obs.title || getHazardLabel(obs.hazard_type_code), category: obs.hazard_type_code })}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-neutral-900 text-white hover:bg-neutral-800 border border-black font-mono text-[10px] uppercase font-bold transition-colors"
                      >
                        <HiSparkles className="w-3 h-3 text-neutral-300" /> Explain AI
                      </button>
                    )}
                    {canReview && obs.evidence_state !== 'human_reviewed' && (
                      <button
                        type="button"
                        onClick={() => handleReviewObservation(obs.id)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-emerald-600 text-emerald-800 hover:bg-emerald-50 font-mono text-[10px] uppercase font-bold transition-colors"
                      >
                        <HiCheckCircle className="w-3 h-3" /> Mark Human-Reviewed
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {priorityHistory?.length > 0 && (
        <div className="border border-neutral-300 bg-white">
          <div className="p-4 sm:p-6 border-b border-neutral-200">
            <h2 className="font-serif font-bold text-sm uppercase text-neutral-900">Priority Band Change History</h2>
          </div>
          <div className="divide-y divide-neutral-100 font-mono text-xs">
            {priorityHistory.map((h) => (
              <div key={h.id} className="p-3 sm:p-4 flex flex-wrap items-center gap-2 text-neutral-600">
                <span className="text-neutral-400">{new Date(h.changed_at).toLocaleString()}</span>
                <span>{h.old_tier || '—'} → <strong className="text-neutral-900">{h.new_tier}</strong></span>
                <span className="text-neutral-400">({h.reason})</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {externalCorroboration?.length > 0 && (
        <div className="border border-neutral-300 bg-white">
          <div className="p-4 sm:p-6 border-b border-neutral-200">
            <h2 className="font-serif font-bold text-sm uppercase text-neutral-900">External Corroboration</h2>
          </div>
          <div className="divide-y divide-neutral-100 font-mono text-xs">
            {externalCorroboration.map((c) => (
              <div key={c.id} className="p-3 sm:p-4 text-neutral-600">
                <span className="uppercase font-bold text-neutral-900">{c.source}</span>: {c.summary || c.description || '—'}
              </div>
            ))}
          </div>
        </div>
      )}

      <ExplainAiModal
        isOpen={explainModal.isOpen}
        onClose={() => setExplainModal((prev) => ({ ...prev, isOpen: false }))}
        imageUrl={explainModal.imageUrl}
        title={explainModal.title}
        category={explainModal.category}
        endpoint={apiClient.disaster.explainEvidence}
      />
    </div>
  )
}
