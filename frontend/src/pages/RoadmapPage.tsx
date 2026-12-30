import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Circle, Clock, ExternalLink, Loader2 } from 'lucide-react'
import api, { getApiErrorMessage } from '../services/api'
import { StatusBadge } from '../components/StatusBadge'
import type { RoadmapItem, RoadmapResponse } from '../types/api'

export function RoadmapPage() {
  const { analysisId } = useParams<{ analysisId: string }>()
  const [roadmap, setRoadmap] = useState<RoadmapResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<'all' | 'pending' | 'done'>('all')
  const [togglingId, setTogglingId] = useState<number | null>(null)

  const loadRoadmap = useCallback(async () => {
    if (!analysisId) return
    setError('')
    try {
      const res = await api.get<RoadmapResponse>(`/analyses/${analysisId}/roadmap`)
      setRoadmap(res.data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load learning roadmap.'))
    } finally {
      setLoading(false)
    }
  }, [analysisId])

  useEffect(() => {
    void loadRoadmap()
  }, [loadRoadmap])

  const toggleItem = async (item: RoadmapItem) => {
    if (!analysisId) return
    setTogglingId(item.id)
    setError('')
    try {
      const res = await api.patch<RoadmapItem>(
        `/analyses/${analysisId}/roadmap/${item.id}`,
        { completed: !item.completed },
      )
      setRoadmap((prev) => {
        if (!prev) return prev
        const items = prev.items.map((i) => (i.id === item.id ? res.data : i))
        const completed = items.filter((i) => i.completed).length
        const total = items.length
        return {
          ...prev,
          items,
          completed,
          progress_percent: total > 0 ? Math.round((completed / total) * 1000) / 10 : 0,
        }
      })
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to update task status.'))
    } finally {
      setTogglingId(null)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-cyan-400" />
      </div>
    )
  }

  if (error && !roadmap) {
    return (
      <div className="space-y-4">
        <Link to="/analyze" className="inline-flex items-center gap-1.5 text-sm font-medium text-cyan-300 hover:underline">
          <ArrowLeft className="h-4 w-4" />
          Back to Analyses
        </Link>
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-6 text-rose-200">{error}</div>
      </div>
    )
  }

  const data = roadmap!
  const filteredItems = data.items.filter((i) => {
    if (filter === 'pending') return !i.completed
    if (filter === 'done') return i.completed
    return true
  })

  return (
    <div className="space-y-6">
      <div>
        <Link
          to={`/analyses/${data.analysis_id}`}
          className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to analysis report
        </Link>
        <h1 className="text-3xl font-bold tracking-tight text-white">Preparation Roadmap</h1>
        <p className="mt-1 text-sm text-slate-400">
          {data.job_title} · <span className="text-cyan-200">{data.job_company}</span>
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Progress Card */}
      <section className="glass-panel rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              Completion Progress
            </p>
            <p className="mt-1.5 text-3xl font-bold text-white tabular-nums">
              {data.progress_percent.toFixed(0)}%
              <span className="ml-2 text-sm font-normal text-slate-400">
                ({data.completed} of {data.total} tasks complete)
              </span>
            </p>
          </div>
          <div className="flex rounded-xl border border-white/10 bg-slate-950/60 p-1 text-xs font-medium">
            {(['all', 'pending', 'done'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`rounded-lg px-3.5 py-1.5 capitalize transition ${
                  filter === tab
                    ? 'bg-gradient-to-r from-indigo-500/30 to-cyan-500/20 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-4 h-3 overflow-hidden rounded-full bg-white/[0.08]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400 shadow-[0_0_14px_rgba(16,185,129,0.5)] transition-all duration-500"
            style={{ width: `${data.progress_percent}%` }}
          />
        </div>
      </section>

      {/* Items */}
      <div className="space-y-3">
        {filteredItems.length === 0 ? (
          <div className="glass-panel rounded-2xl border-dashed border-white/15 p-10 text-center text-sm text-slate-400">
            No roadmap tasks match this filter.
          </div>
        ) : (
          filteredItems.map((item) => (
            <div
              key={item.id}
              className={`glass-panel rounded-2xl p-5 transition ${
                item.completed ? 'border-emerald-400/25 bg-emerald-500/[0.04]' : 'hover:border-cyan-400/25'
              }`}
            >
              <div className="flex items-start gap-4">
                <button
                  type="button"
                  onClick={() => void toggleItem(item)}
                  disabled={togglingId === item.id}
                  aria-label={
                    item.completed
                      ? `Mark "${item.title}" incomplete`
                      : `Mark "${item.title}" complete`
                  }
                  className="mt-0.5 shrink-0 text-slate-500 transition hover:text-emerald-400 disabled:opacity-50"
                >
                  {togglingId === item.id ? (
                    <Loader2 className="h-6 w-6 animate-spin text-cyan-400" />
                  ) : item.completed ? (
                    <CheckCircle2 className="h-6 w-6 text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.5)]" />
                  ) : (
                    <Circle className="h-6 w-6" />
                  )}
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500 tabular-nums">
                      #{item.sequence}
                    </span>
                    <h2
                      className={`text-sm font-bold ${
                        item.completed ? 'text-slate-400 line-through' : 'text-white'
                      }`}
                    >
                      {item.title}
                    </h2>
                    <StatusBadge value={item.priority} />
                    {item.skill_name && (
                      <span className="rounded-full border border-cyan-400/25 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-medium text-cyan-200">
                        {item.skill_name}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                    {item.description}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      Est. {item.estimated_effort}
                    </span>
                    {item.resource_url && (
                      <a
                        href={item.resource_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-cyan-300 hover:underline"
                      >
                        Official docs
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
