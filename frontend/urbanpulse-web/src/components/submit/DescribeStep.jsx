import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, useTransform } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import toast from 'react-hot-toast'
import {
  LuMic, LuSquare, LuKeyboard, LuRotateCcw, LuLanguages, LuLoaderCircle, LuCheck, LuTriangleAlert, LuSparkles,
} from 'react-icons/lu'
import { makeApiCall, apiClient } from '../../services/api'
import { ANALYSIS_MIN, DESCRIPTION_MIN, spring } from './constants'
import { detectLanguage, formatSeconds } from './helpers'
import useVoiceRecorder from './useVoiceRecorder'
import { StepHeading, StatusPill } from './ui'

/**
 * Step 2: voice first. The citizen speaks in any language, the backend
 * detects the language and transcribes it, and the transcript appears in an
 * editable box. Typing is available as an alternative.
 *
 * form fields used: description, language, voiceLanguage, describeMode,
 * category, photo.primaryClass, analysis
 */
export default function DescribeStep({ form, update, onSwitchCategory }) {
  const { t } = useTranslation('complaint')
  const textareaRef = useRef(null)
  const [analyzing, setAnalyzing] = useState(false)
  const mode = form.describeMode // 'voice' | 'text'
  const hasText = form.description.trim().length > 0

  const recorder = useVoiceRecorder({
    onTranscript: (text, lang) => {
      update({
        description: text,
        voiceLanguage: lang,
        language: lang || detectLanguage(text),
        describeMode: 'text',
      })
      requestAnimationFrame(() => textareaRef.current?.focus())
    },
    onError: (code) => {
      if (code === 'silent_mic') toast.error(t('flow.describe.silentMic'), { duration: 6000 })
      else if (code === 'no_speech') toast(t('flow.describe.noSpeech'), { icon: '🎙️' })
      else if (code === 'mic') toast.error(t('flow.describe.micDenied'))
      else if (code === 'unsupported') toast.error(t('voice.notSupported'))
      else if (code === 'upload') toast.error(t('voice.uploadError'))
      else toast.error(t('voice.failed'))
    },
  })

  // Debounced authenticity / category check while the citizen edits.
  useEffect(() => {
    const text = form.description.trim()
    if (text.length < ANALYSIS_MIN) {
      if (form.analysis) update({ analysis: null })
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setAnalyzing(true)
      try {
        const result = await makeApiCall(apiClient.complaints.analyzeText, {
          method: 'POST',
          signal: controller.signal,
          body: JSON.stringify({
            description: text,
            category: form.category,
            imagePrimaryClass: form.photo.primaryClass,
            language: form.language,
          }),
        })
        update({ analysis: result.authenticity || null })
      } catch {
        // Non-blocking: the server re-checks on submit anyway.
      } finally {
        if (!controller.signal.aborted) setAnalyzing(false)
      }
    }, 800)
    return () => { clearTimeout(timer); controller.abort() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.description, form.category])

  // Live English translation for non-English descriptions, so admins and
  // the urgency scorer get English while the citizen keeps their own words.
  const [translating, setTranslating] = useState(false)
  useEffect(() => {
    const text = form.description.trim()
    if (form.language === 'en' || text.length < DESCRIPTION_MIN) {
      if (form.translation) update({ translation: null, translationFor: null })
      return
    }
    if (form.translationFor === text) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setTranslating(true)
      try {
        const res = await makeApiCall(apiClient.translate.text, {
          method: 'POST',
          signal: controller.signal,
          body: JSON.stringify({ text, targetLang: 'en' }),
        })
        if (res.translatedText && res.translatedText.trim() !== text) {
          update({ translation: res.translatedText.trim(), translationFor: text })
        }
      } catch {
        // Optional: the server translates on submit if this is missing.
      } finally {
        if (!controller.signal.aborted) setTranslating(false)
      }
    }, 900)
    return () => { clearTimeout(timer); controller.abort() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.description, form.language])

  const translationFresh = !!form.translation && form.translationFor === form.description.trim()

  const onEdit = (value) => {
    update({ description: value, language: form.voiceLanguage && value.trim() ? form.voiceLanguage : detectLanguage(value) })
  }

  const recording = recorder.status === 'recording'
  const transcribing = recorder.status === 'transcribing'
  const showOrb = mode === 'voice' && !hasText

  return (
    <div>
      <StepHeading title={t('flow.describe.heading')} hint={t('flow.describe.hint')} />

      <AnimatePresence mode="wait" initial={false}>
        {showOrb ? (
          <motion.div
            key="orb"
            data-tour="submit-mic"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={spring}
            className="rounded-[28px] bg-white ring-1 ring-black/[0.05] shadow-[0_4px_24px_rgba(0,0,0,0.04)] px-6 py-10 sm:py-14 flex flex-col items-center text-center"
          >
            <MicOrb
              level={recorder.level}
              recording={recording}
              transcribing={transcribing}
              onClick={recording ? recorder.stop : recorder.start}
              label={recording ? t('flow.describe.listening') : t('flow.describe.tapToSpeak')}
            />
            <div className="mt-7 h-12 flex flex-col items-center justify-start">
              <AnimatePresence mode="wait">
                <motion.p
                  key={recorder.status}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="text-[17px] font-semibold text-[#1d1d1f]"
                >
                  {transcribing ? t('flow.describe.transcribing') : recording ? t('flow.describe.listening') : t('flow.describe.tapToSpeak')}
                </motion.p>
              </AnimatePresence>
              {recording && <p className="mt-1 text-[15px] tabular-nums text-[#ff3b30] font-medium">{formatSeconds(recorder.seconds)}</p>}
              {!recording && !transcribing && <p className="mt-1 text-[14px] text-[#86868b] max-w-sm">{t('flow.describe.example')}</p>}
            </div>
            {!recording && !transcribing && (
              <button
                type="button"
                onClick={() => { update({ describeMode: 'text' }); requestAnimationFrame(() => textareaRef.current?.focus()) }}
                className="mt-6 inline-flex items-center gap-2 text-[15px] text-[#0066cc] hover:underline"
              >
                <LuKeyboard className="w-4 h-4" /> {t('flow.describe.typeInstead')}
              </button>
            )}
          </motion.div>
        ) : (
          <motion.div
            key="text"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={spring}
          >
            {form.voiceLanguage && hasText && (
              <div className="flex items-center gap-2 mb-3 flex-wrap">
                <StatusPill tone="info" icon={LuLanguages}>
                  {t('flow.describe.detectedLang', { language: t(`languages.${form.voiceLanguage}`) })}
                </StatusPill>
                <span className="text-[14px] text-[#6e6e73]">{t('flow.describe.review')}</span>
              </div>
            )}

            <div data-tour="submit-description" className={`rounded-[24px] bg-white ring-1 transition-shadow duration-300 focus-within:ring-2 focus-within:ring-[#0071e3]
              focus-within:shadow-[0_0_0_4px_rgba(0,113,227,0.12)] ${form.analysis?.hardBlocked ? 'ring-[#ff3b30]/50' : 'ring-black/[0.08]'}`}>
              <textarea
                ref={textareaRef}
                value={form.description}
                onChange={e => onEdit(e.target.value)}
                rows={5}
                placeholder={t('flow.describe.placeholder')}
                className="w-full resize-none bg-transparent px-5 pt-4 pb-2 text-[17px] leading-relaxed text-[#1d1d1f] placeholder:text-[#aeaeb2] focus:outline-none rounded-[24px]"
              />
              <div className="flex items-center justify-between gap-2 px-3 pb-3">
                <VoiceInlineButton
                  recorder={recorder}
                  label={hasText ? t('flow.describe.reRecord') : t('flow.describe.useVoice')}
                  icon={hasText ? LuRotateCcw : LuMic}
                  transcribing={t('flow.describe.transcribing')}
                />
                <span className={`text-[13px] tabular-nums pr-2 ${form.description.trim().length < DESCRIPTION_MIN ? 'text-[#aeaeb2]' : 'text-[#86868b]'}`}>
                  {form.description.trim().length}
                </span>
              </div>
            </div>

            {/* English translation preview */}
            <AnimatePresence initial={false}>
              {form.language !== 'en' && form.description.trim().length >= DESCRIPTION_MIN && (translationFresh || translating) && (
                <motion.div
                  key="translation"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={spring}
                  className="overflow-hidden"
                >
                  <div className="mt-3 rounded-[20px] bg-[#f5f5f7] px-4 py-3">
                    <p className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.04em] text-[#86868b]">
                      <LuLanguages className="w-3.5 h-3.5" />
                      {t('flow.describe.inEnglish')}
                      {translating && <LuLoaderCircle className="w-3.5 h-3.5 animate-spin" />}
                    </p>
                    <p className={`mt-1 text-[15px] leading-snug transition-opacity duration-300 ${translationFresh && !translating ? 'text-[#1d1d1f]' : 'text-[#aeaeb2]'}`}>
                      {form.translation || t('flow.describe.translating')}
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Inline AI feedback */}
            <div className="mt-3 min-h-[36px] flex flex-wrap items-center gap-2">
              <AnimatePresence mode="popLayout">
                {hasText && form.description.trim().length < DESCRIPTION_MIN && (
                  <StatusPill key="short" tone="neutral">{t('flow.describe.tooShort')}</StatusPill>
                )}
                {analyzing && <StatusPill key="checking" tone="neutral" icon={LuLoaderCircle}>{t('flow.describe.checking')}</StatusPill>}
                {!analyzing && form.analysis && form.analysis.hardBlocked && (
                  <StatusPill key="blocked" tone="bad" icon={LuTriangleAlert}>{t('flow.describe.blocked')}</StatusPill>
                )}
                {!analyzing && form.analysis && !form.analysis.hardBlocked && form.analysis.flagged && (
                  <StatusPill key="flagged" tone="warn" icon={LuTriangleAlert}>{t('flow.describe.flagged')}</StatusPill>
                )}
                {!analyzing && form.analysis && !form.analysis.flagged && !form.analysis.hardBlocked && (
                  <StatusPill key="good" tone="good" icon={LuCheck}>{t('flow.describe.looksGood')}</StatusPill>
                )}
              </AnimatePresence>
            </div>

            <AnimatePresence>
              {!analyzing && form.analysis?.suggestedCategory && form.analysis.suggestedCategory !== form.category && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={spring}
                  className="mt-2 flex items-center justify-between gap-3 rounded-[18px] bg-[#0071e3]/[0.06] px-4 py-3"
                >
                  <span className="flex items-center gap-2 text-[14px] text-[#1d1d1f]">
                    <LuSparkles className="w-4 h-4 text-[#0066cc]" />
                    {t('flow.describe.suggest', { category: t(`flow.cat.${form.analysis.suggestedCategory}`) })}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSwitchCategory(form.analysis.suggestedCategory)}
                    className="text-[14px] font-semibold text-[#0066cc] hover:underline flex-shrink-0"
                  >
                    {t('flow.describe.switch')}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// Big animated microphone button whose halo follows the live input level.
function MicOrb({ level, recording, transcribing, onClick, label }) {
  const haloScale = useTransform(level, v => 1 + v * 0.55)
  const haloOpacity = useTransform(level, v => 0.25 + v * 0.5)
  return (
    <div className="relative w-44 h-44 flex items-center justify-center">
      {recording && (
        <>
          <motion.span className="absolute inset-0 rounded-[9999px] bg-[#ff3b30]/20" style={{ scale: haloScale, opacity: haloOpacity }} />
          <motion.span
            className="absolute inset-3 rounded-[9999px] border-2 border-[#ff3b30]/30"
            animate={{ scale: [1, 1.25], opacity: [0.6, 0] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }}
          />
        </>
      )}
      {!recording && !transcribing && (
        <motion.span
          className="absolute inset-4 rounded-[9999px] bg-[#0071e3]/10"
          animate={{ scale: [1, 1.12, 1] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}
      <motion.button
        type="button"
        onClick={onClick}
        disabled={transcribing}
        aria-label={label}
        whileHover={transcribing ? undefined : { scale: 1.04 }}
        whileTap={transcribing ? undefined : { scale: 0.92 }}
        transition={spring}
        className={`relative w-28 h-28 rounded-[9999px] flex items-center justify-center text-white focus:outline-none
          focus-visible:ring-4 focus-visible:ring-[#0071e3]/30 transition-colors duration-300 ${
          recording ? 'bg-[#ff3b30] shadow-[0_12px_40px_rgba(255,59,48,0.45)]'
            : transcribing ? 'bg-[#1d1d1f]' : 'bg-gradient-to-b from-[#2997ff] to-[#0071e3] shadow-[0_12px_40px_rgba(0,113,227,0.4)]'}`}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={recording ? 'stop' : transcribing ? 'busy' : 'mic'}
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.5, opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            {recording ? <LuSquare className="w-9 h-9 fill-white" />
              : transcribing ? <LuLoaderCircle className="w-10 h-10 animate-spin" />
                : <LuMic className="w-11 h-11" strokeWidth={1.8} />}
          </motion.span>
        </AnimatePresence>
      </motion.button>
    </div>
  )
}

function VoiceInlineButton({ recorder, label, icon: Icon, transcribing }) {
  const recording = recorder.status === 'recording'
  const busy = recorder.status === 'transcribing'
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.95 }}
      onClick={recording ? recorder.stop : recorder.start}
      disabled={busy}
      className={`inline-flex items-center gap-2 rounded-[9999px] h-9 px-4 text-[14px] font-medium transition-colors duration-200 ${
        recording ? 'bg-[#ff3b30] text-white' : 'bg-[#f5f5f7] text-[#1d1d1f] hover:bg-[#e8e8ed]'} disabled:opacity-60`}
    >
      {busy ? <LuLoaderCircle className="w-4 h-4 animate-spin" />
        : recording ? <LuSquare className="w-3.5 h-3.5 fill-white" />
          : <Icon className="w-4 h-4" />}
      <span className="tabular-nums">{busy ? transcribing : recording ? formatSeconds(recorder.seconds) : label}</span>
    </motion.button>
  )
}
