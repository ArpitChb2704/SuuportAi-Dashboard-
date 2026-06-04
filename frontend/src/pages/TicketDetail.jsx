import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import {
  ticketsApi, companiesApi, smartReplyApi, csatApi,
  activityApi, cannedApi, attachmentsApi, customersApi
} from '../api/client'
import { useAuthStore } from '../store/auth'
import { StatusBadge, PriorityBadge, Spinner } from '../components/ui'
import { timeAgo, formatDate, STATUS_COLORS, STATUS_LABELS } from '../lib/utils'
import {
  Send, RefreshCw, Sparkles, Lock, User, Bot, UserCheck,
  ArrowRightLeft, RotateCcw, MessageCircle, Wrench, AlertTriangle,
  Star, Clock, CheckCircle, ChevronDown, ChevronUp, Activity,
  Info, Paperclip, X, Image, FileText, Download, Zap, History,
  Ticket
} from 'lucide-react'
import toast from 'react-hot-toast'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

// ── Helpers ───────────────────────────────────────────────────────────────────
function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function isImage(contentType) {
  return contentType?.startsWith('image/')
}

// ── Canned Response Picker ────────────────────────────────────────────────────
function CannedPicker({ companyId, query, onSelect, onClose }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeIdx, setActiveIdx] = useState(0)

  useEffect(() => {
    cannedApi.list(companyId, query.slice(1) || undefined)
      .then(r => { setItems(r.data); setActiveIdx(0) })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [query, companyId])

  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx(i => Math.min(i + 1, items.length - 1)) }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIdx(i => Math.max(i - 1, 0)) }
      if (e.key === 'Enter' && items[activeIdx]) { e.preventDefault(); onSelect(items[activeIdx]) }
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [items, activeIdx, onSelect, onClose])

  if (loading) return null
  if (items.length === 0) return null

  return (
    <div className="absolute bottom-full left-0 right-0 mb-1 bg-white border border-gray-200 rounded-xl shadow-lg z-50 overflow-hidden max-h-56 overflow-y-auto">
      <div className="px-3 py-2 border-b border-gray-100 flex items-center justify-between">
        <span className="text-xs text-gray-400 flex items-center gap-1"><Zap className="h-3 w-3" /> Canned responses</span>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="h-3 w-3" /></button>
      </div>
      {items.map((item, idx) => (
        <button
          key={item.id}
          onClick={() => onSelect(item)}
          className={`w-full text-left px-3 py-2.5 flex items-start gap-3 transition-colors ${idx === activeIdx ? 'bg-brand-50' : 'hover:bg-gray-50'}`}
        >
          <span className="text-xs font-mono bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded flex-shrink-0 mt-0.5">{item.shortcut}</span>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-gray-900">{item.title}</p>
            <p className="text-xs text-gray-400 truncate">{item.content}</p>
          </div>
        </button>
      ))}
      <div className="px-3 py-1.5 border-t border-gray-100">
        <p className="text-xs text-gray-400">↑↓ navigate · Enter select · Esc close</p>
      </div>
    </div>
  )
}

// ── Attachment Area ───────────────────────────────────────────────────────────
function AttachmentArea({ ticketId, currentUserId, isAgent }) {
  const [attachments, setAttachments] = useState([])
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef(null)

  const load = useCallback(async () => {
    try {
      const res = await attachmentsApi.list(ticketId)
      setAttachments(res.data)
    } catch {}
  }, [ticketId])

  useEffect(() => { load() }, [load])

  const handleUpload = async (files) => {
    if (!files.length) return
    setUploading(true)
    let uploaded = 0
    for (const file of files) {
      try {
        const fd = new FormData()
        fd.append('file', file)
        await attachmentsApi.upload(ticketId, fd)
        uploaded++
      } catch (err) {
        toast.error(`Failed to upload ${file.name}: ${err.response?.data?.detail || 'Error'}`)
      }
    }
    if (uploaded > 0) {
      toast.success(`${uploaded} file${uploaded > 1 ? 's' : ''} uploaded`)
      load()
    }
    setUploading(false)
  }

  const handleDelete = async (id, filename) => {
    if (!confirm(`Remove "${filename}"?`)) return
    try {
      await attachmentsApi.delete(id)
      load()
      toast.success('Removed')
    } catch { toast.error('Failed to remove') }
  }

  const handleDrop = (e) => {
    e.preventDefault()
    handleUpload(Array.from(e.dataTransfer.files))
  }

  if (attachments.length === 0 && !isAgent) return null

  return (
    <div className="border-t border-gray-100">
      <div className="px-4 py-2.5">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-gray-500 flex items-center gap-1">
            <Paperclip className="h-3.5 w-3.5" /> Attachments {attachments.length > 0 && `(${attachments.length})`}
          </span>
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="text-xs text-brand-600 hover:text-brand-800 flex items-center gap-1"
          >
            {uploading ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
            {uploading ? 'Uploading…' : 'Upload'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,.pdf,.txt,.zip"
            className="hidden"
            onChange={e => handleUpload(Array.from(e.target.files))}
          />
        </div>

        {/* Drop zone + thumbnails */}
        {attachments.length === 0 ? (
          <div
            onDrop={handleDrop}
            onDragOver={e => e.preventDefault()}
            className="border-2 border-dashed border-gray-200 rounded-lg p-3 text-center cursor-pointer hover:border-brand-300 transition-colors"
            onClick={() => fileInputRef.current?.click()}
          >
            <p className="text-xs text-gray-400">Drop files here or click to upload</p>
            <p className="text-xs text-gray-300 mt-0.5">Images, PDF, TXT, ZIP · Max 10MB</p>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {attachments.map(att => (
              <div key={att.id} className="group relative">
                {isImage(att.content_type) ? (
                  <a
                    href={`${API_URL}/attachments/file/${att.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block"
                  >
                    <img
                      src={`${API_URL}/attachments/file/${att.id}`}
                      alt={att.filename}
                      className="h-16 w-16 object-cover rounded-lg border border-gray-200 hover:opacity-90 transition-opacity"
                    />
                  </a>
                ) : (
                  <a
                    href={`${API_URL}/attachments/file/${att.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center justify-center h-16 w-24 bg-gray-50 border border-gray-200 rounded-lg hover:bg-gray-100 transition-colors p-2"
                  >
                    <FileText className="h-5 w-5 text-gray-400 mb-1" />
                    <span className="text-xs text-gray-500 truncate w-full text-center">{att.filename}</span>
                    <span className="text-xs text-gray-400">{formatBytes(att.file_size)}</span>
                  </a>
                )}
                {/* Delete button on hover */}
                {(att.uploaded_by_id === currentUserId || isAgent) && (
                  <button
                    onClick={() => handleDelete(att.id, att.filename)}
                    className="absolute -top-1.5 -right-1.5 h-5 w-5 bg-red-500 text-white rounded-full items-center justify-center hidden group-hover:flex hover:bg-red-600 transition-colors"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
            {/* Add more button */}
            <button
              onClick={() => fileInputRef.current?.click()}
              className="h-16 w-16 border-2 border-dashed border-gray-200 rounded-lg flex items-center justify-center text-gray-400 hover:border-brand-300 hover:text-brand-500 transition-colors"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

// Need Plus import
import { Plus } from 'lucide-react'

// ── Customer History Panel ────────────────────────────────────────────────────
function CustomerHistoryPanel({ customerId }) {
  const [data, setData] = useState(null)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  const load = async () => {
    if (data) { setOpen(!open); return }
    setLoading(true)
    setOpen(true)
    try {
      const res = await customersApi.history(customerId)
      setData(res.data)
    } catch {}
    finally { setLoading(false) }
  }

  return (
    <div>
      <button
        onClick={load}
        className="w-full flex items-center gap-2 text-xs text-gray-500 hover:text-gray-700 py-1.5 transition-colors"
      >
        <History className="h-3.5 w-3.5" />
        Customer history
        {open ? <ChevronUp className="h-3 w-3 ml-auto" /> : <ChevronDown className="h-3 w-3 ml-auto" />}
      </button>

      {open && (
        <div className="mt-2 space-y-3">
          {loading && <div className="flex justify-center py-2"><Spinner /></div>}
          {data && (
            <>
              {/* Stats row */}
              <div className="grid grid-cols-3 gap-1.5">
                <div className="bg-gray-50 rounded-lg p-2 text-center">
                  <p className="text-base font-semibold text-gray-900">{data.stats.total_tickets}</p>
                  <p className="text-xs text-gray-400">Total</p>
                </div>
                <div className="bg-green-50 rounded-lg p-2 text-center">
                  <p className="text-base font-semibold text-green-700">{data.stats.resolved_tickets}</p>
                  <p className="text-xs text-gray-400">Resolved</p>
                </div>
                <div className="bg-blue-50 rounded-lg p-2 text-center">
                  <p className="text-base font-semibold text-blue-700">{data.stats.open_tickets}</p>
                  <p className="text-xs text-gray-400">Open</p>
                </div>
              </div>

              {/* CSAT */}
              {data.stats.avg_csat && (
                <div className="flex items-center gap-2">
                  <Star className="h-3.5 w-3.5 text-yellow-400 fill-yellow-400 flex-shrink-0" />
                  <span className="text-xs text-gray-600">Avg satisfaction: <strong>{data.stats.avg_csat}/5</strong></span>
                </div>
              )}

              {/* Member since */}
              <p className="text-xs text-gray-400">
                Member since {formatDate(data.stats.member_since)}
              </p>

              {/* Recent tickets */}
              {data.recent_tickets.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-medium text-gray-500">Recent tickets</p>
                  {data.recent_tickets.map(t => (
                    <Link
                      key={t.id}
                      to={`/tickets/${t.id}`}
                      className="flex items-center gap-2 py-1 hover:bg-gray-50 rounded px-1 transition-colors group"
                    >
                      <span className="text-xs text-gray-400 font-mono flex-shrink-0">#{t.id}</span>
                      <span className="text-xs text-gray-700 truncate flex-1 group-hover:text-brand-600">{t.title}</span>
                      <span className={`badge text-xs flex-shrink-0 ${STATUS_COLORS[t.status]}`}>{STATUS_LABELS[t.status]}</span>
                    </Link>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

// ── Smart Reply Panel ─────────────────────────────────────────────────────────
const REPLY_TYPES = [
  { key: 'professional', label: 'Professional', icon: MessageCircle, color: 'blue' },
  { key: 'troubleshooting', label: 'Steps', icon: Wrench, color: 'amber' },
  { key: 'escalation', label: 'Escalate', icon: AlertTriangle, color: 'red' },
]

function SmartReplyPanel({ ticket, onUse }) {
  const [open, setOpen] = useState(false)
  const [activeType, setActiveType] = useState('professional')
  const [generating, setGenerating] = useState(null)
  const [replies, setReplies] = useState({})

  const generate = async (type) => {
    if (generating) return
    setGenerating(type)
    setActiveType(type)
    try {
      const res = await smartReplyApi.generate(ticket.id, type)
      setReplies(prev => ({ ...prev, [type]: res.data.reply }))
    } catch { toast.error('Failed to generate') }
    finally { setGenerating(null) }
  }

  return (
    <div className="border-t border-gray-100">
      <button
        onClick={() => { setOpen(!open); if (!open && !replies.professional) generate('professional') }}
        className="w-full flex items-center gap-2 px-4 py-2.5 hover:bg-gray-50/80 transition-colors"
      >
        <div className="h-5 w-5 rounded-md bg-purple-100 flex items-center justify-center flex-shrink-0">
          <Sparkles className="h-3 w-3 text-purple-600" />
        </div>
        <span className="text-xs font-medium text-gray-700">Smart Reply</span>
        <span className="text-xs text-gray-400 ml-auto mr-1">Groq AI</span>
        {open ? <ChevronUp className="h-3.5 w-3.5 text-gray-400" /> : <ChevronDown className="h-3.5 w-3.5 text-gray-400" />}
      </button>

      {open && (
        <div className="px-4 pb-3 space-y-2.5">
          <div className="flex gap-1.5">
            {REPLY_TYPES.map(({ key, label, icon: Icon, color }) => (
              <button key={key}
                onClick={() => { setActiveType(key); if (!replies[key]) generate(key) }}
                className={`flex-1 flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium border transition-all ${
                  activeType === key
                    ? color === 'blue' ? 'bg-blue-50 border-blue-300 text-blue-700'
                    : color === 'amber' ? 'bg-amber-50 border-amber-300 text-amber-700'
                    : 'bg-red-50 border-red-300 text-red-700'
                    : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'
                }`}
              >
                {generating === key ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Icon className="h-3 w-3" />}
                {label}
              </button>
            ))}
          </div>

          {generating === activeType ? (
            <div className="flex items-center gap-2 py-3 justify-center text-xs text-gray-400">
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-purple-400" /> Generating…
            </div>
          ) : replies[activeType] ? (
            <div>
              <div className="bg-gray-50 rounded-lg p-3 max-h-32 overflow-y-auto">
                <p className="text-xs text-gray-700 leading-relaxed whitespace-pre-wrap">{replies[activeType]}</p>
              </div>
              <div className="flex gap-2 mt-2">
                <button onClick={() => { onUse(replies[activeType]); setOpen(false) }}
                  className="btn-primary text-xs flex-1 flex items-center justify-center gap-1">
                  <CheckCircle className="h-3 w-3" /> Use reply
                </button>
                <button onClick={() => generate(activeType)} className="btn-secondary text-xs px-2.5">
                  <RefreshCw className="h-3 w-3" />
                </button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-gray-400 text-center py-1">Select type to generate</p>
          )}
        </div>
      )}
    </div>
  )
}

// ── CSAT Widget ───────────────────────────────────────────────────────────────
function CSATWidget({ ticket, isAgent }) {
  const [rating, setRating] = useState(0)
  const [hover, setHover] = useState(0)
  const [comment, setComment] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [existing, setExisting] = useState(null)

  useEffect(() => {
    csatApi.get(ticket.id).then(r => { if (r.data.rated) setExisting(r.data) }).catch(() => {})
  }, [ticket.id])

  if (!['resolved','closed'].includes(ticket.status) || isAgent) return null

  if (existing || submitted) return (
    <div className="mx-4 mb-2 rounded-xl bg-green-50 border border-green-100 px-4 py-2.5 flex items-center gap-3">
      <CheckCircle className="h-4 w-4 text-green-600 flex-shrink-0" />
      <div>
        <p className="text-xs font-medium text-green-800">Thanks for your feedback!</p>
        <div className="flex gap-0.5 mt-0.5">
          {[1,2,3,4,5].map(s => <Star key={s} className={`h-3 w-3 ${s <= (existing?.rating || rating) ? 'text-yellow-400 fill-yellow-400' : 'text-gray-300'}`} />)}
        </div>
      </div>
    </div>
  )

  return (
    <div className="mx-4 mb-2 rounded-xl bg-amber-50 border border-amber-100 px-4 py-3">
      <p className="text-xs font-medium text-amber-800 mb-2">How satisfied are you with the support?</p>
      <div className="flex items-center gap-1 mb-2">
        {[1,2,3,4,5].map(s => (
          <button key={s} onClick={() => setRating(s)} onMouseEnter={() => setHover(s)} onMouseLeave={() => setHover(0)}>
            <Star className={`h-5 w-5 transition-colors ${s <= (hover || rating) ? 'text-yellow-400 fill-yellow-400' : 'text-gray-300'}`} />
          </button>
        ))}
        {rating > 0 && <span className="text-xs text-amber-700 ml-1">{['','Very unhappy','Unhappy','Neutral','Happy','Very happy'][rating]}</span>}
      </div>
      {rating > 0 && (
        <div className="flex gap-2">
          <input className="input text-xs flex-1 py-1" placeholder="Optional comment…" value={comment} onChange={e => setComment(e.target.value)} />
          <button onClick={async () => { await csatApi.submit(ticket.id, { rating, comment: comment || undefined }); setSubmitted(true); toast.success('Thanks!') }} className="btn-primary text-xs px-3">Submit</button>
        </div>
      )}
    </div>
  )
}

// ── SLA Badge ─────────────────────────────────────────────────────────────────
function SLABadge({ sla }) {
  if (!sla || sla.status === 'ok') return null
  return (
    <span className={`badge border text-xs flex items-center gap-1 ${sla.status === 'breached' ? 'bg-red-100 text-red-700 border-red-200' : 'bg-orange-100 text-orange-700 border-orange-200'}`}>
      <Clock className="h-3 w-3" />{sla.status === 'breached' ? 'SLA breached' : `${sla.minutes_until_due}m left`}
    </span>
  )
}

// ── Activity Timeline ─────────────────────────────────────────────────────────
const ACTION_META = {
  ticket_created: { label: 'Ticket created', dot: 'bg-blue-500' },
  status_changed: { label: 'Status changed', dot: 'bg-purple-500' },
  priority_changed: { label: 'Priority changed', dot: 'bg-yellow-500' },
  assigned: { label: 'Assigned', dot: 'bg-green-500' },
  message_added: { label: 'Message sent', dot: 'bg-gray-400' },
  transferred: { label: 'Transferred to human', dot: 'bg-blue-400' },
}

function ActivityTimeline({ ticketId }) {
  const [data, setData] = useState(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (open && !data) activityApi.timeline(ticketId).then(r => setData(r.data)).catch(() => {})
  }, [open, ticketId])

  return (
    <div>
      <button onClick={() => setOpen(!open)} className="w-full flex items-center gap-2 text-xs text-gray-500 hover:text-gray-700 py-1.5">
        <Activity className="h-3.5 w-3.5" /> Activity
        {open ? <ChevronUp className="h-3 w-3 ml-auto" /> : <ChevronDown className="h-3 w-3 ml-auto" />}
      </button>
      {open && (
        <div className="mt-1.5 space-y-2 max-h-48 overflow-y-auto">
          {!data && <Spinner />}
          {data?.timeline?.length === 0 && <p className="text-xs text-gray-400">No activity yet</p>}
          {data?.timeline?.map(log => {
            const meta = ACTION_META[log.action] || { label: log.action, dot: 'bg-gray-400' }
            return (
              <div key={log.id} className="flex items-start gap-2">
                <span className={`h-1.5 w-1.5 rounded-full mt-1.5 flex-shrink-0 ${meta.dot}`} />
                <div className="flex-1 min-w-0">
                  <span className="text-xs text-gray-700">{meta.label}</span>
                  {log.detail?.from && log.detail?.to && (
                    <span className="text-xs text-gray-400 ml-1">{log.detail.from} → {log.detail.to}</span>
                  )}
                </div>
                <span className="text-xs text-gray-400 flex-shrink-0">{timeAgo(log.created_at)}</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Message Bubble ────────────────────────────────────────────────────────────
function MessageBubble({ message, currentUserId }) {
  const isOwn = message.sender?.id === currentUserId
  const isAI = message.is_ai_generated
  const isInternal = message.is_internal
  const isSystem = isAI && !message.sender

  if (isSystem) return (
    <div className="flex justify-center my-2">
      <span className="text-xs text-gray-400 bg-white border border-gray-100 rounded-full px-3 py-1 flex items-center gap-1 shadow-sm">
        <Info className="h-3 w-3" /> {message.content}
      </span>
    </div>
  )

  return (
    <div className={`flex gap-2.5 ${isOwn ? 'flex-row-reverse' : ''}`}>
      <div className={`h-7 w-7 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 text-xs font-semibold ${
        isAI ? 'bg-purple-100 text-purple-700' : isOwn ? 'bg-brand-600 text-white' : 'bg-gray-200 text-gray-600'
      }`}>
        {isAI ? <Bot className="h-3.5 w-3.5" /> : (message.sender?.full_name?.charAt(0)?.toUpperCase() || '?')}
      </div>

      <div className={`max-w-[72%] flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}>
        <div className="flex items-center gap-1.5 mb-1 flex-wrap">
          <span className="text-xs font-medium text-gray-500">
            {isAI ? 'AI Assistant' : message.sender?.full_name}
          </span>
          {isInternal && (
            <span className="flex items-center gap-0.5 text-xs bg-yellow-100 text-yellow-700 px-1.5 py-0.5 rounded-full">
              <Lock className="h-2.5 w-2.5" /> Internal
            </span>
          )}
          {isAI && <span className="text-xs bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded-full">AI</span>}
          {message.sender?.role && message.sender.role !== 'customer' && !isAI && (
            <span className="text-xs bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded-full capitalize">{message.sender.role}</span>
          )}
          <span className="text-xs text-gray-400">{timeAgo(message.created_at)}</span>
        </div>
        <div className={`rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed break-words ${
          isInternal ? 'bg-yellow-50 border border-yellow-200 text-yellow-900 rounded-tl-sm'
          : isAI ? 'bg-purple-50 border border-purple-100 text-purple-900 rounded-tl-sm'
          : isOwn ? 'bg-brand-600 text-white rounded-tr-sm'
          : 'bg-white border border-gray-100 text-gray-900 shadow-sm rounded-tl-sm'
        }`}>
          {message.content}
        </div>
      </div>
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function TicketDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const [ticket, setTicket] = useState(null)
  const [loading, setLoading] = useState(true)
  const [reply, setReply] = useState('')
  const [isInternal, setIsInternal] = useState(false)
  const [sending, setSending] = useState(false)
  const [transferring, setTransferring] = useState(false)
  const [retryingAI, setRetryingAI] = useState(false)
  const [sla, setSla] = useState(null)
  const [agents, setAgents] = useState([])
  const [showCanned, setShowCanned] = useState(false)
  const [cannedQuery, setCannedQuery] = useState('')
  const messagesEndRef = useRef(null)
  const textareaRef = useRef(null)
  const isAgent = user?.role === 'agent' || user?.role === 'admin'

  const loadTicket = async () => {
    try {
      const res = await ticketsApi.get(id)
      setTicket(res.data)
    } catch { toast.error('Ticket not found'); navigate(-1) }
    finally { setLoading(false) }
  }

  useEffect(() => {
    loadTicket()
    if (isAgent && user.company_id) {
      companiesApi.agents(user.company_id).then(r => setAgents(r.data))
      activityApi.timeline(id).then(r => setSla(r.data.sla)).catch(() => {})
    }
  }, [id])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [ticket?.messages])

  // Handle / trigger for canned responses
  const handleReplyChange = (e) => {
    const val = e.target.value
    setReply(val)
    // Resize textarea
    e.target.style.height = 'auto'
    e.target.style.height = Math.min(e.target.scrollHeight, 140) + 'px'

    // Check for / trigger
    if (isAgent && val.startsWith('/') && val.length >= 1) {
      setCannedQuery(val.split(' ')[0])
      setShowCanned(true)
    } else {
      setShowCanned(false)
      setCannedQuery('')
    }
  }

  const selectCanned = (item) => {
    setReply(item.content)
    setShowCanned(false)
    setCannedQuery('')
    textareaRef.current?.focus()
    // Resize textarea
    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto'
        textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 140) + 'px'
      }
    }, 10)
  }

  const sendReply = async (e) => {
    if (e?.preventDefault) e.preventDefault()
    if (!reply.trim()) return
    setSending(true)
    try {
      await ticketsApi.addMessage(id, { content: reply, is_internal: isInternal })
      setReply('')
      if (textareaRef.current) textareaRef.current.style.height = 'auto'
      await loadTicket()
      toast.success(isInternal ? 'Note added' : 'Reply sent')
    } catch (err) { toast.error(err.response?.data?.detail || 'Failed') }
    finally { setSending(false) }
  }

  const handleTransfer = async () => {
    setTransferring(true)
    try { await ticketsApi.transferToHuman(id); await loadTicket(); toast.success('Transferred') }
    catch { toast.error('Transfer failed') }
    finally { setTransferring(false) }
  }

  const handleReactivate = async () => {
    try { await ticketsApi.reactivateAI(id); await loadTicket(); toast.success('AI re-enabled') }
    catch { toast.error('Failed') }
  }

  const updateStatus = async (status) => {
    try { await ticketsApi.update(id, { status }); setTicket(t => ({ ...t, status })); toast.success('Updated') }
    catch { toast.error('Failed') }
  }

  const assignAgent = async (agentId) => {
    try { await ticketsApi.update(id, { assigned_to_id: agentId ? parseInt(agentId) : null }); await loadTicket(); toast.success('Assigned') }
    catch { toast.error('Failed') }
  }

  if (loading) return <div className="flex items-center justify-center h-full"><Spinner size="lg" /></div>
  if (!ticket) return null

  const isHumanMode = ticket.mode === 'human'
  const isResolved = ['resolved', 'closed'].includes(ticket.status)

  return (
    <div className="flex h-full overflow-hidden bg-gray-50">

      {/* ── Main conversation column ── */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">

        {/* Compact header */}
        <div className="px-5 py-3 border-b border-gray-200 bg-white flex-shrink-0 shadow-sm">
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={() => navigate(-1)} className="text-gray-400 hover:text-gray-600 transition-colors flex-shrink-0">
              <ChevronDown className="h-4 w-4 rotate-90" />
            </button>
            <span className="text-xs text-gray-400 font-mono flex-shrink-0">#{ticket.id}</span>
            <h1 className="text-sm font-semibold text-gray-900 truncate flex-1 min-w-0">{ticket.title}</h1>
            <div className="flex items-center gap-1.5 flex-shrink-0 flex-wrap">
              <span className={`badge text-xs flex items-center gap-1 ${isHumanMode ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'}`}>
                {isHumanMode ? <><UserCheck className="h-3 w-3" />Human</> : <><Bot className="h-3 w-3" />AI</>}
              </span>
              {sla && <SLABadge sla={sla} />}
              <PriorityBadge priority={ticket.priority} />
              <StatusBadge status={ticket.status} />
            </div>
          </div>
          {ticket.ai_summary && (
            <div className="flex items-center gap-1.5 mt-1.5">
              <Sparkles className="h-3 w-3 text-purple-500 flex-shrink-0" />
              <p className="text-xs text-purple-600">{ticket.ai_summary}</p>
            </div>
          )}
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4 min-h-0">
          {ticket.messages?.filter(msg => isAgent || !msg.is_internal).map(msg => (
            <MessageBubble key={msg.id} message={msg} currentUserId={user?.id} />
          ))}
          <div ref={messagesEndRef} />
        </div>

        {/* Status banners — compact */}
        <div className="flex-shrink-0">
          <CSATWidget ticket={ticket} isAgent={isAgent} />

          {ticket.mode === 'ai' && !ticket.messages?.some(m => m.is_ai_generated && !m.is_internal) && !isAgent && (
            <div className="mx-4 mb-2 rounded-xl border border-amber-100 bg-amber-50 px-4 py-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-amber-500 flex-shrink-0" />
                <p className="text-xs text-amber-800">AI is analyzing your ticket…</p>
              </div>
              <button onClick={async () => { setRetryingAI(true); try { await ticketsApi.retryAI(id); toast.success('AI processing started'); setTimeout(loadTicket, 4000) } catch {} finally { setRetryingAI(false) } }}
                disabled={retryingAI} className="text-xs text-amber-700 bg-amber-100 hover:bg-amber-200 px-2.5 py-1 rounded-lg flex items-center gap-1">
                <RefreshCw className={`h-3 w-3 ${retryingAI ? 'animate-spin' : ''}`} /> Retry
              </button>
            </div>
          )}

          {!isAgent && ticket.mode === 'ai' && (
            <div className="mx-4 mb-2 rounded-xl border border-purple-100 bg-purple-50 px-4 py-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bot className="h-3.5 w-3.5 text-purple-500 flex-shrink-0" />
                <p className="text-xs text-purple-800">AI is handling your ticket</p>
              </div>
              <button onClick={handleTransfer} disabled={transferring}
                className="text-xs text-purple-700 bg-purple-100 hover:bg-purple-200 px-2.5 py-1 rounded-lg flex items-center gap-1 disabled:opacity-50">
                <ArrowRightLeft className="h-3 w-3" /> Transfer to human
              </button>
            </div>
          )}

          {isResolved && (
            <div className="mx-4 mb-2 rounded-xl border border-green-100 bg-green-50 px-4 py-2 flex items-center gap-2">
              <CheckCircle className="h-3.5 w-3.5 text-green-500 flex-shrink-0" />
              <p className="text-xs text-green-700">Ticket {ticket.status} — replying will reopen it automatically.</p>
            </div>
          )}
        </div>

        {/* ── Bottom compose area ── */}
        <div className="flex-shrink-0 bg-white border-t border-gray-200 shadow-sm">
          {/* Attachments */}
          <AttachmentArea ticketId={id} currentUserId={user?.id} isAgent={isAgent} />

          {/* Smart reply (agents) */}
          {isAgent && <SmartReplyPanel ticket={ticket} onUse={text => setReply(text)} />}

          {/* Compose box */}
          <div className="px-4 py-3">
            {isAgent && (
              <div className="flex items-center gap-3 mb-2">
                <label className="flex items-center gap-1.5 text-xs text-gray-500 cursor-pointer select-none">
                  <input type="checkbox" checked={isInternal} onChange={e => setIsInternal(e.target.checked)} className="rounded" />
                  <Lock className="h-3 w-3" /> Internal note
                </label>
                {isInternal && <span className="text-xs text-yellow-600 bg-yellow-50 border border-yellow-200 px-2 py-0.5 rounded-full">Hidden from customer</span>}
                {isAgent && (
                  <span className="text-xs text-gray-400 ml-auto flex items-center gap-1">
                    <Zap className="h-3 w-3" /> Type <kbd className="bg-gray-100 px-1 rounded font-mono">/</kbd> for quick replies
                  </span>
                )}
              </div>
            )}

            {/* Textarea with canned picker */}
            <div className="relative">
              {showCanned && isAgent && (
                <CannedPicker
                  companyId={ticket.company_id}
                  query={cannedQuery}
                  onSelect={selectCanned}
                  onClose={() => setShowCanned(false)}
                />
              )}
              <div className={`flex items-end gap-2 rounded-xl border-2 transition-colors px-3 py-2 ${
                isInternal ? 'border-yellow-300 bg-yellow-50'
                : reply.trim() ? 'border-brand-400 bg-white'
                : 'border-gray-200 bg-white hover:border-gray-300'
              }`}>
                <textarea
                  ref={textareaRef}
                  className="flex-1 text-sm resize-none focus:outline-none bg-transparent min-h-[44px] max-h-[140px]"
                  placeholder={
                    isInternal ? 'Internal note — not visible to customer…'
                    : isResolved ? 'Reply to reopen this ticket…'
                    : isAgent ? 'Reply… (/ for canned, ⌘+Enter to send)'
                    : 'Write a reply…'
                  }
                  value={reply}
                  onChange={handleReplyChange}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !showCanned) sendReply()
                    if (e.key === 'Escape') setShowCanned(false)
                  }}
                  rows={1}
                />
                <button
                  onClick={sendReply}
                  disabled={sending || !reply.trim()}
                  className={`flex-shrink-0 h-8 w-8 rounded-lg flex items-center justify-center transition-all ${
                    reply.trim() && !sending
                      ? 'bg-brand-600 text-white hover:bg-brand-700 shadow-sm'
                      : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                  }`}
                >
                  {sending ? <Spinner /> : <Send className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Right sidebar ── */}
      {isAgent && (
        <div className="w-56 border-l border-gray-200 bg-white flex flex-col overflow-y-auto flex-shrink-0 shadow-sm">
          <div className="p-4 space-y-4">

            {/* Mode toggle */}
            <div>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Mode</h3>
              <div className={`rounded-xl px-3 py-2.5 flex items-center gap-2 mb-1.5 ${isHumanMode ? 'bg-blue-50 border border-blue-100' : 'bg-purple-50 border border-purple-100'}`}>
                {isHumanMode
                  ? <><UserCheck className="h-4 w-4 text-blue-600 flex-shrink-0" /><span className="text-xs font-medium text-blue-800">Human handling</span></>
                  : <><Bot className="h-4 w-4 text-purple-600 flex-shrink-0" /><span className="text-xs font-medium text-purple-800">AI handling</span></>
                }
              </div>
              <button onClick={isHumanMode ? handleReactivate : handleTransfer}
                className="w-full text-xs text-gray-500 hover:text-gray-800 py-1 hover:bg-gray-50 rounded-lg transition-colors">
                {isHumanMode ? '↩ Re-enable AI' : 'Transfer to human →'}
              </button>
            </div>

            {/* Status */}
            <div>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Status</h3>
              <select className="input text-xs py-1.5" value={ticket.status} onChange={e => updateStatus(e.target.value)}>
                {['open','in_progress','waiting','resolved','closed'].map(s => (
                  <option key={s} value={s}>{s.replace('_',' ')}</option>
                ))}
              </select>
            </div>

            {/* Assign */}
            <div>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Assign to</h3>
              <select className="input text-xs py-1.5" value={ticket.assigned_to_id || ''} onChange={e => assignAgent(e.target.value)}>
                <option value="">Unassigned</option>
                {agents.map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
              </select>
            </div>

            {/* Customer */}
            <div>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Customer</h3>
              <div className="flex items-center gap-2 mb-2">
                <div className="h-8 w-8 bg-gradient-to-br from-brand-400 to-brand-600 rounded-full flex items-center justify-center flex-shrink-0">
                  <span className="text-xs font-bold text-white">{ticket.customer?.full_name?.charAt(0)?.toUpperCase()}</span>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-gray-900 truncate">{ticket.customer?.full_name}</p>
                  <p className="text-xs text-gray-400 truncate">{ticket.customer?.email}</p>
                </div>
              </div>
              {ticket.customer_id && <CustomerHistoryPanel customerId={ticket.customer_id} />}
            </div>

            {/* Details */}
            <div>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Details</h3>
              <dl className="space-y-2">
                {[
                  ['Priority', <PriorityBadge priority={ticket.priority} />],
                  ['Category', <span className="text-xs text-gray-600 capitalize">{ticket.category?.replace('_',' ')}</span>],
                  ['Created', <span className="text-xs text-gray-500">{timeAgo(ticket.created_at)}</span>],
                  ...(sla ? [['SLA', <span className={`text-xs font-medium ${sla.status === 'breached' ? 'text-red-600' : sla.status === 'at_risk' ? 'text-orange-500' : 'text-green-600'}`}>{sla.status === 'breached' ? 'Overdue' : sla.status === 'at_risk' ? `${sla.minutes_until_due}m` : 'On track'}</span>]] : []),
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-2">
                    <dt className="text-xs text-gray-400 flex-shrink-0">{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* Activity */}
            <div>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Timeline</h3>
              <ActivityTimeline ticketId={id} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}