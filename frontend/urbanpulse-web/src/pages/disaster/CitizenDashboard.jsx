import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, MotionConfig } from 'framer-motion'
import { LuPlus, LuMapPinned, LuFileText, LuMessageCircle, LuImage } from 'react-icons/lu'
import { useAuth } from '../../context/AuthContext'
import { makeApiCall, apiClient } from '../../services/api'
import { getHazardMeta } from '../../utils/hazardTypes'
import { getPriorityTierStyle } from '../../utils/disasterPriorityUtils'
import AlertBanner from '../../components/disaster/AlertBanner'

const BLUE = '#0071e3'

/**
 * Citizen Home, redesigned for the disaster use case: one big "Report
 * Damage" button, a live alert banner, three shortcuts, and nearby recent
 * incidents instead of generic civic complaints. Keeps CitizenDashboard's
 * original visual language (rounded white cards, blue accent) unchanged.
 */
export default function CitizenDashboard() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [recent, setRecent] = useState([])
  const [loading, setLoading] = useState(true)
  const [coords, setCoords] = useState(null)

  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => {},
        { timeout: 8000 }
      )
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    makeApiCall(`${apiClient.disaster.incidents}?limit=8`)
      .then((res) => {
        if (cancelled) return
        if (res?.success) setRecent(res.incidents || [])
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const rawName = user?.fullName || user?.full_name || user?.name || ''
  const initial = (rawName || user?.email || 'C').trim().charAt(0).toUpperCase()

  const shortcuts = [
    { icon: LuMapPinned, label: 'Incident Map', to: '/citizen/map' },
    { icon: LuFileText, label: 'My Reports', to: '/citizen/reports' },
    { icon: LuMessageCircle, label: 'Assistant', to: '/citizen/chatbot' },
  ]

  return (
    <MotionConfig reducedMotion="user">
      <div className="cz-flow bg-[#f5f5f7] min-h-full">
        <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 h-16 bg-white border-b border-black/[0.08]" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <div className="flex items-center gap-2.5">
            <img src="/cityzen-mark.png" alt="" className="w-9 h-9 object-contain" />
            <span className="text-[20px] font-bold tracking-[-0.02em] text-[#1d1d1f]">Damage Intel</span>
          </div>
          <button
            type="button"
            onClick={() => navigate('/citizen/settings')}
            className="w-11 h-11 rounded-[9999px] bg-[#0071e3] text-white text-[18px] font-semibold flex items-center justify-center"
          >
            {initial}
          </button>
        </header>

        <AlertBanner latitude={coords?.lat} longitude={coords?.lng} />

        <div className="max-w-4xl mx-auto">
          <section className="bg-white md:bg-transparent px-4 sm:px-6 pt-6 pb-7 md:pt-10">
            <h1 className="text-[24px] sm:text-[28px] font-bold tracking-[-0.02em] text-[#1d1d1f]">Report what you see</h1>
            <p className="text-[15px] text-[#6e6e73] mt-1">Verified, prioritised damage reports help responders reach what matters most, first.</p>
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => navigate('/citizen/submit')}
              className="mt-4 w-full h-16 rounded-[18px] text-white text-[19px] font-semibold flex items-center justify-center gap-2.5 shadow-[0_8px_22px_rgba(0,113,227,0.28)]"
              style={{ background: BLUE }}
            >
              <LuPlus className="w-6 h-6" strokeWidth={2.6} /> Report Damage
            </motion.button>
          </section>

          <section className="px-4 sm:px-6 pt-7">
            <h2 className="text-[22px] font-bold tracking-[-0.01em] text-[#1d1d1f]">Explore</h2>
            <div className="mt-3 grid grid-cols-3 gap-3 sm:gap-4">
              {shortcuts.map(({ icon: Icon, label, to }) => (
                <motion.button
                  key={to}
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => navigate(to)}
                  className="min-h-[124px] sm:min-h-[140px] rounded-[20px] bg-white ring-1 ring-black/[0.05] shadow-[0_2px_10px_rgba(0,0,0,0.04)] flex flex-col items-center justify-center gap-3 px-2 py-4 text-center hover:shadow-[0_6px_20px_rgba(0,0,0,0.08)] transition-shadow"
                >
                  <Icon className="w-11 h-11" style={{ color: BLUE }} strokeWidth={1.8} />
                  <span className="text-[16px] sm:text-[17px] font-medium leading-tight text-[#1d1d1f]">{label}</span>
                </motion.button>
              ))}
            </div>
          </section>

          <section className="pt-8 pb-10">
            <div className="px-4 sm:px-6 flex items-baseline justify-between gap-3">
              <h2 className="text-[22px] font-bold tracking-[-0.01em] text-[#1d1d1f]">Nearby Incidents</h2>
              <button type="button" onClick={() => navigate('/citizen/feed')} className="text-[17px] font-medium hover:underline" style={{ color: BLUE }}>See all</button>
            </div>
            <div className="mt-3 flex gap-3 sm:gap-4 overflow-x-auto no-scrollbar px-4 sm:px-6 pb-1 snap-x snap-mandatory">
              {loading && [0, 1, 2].map((i) => (
                <div key={i} className="snap-start flex-shrink-0 w-[230px] sm:w-[260px] h-[180px] rounded-[20px] bg-white ring-1 ring-black/[0.05] animate-pulse" />
              ))}
              {!loading && recent.length === 0 && <p className="text-[17px] text-[#6e6e73] py-4">No incidents tracked yet.</p>}
              {recent.map((incident) => {
                const meta = getHazardMeta(incident.hazard_type_code)
                const tier = getPriorityTierStyle(incident.priority_tier)
                return (
                  <motion.button
                    key={incident.id}
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onClick={() => navigate(`/citizen/complaint/${incident.id}`)}
                    className="snap-start flex-shrink-0 w-[230px] sm:w-[260px] rounded-[20px] bg-white ring-1 ring-black/[0.05] shadow-[0_2px_10px_rgba(0,0,0,0.04)] overflow-hidden text-left"
                  >
                    <div className="h-[100px] bg-[#e8e8ed] flex items-center justify-center">
                      <meta.Icon className="w-10 h-10 text-[#6e6e73]" />
                    </div>
                    <div className="p-4">
                      <span className={`inline-block text-[10px] font-bold uppercase px-1.5 py-0.5 border ${tier.badgeClass} mb-1.5`}>{tier.label}</span>
                      <p className="text-[16px] font-medium leading-snug text-[#1d1d1f] line-clamp-2">{meta.label}</p>
                    </div>
                  </motion.button>
                )
              })}
            </div>
          </section>
        </div>
      </div>
    </MotionConfig>
  )
}
