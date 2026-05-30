import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ticketsApi, companiesApi } from '../api/client'
import { useAuthStore } from '../store/auth'
import { Input, Textarea, Select } from '../components/ui'
import toast from 'react-hot-toast'

export default function NewTicketPage() {
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const [companies, setCompanies] = useState([])
  const [loading, setLoading] = useState(false)
  const [form, setForm] = useState({
    title: '',
    description: '',
    company_id: '',
    priority: 'medium',
    category: 'general',
  })

  useEffect(() => {
    companiesApi.list().then((res) => setCompanies(res.data))
  }, [])

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.company_id) return toast.error('Please select a company')
    setLoading(true)
    try {
      const res = await ticketsApi.create({ ...form, company_id: parseInt(form.company_id) })
      toast.success('Ticket submitted! Our AI is analyzing it.')
      navigate(`/tickets/${res.data.id}`)
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to create ticket')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-gray-900">Submit a support ticket</h1>
        <p className="text-sm text-gray-500">Our AI will analyze your issue and suggest solutions instantly.</p>
      </div>

      <div className="card p-6">
        <form onSubmit={handleSubmit} className="space-y-5">
          <Select label="Company" value={form.company_id} onChange={set('company_id')} required>
            <option value="">Select company…</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>

          <Input
            label="Subject"
            placeholder="Brief summary of your issue"
            value={form.title}
            onChange={set('title')}
            required
          />

          <Textarea
            label="Description"
            placeholder="Describe your issue in detail. The more context you provide, the better our AI can help."
            value={form.description}
            onChange={set('description')}
            rows={5}
            required
          />

          <div className="grid grid-cols-2 gap-4">
            <Select label="Priority" value={form.priority} onChange={set('priority')}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </Select>
            <Select label="Category" value={form.category} onChange={set('category')}>
              <option value="general">General</option>
              <option value="billing">Billing</option>
              <option value="technical">Technical</option>
              <option value="bug">Bug</option>
              <option value="feature_request">Feature Request</option>
              <option value="other">Other</option>
            </Select>
          </div>

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={() => navigate(-1)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary flex-1" disabled={loading}>
              {loading ? 'Submitting…' : 'Submit ticket'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
