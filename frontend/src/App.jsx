import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { useAuthStore } from './store/auth'
import Layout from './components/Layout'

import { LoginPage, RegisterCustomerPage, RegisterCompanyPage } from './pages/Auth'
import DashboardPage from './pages/Dashboard'
import TicketsPage from './pages/Tickets'
import TicketDetailPage from './pages/TicketDetail'
import NewTicketPage from './pages/NewTicket'
import KnowledgeBasePage from './pages/KnowledgeBase'
import ChatPage from './pages/Chat'
import MyTicketsPage from './pages/MyTickets'
import AgentsPage from './pages/Agents'
import ProfilePage from './pages/Profile'
import CannedResponsesPage from './pages/CannedResponses'
import InviteRegisterPage from './pages/InviteRegister'

function ProtectedRoute({ children, requireAgent, requireAdmin }) {
  const { user } = useAuthStore()
  const location = useLocation()

  if (!user) return <Navigate to="/login" state={{ from: location }} replace />
  if (requireAgent && user.role === 'customer') return <Navigate to="/my-tickets" replace />
  if (requireAdmin && user.role !== 'admin') return <Navigate to="/dashboard" replace />
  return <Layout>{children}</Layout>
}

function PublicRoute({ children }) {
  const { user } = useAuthStore()
  if (user) return <Navigate to={user.role === 'customer' ? '/my-tickets' : '/dashboard'} replace />
  return children
}

export default function App() {
  return (
    <BrowserRouter>
      <Toaster position="top-right" toastOptions={{ duration: 3000 }} />
      <Routes>
        {/* Public — no auth needed */}
        <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
        <Route path="/register/customer" element={<PublicRoute><RegisterCustomerPage /></PublicRoute>} />
        <Route path="/register/company" element={<PublicRoute><RegisterCompanyPage /></PublicRoute>} />
        <Route path="/invite/:token" element={<InviteRegisterPage />} />

        {/* Customer routes */}
        <Route path="/my-tickets" element={<ProtectedRoute><MyTicketsPage /></ProtectedRoute>} />
        <Route path="/tickets/new" element={<ProtectedRoute><NewTicketPage /></ProtectedRoute>} />
        <Route path="/tickets/:id" element={<ProtectedRoute><TicketDetailPage /></ProtectedRoute>} />
        <Route path="/chat" element={<ProtectedRoute><ChatPage /></ProtectedRoute>} />

        {/* Agent routes */}
        <Route path="/dashboard" element={<ProtectedRoute requireAgent><DashboardPage /></ProtectedRoute>} />
        <Route path="/tickets" element={<ProtectedRoute requireAgent><TicketsPage /></ProtectedRoute>} />
        <Route path="/knowledge-base" element={<ProtectedRoute requireAgent><KnowledgeBasePage /></ProtectedRoute>} />

        {/* Admin-only routes */}
        <Route path="/agents" element={<ProtectedRoute requireAdmin><AgentsPage /></ProtectedRoute>} />

        {/* Profile — all roles */}
        <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />

        <Route path="/canned" element={<ProtectedRoute requireAgent><CannedResponsesPage /></ProtectedRoute>} />

        {/* Fallback */}
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  )
}