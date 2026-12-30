import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Loader2, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import api, { getApiErrorMessage } from '../services/api'
import { ConfirmModal } from '../components/ConfirmModal'
import { StatusBadge } from '../components/StatusBadge'
import { formatDateTime, formatMethodLabel } from '../utils/format'
import type { AnalysisAccepted, AnalysisListItem, Job, ResumeSummary } from '../types/api'

export function AnalyzePage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const preselectedJobId = searchParams.get('jobId') || ''

  const [resumes, setResumes] = useState<ResumeSummary[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [analyses, setAnalyses] = useState<AnalysisListItem[]>([])
  const [loading, setLoading] = useState(true)

  const [resumeId, setResumeId] = useState('')
  const [jobId, setJobId] = useState(preselectedJobId)
  const [forceRerun, setForceRerun] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [deleting, setDeleting] = useState(false)

  const pollTimerRef = useRef<number | null>(null)
  const pollAttemptsRef = useRef(0)

  const loadData = useCallback(async () => {
    try {
      const [resR, resJ, resA] = await Promise.all([
        api.get<ResumeSummary[]>('/resumes'),
        api.get<Job[]>('/jobs'),
        api.get<AnalysisListItem[]>('/analyses'),
      ])
      const readyResumes = resR.data.filter((r) => r.parse_status === 'ready')
      setResumes(readyResumes)
      setJobs(resJ.data)
      setAnalyses(resA.data)
      setResumeId((prev) =>
        readyResumes.some((r) => String(r.id) === prev)
          ? prev
          : readyResumes[0]
            ? String(readyResumes[0].id)
            : '',
      )
      setJobId((prev) => {
        if (preselectedJobId && resJ.data.some((j) => String(j.id) === preselectedJobId)) {
          return preselectedJobId
        }
        return resJ.data.some((j) => String(j.id) === prev)
          ? prev
          : resJ.data[0]
            ? String(resJ.data[0].id)
            : ''
      })
      return resA.data
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load analysis workspace.'))
      return []
    } finally {
      setLoading(false)
    }
  }, [preselectedJobId])

  useEffect(() => {
    void loadData()
    return () => {
      if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current)
    }
  }, [loadData])

  useEffect(() => {
    const hasPending = analyses.some((a) => a.status === 'queued' || a.status === 'running')
    if (!hasPending) {
      pollAttemptsRef.current = 0
      return
    }
    if (pollAttemptsRef.current >= 25) return

    const delay = Math.min(8000, 1200 * Math.pow(1.25, pollAttemptsRef.current))
    pollTimerRef.current = window.setTimeout(async () => {
      pollAttemptsRef.current += 1
      try {
        const res = await api.get<AnalysisListItem[]>('/analyses')
        setAnalyses(res.data)
      } catch {
        // Silence transient polling errors
      }
    }, delay)

    return () => {
      if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current)
    }
  }, [analyses])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!resumeId || !jobId) {
      setError('Please select both a ready resume and a saved job description.')
      return
    }
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      const res = await api.post<AnalysisAccepted>('/analyses', {
        resume_id: Number(resumeId),
        job_id: Number(jobId),
        force_rerun: forceRerun,
      })
      if (res.data.reused && res.data.status === 'succeeded') {
        navigate(`/analyses/${res.data.id}`)
        return
      }
      setNotice(
        res.data.status === 'succeeded'
          ? 'Analysis complete! Opening report...'
          : `Analysis queued (mode: ${res.data.dispatch_mode || 'async'}). Updating status automatically...`,
      )
      await loadData()
      if (res.data.status === 'succeeded') {
        navigate(`/analyses/${res.data.id}`)
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to start analysis.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleRetry = async (id: number) => {
    setError('')
    try {
      await api.post(`/analyses/${id}/retry`)
      pollAttemptsRef.current = 0
      await loadData()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to retry analysis.'))
    }
  }

  const executeDelete = async () => {
    if (confirmDeleteId === null) return
    setDeleting(true)
    setError('')
    try {
      await api.delete(`/analyses/${confirmDeleteId}`)
      setAnalyses((prev) => prev.filter((a) => a.id !== confirmDeleteId))
      setConfirmDeleteId(null)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to delete analysis.'))
    } finally {
      setDeleting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-cyan-400" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-white">Analyze Alignment</h1>
        <p className="mt-1 text-sm text-slate-400">
          Compare a resume version against a saved job description to compute explainable scores, skill evidence, and a study roadmap.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-4 py-3 text-sm text-cyan-200">
          {notice}
        </div>
      )}

      <section className="glass-panel rounded-2xl p-6">
        <h2 className="mb-4 text-base font-semibold text-white">Run New Analysis</h2>

        {resumes.length === 0 || jobs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 bg-slate-950/40 p-6 text-sm text-slate-300">
            <p className="font-semibold text-white">Before running an analysis, you need:</p>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-xs text-slate-400">
              <li>
                At least one parsed resume ({resumes.length} ready) —{' '}
                <Link to="/resumes" className="font-semibold text-cyan-300 hover:underline">
                  go to Resumes
                </Link>
              </li>
              <li>
                At least one saved job description ({jobs.length} saved) —{' '}
                <Link to="/jobs" className="font-semibold text-cyan-300 hover:underline">
                  go to Jobs
                </Link>
              </li>
            </ul>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="select-resume" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Resume version
                </label>
                <select
                  id="select-resume"
                  value={resumeId}
                  onChange={(e) => setResumeId(e.target.value)}
                  className="input-dark w-full rounded-xl px-3.5 py-2.5 text-sm"
                >
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label || r.original_filename} ({r.skill_count} skills)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="select-job" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Target job description
                </label>
                <select
                  id="select-job"
                  value={jobId}
                  onChange={(e) => setJobId(e.target.value)}
                  className="input-dark w-full rounded-xl px-3.5 py-2.5 text-sm"
                >
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.title} — {j.company}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-400">
                <input
                  type="checkbox"
                  checked={forceRerun}
                  onChange={(e) => setForceRerun(e.target.checked)}
                  className="h-4 w-4 rounded border-white/20 bg-slate-900 text-cyan-500 focus:ring-cyan-400"
                />
                Force new run instead of reusing an identical cached analysis
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {submitting ? 'Submitting...' : 'Start analysis'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* History */}
      <section className="glass-panel rounded-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
          <h2 className="text-base font-semibold text-white">
            Analysis History ({analyses.length})
          </h2>
          <button
            type="button"
            onClick={() => void loadData()}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {analyses.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            No analyses yet. Pick a resume and job above to generate your first report.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/[0.07] bg-white/[0.02] text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                <tr>
                  <th className="px-5 py-3">Role & Company</th>
                  <th className="px-5 py-3">Resume</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Score</th>
                  <th className="px-5 py-3">Method</th>
                  <th className="px-5 py-3">Created</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {analyses.map((a) => (
                  <tr key={a.id} className="transition hover:bg-white/[0.03]">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-white">{a.job_title}</p>
                      <p className="text-xs text-slate-400">{a.job_company}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-300">{a.resume_label}</td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-1.5">
                        {(a.status === 'queued' || a.status === 'running') && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
                        )}
                        <StatusBadge value={a.status} />
                      </div>
                      {a.error_message && (
                        <p className="mt-1 max-w-xs text-[11px] text-rose-300">{a.error_message}</p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-bold text-white tabular-nums">
                      {a.overall_score !== null ? `${a.overall_score.toFixed(1)}%` : '—'}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-400">
                      {formatMethodLabel(a.method)}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-400 tabular-nums">
                      {formatDateTime(a.created_at)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        {a.status === 'failed' && (
                          <button
                            type="button"
                            onClick={() => void handleRetry(a.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-200 hover:bg-amber-500/20"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Retry
                          </button>
                        )}
                        <Link
                          to={`/analyses/${a.id}`}
                          className="btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-cyan-200"
                        >
                          Open
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(a.id)}
                          className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1 text-rose-300 hover:bg-rose-500/20"
                          aria-label={`Delete analysis ${a.id}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmModal
        open={confirmDeleteId !== null}
        title="Delete analysis report?"
        description="This permanently deletes the analysis report and any roadmap task progress associated with it."
        confirmLabel="Delete report"
        loading={deleting}
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => void executeDelete()}
      />
    </div>
  )
}
