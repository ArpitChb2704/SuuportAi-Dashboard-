import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { companiesApi, ticketsApi } from '../api/client'
import { useAuthStore } from '../store/auth'
import { StatusBadge, PriorityBadge, PageLoader } from '../components/ui'
import { timeAgo } from '../lib/utils'
import { Ticket, Users, CheckCircle, Clock, AlertTriangle, Bot, Star } from 'lucide-react'
import { activityApi, csatApi } from '../api/client'

function StatCard({ icon: Icon, label, value, color }) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-gray-500">{label}</p>
          <p className="text-2xl font-semibold text-gray-900 mt-1">{value ?? 0}</p>
        </div>
        <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${color}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const { user } = useAuthStore()
  const [stats, setStats] = useState({})
  const [tickets, setTickets] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [sla, setSla] = useState(null)
  const [csat, setCsat] = useState(null)

  useEffect(() => {
    // If no company_id, stop loading immediately — don't spin forever
    if (!user?.company_id) {
      setLoading(false)
      setError('No company associated with your account.')
      return
    }

    const load = async () => {
      try {
        const [statsRes, ticketsRes, slaRes, csatRes] = await Promise.all([
          companiesApi.stats(user.company_id),
          ticketsApi.list({ company_id: user.company_id, limit: 10 }),
          activityApi.companySLA(user.company_id).catch(() => ({ data: null })),
          csatApi.companyStats(user.company_id).catch(() => ({ data: null })),
        ])
        setStats(statsRes.data || {})
        setTickets(ticketsRes.data || [])
        setSla(slaRes.data)
        setCsat(csatRes.data)
      } catch (err) {
        console.error('Dashboard load error:', err)
        setError(err.response?.data?.detail || 'Failed to load dashboard')
        // Still try to load tickets even if stats fail
        try {
          const ticketsRes = await ticketsApi.list({ company_id: user.company_id, limit: 10 })
          setTickets(ticketsRes.data || [])
        } catch {
          // ignore
        }
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [user])

  if (loading) return <PageLoader />

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-gray-900">Dashboard</h1>
        <p className="text-sm text-gray-500">Welcome back, {user?.full_name}</p>
      </div>

      {error && (
        <div className="mb-4 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
        <StatCard icon={Ticket}        label="Open"        value={stats.open}        color="bg-blue-50 text-blue-600" />
        <StatCard icon={Clock}         label="In progress" value={stats.in_progress} color="bg-purple-50 text-purple-600" />
        <StatCard icon={AlertTriangle} label="Waiting"     value={stats.waiting}     color="bg-yellow-50 text-yellow-600" />
        <StatCard icon={CheckCircle}   label="Resolved"    value={stats.resolved}    color="bg-green-50 text-green-600" />
      </div>

      {/* SLA + CSAT row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">
        {sla && (
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-3">
              <Clock className="h-4 w-4 text-gray-400" />
              <h3 className="text-sm font-medium text-gray-900">SLA Status</h3>
            </div>
            <div className="flex gap-4">
              <div className="flex-1 text-center">
                <p className="text-xl font-semibold text-red-600">{sla.breached || 0}</p>
                <p className="text-xs text-gray-400">Breached</p>
              </div>
              <div className="flex-1 text-center">
                <p className="text-xl font-semibold text-orange-500">{sla.at_risk || 0}</p>
                <p className="text-xs text-gray-400">At risk</p>
              </div>
              <div className="flex-1 text-center">
                <p className="text-xl font-semibold text-green-600">{sla.ok || 0}</p>
                <p className="text-xs text-gray-400">On track</p>
              </div>
            </div>
            {sla.breached_tickets?.length > 0 && (
              <div className="mt-3 space-y-1">
                <p className="text-xs font-medium text-red-600">Overdue:</p>
                {sla.breached_tickets.slice(0, 3).map(t => (
                  <Link key={t.id} to={`/tickets/${t.id}`} className="block text-xs text-gray-600 hover:text-brand-600 truncate">
                    #{t.id} {t.title}
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
        {csat && csat.total > 0 && (
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-3">
              <Star className="h-4 w-4 text-yellow-400" />
              <h3 className="text-sm font-medium text-gray-900">Customer Satisfaction</h3>
            </div>
            <div className="flex items-center gap-3">
              <div>
                <p className="text-3xl font-bold text-gray-900">{csat.average}</p>
                <p className="text-xs text-gray-400">avg out of 5</p>
              </div>
              <div className="flex-1 space-y-1">
                {[5,4,3,2,1].map(s => (
                  <div key={s} className="flex items-center gap-2">
                    <span className="text-xs text-gray-400 w-3">{s}</span>
                    <div className="flex-1 bg-gray-100 rounded-full h-1.5">
                      <div className="bg-yellow-400 h-1.5 rounded-full" style={{width: `${csat.total ? (csat.breakdown[s] / csat.total) * 100 : 0}%`}} />
                    </div>
                    <span className="text-xs text-gray-400 w-4">{csat.breakdown[s] || 0}</span>
                  </div>
                ))}
              </div>
            </div>
            <p className="text-xs text-gray-400 mt-2">{csat.total} ratings total</p>
          </div>
        )}
      </div>

      {/* Recent tickets */}
      <div className="card">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="font-medium text-gray-900">Recent tickets</h2>
          <Link to="/tickets" className="text-sm text-brand-600 hover:underline">View all</Link>
        </div>
        <div className="divide-y divide-gray-50">
          {tickets.length === 0 ? (
            <div className="py-12 text-center text-sm text-gray-400">No tickets yet</div>
          ) : (
            tickets.map((ticket) => (
              <Link
                key={ticket.id}
                to={`/tickets/${ticket.id}`}
                className="flex items-center gap-4 px-5 py-3.5 hover:bg-gray-50 transition-colors"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="text-sm font-medium text-gray-900 truncate">{ticket.title}</p>
                    {ticket.ai_summary && (
                      <span className="text-xs bg-purple-50 text-purple-700 px-1.5 py-0.5 rounded font-medium flex items-center gap-0.5">
                        <Bot className="h-3 w-3" /> AI
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-400">
                    {ticket.customer?.full_name} · {timeAgo(ticket.created_at)}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <PriorityBadge priority={ticket.priority} />
                  <StatusBadge status={ticket.status} />
                </div>
              </Link>
            ))
          )}
        </div>
      </div>
    </div>
  )
}