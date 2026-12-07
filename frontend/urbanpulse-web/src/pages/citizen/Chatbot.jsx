import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { motion, AnimatePresence, MotionConfig } from 'framer-motion'
import { LuSquarePen, LuCamera, LuMapPinned, LuClock, LuGauge } from 'react-icons/lu'
import { useChatContext } from '../../context/ChatContext'
import { AssistantAvatar, MessageBubble, TypingIndicator, SuggestionChips, Composer } from '../../components/chat/ChatUI'
import '../../components/submit/submitFlow.css'

/**
 * Full-page assistant (Apple-style). Shares state with the floating chat.
 */
export default function Chatbot() {
  const { t } = useTranslation('chatbot')
  const navigate = useNavigate()
  const { messages, loading, followUps, sendMessage, clearChat, runAction, registerNavigator } = useChatContext()
  const [input, setInput] = useState('')
  const scrollRef = useRef(null)

  useEffect(() => { registerNavigator(navigate) }, [navigate, registerNavigator])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, loading])

  const send = (text) => {
    if (!text.trim() || loading) return
    sendMessage(text.trim())
    setInput('')
  }

  const empty = messages.length <= 1
  const cards = [
    { icon: LuCamera, tint: '#0071e3', text: t('assistant.suggestions.report') },
    { icon: LuMapPinned, tint: '#34c759', text: t('assistant.suggestions.nearby') },
    { icon: LuClock, tint: '#ff9f0a', text: t('assistant.suggestions.after') },
    { icon: LuGauge, tint: '#af52de', text: t('assistant.suggestions.priority') },
  ]

  return (
    <MotionConfig reducedMotion="user">
      <div className="cz-flow cz-flow-bg h-full flex flex-col">
        {/* Header */}
        <header className="flex-shrink-0 border-b border-black/[0.06] bg-white/70 backdrop-blur-xl">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
            <AssistantAvatar size={36} />
            <div className="min-w-0 flex-1">
              <h1 className="text-[17px] font-semibold text-[#1d1d1f] leading-tight">{t('assistant.title')}</h1>
              <p className="text-[12px] text-[#34c759] flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-[9999px] bg-[#34c759]" /> {t('assistant.status')}
              </p>
            </div>
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={clearChat}
              className="h-9 px-3.5 rounded-[9999px] bg-white ring-1 ring-black/[0.08] hover:bg-[#f5f5f7] text-[14px] font-medium text-[#1d1d1f] flex items-center gap-1.5"
            >
              <LuSquarePen className="w-4 h-4" /> <span className="hidden sm:inline">{t('assistant.newChat')}</span>
            </motion.button>
          </div>
        </header>

        {/* Conversation */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
            <AnimatePresence mode="wait" initial={false}>
              {empty ? (
                <motion.div
                  key="empty"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                  className="flex flex-col items-center text-center pt-4 sm:pt-10"
                >
                  <motion.div initial={{ scale: 0.8 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}>
                    <AssistantAvatar size={64} />
                  </motion.div>
                  <h2 className="mt-6 text-[32px] sm:text-[40px] font-semibold tracking-[-0.03em] text-[#1d1d1f]">{t('assistant.emptyTitle')}</h2>
                  <p className="mt-2 text-[17px] text-[#6e6e73] max-w-md">{t('assistant.emptyBody')}</p>
                  <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
                    {cards.map(({ icon: Icon, tint, text }, i) => (
                      <motion.button
                        key={text}
                        type="button"
                        onClick={() => send(text)}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ type: 'spring', stiffness: 300, damping: 28, delay: 0.1 + i * 0.05 }}
                        whileHover={{ y: -2 }}
                        whileTap={{ scale: 0.98 }}
                        className="text-left rounded-[22px] bg-white ring-1 ring-black/[0.05] shadow-[0_4px_20px_rgba(0,0,0,0.04)] hover:shadow-[0_8px_28px_rgba(0,0,0,0.08)] p-4 flex items-center gap-3 transition-shadow"
                      >
                        <span className="w-10 h-10 rounded-[12px] flex items-center justify-center flex-shrink-0" style={{ background: `${tint}1a`, color: tint }}>
                          <Icon className="w-5 h-5" />
                        </span>
                        <span className="text-[15px] font-medium text-[#1d1d1f]">{text}</span>
                      </motion.button>
                    ))}
                  </div>
                </motion.div>
              ) : (
                <motion.div key="chat" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-5">
                  {messages.map(m => <MessageBubble key={m.id} message={m} onAction={runAction} />)}
                  <AnimatePresence>{loading && <TypingIndicator key="typing" />}</AnimatePresence>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Input */}
        <div className="flex-shrink-0 border-t border-black/[0.06] bg-white/75 backdrop-blur-xl">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3 space-y-2">
            {!empty && !loading && followUps.length > 0 && <SuggestionChips items={followUps.slice(0, 3)} onPick={send} />}
            <Composer value={input} onChange={setInput} onSend={send} loading={loading} autoFocus />
          </div>
        </div>
      </div>
    </MotionConfig>
  )
}
