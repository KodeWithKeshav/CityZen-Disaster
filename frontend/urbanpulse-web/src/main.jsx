import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, useLocation } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import App from './App'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ChatProvider } from './context/ChatContext'
import { TranslationProvider } from './context/TranslationContext'
import { AccessibilityProvider } from './context/AccessibilityContext'
import FloatingChat from './components/FloatingChat'
import { TourProvider } from './components/tour/TourContext'
import './i18n'
import './index.css'

// Only show the floating bubble on authenticated citizen portal pages, not on signup or the full chatbot page
function FloatingChatGate() {
  const location = useLocation()
  const { user } = useAuth()
  const userType = user?.userType || user?.role
  const isCitizenArea =
    location.pathname === '/citizen' || location.pathname.startsWith('/citizen/')
  const isSignupPage = location.pathname === '/citizen/signup'
  const isFullChatPage = location.pathname === '/citizen/chatbot'

  if (userType !== 'citizen' || !isCitizenArea || isSignupPage || isFullChatPage) {
    return null
  }
  return <FloatingChat />
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AccessibilityProvider>
        <AuthProvider>
          <TranslationProvider>
            <TourProvider>
            <ChatProvider>
              <App />
              <FloatingChatGate />
              <Toaster
                position="top-right"
                toastOptions={{
                  duration: 3000,
                  style: {
                    borderRadius: '0px',
                    border: '1px solid #111827',
                    background: '#FFFFFF',
                    color: '#111827',
                    fontFamily: 'Inter, sans-serif',
                    fontSize: '13px',
                    boxShadow: 'none',
                  },
                }}
              />
            </ChatProvider>
            </TourProvider>
          </TranslationProvider>
        </AuthProvider>
      </AccessibilityProvider>
    </BrowserRouter>
  </React.StrictMode>
)
