import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { motion, AnimatePresence, MotionConfig } from 'framer-motion'
import {
  LuHouse, LuNewspaper, LuMap, LuFileText, LuMessageCircle, LuStar, LuChartColumn, LuSettings,
  LuLogOut, LuSearch, LuPlus, LuEllipsis, LuChevronRight, LuLanguages, LuX,
} from 'react-icons/lu'
import { useAuth } from '../context/AuthContext'
import { useTranslatedText } from '../context/TranslationContext'
import { SUPPORTED_LANGUAGES } from '../i18n'
import LanguageOnboarding from '../components/LanguageOnboarding'
import { getSavedLanguage, saveLanguage } from '../utils/languagePreference'
import '../components/submit/submitFlow.css'

const spring = { type: 'spring', stiffness: 420, damping: 34 }

export default function CitizenLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { t, i18n } = useTranslation('common')
  const [moreOpen, setMoreOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [languageChosen, setLanguageChosen] = useState(() => getSavedLanguage(user))
  const [pickingLanguage, setPickingLanguage] = useState(false)

  // Apply this citizen's saved language, and remember later changes.
  useEffect(() => {
    if (languageChosen && (i18n.resolvedLanguage || i18n.language) !== languageChosen) {
      i18n.changeLanguage(languageChosen)
    }
  }, [languageChosen, i18n])
  useEffect(() => {
    if (!languageChosen) return undefined
    const onChange = (lng) => saveLanguage(user, (lng || '').split('-')[0])
    i18n.on('languageChanged', onChange)
    return () => i18n.off('languageChanged', onChange)
  }, [languageChosen, user, i18n])

  useEffect(() => { setMoreOpen(false) }, [location.pathname])

  const finishLanguage = (code) => {
    saveLanguage(user, code)
    i18n.changeLanguage(code)
    setLanguageChosen(code)
    setPickingLanguage(false)
  }

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const handleSearchSubmit = (e) => {
    e.preventDefault()
    const q = searchQuery.trim()
    navigate(q ? `/citizen/feed?q=${encodeURIComponent(q)}` : '/citizen/feed')
  }

  const rawName = user?.fullName || user?.full_name || user?.name || ''
  const translatedName = useTranslatedText(rawName)
  const displayName = translatedName || rawName || user?.email || 'Citizen'
  const userInitial = (typeof Intl !== 'undefined' && Intl.Segmenter)
    ? (new Intl.Segmenter().segment(displayName.trim() || 'C')[Symbol.iterator]().next().value?.segment || 'C').toUpperCase()
    : displayName.charAt(0).toUpperCase()

  const primary = [
    { to: '/citizen/dashboard', label: t('tabs.home'), icon: LuHouse },
    { to: '/citizen/feed', label: t('tabs.feed'), icon: LuNewspaper },
    { to: '/citizen/map', label: t('tabs.map'), icon: LuMap },
    { to: '/citizen/reports', label: t('tabs.reports'), icon: LuFileText },
  ]
  const secondary = [
    { to: '/citizen/chatbot', label: t('tabs.assistant'), icon: LuMessageCircle, tint: '#0071e3' },
    { to: '/citizen/transparency', label: t('tabs.transparency'), icon: LuChartColumn, tint: '#34c759' },
    { to: '/citizen/feedback', label: t('tabs.feedback'), icon: LuStar, tint: '#ff9f0a' },
    { to: '/citizen/settings', label: t('tabs.settings'), icon: LuSettings, tint: '#8e8e93' },
  ]
  const allPages = [...primary, ...secondary, { to: '/citizen/submit', label: t('tabs.report') }, { to: '/citizen/complaint', label: t('tabs.reportDetails') }]
  const pageTitle = allPages.find(p => location.pathname.startsWith(p.to))?.label || 'CityZen'
  const inSubmitFlow = location.pathname.startsWith('/citizen/submit')
  const isHome = location.pathname.startsWith('/citizen/dashboard')
  const currentLanguage = SUPPORTED_LANGUAGES.find(l => l.code === (i18n.resolvedLanguage || i18n.language || 'en').split('-')[0])

  if (!languageChosen || pickingLanguage) {
    return <LanguageOnboarding onDone={finishLanguage} />
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-screen h-[100dvh] bg-[#f5f5f7] overflow-hidden">
        {/* ─── Desktop sidebar ─── */}
        <aside className="cz-flow hidden md:flex w-[240px] flex-shrink-0 flex-col border-r border-black/[0.06] bg-white/80 backdrop-blur-xl">
          <div className="px-5 pt-6 pb-5 flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-[11px] bg-white ring-1 ring-black/[0.06] flex items-center justify-center">
              <img src="/cityzen-mark.png" alt="" className="w-6 h-6 object-contain" />
            </span>
            <span className="text-[19px] font-semibold tracking-[-0.02em] text-[#1d1d1f]">CityZen</span>
          </div>

          <div className="px-4 pb-4">
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => navigate('/citizen/submit')}
              className="w-full h-11 rounded-[9999px] bg-[#0071e3] hover:bg-[#0077ed] text-white text-[15px] font-semibold flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(0,113,227,0.28)]"
            >
              <LuPlus className="w-[18px] h-[18px]" strokeWidth={2.5} /> {t('tabs.report')}
            </motion.button>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 space-y-0.5">
            {primary.map(link => <SidebarLink key={link.to} {...link} />)}
            <p className="px-3 pt-5 pb-1.5 text-[12px] font-semibold text-[#86868b]">{t('tabs.more')}</p>
            {secondary.map(link => <SidebarLink key={link.to} {...link} />)}
          </nav>

          <div className="p-3 border-t border-black/[0.06]">
            <button
              type="button"
              onClick={handleLogout}
              className="w-full h-10 px-3 rounded-[12px] flex items-center gap-3 text-[15px] text-[#6e6e73] hover:bg-black/[0.04] hover:text-[#ff3b30] transition-colors"
            >
              <LuLogOut className="w-[18px] h-[18px]" /> {t('tabs.signOut')}
            </button>
          </div>
        </aside>

        {/* ─── Main ─── */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-0">
          {/* Top bar */}
          <header className={`cz-flow h-14 flex-shrink-0 items-center gap-3 px-4 md:px-6 border-b border-black/[0.06] bg-white/80 backdrop-blur-xl ${isHome ? 'hidden md:flex' : 'flex'}`}>
            {/* Mobile: logo + page title */}
            <div className="md:hidden flex items-center gap-2.5 min-w-0 flex-1">
              <img src="/cityzen-mark.png" alt="CityZen" className="w-7 h-7 object-contain flex-shrink-0" />
              <AnimatePresence mode="wait" initial={false}>
                <motion.h1
                  key={pageTitle}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.15 }}
                  className="text-[17px] font-semibold text-[#1d1d1f] truncate"
                >
                  {pageTitle}
                </motion.h1>
              </AnimatePresence>
            </div>

            {/* Desktop: search */}
            <form onSubmit={handleSearchSubmit} className="hidden md:block relative w-full max-w-sm">
              <LuSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#86868b]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('nav.search')}
                aria-label={t('nav.search')}
                className="w-full h-9 rounded-[9999px] bg-black/[0.05] pl-10 pr-4 text-[14px] text-[#1d1d1f] placeholder:text-[#86868b] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#0071e3]/40 transition"
              />
            </form>

            <div className="flex items-center gap-2 ml-auto flex-shrink-0">
              <button
                type="button"
                onClick={() => setPickingLanguage(true)}
                className="hidden md:flex h-9 px-3.5 rounded-[9999px] items-center gap-2 text-[14px] text-[#1d1d1f] hover:bg-black/[0.05] transition-colors"
              >
                <LuLanguages className="w-4 h-4 text-[#6e6e73]" /> {currentLanguage?.label}
              </button>
              <button
                type="button"
                onClick={() => navigate('/citizen/settings')}
                title={displayName}
                aria-label={t('tabs.settings')}
                className="w-9 h-9 rounded-[9999px] bg-gradient-to-br from-[#5e5ce6] to-[#0071e3] text-white text-[14px] font-semibold flex items-center justify-center"
              >
                {userInitial}
              </button>
            </div>
          </header>

          <main className={`flex-1 overflow-y-auto ${inSubmitFlow ? '' : 'pb-[calc(92px+env(safe-area-inset-bottom))] md:pb-0'}`}>
            <Outlet />
          </main>
        </div>

        {/* ─── Mobile tab bar ─── */}
        {!inSubmitFlow && (
          <nav
            className="cz-flow md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-black/[0.06] bg-white/90 backdrop-blur-2xl backdrop-saturate-150"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
            aria-label="Primary"
          >
            <div className="relative h-[72px] grid grid-cols-5 items-center">
              <TabLink to="/citizen/dashboard" label={t('tabs.home')} icon={LuHouse} />
              <TabLink to="/citizen/feed" label={t('tabs.feed')} icon={LuNewspaper} />
              <div className="flex justify-center">
                <motion.button
                  type="button"
                  onClick={() => navigate('/citizen/submit')}
                  aria-label={t('tabs.report')}
                  whileTap={{ scale: 0.88 }}
                  whileHover={{ scale: 1.05 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                  className="-mt-7 w-[60px] h-[60px] rounded-[9999px] text-white flex items-center justify-center
                    bg-gradient-to-b from-[#2997ff] to-[#0071e3] ring-[5px] ring-white
                    shadow-[0_10px_24px_rgba(0,113,227,0.42),inset_0_1px_0_rgba(255,255,255,0.35)]"
                >
                  <LuPlus className="w-7 h-7" strokeWidth={2.6} />
                </motion.button>
              </div>
              <TabLink to="/citizen/map" label={t('tabs.map')} icon={LuMap} />
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                aria-label={t('tabs.more')}
                className={`h-full flex flex-col items-center justify-center gap-1 transition-colors ${moreOpen ? 'text-[#0071e3]' : 'text-[#6e6e73]'}`}
              >
                <LuEllipsis className="w-[26px] h-[26px]" />
                <span className="text-[12px] font-medium">{t('tabs.more')}</span>
              </button>
            </div>
          </nav>
        )}

        {/* ─── More sheet (mobile) ─── */}
        <AnimatePresence>
          {moreOpen && (
            <motion.div className="cz-flow md:hidden fixed inset-0 z-[60] flex items-end" initial={{ opacity: 1 }} exit={{ opacity: 1 }}>
              <motion.div
                className="absolute inset-0 bg-black/30 backdrop-blur-[4px]"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setMoreOpen(false)}
              />
              <motion.div
                className="relative w-full rounded-t-[30px] bg-[#f5f5f7] px-4 pt-3 shadow-[0_-10px_50px_rgba(0,0,0,0.18)]"
                style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', stiffness: 360, damping: 36 }}
                drag="y"
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.5 }}
                onDragEnd={(_, info) => { if (info.offset.y > 100) setMoreOpen(false) }}
                role="dialog"
                aria-label={t('tabs.more')}
              >
                <div className="w-10 h-1.5 rounded-[9999px] bg-black/15 mx-auto mb-4" />
                <div className="flex items-center gap-3 px-1 mb-4">
                  <span className="w-12 h-12 rounded-[9999px] bg-gradient-to-br from-[#5e5ce6] to-[#0071e3] text-white text-[18px] font-semibold flex items-center justify-center">
                    {userInitial}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[17px] font-semibold text-[#1d1d1f] truncate">{displayName}</p>
                    {user?.email && <p className="text-[13px] text-[#86868b] truncate">{user.email}</p>}
                  </div>
                  <button type="button" onClick={() => setMoreOpen(false)} aria-label={t('tabs.close')}
                    className="w-8 h-8 rounded-[9999px] bg-black/[0.06] flex items-center justify-center text-[#6e6e73]">
                    <LuX className="w-4 h-4" />
                  </button>
                </div>

                <SheetGroup>
                  <SheetRow icon={LuFileText} tint="#5e5ce6" label={t('tabs.reports')} onClick={() => navigate('/citizen/reports')} />
                  {secondary.map(s => <SheetRow key={s.to} icon={s.icon} tint={s.tint} label={s.label} onClick={() => navigate(s.to)} />)}
                </SheetGroup>
                <SheetGroup>
                  <SheetRow icon={LuLanguages} tint="#ff2d55" label={t('tabs.language')} value={currentLanguage?.label}
                    onClick={() => { setMoreOpen(false); setPickingLanguage(true) }} />
                </SheetGroup>
                <SheetGroup>
                  <button type="button" onClick={handleLogout} className="w-full h-12 text-[16px] font-medium text-[#ff3b30] hover:bg-black/[0.03]">
                    {t('tabs.signOut')}
                  </button>
                </SheetGroup>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}

function SidebarLink({ to, label, icon: Icon }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) => `relative h-10 px-3 rounded-[12px] flex items-center gap-3 text-[15px] transition-colors ${
        isActive ? 'text-[#0071e3] font-semibold' : 'text-[#1d1d1f] hover:bg-black/[0.04]'}`}
    >
      {({ isActive }) => (
        <>
          {isActive && <motion.span layoutId="sidebar-active" className="absolute inset-0 rounded-[12px] bg-[#0071e3]/[0.09]" transition={spring} />}
          <Icon className="relative w-[18px] h-[18px] flex-shrink-0" />
          <span className="relative truncate">{label}</span>
        </>
      )}
    </NavLink>
  )
}

function TabLink({ to, label, icon: Icon }) {
  return (
    <NavLink to={to} className="h-full" aria-label={label}>
      {({ isActive }) => (
        <span className={`relative h-full flex flex-col items-center justify-center gap-1 transition-colors ${isActive ? 'text-[#0071e3]' : 'text-[#6e6e73]'}`}>
          {isActive && <motion.span layoutId="tab-indicator" className="absolute top-0 w-10 h-[3px] rounded-b-[4px] bg-[#0071e3]" transition={spring} />}
          <motion.span animate={{ scale: isActive ? 1.08 : 1 }} transition={spring}>
            <Icon className="w-[26px] h-[26px]" strokeWidth={isActive ? 2.3 : 1.9} />
          </motion.span>
          <span className={`text-[12px] truncate max-w-[72px] ${isActive ? 'font-semibold' : 'font-medium'}`}>{label}</span>
        </span>
      )}
    </NavLink>
  )
}

function SheetGroup({ children }) {
  return <div className="mb-3 rounded-[16px] bg-white overflow-hidden divide-y divide-black/[0.06]">{children}</div>
}

function SheetRow({ icon: Icon, tint, label, value, onClick }) {
  return (
    <button type="button" onClick={onClick} className="w-full h-12 px-3 flex items-center gap-3 text-left hover:bg-black/[0.03] active:bg-black/[0.05] transition-colors">
      <span className="w-8 h-8 rounded-[9px] flex items-center justify-center text-white flex-shrink-0" style={{ background: tint }}>
        <Icon className="w-[17px] h-[17px]" />
      </span>
      <span className="flex-1 text-[16px] text-[#1d1d1f] truncate">{label}</span>
      {value && <span className="text-[15px] text-[#86868b]">{value}</span>}
      <LuChevronRight className="w-4 h-4 text-[#c7c7cc]" />
    </button>
  )
}
