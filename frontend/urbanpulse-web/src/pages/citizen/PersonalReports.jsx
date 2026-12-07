import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { motion, MotionConfig } from 'framer-motion'
import toast from 'react-hot-toast'
import { LuSearch, LuMapPin, LuChevronRight, LuPlus, LuX, LuFileText } from 'react-icons/lu'
import { makeApiCall, apiClient } from '../../services/api'
import { getCategoryLabel } from '../../utils/priorityUtils'
import { useTranslatedList } from '../../context/TranslationContext'
import { formatLocalizedRelativeTime } from '../../utils/dateLocale'
import { categoryMeta } from '../../components/submit/constants'
import {
  normalizeStatus, statusStyle, reportId, shortId, reportTitle, reportAddress, reportCategory, reportDate,
} from '../../components/simple/reportUi'
import '../../components/submit/submitFlow.css'

const FILTERS = ['all', 'pending', 'in_progress', 'resolved', 'rejected']

/**
 * "My reports": a simple, 311-style list. Search, status tabs and large
 * cards with a coloured status edge, address and how long ago it was sent.
 */
export default function PersonalReports() {
  const { t, i18n } = useTranslation(['citizen', 'common', 'complaint'])
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const navigate = useNavigate()
  const lang = i18n.resolvedLanguage || i18n.language

  useEffect(() => {
    let alive = true
    makeApiCall(apiClient.complaints.personalReports)
      .then(res => {
        if (!alive) return
        if (res.success) {
          const arr = res.data?.complaints || res.complaints || res.data || []
          setReports(Array.isArray(arr) ? arr : [])
        } else {
          toast.error(res.message || t('citizen:personalReports.loadFailed'))
        }
      })
      .catch(() => alive && toast.error(t('citizen:personalReports.loadFailed')))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [])

  const translated = useTranslatedList(reports, ['title', 'complaintTitle', 'location_address'])

  const counts = useMemo(() => {
    const c = { all: reports.length, pending: 0, in_progress: 0, resolved: 0, rejected: 0 }
    reports.forEach(r => { c[normalizeStatus(r.status)] += 1 })
    return c
  }, [reports])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, '')
    return (translated || []).filter(r => {
      if (filter !== 'all' && normalizeStatus(r.status) !== filter) return false
      if (!q) return true
      return [reportTitle(r), reportAddress(r), shortId(r), String(reportId(r))]
        .some(v => String(v || '').toLowerCase().includes(q))
    })
  }, [translated, filter, query])

  return (
    <MotionConfig reducedMotion="user">
      <div className="cz-flow bg-[#f5f5f7] min-h-full">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-6 md:pt-10 pb-10">
          <div className="flex items-center justify-between gap-3">
            <h1 className="hidden md:block text-[32px] font-bold tracking-[-0.02em] text-[#1d1d1f]">{t('citizen:simple.myReports')}</h1>
            <button
              type="button"
              onClick={() => navigate('/citizen/submit')}
              className="hidden sm:inline-flex h-12 px-5 rounded-[9999px] bg-[#0071e3] hover:bg-[#0077ed] text-white text-[17px] font-semibold items-center gap-2
                focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/35"
            >
              <LuPlus className="w-5 h-5" strokeWidth={2.6} /> {t('common:tabs.report')}
            </button>
          </div>

          {/* Search */}
          <label className="mt-5 flex items-center gap-3 h-14 px-4 rounded-[14px] bg-white ring-1 ring-black/[0.08] focus-within:ring-2 focus-within:ring-[#0071e3]">
            <LuSearch className="w-5 h-5 text-[#6e6e73] flex-shrink-0" aria-hidden />
            <span className="sr-only">{t('citizen:simple.searchReports')}</span>
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={t('citizen:simple.searchReports')}
              className="flex-1 min-w-0 bg-transparent text-[17px] text-[#1d1d1f] placeholder:text-[#86868b] outline-none"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label={t('citizen:simple.clear')}
                className="w-8 h-8 rounded-[9999px] bg-[#e8e8ed] text-[#6e6e73] flex items-center justify-center">
                <LuX className="w-4 h-4" />
              </button>
            )}
          </label>

          {/* Status tabs */}
          <div role="tablist" aria-label={t('citizen:simple.filterLabel')}
            className="mt-4 -mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2 overflow-x-auto no-scrollbar">
            {FILTERS.map(f => {
              const active = filter === f
              return (
                <button
                  key={f}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`flex-shrink-0 h-11 px-4 rounded-[9999px] text-[16px] font-medium whitespace-nowrap transition-colors
                    focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/30
                    ${active ? 'bg-[#1d1d1f] text-white' : 'bg-white text-[#1d1d1f] ring-1 ring-black/[0.08] hover:bg-[#e8e8ed]'}`}
                >
                  {t(`citizen:simple.filters.${f}`)}
                  <span className={`ml-1.5 ${active ? 'text-white/70' : 'text-[#86868b]'}`}>{counts[f]}</span>
                </button>
              )
            })}
          </div>

          {/* List */}
          <div className="mt-5 space-y-3">
            {loading && [0, 1, 2].map(i => (
              <div key={i} className="h-[132px] rounded-[16px] bg-white ring-1 ring-black/[0.05] animate-pulse" />
            ))}

            {!loading && visible.length === 0 && (
              <div className="rounded-[20px] bg-white ring-1 ring-black/[0.05] px-6 py-12 text-center">
                <LuFileText className="w-12 h-12 mx-auto text-[#aeaeb2]" strokeWidth={1.6} />
                <p className="mt-4 text-[20px] font-semibold text-[#1d1d1f]">
                  {reports.length === 0 ? t('citizen:simple.emptyTitle') : t('citizen:simple.noMatch')}
                </p>
                {reports.length === 0 && (
                  <>
                    <p className="mt-1 text-[17px] text-[#6e6e73]">{t('citizen:simple.emptyHint')}</p>
                    <button
                      type="button"
                      onClick={() => navigate('/citizen/submit')}
                      className="mt-6 h-14 px-7 rounded-[14px] bg-[#0071e3] text-white text-[18px] font-semibold inline-flex items-center gap-2"
                    >
                      <LuPlus className="w-5 h-5" strokeWidth={2.6} /> {t('common:tabs.report')}
                    </button>
                  </>
                )}
              </div>
            )}

            {!loading && visible.map(r => (
              <ReportCard key={reportId(r)} report={r} lang={lang} t={t} onOpen={() => navigate(`/citizen/complaint/${reportId(r)}`)} />
            ))}
          </div>
        </div>
      </div>
    </MotionConfig>
  )
}

export function ReportCard({ report: r, lang, t, onOpen }) {
  const status = normalizeStatus(r.status)
  const style = statusStyle(r.status)
  const cat = reportCategory(r)
  const meta = categoryMeta(cat)
  const catLabel = meta ? t(`complaint:flow.cat.${cat}`) : cat ? getCategoryLabel(cat, t) : ''
  const address = reportAddress(r)
  const when = formatLocalizedRelativeTime(reportDate(r), '', lang)

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.985 }}
      onClick={onOpen}
      className="w-full text-left rounded-[16px] bg-white ring-1 ring-black/[0.05] shadow-[0_1px_4px_rgba(0,0,0,0.04)] overflow-hidden flex
        hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)] transition-shadow focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/30"
    >
      <span className="w-[5px] flex-shrink-0" style={{ background: style.accent }} aria-hidden />
      <span className="flex-1 min-w-0 px-4 py-4">
        <span className="flex items-start justify-between gap-3">
          <span className="min-w-0 text-[18px] font-semibold leading-snug text-[#1d1d1f] line-clamp-2">
            {reportTitle(r) || t('citizen:simple.untitled')}
          </span>
          <span className="flex-shrink-0 mt-0.5 text-[13px] font-bold uppercase tracking-[0.04em]" style={{ color: style.color }}>
            {t(`citizen:simple.status.${status}`)}
          </span>
        </span>
        {catLabel && <span className="block mt-1 text-[15px] text-[#6e6e73]">{catLabel}</span>}
        <span className="mt-2 flex items-start gap-1.5 text-[16px] text-[#1d1d1f]">
          <LuMapPin className="w-[18px] h-[18px] mt-[3px] flex-shrink-0 text-[#ff3b30]" aria-hidden />
          <span className="line-clamp-2">{address || t('citizen:simple.noAddress')}</span>
        </span>
        <span className="mt-2 flex items-center justify-between gap-3 text-[15px] text-[#6e6e73]">
          <span>{when}</span>
          <span className="flex items-center gap-1">
            <span className="font-mono">#{shortId(r)}</span>
            <LuChevronRight className="w-5 h-5 text-[#aeaeb2]" aria-hidden />
          </span>
        </span>
      </span>
    </motion.button>
  )
}
