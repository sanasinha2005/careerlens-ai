import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Info,
  Lightbulb,
  Loader2,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import api, { getApiErrorMessage } from '../services/api'
import { ScoreRing } from '../components/ScoreRing'
import { StatusBadge } from '../components/StatusBadge'
import { formatDateTime, formatMethodLabel } from '../utils/format'
import type { AnalysisAccepted, AnalysisDetail } from '../types/api'

function ScoreBar({ label, value, weight }: { label: string; value: number | null; weight?: number }) {
  const pct = value !== null ? Math.max(0, Math.min(100, value)) : 0
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-sm">
        <span className="font-medium text-slate-200">
          {label}
          {weight !== undefined && (
            <span className="ml-1.5 text-xs font-normal text-slate-500 tabular-nums">
              ({Math.round(weight * 100)}% weight)
            </span>
          )}
        </span>
        <span className="font-bold text-white tabular-nums">
          {value !== null ? `${value.toFixed(1)}%` : 'N/A'}
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.08]">
        <div
          className={`h-full rounded-full transition-all duration-700 ${
            value === null
              ? 'bg-slate-700'
              : pct >= 75
                ? 'bg-gradient-to-r from-emerald-500 to-cyan-400 shadow-[0_0_12px_rgba(16,185,129,0.5)]'
                : pct >= 50
                  ? 'bg-gradient-to-r from-indigo-500 to-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.4)]'
                  : 'bg-gradient-to-r from-amber-500 to-rose-500'
          }`}
          style={{ width: value !== null ? `${pct}%` : '0%' }}
        />
      </div>
    </div>
  )
}

export function AnalysisDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [analysis, setAnalysis] = useState<AnalysisDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retrying, setRetrying] = useState(false)
  const [rerunning, setRerunning] = useState(false)
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null)
  const pollRef = useRef<number | null>(null)
  const attemptsRef = useRef(0)

  const loadAnalysis = useCallback(async () => {
    if (!id) return
    setError('')
    try {
      const res = await api.get<AnalysisDetail>(`/analyses/${id}`)
      setAnalysis(res.data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load analysis report.'))
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void loadAnalysis()
    return () => {
      if (pollRef.current) window.clearTimeout(pollRef.current)
    }
  }, [loadAnalysis])

  useEffect(() => {
    if (!analysis || (analysis.status !== 'queued' && analysis.status !== 'running')) {
      attemptsRef.current = 0
      return
    }
    if (attemptsRef.current >= 25) return
    const delay = Math.min(8000, 1200 * Math.pow(1.25, attemptsRef.current))
    pollRef.current = window.setTimeout(() => {
      attemptsRef.current += 1
      void loadAnalysis()
    }, delay)
    return () => {
      if (pollRef.current) window.clearTimeout(pollRef.current)
    }
  }, [analysis, loadAnalysis])

  const handleRetry = async () => {
    if (!id) return
    setRetrying(true)
    setError('')
    try {
      await api.post(`/analyses/${id}/retry`)
      attemptsRef.current = 0
      await loadAnalysis()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to retry analysis.'))
    } finally {
      setRetrying(false)
    }
  }

  const handleRerun = async () => {
    if (!analysis) return
    setRerunning(true)
    setError('')
    try {
      const res = await api.post<AnalysisAccepted>('/analyses', {
        resume_id: analysis.resume_id,
        job_id: analysis.job_id,
        force_rerun: true,
      })
      navigate(`/analyses/${res.data.id}`)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to start a fresh analysis run.'))
    } finally {
      setRerunning(false)
    }
  }

  const handleCopyQuestion = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedIdx(idx)
      window.setTimeout(() => setCopiedIdx(null), 1500)
    } catch {
      // Clipboard API unavailable in some non-HTTPS contexts
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-cyan-400" />
      </div>
    )
  }

  if (error || !analysis) {
    return (
      <div className="space-y-4">
        <Link to="/analyze" className="inline-flex items-center gap-1.5 text-sm font-medium text-cyan-300 hover:underline">
          <ArrowLeft className="h-4 w-4" />
          Back to Analyze
        </Link>
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-6 text-rose-200">
          {error || 'Analysis not found.'}
        </div>
      </div>
    )
  }

  const requiredMissing = analysis.missing_skills.filter((s) => s.importance === 'required')
  const otherMissing = analysis.missing_skills.filter((s) => s.importance !== 'required')
  const roadmapPct =
    analysis.roadmap_total > 0
      ? Math.round((analysis.roadmap_completed / analysis.roadmap_total) * 100)
      : 0

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            to="/analyze"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All analyses
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-3xl font-bold tracking-tight text-white">{analysis.job_title}</h1>
            <StatusBadge value={analysis.status} />
          </div>
          <p className="mt-1 text-sm text-slate-400 tabular-nums">
            {analysis.job_company} · Resume: <strong className="text-slate-200">{analysis.resume_label}</strong> ·{' '}
            {formatDateTime(analysis.created_at)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {analysis.status === 'succeeded' && (
            <>
              <button
                type="button"
                onClick={() => void handleRerun()}
                disabled={rerunning}
                className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold"
              >
                {rerunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Re-run
              </button>
              <Link
                to={`/roadmap/${analysis.id}`}
                className="btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold tabular-nums"
              >
                Learning Roadmap ({roadmapPct}%)
                <ArrowRight className="h-4 w-4" />
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Processing state */}
      {(analysis.status === 'queued' || analysis.status === 'running') && (
        <div className="glass-panel flex items-center gap-4 rounded-2xl border-cyan-400/30 p-6">
          <Loader2 className="h-7 w-7 animate-spin text-cyan-400" />
          <div>
            <p className="font-semibold text-white">Analysis is {analysis.status}...</p>
            <p className="text-sm text-slate-300">
              Extracting skill evidence, computing TF-IDF similarity, and generating grounded recommendations. This page updates automatically.
            </p>
          </div>
        </div>
      )}

      {/* Failed state */}
      {analysis.status === 'failed' && (
        <div className="glass-panel rounded-2xl border-rose-500/35 p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold text-rose-200">
                Analysis failed {analysis.error_code ? `(${analysis.error_code})` : ''}
              </p>
              <p className="mt-1 text-sm text-rose-300/80">
                {analysis.error_message || 'An unexpected processing error occurred.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleRetry()}
              disabled={retrying}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
            >
              {retrying ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Retry analysis
            </button>
          </div>
        </div>
      )}

      {analysis.status === 'succeeded' && (
        <>
          {/* Score Overview */}
          <section className="glass-panel relative grid gap-6 overflow-hidden rounded-2xl p-6 lg:grid-cols-3">
            <div className="pointer-events-none absolute -left-20 -top-20 h-56 w-56 rounded-full bg-indigo-500/15 blur-3xl" />
            <div className="relative flex flex-col items-center justify-center border-b border-white/[0.08] pb-6 lg:border-r lg:border-b-0 lg:pr-6 lg:pb-0">
              <ScoreRing score={analysis.scores.overall} />
              <p className="mt-3 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-cyan-200">
                {formatMethodLabel(analysis.method)} · v{analysis.engine_version}
              </p>
            </div>

            <div className="relative space-y-5 lg:col-span-2">
              {analysis.summary_text && (
                <p className="text-sm leading-relaxed text-slate-300">{analysis.summary_text}</p>
              )}

              <div className="space-y-4">
                {analysis.scores.semantic !== null && (
                  <ScoreBar
                    label="Semantic Similarity"
                    value={analysis.scores.semantic}
                    weight={analysis.weights_used?.semantic}
                  />
                )}
                <ScoreBar
                  label="Required Skill Coverage"
                  value={analysis.scores.skills}
                  weight={analysis.weights_used?.skills}
                />
                <ScoreBar
                  label="TF-IDF Keyword Similarity"
                  value={analysis.scores.keywords}
                  weight={analysis.weights_used?.keywords}
                />
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-white/[0.08] bg-slate-950/50 px-3.5 py-2.5 text-xs text-slate-400">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                <span>{analysis.disclaimer}</span>
              </div>
            </div>
          </section>

          {/* Warnings */}
          {analysis.warnings.length > 0 && (
            <div className="space-y-2">
              {analysis.warnings.map((w, i) => (
                <div
                  key={i}
                  className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Skill Evidence Comparison */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="glass-panel rounded-2xl p-5">
              <div className="mb-4 flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                <h2 className="text-base font-semibold text-white">
                  Evidenced Skills ({analysis.matched_skills.length})
                </h2>
              </div>
              {analysis.matched_skills.length === 0 ? (
                <p className="text-sm text-slate-400">No overlapping taxonomy skills detected.</p>
              ) : (
                <div className="space-y-3">
                  {analysis.matched_skills.map((s) => (
                    <div
                      key={s.name}
                      className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.06] p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white">{s.name}</span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-slate-400">{s.category}</span>
                          <StatusBadge value={s.importance} />
                        </div>
                      </div>
                      {s.resume_evidence && (
                        <p className="mt-1.5 text-xs text-slate-300">
                          <strong className="text-emerald-300">Resume:</strong> “{s.resume_evidence}”
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="glass-panel rounded-2xl p-5">
              <div className="mb-4 flex items-center gap-2">
                <XCircle className="h-5 w-5 text-rose-400" />
                <h2 className="text-base font-semibold text-white">
                  Not Yet Evidenced ({analysis.missing_skills.length})
                </h2>
              </div>
              {analysis.missing_skills.length === 0 ? (
                <p className="text-sm text-slate-400">
                  All extracted skills from this job description were evidenced in your resume!
                </p>
              ) : (
                <div className="space-y-3">
                  {[...requiredMissing, ...otherMissing].map((s) => (
                    <div
                      key={s.name}
                      className={`rounded-xl border p-3.5 ${
                        s.importance === 'required'
                          ? 'border-rose-400/25 bg-rose-500/[0.07]'
                          : 'border-white/[0.08] bg-white/[0.03]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white">{s.name}</span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-slate-400">{s.category}</span>
                          <StatusBadge value={s.importance} />
                        </div>
                      </div>
                      {s.job_evidence && (
                        <p className="mt-1.5 text-xs text-slate-300">
                          <strong className="text-slate-200">Job says:</strong> “{s.job_evidence}”
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Truthful Resume Suggestions */}
          <section className="glass-panel rounded-2xl p-5">
            <div className="mb-4 flex items-center gap-2">
              <Lightbulb className="h-5 w-5 text-amber-400" />
              <div>
                <h2 className="text-base font-semibold text-white">
                  Truthful Resume Improvement Suggestions
                </h2>
                <p className="text-xs text-slate-400">
                  Rule-based recommendations strictly grounded in your supplied evidence (no external LLM calls).
                </p>
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {analysis.resume_suggestions.map((sug, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-white/[0.08] bg-slate-950/45 p-4"
                >
                  <div className="flex items-center gap-2">
                    {sug.type === 'integrity_note' ? (
                      <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <Lightbulb className="h-4 w-4 text-amber-400" />
                    )}
                    <h3 className="text-sm font-semibold text-white">{sug.title}</h3>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{sug.description}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Role-Specific Practice Questions */}
          <section className="glass-panel rounded-2xl p-5">
            <div className="mb-4 flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-cyan-400" />
              <div>
                <h2 className="text-base font-semibold text-white">
                  Practice Interview Questions ({analysis.interview_questions.length})
                </h2>
                <p className="text-xs text-slate-400">
                  Curated from extracted skills and gap areas for focused preparation.
                </p>
              </div>
            </div>
            <div className="divide-y divide-white/[0.06]">
              {analysis.interview_questions.map((q, idx) => (
                <div key={idx} className="flex items-start justify-between gap-4 py-3.5">
                  <div>
                    <div className="mb-1.5 flex items-center gap-2">
                      <span className="rounded-full border border-cyan-400/25 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200">
                        {q.skill}
                      </span>
                      <span className="text-[11px] font-medium capitalize text-slate-500">
                        {q.type.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-sm text-slate-200">{q.question}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyQuestion(q.question, idx)}
                    className="btn-secondary shrink-0 rounded-lg p-2"
                    title="Copy question"
                    aria-label="Copy interview question"
                  >
                    {copiedIdx === idx ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  )
}
