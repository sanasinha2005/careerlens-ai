import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Briefcase,
  Calendar,
  Check,
  ExternalLink,
  KanbanSquare,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import api, { getApiErrorMessage } from '../services/api'
import { ConfirmModal } from '../components/ConfirmModal'
import { formatDate, toDateInputValue } from '../utils/format'
import type { ApplicationRecord, Job, WorkMode } from '../types/api'

interface JobFormState {
  company: string
  title: string
  description: string
  location: string
  work_mode: '' | WorkMode
  source_url: string
  deadline: string
}

const emptyForm: JobFormState = {
  company: '',
  title: '',
  description: '',
  location: '',
  work_mode: '',
  source_url: '',
  deadline: '',
}

export function JobsPage() {
  const navigate = useNavigate()
  const [jobs, setJobs] = useState<Job[]>([])
  const [trackedJobIds, setTrackedJobIds] = useState<Set<number>>(new Set())
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [workModeFilter, setWorkModeFilter] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingJob, setEditingJob] = useState<Job | null>(null)
  const [form, setForm] = useState<JobFormState>(emptyForm)
  const [modalError, setModalError] = useState('')
  const [saving, setSaving] = useState(false)
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<Job | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [trackingId, setTrackingId] = useState<number | null>(null)

  const loadJobs = useCallback(async () => {
    setError('')
    try {
      const params: Record<string, string> = {}
      if (query.trim()) params.q = query.trim()
      if (workModeFilter) params.work_mode = workModeFilter
      const [jobsRes, appsRes] = await Promise.all([
        api.get<Job[]>('/jobs', { params }),
        api.get<ApplicationRecord[]>('/applications'),
      ])
      setJobs(jobsRes.data)
      setTrackedJobIds(new Set(appsRes.data.map((a) => a.job_id)))
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load job descriptions.'))
    } finally {
      setLoading(false)
    }
  }, [query, workModeFilter])

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadJobs()
    }, 150)
    return () => clearTimeout(timer)
  }, [loadJobs])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && modalOpen && !saving) setModalOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [modalOpen, saving])

  const openCreate = () => {
    setEditingJob(null)
    setForm(emptyForm)
    setModalError('')
    setModalOpen(true)
  }

  const openEdit = (job: Job) => {
    setEditingJob(job)
    setForm({
      company: job.company,
      title: job.title,
      description: job.description,
      location: job.location || '',
      work_mode: job.work_mode || '',
      source_url: job.source_url || '',
      deadline: toDateInputValue(job.deadline),
    })
    setModalError('')
    setModalOpen(true)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setModalError('')
    setSaving(true)
    setError('')
    setNotice('')
    const payload = {
      company: form.company.trim(),
      title: form.title.trim(),
      description: form.description.trim(),
      location: form.location.trim() || null,
      work_mode: form.work_mode || null,
      source_url: form.source_url.trim() || null,
      deadline: form.deadline || null,
    }
    try {
      if (editingJob) {
        await api.patch(`/jobs/${editingJob.id}`, payload)
        setNotice('Job description updated and skills re-extracted.')
      } else {
        await api.post('/jobs', payload)
        setNotice('Job description saved and skills extracted.')
      }
      setModalOpen(false)
      await loadJobs()
    } catch (err) {
      setModalError(getApiErrorMessage(err, 'Unable to save job description.'))
    } finally {
      setSaving(false)
    }
  }

  const executeDelete = async () => {
    if (!confirmDelete) return
    setDeleting(true)
    setError('')
    try {
      await api.delete(`/jobs/${confirmDelete.id}`)
      setConfirmDelete(null)
      setNotice('Job deleted.')
      await loadJobs()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to delete job.'))
    } finally {
      setDeleting(false)
    }
  }

  const handleTrack = async (job: Job) => {
    setTrackingId(job.id)
    setError('')
    setNotice('')
    try {
      await api.post('/applications', { job_id: job.id, status: 'saved' })
      setTrackedJobIds((prev) => new Set([...prev, job.id]))
      setNotice(`Added "${job.title}" to your application tracker.`)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not add job to tracker.'))
    } finally {
      setTrackingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">Job Descriptions</h1>
          <p className="mt-1 text-sm text-slate-400">
            Save target roles and automatically inspect extracted required and preferred skills.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
        >
          <Plus className="h-4 w-4" />
          Add job
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      {/* Search & filter bar */}
      <div className="glass-panel flex flex-col gap-3 rounded-2xl p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by job title, company, or location..."
            className="input-dark w-full rounded-xl py-2 pr-3 pl-10 text-sm"
          />
        </div>
        <select
          value={workModeFilter}
          onChange={(e) => setWorkModeFilter(e.target.value)}
          aria-label="Filter by work mode"
          className="input-dark rounded-xl px-3.5 py-2 text-sm"
        >
          <option value="">All work modes</option>
          <option value="remote">Remote</option>
          <option value="hybrid">Hybrid</option>
          <option value="onsite">On-site</option>
        </select>
      </div>

      {/* Job cards */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-cyan-400" />
        </div>
      ) : jobs.length === 0 ? (
        <div className="glass-panel rounded-2xl border-dashed border-white/15 px-6 py-14 text-center">
          <Briefcase className="mx-auto h-10 w-10 text-slate-600" />
          <p className="mt-3 text-sm font-semibold text-white">No saved job descriptions</p>
          <p className="mt-1 text-xs text-slate-400">
            Add a job posting to extract skills and compare it against your resume.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="btn-primary mt-5 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
          >
            <Plus className="h-4 w-4" />
            Add your first job
          </button>
        </div>
      ) : (
        <div className="grid gap-4">
          {jobs.map((job) => {
            const expanded = expandedId === job.id
            const isTracked = trackedJobIds.has(job.id)
            const reqCount = job.extracted_skills.required.length
            const prefCount = job.extracted_skills.preferred.length
            const unkCount = job.extracted_skills.unknown.length

            return (
              <article key={job.id} className="glass-panel glass-panel-hover rounded-2xl p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-base font-bold text-white">{job.title}</h2>
                      {job.work_mode && (
                        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs font-medium capitalize text-slate-300">
                          {job.work_mode}
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                      <span className="font-semibold text-cyan-200">{job.company}</span>
                      {job.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" />
                          {job.location}
                        </span>
                      )}
                      {job.deadline && (
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Calendar className="h-3.5 w-3.5" />
                          Deadline: {formatDate(job.deadline)}
                        </span>
                      )}
                      {job.source_url && (
                        <a
                          href={job.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                        >
                          Source
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {job.extracted_skills.required.map((s) => (
                        <span
                          key={`req-${s.name}`}
                          title={`Required · ${s.evidence}`}
                          className="rounded-full border border-rose-400/30 bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-200"
                        >
                          {s.name}
                        </span>
                      ))}
                      {job.extracted_skills.preferred.map((s) => (
                        <span
                          key={`pref-${s.name}`}
                          title={`Preferred · ${s.evidence}`}
                          className="rounded-full border border-sky-400/30 bg-sky-500/10 px-2.5 py-0.5 text-xs font-medium text-sky-200"
                        >
                          {s.name}
                        </span>
                      ))}
                      {job.extracted_skills.unknown.slice(0, expanded ? undefined : 5).map((s) => (
                        <span
                          key={`unk-${s.name}`}
                          title={s.evidence}
                          className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs font-medium text-slate-300"
                        >
                          {s.name}
                        </span>
                      ))}
                      {reqCount === 0 && prefCount === 0 && unkCount === 0 && (
                        <span className="text-xs text-slate-500">
                          No curated taxonomy skills detected
                        </span>
                      )}
                    </div>

                    <div className="mt-3 flex items-center gap-3 text-xs text-slate-400 tabular-nums">
                      <span>
                        <strong className="text-rose-300">{reqCount}</strong> required ·{' '}
                        <strong className="text-sky-300">{prefCount}</strong> preferred
                        {unkCount > 0 ? ` · ${unkCount} general` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : job.id)}
                        className="font-semibold text-cyan-300 hover:underline"
                      >
                        {expanded ? 'Hide description' : 'View full description'}
                      </button>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(`/analyze?jobId=${job.id}`)}
                      className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Analyze
                    </button>
                    {isTracked ? (
                      <Link
                        to="/applications"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Tracked
                      </Link>
                    ) : (
                      <button
                        type="button"
                        disabled={trackingId === job.id}
                        onClick={() => void handleTrack(job)}
                        className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-60"
                      >
                        {trackingId === job.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <KanbanSquare className="h-3.5 w-3.5" />
                        )}
                        Track
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEdit(job)}
                      className="btn-secondary rounded-lg p-1.5"
                      aria-label={`Edit ${job.title}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(job)}
                      className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 transition hover:bg-rose-500/20"
                      aria-label={`Delete ${job.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {expanded && (
                  <pre className="mt-4 max-h-72 overflow-auto rounded-xl border border-white/[0.08] bg-slate-950/70 p-4 font-sans text-xs leading-relaxed whitespace-pre-wrap text-slate-300">
                    {job.description}
                  </pre>
                )}
              </article>
            )
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!saving) setModalOpen(false)
          }}
        >
          <div
            className="glass-panel flex max-h-[92vh] w-full max-w-2xl flex-col rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
              <h2 className="text-lg font-bold text-white">
                {editingJob ? 'Edit Job Description' : 'Add Job Description'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto p-6">
              {modalError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
                >
                  {modalError}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="job-company" className="mb-1.5 block text-xs font-medium text-slate-300">
                    Company
                  </label>
                  <input
                    id="job-company"
                    type="text"
                    required
                    value={form.company}
                    onChange={(e) => setForm({ ...form, company: e.target.value })}
                    placeholder="Acme Systems"
                    className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="job-title" className="mb-1.5 block text-xs font-medium text-slate-300">
                    Job title
                  </label>
                  <input
                    id="job-title"
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="Backend Engineer"
                    className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="job-location" className="mb-1.5 block text-xs font-medium text-slate-300">
                    Location
                  </label>
                  <input
                    id="job-location"
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    placeholder="Bengaluru / Remote"
                    className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="job-mode" className="mb-1.5 block text-xs font-medium text-slate-300">
                    Work mode
                  </label>
                  <select
                    id="job-mode"
                    value={form.work_mode}
                    onChange={(e) =>
                      setForm({ ...form, work_mode: e.target.value as '' | WorkMode })
                    }
                    className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
                  >
                    <option value="">Unspecified</option>
                    <option value="remote">Remote</option>
                    <option value="hybrid">Hybrid</option>
                    <option value="onsite">On-site</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="job-deadline" className="mb-1.5 block text-xs font-medium text-slate-300">
                    Deadline
                  </label>
                  <input
                    id="job-deadline"
                    type="date"
                    value={form.deadline}
                    onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                    className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="job-url" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Source URL <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <input
                  id="job-url"
                  type="url"
                  value={form.source_url}
                  onChange={(e) => setForm({ ...form, source_url: e.target.value })}
                  placeholder="https://..."
                  className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="job-desc" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Job description
                </label>
                <textarea
                  id="job-desc"
                  required
                  minLength={20}
                  rows={9}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Paste the full job description including Required and Preferred Qualifications headings for accurate skill classification..."
                  className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn-secondary rounded-xl px-4 py-2 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editingJob ? 'Save changes' : 'Save job'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmDelete !== null}
        title="Delete job description?"
        description={`Delete "${confirmDelete?.title}" at ${confirmDelete?.company}? Associated analyses and tracker entries will also be deleted.`}
        confirmLabel="Delete job"
        loading={deleting}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => void executeDelete()}
      />
    </div>
  )
}
