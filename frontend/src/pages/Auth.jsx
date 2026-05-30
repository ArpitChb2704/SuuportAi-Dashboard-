import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { authApi } from '../api/client'
import { useAuthStore } from '../store/auth'
import { Input } from '../components/ui'
import { Bot, Eye, EyeOff } from 'lucide-react'
import toast from 'react-hot-toast'

export function LoginPage() {
  const [form, setForm] = useState({ email: '', password: '' })
  const [loading, setLoading] = useState(false)
  const [showPw, setShowPw] = useState(false)
  const { setAuth } = useAuthStore()
  const navigate = useNavigate()

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await authApi.login(form)
      setAuth(res.data.user, res.data.access_token)
      const role = res.data.user.role
      navigate(role === 'customer' ? '/my-tickets' : '/dashboard')
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell title="Welcome back" subtitle="Sign in to your account">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Email"
          type="email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          placeholder="you@example.com"
          required
        />
        <div className="relative">
          <Input
            label="Password"
            type={showPw ? 'text' : 'password'}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="••••••••"
            required
          />
          <button
            type="button"
            onClick={() => setShowPw(!showPw)}
            className="absolute right-3 top-8 text-gray-400"
          >
            {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        <button type="submit" className="btn-primary w-full" disabled={loading}>
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <div className="mt-6 text-center text-sm text-gray-500 space-y-1">
        <p>
          New customer?{' '}
          <Link to="/register/customer" className="text-brand-600 hover:underline font-medium">
            Create account
          </Link>
        </p>
        <p>
          Register your company?{' '}
          <Link to="/register/company" className="text-brand-600 hover:underline font-medium">
            Get started
          </Link>
        </p>
      </div>
    </AuthShell>
  )
}

export function RegisterCustomerPage() {
  const [form, setForm] = useState({ full_name: '', email: '', password: '' })
  const [loading, setLoading] = useState(false)
  const { setAuth } = useAuthStore()
  const navigate = useNavigate()

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await authApi.registerCustomer(form)
      setAuth(res.data.user, res.data.access_token)
      toast.success('Account created!')
      navigate('/my-tickets')
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell title="Create account" subtitle="Get support from our team">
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
        />
        <Input
          label="Password"
          type="password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          placeholder="Min 8 characters"
          required
          minLength={8}
        />
        <button type="submit" className="btn-primary w-full" disabled={loading}>
          {loading ? 'Creating…' : 'Create account'}
        </button>
      </form>
      <p className="mt-4 text-center text-sm text-gray-500">
        Already have an account?{' '}
        <Link to="/login" className="text-brand-600 hover:underline">Sign in</Link>
      </p>
    </AuthShell>
  )
}

export function RegisterCompanyPage() {
  const [form, setForm] = useState({
    name: '', description: '', website: '', support_email: '',
    admin_email: '', admin_password: '', admin_name: '',
  })
  const [loading, setLoading] = useState(false)
  const { setAuth } = useAuthStore()
  const navigate = useNavigate()

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await authApi.registerCompany(form)
      setAuth(res.data.user, res.data.access_token)
      toast.success('Company registered! Welcome.')
      navigate('/dashboard')
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  const field = (key, label, props = {}) => (
    <Input
      label={label}
      value={form[key]}
      onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      {...props}
    />
  )

  return (
    <AuthShell title="Register your company" subtitle="Set up your support portal in minutes">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Company details</div>
        {field('name', 'Company name', { placeholder: 'Acme Corp', required: true })}
        {field('description', 'Description', { placeholder: 'What does your company do?' })}
        {field('website', 'Website', { placeholder: 'https://example.com', type: 'url' })}
        {field('support_email', 'Support email', { placeholder: 'support@example.com', type: 'email' })}

        <div className="text-xs font-semibold text-gray-400 uppercase tracking-wide pt-2">Admin account</div>
        {field('admin_name', 'Your name', { placeholder: 'Admin name', required: true })}
        {field('admin_email', 'Admin email', { placeholder: 'admin@example.com', type: 'email', required: true })}
        {field('admin_password', 'Password', { placeholder: 'Min 8 characters', type: 'password', required: true, minLength: 8 })}

        <button type="submit" className="btn-primary w-full" disabled={loading}>
          {loading ? 'Registering…' : 'Register company'}
        </button>
      </form>
      <p className="mt-4 text-center text-sm text-gray-500">
        Already registered?{' '}
        <Link to="/login" className="text-brand-600 hover:underline">Sign in</Link>
      </p>
    </AuthShell>
  )
}

function AuthShell({ title, subtitle, children }) {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center h-12 w-12 bg-brand-600 rounded-xl mb-4">
            <Bot className="h-7 w-7 text-white" />
          </div>
          <h1 className="text-2xl font-semibold text-gray-900">{title}</h1>
          <p className="text-sm text-gray-500 mt-1">{subtitle}</p>
        </div>
        <div className="card p-6">{children}</div>
      </div>
    </div>
  )
}
