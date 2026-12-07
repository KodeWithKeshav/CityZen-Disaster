import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { motion, MotionConfig } from 'framer-motion'
import { LuPlus, LuMapPinned, LuFileText, LuMessageCircle, LuChevronRight, LuImage } from 'react-icons/lu'
import { useAuth } from '../../context/AuthContext'
import { useChatContext } from '../../context/ChatContext'
import { makeApiCall, apiClient } from '../../services/api'
import { useTranslatedText } from '../../context/TranslationContext'
import { categoryMeta } from '../../components/submit/constants'
import '../../components/submit/submitFlow.css'

const BLUE = '#0071e3'

/**
 * Citizen Home, in the spirit of city 311 apps: one big "Report an issue"
 * button, three large shortcuts, recent reports and plain-language guides.
 * Large type, strong contrast and big tap targets so it works for everyone;
 * the same layout scales from phones to desktop.
 */
export default function CitizenDashboard() {
  const { t } = useTranslation(['citizen', 'common', 'chatbot'])
  const { user } = useAuth()
  const navigate = useNavigate()
  const { sendMessage } = useChatContext()
  const [recent, setRecent] = useState([])
  const [recentLoading, setRecentLoading] = useState(true)

  useEffect(() => {
    let isMounted = true
    makeApiCall(apiClient.complaints.all)
      .then(res => {
        if (!isMounted) return
        const list = Array.isArray(res?.data) ? res.data : Array.isArray(res?.complaints) ? res.complaints : []
        const sorted = [...list].sort((a, b) => new Date(b.created_at || b.createdAt || 0) - new Date(a.created_at || a.createdAt || 0))
        setRecent(sorted.slice(0, 8).map(c => ({
          id: c.id,
          title: c.title || c.complaintTitle || '',
          category: (c.category || c.issueType || '').toLowerCase(),
          imageUrl: c.imageUrl || (Array.isArray(c.image_urls) ? c.image_urls[0] : null),
        })))
      })
      .catch(() => {})
      .finally(() => { if (isMounted) setRecentLoading(false) })
    return () => { isMounted = false }
  }, [])

  const rawName = user?.fullName || user?.full_name || user?.name || ''
  const translatedName = useTranslatedText(rawName)
  const initial = ((translatedName || rawName || user?.email || 'C').trim().charAt(0) || 'C').toUpperCase()

  const shortcuts = [
    { icon: LuMapPinned, label: t('citizen:home.actions.nearby'), to: '/citizen/map' },
    { icon: LuFileText, label: t('citizen:home.actions.reports'), to: '/citizen/reports' },
    { icon: LuMessageCircle, label: t('citizen:home.actions.assistant'), to: '/citizen/chatbot' },
  ]
  const guides = ['report', 'after', 'priority', 'emergency'].map(key => ({
    key,
    title: t(`citizen:home.guides.${key}.title`),
    tag: t(`citizen:home.guides.${key}.tag`),
    question: t(`citizen:home.guides.${key}.question`),
  }))

  const openGuide = (question) => {
    navigate('/citizen/chatbot')
    sendMessage(question)
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="cz-flow bg-[#f5f5f7] min-h-full">
        {/* Mobile header (desktop uses the sidebar + top bar) */}
        <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 h-16 bg-white border-b border-black/[0.08]"
          style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <div className="flex items-center gap-2.5">
            <img src="/cityzen-mark.png" alt="" className="w-9 h-9 object-contain" />
            <span className="text-[22px] font-bold tracking-[-0.02em] text-[#1d1d1f]">CityZen</span>
          </div>
          <button
            type="button"
            onClick={() => navigate('/citizen/settings')}
            aria-label={t('common:tabs.settings')}
            className="w-11 h-11 rounded-[9999px] bg-[#0071e3] text-white text-[18px] font-semibold flex items-center justify-center focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/30"
          >
            {initial}
          </button>
        </header>

        <div className="max-w-4xl mx-auto">
          {/* Get started */}
          <section className="bg-white md:bg-transparent px-4 sm:px-6 pt-6 pb-7 md:pt-10">
            <h1 className="text-[24px] sm:text-[28px] font-bold tracking-[-0.02em] text-[#1d1d1f]">{t('citizen:home.getStarted')}</h1>
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => navigate('/citizen/submit')}
              className="mt-4 w-full h-16 rounded-[18px] text-white text-[19px] font-semibold flex items-center justify-center gap-2.5
                shadow-[0_8px_22px_rgba(0,113,227,0.28)] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/35"
              style={{ background: BLUE }}
            >
              <LuPlus className="w-6 h-6" strokeWidth={2.6} /> {t('common:tabs.report')}
            </motion.button>
          </section>

          {/* Explore */}
          <section className="px-4 sm:px-6 pt-7">
            <h2 className="text-[22px] font-bold tracking-[-0.01em] text-[#1d1d1f]">{t('citizen:home.explore')}</h2>
            <div className="mt-3 grid grid-cols-3 gap-3 sm:gap-4">
              {shortcuts.map(({ icon: Icon, label, to }) => (
                <motion.button
                  key={to}
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => navigate(to)}
                  className="min-h-[124px] sm:min-h-[140px] rounded-[20px] bg-white ring-1 ring-black/[0.05] shadow-[0_2px_10px_rgba(0,0,0,0.04)]
                    flex flex-col items-center justify-center gap-3 px-2 py-4 text-center
                    hover:shadow-[0_6px_20px_rgba(0,0,0,0.08)] transition-shadow focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/30"
                >
                  <Icon className="w-11 h-11" style={{ color: BLUE }} strokeWidth={1.8} />
                  <span className="text-[16px] sm:text-[17px] font-medium leading-tight text-[#1d1d1f]">{label}</span>
                </motion.button>
              ))}
            </div>
          </section>

          {/* Recent in your city */}
          <section className="pt-8">
            <div className="px-4 sm:px-6 flex items-baseline justify-between gap-3">
              <h2 className="text-[22px] font-bold tracking-[-0.01em] text-[#1d1d1f]">{t('citizen:home.recentTitle')}</h2>
              <button type="button" onClick={() => navigate('/citizen/feed')} className="text-[17px] font-medium hover:underline focus:outline-none focus-visible:underline" style={{ color: BLUE }}>
                {t('citizen:home.seeAll')}
              </button>
            </div>
            <div className="mt-3 flex gap-3 sm:gap-4 overflow-x-auto no-scrollbar px-4 sm:px-6 scroll-pl-4 sm:scroll-pl-6 pb-1 snap-x snap-mandatory">
              {recentLoading && [0, 1, 2].map(i => (
                <div key={i} className="snap-start flex-shrink-0 w-[230px] sm:w-[260px] h-[200px] rounded-[20px] bg-white ring-1 ring-black/[0.05] animate-pulse" />
              ))}
              {!recentLoading && recent.length === 0 && (
                <p className="text-[17px] text-[#6e6e73] py-4">{t('citizen:home.noRecent')}</p>
              )}
              {recent.map(c => {
                const meta = categoryMeta(c.category)
                return (
                  <motion.button
                    key={c.id}
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onClick={() => navigate(`/citizen/complaint/${c.id}`)}
                    className="snap-start flex-shrink-0 w-[230px] sm:w-[260px] rounded-[20px] bg-white ring-1 ring-black/[0.05] shadow-[0_2px_10px_rgba(0,0,0,0.04)]
                      overflow-hidden text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/30"
                  >
                    <div className="h-[120px] bg-[#e8e8ed] flex items-center justify-center">
                      {c.imageUrl
                        ? <img src={c.imageUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
                        : meta ? <meta.Icon className="w-10 h-10" style={{ color: meta.tint }} /> : <LuImage className="w-10 h-10 text-[#aeaeb2]" />}
                    </div>
                    <div className="p-4">
                      {meta && (
                        <p className="flex items-center gap-1.5 text-[13px] font-semibold uppercase tracking-[0.03em] text-[#424245]">
                          <span className="w-2 h-2 rounded-[9999px] flex-shrink-0" style={{ background: meta.tint }} aria-hidden />
                          {t(`complaint:flow.cat.${c.category}`)}
                        </p>
                      )}
                      <p className="mt-1 text-[17px] font-medium leading-snug text-[#1d1d1f] line-clamp-2">{c.title}</p>
                    </div>
                  </motion.button>
                )
              })}
            </div>
          </section>

          {/* Helpful guides */}
          <section className="mt-8 bg-white md:bg-transparent px-4 sm:px-6 pt-6 pb-8">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-[22px] font-bold tracking-[-0.01em] text-[#1d1d1f]">{t('citizen:home.guidesTitle')}</h2>
              <button type="button" onClick={() => navigate('/citizen/chatbot')} className="text-[17px] font-medium hover:underline focus:outline-none focus-visible:underline" style={{ color: BLUE }}>
                {t('citizen:home.viewAll')}
              </button>
            </div>
            <ul className="mt-2 md:mt-3 md:rounded-[20px] md:bg-white md:ring-1 md:ring-black/[0.05] md:px-5 divide-y divide-black/[0.08]">
              {guides.map(g => (
                <li key={g.key}>
                  <button
                    type="button"
                    onClick={() => openGuide(g.question)}
                    className="w-full py-4 flex items-center gap-3 text-left group focus:outline-none focus-visible:bg-[#f5f5f7]"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[18px] font-medium leading-snug group-hover:underline" style={{ color: BLUE }}>{g.title}</span>
                      <span className="block mt-1 text-[13px] font-semibold uppercase tracking-[0.04em] text-[#6e6e73]">{g.tag}</span>
                    </span>
                    <LuChevronRight className="w-5 h-5 text-[#aeaeb2] flex-shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </MotionConfig>
  )
}
