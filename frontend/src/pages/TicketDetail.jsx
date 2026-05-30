import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ticketsApi, aiApi, companiesApi } from '../api/client'
import { useAuthStore } from '../store/auth'
import { StatusBadge, PriorityBadge, Spinner, Select } from '../components/ui'
import { timeAgo } from '../lib/utils'
import {
  Send, RefreshCw, Sparkles, Lock, User, Bot,
  UserCheck, AlertTriangle, ArrowRightLeft, RotateCcw
} from 'lucide-react'
import toast from 'react-hot-toast'

// ── AI / Human mode banner ────────────────────────────────────────────────────
function ModeBanner({ ticket, onTransfer, onReactivate, isAgent, transferring }) {
  if (ticket.mode === 'human') {
    return (
      <div className="mx-6 mb-3 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-7 w-7 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
            <UserCheck className="h-4 w-4 text-blue-600" />
          </div>
          <div>
            <p className="text-sm font-medium text-blue-900">Human agent mode</p>
            <p className="text-xs text-blue-600">
              {ticket.transferred_at
                ? `Transferred ${timeAgo(ticket.transferred_at)}`
                : 'AI assistance disabled — agent is handling this ticket'}
            </p>
          </div>
        </div>
        {isAgent && (
          <button
            onClick={onReactivate}
            className="flex items-center gap-1.5 text-xs text-blue-700 bg-blue-100 hover:bg-blue-200 px-3 py-1.5 rounded-lg transition-colors flex-shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Re-enable AI
          </button>
        )}
      </div>
    )
  }

  // AI mode banner — only show when explicitly in AI mode (not for null/undefined)
  if (!isAgent && ticket.mode === 'ai') {
    return (
      <div className="mx-6 mb-3 rounded-xl border border-purple-100 bg-purple-50 px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-7 w-7 rounded-full bg-purple-100 flex items-center justify-center flex-shrink-0">
            <Bot className="h-4 w-4 text-purple-600" />
          </div>
          <div>
            <p className="text-sm font-medium text-purple-900">AI is handling your ticket</p>
            <p className="text-xs text-purple-600">
              Our AI assistant is reviewing your issue. Want a human instead?
            </p>
          </div>
        </div>
        <button
          onClick={onTransfer}
          disabled={transferring}
          className="flex items-center gap-1.5 text-xs text-purple-700 bg-purple-100 hover:bg-purple-200 px-3 py-1.5 rounded-lg transition-colors flex-shrink-0 disabled:opacity-50"
        >
          {transferring
            ? <Spinner />
            : <><ArrowRightLeft className="h-3.5 w-3.5" /> Transfer to human</>
          }
        </button>
      </div>
    )
  }

  return null
}

// ── Message bubble ────────────────────────────────────────────────────────────
function MessageBubble({ message, currentUserId }) {
  const isOwn = message.sender?.id === currentUserId
  const isAI = message.is_ai_generated || !message.sender
  const isInternal = message.is_internal
  const isSystem = isAI && !message.sender

  // System messages (transfer notices etc) — centered pill
  if (isAI && !message.sender) {
    return (
      <div className="flex justify-center my-2">
        <span className="text-xs text-gray-400 bg-gray-100 rounded-full px-3 py-1 flex items-center gap-1">
          <UserCheck className="h-3 w-3" />
          {message.content}
        </span>
      </div>
    )
  }

  return (
    <div className={`flex gap-3 ${isOwn ? 'flex-row-reverse' : ''}`}>
      <div className={`h-8 w-8 rounded-full flex items-center justify-center flex-shrink-0 ${
        isAI ? 'bg-purple-100' : isOwn ? 'bg-brand-100' : 'bg-gray-100'
      }`}>
        {isAI
          ? <Bot className="h-4 w-4 text-purple-600" />
          : <span className="text-xs font-semibold text-gray-600">
              {message.sender?.full_name?.charAt(0)?.toUpperCase() || '?'}
            </span>
        }
      </div>

      <div className={`max-w-[70%] flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}>
        <div className="flex items-center gap-2 mb-1 flex-wrap">
          <span className="text-xs text-gray-500">
            {isAI ? 'AI Assistant' : message.sender?.full_name}
          </span>
          {isInternal && (
            <span className="flex items-center gap-0.5 text-xs bg-yellow-50 text-yellow-700 px-1.5 py-0.5 rounded">
              <Lock className="h-3 w-3" /> Internal
            </span>
          )}
          {isAI && (
            <span className="text-xs bg-purple-50 text-purple-700 px-1.5 py-0.5 rounded">AI</span>
          )}
          <span className="text-xs text-gray-400">{timeAgo(message.created_at)}</span>
        </div>
        <div className={`rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
          isInternal
            ? 'bg-yellow-50 border border-yellow-200 text-yellow-900'
            : isAI
            ? 'bg-purple-50 text-purple-900'
            : isOwn
            ? 'bg-brand-600 text-white'
            : 'bg-white border border-gray-100 text-gray-900'
        }`}>
          {message.content}
        </div>
      </div>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function TicketDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const [ticket, setTicket] = useState(null)
  const [loading, setLoading] = useState(true)
  const [reply, setReply] = useState('')
  const [isInternal, setIsInternal] = useState(false)
  const [sending, setSending] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [transferring, setTransferring] = useState(false)
  const [retryingAI, setRetryingAI] = useState(false)
  const [agents, setAgents] = useState([])
  const messagesEndRef = useRef(null)
  const isAgent = user?.role === 'agent' || user?.role === 'admin'

  const loadTicket = async () => {
    try {
      const res = await ticketsApi.get(id)
      setTicket(res.data)
    } catch {
      toast.error('Ticket not found')
      navigate(-1)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadTicket()
    if (isAgent && user.company_id) {
      companiesApi.agents(user.company_id).then((res) => setAgents(res.data))
    }
  }, [id])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [ticket?.messages])

  const sendReply = async (e) => {
    e.preventDefault()
    if (!reply.trim()) return
    setSending(true)
    try {
      await ticketsApi.addMessage(id, { content: reply, is_internal: isInternal })
      setReply('')
      await loadTicket()
      toast.success(isInternal ? 'Note added' : 'Reply sent')
    } catch {
      toast.error('Failed to send reply')
    } finally {
      setSending(false)
    }
  }

  const useAiReply = () => {
    if (ticket?.ai_suggested_reply) setReply(ticket.ai_suggested_reply)
  }

  const regenerateAiReply = async () => {
    setRegenerating(true)
    try {
      const res = await aiApi.regenerateReply(id)
      setTicket({ ...ticket, ai_suggested_reply: res.data.suggested_reply })
      toast.success('AI reply regenerated')
    } catch {
      toast.error('Failed to regenerate')
    } finally {
      setRegenerating(false)
    }
  }

  const handleTransferToHuman = async () => {
    setTransferring(true)
    try {
      await ticketsApi.transferToHuman(id)
      await loadTicket()
      toast.success('Transferred to human support agent')
    } catch {
      toast.error('Transfer failed')
    } finally {
      setTransferring(false)
    }
  }

  const handleReactivateAI = async () => {
    try {
      await ticketsApi.reactivateAI(id)
      await loadTicket()
      toast.success('AI assistance re-enabled')
    } catch {
      toast.error('Failed to reactivate AI')
    }
  }

  const handleRetryAI = async () => {
    setRetryingAI(true)
    try {
      await ticketsApi.retryAI(id)
      toast.success('AI is processing your ticket — reply will appear shortly')
      // Poll once after 4 seconds to refresh messages
      setTimeout(() => loadTicket(), 4000)
    } catch {
      toast.error('Failed to trigger AI')
    } finally {
      setRetryingAI(false)
    }
  }

  const updateStatus = async (status) => {
    try {
      await ticketsApi.update(id, { status })
      setTicket({ ...ticket, status })
      toast.success('Status updated')
    } catch {
      toast.error('Failed to update status')
    }
  }

  const assignAgent = async (agentId) => {
    try {
      await ticketsApi.update(id, { assigned_to_id: agentId ? parseInt(agentId) : null })
      await loadTicket()
      toast.success('Ticket assigned')
    } catch {
      toast.error('Failed to assign ticket')
    }
  }

  if (loading) return <div className="p-6"><Spinner /></div>
  if (!ticket) return null

  const isHumanMode = ticket.mode === 'human'  // null/undefined = legacy ticket = ai mode

  return (
    <div className="flex h-full">
      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-100 bg-white">
          <div className="flex items-start gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className="text-xs text-gray-400 font-mono">#{ticket.id}</span>
                <h1 className="text-base font-semibold text-gray-900 truncate">{ticket.title}</h1>
                {/* Mode indicator */}
                <span className={`badge text-xs flex items-center gap-1 ${
                  isHumanMode
                    ? 'bg-blue-100 text-blue-700'
                    : 'bg-purple-100 text-purple-700'
                }`}>
                  {isHumanMode
                    ? <><UserCheck className="h-3 w-3" /> Human</>
                    : <><Bot className="h-3 w-3" /> AI</>
                  }
                </span>
              </div>
              {ticket.ai_summary && (
                <p className="text-xs text-purple-700 bg-purple-50 rounded px-2 py-1 inline-block">
                  <Sparkles className="h-3 w-3 inline mr-1" />
                  {ticket.ai_summary}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <PriorityBadge priority={ticket.priority} />
              <StatusBadge status={ticket.status} />
            </div>
          </div>
        </div>

        {/* Messages — internal notes hidden from customers */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4 bg-gray-50">
          {ticket.messages?.filter(msg => isAgent || !msg.is_internal).map((msg) => (
            <MessageBubble key={msg.id} message={msg} currentUserId={user?.id} />
          ))}
          <div ref={messagesEndRef} />
        </div>

        {/* No AI reply yet — show retry prompt */}
        {ticket.mode === 'ai' && !ticket.messages?.some(m => m.is_ai_generated && !m.is_internal) && !isAgent && (
          <div className="mx-6 mb-3 rounded-xl border border-amber-100 bg-amber-50 px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-600 flex-shrink-0" />
              <p className="text-sm text-amber-800">AI is analyzing your ticket and will reply shortly.</p>
            </div>
            <button
              onClick={handleRetryAI}
              disabled={retryingAI}
              className="flex items-center gap-1.5 text-xs text-amber-700 bg-amber-100 hover:bg-amber-200 px-3 py-1.5 rounded-lg transition-colors flex-shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${retryingAI ? 'animate-spin' : ''}`} />
              {retryingAI ? 'Processing…' : 'Retry AI'}
            </button>
          </div>
        )}

        {/* Mode banner */}
        <ModeBanner
          ticket={ticket}
          onTransfer={handleTransferToHuman}
          onReactivate={handleReactivateAI}
          isAgent={isAgent}
          transferring={transferring}
        />

        {/* AI suggested reply — only for agents, only in AI mode */}
        {isAgent && !isHumanMode && ticket.ai_suggested_reply && (
          <div className="mx-6 mb-3 rounded-xl bg-purple-50 border border-purple-100 p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-purple-700 flex items-center gap-1">
                <Sparkles className="h-3 w-3" /> AI suggested reply
              </span>
              <div className="flex gap-2">
                <button
                  onClick={regenerateAiReply}
                  disabled={regenerating}
                  className="text-xs text-purple-600 hover:text-purple-800 flex items-center gap-1"
                >
                  <RefreshCw className={`h-3 w-3 ${regenerating ? 'animate-spin' : ''}`} />
                  Regenerate
                </button>
                <button
                  onClick={useAiReply}
                  className="text-xs bg-purple-600 text-white px-2 py-1 rounded hover:bg-purple-700"
                >
                  Use this
                </button>
              </div>
            </div>
            <p className="text-xs text-purple-800 leading-relaxed">{ticket.ai_suggested_reply}</p>
          </div>
        )}

        {/* Transfer notice for agents when ticket is in human mode */}
        {isAgent && isHumanMode && (
          <div className="mx-6 mb-3 rounded-xl bg-blue-50 border border-blue-100 p-3 flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-blue-600 flex-shrink-0" />
            <p className="text-xs text-blue-700">
              Customer requested human support. AI auto-replies are disabled — you have full control.
            </p>
          </div>
        )}

        {/* Reply box */}
        <div className="px-6 pb-4">
          <form onSubmit={sendReply} className="card p-3">
            {isAgent && (
              <div className="flex items-center gap-3 mb-2 pb-2 border-b border-gray-100">
                <label className="flex items-center gap-1.5 text-xs text-gray-500 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isInternal}
                    onChange={(e) => setIsInternal(e.target.checked)}
                    className="rounded"
                  />
                  <Lock className="h-3 w-3" /> Internal note
                </label>
              </div>
            )}
            <textarea
              className="w-full text-sm resize-none focus:outline-none min-h-[80px]"
              placeholder={
                isInternal
                  ? 'Internal note (not visible to customer)…'
                  : isHumanMode
                  ? 'Write a reply — you have full control of this ticket…'
                  : 'Write a reply…'
              }
              value={reply}
              onChange={(e) => setReply(e.target.value)}
            />
            <div className="flex justify-end mt-2">
              <button
                type="submit"
                disabled={sending || !reply.trim()}
                className="btn-primary text-sm flex items-center gap-1.5"
              >
                {sending ? <Spinner /> : <Send className="h-4 w-4" />}
                {isInternal ? 'Add note' : 'Send reply'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Sidebar — agents only */}
      {isAgent && (
        <div className="w-64 border-l border-gray-100 bg-white p-4 space-y-5 overflow-y-auto">
          <Section title="Mode">
            <div className="space-y-2">
              <div className={`rounded-lg px-3 py-2 text-xs flex items-center gap-2 ${
                isHumanMode ? 'bg-blue-50 text-blue-800' : 'bg-purple-50 text-purple-800'
              }`}>
                {isHumanMode
                  ? <><UserCheck className="h-3.5 w-3.5" /> Human agent handling</>
                  : <><Bot className="h-3.5 w-3.5" /> AI handling (auto-replies on)</>
                }
              </div>
              {isHumanMode ? (
                <button onClick={handleReactivateAI} className="w-full text-xs text-center text-purple-600 hover:text-purple-800 py-1">
                  ↩ Re-enable AI
                </button>
              ) : (
                <button onClick={handleTransferToHuman} className="w-full text-xs text-center text-blue-600 hover:text-blue-800 py-1">
                  Transfer to human →
                </button>
              )}
            </div>
          </Section>

          <Section title="Status">
            <select
              className="input text-sm"
              value={ticket.status}
              onChange={(e) => updateStatus(e.target.value)}
            >
              {['open', 'in_progress', 'waiting', 'resolved', 'closed'].map(s => (
                <option key={s} value={s}>{s.replace('_', ' ')}</option>
              ))}
            </select>
          </Section>

          <Section title="Assign to">
            <select
              className="input text-sm"
              value={ticket.assigned_to_id || ''}
              onChange={(e) => assignAgent(e.target.value)}
            >
              <option value="">Unassigned</option>
              {agents.map(a => (
                <option key={a.id} value={a.id}>{a.full_name}</option>
              ))}
            </select>
          </Section>

          <Section title="Customer">
            <div className="flex items-center gap-2">
              <div className="h-7 w-7 bg-gray-100 rounded-full flex items-center justify-center">
                <User className="h-3.5 w-3.5 text-gray-500" />
              </div>
              <div>
                <p className="text-sm font-medium text-gray-900">{ticket.customer?.full_name}</p>
                <p className="text-xs text-gray-400">{ticket.customer?.email}</p>
              </div>
            </div>
          </Section>

          <Section title="Details">
            <dl className="space-y-2">
              <DetailRow label="Priority" value={<PriorityBadge priority={ticket.priority} />} />
              <DetailRow label="Category" value={
                <span className="text-xs text-gray-700 capitalize">{ticket.category?.replace('_', ' ')}</span>
              } />
              <DetailRow label="Created" value={
                <span className="text-xs text-gray-500">{timeAgo(ticket.created_at)}</span>
              } />
              {ticket.transferred_at && (
                <DetailRow label="Transferred" value={
                  <span className="text-xs text-blue-600">{timeAgo(ticket.transferred_at)}</span>
                } />
              )}
            </dl>
          </Section>
        </div>
      )}
    </div>
  )
}

function Section({ title, children }) {
  return (
    <div>
      <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">{title}</h3>
      {children}
    </div>
  )
}

function DetailRow({ label, value }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-xs text-gray-400">{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}