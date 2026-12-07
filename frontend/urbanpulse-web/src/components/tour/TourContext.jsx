import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { LuX, LuArrowLeft, LuArrowRight, LuVolume2, LuVolumeX, LuCompass, LuCheck } from 'react-icons/lu'
import { TOURS } from './tours'
import { speak, stopSpeaking, useSpeechState } from '../chat/speech'

const TourContext = createContext(null)
export const useTour = () => useContext(TourContext) || { start: () => {}, end: () => {}, active: false }

const CARD_W = 360
const PAD = 8

const findTarget = (name) => {
  if (!name) return null
  const el = document.querySelector(`[data-tour="${name}"]`)
  if (!el) return null
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 ? el : null
}

/**
 * Runs guided tours: navigates to the tour's page, then spotlights each
 * step's element with a narrated explanation card. The page stays fully
 * usable underneath, so the citizen does each step for real.
 */
export function TourProvider({ children }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [tour, setTour] = useState(null) // { id, index }
  const arrivedRef = useRef(false)

  const end = useCallback(() => {
    stopSpeaking()
    setTour(null)
  }, [])

  const setIndex = useCallback((index) => setTour(t => (t ? { ...t, index } : t)), [])

  const start = useCallback((id) => {
    const def = TOURS[id]
    if (!def) return
    arrivedRef.current = false
    setTour({ id, index: 0 })
    navigate(def.route)
  }, [navigate])

  // End the tour if the citizen leaves the tour's pages.
  useEffect(() => {
    if (!tour) return
    const onRoute = TOURS[tour.id].routes.some(r => location.pathname.startsWith(r))
    if (onRoute) arrivedRef.current = true
    else if (arrivedRef.current) end()
  }, [location.pathname, tour, end])

  return (
    <TourContext.Provider value={{ start, end, active: !!tour }}>
      {children}
      <AnimatePresence>
        {tour && (
          <TourOverlay
            key={tour.id}
            tourId={tour.id}
            index={tour.index}
            onIndex={setIndex}
            onEnd={end}
          />
        )}
      </AnimatePresence>
    </TourContext.Provider>
  )
}

function TourOverlay({ tourId, index, onIndex, onEnd }) {
  const { t, i18n } = useTranslation('chatbot')
  const lang = (i18n.resolvedLanguage || i18n.language || 'en').split('-')[0]
  const steps = TOURS[tourId].steps
  const step = steps[index]
  const isLast = index === steps.length - 1
  const [rect, setRect] = useState(null)
  const [targetFound, setTargetFound] = useState(!step.target)
  const [muted, setMuted] = useState(false)
  const speech = useSpeechState()
  const spokenRef = useRef(new Set())
  const speechId = `tour-${tourId}-${index}`

  const title = t(`tour.${tourId}.${step.id}.title`)
  const body = t(`tour.${tourId}.${step.id}.body`)
  const waitHint = t(`tour.${tourId}.${step.id}.wait`, { defaultValue: '' })
  const waiting = step.wait && !targetFound

  const go = useCallback((next) => {
    stopSpeaking()
    if (next >= steps.length) onEnd()
    else if (next >= 0) onIndex(next)
  }, [steps.length, onEnd, onIndex])

  // Find the target, track its position, and auto-advance when asked to.
  useEffect(() => {
    setRect(null)
    setTargetFound(!step.target)
    let scrolled = false
    let raf
    let lastKey = ''
    const tick = () => {
      if (step.advanceWhen && findTarget(step.advanceWhen)) { go(index + 1); return }
      const el = findTarget(step.target)
      if (el) {
        if (!scrolled) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
          scrolled = true
        }
        const r = el.getBoundingClientRect()
        const key = `${Math.round(r.left)}|${Math.round(r.top)}|${Math.round(r.width)}|${Math.round(r.height)}`
        if (key !== lastKey) {
          lastKey = key
          setRect({ left: r.left, top: r.top, width: r.width, height: r.height })
        }
        setTargetFound(true)
      } else if (step.target) {
        if (lastKey) { lastKey = ''; setRect(null) }
        setTargetFound(false)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [step, index, go])

  // Narrate each step once it's on screen (or its waiting hint).
  useEffect(() => {
    if (muted) return
    const ready = !step.target || targetFound
    const text = ready ? `${title}. ${body}` : (step.wait && waitHint) ? waitHint : ''
    const key = `${index}|${ready ? 'step' : 'wait'}`
    if (!text || spokenRef.current.has(key)) return
    spokenRef.current.add(key)
    speak(text, { lang, id: speechId })
  }, [targetFound, index, muted, title, body, waitHint, step, lang, speechId])

  useEffect(() => () => stopSpeaking(), [])

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onEnd() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onEnd])

  const toggleMute = () => {
    if (!muted) stopSpeaking()
    else speak(`${title}. ${body}`, { lang, id: speechId })
    setMuted(m => !m)
  }

  const speaking = speech.speakingId === speechId
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768
  const cardW = Math.min(CARD_W, vw - 24)

  // Card placement: below the target if there's room, otherwise above.
  let cardStyle = { left: (vw - cardW) / 2, top: Math.max(24, vh / 2 - 140), width: cardW }
  if (rect) {
    const below = vh - (rect.top + rect.height) > 250
    const left = Math.min(Math.max(12, rect.left + rect.width / 2 - cardW / 2), vw - cardW - 12)
    cardStyle = below
      ? { left, top: rect.top + rect.height + PAD + 14, width: cardW }
      : { left, top: Math.max(12, rect.top - PAD - 14 - 230), width: cardW }
  }

  return (
    <motion.div
      className="cz-flow fixed inset-0 z-[2000] pointer-events-none"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      {/* Spotlight (page stays clickable underneath) */}
      {rect && !waiting && (
        <motion.div
          className="absolute rounded-[18px]"
          initial={false}
          animate={{
            left: rect.left - PAD,
            top: rect.top - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
          }}
          transition={{ type: 'spring', stiffness: 260, damping: 30 }}
          style={{ boxShadow: '0 0 0 9999px rgba(0,0,0,0.42)' }}
        >
          <motion.span
            className="absolute inset-0 rounded-[18px] ring-2 ring-white/90"
            animate={{ opacity: [0.9, 0.35, 0.9] }}
            transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
          />
        </motion.div>
      )}
      {!step.target && <div className="absolute inset-0 bg-black/40" />}

      <AnimatePresence mode="wait">
        {waiting ? (
          <motion.div
            key={`wait-${index}`}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            className="pointer-events-auto absolute left-1/2 -translate-x-1/2 bottom-24 w-[min(440px,calc(100vw-24px))]
              rounded-[22px] bg-[#1d1d1f]/90 backdrop-blur-xl text-white px-4 py-3 shadow-[0_12px_40px_rgba(0,0,0,0.3)] flex items-center gap-3"
            role="status"
          >
            <span className="w-8 h-8 rounded-[10px] bg-white/15 flex items-center justify-center flex-shrink-0">
              <LuCompass className="w-4 h-4" />
            </span>
            <p className="text-[14px] leading-snug flex-1 min-w-0">{waitHint || title}</p>
            <button type="button" onClick={() => go(index + 1)} className="text-[13px] text-white/70 hover:text-white px-2">
              {t('assistant.tour.skip')}
            </button>
            <button type="button" onClick={onEnd} aria-label={t('assistant.tour.end')} className="w-7 h-7 rounded-[9999px] hover:bg-white/15 flex items-center justify-center">
              <LuX className="w-4 h-4" />
            </button>
          </motion.div>
        ) : (
          <motion.div
            key={`card-${index}`}
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 340, damping: 30 }}
            className="pointer-events-auto absolute rounded-[24px] bg-white/95 backdrop-blur-xl p-5
              shadow-[0_20px_60px_rgba(0,0,0,0.25),0_0_0_1px_rgba(0,0,0,0.04)]"
            style={cardStyle}
            role="dialog"
            aria-live="polite"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-[#0066cc] flex items-center gap-1.5">
                <LuCompass className="w-3.5 h-3.5" />
                {t('assistant.tour.stepOf', { current: index + 1, total: steps.length })}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? t('assistant.tour.unmute') : t('assistant.tour.mute')}
                  className="h-8 px-2.5 rounded-[9999px] hover:bg-black/[0.05] flex items-center gap-1.5 text-[#1d1d1f]"
                >
                  {muted ? <LuVolumeX className="w-4 h-4" /> : <LuVolume2 className="w-4 h-4" />}
                  {speaking && <SpeakingBars />}
                </button>
                <button type="button" onClick={onEnd} aria-label={t('assistant.tour.end')}
                  className="w-8 h-8 rounded-[9999px] hover:bg-black/[0.05] flex items-center justify-center text-[#6e6e73]">
                  <LuX className="w-4 h-4" />
                </button>
              </div>
            </div>
            <h3 className="mt-2 text-[19px] font-semibold tracking-[-0.015em] text-[#1d1d1f] leading-snug">{title}</h3>
            <p className="mt-1.5 text-[15px] text-[#424245] leading-relaxed">{body}</p>

            <div className="mt-4 flex items-center justify-between">
              <div className="flex gap-1.5" aria-hidden>
                {steps.map((_, i) => (
                  <span key={i} className={`h-1.5 rounded-[9999px] transition-all duration-300 ${i === index ? 'w-5 bg-[#1d1d1f]' : 'w-1.5 bg-black/15'}`} />
                ))}
              </div>
              <div className="flex gap-2">
                {index > 0 && !isLast && (
                  <button type="button" onClick={() => go(index - 1)}
                    className="h-9 w-9 rounded-[9999px] bg-[#f5f5f7] hover:bg-[#e8e8ed] flex items-center justify-center text-[#1d1d1f]"
                    aria-label={t('assistant.tour.back')}>
                    <LuArrowLeft className="w-4 h-4" />
                  </button>
                )}
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => (isLast ? onEnd() : go(index + 1))}
                  className="h-9 px-4 rounded-[9999px] bg-[#0071e3] hover:bg-[#0077ed] text-white text-[14px] font-semibold flex items-center gap-1.5"
                >
                  {isLast ? <><LuCheck className="w-4 h-4" /> {t('assistant.tour.done')}</> : <>{t('assistant.tour.next')} <LuArrowRight className="w-4 h-4" /></>}
                </motion.button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

export function SpeakingBars({ className = '' }) {
  return (
    <span className={`flex items-end gap-[2px] h-3 ${className}`} aria-hidden>
      {[0, 1, 2].map(i => (
        <motion.span
          key={i}
          className="w-[3px] rounded-[9999px] bg-current"
          animate={{ height: ['30%', '100%', '45%', '80%', '30%'] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15, ease: 'easeInOut' }}
        />
      ))}
    </span>
  )
}
