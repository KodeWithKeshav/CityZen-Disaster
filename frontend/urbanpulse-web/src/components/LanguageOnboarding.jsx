import { useState } from 'react'
import { motion, AnimatePresence, MotionConfig } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { LuCheck, LuArrowRight } from 'react-icons/lu'
import { SUPPORTED_LANGUAGES } from '../i18n'
import './submit/submitFlow.css'

const ENGLISH_NAMES = { en: 'English', hi: 'Hindi', ta: 'Tamil', te: 'Telugu', ml: 'Malayalam', kn: 'Kannada' }

/**
 * First-run language picker shown once per citizen after sign-in. Picking a
 * row previews the app in that language immediately; Continue saves it.
 */
export default function LanguageOnboarding({ onDone }) {
  const { t, i18n } = useTranslation('common')
  const current = (i18n.resolvedLanguage || i18n.language || 'en').split('-')[0]
  const [selected, setSelected] = useState(SUPPORTED_LANGUAGES.some(l => l.code === current) ? current : 'en')

  const choose = (code) => {
    setSelected(code)
    i18n.changeLanguage(code)
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="cz-flow cz-flow-bg fixed inset-0 z-[3000] overflow-y-auto">
        <div className="min-h-full flex items-center justify-center px-5 py-10">
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 28 }}
            className="w-full max-w-md"
          >
            <div className="flex flex-col items-center text-center">
              <motion.div
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 260, damping: 16, delay: 0.05 }}
                className="w-20 h-20 rounded-[24px] bg-white ring-1 ring-black/[0.06] shadow-[0_10px_30px_rgba(0,0,0,0.08)] flex items-center justify-center"
              >
                <img src="/cityzen-mark.png" alt="CityZen" className="w-12 h-12 object-contain" />
              </motion.div>
              <AnimatePresence mode="wait">
                <motion.div key={selected} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
                  <h1 className="mt-6 text-[30px] sm:text-[34px] leading-tight font-semibold tracking-[-0.03em] text-[#1d1d1f]">
                    {t('onboarding.language.title')}
                  </h1>
                  <p className="mt-2 text-[16px] text-[#6e6e73]">{t('onboarding.language.subtitle')}</p>
                </motion.div>
              </AnimatePresence>
            </div>

            <div className="mt-8 rounded-[24px] bg-white ring-1 ring-black/[0.05] shadow-[0_4px_24px_rgba(0,0,0,0.05)] overflow-hidden divide-y divide-black/[0.06]" role="radiogroup">
              {SUPPORTED_LANGUAGES.map(({ code, label }, i) => {
                const active = selected === code
                return (
                  <motion.button
                    key={code}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => choose(code)}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ type: 'spring', stiffness: 300, damping: 28, delay: 0.1 + i * 0.04 }}
                    className={`w-full flex items-center justify-between gap-3 px-5 py-4 text-left transition-colors focus:outline-none focus-visible:bg-[#f5f5f7] ${active ? 'bg-[#0071e3]/[0.05]' : 'hover:bg-[#f9f9fb]'}`}
                  >
                    <span>
                      <span className="block text-[18px] font-semibold text-[#1d1d1f]">{label}</span>
                      {code !== 'en' && <span className="block text-[13px] text-[#86868b] mt-0.5">{ENGLISH_NAMES[code]}</span>}
                    </span>
                    <span className={`w-6 h-6 rounded-[9999px] flex items-center justify-center flex-shrink-0 transition-colors ${active ? 'bg-[#0071e3] text-white' : 'ring-2 ring-black/10'}`}>
                      <AnimatePresence>
                        {active && (
                          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 25 }}>
                            <LuCheck className="w-3.5 h-3.5" strokeWidth={3} />
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </span>
                  </motion.button>
                )
              })}
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => onDone(selected)}
              className="mt-6 w-full h-14 rounded-[9999px] bg-[#0071e3] hover:bg-[#0077ed] text-white text-[17px] font-semibold flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(0,113,227,0.3)]"
            >
              {t('onboarding.language.continue')} <LuArrowRight className="w-5 h-5" />
            </motion.button>
            <p className="mt-3 text-center text-[13px] text-[#86868b]">{t('onboarding.language.later')}</p>
          </motion.div>
        </div>
      </div>
    </MotionConfig>
  )
}
