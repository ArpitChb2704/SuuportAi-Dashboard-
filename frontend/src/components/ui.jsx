import { cn, PRIORITY_COLORS, STATUS_COLORS, STATUS_LABELS, PRIORITY_LABELS } from '../lib/utils'
import { Loader2 } from 'lucide-react'

export function Badge({ label, colorClass, className }) {
  return (
    <span className={cn('badge', colorClass, className)}>
      {label}
    </span>
  )
}

export function StatusBadge({ status }) {
  return <Badge label={STATUS_LABELS[status] || status} colorClass={STATUS_COLORS[status]} />
}

export function PriorityBadge({ priority }) {
  return <Badge label={PRIORITY_LABELS[priority] || priority} colorClass={PRIORITY_COLORS[priority]} />
}

export function Spinner({ size = 'sm' }) {
  return (
    <Loader2 className={cn('animate-spin text-brand-600', size === 'sm' ? 'h-4 w-4' : 'h-8 w-8')} />
  )
}

export function PageLoader() {
  return (
    <div className="flex items-center justify-center h-64">
      <Spinner size="lg" />
    </div>
  )
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      {Icon && <Icon className="h-12 w-12 text-gray-300 mb-4" />}
      <h3 className="text-base font-medium text-gray-900 mb-1">{title}</h3>
      {description && <p className="text-sm text-gray-500 mb-4">{description}</p>}
      {action}
    </div>
  )
}

export function Input({ label, error, ...props }) {
  return (
    <div>
      {label && <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>}
      <input className={cn('input', error && 'border-red-400 focus:ring-red-500')} {...props} />
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  )
}

export function Textarea({ label, error, ...props }) {
  return (
    <div>
      {label && <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>}
      <textarea className={cn('input resize-none', error && 'border-red-400')} {...props} />
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  )
}

export function Select({ label, children, ...props }) {
  return (
    <div>
      {label && <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>}
      <select className="input" {...props}>{children}</select>
    </div>
  )
}
