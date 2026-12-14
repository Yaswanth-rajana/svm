import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import './styles/globals.css'
import LandingPage from './pages/LandingPage.jsx'
import JobAssistance from './pages/JobAssistance.jsx'
import PrivacyPolicy from './pages/PrivacyPolicy.jsx'
import PaymentSuccess from './pages/PaymentSuccess.jsx'
import PaymentFailed from './pages/PaymentFailed.jsx'
import ClaimCertificate from './pages/ClaimCertificate.jsx'
import MetaPixelRouteTracker from './components/MetaPixelRouteTracker'
import CanonicalManager from './components/CanonicalManager'
import { captureAdAttribution } from './utils/adAttribution'

captureAdAttribution()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <MetaPixelRouteTracker />
      <CanonicalManager />
      <Routes>
        <Route path="/" element={<LandingPage program="it-infrastructure" />} />
        <Route path="/cloud-computing" element={<LandingPage program="cloud-computing" />} />
        <Route path="/devops-engineering" element={<LandingPage program="devops-engineering" />} />
        <Route path="/virtualization-engineering" element={<LandingPage program="virtualization-engineering" />} />
        <Route path="/server-engineering" element={<LandingPage program="server-engineering" />} />
        <Route path="/storage-engineering" element={<LandingPage program="storage-engineering" />} />
        <Route path="/backup-engineering" element={<LandingPage program="backup-engineering" />} />
        <Route path="/job-assistance" element={<JobAssistance />} />
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/payment-success" element={<PaymentSuccess />} />
        <Route path="/payment-failed" element={<PaymentFailed />} />
        <Route path="/claim-certificate" element={<ClaimCertificate />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
