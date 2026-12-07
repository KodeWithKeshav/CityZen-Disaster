import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { MotionConfig } from 'framer-motion'
import { MapContainer, TileLayer, CircleMarker } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import toast from 'react-hot-toast'
import {
  LuChevronLeft, LuShare, LuMapPin, LuThumbsUp, LuCheck, LuSparkles, LuChevronDown,
  LuRotateCcw, LuExternalLink, LuCircleAlert,
} from 'react-icons/lu'
import { makeApiCall, apiClient } from '../../services/api'
import { getPriorityTier, normalizePriorityScore, getCategoryLabel } from '../../utils/priorityUtils'
import { useTranslatedObject, useTranslatedList } from '../../context/TranslationContext'
import { formatLocalizedDateTime } from '../../utils/dateLocale'
import ExplainAiModal from '../../components/ExplainAiModal'
import GeometryEstimateCard from '../../components/GeometryEstimateCard'
import { categoryMeta } from '../../components/submit/constants'
import { normalizeStatus, statusStyle, shortId, reportAddress, reportCoords, reportCategory } from '../../components/simple/reportUi'
import '../../components/submit/submitFlow.css'

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY
const TILE_URL = GOOGLE_MAPS_API_KEY
  ? `https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}&key=${GOOGLE_MAPS_API_KEY}`
  : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'

/**
 * One report, 311-style: ID and status, title, where it is (with a small
 * map), a big Support button, photo, description and the update timeline.
 * Technical AI / priority details are folded away under "More details".
 */
export default function ComplaintDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { t, i18n } = useTranslation(['citizen', 'admin', 'complaint', 'common'])
  const [complaint, setComplaint] = useState(null)
  const [loading, setLoading] = useState(true)
  const [progress, setProgress] = useState([])
  const [voting, setVoting] = useState(false)
  const [showAiExplainModal, setShowAiExplainModal] = useState(false)
  const [reopening, setReopening] = useState(false)



  const translatedComplaint = useTranslatedObject(complaint, [
    'title',
    'complaintTitle',
    'description',
    'location',
    'location_address',
    'citizenName',
  ])
  const translatedAiAnalysis = useTranslatedObject(complaint?.aiAnalysis || null, [
    'sentiment',
    'urgency',
    'summary',
  ])
  const translatedProgress = useTranslatedList(progress, ['status', 'note'])

  const fetchDetail = async () => {
    try {
      const [cRes, pRes] = await Promise.allSettled([
        makeApiCall(apiClient.complaints.byId(id)),
        makeApiCall(apiClient.complaints.progress(id)),
      ])
      let fetchedComplaint = null
      if (cRes.status === 'fulfilled' && cRes.value?.success) {
        const c = cRes.value.complaint || cRes.value.data || {}
        fetchedComplaint = {
          ...c,
          citizenName: c.users?.full_name || c.user?.full_name || c.citizenName || c.user_name || c.full_name || t('citizen:feed.verifiedCitizen'),
          createdAt: c.createdAt || c.created_at,
          imageUrl: c.imageUrl || (Array.isArray(c.image_urls) ? c.image_urls[0] : null),
          location: c.location || {
            address: c.location_address,
            lat: c.location_latitude,
            lng: c.location_longitude,
          },
          votes: c.votes ?? c.vote_count ?? 0,
        }
        setComplaint(fetchedComplaint)
      } else if (cRes.status === 'rejected') {
        toast.error(cRes.reason?.message || t('citizen:complaintDetail.loadFailed'))
      } else if (cRes.status === 'fulfilled' && !cRes.value?.success) {
        toast.error(cRes.value?.message || t('citizen:complaintDetail.loadFailed'))
      }

      if (pRes.status === 'fulfilled' && pRes.value?.success) {
        const data = pRes.value.data || {}
        const stageTimeline = (data.stages || []).map(s => ({
          status: s.stage_name || s.stage_status || s.status,
          note: s.stage_description || s.note,
          updatedAt: s.updated_at || s.updatedAt || s.created_at,
        }))
        const actionTimeline = (data.timeline || []).map(entry => ({
          status: entry.action_type || entry.status || 'UPDATE',
          note: entry.action_description || entry.note,
          updatedAt: entry.created_at || entry.updatedAt,
        }))
        const updatesTimeline = (fetchedComplaint?.updates || []).map(u => ({
          status: u.new_status || u.status || 'UPDATE',
          note: u.update_notes || u.note,
          updatedAt: u.created_at || u.updatedAt,
        }))
        setProgress(
          stageTimeline.length
            ? stageTimeline
            : actionTimeline.length
              ? actionTimeline
              : updatesTimeline
        )
      } else if (fetchedComplaint?.updates?.length) {
        setProgress(
          fetchedComplaint.updates.map(u => ({
            status: u.new_status || u.status || 'UPDATE',
            note: u.update_notes || u.note,
            updatedAt: u.created_at || u.updatedAt,
          }))
        )
      }
    } catch {
      toast.error(t('citizen:complaintDetail.loadFailed'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchDetail()
  }, [id])

  const handleVote = async () => {
    if (!complaint) return
    setVoting(true)
    try {
      const res = await makeApiCall(apiClient.complaints.vote(), {
        method: 'POST',
        body: JSON.stringify({ complaintId: id }),
      })
      if (res.success) {
        const voteCount = res?.data?.voteCount
        const currentVotes = complaint.votes ?? complaint.vote_count ?? 0
        const nextVotes = typeof voteCount === 'number' ? voteCount : currentVotes + 1
        setComplaint(prev => ({
          ...prev,
          votes: nextVotes,
          vote_count: nextVotes,
          userVoted: typeof res?.data?.userVoted === 'boolean' ? res.data.userVoted : prev.userVoted,
        }))
        toast.success(
          res?.data?.action === 'unvoted' || res?.data?.action === 'removed'
            ? (res.message || t('citizen:complaintDetail.voteRemoved'))
            : t('citizen:complaintDetail.voteLogged')
        )
      } else {
        toast.error(res.message || t('citizen:complaintDetail.votingUnavailable'))
      }
    } catch (err) {
      toast.error(err.message || t('citizen:complaintDetail.votingUnavailable'))
    } finally {
      setVoting(false)
    }
  }

  const handleReopen = async () => {
    if (!complaint) return
    setReopening(true)
    try {
      const res = await makeApiCall(apiClient.complaints.reopen(id), { method: 'POST' })
      if (res?.success) {
        toast.success(t('citizen:complaintDetail.reopened'))
        setComplaint(prev => ({ ...prev, status: 'in_progress' }))
      } else {
        toast.error(res?.message || t('citizen:complaintDetail.reopenFailed'))
      }
    } catch (err) {
      toast.error(err.message || t('citizen:complaintDetail.reopenFailed'))
    } finally {
      setReopening(false)
    }
  }

  const handleShare = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href)
      toast.success(t('citizen:complaintDetail.linkCopied'))
    }
  }


  if (loading) {
    return (
      <div className="cz-flow bg-[#f5f5f7] min-h-full">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-6 space-y-4">
          <div className="h-10 w-28 rounded-[9999px] bg-white animate-pulse" />
          <div className="h-[340px] rounded-[20px] bg-white animate-pulse" />
          <div className="h-[160px] rounded-[20px] bg-white animate-pulse" />
        </div>
      </div>
    )
  }

  if (!complaint) {
    return (
      <div className="cz-flow bg-[#f5f5f7] min-h-full">
        <div className="max-w-xl mx-auto px-4 sm:px-6 pt-12">
          <div className="rounded-[20px] bg-white ring-1 ring-black/[0.05] px-6 py-12 text-center">
            <LuCircleAlert className="w-12 h-12 mx-auto text-[#aeaeb2]" strokeWidth={1.6} />
            <p className="mt-4 text-[20px] font-semibold text-[#1d1d1f]">{t('citizen:simple.notFound')}</p>
            <p className="mt-1 text-[17px] text-[#6e6e73]">{t('citizen:simple.notFoundHint')}</p>
            <button type="button" onClick={() => navigate(-1)}
              className="mt-6 h-14 px-7 rounded-[14px] bg-[#0071e3] text-white text-[18px] font-semibold">
              {t('citizen:simple.goBack')}
            </button>
          </div>
        </div>
      </div>
    )
  }

  const c = translatedComplaint || complaint
  const lang = i18n.resolvedLanguage || i18n.language
  const status = normalizeStatus(c.status)
  const style = statusStyle(c.status)
  const cat = reportCategory(c)
  const meta = categoryMeta(cat)
  const catLabel = meta ? t(`complaint:flow.cat.${cat}`) : cat ? getCategoryLabel(cat, t) : ''
  const address = reportAddress(c)
  const coords = reportCoords(c)
  const createdAt = formatLocalizedDateTime(c.createdAt, lang)
  const voteTotal = c.votes ?? c.vote_count ?? 0
  const voted = !!c.userVoted
  const tier = getPriorityTier(c, t)
  const mapsHref = coords
    ? `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`
    : address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : null

  const timeline = [
    { status: t('citizen:simple.reportReceived'), updatedAt: c.createdAt },
    ...translatedProgress,
  ]

  const scoreRows = [
    [t('citizen:complaintDetail.infraImpact'), normalizePriorityScore(c.location_sensitivity_score), '/ 100'],
    [t('citizen:complaintDetail.modelConfidence'), normalizePriorityScore(c.ai_confidence_score), '%'],
    [t('citizen:complaintDetail.severityUrgency'), normalizePriorityScore(c.emotion_score), '/ 100'],
  ].filter(([, v]) => v !== null)
  const ai = c.aiAnalysis
  const aiSummary = translatedAiAnalysis?.summary || ai?.summary

  return (
    <MotionConfig reducedMotion="user">
      <div className="cz-flow bg-[#f5f5f7] min-h-full" data-tour="complaint-detail">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-4 md:pt-8 pb-10 space-y-4">
          {/* Top bar */}
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => navigate(-1)}
              className="h-11 pl-2 pr-4 -ml-2 rounded-[9999px] flex items-center gap-1 text-[17px] font-medium text-[#0071e3] hover:bg-[#0071e3]/[0.08]
                focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/30">
              <LuChevronLeft className="w-6 h-6" /> {t('citizen:simple.back')}
            </button>
            <button type="button" onClick={handleShare} aria-label={t('citizen:simple.share')} title={t('citizen:simple.share')}
              className="w-11 h-11 rounded-[9999px] flex items-center justify-center text-[#0071e3] hover:bg-[#0071e3]/[0.08]
                focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/30">
              <LuShare className="w-5 h-5" />
            </button>
          </div>

          {/* Summary card */}
          <section className="rounded-[20px] bg-white ring-1 ring-black/[0.05] overflow-hidden">
            <div className="h-[5px]" style={{ background: style.accent }} aria-hidden />
            <div className="px-5 sm:px-6 pt-5 pb-6">
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-[15px] text-[#6e6e73]">#{shortId(c)}</span>
                <span className="text-[14px] font-bold uppercase tracking-[0.05em]" style={{ color: style.color }}>
                  {t(`citizen:simple.status.${status}`)}
                </span>
              </div>
              <h1 className="mt-2 text-[26px] sm:text-[30px] font-bold leading-tight tracking-[-0.02em] text-[#1d1d1f]">
                {c.title || c.complaintTitle || t('citizen:simple.untitled')}
              </h1>
              {catLabel && <p className="mt-1 text-[17px] text-[#6e6e73]">{catLabel}</p>}

              <p className="mt-4 flex items-start gap-2 text-[17px] text-[#1d1d1f]">
                <LuMapPin className="w-5 h-5 mt-[3px] flex-shrink-0 text-[#ff3b30]" aria-hidden />
                <span>{address || t('citizen:simple.noAddress')}</span>
              </p>

              {coords && (
                <div className="mt-3 h-44 sm:h-52 rounded-[14px] overflow-hidden ring-1 ring-black/[0.06] relative z-0">
                  <MapContainer
                    center={[coords.lat, coords.lng]}
                    zoom={16}
                    zoomControl={false}
                    dragging={false}
                    scrollWheelZoom={false}
                    doubleClickZoom={false}
                    touchZoom={false}
                    keyboard={false}
                    attributionControl={false}
                    style={{ height: '100%', width: '100%' }}
                  >
                    <TileLayer url={TILE_URL} />
                    <CircleMarker center={[coords.lat, coords.lng]} radius={11}
                      pathOptions={{ fillColor: '#ff3b30', color: '#ffffff', weight: 3, fillOpacity: 1 }} />
                  </MapContainer>
                </div>
              )}
              {mapsHref && (
                <a href={mapsHref} target="_blank" rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 text-[16px] font-medium text-[#0071e3] hover:underline">
                  {t('citizen:simple.openInMaps')} <LuExternalLink className="w-4 h-4" />
                </a>
              )}

              {createdAt && (
                <p className="mt-4 text-[16px] text-[#6e6e73]">{t('citizen:simple.reportedOn', { date: createdAt })}</p>
              )}

              {/* Actions */}
              <div className="mt-5 flex flex-col sm:flex-row gap-3">
                <button type="button" onClick={handleVote} disabled={voting} aria-pressed={voted}
                  className={`w-full sm:flex-1 h-14 flex-shrink-0 rounded-[14px] text-[18px] font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60
                    focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/35
                    ${voted ? 'bg-[#0071e3] text-white' : 'bg-white text-[#0071e3] ring-2 ring-[#0071e3] hover:bg-[#0071e3]/[0.06]'}`}>
                  {voted ? <LuCheck className="w-5 h-5" strokeWidth={2.6} /> : <LuThumbsUp className="w-5 h-5" />}
                  {voted ? t('citizen:simple.supported') : t('citizen:simple.support')}
                  <span className={voted ? 'text-white/80' : 'text-[#0071e3]/70'}>· {voteTotal}</span>
                </button>
                {status === 'resolved' && (
                  <button type="button" onClick={handleReopen} disabled={reopening}
                    className="w-full sm:w-auto h-14 flex-shrink-0 px-6 rounded-[14px] bg-[#f5f5f7] text-[#1d1d1f] text-[18px] font-semibold flex items-center justify-center gap-2 hover:bg-[#e8e8ed] disabled:opacity-60">
                    <LuRotateCcw className="w-5 h-5" /> {t('citizen:simple.reopen')}
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Photo + description */}
          {(c.imageUrl || c.description) && (
            <section className="rounded-[20px] bg-white ring-1 ring-black/[0.05] px-5 sm:px-6 py-5">
              {c.imageUrl && (
                <>
                  <img src={c.imageUrl} alt={t('citizen:simple.photo')} loading="lazy"
                    className="w-full max-h-[420px] object-cover rounded-[14px] bg-[#e8e8ed]"
                    onError={e => { e.currentTarget.style.display = 'none' }} />
                  <button type="button" onClick={() => setShowAiExplainModal(true)}
                    className="mt-2 inline-flex items-center gap-1.5 text-[16px] font-medium text-[#0071e3] hover:underline">
                    <LuSparkles className="w-4 h-4" /> {t('citizen:simple.explainPhoto')}
                  </button>
                </>
              )}
              {c.description && (
                <div className={c.imageUrl ? 'mt-5' : ''}>
                  <h2 className="text-[20px] font-bold text-[#1d1d1f]">{t('citizen:simple.description')}</h2>
                  <p className="mt-2 text-[17px] leading-relaxed text-[#1d1d1f] whitespace-pre-line">{c.description}</p>
                </div>
              )}
            </section>
          )}

          {/* Updates timeline */}
          <section className="rounded-[20px] bg-white ring-1 ring-black/[0.05] px-5 sm:px-6 py-5">
            <h2 className="text-[20px] font-bold text-[#1d1d1f]">{t('citizen:simple.updates')}</h2>
            <ol className="mt-4">
              {timeline.map((item, idx) => {
                const last = idx === timeline.length - 1
                const when = formatLocalizedDateTime(item.updatedAt, lang)
                return (
                  <li key={idx} className="flex gap-4">
                    <span className="flex flex-col items-center">
                      <span className={`w-4 h-4 mt-1 rounded-[9999px] flex-shrink-0 bg-[#0071e3] ${last ? 'ring-4 ring-[#0071e3]/20' : ''}`} />
                      {!last && <span className="w-[2px] flex-1 bg-[#d2d2d7] my-1" />}
                    </span>
                    <span className={`min-w-0 ${last ? '' : 'pb-5'}`}>
                      <span className="block text-[17px] font-semibold text-[#1d1d1f]">{prettyStatus(item.status)}</span>
                      {when && <span className="block text-[15px] text-[#6e6e73]">{when}</span>}
                      {item.note && <span className="block mt-1 text-[16px] leading-relaxed text-[#424245]">{item.note}</span>}
                    </span>
                  </li>
                )
              })}
            </ol>
            {translatedProgress.length === 0 && (
              <p className="mt-3 text-[16px] text-[#6e6e73]">{t('citizen:simple.updatesEmpty')}</p>
            )}
          </section>

          {/* More details (technical) */}
          <details className="group rounded-[20px] bg-white ring-1 ring-black/[0.05] overflow-hidden">
            <summary className="list-none cursor-pointer px-5 sm:px-6 h-16 flex items-center justify-between text-[18px] font-semibold text-[#1d1d1f]
              focus:outline-none focus-visible:bg-[#f5f5f7] [&::-webkit-details-marker]:hidden">
              {t('citizen:simple.moreDetails')}
              <LuChevronDown className="w-5 h-5 text-[#86868b] transition-transform group-open:rotate-180" />
            </summary>
            <div className="px-5 sm:px-6 pb-6 space-y-5">
              <dl className="divide-y divide-black/[0.06] text-[16px]">
                <Row label={t('citizen:simple.priority')}
                  value={tier.score !== null ? `${tier.label} · ${tier.displayScore} / 100` : t('common:priority.na')} />
                <Row label={t('citizen:simple.supporters')} value={String(voteTotal)} />
                {scoreRows.map(([label, v, unit]) => <Row key={label} label={label} value={`${v} ${unit}`} />)}
                {ai?.isValid !== undefined && (
                  <Row label={t('citizen:simple.photoCheck')}
                    value={ai.isValid ? t('citizen:simple.photoOk') : t('citizen:simple.photoDoubt')} />
                )}
              </dl>
              {aiSummary && <p className="text-[16px] leading-relaxed text-[#424245]">{aiSummary}</p>}
              <GeometryEstimateCard
                complaint={c}
                onGeometryUpdated={(updatedGeom) => setComplaint(prev => ({ ...prev, ...updatedGeom }))}
              />
            </div>
          </details>
        </div>

        <ExplainAiModal
          isOpen={showAiExplainModal}
          onClose={() => setShowAiExplainModal(false)}
          imageUrl={c.imageUrl}
          title={c.title || c.complaintTitle}
          category={c.category || c.issueType}
        />
      </div>
    </MotionConfig>
  )
}

function Row({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <dt className="text-[#6e6e73]">{label}</dt>
      <dd className="font-medium text-[#1d1d1f] text-right">{value}</dd>
    </div>
  )
}

// "STATUS_CHANGE" / "in_progress" -> "Status change" / "In progress"
function prettyStatus(s) {
  const str = String(s || '').trim()
  if (!str) return ''
  if (/[a-z]/.test(str) && !str.includes('_')) return str
  const words = str.replace(/[_-]+/g, ' ').toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}
