import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { HiMap, HiExclamationCircle, HiBell, HiOfficeBuilding, HiArrowRight, HiShieldExclamation } from 'react-icons/hi'
import { makeApiCall, apiClient } from '../../services/api'
import AlertBanner from '../../components/disaster/AlertBanner'
import { getPriorityTierStyle } from '../../utils/disasterPriorityUtils'
import { getHazardLabel } from '../../utils/hazardTypes'

export default function SituationRoomDashboard() {
  const [stats, setStats] = useState(null)
  const [recentIncidents, setRecentIncidents] = useState([])
  const [intelSummary, setIntelSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const navigate = useNavigate()

  useEffect(() => {
    let cancelled = false
    Promise.all([
      makeApiCall(apiClient.disaster.stats),
      makeApiCall(`${apiClient.disaster.incidents}?limit=6`),
      makeApiCall(apiClient.disaster.intelSummary).catch(() => null),
    ])
      .then(([statsRes, incidentsRes, intelRes]) => {
        if (cancelled) return
        if (statsRes?.success) setStats(statsRes)
        else toast.error(statsRes?.message || 'Failed to load dashboard stats')
        if (incidentsRes?.success) setRecentIncidents(incidentsRes.incidents || [])
        if (intelRes?.success) setIntelSummary(intelRes)
      })
      .catch(() => { if (!cancelled) toast.error('Failed to load Situation Room data') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const criticalCount = stats?.byPriorityTier?.CRITICAL || 0
  const highCount = stats?.byPriorityTier?.HIGH || 0

  return (
    <div className="flex flex-col h-full">
      <AlertBanner />
      <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto w-full">
        <div className="mb-6">
          <div className="font-mono text-xs text-neutral-500 uppercase tracking-widest mb-0.5">Post-Disaster Damage Intelligence</div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-neutral-900 uppercase">Situation Room</h1>
        </div>

        {loading ? (
          <div className="font-mono text-xs text-neutral-500 py-10 text-center">Loading Situation Room…</div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mb-6">
              <StatCard label="Total Incidents" value={stats?.totalIncidents ?? '—'} onClick={() => navigate('/admin/disaster/map')} Icon={HiMap} />
              <StatCard label="Critical" value={criticalCount} emphasis onClick={() => navigate('/admin/disaster/priority')} Icon={HiExclamationCircle} />
              <StatCard label="High Priority" value={highCount} onClick={() => navigate('/admin/disaster/priority')} Icon={HiExclamationCircle} />
              <StatCard label="Pending Human Review" value={stats?.pendingHumanReviewCount ?? '—'} onClick={() => navigate('/admin/disaster/priority')} Icon={HiOfficeBuilding} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-6">
              <QuickLink to="/admin/disaster/map" label="Incident Map" desc="Geospatial view & dark-zone overlay" Icon={HiMap} navigate={navigate} />
              <QuickLink to="/admin/disaster/priority" label="Priority Queue" desc="Ranked by the 6-dimension engine" Icon={HiExclamationCircle} navigate={navigate} />
              <QuickLink to="/admin/disaster/intelligence" label="Multi-Hazard Intel" desc={`${intelSummary?.counts?.activeCascades ?? 0} cascades · ${intelSummary?.counts?.darkZones ?? 0} dark zones`} Icon={HiShieldExclamation} navigate={navigate} />
              <QuickLink to="/admin/disaster/alerts" label="Disaster Alerts" desc="Weather, seismic & GDACS feed" Icon={HiBell} navigate={navigate} />
            </div>

            {intelSummary?.counts && (
              <div className="border border-neutral-300 bg-white p-4 mb-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <span className="font-serif font-bold text-xs uppercase text-neutral-900 flex items-center gap-1.5">
                    <HiShieldExclamation className="w-4 h-4 text-rose-800" /> Live Multi-Hazard Risk Signals
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate('/admin/disaster/intelligence')}
                    className="font-mono text-[11px] text-neutral-600 hover:text-black flex items-center gap-1"
                  >
                    Open Intelligence Hub <HiArrowRight className="w-3 h-3" />
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 font-mono text-xs">
                  <div className="border border-neutral-200 p-2.5">
                    <div className="text-[10px] uppercase text-neutral-400">Dark Zones</div>
                    <div className="font-bold text-base">{intelSummary.counts.darkZones}</div>
                  </div>
                  <div className="border border-neutral-200 p-2.5">
                    <div className="text-[10px] uppercase text-neutral-400">Cut-Set Corridors</div>
                    <div className="font-bold text-base">{intelSummary.counts.cutSetCorridors}</div>
                  </div>
                  <div className="border border-neutral-200 p-2.5">
                    <div className="text-[10px] uppercase text-neutral-400">Active Cascades</div>
                    <div className="font-bold text-base">{intelSummary.counts.activeCascades}</div>
                  </div>
                  <div className="border border-neutral-200 p-2.5">
                    <div className="text-[10px] uppercase text-neutral-400">Seismic Collapse</div>
                    <div className="font-bold text-base">{intelSummary.counts.seismicWarnings}</div>
                  </div>
                  <div className="border border-neutral-200 p-2.5">
                    <div className="text-[10px] uppercase text-neutral-400">Slope / Washout</div>
                    <div className="font-bold text-base">{intelSummary.counts.landslideWashoutAlerts}</div>
                  </div>
                </div>
              </div>
            )}

            <div className="border border-neutral-300 bg-white">
              <div className="p-4 sm:p-6 border-b border-neutral-200 flex items-center justify-between">
                <h2 className="font-serif font-bold text-sm uppercase text-neutral-900">Recent Incidents</h2>
                <button onClick={() => navigate('/admin/disaster/priority')} className="text-xs font-mono text-neutral-500 hover:text-neutral-900 flex items-center gap-1">
                  View all <HiArrowRight className="w-3 h-3" />
                </button>
              </div>
              <div className="divide-y divide-neutral-100">
                {recentIncidents.length === 0 && <div className="p-6 text-xs font-mono text-neutral-400">No incidents yet.</div>}
                {recentIncidents.map((incident) => {
                  const tierStyle = getPriorityTierStyle(incident.priority_tier)
                  return (
                    <button
                      key={incident.id}
                      onClick={() => navigate(`/admin/disaster/incidents/${incident.id}`)}
                      className="w-full flex items-center gap-3 p-3 sm:p-4 text-left hover:bg-neutral-50 transition-colors"
                    >
                      <span className={`text-[10px] font-bold uppercase px-2 py-1 border flex-shrink-0 ${tierStyle.badgeClass}`}>{tierStyle.label}</span>
                      <span className="font-serif font-bold text-sm text-neutral-900 flex-1 truncate">{getHazardLabel(incident.hazard_type_code)}</span>
                      <span className="font-mono text-[11px] text-neutral-400 flex-shrink-0">
                        {incident.last_observed_at ? new Date(incident.last_observed_at).toLocaleDateString() : ''}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function StatCard({ label, value, onClick, Icon, emphasis }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left border p-4 transition-colors ${emphasis ? 'border-black bg-neutral-900 text-white hover:bg-neutral-800' : 'border-neutral-300 bg-white hover:border-black'}`}
    >
      <Icon className={`w-4 h-4 mb-2 ${emphasis ? 'text-neutral-300' : 'text-neutral-400'}`} />
      <div className="font-mono text-2xl font-bold">{value}</div>
      <div className={`font-mono text-[10px] uppercase tracking-wider mt-1 ${emphasis ? 'text-neutral-400' : 'text-neutral-500'}`}>{label}</div>
    </button>
  )
}

function QuickLink({ to, label, desc, Icon, navigate }) {
  return (
    <button
      type="button"
      onClick={() => navigate(to)}
      className="text-left border border-neutral-300 bg-white p-4 hover:border-black transition-colors flex items-start gap-3"
    >
      <Icon className="w-5 h-5 text-neutral-900 flex-shrink-0 mt-0.5" />
      <div>
        <div className="font-serif font-bold text-sm text-neutral-900">{label}</div>
        <div className="font-mono text-[11px] text-neutral-500 mt-0.5">{desc}</div>
      </div>
    </button>
  )
}
