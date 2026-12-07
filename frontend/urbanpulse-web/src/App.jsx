import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './context/AuthContext'

import Welcome from './pages/auth/Welcome'
import Login from './pages/auth/Login'
import CitizenSignup from './pages/auth/CitizenSignup'
import AdminSignup from './pages/auth/AdminSignup'

import CitizenLayout from './layouts/CitizenLayout'
import Chatbot from './pages/citizen/Chatbot'
import FeedbackScreen from './pages/citizen/FeedbackScreen'
import Transparency from './pages/citizen/Transparency'
import CitizenSettings from './pages/citizen/Settings'

// Post-Disaster Damage Intelligence redesign -- see src/pages/disaster/*.
// The civic pages these replace (pages/citizen/CitizenDashboard,
// ComplaintFeed, SubmitComplaint, ComplaintMap, PersonalReports,
// ComplaintDetail and pages/admin/*) are left on disk, unimported, for
// reference -- not deleted.
import CitizenDashboard from './pages/disaster/CitizenDashboard'
import IncidentFeed from './pages/disaster/IncidentFeed'
import IncidentMap from './pages/disaster/IncidentMap'
import ReportObservation from './pages/disaster/ReportObservation'
import MyObservations from './pages/disaster/MyObservations'
import CitizenIncidentDetail from './pages/disaster/CitizenIncidentDetail'

import AdminLayout from './layouts/AdminLayout'
import SituationRoomDashboard from './pages/disaster/SituationRoomDashboard'
import IncidentDossier from './pages/disaster/IncidentDossier'
import PriorityQueue from './pages/disaster/PriorityQueue'
import Alerts from './pages/disaster/Alerts'
import FloodIntelligence from './pages/disaster/FloodIntelligence'
import MultiHazardIntel from './pages/disaster/MultiHazardIntel'
import ResponseTeams from './pages/disaster/ResponseTeams'
import CitizenManagement from './pages/admin/CitizenManagement'
import CitizenDetails from './pages/admin/CitizenDetails'
import AdminSettings from './pages/admin/Settings'

const getUserType = (user) => user?.userType || user?.role

function FullScreenLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary-700" />
    </div>
  )
}

function PublicOnly() {
  const { user, loading } = useAuth()

  if (loading) return <FullScreenLoader />
  if (!user) return <Outlet />

  const userType = getUserType(user)
  if (userType === 'admin') return <Navigate to="/admin/dashboard" replace />
  if (userType === 'citizen') return <Navigate to="/citizen/dashboard" replace />
  return <Outlet />
}

function RequireAuth({ allowedType }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) return <FullScreenLoader />
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />

  const userType = getUserType(user)
  if (allowedType && userType !== allowedType) {
    if (userType === 'admin') return <Navigate to="/admin/dashboard" replace />
    if (userType === 'citizen') return <Navigate to="/citizen/dashboard" replace />
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return <Outlet />
}

export default function App() {
  return (
    <Routes>
      <Route element={<PublicOnly />}>
        <Route path="/" element={<Welcome />} />
        <Route path="/login" element={<Login />} />
        <Route path="/citizen/signup" element={<CitizenSignup />} />
        <Route path="/admin/signup" element={<AdminSignup />} />
      </Route>

      <Route element={<RequireAuth allowedType="citizen" />}>
        <Route path="/citizen" element={<CitizenLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="feed" element={<IncidentFeed />} />
          <Route path="dashboard" element={<CitizenDashboard />} />
          <Route path="submit" element={<ReportObservation />} />
          <Route path="map" element={<IncidentMap basePath="/citizen/complaint" dossierLabel="View Report" />} />
          <Route path="reports" element={<MyObservations />} />
          <Route path="complaint/:id" element={<CitizenIncidentDetail />} />
          <Route path="chatbot" element={<Chatbot />} />
          <Route path="feedback" element={<FeedbackScreen />} />
          <Route path="transparency" element={<Transparency />} />
          <Route path="settings" element={<CitizenSettings />} />
        </Route>
      </Route>

      <Route element={<RequireAuth allowedType="admin" />}>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<SituationRoomDashboard />} />
          <Route path="disaster/map" element={<IncidentMap />} />
          <Route path="disaster/incidents/:id" element={<IncidentDossier />} />
          <Route path="disaster/priority" element={<PriorityQueue />} />
          <Route path="disaster/alerts" element={<Alerts />} />
          <Route path="disaster/flood-intel" element={<FloodIntelligence />} />
          <Route path="disaster/intelligence" element={<MultiHazardIntel />} />
          <Route path="disaster/response-teams" element={<ResponseTeams />} />
          <Route path="citizens" element={<CitizenManagement />} />
          <Route path="citizens/:id" element={<CitizenDetails />} />
          <Route path="settings" element={<AdminSettings />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}