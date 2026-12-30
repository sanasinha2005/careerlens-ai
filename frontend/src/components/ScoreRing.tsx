import { useId } from 'react'

export function ScoreRing({
  score,
  size = 152,
  strokeWidth = 12,
  label = 'Overall Alignment',
}: {
  score: number | null
  size?: number
  strokeWidth?: number
  label?: string
}) {
  const gradId = useId()
  const safeScore = score !== null ? Math.max(0, Math.min(100, score)) : 0
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (safeScore / 100) * circumference

  const [startColor, endColor, glowColor] =
    score === null
      ? ['#475569', '#64748b', 'rgba(100,116,139,0.2)']
      : safeScore >= 75
        ? ['#10b981', '#22d3ee', 'rgba(16,185,129,0.45)']
        : safeScore >= 50
          ? ['#6366f1', '#22d3ee', 'rgba(34,211,238,0.4)']
          : ['#f59e0b', '#f43f5e', 'rgba(245,158,11,0.38)']

  return (
    <div className="flex flex-col items-center">
      <div
        className="relative"
        style={{
          width: size,
          height: size,
          filter: `drop-shadow(0 0 18px ${glowColor})`,
        }}
      >
        <svg className="-rotate-90" width={size} height={size}>
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={startColor} />
              <stop offset="100%" stopColor={endColor} />
            </linearGradient>
          </defs>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(148,163,184,0.16)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-700 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-4xl font-bold tracking-tight text-white tabular-nums">
            {score !== null ? `${safeScore.toFixed(0)}%` : '—'}
          </span>
          <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-300/80">
            Score
          </span>
        </div>
      </div>
      <span className="mt-3 text-xs font-medium text-slate-400">{label}</span>
    </div>
  )
}
