import { useState, useEffect } from 'react'
import { kbApi } from '../api/client'
import { useAuthStore } from '../store/auth'
import { PageLoader, EmptyState, Input, Textarea } from '../components/ui'
import { BookOpen, Plus, Edit2, Trash2, RefreshCw, Database, AlertTriangle } from 'lucide-react'
import toast from 'react-hot-toast'
import { timeAgo } from '../lib/utils'

function ArticleForm({ initial, onSave, onCancel }) {
  const [form, setForm] = useState(
    initial || { title: '', content: '', category: '', is_published: true }
  )
  const [saving, setSaving] = useState(false)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true)
    try { await onSave(form) } finally { setSaving(false) }
  }

  return (
    <form onSubmit={handleSubmit} className="card p-5 space-y-4">
      <Input label="Title" value={form.title} onChange={set('title')} placeholder="Article title" required />
      <Textarea
        label="Content"
        value={form.content}
        onChange={set('content')}
        placeholder="Write your KB article here — the more detail, the better the AI can answer questions from it."
        rows={6}
        required
      />
      <div className="grid grid-cols-2 gap-4">
        <Input label="Category (optional)" value={form.category} onChange={set('category')} placeholder="e.g. Billing, Setup" />
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
          <label className="flex items-center gap-2 cursor-pointer mt-2">
            <input
              type="checkbox"
              checked={form.is_published}
              onChange={(e) => setForm({ ...form, is_published: e.target.checked })}
              className="rounded"
            />
            <span className="text-sm text-gray-700">Published (visible to AI)</span>
          </label>
        </div>
      </div>
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onCancel} className="btn-secondary text-sm">Cancel</button>
        <button type="submit" className="btn-primary text-sm" disabled={saving}>
          {saving ? 'Saving…' : 'Save article'}
        </button>
      </div>
    </form>
  )
}

export default function KnowledgeBasePage() {
  const { user } = useAuthStore()
  const [articles, setArticles] = useState([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(null)
  const [syncing, setSyncing] = useState(false)
  const [syncInfo, setSyncInfo] = useState(null)

  const load = async () => {
    try {
      // Load with published_only=false so agents see drafts too
      const res = await kbApi.listAll(user.company_id)
      setArticles(res.data)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const handleCreate = async (form) => {
    await kbApi.create(user.company_id, form)
    toast.success('Article saved and added to AI knowledge base')
    setCreating(false)
    load()
  }

  const handleUpdate = async (id, form) => {
    await kbApi.update(user.company_id, id, form)
    toast.success('Article updated')
    setEditing(null)
    load()
  }

  const handleDelete = async (id) => {
    if (!confirm('Delete this article? It will be removed from the AI knowledge base.')) return
    await kbApi.delete(user.company_id, id)
    toast.success('Article deleted')
    load()
  }

  const handleResync = async () => {
    setSyncing(true)
    try {
      const res = await kbApi.resync(user.company_id)
      setSyncInfo(res.data)
      toast.success(res.data.message)
    } catch (err) {
      toast.error('Resync failed — check console for details')
    } finally {
      setSyncing(false)
    }
  }

  if (loading) return <PageLoader />

  return (
    <div className="p-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Knowledge Base</h1>
          <p className="text-sm text-gray-500">Articles are embedded into the AI vector store and used to answer customer questions.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleResync}
            disabled={syncing}
            title="Re-embed all articles into the AI vector store. Use this if the AI isn't finding your articles."
            className="btn-secondary text-sm flex items-center gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing…' : 'Resync AI'}
          </button>
          <button onClick={() => setCreating(true)} className="btn-primary text-sm flex items-center gap-1.5">
            <Plus className="h-4 w-4" /> New article
          </button>
        </div>
      </div>

      {/* Sync status banner */}
      {syncInfo && (
        <div className="mb-4 bg-green-50 border border-green-200 rounded-xl p-3 flex items-center gap-3 text-sm text-green-800">
          <Database className="h-4 w-4 flex-shrink-0" />
          <div>
            <span className="font-medium">Sync complete.</span> {syncInfo.synced} articles embedded.
            Vector store has <strong>{syncInfo.total_in_vector_store}</strong> documents.
            {syncInfo.errors > 0 && <span className="text-orange-600 ml-1">({syncInfo.errors} errors)</span>}
          </div>
          <button onClick={() => setSyncInfo(null)} className="ml-auto text-green-600 hover:text-green-800 text-xs">Dismiss</button>
        </div>
      )}

      {/* AI tip if no articles */}
      {articles.length === 0 && !creating && (
        <div className="mb-4 bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-3 text-sm text-amber-800">
          <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
          <p>
            <strong>No articles yet.</strong> Without knowledge base articles, the AI support chat won't be able to answer company-specific questions. Add articles describing your products, processes, FAQs, and policies.
          </p>
        </div>
      )}

      {/* Create form */}
      {creating && (
        <div className="mb-6">
          <ArticleForm onSave={handleCreate} onCancel={() => setCreating(false)} />
        </div>
      )}

      {/* Articles list */}
      {articles.length === 0 && !creating ? (
        <div className="card">
          <EmptyState
            icon={BookOpen}
            title="No articles yet"
            description="Add KB articles — they're used by the AI to answer customer questions automatically."
            action={<button onClick={() => setCreating(true)} className="btn-primary text-sm">Add first article</button>}
          />
        </div>
      ) : (
        <div className="space-y-3">
          {articles.map((article) => (
            <div key={article.id} className="card">
              {editing === article.id ? (
                <div className="p-5">
                  <ArticleForm
                    initial={article}
                    onSave={(form) => handleUpdate(article.id, form)}
                    onCancel={() => setEditing(null)}
                  />
                </div>
              ) : (
                <div className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <h3 className="font-medium text-gray-900">{article.title}</h3>
                        {article.category && (
                          <span className="badge bg-gray-100 text-gray-600">{article.category}</span>
                        )}
                        <span className={`badge ${article.is_published ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                          {article.is_published ? 'Published' : 'Draft'}
                        </span>
                        {article.vector_id ? (
                          <span className="badge bg-purple-50 text-purple-700 flex items-center gap-1">
                            <Database className="h-3 w-3" /> In AI store
                          </span>
                        ) : (
                          <span className="badge bg-orange-50 text-orange-700">Not in AI store — resync needed</span>
                        )}
                      </div>
                      <p className="text-sm text-gray-500 line-clamp-2">{article.content}</p>
                      <p className="text-xs text-gray-400 mt-2">{timeAgo(article.created_at)}</p>
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        onClick={() => setEditing(article.id)}
                        className="p-1.5 text-gray-400 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-colors"
                        title="Edit"
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(article.id)}
                        className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
