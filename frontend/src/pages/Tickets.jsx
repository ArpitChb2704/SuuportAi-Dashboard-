import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ticketsApi } from '../api/client'
import { useAuthStore } from '../store/auth'
import { StatusBadge, PriorityBadge, PageLoader, EmptyState } from '../components/ui'
import { timeAgo } from '../lib/utils'
import { Ticket, Filter, Search } from 'lucide-react'

const STATUSES = ['', 'open', 'in_progress', 'waiting', 'resolved', 'closed']
const PRIORITIES = ['', 'urgent', 'high', 'medium', 'low']

export default function TicketsPage() {
  const { user } = useAuthStore()
  const [tickets, setTickets] = useState([])
  const [loading, setLoading] = useState(true)
  const [filters, setFilters] = useState({ status: '', priority: '' })
  const [search, setSearch] = useState('')

  const isAgent = user?.role === 'agent' || user?.role === 'admin'

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      try {
        const params = {}
        if (filters.status) params.status = filters.status
        if (filters.priority) params.priority = filters.priority
        if (isAgent && user.company_id) params.company_id = user.company_id
        const res = await ticketsApi.list(params)
        setTickets(res.data)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [filters, user])

  const filtered = search
    ? tickets.filter(t =>
        t.title.toLowerCase().includes(search.toLowerCase()) ||
        t.customer?.full_name?.toLowerCase().includes(search.toLowerCase())
      )
    : tickets

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-gray-900">
          {isAgent ? 'All Tickets' : 'My Tickets'}
        </h1>
        {!isAgent && (
          <Link to="/tickets/new" className="btn-primary text-sm">
            + New ticket
          </Link>
        )}
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-4 flex-wrap">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
          <input
            className="input pl-9"
            placeholder="Search tickets…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="input w-auto"
          value={filters.status}
          onChange={(e) => setFilters({ ...filters, status: e.target.value })}
        >
          <option value="">All statuses</option>
          {STATUSES.slice(1).map(s => (
            <option key={s} value={s}>{s.replace('_', ' ')}</option>
          ))}
        </select>
        <select
          className="input w-auto"
          value={filters.priority}
          onChange={(e) => setFilters({ ...filters, priority: e.target.value })}
        >
          <option value="">All priorities</option>
          {PRIORITIES.slice(1).map(p => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <PageLoader />
      ) : filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Ticket}
            title="No tickets found"
            description={isAgent ? 'No tickets match your filters.' : 'You have not submitted any tickets yet.'}
            action={!isAgent && <Link to="/tickets/new" className="btn-primary text-sm">Submit a ticket</Link>}
          />
        </div>
      ) : (
        <div className="card divide-y divide-gray-50">
          {filtered.map((ticket) => (
            <Link
              key={ticket.id}
              to={`/tickets/${ticket.id}`}
              className="flex items-center gap-4 px-5 py-4 hover:bg-gray-50 transition-colors"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs text-gray-400 font-mono">#{ticket.id}</span>
                  <p className="text-sm font-medium text-gray-900 truncate">{ticket.title}</p>
                  {ticket.ai_summary && (
                    <span className="text-xs bg-purple-50 text-purple-700 px-1.5 py-0.5 rounded font-medium flex-shrink-0">AI</span>
                  )}
                </div>
                {isAgent && (
                  <p className="text-xs text-gray-400">
                    {ticket.customer?.full_name} · {ticket.message_count} messages
                  </p>
                )}
                {ticket.ai_summary && (
                  <p className="text-xs text-gray-500 truncate mt-0.5">{ticket.ai_summary}</p>
                )}
                <p className="text-xs text-gray-400 mt-0.5">{timeAgo(ticket.created_at)}</p>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <PriorityBadge priority={ticket.priority} />
                <StatusBadge status={ticket.status} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
