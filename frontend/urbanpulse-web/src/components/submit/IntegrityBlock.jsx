import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { LuShieldAlert, LuGlobe, LuClock, LuMapPinOff, LuRotateCcw, LuRefreshCw } from 'react-icons/lu'
import { Button } from './ui'

const REASON_META = {
  VPN_DETECTED: { key: 'vpn', Icon: LuGlobe },
  TIMEZONE_MISMATCH: { key: 'timezone', Icon: LuClock },
  LOCATION_TAMPERED: { key: 'tampered', Icon: LuMapPinOff },
}

/**
 * Shown instead of the submit flow when a report can't be verified: VPN or
 * proxy in use, device timezone doesn't match the GPS location, or a
 * browser extension is altering the location.
 */
export default function IntegrityBlock({ reasons, onRetry, checking }) {
  const { t } = useTranslation('complaint')
  const items = (reasons || []).map(r => REASON_META[r]).filter(Boolean)
  const needsReload = (reasons || []).includes('LOCATION_TAMPERED')

  return (
    <motion.div
      initial={{ opacity: 0, y: 16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 300, damping: 28 }}
      className="py-6 sm:py-12"
      role="alert"
    >
      <div className="flex flex-col items-center text-center">
        <motion.div
          className="w-20 h-20 rounded-[26px] bg-[#ff9f0a]/[0.12] text-[#ff9f0a] flex items-center justify-center"
          initial={{ rotate: -8, scale: 0.8 }}
          animate={{ rotate: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 300, damping: 14, delay: 0.1 }}
        >
          <LuShieldAlert className="w-10 h-10" strokeWidth={1.7} />
        </motion.div>
        <h2 className="mt-6 text-[28px] sm:text-[34px] font-semibold tracking-[-0.03em] text-[#1d1d1f]">
          {t('flow.integrity.title')}
        </h2>
        <p className="mt-2 text-[16px] text-[#6e6e73] max-w-md">{t('flow.integrity.subtitle')}</p>
      </div>

      <div className="mt-8 space-y-3">
        {items.map(({ key, Icon }, i) => (
          <motion.div
            key={key}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 26, delay: 0.15 + i * 0.06 }}
            className="flex gap-4 rounded-[22px] bg-white ring-1 ring-black/[0.05] shadow-[0_4px_24px_rgba(0,0,0,0.04)] p-5"
          >
            <span className="w-11 h-11 rounded-[14px] bg-[#f5f5f7] text-[#1d1d1f] flex items-center justify-center flex-shrink-0">
              <Icon className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[17px] font-semibold text-[#1d1d1f]">{t(`flow.integrity.${key}.title`)}</p>
              <p className="mt-1 text-[15px] text-[#6e6e73] leading-snug">{t(`flow.integrity.${key}.body`)}</p>
            </div>
          </motion.div>
        ))}
      </div>

      <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
        <Button variant="blue" icon={LuRotateCcw} loading={checking} onClick={onRetry}>
          {t('flow.integrity.retry')}
        </Button>
        {needsReload && (
          <Button variant="secondary" icon={LuRefreshCw} onClick={() => window.location.reload()}>
            {t('flow.integrity.reload')}
          </Button>
        )}
      </div>
    </motion.div>
  )
}
