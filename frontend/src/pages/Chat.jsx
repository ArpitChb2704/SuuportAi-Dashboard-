import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { companiesApi, aiApi, ticketsApi, kbApi } from '../api/client'
import { useAuthStore } from '../store/auth'
import { Bot, Send, User, Sparkles, Ticket, X, CheckCircle, AlertCircle, RefreshCw, Plus } from 'lucide-react'
import { timeAgo, STATUS_COLORS, STATUS_LABELS } from '../lib/utils'
import toast from 'react-hot-toast'

// ── Action Result Banner ──────────────────────────────────────────────────────
function ActionBanner({ action }) {
  const navigate = useNavigate()
  if (!action) return null

  if (!action.success) {
    return (
      <div className="flex items-center gap-2 mt-2 text-xs bg-red-50 text-red-700 rounded-lg px-3 py-2">
        <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" />
        <span>Action failed: {action.error}</span>
      </div>
    )
  }

  if (action.type === 'create_ticket') {
    return (
      <div className="flex items-center justify-between mt-2 text-xs bg-green-50 text-green-800 rounded-lg px-3 py-2">
        <div className="flex items-center gap-2">
          <CheckCircle className="h-3.5 w-3.5 flex-shrink-0" />
          <span>Ticket #{action.ticket_id} created: <strong>{action.title}</strong></span>
        </div>
        <button
          onClick={() => navigate(`/tickets/${action.ticket_id}`)}
          className="text-green-700 underline font-medium hover:text-green-900"
        >
          View →
        </button>
      </div>
    )
  }

  if (action.type === 'add_message') {
    return (
      <div className="flex items-center justify-between mt-2 text-xs bg-blue-50 text-blue-800 rounded-lg px-3 py-2">
        <div className="flex items-center gap-2">
          <CheckCircle className="h-3.5 w-3.5 flex-shrink-0" />
          <span>Message added to Ticket #{action.ticket_id}</span>
        </div>
        <button
          onClick={() => navigate(`/tickets/${action.ticket_id}`)}
          className="text-blue-700 underline font-medium hover:text-blue-900"
        >
          View →
        </button>
      </div>
    )
  }

  return null
}

// ── Chat Bubble ───────────────────────────────────────────────────────────────
function ChatBubble({ msg, userName }) {
  const isUser = msg.role === 'user'
  const renderContent = (text) => {
    const parts = text.split(/\*\*(.*?)\*\*/g)
    return parts.map((p, i) => i % 2 === 1 ? <strong key={i}>{p}</strong> : p)
  }

  return (
    <div className={`flex gap-2.5 ${isUser ? 'flex-row-reverse' : ''}`}>
      <div className={`h-7 w-7 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${
        isUser ? 'bg-brand-100' : 'bg-purple-100'
      }`}>
        {isUser
          ? <span className="text-xs font-semibold text-brand-700">{userName?.charAt(0)?.toUpperCase() || 'U'}</span>
          : <Bot className="h-3.5 w-3.5 text-purple-600" />
        }
      </div>
      <div className={`max-w-[76%] flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
        <div className={`rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
          isUser
            ? 'bg-brand-600 text-white rounded-tr-sm'
            : 'bg-white border border-gray-100 text-gray-900 rounded-tl-sm shadow-sm'
        }`}>
          {renderContent(msg.content)}
        </div>
        {msg.action && <ActionBanner action={msg.action} />}
        <span className="text-xs text-gray-400 mt-1 px-1">{timeAgo(msg.time)}</span>
      </div>
    </div>
  )
}

function TypingIndicator() {
  return (
    <div className="flex gap-2.5">
      <div className="h-7 w-7 rounded-full bg-purple-100 flex items-center justify-center flex-shrink-0 mt-0.5">
        <Bot className="h-3.5 w-3.5 text-purple-600" />
      </div>
      <div className="bg-white border border-gray-100 rounded-2xl rounded-tl-sm px-4 py-3 shadow-sm">
        <div className="flex gap-1 items-center">
          {[0,1,2].map(i => (
            <span key={i} className="h-1.5 w-1.5 bg-gray-400 rounded-full animate-bounce"
              style={{ animationDelay: `${i * 0.15}s` }} />
          ))}
        </div>
      </div>
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function ChatPage() {
  const { user, token } = useAuthStore()
  const navigate = useNavigate()
  const [companies, setCompanies] = useState([])
  const [selectedCompany, setSelectedCompany] = useState(null)
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [typing, setTyping] = useState(false)
  const [tickets, setTickets] = useState([])
  const [showTickets, setShowTickets] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const messagesEndRef = useRef(null)
  const wsRef = useRef(null)
  const historyRef = useRef([])
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

  useEffect(() => {
    companiesApi.list().then((res) => setCompanies(res.data))
    if (user?.role === 'customer') {
      ticketsApi.list({}).then((res) => setTickets(res.data)).catch(() => {})
    }
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, typing])

  useEffect(() => () => wsRef.current?.close(), [])

  const refreshTickets = () => {
    if (user?.role === 'customer') {
      ticketsApi.list({}).then((res) => setTickets(res.data)).catch(() => {})
    }
  }

  const connectToCompany = (company) => {
    if (wsRef.current) wsRef.current.close()
    historyRef.current = []
    setSelectedCompany(company)
    setMessages([{
      id: Date.now(), role: 'assistant', action: null,
      content: `Hi${user ? ` ${user.full_name.split(' ')[0]}` : ''}! I'm the AI support assistant for **${company.name}**.${
        user
          ? ` I can see your ticket history and can help you create new tickets or add messages to existing ones.`
          : ' Feel free to ask me anything!'
      } How can I help you today?`,
      time: new Date().toISOString(),
    }])

    try {
      const wsBase = API_URL.replace(/^http/, 'ws')
      const wsUrl = token
        ? `${wsBase}/ai/ws/chat/${company.id}?token=${encodeURIComponent(token)}`
        : `${wsBase}/ai/ws/chat/${company.id}`
      const ws = new WebSocket(wsUrl)
      wsRef.current = ws

      ws.onmessage = (event) => {
        const data = JSON.parse(event.data)
        if (data.type === 'typing') {
          setTyping(true)
        } else if (data.type === 'message') {
          setTyping(false)
          const msg = {
            id: Date.now(), role: 'assistant',
            content: data.content,
            action: data.action || null,
            time: new Date().toISOString(),
          }
          setMessages((prev) => [...prev, msg])
          historyRef.current.push({ role: 'assistant', content: data.content })
          // Refresh ticket list if an action happened
          if (data.action?.success) refreshTickets()
        }
      }
      ws.onerror = () => { wsRef.current = null }
    } catch {
      wsRef.current = null
    }
  }

  const sendMessage = async (e) => {
    e.preventDefault()
    if (!input.trim() || !selectedCompany) return

    const userMsg = {
      id: Date.now(), role: 'user', action: null,
      content: input, time: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, userMsg])
    historyRef.current.push({ role: 'user', content: input })
    const msgText = input
    setInput('')

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ message: msgText }))
      setTyping(true)
      return
    }

    // HTTP fallback
    setTyping(true)
    try {
      const endpoint = user ? aiApi.chatAuthenticated : aiApi.chat
      const res = await endpoint({
        company_id: selectedCompany.id,
        message: msgText,
        history: historyRef.current.slice(-12),
      })
      const { reply, action } = res.data
      historyRef.current.push({ role: 'assistant', content: reply })
      setMessages((prev) => [...prev, {
        id: Date.now(), role: 'assistant',
        content: reply, action: action || null,
        time: new Date().toISOString(),
      }])
      if (action?.success) refreshTickets()
    } catch {
      setMessages((prev) => [...prev, {
        id: Date.now(), role: 'assistant', action: null,
        content: 'Sorry, I had trouble responding. Please try again.',
        time: new Date().toISOString(),
      }])
    } finally {
      setTyping(false)
    }
  }

  const askAboutTicket = (ticket) => {
    setInput(`What is the status of my ticket #${ticket.id} - "${ticket.title}"?`)
    setShowTickets(false)
  }

  const handleResync = async () => {
    if (!selectedCompany) return
    setSyncing(true)
    try {
      const res = await kbApi.resync(selectedCompany.id)
      toast.success(res.data.message)
    } catch {
      toast.error('Resync failed — check agent KB settings')
    } finally {
      setSyncing(false)
    }
  }

  // ── Company picker ─────────────────────────────────────────────────────────
  if (!selectedCompany) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center h-14 w-14 bg-purple-100 rounded-2xl mb-4">
            <Bot className="h-8 w-8 text-purple-600" />
          </div>
          <h1 className="text-xl font-semibold text-gray-900">AI Support Chat</h1>
          <p className="text-sm text-gray-500 mt-1">
            {user
              ? 'I can see your ticket history and help you create or update tickets.'
              : 'Choose a company to chat with their AI support bot.'}
          </p>
        </div>
        <div className="grid gap-3">
          {companies.map((company) => (
            <button key={company.id} onClick={() => connectToCompany(company)}
              className="card p-4 text-left hover:border-brand-200 hover:shadow-md transition-all group">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 bg-brand-100 rounded-xl flex items-center justify-center flex-shrink-0">
                  <span className="text-sm font-bold text-brand-700">{company.name.charAt(0)}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-gray-900 group-hover:text-brand-700 transition-colors">{company.name}</p>
                  {company.description && <p className="text-xs text-gray-400 truncate">{company.description}</p>}
                </div>
                <Sparkles className="h-4 w-4 text-purple-400 flex-shrink-0" />
              </div>
            </button>
          ))}
          {companies.length === 0 && (
            <p className="text-center text-sm text-gray-400 py-8">No companies registered yet.</p>
          )}
        </div>
      </div>
    )
  }

  // ── Chat view ──────────────────────────────────────────────────────────────
  return (
    <div className="flex h-full">
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <div className="px-4 py-3 border-b border-gray-100 bg-white flex items-center gap-3">
          <div className="h-9 w-9 bg-purple-100 rounded-xl flex items-center justify-center flex-shrink-0">
            <Bot className="h-5 w-5 text-purple-600" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-medium text-gray-900 text-sm">{selectedCompany.name} AI Support</p>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="flex items-center gap-1 text-xs text-green-600">
                <span className="h-1.5 w-1.5 bg-green-500 rounded-full" /> Online
              </span>
              {user && (
                <span className="text-xs text-purple-600 bg-purple-50 px-1.5 py-0.5 rounded">
                  Ticket context active
                </span>
              )}
            </div>
          </div>

          {user && tickets.length > 0 && (
            <button onClick={() => setShowTickets(!showTickets)}
              className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border transition-colors ${
                showTickets ? 'bg-brand-50 border-brand-200 text-brand-700' : 'border-gray-200 text-gray-500 hover:border-gray-300'
              }`}>
              <Ticket className="h-3.5 w-3.5" />
              {tickets.length} ticket{tickets.length !== 1 ? 's' : ''}
            </button>
          )}
          <button onClick={() => setSelectedCompany(null)} className="text-xs text-gray-400 hover:text-gray-600">Change</button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-gray-50">
          {messages.map((msg) => (
            <ChatBubble key={msg.id} msg={msg} userName={user?.full_name} />
          ))}
          {typing && <TypingIndicator />}
          <div ref={messagesEndRef} />
        </div>

        {/* Quick prompts on first load */}
        {messages.length === 1 && (
          <div className="px-4 pb-2 flex gap-2 flex-wrap bg-gray-50">
            {user && tickets.length > 0 && (
              <button onClick={() => setInput('What are my open tickets?')}
                className="text-xs bg-white border border-gray-200 rounded-full px-3 py-1.5 hover:border-brand-300 hover:text-brand-700 transition-colors">
                What are my open tickets?
              </button>
            )}
            <button onClick={() => setInput('I want to create a new support ticket')}
              className="text-xs bg-white border border-gray-200 rounded-full px-3 py-1.5 hover:border-brand-300 hover:text-brand-700 transition-colors">
              <Plus className="h-3 w-3 inline mr-1" />Create a ticket
            </button>
            {user && tickets.length > 0 && (
              <button onClick={() => setInput(`Add a message to my latest ticket saying: I'm following up on this issue`)}
                className="text-xs bg-white border border-gray-200 rounded-full px-3 py-1.5 hover:border-brand-300 hover:text-brand-700 transition-colors">
                Follow up on latest ticket
              </button>
            )}
          </div>
        )}

        {/* Input */}
        <div className="px-4 pb-4 pt-2 bg-white border-t border-gray-100">
          <form onSubmit={sendMessage} className="flex gap-2">
            <input
              className="input flex-1 text-sm"
              placeholder={user
                ? 'Ask about your tickets, create new ones, or get help…'
                : 'Ask any support question…'
              }
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" disabled={!input.trim() || typing} className="btn-primary px-3">
              <Send className="h-4 w-4" />
            </button>
          </form>
          <div className="flex items-center justify-between mt-1.5">
            <p className="text-xs text-gray-400">
              AI may make mistakes.{' '}
              <Link to="/tickets/new" className="text-brand-600 hover:underline">Submit a ticket</Link> for urgent issues.
            </p>
          </div>
        </div>
      </div>

      {/* Ticket sidebar */}
      {showTickets && user && (
        <div className="w-64 border-l border-gray-100 bg-white flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
            <span className="text-sm font-medium text-gray-900">Your tickets</span>
            <button onClick={() => setShowTickets(false)} className="text-gray-400 hover:text-gray-600">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
            {tickets.map((t) => (
              <button key={t.id} onClick={() => askAboutTicket(t)}
                className="w-full text-left px-4 py-3 hover:bg-gray-50 transition-colors">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs text-gray-400 font-mono">#{t.id}</span>
                  <span className={`badge text-xs ${STATUS_COLORS[t.status]}`}>
                    {STATUS_LABELS[t.status] || t.status}
                  </span>
                </div>
                <p className="text-xs font-medium text-gray-800 truncate">{t.title}</p>
                <p className="text-xs text-gray-400 mt-0.5">{timeAgo(t.created_at)}</p>
              </button>
            ))}
          </div>
          <div className="p-3 border-t border-gray-100 space-y-2">
            <button
              onClick={() => {
                setShowTickets(false)
                setInput('I want to create a new support ticket')
              }}
              className="btn-primary text-xs w-full flex items-center justify-center gap-1">
              <Plus className="h-3.5 w-3.5" /> New ticket via AI
            </button>
            <Link to="/tickets/new" className="btn-secondary text-xs w-full text-center block">
              Manual form
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
