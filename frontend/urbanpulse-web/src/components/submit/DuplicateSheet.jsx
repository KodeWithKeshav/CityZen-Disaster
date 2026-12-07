import { motion, AnimatePresence } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { LuUsers, LuThumbsUp, LuMapPin } from 'react-icons/lu'
import { categoryMeta } from './constants'
import { Button } from './ui'

/**
 * Bottom sheet shown when the same issue was already reported within 40 m:
 * the citizen can add their vote instead of filing a duplicate.
 */
export default function DuplicateSheet({ duplicate, onVote, onDismiss, voting }) {
  const { t } = useTranslation('complaint')
  const open = !!duplicate
  const c = duplicate?.complaint
  const meta = c ? categoryMeta(c.category) : null

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center" initial={{ opacity: 1 }} exit={{ opacity: 1 }}>
          <motion.div
            className="absolute inset-0 bg-black/30 backdrop-blur-[6px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={voting ? undefined : onDismiss}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="dup-title"
            className="relative w-full sm:max-w-md bg-white rounded-t-[32px] sm:rounded-[32px] p-6 pb-8 sm:pb-6 shadow-[0_-10px_60px_rgba(0,0,0,0.2)]"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 340, damping: 34 }}
            drag={voting ? false : 'y'}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => { if (info.offset.y > 120) onDismiss() }}
          >
            <div className="w-10 h-1.5 rounded-[9999px] bg-black/10 mx-auto mb-5 sm:hidden" />
            <div className="w-14 h-14 rounded-[18px] bg-[#0071e3]/10 text-[#0071e3] flex items-center justify-center mb-4">
              <LuUsers className="w-7 h-7" />
            </div>
            <h3 id="dup-title" className="text-[24px] font-semibold tracking-[-0.02em] text-[#1d1d1f]">{t('flow.duplicate.title')}</h3>
            <p className="mt-2 text-[15px] text-[#6e6e73] leading-snug">
              {t('flow.duplicate.body', { distance: duplicate.distanceMeters })}
            </p>

            <div className="mt-5 flex items-center gap-3 rounded-[20px] bg-[#f5f5f7] p-3">
              {c.imageUrl ? (
                <img src={c.imageUrl} alt="" className="w-16 h-16 rounded-[14px] object-cover flex-shrink-0" />
              ) : (
                <span className="w-16 h-16 rounded-[14px] bg-white flex items-center justify-center flex-shrink-0" style={{ color: meta?.tint }}>
                  {meta ? <meta.Icon className="w-7 h-7" /> : <LuMapPin className="w-7 h-7" />}
                </span>
              )}
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-[#1d1d1f] line-clamp-2">{c.title}</p>
                <p className="mt-1 text-[13px] text-[#6e6e73] flex items-center gap-1">
                  <LuThumbsUp className="w-3.5 h-3.5" /> {t('flow.duplicate.votes', { count: c.voteCount || 0 })}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2">
              <Button variant="blue" icon={LuThumbsUp} loading={voting} onClick={onVote}>{t('flow.duplicate.addVote')}</Button>
              <Button variant="ghost" disabled={voting} onClick={onDismiss}>{t('flow.duplicate.different')}</Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
