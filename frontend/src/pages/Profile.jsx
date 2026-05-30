import { useState } from 'react'
import { useAuthStore } from '../store/auth'
import { authApi } from '../api/client'
import { Input } from '../components/ui'
import { User, Mail, Shield, Building2, Calendar, KeyRound, CheckCircle } from 'lucide-react'
import toast from 'react-hot-toast'
import { formatDate } from '../lib/utils'

function InfoRow({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-4 py-3 border-b border-gray-50 last:border-0">
      <div className="h-8 w-8 bg-gray-100 rounded-lg flex items-center justify-center flex-shrink-0">
        <Icon className="h-4 w-4 text-gray-500" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs text-gray-400 mb-0.5">{label}</p>
        <p className="text-sm font-medium text-gray-900 truncate">{value || '—'}</p>
      </div>
    </div>
  )
}

export default function ProfilePage() {
  const { user, setAuth, token } = useAuthStore()
  const [editName, setEditName] = useState(false)
  const [newName, setNewName] = useState(user?.full_name || '')
  const [savingName, setSavingName] = useState(false)

  const [pwForm, setPwForm] = useState({ current: '', newPw: '', confirm: '' })
  const [savingPw, setSavingPw] = useState(false)
  const [showPw, setShowPw] = useState(false)

  const handleSaveName = async () => {
    if (!newName.trim()) return toast.error('Name cannot be empty')
    setSavingName(true)
    try {
      // Update via /auth/me PATCH — we'll add this endpoint
      await authApi.updateProfile({ full_name: newName.trim() })
      setAuth({ ...user, full_name: newName.trim() }, token)
      setEditName(false)
      toast.success('Name updated')
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to update name')
    } finally {
      setSavingName(false)
    }
  }

  const handleChangePassword = async (e) => {
    e.preventDefault()
    if (pwForm.newPw.length < 8) return toast.error('New password must be at least 8 characters')
    if (pwForm.newPw !== pwForm.confirm) return toast.error('Passwords do not match')
    setSavingPw(true)
    try {
      await authApi.changePassword({ current_password: pwForm.current, new_password: pwForm.newPw })
      setPwForm({ current: '', newPw: '', confirm: '' })
      toast.success('Password changed successfully')
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to change password')
    } finally {
      setSavingPw(false)
    }
  }

  const roleBadgeColor = {
    admin: 'bg-purple-100 text-purple-700',
    agent: 'bg-blue-100 text-blue-700',
    customer: 'bg-green-100 text-green-700',
  }

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-gray-900">My Account</h1>
        <p className="text-sm text-gray-500">View and update your profile details</p>
      </div>

      {/* Avatar + name header */}
      <div className="card p-6 mb-5">
        <div className="flex items-center gap-5">
          <div className="h-16 w-16 rounded-2xl bg-brand-100 flex items-center justify-center flex-shrink-0">
            <span className="text-2xl font-bold text-brand-700">
              {user?.full_name?.charAt(0)?.toUpperCase()}
            </span>
          </div>
          <div className="flex-1 min-w-0">
            {editName ? (
              <div className="flex items-center gap-2">
                <input
                  className="input text-sm flex-1"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSaveName()}
                  autoFocus
                />
                <button onClick={handleSaveName} disabled={savingName} className="btn-primary text-sm px-3">
                  {savingName ? '…' : 'Save'}
                </button>
                <button onClick={() => { setEditName(false); setNewName(user?.full_name) }} className="btn-secondary text-sm px-3">
                  Cancel
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-gray-900">{user?.full_name}</h2>
                <button
                  onClick={() => setEditName(true)}
                  className="text-xs text-brand-600 hover:text-brand-800 hover:underline"
                >
                  Edit
                </button>
              </div>
            )}
            <div className="flex items-center gap-2 mt-1">
              <span className={`badge text-xs capitalize ${roleBadgeColor[user?.role] || 'bg-gray-100 text-gray-600'}`}>
                {user?.role}
              </span>
              <span className="text-xs text-gray-400">{user?.email}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Account details */}
      <div className="card p-5 mb-5">
        <h3 className="text-sm font-semibold text-gray-700 mb-3">Account details</h3>
        <InfoRow icon={Mail}      label="Email address"  value={user?.email} />
        <InfoRow icon={Shield}    label="Role"           value={user?.role?.charAt(0).toUpperCase() + user?.role?.slice(1)} />
        <InfoRow icon={Building2} label="Company ID"     value={user?.company_id ? `#${user.company_id}` : 'Not linked to a company'} />
        <InfoRow icon={Calendar}  label="Member since"   value={user?.created_at ? formatDate(user.created_at) : 'Unknown'} />
      </div>

      {/* Change password */}
      <div className="card p-5">
        <h3 className="text-sm font-semibold text-gray-700 mb-4">Change password</h3>
        <form onSubmit={handleChangePassword} className="space-y-3">
          <Input
            label="Current password"
            type={showPw ? 'text' : 'password'}
            value={pwForm.current}
            onChange={(e) => setPwForm({ ...pwForm, current: e.target.value })}
            placeholder="Your current password"
            required
          />
          <Input
            label="New password"
            type={showPw ? 'text' : 'password'}
            value={pwForm.newPw}
            onChange={(e) => setPwForm({ ...pwForm, newPw: e.target.value })}
            placeholder="At least 8 characters"
            required
            minLength={8}
          />
          <Input
            label="Confirm new password"
            type={showPw ? 'text' : 'password'}
            value={pwForm.confirm}
            onChange={(e) => setPwForm({ ...pwForm, confirm: e.target.value })}
            placeholder="Repeat new password"
            required
          />
          <label className="flex items-center gap-2 text-xs text-gray-500 cursor-pointer select-none">
            <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} className="rounded" />
            Show passwords
          </label>
          <button type="submit" disabled={savingPw} className="btn-primary text-sm w-full mt-1">
            {savingPw ? 'Changing…' : 'Change password'}
          </button>
        </form>
      </div>
    </div>
  )
}