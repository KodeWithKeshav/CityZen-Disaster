import { useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import toast from 'react-hot-toast'
import {
  LuCompass, LuArrowUp, LuMic, LuSquare, LuLoaderCircle, LuVolume2, LuPlay, LuArrowUpRight, LuMapPinned, LuCamera,
} from 'react-icons/lu'
import ChatMarkdown from './ChatMarkdown'
import { speak, stopSpeaking, useSpeechState } from './speech'
import useVoiceRecorder from '../submit/useVoiceRecorder'
import { SpeakingBars } from '../tour/TourContext'

const spring = { type: 'spring', stiffness: 420, damping: 34 }

export function AssistantAvatar({ size = 28 }) {
  return (
    <span
      className="flex-shrink-0 rounded-[9999px] bg-white ring-1 ring-black/[0.08] shadow-[0_1px_4px_rgba(0,0,0,0.08)] flex items-center justify-center overflow-hidden"
      style={{ width: size, height: size }}
    >
      <img src="/cityzen-mark.png" alt="CityZen" draggable={false} style={{ width: size * 0.66, height: size * 0.66 }} className="object-contain select-none" />
    </span>
  )
}

const TOUR_ICONS = { report_issue: LuCamera, nearby_issues: LuMapPinned }

function ActionCard({ action, onAction, t }) {
  if (!action) return null
  if (action.type === 'tour') {
    const Icon = TOUR_ICONS[action.tour] || LuCompass
    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={spring}
        className="mt-2 rounded-[20px] bg-white ring-1 ring-black/[0.06] shadow-[0_4px_18px_rgba(0,0,0,0.06)] p-3.5 flex items-center gap-3"
      >
        <span className="w-10 h-10 rounded-[12px] bg-[#0071e3]/10 text-[#0071e3] flex items-center justify-center flex-shrink-0">
          <Icon className="w-5 h-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-medium text-[#86868b]">{t('assistant.guidedTour')}</p>
          <p className="text-[15px] font-semibold text-[#1d1d1f] truncate">{action.label}</p>
        </div>
        <motion.button
          type="button"
          whileTap={{ scale: 0.95 }}
          onClick={() => onAction(action)}
          className="h-9 pl-3 pr-4 rounded-[9999px] bg-[#0071e3] hover:bg-[#0077ed] text-white text-[14px] font-semibold flex items-center gap-1.5 flex-shrink-0"
        >
          <LuPlay className="w-3.5 h-3.5 fill-white" /> {t('assistant.startGuide')}
        </motion.button>
      </motion.div>
    )
  }
  if (action.type === 'navigate') {
    return (
      <motion.button
        type="button"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        whileTap={{ scale: 0.97 }}
        onClick={() => onAction(action)}
        className="mt-2 h-9 px-4 rounded-[9999px] bg-white ring-1 ring-black/[0.08] text-[14px] font-medium text-[#0066cc] hover:bg-[#f5f5f7] inline-flex items-center gap-1.5"
      >
        {t('assistant.openPage', { page: action.label })} <LuArrowUpRight className="w-4 h-4" />
      </motion.button>
    )
  }
  return null
}

export function MessageBubble({ message, onAction, size = 'md' }) {
  const { t, i18n } = useTranslation('chatbot')
  const speech = useSpeechState()
  const isUser = message.role === 'user'
  const text = size === 'sm' ? 'text-[14px]' : 'text-[15px]'
  const speakingThis = speech.speakingId === message.id
  const loadingThis = speech.loadingId === message.id
  const lang = (i18n.resolvedLanguage || i18n.language || 'en').split('-')[0]

  const toggleListen = () => {
    if (speakingThis || loadingThis) stopSpeaking()
    else speak(message.text, { lang, id: message.id })
  }

  if (isUser) {
    return (
      <motion.div layout initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={spring} className="flex justify-end">
        <div className={`max-w-[82%] rounded-[20px] rounded-br-[6px] bg-[#0071e3] text-white px-4 py-2.5 leading-relaxed break-words ${text}`}>
          {message.text}
        </div>
      </motion.div>
    )
  }

  return (
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="flex items-end gap-2">
      <AssistantAvatar size={size === 'sm' ? 24 : 28} />
      <div className="max-w-[86%] min-w-0">
        <div className={`rounded-[20px] rounded-bl-[6px] bg-[#f2f2f7] text-[#1d1d1f] px-4 py-3 leading-relaxed break-words ${text}`}>
          <ChatMarkdown text={message.text} />
        </div>
        <ActionCard action={message.action} onAction={onAction} t={t} />
        {message.id !== 'welcome' && (
          <button
            type="button"
            onClick={toggleListen}
            className={`mt-1.5 ml-1 inline-flex items-center gap-1.5 text-[12px] font-medium transition-colors ${speakingThis ? 'text-[#0071e3]' : 'text-[#86868b] hover:text-[#1d1d1f]'}`}
          >
            {loadingThis ? <LuLoaderCircle className="w-3.5 h-3.5 animate-spin" />
              : speakingThis ? <SpeakingBars /> : <LuVolume2 className="w-3.5 h-3.5" />}
            {speakingThis || loadingThis ? t('assistant.stop') : t('assistant.listen')}
          </button>
        )}
      </div>
    </motion.div>
  )
}

export function TypingIndicator() {
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-end gap-2">
      <AssistantAvatar size={24} />
      <div className="rounded-[20px] rounded-bl-[6px] bg-[#f2f2f7] px-4 py-3.5 flex gap-1.5">
        {[0, 1, 2].map(i => (
          <motion.span
            key={i}
            className="w-2 h-2 rounded-[9999px] bg-[#8e8e93]"
            animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }}
            transition={{ duration: 1, repeat: Infinity, delay: i * 0.15 }}
          />
        ))}
      </div>
    </motion.div>
  )
}

export function SuggestionChips({ items, onPick, size = 'md' }) {
  if (!items?.length) return null
  return (
    <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
      {items.map((s, i) => (
        <motion.button
          key={s}
          type="button"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...spring, delay: i * 0.04 }}
          whileTap={{ scale: 0.96 }}
          onClick={() => onPick(s)}
          className={`flex-shrink-0 rounded-[9999px] bg-white ring-1 ring-black/[0.08] hover:bg-[#f5f5f7] text-[#1d1d1f] whitespace-nowrap ${size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-9 px-4 text-[14px]'}`}
        >
          {s}
        </motion.button>
      ))}
    </div>
  )
}

export function Composer({ value, onChange, onSend, loading, size = 'md', autoFocus = false }) {
  const { t } = useTranslation('chatbot')
  const inputRef = useRef(null)
  const recorder = useVoiceRecorder({
    onTranscript: (text) => {
      onChange(value ? `${value} ${text}` : text)
      requestAnimationFrame(() => inputRef.current?.focus())
    },
    onError: (code) => {
      if (code === 'silent_mic') toast.error(t('assistant.silentMic'), { duration: 6000 })
      else if (code === 'no_speech') toast(t('assistant.noSpeech'), { icon: '🎙️' })
      else toast.error(t('assistant.voiceError'))
    },
  })

  useEffect(() => { if (autoFocus) inputRef.current?.focus() }, [autoFocus])

  const recording = recorder.status === 'recording'
  const transcribing = recorder.status === 'transcribing'
  const canSend = value.trim().length > 0 && !loading && !transcribing
  const h = size === 'sm' ? 'h-11' : 'h-12'

  const submit = (e) => {
    e?.preventDefault()
    if (canSend) onSend(value.trim())
  }

  return (
    <form onSubmit={submit} className={`flex items-center gap-2 rounded-[9999px] bg-white ring-1 ring-black/[0.08] shadow-[0_2px_12px_rgba(0,0,0,0.05)] pl-4 pr-1.5 ${h}
      focus-within:ring-2 focus-within:ring-[#0071e3]/60 transition-shadow`}>
      <input
        ref={inputRef}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={recording ? t('assistant.listening') : transcribing ? t('assistant.transcribing') : t('assistant.placeholder')}
        disabled={recording || transcribing}
        className={`min-w-0 flex-1 bg-transparent outline-none text-[#1d1d1f] placeholder:text-[#aeaeb2] ${size === 'sm' ? 'text-[14px]' : 'text-[15px]'}`}
      />
      <motion.button
        type="button"
        whileTap={{ scale: 0.92 }}
        onClick={recording ? recorder.stop : recorder.start}
        disabled={transcribing || loading}
        aria-label={recording ? t('assistant.stop') : t('assistant.voice')}
        className={`w-9 h-9 rounded-[9999px] flex items-center justify-center flex-shrink-0 transition-colors disabled:opacity-40 ${
          recording ? 'bg-[#ff3b30] text-white' : 'text-[#6e6e73] hover:bg-black/[0.05]'}`}
      >
        {transcribing ? <LuLoaderCircle className="w-4 h-4 animate-spin" /> : recording ? <LuSquare className="w-3.5 h-3.5 fill-white" /> : <LuMic className="w-[18px] h-[18px]" />}
      </motion.button>
      <AnimatePresence initial={false}>
        <motion.button
          type="submit"
          whileTap={{ scale: 0.9 }}
          disabled={!canSend}
          aria-label={t('assistant.send')}
          animate={{ scale: canSend ? 1 : 0.9, opacity: canSend ? 1 : 0.45 }}
          transition={spring}
          className="w-9 h-9 rounded-[9999px] bg-[#0071e3] text-white flex items-center justify-center flex-shrink-0 disabled:cursor-not-allowed"
        >
          <LuArrowUp className="w-[18px] h-[18px]" strokeWidth={2.5} />
        </motion.button>
      </AnimatePresence>
    </form>
  )
}
