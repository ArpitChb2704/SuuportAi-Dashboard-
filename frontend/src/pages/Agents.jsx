import { useState, useEffect } from 'react'
import { invitesApi, companiesApi } from '../api/client'
import { useAuthStore } from '../store/auth'
import { PageLoader, EmptyState } from '../components/ui'
import {
  Users, Plus, Copy, Trash2, Clock, CheckCircle, XCircle,
  Mail, Crown, UserCheck, RefreshCw, Link as LinkIcon
} from 'lucide-react'
import toast from 'react-hot-toast'
import { timeAgo } from '../lib/utils'

function InviteRow({ invite, onRevoke }) {
  const isExpired = new Date(invite.expires_at) < new Date()
  const inviteUrl = `${window.location.origin}/invite/${invite.token}`

  const copyLink = () => {
    navigator.clipboard.writeText(inviteUrl)
    toast.success('Invite link copied!')
  }

  return (
    <div className="flex items-center gap-4 px-5 py-3.5">
      <div className="h-8 w-8 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0">
        <Mail className="h-4 w-4 text-gray-400" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <p className="text-sm font-medium text-gray-900 truncate">
            {invite.email || 'Open invite (any email)'}
          </p>
          <span className={`badge text-xs capitalize ${
            invite.role === 'admin' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'
          }`}>
            {invite.role}
          </span>
          {invite.used ? (
            <span className="badge bg-green-100 text-green-700 flex items-center gap-1">
              <CheckCircle className="h-3 w-3" /> Used
            </span>
          ) : isExpired ? (
            <span className="badge bg-red-100 text-red-700 flex items-center gap-1">
              <XCircle className="h-3 w-3" /> Expired
            </span>
          ) : (
            <span className="badge bg-yellow-100 text-yellow-700 flex items-center gap-1">
              <Clock className="h-3 w-3" /> Pending
            </span>
          )}
        </div>
        <p className="text-xs text-gray-400">
          Created {timeAgo(invite.created_at)} · Expires {timeAgo(invite.expires_at)}
        </p>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        {!invite.used && !isExpired && (
          <button
            onClick={copyLink}
            className="flex items-center gap-1.5 text-xs text-brand-600 hover:text-brand-800 bg-brand-50 hover:bg-brand-100 px-2.5 py-1.5 rounded-lg transition-colors"
          >
            <Copy className="h-3.5 w-3.5" /> Copy link
          </button>
        )}
        <button
          onClick={() => onRevoke(invite.id)}
          className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
          title="Revoke invite"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

function AgentRow({ agent, onRemove, isSelf }) {
  const RoleIcon = agent.role === 'admin' ? Crown : UserCheck

  return (
    <div className="flex items-center gap-4 px-5 py-3.5 group">
      <div className={`h-9 w-9 rounded-full flex items-center justify-center flex-shrink-0 ${
        agent.is_active === false ? 'bg-gray-100' : 'bg-brand-100'
      }`}>
        <span className={`text-sm font-semibold ${agent.is_active === false ? 'text-gray-400' : 'text-brand-700'}`}>
          {agent.full_name?.charAt(0)?.toUpperCase()}
        </span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <p className={`text-sm font-medium ${agent.is_active === false ? 'text-gray-400 line-through' : 'text-gray-900'}`}>
            {agent.full_name}
          </p>
          <span className={`badge text-xs capitalize flex items-center gap-1 ${
            agent.role === 'admin' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'
          }`}>
            <RoleIcon className="h-3 w-3" /> {agent.role}
          </span>
          {isSelf && <span className="badge bg-gray-100 text-gray-500 text-xs">You</span>}
          {agent.is_active === false && <span className="badge bg-red-50 text-red-500 text-xs">Removed</span>}
        </div>
        <p className="text-xs text-gray-400">{agent.email}</p>
      </div>
      {!isSelf && agent.is_active !== false && (
        <button
          onClick={() => onRemove(agent)}
          className="opacity-0 group-hover:opacity-100 p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
          title="Remove agent"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}

function CreateInviteModal({ onClose, onCreate }) {
  const [form, setForm] = useState({ email: '', role: 'agent', expires_hours: 48 })
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    try {
      const payload = {
        role: form.role,
        expires_hours: form.expires_hours,
        ...(form.email ? { email: form.email } : {}),
      }
      await onCreate(payload)
      onClose()
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
        <h2 className="text-base font-semibold text-gray-900 mb-4">Create invite link</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Email <span className="text-gray-400 font-normal">(optional — leave blank for open invite)</span>
            </label>
            <input
              type="email"
              className="input"
              placeholder="agent@company.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
            <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="agent">Agent</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Expires after</label>
            <select className="input" value={form.expires_hours} onChange={(e) => setForm({ ...form, expires_hours: parseInt(e.target.value) })}>
              <option value={24}>24 hours</option>
              <option value={48}>48 hours</option>
              <option value={168}>7 days</option>
              <option value={720}>30 days</option>
            </select>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
            <button type="submit" className="btn-primary flex-1" disabled={loading}>
              {loading ? 'Creating…' : 'Create invite'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function AgentsPage() {
  const { user } = useAuthStore()
  const [agents, setAgents] = useState([])
  const [invites, setInvites] = useState([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [newInviteUrl, setNewInviteUrl] = useState(null)

  const load = async () => {
    try {
      const [agentsRes, invitesRes] = await Promise.all([
        companiesApi.agents(user.company_id),
        invitesApi.list(),
      ])
      setAgents(agentsRes.data)
      setInvites(invitesRes.data)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const handleRemoveAgent = async (agent) => {
    if (!confirm(`Remove ${agent.full_name} from your team? They will lose access immediately.`)) return
    try {
      await companiesApi.removeAgent(user.company_id, agent.id)
      toast.success(`${agent.full_name} has been removed`)
      load()
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to remove agent')
    }
  }

  const handleCreate = async (form) => {
    const res = await invitesApi.create(form)
    const url = `${window.location.origin}/invite/${res.data.token}`
    setNewInviteUrl(url)
    toast.success('Invite created!')
    load()
  }

  const handleRevoke = async (id) => {
    if (!confirm('Revoke this invite? The link will no longer work.')) return
    await invitesApi.revoke(id)
    toast.success('Invite revoked')
    load()
  }

  const pendingInvites = invites.filter(i => !i.used && !i.expired)
  const usedOrExpired = invites.filter(i => i.used || i.expired)

  if (loading) return <PageLoader />

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Team & Agents</h1>
          <p className="text-sm text-gray-500">Manage your support team and invite new agents</p>
        </div>
        <button onClick={() => setShowModal(true)} className="btn-primary text-sm flex items-center gap-1.5">
          <Plus className="h-4 w-4" /> Invite agent
        </button>
      </div>

      {/* New invite URL banner */}
      {newInviteUrl && (
        <div className="mb-5 card p-4 border-brand-200 bg-brand-50">
          <div className="flex items-start gap-3">
            <LinkIcon className="h-5 w-5 text-brand-600 flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-brand-900 mb-1">Invite link created</p>
              <p className="text-xs text-brand-700 font-mono bg-white/70 rounded px-2 py-1 truncate">{newInviteUrl}</p>
            </div>
            <button
              onClick={() => { navigator.clipboard.writeText(newInviteUrl); toast.success('Copied!') }}
              className="btn-primary text-xs flex-shrink-0 flex items-center gap-1"
            >
              <Copy className="h-3.5 w-3.5" /> Copy
            </button>
            <button onClick={() => setNewInviteUrl(null)} className="text-brand-400 hover:text-brand-700 ml-1">
              <XCircle className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Current team */}
      <div className="card mb-5">
        <div className="px-5 py-3.5 border-b border-gray-100 flex items-center gap-2">
          <Users className="h-4 w-4 text-gray-400" />
          <h2 className="font-medium text-gray-900 text-sm">Current team ({agents.length})</h2>
        </div>
        {agents.length === 0 ? (
          <div className="py-8 text-center text-sm text-gray-400">No agents yet</div>
        ) : (
          <div className="divide-y divide-gray-50">
            {agents.map((agent) => <AgentRow key={agent.id} agent={agent} onRemove={handleRemoveAgent} isSelf={agent.id === user?.id} />)}
          </div>
        )}
      </div>

      {/* Pending invites */}
      <div className="card mb-5">
        <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-gray-400" />
            <h2 className="font-medium text-gray-900 text-sm">
              Pending invites {pendingInvites.length > 0 && `(${pendingInvites.length})`}
            </h2>
          </div>
          <button onClick={load} className="text-gray-400 hover:text-gray-600">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
        {pendingInvites.length === 0 ? (
          <div className="py-8 text-center text-sm text-gray-400">
            No pending invites. Click <strong>Invite agent</strong> to create one.
          </div>
        ) : (
          <div className="divide-y divide-gray-50">
            {pendingInvites.map((invite) => (
              <InviteRow key={invite.id} invite={invite} onRevoke={handleRevoke} />
            ))}
          </div>
        )}
      </div>

      {/* Used / expired */}
      {usedOrExpired.length > 0 && (
        <div className="card">
          <div className="px-5 py-3.5 border-b border-gray-100">
            <h2 className="font-medium text-sm text-gray-400">Used / expired invites</h2>
          </div>
          <div className="divide-y divide-gray-50">
            {usedOrExpired.map((invite) => (
              <InviteRow key={invite.id} invite={invite} onRevoke={handleRevoke} />
            ))}
          </div>
        </div>
      )}

      {showModal && (
        <CreateInviteModal
          onClose={() => setShowModal(false)}
          onCreate={handleCreate}
        />
      )}
    </div>
  )
}