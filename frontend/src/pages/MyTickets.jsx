import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ticketsApi } from '../api/client'
import { StatusBadge, PriorityBadge, PageLoader, EmptyState } from '../components/ui'
import { Ticket, Plus } from 'lucide-react'
import { timeAgo } from '../lib/utils'

export default function MyTicketsPage() {
  const [tickets, setTickets] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    ticketsApi.list({}).then((res) => setTickets(res.data)).finally(() => setLoading(false))
  }, [])

  if (loading) return <PageLoader />

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">My Tickets</h1>
          <p className="text-sm text-gray-500">Track all your support requests</p>
        </div>
        <Link to="/tickets/new" className="btn-primary text-sm flex items-center gap-1.5">
          <Plus className="h-4 w-4" /> New ticket
        </Link>
      </div>

      {tickets.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Ticket}
            title="No tickets yet"
            description="Submit a support ticket or chat with our AI assistant."
            action={
              <div className="flex gap-2">
                <Link to="/tickets/new" className="btn-primary text-sm">Submit ticket</Link>
                <Link to="/chat" className="btn-secondary text-sm">AI Chat</Link>
              </div>
            }
          />
        </div>
      ) : (
        <div className="card divide-y divide-gray-50">
          {tickets.map((ticket) => (
            <Link key={ticket.id} to={`/tickets/${ticket.id}`} className="flex items-center gap-4 px-5 py-4 hover:bg-gray-50 transition-colors">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs text-gray-400 font-mono">#{ticket.id}</span>
                  <p className="text-sm font-medium text-gray-900 truncate">{ticket.title}</p>
                </div>
                {ticket.ai_summary && <p className="text-xs text-purple-600 truncate mb-0.5">AI: {ticket.ai_summary}</p>}
                <p className="text-xs text-gray-400">{timeAgo(ticket.created_at)} · {ticket.message_count} messages</p>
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
