import { useState, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, MotionConfig } from 'framer-motion'
import { LuCamera, LuX, LuMapPin, LuLoaderCircle, LuCheck } from 'react-icons/lu'
import toast from 'react-hot-toast'
import { makeApiCall, apiClient } from '../../services/api'
import { uploadToCloudinary, reverseGeocode, detectLocationTampering, browserTimezone } from '../../components/submit/helpers'
import { HAZARD_TYPES } from '../../utils/hazardTypes'
import EvidenceStateBadge from '../../components/disaster/EvidenceStateBadge'

const BLUE = '#0071e3'

/**
 * Citizen damage-report flow -- the redesign of the civic app's
 * SubmitComplaint (MultiStepSubmitComplaintScreen pattern), simplified to a
 * single page for this pass (reuses the same Cloudinary upload and
 * reverse-geocode helpers unchanged). Posts to POST /api/disaster/
 * observations/submit (see backend/routes/disaster/observations.js).
 */
export default function ReportObservation() {
  const navigate = useNavigate()
  const fileInputRef = useRef(null)
  const [hazardTypeCode, setHazardTypeCode] = useState(null)
  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState(null)
  const [description, setDescription] = useState('')
  const [location, setLocation] = useState(null) // { lat, lng, accuracy, address }
  const [locatingGps, setLocatingGps] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState(null)
  const [lastPosition, setLastPosition] = useState(null)

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setPhotoFile(file)
    setPhotoPreview(URL.createObjectURL(file))
  }

  const acquireLocation = useCallback(() => {
    if (!navigator.geolocation) {
      toast.error('Location services are not available in this browser.')
      return
    }
    setLocatingGps(true)
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        setLastPosition(position)
        const { latitude, longitude, accuracy } = position.coords
        const geo = await reverseGeocode(latitude, longitude)
        setLocation({ lat: latitude, lng: longitude, accuracy, address: geo.address })
        setLocatingGps(false)
      },
      () => {
        toast.error('Could not get your location. Please allow location access and try again.')
        setLocatingGps(false)
      },
      { enableHighAccuracy: true, timeout: 15000 }
    )
  }, [])

  const handleSubmit = async () => {
    if (!hazardTypeCode) return toast.error('Select a damage type.')
    if (!location) return toast.error('Add your location.')
    setSubmitting(true)
    try {
      let imageUrls = []
      if (photoFile) {
        const url = await uploadToCloudinary(photoFile)
        imageUrls = [url]
      }
      const tamperSignals = detectLocationTampering(lastPosition)
      const res = await makeApiCall(apiClient.disaster.submitObservation, {
        method: 'POST',
        body: JSON.stringify({
          hazardTypeCode,
          description: description || null,
          imageUrls,
          latitude: location.lat,
          longitude: location.lng,
          locationAccuracyM: location.accuracy,
          locationAddress: location.address,
          locationPrivacyLevel: 'exact',
          browserTimezone: browserTimezone(),
          tampered: tamperSignals.length > 0,
        }),
      })
      if (res?.success) {
        setResult(res)
      } else {
        toast.error(res?.message || 'Submission failed')
      }
    } catch (err) {
      toast.error(err.message || 'Submission failed')
    } finally {
      setSubmitting(false)
    }
  }

  if (result) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="cz-flow bg-[#f5f5f7] min-h-full flex items-center justify-center p-6">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="max-w-sm w-full bg-white rounded-[24px] p-7 text-center ring-1 ring-black/[0.05] shadow-[0_8px_30px_rgba(0,0,0,0.08)]">
            <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
              <LuCheck className="w-8 h-8 text-emerald-600" />
            </div>
            <h2 className="text-[20px] font-bold text-[#1d1d1f] mb-1">Report Submitted</h2>
            <p className="text-[15px] text-[#6e6e73] mb-4">
              {result.isNewIncident
                ? 'This created a new tracked incident.'
                : 'This corroborates an existing tracked incident -- thank you for confirming it.'}
            </p>
            <div className="flex justify-center mb-5">
              <EvidenceStateBadge state={result.observation?.evidence_state} size="lg" />
            </div>
            {(result.multiHazardIntel?.compoundCascades?.cascades?.length > 0 ||
              result.multiHazardIntel?.landslideWashout?.responderSafetyWarning ||
              result.multiHazardIntel?.seismicRisk?.secondaryCollapseRisk) && (
              <div className="text-left rounded-[14px] border border-rose-200 bg-rose-50 p-3.5 mb-5 space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-rose-900">Immediate Safety Advisory</div>
                {(result.multiHazardIntel?.compoundCascades?.cascades || []).slice(0, 2).map((c, idx) => (
                  <p key={idx} className="text-[12.5px] text-rose-950 leading-snug">
                    <strong>{c.title}:</strong> {c.basis}
                  </p>
                ))}
                {result.multiHazardIntel?.seismicRisk?.secondaryCollapseRisk && (
                  <p className="text-[12.5px] text-rose-950 leading-snug">
                    <strong>Aftershock Collapse Warning:</strong> {result.multiHazardIntel.seismicRisk.basis}
                  </p>
                )}
                {result.multiHazardIntel?.landslideWashout?.responderSafetyWarning && (
                  <p className="text-[12.5px] text-rose-950 leading-snug">
                    <strong>{result.multiHazardIntel.landslideWashout.mode === 'pavement_washout' ? 'Pavement Washout:' : 'Slope Instability:'}</strong> {result.multiHazardIntel.landslideWashout.advisory}
                  </p>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => navigate('/citizen/dashboard')}
              className="w-full h-12 rounded-[14px] text-white text-[16px] font-semibold"
              style={{ background: BLUE }}
            >
              Done
            </button>
          </motion.div>
        </div>
      </MotionConfig>
    )
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="cz-flow bg-[#f5f5f7] min-h-full pb-10">
        <div className="max-w-xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
          <div>
            <h1 className="text-[24px] font-bold text-[#1d1d1f]">Report Damage</h1>
            <p className="text-[15px] text-[#6e6e73] mt-1">Help build a live, verified picture of disaster damage in your area.</p>
          </div>

          {/* Hazard type */}
          <section>
            <h2 className="text-[17px] font-semibold text-[#1d1d1f] mb-3">What are you reporting?</h2>
            <div className="grid grid-cols-2 gap-2.5">
              {HAZARD_TYPES.map(({ code, label, Icon }) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setHazardTypeCode(code)}
                  className={`rounded-[16px] p-3.5 flex flex-col items-start gap-2 text-left ring-1 transition-colors ${
                    hazardTypeCode === code ? 'bg-[#0071e3]/[0.08] ring-[#0071e3]' : 'bg-white ring-black/[0.05] hover:ring-black/[0.15]'
                  }`}
                >
                  <Icon className="w-6 h-6" style={{ color: hazardTypeCode === code ? BLUE : '#6e6e73' }} />
                  <span className="text-[14px] font-medium text-[#1d1d1f] leading-tight">{label}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Photo */}
          <section>
            <h2 className="text-[17px] font-semibold text-[#1d1d1f] mb-3">Photo evidence</h2>
            {photoPreview ? (
              <div className="relative rounded-[16px] overflow-hidden ring-1 ring-black/[0.05]">
                <img src={photoPreview} alt="" className="w-full h-56 object-cover" />
                <button
                  type="button"
                  onClick={() => { setPhotoFile(null); setPhotoPreview(null) }}
                  className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center"
                  aria-label="Remove photo"
                >
                  <LuX className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-32 rounded-[16px] bg-white ring-1 ring-dashed ring-black/[0.15] flex flex-col items-center justify-center gap-2 text-[#6e6e73]"
              >
                <LuCamera className="w-7 h-7" />
                <span className="text-[14px] font-medium">Add a photo</span>
              </button>
            )}
            <input ref={fileInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoChange} />
          </section>

          {/* Description */}
          <section>
            <h2 className="text-[17px] font-semibold text-[#1d1d1f] mb-3">Describe what you see</h2>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Water is knee-deep on the main road, a car is stuck near the bus stop…"
              rows={4}
              className="w-full rounded-[16px] bg-white ring-1 ring-black/[0.05] p-4 text-[15px] text-[#1d1d1f] placeholder:text-[#aeaeb2] focus:outline-none focus:ring-2 focus:ring-[#0071e3]/40 resize-none"
            />
          </section>

          {/* Location */}
          <section>
            <h2 className="text-[17px] font-semibold text-[#1d1d1f] mb-3">Location</h2>
            {location ? (
              <div className="rounded-[16px] bg-white ring-1 ring-black/[0.05] p-4 flex items-start gap-3">
                <LuMapPin className="w-5 h-5 text-[#0071e3] flex-shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="text-[14px] text-[#1d1d1f] truncate">{location.address}</p>
                  <p className="text-[12px] text-[#86868b] mt-0.5">accuracy ±{Math.round(location.accuracy)}m</p>
                </div>
                <button type="button" onClick={acquireLocation} className="text-[13px] font-medium" style={{ color: BLUE }}>Update</button>
              </div>
            ) : (
              <button
                type="button"
                onClick={acquireLocation}
                disabled={locatingGps}
                className="w-full h-14 rounded-[16px] bg-white ring-1 ring-black/[0.05] flex items-center justify-center gap-2 text-[15px] font-medium disabled:opacity-60"
                style={{ color: BLUE }}
              >
                {locatingGps ? <LuLoaderCircle className="w-5 h-5 animate-spin" /> : <LuMapPin className="w-5 h-5" />}
                {locatingGps ? 'Getting your location…' : 'Use my current location'}
              </button>
            )}
          </section>

          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={handleSubmit}
            disabled={submitting || !hazardTypeCode || !location}
            className="w-full h-14 rounded-[18px] text-white text-[17px] font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            style={{ background: BLUE }}
          >
            {submitting ? <LuLoaderCircle className="w-5 h-5 animate-spin" /> : null}
            {submitting ? 'Submitting…' : 'Submit Report'}
          </motion.button>
        </div>
      </div>
    </MotionConfig>
  )
}
