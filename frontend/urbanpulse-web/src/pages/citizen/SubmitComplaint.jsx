import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { motion, AnimatePresence, MotionConfig } from 'framer-motion'
import toast from 'react-hot-toast'
import { LuArrowLeft, LuArrowRight, LuSend, LuX } from 'react-icons/lu'
import { makeApiCall, apiClient } from '../../services/api'
import PhotoStep from '../../components/submit/PhotoStep'
import DescribeStep from '../../components/submit/DescribeStep'
import ConfirmStep from '../../components/submit/ConfirmStep'
import DuplicateSheet from '../../components/submit/DuplicateSheet'
import SuccessView from '../../components/submit/SuccessView'
import IntegrityBlock from '../../components/submit/IntegrityBlock'
import { Button, StepProgress } from '../../components/submit/ui'
import { DESCRIPTION_MIN } from '../../components/submit/constants'
import { detectLanguage, reverseGeocode, detectLocationTampering, browserTimezone } from '../../components/submit/helpers'
import '../../components/submit/submitFlow.css'

const emptyPhoto = { previewUrl: null, imageUrl: null, detections: [], primaryClass: null, confidence: null }

const initialForm = () => ({
  category: '',
  categoryConfirmed: false,
  noPhoto: false,
  photo: { ...emptyPhoto },
  description: '',
  language: 'en',
  voiceLanguage: null,
  translation: null,
  translationFor: null,
  describeMode: 'voice',
  analysis: null,
  hideExact: true,
})

const slide = {
  enter: dir => ({ x: dir > 0 ? 48 : -48, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: dir => ({ x: dir > 0 ? -48 : 48, opacity: 0 }),
}

/**
 * Citizen complaint submission: three steps (photo, describe, confirm).
 * The AI suggests the category from the photo, the description is spoken
 * in any language and transcribed, and location is captured automatically.
 * Submits to the same /api/complaints/submit pipeline as before.
 */
export default function SubmitComplaint() {
  const { t } = useTranslation('complaint')
  const navigate = useNavigate()
  const topRef = useRef(null)

  const [step, setStep] = useState(0)
  const [direction, setDirection] = useState(1)
  const [form, setForm] = useState(initialForm)
  const [location, setLocation] = useState({ lat: null, lng: null, accuracy: null, address: '', place: '', status: 'idle', geocoding: false })
  const [duplicate, setDuplicate] = useState(null)
  const [voting, setVoting] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState(null)
  // Report integrity: VPN / timezone mismatch / tampered location API.
  const [integrity, setIntegrity] = useState({ status: 'idle', reasons: [] })
  const lastPositionRef = useRef(null)

  const geocodeAbort = useRef(null)
  const checkedKey = useRef(null)
  const dismissedIds = useRef(new Set())

  const update = useCallback(patch => {
    setForm(prev => ({ ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) }))
  }, [])

  const catLabel = key => (key ? t(`flow.cat.${key}`) : '')

  // ---- Location: device GPS only (captured silently in the background) ----
  // There is deliberately no way to move the pin by hand, so a report is
  // always tied to where the citizen actually is.
  const setPin = useCallback(async (lat, lng, accuracy) => {
    setLocation(l => ({ ...l, lat, lng, accuracy: Number.isFinite(accuracy) ? accuracy : null, status: 'ready', geocoding: true }))
    geocodeAbort.current?.abort()
    const controller = new AbortController()
    geocodeAbort.current = controller
    try {
      const { address, place } = await reverseGeocode(lat, lng, controller.signal)
      setLocation(l => ({ ...l, address, place, geocoding: false }))
    } catch {
      // aborted by a newer pin move
    }
  }, [])

  const locate = useCallback(() => {
    if (!navigator.geolocation) {
      setLocation(l => ({ ...l, status: 'denied' }))
      return
    }
    setLocation(l => ({ ...l, status: l.lat != null ? 'ready' : 'locating' }))
    navigator.geolocation.getCurrentPosition(
      pos => { lastPositionRef.current = pos; setPin(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy) },
      () => setLocation(l => ({ ...l, status: l.lat != null ? 'ready' : 'denied' })),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
    )
  }, [setPin])

  useEffect(() => {
    locate()
    return () => geocodeAbort.current?.abort()
  }, [locate])

  // Release the local photo preview when leaving the page.
  const previewRef = useRef(null)
  previewRef.current = form.photo.previewUrl
  useEffect(() => () => { if (previewRef.current) URL.revokeObjectURL(previewRef.current) }, [])

  // ---- Report integrity check (runs when the flow opens and again once
  // GPS is known). The backend enforces the same checks on submit. ----
  const runIntegrityCheck = useCallback(async (isRetry = false) => {
    if (isRetry) setIntegrity(s => ({ ...s, checking: true }))
    try {
      const res = await makeApiCall(apiClient.complaints.integrityCheck, {
        method: 'POST',
        timeoutMs: 8000,
        body: JSON.stringify({
          latitude: location.lat ?? undefined,
          longitude: location.lng ?? undefined,
          timezone: browserTimezone(),
          tampered: detectLocationTampering(lastPositionRef.current),
        }),
      })
      setIntegrity(res.blocked ? { status: 'blocked', reasons: res.reasons || [] } : { status: 'ok', reasons: [] })
      if (isRetry && !res.blocked) scrollTop()
    } catch {
      // Network problem: don't block here; /submit re-checks server-side.
      setIntegrity(s => (s.status === 'blocked' ? { ...s, checking: false } : { status: 'ok', reasons: [] }))
    }
  }, [location.lat, location.lng])

  // On open (VPN + tampering), then again when the first GPS fix arrives
  // (adds the timezone check).
  const integrityRanForFix = useRef(false)
  useEffect(() => { runIntegrityCheck() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (location.lat == null || integrityRanForFix.current) return
    integrityRanForFix.current = true
    runIntegrityCheck()
  }, [location.lat, runIntegrityCheck])

  // ---- Early duplicate check (same category within 40 m) ----
  const checkDuplicate = useCallback(async () => {
    if (!form.category || location.lat == null) return false
    const key = `${form.category}:${location.lat.toFixed(4)}:${location.lng.toFixed(4)}`
    if (checkedKey.current === key) return false
    checkedKey.current = key
    try {
      const res = await makeApiCall(apiClient.complaints.checkDuplicate, {
        method: 'POST',
        body: JSON.stringify({ category: form.category, latitude: location.lat, longitude: location.lng }),
        timeoutMs: 10000,
      })
      if (res.duplicate && res.complaint && !dismissedIds.current.has(res.complaint.id)) {
        setDuplicate(res)
        return true
      }
    } catch {
      // Non-blocking: /submit still merges duplicates server-side.
    }
    return false
  }, [form.category, location.lat, location.lng])

  // Check for a nearby duplicate once the category (from the photo, or picked
  // on the confirm step) and the location are both known.
  useEffect(() => {
    if (step >= 1 && form.category && location.lat != null) checkDuplicate()
  }, [step, form.category, location.lat, checkDuplicate])

  const addVote = async () => {
    if (!duplicate?.complaint) return
    setVoting(true)
    try {
      const res = await makeApiCall(apiClient.complaints.support, {
        method: 'POST',
        body: JSON.stringify({ complaintId: duplicate.complaint.id }),
      })
      if (res.alreadyVoted) toast(t('flow.duplicate.alreadyVoted'), { icon: '👍' })
      setDuplicate(null)
      setResult({ kind: 'vote' })
    } catch {
      toast.error(t('flow.duplicate.failed'))
    } finally {
      setVoting(false)
    }
  }

  const dismissDuplicate = () => {
    if (duplicate?.complaint) dismissedIds.current.add(duplicate.complaint.id)
    setDuplicate(null)
  }

  // ---- Navigation ----
  const scrollTop = () => topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  const goToStep = (next) => {
    setDirection(next > step ? 1 : -1)
    setStep(next)
    scrollTop()
  }

  const descriptionOk = form.description.trim().length >= DESCRIPTION_MIN && !form.analysis?.hardBlocked
  const canContinue = [
    (!!form.photo.imageUrl && !!form.category) || form.noPhoto,
    descriptionOk,
    location.lat != null && location.lng != null && !location.geocoding && !!form.category,
  ][step]

  const next = async () => {
    if (!canContinue) return
    if (step === 0 && form.category) {
      setChecking(true)
      const found = await checkDuplicate()
      setChecking(false)
      if (found) return
    }
    if (step < 2) goToStep(step + 1)
    else submit()
  }

  // Category can be changed on the confirm step (or from the description's
  // "sounds like" hint). The photo's own detection is kept as evidence.
  const switchCategory = useCallback((key) => {
    update({ category: key, categoryConfirmed: true })
    checkedKey.current = null
  }, [update])

  // ---- Submit ----
  const buildTitle = () => {
    const label = catLabel(form.category)
    if (location.place) return t('flow.titleNear', { category: label, place: location.place }).slice(0, 120)
    const snippet = form.description.trim().replace(/\s+/g, ' ').slice(0, 60)
    return `${label}: ${snippet}`.slice(0, 120)
  }

  const submit = async () => {
    setSubmitting(true)
    try {
      const title = buildTitle()
      const hasPhoto = !!form.photo.imageUrl && !form.noPhoto
      const payload = {
        title,
        complaintTitle: title,
        description: form.description.trim(),
        category: form.category,
        language: form.language || detectLanguage(form.description),
        // Only send a translation that matches the final text; otherwise
        // the server translates it itself.
        translation: form.translation && form.translationFor === form.description.trim() ? form.translation : undefined,
        imageUrl: hasPhoto ? form.photo.imageUrl : undefined,
        locationData: {
          latitude: location.lat,
          longitude: location.lng,
          address: location.address,
          accuracy: Number.isFinite(location.accuracy) ? Math.round(location.accuracy) : undefined,
          source: 'device_gps',
          privacyLevel: form.hideExact ? 'street' : 'exact',
        },
        clientIntegrity: {
          timezone: browserTimezone(),
          tampered: detectLocationTampering(lastPositionRef.current),
        },
        imageValidation: hasPhoto
          ? (() => {
              // Report what the photo actually showed, and whether it matches
              // the (possibly changed) category.
              const match = (form.photo.detections || []).find(d => d.class === form.category)
              return {
                allowUpload: true,
                confidence: match?.confidence ?? form.photo.confidence,
                categoryMatch: !!match,
                primaryClass: form.photo.primaryClass,
              }
            })()
          : undefined,
      }
      const res = await makeApiCall(apiClient.complaints.submit, {
        method: 'POST',
        body: JSON.stringify(payload),
        timeoutMs: 60000,
      })
      if (!res.success) throw new Error(res.message || res.error)
      setResult(res.duplicate
        ? { kind: 'vote' }
        : { kind: 'new', priorityLevel: res.priorityAnalysis?.priorityLevel, priorityScore: res.complaint?.priorityScore })
      scrollTop()
    } catch (err) {
      if (err?.payload?.code === 'INTEGRITY_BLOCKED') {
        setIntegrity({ status: 'blocked', reasons: err.payload.reasons || [] })
        scrollTop()
        return
      }
      toast.error(err?.message || t('flow.submitFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  const reportAnother = () => {
    if (form.photo.previewUrl) URL.revokeObjectURL(form.photo.previewUrl)
    setForm(initialForm())
    setResult(null)
    setDirection(-1)
    setStep(0)
    checkedKey.current = null
    scrollTop()
  }

  const stepLabels = [t('flow.steps.photo'), t('flow.steps.describe'), t('flow.steps.confirm')]

  return (
    <MotionConfig reducedMotion="user">
      <div className="cz-flow cz-flow-bg min-h-full flex flex-col">
        <div ref={topRef} className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-16">
          {integrity.status === 'blocked' && !result ? (
            <IntegrityBlock reasons={integrity.reasons} checking={integrity.checking} onRetry={() => runIntegrityCheck(true)} />
          ) : result ? (
            <SuccessView result={result} onTrack={() => navigate('/citizen/reports')} onAnother={reportAnother} />
          ) : (
            <>
              <header className="mb-8 relative">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  onClick={() => navigate('/citizen/dashboard')}
                  aria-label={t('flow.close')}
                  className="absolute right-0 top-1 w-9 h-9 rounded-[9999px] bg-black/[0.06] hover:bg-black/[0.1] flex items-center justify-center text-[#6e6e73]"
                >
                  <LuX className="w-[18px] h-[18px]" />
                </motion.button>
                <motion.h1
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="pr-12 text-[34px] sm:text-[44px] leading-[1.05] font-semibold tracking-[-0.035em] text-[#1d1d1f]"
                >
                  {t('flow.title')}
                </motion.h1>
                <p className="mt-2 text-[17px] text-[#6e6e73]">{t('flow.subtitle')}</p>
                <div className="mt-6" data-tour="submit-progress">
                  <StepProgress steps={stepLabels} current={step} />
                </div>
              </header>

              <AnimatePresence mode="wait" custom={direction} initial={false}>
                <motion.section
                  key={step}
                  custom={direction}
                  variants={slide}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ type: 'spring', stiffness: 420, damping: 38 }}
                >
                  {step === 0 && <PhotoStep form={form} update={update} onValid={() => goToStep(1)} />}
                  {step === 1 && <DescribeStep form={form} update={update} onSwitchCategory={switchCategory} />}
                  {step === 2 && (
                    <ConfirmStep
                      form={form}
                      location={location}
                      onLocate={locate}
                      onHideExactChange={v => update({ hideExact: v })}
                      onCategoryChange={switchCategory}
                      goToStep={goToStep}
                    />
                  )}
                </motion.section>
              </AnimatePresence>
            </>
          )}
        </div>

        {/* Frosted action bar */}
        {!result && integrity.status !== 'blocked' && (
          <div className="sticky bottom-0 z-[600] border-t border-black/[0.06] bg-white/75 backdrop-blur-xl backdrop-saturate-150">
            <div className="max-w-2xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
              <AnimatePresence initial={false}>
                {step > 0 && (
                  <motion.div initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: 'auto' }} exit={{ opacity: 0, width: 0 }}>
                    <Button variant="secondary" icon={LuArrowLeft} onClick={() => goToStep(step - 1)} disabled={submitting} aria-label={t('flow.back')}>
                      <span className="hidden sm:inline">{t('flow.back')}</span>
                    </Button>
                  </motion.div>
                )}
              </AnimatePresence>
              <Button
                className="flex-1"
                variant={step === 2 ? 'blue' : 'primary'}
                data-tour={step === 2 ? 'submit-send' : 'submit-continue'}
                onClick={next}
                disabled={!canContinue}
                loading={submitting || checking}
              >
                {step === 2 ? (submitting ? t('flow.submitting') : t('flow.submit')) : t('flow.continue')}
                {!submitting && (step === 2 ? <LuSend className="w-4 h-4" /> : <LuArrowRight className="w-4 h-4" />)}
              </Button>
            </div>
          </div>
        )}

        <DuplicateSheet duplicate={duplicate} onVote={addVote} onDismiss={dismissDuplicate} voting={voting} />
      </div>
    </MotionConfig>
  )
}
