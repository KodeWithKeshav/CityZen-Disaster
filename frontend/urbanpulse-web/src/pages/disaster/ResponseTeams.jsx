import { useState, useEffect, useCallback } from 'react'
import toast from 'react-hot-toast'
import { HiPlus, HiPhone, HiMail } from 'react-icons/hi'
import { makeApiCall, apiClient } from '../../services/api'

const AGENCY_TYPES = ['fire', 'medical', 'pwd', 'ndrf', 'police', 'ngo']

export default function ResponseTeams() {
  const [agencies, setAgencies] = useState([])
  const [loading, setLoading] = useState(true)
  const [showAgencyForm, setShowAgencyForm] = useState(false)
  const [agencyForm, setAgencyForm] = useState({ name: '', agencyType: 'fire', contactPhone: '', contactEmail: '' })
  const [responderForm, setResponderForm] = useState({ fullName: '', agencyId: '', designation: '', phone: '', email: '' })
  const [showResponderForm, setShowResponderForm] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await makeApiCall(apiClient.disaster.agencies)
      if (res?.success) setAgencies(res.agencies || [])
      else toast.error(res?.message || 'Failed to load response agencies')
    } catch {
      toast.error('Failed to load response agencies')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const handleCreateAgency = async (e) => {
    e.preventDefault()
    try {
      const res = await makeApiCall(apiClient.disaster.createAgency, { method: 'POST', body: JSON.stringify(agencyForm) })
      if (res?.success) {
        toast.success('Response agency created')
        setShowAgencyForm(false)
        setAgencyForm({ name: '', agencyType: 'fire', contactPhone: '', contactEmail: '' })
        load()
      } else toast.error(res?.message || 'Failed to create agency')
    } catch {
      toast.error('Failed to create agency')
    }
  }

  const handleCreateResponder = async (e) => {
    e.preventDefault()
    try {
      const res = await makeApiCall(apiClient.disaster.createResponder, { method: 'POST', body: JSON.stringify(responderForm) })
      if (res?.success) {
        toast.success('Responder added')
        setShowResponderForm(false)
        setResponderForm({ fullName: '', agencyId: '', designation: '', phone: '', email: '' })
        load()
      } else toast.error(res?.message || 'Failed to add responder')
    } catch {
      toast.error('Failed to add responder')
    }
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div>
          <div className="font-mono text-xs text-neutral-500 uppercase tracking-widest mb-0.5">Field Workforce</div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-neutral-900 uppercase">Response Teams</h1>
          <p className="text-xs text-neutral-600 font-sans mt-0.5">Fire, medical, public-works, NDRF, police and NGO agencies and their responders.</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowAgencyForm((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-black bg-white hover:bg-black hover:text-white text-xs font-mono uppercase tracking-wider font-bold transition-colors"
          >
            <HiPlus className="w-3.5 h-3.5" /> Agency
          </button>
          <button
            type="button"
            onClick={() => setShowResponderForm((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-black bg-white hover:bg-black hover:text-white text-xs font-mono uppercase tracking-wider font-bold transition-colors"
          >
            <HiPlus className="w-3.5 h-3.5" /> Responder
          </button>
        </div>
      </div>

      {showAgencyForm && (
        <form onSubmit={handleCreateAgency} className="border border-neutral-300 bg-neutral-50 p-4 mb-4 grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-xs">
          <input required placeholder="Agency name" value={agencyForm.name} onChange={(e) => setAgencyForm((f) => ({ ...f, name: e.target.value }))} className="border border-neutral-300 px-2 py-1.5 bg-white" />
          <select value={agencyForm.agencyType} onChange={(e) => setAgencyForm((f) => ({ ...f, agencyType: e.target.value }))} className="border border-neutral-300 px-2 py-1.5 bg-white uppercase">
            {AGENCY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <input placeholder="Contact phone" value={agencyForm.contactPhone} onChange={(e) => setAgencyForm((f) => ({ ...f, contactPhone: e.target.value }))} className="border border-neutral-300 px-2 py-1.5 bg-white" />
          <input placeholder="Contact email" value={agencyForm.contactEmail} onChange={(e) => setAgencyForm((f) => ({ ...f, contactEmail: e.target.value }))} className="border border-neutral-300 px-2 py-1.5 bg-white" />
          <button type="submit" className="sm:col-span-2 px-3 py-1.5 bg-neutral-900 text-white uppercase font-bold tracking-wider hover:bg-neutral-800">Create Agency</button>
        </form>
      )}

      {showResponderForm && (
        <form onSubmit={handleCreateResponder} className="border border-neutral-300 bg-neutral-50 p-4 mb-4 grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-xs">
          <input required placeholder="Full name" value={responderForm.fullName} onChange={(e) => setResponderForm((f) => ({ ...f, fullName: e.target.value }))} className="border border-neutral-300 px-2 py-1.5 bg-white" />
          <select value={responderForm.agencyId} onChange={(e) => setResponderForm((f) => ({ ...f, agencyId: e.target.value }))} className="border border-neutral-300 px-2 py-1.5 bg-white">
            <option value="">No agency</option>
            {agencies.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <input placeholder="Designation" value={responderForm.designation} onChange={(e) => setResponderForm((f) => ({ ...f, designation: e.target.value }))} className="border border-neutral-300 px-2 py-1.5 bg-white" />
          <input placeholder="Phone" value={responderForm.phone} onChange={(e) => setResponderForm((f) => ({ ...f, phone: e.target.value }))} className="border border-neutral-300 px-2 py-1.5 bg-white" />
          <button type="submit" className="sm:col-span-2 px-3 py-1.5 bg-neutral-900 text-white uppercase font-bold tracking-wider hover:bg-neutral-800">Add Responder</button>
        </form>
      )}

      {loading ? (
        <div className="font-mono text-xs text-neutral-500 py-10 text-center">Loading response teams…</div>
      ) : agencies.length === 0 ? (
        <div className="font-mono text-xs text-neutral-400 py-10 text-center border border-dashed border-neutral-300">No response agencies yet.</div>
      ) : (
        <div className="space-y-3">
          {agencies.map((agency) => (
            <div key={agency.id} className="border border-neutral-300 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h3 className="font-serif font-bold text-sm text-neutral-900">{agency.name}</h3>
                <span className="font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 border border-neutral-300 bg-neutral-50 text-neutral-700">{agency.agency_type}</span>
              </div>
              <div className="flex flex-wrap gap-4 font-mono text-[11px] text-neutral-500 mb-3">
                {agency.contact_phone && <span className="flex items-center gap-1"><HiPhone className="w-3 h-3" /> {agency.contact_phone}</span>}
                {agency.contact_email && <span className="flex items-center gap-1"><HiMail className="w-3 h-3" /> {agency.contact_email}</span>}
              </div>
              {agency.responders?.length > 0 && (
                <div className="border-t border-neutral-100 pt-2 flex flex-wrap gap-2">
                  {agency.responders.map((r) => (
                    <span key={r.id} className="font-mono text-[11px] text-neutral-600 border border-neutral-200 px-2 py-1 bg-neutral-50">
                      {r.full_name}{r.designation ? ` · ${r.designation}` : ''}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
