import { useState, useEffect } from 'react'
import { cannedApi } from '../api/client'
import { useAuthStore } from '../store/auth'
import { PageLoader, EmptyState, Input, Textarea } from '../components/ui'
import { Zap, Plus, Edit2, Trash2, Search, X, Check } from 'lucide-react'
import toast from 'react-hot-toast'
import { timeAgo } from '../lib/utils'

function CannedForm({ initial, onSave, onCancel }) {
  const [form, setForm] = useState(
    initial || { title: '', shortcut: '', content: '', category: '' }
  )
  const [saving, setSaving] = useState(false)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.shortcut.trim() || !form.title.trim() || !form.content.trim()) {
      toast.error('Title, shortcut and content are required')
      return
    }
    setSaving(true)
    try { await onSave(form) } finally { setSaving(false) }
  }

  return (
    <form onSubmit={handleSubmit} className="card p-5 space-y-4 border-brand-200 bg-brand-50/30">
      <div className="grid grid-cols-2 gap-4">
        <Input
          label="Title"
          value={form.title}
          onChange={set('title')}
          placeholder="e.g. Greeting message"
          required
        />
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Shortcut <span className="text-gray-400 font-normal">(type / to trigger)</span>
          </label>
          <div className="relative">
            <span className="absolute left-3 top-2 text-gray-400 text-sm">/</span>
            <input
              className="input pl-6"
              value={form.shortcut.replace(/^\//, '')}
              onChange={(e) => setForm({ ...form, shortcut: `/${e.target.value}` })}
              placeholder="greet"
              required
            />
          </div>
        </div>
      </div>
      <Textarea
        label="Reply content"
        value={form.content}
        onChange={set('content')}
        placeholder="Write the full reply text that will be inserted…"
        rows={4}
        required
      />
      <Input
        label="Category (optional)"
        value={form.category}
        onChange={set('category')}
        placeholder="e.g. Billing, Technical, Greeting"
      />
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onCancel} className="btn-secondary text-sm">Cancel</button>
        <button type="submit" className="btn-primary text-sm" disabled={saving}>
          {saving ? 'Saving…' : initial ? 'Update' : 'Create response'}
        </button>
      </div>
    </form>
  )
}

export default function CannedResponsesPage() {
  const { user } = useAuthStore()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(null)
  const [search, setSearch] = useState('')
  const [searching, setSearching] = useState(false)

  const load = async (q = '') => {
    try {
      const res = await cannedApi.list(user.company_id, q || undefined)
      setItems(res.data)
    } finally {
      setLoading(false)
      setSearching(false)
    }
  }

  useEffect(() => { load() }, [])

  useEffect(() => {
    const t = setTimeout(() => { setSearching(true); load(search) }, 300)
    return () => clearTimeout(t)
  }, [search])

  const handleCreate = async (form) => {
    await cannedApi.create(user.company_id, form)
    toast.success('Canned response created')
    setCreating(false)
    load()
  }

  const handleUpdate = async (id, form) => {
    await cannedApi.update(user.company_id, id, form)
    toast.success('Updated')
    setEditing(null)
    load()
  }

  const handleDelete = async (id, title) => {
    if (!confirm(`Delete "${title}"?`)) return
    await cannedApi.delete(user.company_id, id)
    toast.success('Deleted')
    load()
  }

  // Group by category
  const grouped = items.reduce((acc, item) => {
    const cat = item.category || 'Uncategorized'
    if (!acc[cat]) acc[cat] = []
    acc[cat].push(item)
    return acc
  }, {})

  if (loading) return <PageLoader />

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Canned Responses</h1>
          <p className="text-sm text-gray-500">
            Type <kbd className="bg-gray-100 px-1.5 py-0.5 rounded text-xs font-mono">/</kbd> in the reply box to use these
          </p>
        </div>
        <button onClick={() => setCreating(true)} className="btn-primary text-sm flex items-center gap-1.5">
          <Plus className="h-4 w-4" /> New response
        </button>
      </div>

      {/* Search */}
      <div className="relative mb-5">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
        <input
          className="input pl-9 pr-8"
          placeholder="Search by title, shortcut or content…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {search && (
          <button onClick={() => setSearch('')} className="absolute right-3 top-2.5 text-gray-400 hover:text-gray-600">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Create form */}
      {creating && (
        <div className="mb-6">
          <CannedForm onSave={handleCreate} onCancel={() => setCreating(false)} />
        </div>
      )}

      {/* Empty state */}
      {items.length === 0 && !creating && (
        <div className="card">
          <EmptyState
            icon={Zap}
            title="No canned responses yet"
            description="Create responses for common questions. Type / in any reply box to use them."
            action={<button onClick={() => setCreating(true)} className="btn-primary text-sm">Create first response</button>}
          />
        </div>
      )}

      {/* Grouped list */}
      <div className="space-y-5">
        {Object.entries(grouped).map(([category, catItems]) => (
          <div key={category}>
            <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2 px-1">{category}</h3>
            <div className="card divide-y divide-gray-50">
              {catItems.map((item) => (
                <div key={item.id}>
                  {editing === item.id ? (
                    <div className="p-4">
                      <CannedForm
                        initial={item}
                        onSave={(form) => handleUpdate(item.id, form)}
                        onCancel={() => setEditing(null)}
                      />
                    </div>
                  ) : (
                    <div className="flex items-start gap-4 px-5 py-4 group hover:bg-gray-50/50 transition-colors">
                      <div className="flex-shrink-0 mt-0.5">
                        <span className="inline-flex items-center bg-brand-50 text-brand-700 border border-brand-100 rounded-lg px-2 py-1 text-xs font-mono font-semibold">
                          {item.shortcut}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 mb-1">{item.title}</p>
                        <p className="text-xs text-gray-500 line-clamp-2 leading-relaxed">{item.content}</p>
                        <p className="text-xs text-gray-400 mt-1.5">{timeAgo(item.created_at)}</p>
                      </div>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                        <button
                          onClick={() => setEditing(item.id)}
                          className="p-1.5 text-gray-400 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-colors"
                          title="Edit"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(item.id, item.title)}
                          className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                          title="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}