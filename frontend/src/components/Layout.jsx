import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/auth'
import { LayoutDashboard, Ticket, BookOpen, Bot, LogOut, Users, UserCircle, Zap } from 'lucide-react'
import { cn } from '../lib/utils'

function NavItem({ to, icon: Icon, label, active }) {
  return (
    <Link
      to={to}
      className={cn(
        'flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
        active
          ? 'bg-brand-50 text-brand-700'
          : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
      )}
    >
      <Icon className="h-4 w-4 flex-shrink-0" />
      {label}
    </Link>
  )
}

export default function Layout({ children }) {
  const { user, logout } = useAuthStore()
  const location = useLocation()
  const navigate = useNavigate()
  const isAgent = user?.role === 'agent' || user?.role === 'admin'
  const isAdmin = user?.role === 'admin'

  const handleLogout = () => { logout(); navigate('/login') }

  const agentNav = [
    { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/tickets', icon: Ticket, label: 'Tickets' },
    { to: '/knowledge-base', icon: BookOpen, label: 'Knowledge Base' },
    ...(isAdmin ? [{ to: '/agents', icon: Users, label: 'Agents' }] : []),
    { to: '/canned', icon: Zap, label: 'Canned Replies' },
  ]

  const customerNav = [
    { to: '/my-tickets', icon: Ticket, label: 'My Tickets' },
    { to: '/chat', icon: Bot, label: 'AI Support Chat' },
  ]

  const nav = isAgent ? agentNav : customerNav

  return (
    <div className="flex h-screen bg-gray-50">
      <aside className="w-60 bg-white border-r border-gray-100 flex flex-col">
        {/* Logo */}
        <div className="p-4 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 bg-brand-600 rounded-lg flex items-center justify-center">
              <Bot className="h-5 w-5 text-white" />
            </div>
            <div>
              <p className="font-semibold text-gray-900 text-sm">SupportAI</p>
              <p className="text-xs text-gray-400">{isAgent ? 'Agent Portal' : 'Customer Portal'}</p>
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 p-3 space-y-1">
          {nav.map((item) => (
            <NavItem
              key={item.to}
              {...item}
              active={location.pathname.startsWith(item.to)}
            />
          ))}
        </nav>

        {/* Profile + logout */}
        <div className="p-3 border-t border-gray-100 space-y-1">
          <NavItem
            to="/profile"
            icon={UserCircle}
            label="My Profile"
            active={location.pathname === '/profile'}
          />
          <div className="flex items-center gap-3 px-3 py-2">
            <div className="h-7 w-7 bg-brand-100 rounded-full flex items-center justify-center flex-shrink-0">
              <span className="text-xs font-semibold text-brand-700">
                {user?.full_name?.charAt(0)?.toUpperCase()}
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-gray-900 truncate">{user?.full_name}</p>
              <p className="text-xs text-gray-400 truncate capitalize">{user?.role}</p>
            </div>
            <button
              onClick={handleLogout}
              title="Log out"
              className="text-gray-400 hover:text-red-500 transition-colors flex-shrink-0"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 overflow-auto">
        {children}
      </main>
    </div>
  )
}