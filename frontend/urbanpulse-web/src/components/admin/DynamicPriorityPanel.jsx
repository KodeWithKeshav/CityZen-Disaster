import { useState, useEffect, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { HiClock, HiTrendingUp } from 'react-icons/hi'
import { makeApiCall, apiClient } from '../../services/api'
import { formatLocalizedDateTime } from '../../utils/dateLocale'

const HAZARD_CLASS_LABELS = {
  growing_measurable: 'Growing (photo-measured)',
  growing_time: 'Growing (time-based estimate)',
  chronic: 'Chronic (risk grows with time left unresolved)',
  transient: 'Transient (fades unless re-confirmed)',
}

/**
 * Surfaces the output of services/dynamicPriority/recomputeJob.js: the
 * forecast that replaces a one-time, never-updated priority score, and the
 * band-change timeline (priority_history table) that records every time
 * the neglect-debt scheduler or a new measurement moved this complaint.
 * Renders nothing if the complaint has no `priority_breakdown.dynamic`
 * yet (e.g. it has already left the pre-action queue, or the migration/
 * cron job hasn't run against it) -- additive, never a loading-state
 * blocker for the rest of the page.
 */
export default function DynamicPriorityPanel({ complaintId, breakdown }) {
  const { t, i18n } = useTranslation('admin')
  const [history, setHistory] = useState([])

  const loadHistory = useCallback(async () => {
    try {
      const res = await makeApiCall(apiClient.dynamicPriority.history(complaintId))
      if (res?.success && Array.isArray(res.history)) {
        setHistory(res.history)
      }
    } catch {
      // Non-fatal: the forecast summary below still renders from `breakdown`
      // even if the history table isn't migrated yet.
    }
  }, [complaintId])

  useEffect(() => {
    if (complaintId) loadHistory()
  }, [complaintId, loadHistory])

  const dynamic = breakdown?.dynamic
  if (!dynamic) return null

  const forecastPct = Math.round((dynamic.forecast?.expectedSeverity ?? 0) * 100)
  const daysToCritical = dynamic.forecast?.daysToCritical
  const debtPct = Math.round((dynamic.neglectDebt ?? 0) * 100)
  const isUnboundedAging = dynamic.agingMode === 'unbounded_debt'

  return (
    <div className="border border-neutral-200 bg-white p-4 sm:p-6 space-y-4">
      <div className="flex items-center gap-2 border-b border-neutral-200 pb-3 font-serif font-bold text-sm uppercase text-neutral-900">
        <HiTrendingUp className="w-5 h-5" />
        <span>{t('dynamicPriority.title', 'Predictive Priority Forecast')}</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-xs">
        <div className="border border-neutral-200 p-3 bg-neutral-50">
          <span className="text-[10px] text-neutral-500 uppercase block">
            {t('dynamicPriority.hazardClass', 'Hazard Pattern')}
          </span>
          <span className="font-bold text-neutral-900">
            {HAZARD_CLASS_LABELS[dynamic.hazardClass] || dynamic.hazardClass}
          </span>
        </div>
        <div className="border border-neutral-200 p-3 bg-neutral-50">
          <span className="text-[10px] text-neutral-500 uppercase block">
            {t('dynamicPriority.forecastSeverity', 'Forecast Severity (next few days)')}
          </span>
          <span className="font-bold text-neutral-900">{forecastPct}%</span>
        </div>
        <div className="border border-neutral-200 p-3 bg-neutral-50">
          <span className="text-[10px] text-neutral-500 uppercase block">
            {t('dynamicPriority.daysToCritical', 'Expected to Reach HIGH Severity')}
          </span>
          <span className="font-bold text-neutral-900">
            {daysToCritical != null
              ? t('dynamicPriority.inDays', '~{{days}} day(s)', { days: Math.round(daysToCritical) })
              : t('dynamicPriority.notRising', 'Not currently rising')}
          </span>
        </div>
      </div>

      {debtPct > 0 && (
        <div className="border border-amber-200 bg-amber-50 p-3 font-mono text-xs text-amber-900 flex items-start gap-2">
          <HiClock className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>
            {isUnboundedAging
              ? t(
                  'dynamicPriority.neglectDebtUnbounded',
                  'This complaint has waited {{debtPct}}% of its fairness budget without admin action -- it is guaranteed to reach the top of the queue once this reaches 100%, regardless of newer, higher-scoring complaints.',
                  { debtPct }
                )
              : t(
                  'dynamicPriority.neglectDebtBounded',
                  'This complaint has waited {{debtPct}}% of its aging window without admin action. Waiting alone can raise its score, but only partway toward the top -- it is not guaranteed to reach it on its own.',
                  { debtPct }
                )}
          </span>
        </div>
      )}

      {history.length > 0 && (
        <div>
          <span className="font-mono text-xs uppercase tracking-wider text-neutral-500 block mb-2">
            {t('dynamicPriority.timeline', 'Priority Band Timeline')}
          </span>
          <ul className="space-y-1.5 font-mono text-[11px]">
            {history.map((h) => (
              <li key={h.id} className="border border-neutral-200 p-2 bg-neutral-50 flex flex-wrap items-center gap-2">
                <span className="text-neutral-500">{formatLocalizedDateTime(h.changed_at, i18n.language)}</span>
                <span className="font-bold text-neutral-900 uppercase">
                  {h.old_band || '—'} → {h.new_band}
                </span>
                {h.reason && <span className="text-neutral-500">({h.reason.replace(/_/g, ' ')})</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
