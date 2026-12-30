import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  ArrowUpRight,
  Briefcase,
  Calendar,
  CheckCircle2,
  Database,
  FileText,
  Loader2,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import api, { getApiErrorMessage } from '../services/api'
import { useAuth } from '../context/AuthContext'
import { StatusBadge } from '../components/StatusBadge'
import { formatDate, formatMethodLabel } from '../utils/format'
import type { DashboardSummary } from '../types/api'

const STATUS_COLORS: Record<string, string> = {
  saved: '#64748b',
  applied: '#38bdf8',
  interview: '#818cf8',
  offer: '#10b981',
  rejected: '#f43f5e',
  withdrawn: '#475569',
}

export function DashboardPage() {
  const { user } = useAuth()
  const [data, setData] = useState<DashboardSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [seeding, setSeeding] = useState(false)
  const [seedMessage, setSeedMessage] = useState('')

  const loadSummary = useCallback(async () => {
    setError('')
    try {
      const res = await api.get<DashboardSummary>('/dashboard/summary')
      setData(res.data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load dashboard summary.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadSummary()
  }, [loadSummary])

  const handleLoadSample = async () => {
    setSeeding(true)
    setSeedMessage('')
    setError('')
    try {
      const res = await api.post<{ message: string }>('/demo/seed')
      setSeedMessage(res.data.message)
      await loadSummary()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not load fictional sample data.'))
    } finally {
      setSeeding(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-cyan-400" />
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="glass-panel rounded-2xl border-rose-500/30 p-6 text-rose-200">
        <p className="font-semibold">Unable to load dashboard</p>
        <p className="mt-1 text-sm text-rose-300/80">{error}</p>
        <button
          type="button"
          onClick={() => void loadSummary()}
          className="mt-4 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500"
        >
          Retry
        </button>
      </div>
    )
  }

  const summary = data!
  const isEmpty =
    summary.total_resumes === 0 &&
    summary.total_jobs === 0 &&
    summary.total_applications === 0 &&
    summary.total_analyses === 0

  const statusCountsMap = Object.fromEntries(
    summary.application_status_counts.map((s) => [s.status, s.count]),
  )
  const statusChartData = summary.application_status_counts.map((s) => ({
    name: s.status.charAt(0).toUpperCase() + s.status.slice(1),
    key: s.status,
    count: s.count,
  }))

  const roadmapPct =
    summary.roadmap_tasks_total > 0
      ? Math.round((summary.roadmap_tasks_completed / summary.roadmap_tasks_total) * 100)
      : 0

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">
            Welcome back, <span className="text-gradient">{user?.name?.split(' ')[0]}</span>
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {user?.headline || 'Track resume alignment, recurring skill gaps, and your application pipeline.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/resumes"
            className="btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium"
          >
            <FileText className="h-4 w-4 text-cyan-300" />
            Upload resume
          </Link>
          <Link
            to="/analyze"
            className="btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
          >
            <Sparkles className="h-4 w-4" />
            New analysis
          </Link>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}
      {seedMessage && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {seedMessage}
        </div>
      )}

      {/* Empty onboarding banner */}
      {isEmpty && (
        <div className="glass-panel relative overflow-hidden rounded-2xl border-cyan-400/25 p-6">
          <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-cyan-500/15 blur-3xl" />
          <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-300">
                <Sparkles className="h-3.5 w-3.5" />
                Live Telemetry Only
              </span>
              <h2 className="mt-3 text-lg font-bold text-white">
                Your command center displays only real persisted data
              </h2>
              <p className="mt-1.5 text-sm text-slate-300">
                Upload a resume PDF and save a job description to compute your first alignment report,
                or load clearly labeled <strong className="text-white">fictional sample data</strong> into your account to preview every feature instantly.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleLoadSample}
                disabled={seeding}
                className="btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
              >
                {seeding ? (
                  <Loader2 className="h-4 w-4 animate-spin text-cyan-300" />
                ) : (
                  <Database className="h-4 w-4 text-cyan-300" />
                )}
                {seeding ? 'Loading samples...' : 'Load fictional sample data'}
              </button>
              <Link
                to="/resumes"
                className="btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
              >
                Start with my resume
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Link to="/jobs" className="glass-panel glass-panel-hover group rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              Saved Jobs
            </span>
            <Briefcase className="h-4.5 w-4.5 text-cyan-400/80 transition group-hover:text-cyan-300" />
          </div>
          <p className="mt-3 text-3xl font-bold text-white tabular-nums">{summary.total_jobs}</p>
          <p className="mt-1 flex items-center gap-1 text-xs text-slate-400">
            <span>{summary.total_resumes} resume version(s)</span>
            <ArrowUpRight className="h-3 w-3 opacity-0 transition group-hover:opacity-100" />
          </p>
        </Link>

        <Link to="/applications" className="glass-panel glass-panel-hover group rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              Applied
            </span>
            <Target className="h-4.5 w-4.5 text-sky-400/80 transition group-hover:text-sky-300" />
          </div>
          <p className="mt-3 text-3xl font-bold text-white tabular-nums">
            {statusCountsMap.applied || 0}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {summary.total_applications} total tracked
          </p>
        </Link>

        <Link to="/applications" className="glass-panel glass-panel-hover group rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              Interviews
            </span>
            <TrendingUp className="h-4.5 w-4.5 text-indigo-400/90 transition group-hover:text-indigo-300" />
          </div>
          <p className="mt-3 text-3xl font-bold text-white tabular-nums">
            {statusCountsMap.interview || 0}
          </p>
          <p className="mt-1 text-xs text-emerald-300/90">
            {statusCountsMap.offer || 0} current offer(s)
          </p>
        </Link>

        <Link to="/analyze" className="glass-panel glass-panel-hover group rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              Prep Progress
            </span>
            <CheckCircle2 className="h-4.5 w-4.5 text-emerald-400/90 transition group-hover:text-emerald-300" />
          </div>
          <p className="mt-3 text-3xl font-bold text-white tabular-nums">{roadmapPct}%</p>
          <p className="mt-1 text-xs text-slate-400">
            {summary.roadmap_tasks_completed} / {summary.roadmap_tasks_total} tasks done
          </p>
        </Link>
      </div>

      {/* Average alignment by method */}
      {summary.average_alignment_by_method.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {summary.average_alignment_by_method.map((m) => (
            <div
              key={`${m.method}-${m.engine_version}`}
              className="glass-panel flex items-center gap-4 rounded-2xl border-cyan-400/20 px-5 py-3.5"
            >
              <div className="text-gradient text-3xl font-bold tabular-nums">
                {m.average_score.toFixed(1)}%
              </div>
              <div>
                <p className="text-xs font-semibold text-white">
                  Avg Alignment · {formatMethodLabel(m.method)}
                </p>
                <p className="text-[11px] text-slate-400">
                  Engine v{m.engine_version} across {m.count} completed analys{m.count === 1 ? 'is' : 'es'}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="glass-panel rounded-2xl p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-white">Application Status Breakdown</h2>
              <p className="text-xs text-slate-400">Current snapshot across tracked roles</p>
            </div>
            <Link to="/applications" className="text-xs font-semibold text-cyan-300 hover:text-cyan-200">
              View tracker
            </Link>
          </div>
          {summary.total_applications === 0 ? (
            <div className="flex h-60 items-center justify-center rounded-xl border border-dashed border-white/10 text-sm text-slate-500">
              No tracked applications yet.
            </div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={statusChartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#94a3b8' }} axisLine={{ stroke: 'rgba(148,163,184,0.2)' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#94a3b8' }} axisLine={{ stroke: 'rgba(148,163,184,0.2)' }} />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                    contentStyle={{
                      backgroundColor: 'rgba(10, 15, 30, 0.95)',
                      borderRadius: '0.75rem',
                      border: '1px solid rgba(34,211,238,0.28)',
                      color: '#f1f5f9',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                    {statusChartData.map((entry) => (
                      <Cell key={entry.key} fill={STATUS_COLORS[entry.key] || '#6366f1'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="glass-panel rounded-2xl p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-white">Top Recurring Skill Gaps</h2>
              <p className="text-xs text-slate-400">
                Required skills not yet evidenced across completed analyses
              </p>
            </div>
            <Link to="/analyze" className="text-xs font-semibold text-cyan-300 hover:text-cyan-200">
              Run analysis
            </Link>
          </div>
          {summary.top_missing_skills.length === 0 ? (
            <div className="flex h-60 items-center justify-center rounded-xl border border-dashed border-white/10 text-sm text-slate-500">
              Complete an analysis to surface recurring skill gaps.
            </div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={summary.top_missing_skills}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: '#94a3b8' }} axisLine={{ stroke: 'rgba(148,163,184,0.2)' }} />
                  <YAxis
                    type="category"
                    dataKey="skill"
                    width={110}
                    tick={{ fontSize: 12, fill: '#cbd5e1' }}
                    axisLine={{ stroke: 'rgba(148,163,184,0.2)' }}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                    formatter={(val) => [`${val} analyses`, 'Not evidenced']}
                    contentStyle={{
                      backgroundColor: 'rgba(10, 15, 30, 0.95)',
                      borderRadius: '0.75rem',
                      border: '1px solid rgba(244,63,94,0.32)',
                      color: '#f1f5f9',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="missing_count" fill="#f43f5e" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Bottom grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="glass-panel rounded-2xl p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Recent Analyses</h2>
            <Link to="/analyze" className="text-xs font-semibold text-cyan-300 hover:text-cyan-200">
              View all
            </Link>
          </div>
          {summary.recent_analyses.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              No analyses yet. Select a resume and job description to get started.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {summary.recent_analyses.map((a) => (
                <Link
                  key={a.id}
                  to={`/analyses/${a.id}`}
                  className="group flex items-center justify-between gap-4 rounded-lg px-2 py-3 transition hover:bg-white/[0.04]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white transition group-hover:text-cyan-200">
                      {a.job_title}
                    </p>
                    <p className="truncate text-xs text-slate-400">
                      {a.job_company} · {a.resume_label} · {formatDate(a.created_at)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    {a.overall_score !== null && (
                      <span className="text-sm font-bold text-white tabular-nums">
                        {a.overall_score.toFixed(0)}%
                      </span>
                    )}
                    <StatusBadge value={a.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="glass-panel rounded-2xl p-5">
          <div className="mb-4 flex items-center gap-2">
            <Calendar className="h-4.5 w-4.5 text-cyan-400" />
            <h2 className="text-base font-semibold text-white">Upcoming</h2>
          </div>
          {summary.upcoming_events.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              No upcoming interviews or deadlines scheduled.
            </p>
          ) : (
            <div className="space-y-3">
              {summary.upcoming_events.map((ev, idx) => (
                <div
                  key={`${ev.kind}-${ev.job_id}-${idx}`}
                  className="rounded-xl border border-white/[0.07] bg-slate-900/60 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge
                      value={ev.kind === 'interview' ? 'interview' : 'medium'}
                      label={ev.kind === 'interview' ? 'Interview' : 'Deadline'}
                    />
                    <span className="text-xs font-medium text-slate-400 tabular-nums">
                      {formatDate(ev.date)}
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-white">{ev.title}</p>
                  <p className="text-xs text-slate-400">{ev.company}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
