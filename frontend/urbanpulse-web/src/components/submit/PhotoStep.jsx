import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { LuCamera, LuImagePlus, LuRotateCcw, LuScanLine } from 'react-icons/lu'
import { makeApiCall, apiClient } from '../../services/api'
import { CATEGORY_KEYS, MAX_IMAGE_BYTES, spring } from './constants'
import { uploadToCloudinary } from './helpers'
import { Button, StepHeading } from './ui'

const emptyPhoto = { previewUrl: null, imageUrl: null, detections: [], primaryClass: null, confidence: null }
const ADVANCE_DELAY_MS = 1300

/**
 * Step 1: the citizen only adds a photo. It is uploaded and checked by the
 * SAM3 workflow behind a scan animation; a valid civic issue shows a tick
 * and the flow moves on by itself, an invalid photo shows a cross and asks
 * for another. The detected category is kept silently and shown (and can be
 * changed) on the final confirm step.
 *
 * form fields used: category, categoryConfirmed, noPhoto,
 * photo { previewUrl, imageUrl, detections, primaryClass, confidence }
 */
export default function PhotoStep({ form, update, onValid }) {
  const { t } = useTranslation('complaint')
  const cameraRef = useRef(null)
  const galleryRef = useRef(null)
  const advanceTimer = useRef(null)
  const { photo } = form
  // idle | uploading | scanning | valid | invalid
  const [phase, setPhase] = useState(photo.imageUrl ? 'valid' : 'idle')
  const [progress, setProgress] = useState(0)
  const [message, setMessage] = useState('')
  const [dragOver, setDragOver] = useState(false)

  useEffect(() => () => clearTimeout(advanceTimer.current), [])

  const reset = () => {
    clearTimeout(advanceTimer.current)
    if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl)
    update({ category: '', categoryConfirmed: false, noPhoto: false, photo: { ...emptyPhoto } })
    setPhase('idle'); setMessage(''); setProgress(0)
  }

  const fail = (text) => {
    setMessage(text)
    setPhase('invalid')
  }

  const handleFile = async (file) => {
    if (!file) return
    clearTimeout(advanceTimer.current)
    if (!file.type?.startsWith('image/')) return fail(t('flow.photo.notImage'))
    if (file.size > MAX_IMAGE_BYTES) return fail(t('flow.photo.tooLarge'))

    if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl)
    const previewUrl = URL.createObjectURL(file)
    update({ category: '', categoryConfirmed: false, noPhoto: false, photo: { ...emptyPhoto, previewUrl } })
    setMessage(''); setProgress(0)
    setPhase('uploading')

    try {
      const imageUrl = await uploadToCloudinary(file, setProgress)
      setPhase('scanning')
      const [result] = await Promise.all([
        makeApiCall(apiClient.imageAnalysis.validate, {
          method: 'POST',
          body: JSON.stringify({ imageUrl }),
          timeoutMs: 60000,
        }),
        new Promise(r => setTimeout(r, 1200)), // let the scan animation play at least once
      ])
      if (result.success === false) throw new Error('validation failed')

      const detections = Array.isArray(result.detections) ? result.detections : []
      const primary = CATEGORY_KEYS.includes(result.primaryClass) ? result.primaryClass : null
      if (!primary) {
        update({ photo: { ...emptyPhoto, previewUrl } })
        return fail(t('flow.photo.noIssue'))
      }

      update({
        category: primary,
        categoryConfirmed: true,
        photo: { previewUrl, imageUrl, detections, primaryClass: primary, confidence: result.confidence ?? null },
      })
      setPhase('valid')
      advanceTimer.current = setTimeout(() => onValid?.(), ADVANCE_DELAY_MS)
    } catch {
      update({ photo: { ...emptyPhoto, previewUrl } })
      fail(t('flow.photo.failed'))
    }
  }

  const onInput = e => { handleFile(e.target.files?.[0]); e.target.value = '' }

  const continueWithoutPhoto = () => {
    clearTimeout(advanceTimer.current)
    if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl)
    update({ noPhoto: true, category: '', categoryConfirmed: false, photo: { ...emptyPhoto } })
    setPhase('idle')
    onValid?.()
  }

  const hasPreview = !!photo.previewUrl
  const busy = phase === 'uploading' || phase === 'scanning'

  return (
    <div>
      <StepHeading title={t('flow.photo.heading')} hint={t('flow.photo.hint')} />

      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onInput} />
      <input ref={galleryRef} type="file" accept="image/*" className="hidden" onChange={onInput} />

      <AnimatePresence mode="wait" initial={false}>
        {!hasPreview ? (
          <motion.div key="drop" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={spring}>
            <div
              data-tour="submit-photo"
              onDragOver={e => { e.preventDefault(); setDragOver(true) }}
              onDragLeave={() => setDragOver(false)}
              onDrop={e => { e.preventDefault(); setDragOver(false); handleFile(e.dataTransfer.files?.[0]) }}
              className={`relative rounded-[28px] border-2 border-dashed transition-all duration-300 px-6 py-12 sm:py-16
                flex flex-col items-center text-center ${dragOver ? 'border-[#0071e3] bg-[#0071e3]/[0.04] scale-[1.01]' : 'border-black/10 bg-white'}`}
            >
              <motion.div
                className="w-20 h-20 rounded-[24px] bg-gradient-to-br from-[#f5f5f7] to-[#e8e8ed] flex items-center justify-center mb-6"
                animate={{ y: [0, -6, 0] }}
                transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
              >
                <LuCamera className="w-9 h-9 text-[#1d1d1f]" strokeWidth={1.6} />
              </motion.div>
              <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
                <Button icon={LuCamera} onClick={() => cameraRef.current?.click()}>{t('flow.photo.take')}</Button>
                <Button variant="secondary" icon={LuImagePlus} onClick={() => galleryRef.current?.click()}>{t('flow.photo.choose')}</Button>
              </div>
              <p className="mt-4 text-[13px] text-[#86868b] hidden sm:block">{t('flow.photo.dropHint')}</p>
            </div>
            {phase === 'invalid' && message && (
              <p className="mt-4 text-center text-[15px] text-[#d70015]">{message}</p>
            )}
            <div className="mt-5 text-center">
              <button type="button" onClick={continueWithoutPhoto} className="text-[15px] text-[#0066cc] hover:underline">
                {t('flow.photo.noPhoto')}
              </button>
            </div>
          </motion.div>
        ) : (
          <motion.div key="preview" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={spring}>
            <div data-tour="submit-photo" className="relative rounded-[28px] overflow-hidden bg-black aspect-[4/3] shadow-[0_8px_30px_rgba(0,0,0,0.1)]">
              <motion.img
                src={photo.previewUrl}
                alt=""
                className="absolute inset-0 w-full h-full object-cover"
                animate={{ scale: phase === 'valid' ? 1.03 : 1, filter: phase === 'invalid' ? 'grayscale(0.6) brightness(0.75)' : 'grayscale(0) brightness(1)' }}
                transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              />

              {/* Scanning: dim + sweeping light bar */}
              <AnimatePresence>
                {busy && (
                  <motion.div className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.3 } }}>
                    <div className="absolute inset-0 bg-black/30" />
                    {phase === 'scanning' && (
                      <motion.div
                        className="absolute inset-x-0 h-24"
                        style={{ background: 'linear-gradient(to bottom, transparent, rgba(41,151,255,0.35) 45%, rgba(255,255,255,0.9) 50%, rgba(41,151,255,0.35) 55%, transparent)' }}
                        animate={{ top: ['-15%', '92%', '-15%'] }}
                        transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                      />
                    )}
                    <div className="absolute inset-x-0 bottom-0 p-5">
                      <div className="flex items-center gap-2 text-white text-[15px] font-medium drop-shadow">
                        <LuScanLine className="w-4 h-4" />
                        {phase === 'uploading' ? t('flow.photo.uploading') : t('flow.photo.analyzing')}
                      </div>
                      {phase === 'uploading' && (
                        <div className="mt-3 h-1 rounded-[9999px] bg-white/30 overflow-hidden">
                          <motion.div className="h-full bg-white rounded-[9999px]" animate={{ width: `${Math.round(progress * 100)}%` }} transition={{ ease: 'easeOut' }} />
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Result badge */}
              <AnimatePresence>
                {(phase === 'valid' || phase === 'invalid') && (
                  <motion.div key={phase} className="absolute inset-0 flex items-center justify-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                    <ResultMark ok={phase === 'valid'} />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Below the photo */}
            <div className="mt-4 min-h-[52px]">
              <AnimatePresence mode="wait">
                {phase === 'valid' && (
                  <motion.div key="ok" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center justify-between gap-3">
                    <p className="text-[17px] font-semibold text-[#1d1d1f]">{t('flow.photo.verified')}</p>
                    <button type="button" onClick={reset} className="inline-flex items-center gap-1.5 text-[15px] text-[#0066cc] hover:underline">
                      <LuRotateCcw className="w-4 h-4" /> {t('flow.photo.retake')}
                    </button>
                  </motion.div>
                )}
                {phase === 'invalid' && (
                  <motion.div key="bad" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring}>
                    <p className="text-[15px] text-[#1d1d1f] leading-snug text-center">{message}</p>
                    <div className="mt-4 flex flex-col sm:flex-row gap-2 justify-center">
                      <Button icon={LuRotateCcw} onClick={() => galleryRef.current?.click()}>{t('flow.photo.tryAnother')}</Button>
                      <Button variant="secondary" icon={LuCamera} onClick={() => cameraRef.current?.click()}>{t('flow.photo.take')}</Button>
                    </div>
                    <div className="mt-3 text-center">
                      <button type="button" onClick={continueWithoutPhoto} className="text-[14px] text-[#0066cc] hover:underline">
                        {t('flow.photo.continueWithout')}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// Big animated tick (valid) or cross (invalid) in the middle of the photo.
function ResultMark({ ok }) {
  const color = ok ? '#34c759' : '#ff3b30'
  return (
    <div className="relative w-28 h-28">
      <motion.span
        className="absolute inset-0 rounded-[9999px] backdrop-blur-md"
        style={{ background: `${color}e6`, boxShadow: `0 12px 40px ${color}66` }}
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 300, damping: 16 }}
      />
      <motion.span
        className="absolute inset-0 rounded-[9999px]"
        style={{ background: color }}
        initial={{ scale: 1, opacity: 0.6 }}
        animate={{ scale: 1.7, opacity: 0 }}
        transition={{ duration: 0.9, delay: 0.15, ease: 'easeOut' }}
      />
      <motion.svg viewBox="0 0 52 52" className="absolute inset-0 w-full h-full" animate={ok ? undefined : { x: [0, -6, 6, -4, 4, 0] }} transition={{ duration: 0.45, delay: 0.5 }}>
        {ok ? (
          <motion.path d="M15 27 L23 35 L38 19" fill="none" stroke="white" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round"
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.4, delay: 0.2, ease: [0.65, 0, 0.35, 1] }} />
        ) : (
          <>
            <motion.path d="M18 18 L34 34" fill="none" stroke="white" strokeWidth="4.5" strokeLinecap="round"
              initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.25, delay: 0.2 }} />
            <motion.path d="M34 18 L18 34" fill="none" stroke="white" strokeWidth="4.5" strokeLinecap="round"
              initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.25, delay: 0.38 }} />
          </>
        )}
      </motion.svg>
    </div>
  )
}
