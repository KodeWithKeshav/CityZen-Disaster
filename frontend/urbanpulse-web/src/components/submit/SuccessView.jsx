import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { LuArrowRight, LuPlus } from 'react-icons/lu'
import { Button } from './ui'

const LEVEL_COLORS = {
  critical: '#ff3b30',
  high: '#ff9f0a',
  medium: '#ffcc00',
  low: '#34c759',
  minimal: '#8e8e93',
}

/**
 * Final screen: animated checkmark, then priority level/score for a new
 * report, or a "vote added" message when it merged into an existing one.
 */
export default function SuccessView({ result, onTrack, onAnother }) {
  const { t } = useTranslation('complaint')
  const isVote = result?.kind === 'vote'
  const level = typeof result?.priorityLevel === 'string' ? result.priorityLevel.toLowerCase() : null
  const levelColor = LEVEL_COLORS[level] || '#0071e3'

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 26 }}
      className="flex flex-col items-center text-center py-10 sm:py-16"
    >
      <div className="relative w-28 h-28 mb-8">
        <motion.span
          className="absolute inset-0 rounded-[9999px] bg-[#34c759]"
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.05 }}
        />
        <motion.span
          className="absolute inset-0 rounded-[9999px] bg-[#34c759]/30"
          initial={{ scale: 1, opacity: 0.8 }}
          animate={{ scale: 1.6, opacity: 0 }}
          transition={{ duration: 1.1, delay: 0.35, ease: 'easeOut' }}
        />
        <svg viewBox="0 0 52 52" className="absolute inset-0 w-full h-full">
          <motion.path
            d="M15 27 L23 35 L38 19"
            fill="none"
            stroke="white"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.45, delay: 0.35, ease: [0.65, 0, 0.35, 1] }}
          />
        </svg>
      </div>

      <motion.h2
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.45 }}
        className="text-[32px] sm:text-[40px] font-semibold tracking-[-0.03em] text-[#1d1d1f]"
      >
        {isVote ? t('flow.success.voteTitle') : t('flow.success.title')}
      </motion.h2>
      <motion.p
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.55 }}
        className="mt-3 text-[17px] text-[#6e6e73] max-w-md"
      >
        {isVote ? t('flow.success.voteBody') : t('flow.success.body')}
      </motion.p>

      {!isVote && level && (
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.7, type: 'spring', stiffness: 260, damping: 24 }}
          className="mt-8 inline-flex items-center gap-4 rounded-[22px] bg-white ring-1 ring-black/[0.05] shadow-[0_4px_24px_rgba(0,0,0,0.05)] px-6 py-4"
        >
          <span className="w-3 h-3 rounded-[9999px]" style={{ background: levelColor, boxShadow: `0 0 0 6px ${levelColor}22` }} />
          <div className="text-left">
            <p className="text-[13px] text-[#86868b]">{t('flow.success.priority')}</p>
            <p className="text-[19px] font-semibold text-[#1d1d1f]">{t(`flow.levels.${level}`, { defaultValue: level })}</p>
          </div>
          {typeof result.priorityScore === 'number' && (
            <span className="ml-2 text-[14px] text-[#6e6e73] tabular-nums">{t('flow.success.score', { score: result.priorityScore })}</span>
          )}
        </motion.div>
      )}

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.85 }}
        className="mt-10 flex flex-col sm:flex-row gap-3 w-full sm:w-auto"
      >
        <Button onClick={onTrack}>{t('flow.success.track')} <LuArrowRight className="w-4 h-4" /></Button>
        <Button variant="secondary" icon={LuPlus} onClick={onAnother}>{t('flow.success.another')}</Button>
      </motion.div>
    </motion.div>
  )
}
