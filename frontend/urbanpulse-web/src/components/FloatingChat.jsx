import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { motion, AnimatePresence, MotionConfig } from 'framer-motion'
import { LuSquarePen, LuMaximize2, LuChevronDown, LuMessageCircle } from 'react-icons/lu'
import { useChatContext } from '../context/ChatContext'
import { AssistantAvatar, MessageBubble, TypingIndicator, SuggestionChips, Composer } from './chat/ChatUI'
import './submit/submitFlow.css'

/**
 * Floating assistant: round launcher + rounded chat panel (Apple-style).
 */
export default function FloatingChat() {
  const { t } = useTranslation('chatbot')
  const navigate = useNavigate()
  // The report flow has its own bottom action bar (and no tab bar): sit above it.
  const { pathname } = useLocation()
  const inSubmitFlow = pathname.startsWith('/citizen/submit')
  // The map has a row of report cards along the bottom: sit above them.
  const onMap = pathname.startsWith('/citizen/map')
  const {
    messages, loading, followUps, isMinimised, hasUnread,
    sendMessage, openChat, closeChat, clearChat, runAction, registerNavigator,
  } = useChatContext()
  const [input, setInput] = useState('')
  const scrollRef = useRef(null)

  useEffect(() => { registerNavigator(navigate) }, [navigate, registerNavigator])

  useEffect(() => {
    if (!isMinimised) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, loading, isMinimised])

  const send = (text) => {
    if (!text.trim() || loading) return
    sendMessage(text.trim())
    setInput('')
  }

  const starters = [t('assistant.suggestions.report'), t('assistant.suggestions.nearby'), t('assistant.suggestions.after')]
  const chips = followUps.length > 0 ? followUps.slice(0, 3) : messages.length <= 1 ? starters : []

  return (
    <MotionConfig reducedMotion="user">
      <div className="cz-flow">
        <AnimatePresence>
          {!isMinimised && (
            <motion.div
              key="panel"
              initial={{ opacity: 0, y: 24, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 380, damping: 32 }}
              style={{ transformOrigin: 'bottom right' }}
              className={`fixed z-[700] right-3 left-3 sm:left-auto sm:right-5 sm:w-[390px] ${inSubmitFlow
                ? 'bottom-[calc(164px+env(safe-area-inset-bottom))] h-[min(620px,calc(100dvh-13rem))]'
                : 'bottom-[calc(160px+env(safe-area-inset-bottom))] md:bottom-[84px] h-[min(620px,calc(100dvh-13rem))] md:h-[min(620px,calc(100dvh-7rem))]'}
                flex flex-col rounded-[28px] overflow-hidden bg-white/90 backdrop-blur-2xl
                shadow-[0_24px_80px_rgba(0,0,0,0.22),0_0_0_1px_rgba(0,0,0,0.05)]`}
              role="dialog"
              aria-label={t('assistant.title')}
            >
              {/* Header */}
              <div className="flex items-center gap-3 px-4 py-3 border-b border-black/[0.06] bg-white/70 backdrop-blur-xl">
                <AssistantAvatar size={34} />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-[#1d1d1f] leading-tight">{t('assistant.title')}</p>
                  <p className="text-[12px] text-[#34c759] flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-[9999px] bg-[#34c759]" /> {t('assistant.status')}
                  </p>
                </div>
                <HeaderButton label={t('assistant.newChat')} onClick={clearChat}><LuSquarePen className="w-4 h-4" /></HeaderButton>
                <HeaderButton label={t('assistant.fullView')} onClick={() => { closeChat(); navigate('/citizen/chatbot') }}><LuMaximize2 className="w-4 h-4" /></HeaderButton>
                <HeaderButton label={t('assistant.close')} onClick={closeChat}><LuChevronDown className="w-5 h-5" /></HeaderButton>
              </div>

              {/* Messages */}
              <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
                {messages.map(m => <MessageBubble key={m.id} message={m} onAction={runAction} size="sm" />)}
                <AnimatePresence>{loading && <TypingIndicator key="typing" />}</AnimatePresence>
              </div>

              {/* Chips + input */}
              <div className="px-3 pt-2 pb-3 space-y-2 bg-gradient-to-t from-white via-white/95 to-white/0">
                {!loading && <SuggestionChips items={chips} onPick={send} size="sm" />}
                <Composer value={input} onChange={setInput} onSend={send} loading={loading} size="sm" autoFocus />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Launcher */}
        <motion.button
          type="button"
          onClick={isMinimised ? openChat : closeChat}
          whileHover={{ scale: 1.06 }}
          whileTap={{ scale: 0.92 }}
          transition={{ type: 'spring', stiffness: 400, damping: 22 }}
          aria-label={t('assistant.title')}
          className={`fixed z-[700] right-4 md:right-5 w-14 h-14 rounded-[9999px] text-white flex items-center justify-center ${inSubmitFlow ? 'bottom-[calc(96px+env(safe-area-inset-bottom))]' : onMap ? 'bottom-[calc(232px+env(safe-area-inset-bottom))] md:bottom-[150px]' : 'bottom-[calc(92px+env(safe-area-inset-bottom))] md:bottom-5'}
            bg-[#1d1d1f] hover:bg-black shadow-[0_10px_30px_rgba(0,0,0,0.28)]`}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={isMinimised ? 'open' : 'close'}
              initial={{ rotate: -90, scale: 0.5, opacity: 0 }}
              animate={{ rotate: 0, scale: 1, opacity: 1 }}
              exit={{ rotate: 90, scale: 0.5, opacity: 0 }}
              transition={{ duration: 0.18 }}
            >
              {isMinimised ? <LuMessageCircle className="w-6 h-6" /> : <LuChevronDown className="w-6 h-6" />}
            </motion.span>
          </AnimatePresence>
          {isMinimised && hasUnread && (
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              className="absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-[9999px] bg-[#ff3b30] ring-2 ring-white"
            />
          )}
        </motion.button>
      </div>
    </MotionConfig>
  )
}

function HeaderButton({ label, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="w-8 h-8 rounded-[9999px] flex items-center justify-center text-[#6e6e73] hover:bg-black/[0.05] hover:text-[#1d1d1f] transition-colors"
    >
      {children}
    </button>
  )
}
