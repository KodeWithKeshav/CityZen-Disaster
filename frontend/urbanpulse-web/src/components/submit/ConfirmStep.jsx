import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { LuLocateFixed, LuLoaderCircle, LuMapPin, LuImage, LuPencil, LuShieldCheck, LuTriangleAlert, LuCheck, LuChevronDown, LuScanLine } from 'react-icons/lu'
import { CATEGORIES, categoryMeta, spring } from './constants'
import { Button, StepHeading, Toggle } from './ui'
import LocationMap from './LocationMap'

// GPS fixes worse than this are usually Wi-Fi/IP estimates (e.g. desktops).
const APPROXIMATE_ACCURACY_M = 150

/**
 * Step 3: the location comes only from the device's GPS (the pin cannot be
 * moved, so reports can't be placed somewhere the citizen isn't), plus the
 * privacy switch and a compact summary, then send.
 */
export default function ConfirmStep({ form, location, onLocate, onHideExactChange, onCategoryChange, goToStep }) {
  const { t } = useTranslation('complaint')
  const hasFix = location.lat != null && location.lng != null
  const meta = categoryMeta(form.category)
  const approximate = hasFix && typeof location.accuracy === 'number' && location.accuracy > APPROXIMATE_ACCURACY_M

  return (
    <div>
      <StepHeading title={t('flow.confirm.heading')} hint={t('flow.confirm.hint')} />

      {/* Map (read-only, pinned to the GPS fix) */}
      <div data-tour="submit-map" className="relative rounded-[28px] overflow-hidden ring-1 ring-black/[0.06] shadow-[0_8px_30px_rgba(0,0,0,0.06)] h-[280px] sm:h-[320px] bg-[#f5f5f7]">
        <LocationMap lat={location.lat} lng={location.lng} accuracy={location.accuracy} />

        <button
          type="button"
          onClick={onLocate}
          aria-label={t('flow.confirm.locate')}
          className="absolute z-[500] top-3 right-3 h-10 pl-3 pr-4 rounded-[9999px] bg-white/90 backdrop-blur-md shadow-[0_2px_10px_rgba(0,0,0,0.15)]
            flex items-center gap-2 text-[14px] font-medium text-[#0066cc] hover:bg-white active:scale-95 transition"
        >
          {location.status === 'locating' ? <LuLoaderCircle className="w-4 h-4 animate-spin" /> : <LuLocateFixed className="w-4 h-4" />}
          <span className="hidden sm:inline">{t('flow.confirm.locate')}</span>
        </button>

        <AnimatePresence>
          {hasFix && typeof location.accuracy === 'number' && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="absolute z-[500] bottom-3 left-3 px-3 py-1.5 rounded-[9999px] bg-black/60 backdrop-blur-md text-white text-[12px] whitespace-nowrap pointer-events-none flex items-center gap-1.5"
            >
              <LuShieldCheck className="w-3.5 h-3.5" />
              {t('flow.confirm.accuracy', { meters: Math.round(location.accuracy) })}
            </motion.div>
          )}
        </AnimatePresence>

        {!hasFix && (
          <div className="absolute inset-0 z-[500] flex items-center justify-center p-6 bg-white/40 backdrop-blur-[2px]">
            {location.status === 'denied' ? (
              <div className="max-w-sm text-center rounded-[22px] bg-white/95 px-5 py-5 shadow-[0_8px_30px_rgba(0,0,0,0.12)]">
                <LuMapPin className="w-7 h-7 mx-auto text-[#ff3b30]" />
                <p className="mt-2 text-[15px] text-[#1d1d1f] leading-snug">{t('flow.confirm.locationDenied')}</p>
                <Button variant="blue" icon={LuLocateFixed} className="mt-4 h-10 text-[14px]" onClick={onLocate}>
                  {t('flow.confirm.retry')}
                </Button>
              </div>
            ) : (
              <div className="px-4 py-2 rounded-[9999px] bg-white/90 backdrop-blur text-[14px] text-[#1d1d1f] shadow flex items-center gap-2">
                <LuLoaderCircle className="w-4 h-4 animate-spin" />
                {t('flow.confirm.locating')}
              </div>
            )}
          </div>
        )}
      </div>

      <AnimatePresence>
        {approximate && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={spring}
            className="overflow-hidden"
          >
            <div className="mt-4 flex gap-3 rounded-[18px] bg-[#fff8eb] ring-1 ring-[#ff9f0a]/25 px-4 py-3">
              <LuTriangleAlert className="w-5 h-5 text-[#ff9f0a] flex-shrink-0 mt-0.5" />
              <p className="text-[14px] text-[#1d1d1f] leading-snug">{t('flow.confirm.approximate')}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Address */}
      <div className="mt-4 flex items-start gap-3 px-1">
        <LuMapPin className="w-5 h-5 text-[#ff3b30] flex-shrink-0 mt-0.5" />
        <p className="text-[15px] text-[#1d1d1f] leading-snug min-h-[22px]">
          {location.geocoding ? <span className="text-[#86868b]">{t('flow.confirm.locating')}</span>
            : location.address || <span className="text-[#86868b]">{t('flow.confirm.needLocation')}</span>}
        </p>
      </div>

      {/* Privacy + summary */}
      <div className="mt-5 rounded-[24px] bg-white ring-1 ring-black/[0.05] divide-y divide-black/[0.06]">
        <div className="px-5 py-4">
          <Toggle
            checked={form.hideExact}
            onChange={onHideExactChange}
            label={t('flow.confirm.hideExact')}
            description={t('flow.confirm.hideExactDesc')}
          />
        </div>

        <IssueTypeRow form={form} onChange={onCategoryChange} t={t} />

        <SummaryRow label={t('flow.confirm.description')} onEdit={() => goToStep(1)} editLabel={t('flow.confirm.edit')}>
          <p className="text-[15px] text-[#1d1d1f] leading-snug line-clamp-3 whitespace-pre-line">{form.description}</p>
        </SummaryRow>
      </div>
    </div>
  )
}

function SummaryRow({ label, onEdit, editLabel, children }) {
  return (
    <motion.div layout transition={spring} className="px-5 py-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[13px] font-medium text-[#86868b]">{label}</span>
        <button type="button" onClick={onEdit} className="inline-flex items-center gap-1 text-[14px] text-[#0066cc] hover:underline">
          <LuPencil className="w-3.5 h-3.5" /> {editLabel}
        </button>
      </div>
      {children}
    </motion.div>
  )
}

/**
 * Shows the issue type detected from the photo, with an inline picker to
 * change it. Without a photo the picker starts open so one can be chosen.
 */
function IssueTypeRow({ form, onChange, t }) {
  const [open, setOpen] = useState(!form.category)
  const meta = categoryMeta(form.category)
  const detectedKeys = (form.photo.detections || []).map(d => d.class)
  const fromPhoto = !!form.photo.imageUrl && form.category === form.photo.primaryClass
  const mismatch = !!form.photo.imageUrl && !!form.category && !detectedKeys.includes(form.category)

  return (
    <motion.div layout transition={spring} className="px-5 py-4" data-tour="submit-category">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[13px] font-medium text-[#86868b]">{t('flow.confirm.issue')}</span>
        {form.category && (
          <button type="button" onClick={() => setOpen(o => !o)} className="inline-flex items-center gap-1 text-[14px] text-[#0066cc] hover:underline">
            {t('flow.confirm.change')}
            <motion.span animate={{ rotate: open ? 180 : 0 }} transition={spring}><LuChevronDown className="w-4 h-4" /></motion.span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-3">
        {form.photo.previewUrl ? (
          <img src={form.photo.previewUrl} alt="" className="w-12 h-12 rounded-[12px] object-cover" />
        ) : (
          <span className="w-12 h-12 rounded-[12px] bg-[#f5f5f7] flex items-center justify-center text-[#aeaeb2]" title={t('flow.confirm.noPhoto')}>
            <LuImage className="w-5 h-5" />
          </span>
        )}
        <div className="min-w-0">
          {form.category ? (
            <motion.p key={form.category} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-2 text-[17px] font-semibold text-[#1d1d1f]">
              {meta && <meta.Icon className="w-[18px] h-[18px]" style={{ color: meta.tint }} />}
              {t(`flow.cat.${form.category}`)}
            </motion.p>
          ) : (
            <p className="text-[15px] font-medium text-[#ff9f0a]">{t('flow.confirm.chooseIssue')}</p>
          )}
          {fromPhoto && (
            <p className="mt-0.5 text-[13px] text-[#86868b] flex items-center gap-1">
              <LuScanLine className="w-3.5 h-3.5" /> {t('flow.confirm.detected')}
            </p>
          )}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="picker"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={spring}
            className="overflow-hidden"
          >
            <div className="pt-4 grid grid-cols-2 sm:grid-cols-3 gap-2">
              {CATEGORIES.map(({ key, Icon, tint }, i) => {
                const selected = form.category === key
                return (
                  <motion.button
                    key={key}
                    type="button"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...spring, delay: i * 0.025 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => { onChange(key); setOpen(false) }}
                    className={`relative flex items-center gap-2.5 rounded-[16px] px-3 py-2.5 text-left transition-shadow focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/30 ${
                      selected ? 'bg-[#0071e3]/[0.08] ring-2 ring-[#0071e3]' : 'bg-[#f5f5f7] hover:bg-[#ececf0]'}`}
                  >
                    <span className="w-8 h-8 rounded-[10px] flex items-center justify-center flex-shrink-0" style={{ background: `${tint}22`, color: tint }}>
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="text-[14px] font-medium text-[#1d1d1f] leading-tight">{t(`flow.cat.${key}`)}</span>
                    {selected && <LuCheck className="absolute top-2 right-2 w-3.5 h-3.5 text-[#0071e3]" strokeWidth={3} />}
                  </motion.button>
                )
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {mismatch && (
          <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            className="mt-3 flex gap-2 text-[13px] text-[#b25000] leading-snug overflow-hidden">
            <LuTriangleAlert className="w-4 h-4 flex-shrink-0 mt-px" /> {t('flow.confirm.mismatchNote')}
          </motion.p>
        )}
      </AnimatePresence>
    </motion.div>
  )
}
