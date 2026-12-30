import { cn } from '../utils/format'

const STATUS_STYLES: Record<string, string> = {
  ready: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  succeeded: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  offer: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  matched: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',

  queued: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  pending: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  interview: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/35',
  running: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35',
  applied: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
  saved: 'bg-slate-700/50 text-slate-200 border-slate-500/30',

  failed: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
  rejected: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
  missing: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
  withdrawn: 'bg-slate-800/70 text-slate-400 border-slate-600/30',

  high: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
  required: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
  medium: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  preferred: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
  low: 'bg-slate-700/50 text-slate-300 border-slate-500/30',
  unknown: 'bg-slate-700/50 text-slate-300 border-slate-500/30',
}

const DOT_COLORS: Record<string, string> = {
  ready: 'bg-emerald-400',
  succeeded: 'bg-emerald-400',
  offer: 'bg-emerald-400',
  running: 'bg-cyan-400 animate-pulse',
  queued: 'bg-amber-400 animate-pulse',
  interview: 'bg-indigo-400',
  failed: 'bg-rose-400',
  rejected: 'bg-rose-400',
  applied: 'bg-sky-400',
}

export function StatusBadge({
  value,
  label,
  className,
}: {
  value: string
  label?: string
  className?: string
}) {
  const key = value.toLowerCase()
  const style = STATUS_STYLES[key] || 'bg-slate-700/50 text-slate-200 border-slate-500/30'
  const dot = DOT_COLORS[key]
  const text = label || key.charAt(0).toUpperCase() + key.slice(1)
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        style,
        className,
      )}
    >
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', dot)} />}
      {text}
    </span>
  )
}
