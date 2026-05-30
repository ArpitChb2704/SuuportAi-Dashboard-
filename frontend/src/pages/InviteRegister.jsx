import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { invitesApi } from '../api/client'
import { useAuthStore } from '../store/auth'
import { Input } from '../components/ui'
import { Bot, CheckCircle, XCircle, Loader2 } from 'lucide-react'
import toast from 'react-hot-toast'

export default function InviteRegisterPage() {
  const { token } = useParams()
  const navigate = useNavigate()
  const { setAuth } = useAuthStore()

  const [invite, setInvite] = useState(null)   // validated invite info
  const [error, setError] = useState(null)
  const [validating, setValidating] = useState(true)
  const [form, setForm] = useState({ full_name: '', email: '', password: '' })
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    invitesApi.validate(token)
      .then((res) => {
        setInvite(res.data)
        if (res.data.email) setForm((f) => ({ ...f, email: res.data.email }))
      })
      .catch((err) => setError(err.response?.data?.detail || 'Invalid invite link'))
      .finally(() => setValidating(false))
  }, [token])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (form.password.length < 8) {
      toast.error('Password must be at least 8 characters')
      return
    }
    setLoading(true)
    try {
      const res = await invitesApi.register({ ...form, token })
      setAuth(res.data.user, res.data.access_token)
      toast.success(`Welcome to ${invite.company.name}!`)
      navigate('/dashboard')
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  if (validating) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="h-8 w-8 text-brand-600 animate-spin" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="text-center max-w-md">
          <div className="inline-flex items-center justify-center h-14 w-14 bg-red-100 rounded-2xl mb-4">
            <XCircle className="h-8 w-8 text-red-600" />
          </div>
          <h1 className="text-xl font-semibold text-gray-900 mb-2">Invalid invite</h1>
          <p className="text-sm text-gray-500 mb-6">{error}</p>
          <Link to="/login" className="btn-secondary text-sm">Back to login</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center h-12 w-12 bg-brand-600 rounded-xl mb-4">
            <Bot className="h-7 w-7 text-white" />
          </div>
          <div className="inline-flex items-center gap-2 bg-green-50 text-green-700 text-xs font-medium px-3 py-1.5 rounded-full mb-3">
            <CheckCircle className="h-3.5 w-3.5" />
            Valid invite
          </div>
          <h1 className="text-2xl font-semibold text-gray-900">Join {invite.company.name}</h1>
          <p className="text-sm text-gray-500 mt-1">
            You've been invited as a{' '}
            <span className="font-medium capitalize text-brand-700">{invite.role}</span>
          </p>
        </div>

        <div className="card p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Full name"
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder="Your name"
              required
            />
            <Input
              label="Email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="you@example.com"
              required
              // Lock if invite was for a specific email
              readOnly={!!invite.email}
              className={invite.email ? 'bg-gray-50 cursor-not-allowed' : ''}
            />
            <Input
              label="Password"
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="At least 8 characters"
              required
              minLength={8}
            />
            <button type="submit" className="btn-primary w-full" disabled={loading}>
              {loading ? 'Creating account…' : `Join ${invite.company.name}`}
            </button>
          </form>
        </div>

        <p className="mt-4 text-center text-sm text-gray-400">
          Already have an account?{' '}
          <Link to="/login" className="text-brand-600 hover:underline">Sign in</Link>
        </p>
      </div>
    </div>
  )
}