import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Calendar, KanbanSquare, List, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react'
import api, { getApiErrorMessage } from '../services/api'
import { ConfirmModal } from '../components/ConfirmModal'
import { StatusBadge } from '../components/StatusBadge'
import { formatDate, formatDateTime, toDateTimeLocalValue } from '../utils/format'
import type { ApplicationRecord, ApplicationStatus, Job } from '../types/api'

const STATUS_ORDER: ApplicationStatus[] = [
  'saved',
  'applied',
  'interview',
  'offer',
  'rejected',
  'withdrawn',
]

export function ApplicationsPage() {
  const [applications, setApplications] = useState<ApplicationRecord[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState<'kanban' | 'table'>('kanban')
  const [statusFilter, setStatusFilter] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [addOpen, setAddOpen] = useState(false)
  const [addJobId, setAddJobId] = useState('')
  const [addStatus, setAddStatus] = useState<ApplicationStatus>('saved')
  const [addNotes, setAddNotes] = useState('')
  const [addError, setAddError] = useState('')
  const [savingAdd, setSavingAdd] = useState(false)

  const [editing, setEditing] = useState<ApplicationRecord | null>(null)
  const [editStatus, setEditStatus] = useState<ApplicationStatus>('saved')
  const [editInterview, setEditInterview] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [editEventNote, setEditEventNote] = useState('')
  const [editError, setEditError] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)

  const [confirmDelete, setConfirmDelete] = useState<ApplicationRecord | null>(null)
  const [deleting, setDeleting] = useState(false)

  const loadData = useCallback(async () => {
    setError('')
    try {
      const [appsRes, jobsRes] = await Promise.all([
        api.get<ApplicationRecord[]>('/applications'),
        api.get<Job[]>('/jobs'),
      ])
      setApplications(appsRes.data)
      setJobs(jobsRes.data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load applications.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (addOpen && !savingAdd) setAddOpen(false)
        if (editing && !savingEdit) setEditing(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [addOpen, savingAdd, editing, savingEdit])

  const trackedJobIds = new Set(applications.map((a) => a.job_id))
  const untrackedJobs = jobs.filter((j) => !trackedJobIds.has(j.id))

  const openAdd = () => {
    setAddJobId(untrackedJobs[0] ? String(untrackedJobs[0].id) : '')
    setAddStatus('saved')
    setAddNotes('')
    setAddError('')
    setAddOpen(true)
  }

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault()
    if (!addJobId) return
    setSavingAdd(true)
    setAddError('')
    setNotice('')
    try {
      await api.post('/applications', {
        job_id: Number(addJobId),
        status: addStatus,
        notes: addNotes.trim() || null,
      })
      setAddOpen(false)
      setNotice('Application added to tracker.')
      await loadData()
    } catch (err) {
      setAddError(getApiErrorMessage(err, 'Could not add application.'))
    } finally {
      setSavingAdd(false)
    }
  }

  const handleQuickStatus = async (app: ApplicationRecord, newStatus: ApplicationStatus) => {
    if (app.status === newStatus) return
    setError('')
    try {
      const res = await api.patch<ApplicationRecord>(`/applications/${app.id}`, {
        status: newStatus,
      })
      setApplications((prev) => prev.map((a) => (a.id === app.id ? res.data : a)))
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to update application status.'))
    }
  }

  const openEdit = (app: ApplicationRecord) => {
    setEditing(app)
    setEditStatus(app.status)
    setEditInterview(toDateTimeLocalValue(app.next_interview_at))
    setEditNotes(app.notes || '')
    setEditEventNote('')
    setEditError('')
  }

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault()
    if (!editing) return
    setSavingEdit(true)
    setEditError('')
    try {
      const res = await api.patch<ApplicationRecord>(`/applications/${editing.id}`, {
        status: editStatus,
        next_interview_at: editInterview ? new Date(editInterview).toISOString() : null,
        notes: editNotes.trim() || null,
        event_note: editEventNote.trim() || undefined,
      })
      setApplications((prev) => prev.map((a) => (a.id === editing.id ? res.data : a)))
      setEditing(null)
      setNotice('Application updated.')
    } catch (err) {
      setEditError(getApiErrorMessage(err, 'Unable to save application changes.'))
    } finally {
      setSavingEdit(false)
    }
  }

  const executeDelete = async () => {
    if (!confirmDelete) return
    setDeleting(true)
    setError('')
    try {
      await api.delete(`/applications/${confirmDelete.id}`)
      setApplications((prev) => prev.filter((a) => a.id !== confirmDelete.id))
      if (editing?.id === confirmDelete.id) setEditing(null)
      setConfirmDelete(null)
      setNotice('Application removed.')
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to delete application.'))
    } finally {
      setDeleting(false)
    }
  }

  const visibleApps = statusFilter
    ? applications.filter((a) => a.status === statusFilter)
    : applications

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-cyan-400" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">Application Tracker</h1>
          <p className="mt-1 text-sm text-slate-400">
            Track roles from saved through interview and outcome with notes and status history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex rounded-xl border border-white/10 bg-slate-950/60 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setView('kanban')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                view === 'kanban'
                  ? 'bg-gradient-to-r from-indigo-500/30 to-cyan-500/20 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <KanbanSquare className="h-3.5 w-3.5" />
              Board
            </button>
            <button
              type="button"
              onClick={() => setView('table')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                view === 'table'
                  ? 'bg-gradient-to-r from-indigo-500/30 to-cyan-500/20 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Table
            </button>
          </div>
          <button
            type="button"
            onClick={openAdd}
            className="btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
          >
            <Plus className="h-4 w-4" />
            Track job
          </button>
        </div>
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

      {applications.length === 0 ? (
        <div className="glass-panel rounded-2xl border-dashed border-white/15 px-6 py-14 text-center">
          <KanbanSquare className="mx-auto h-10 w-10 text-slate-600" />
          <p className="mt-3 text-sm font-semibold text-white">No tracked applications yet</p>
          <p className="mt-1 text-xs text-slate-400">
            Save a job description and add it here to track deadlines, interviews, and outcomes.
          </p>
          {jobs.length > 0 ? (
            <button
              type="button"
              onClick={openAdd}
              className="btn-primary mt-5 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
            >
              <Plus className="h-4 w-4" />
              Track a saved job
            </button>
          ) : (
            <Link
              to="/jobs"
              className="btn-primary mt-5 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
            >
              Go to Jobs
            </Link>
          )}
        </div>
      ) : view === 'kanban' ? (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {STATUS_ORDER.map((status) => {
            const colApps = applications.filter((a) => a.status === status)
            return (
              <div
                key={status}
                className="flex w-72 shrink-0 flex-col rounded-2xl border border-white/[0.08] bg-slate-950/45 backdrop-blur-md"
              >
                <div className="flex items-center justify-between border-b border-white/[0.07] px-3.5 py-3">
                  <StatusBadge value={status} />
                  <span className="text-xs font-semibold text-slate-400 tabular-nums">
                    {colApps.length}
                  </span>
                </div>
                <div className="flex-1 space-y-3 p-3">
                  {colApps.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-600">Empty</p>
                  ) : (
                    colApps.map((app) => (
                      <div
                        key={app.id}
                        className="rounded-xl border border-white/[0.08] bg-slate-900/75 p-3.5 shadow-lg transition hover:border-cyan-400/30"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-white">
                              {app.job_title}
                            </p>
                            <p className="truncate text-xs text-slate-400">{app.job_company}</p>
                          </div>
                          {app.latest_score !== null && app.latest_analysis_id && (
                            <Link
                              to={`/analyses/${app.latest_analysis_id}`}
                              className="shrink-0 rounded-md border border-cyan-400/30 bg-cyan-500/10 px-1.5 py-0.5 text-[11px] font-bold text-cyan-200 tabular-nums hover:bg-cyan-500/20"
                            >
                              {app.latest_score.toFixed(0)}%
                            </Link>
                          )}
                        </div>
                        {app.next_interview_at && (
                          <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-cyan-300 tabular-nums">
                            <Calendar className="h-3 w-3" />
                            {formatDateTime(app.next_interview_at)}
                          </p>
                        )}
                        {app.notes && (
                          <p className="mt-2 line-clamp-2 text-xs text-slate-400">{app.notes}</p>
                        )}
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <select
                            value={app.status}
                            aria-label={`Change status for ${app.job_title}`}
                            onChange={(e) =>
                              void handleQuickStatus(app, e.target.value as ApplicationStatus)
                            }
                            className="input-dark rounded-lg px-2 py-1 text-[11px] font-medium"
                          >
                            {STATUS_ORDER.map((s) => (
                              <option key={s} value={s}>
                                {s.charAt(0).toUpperCase() + s.slice(1)}
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(app)}
                              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
                              aria-label={`Edit ${app.job_title}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(app)}
                              className="rounded-lg p-1.5 text-rose-400 transition hover:bg-rose-500/15"
                              aria-label={`Delete ${app.job_title}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <section className="glass-panel rounded-2xl">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
            <span className="text-xs font-semibold text-slate-400 tabular-nums">
              {visibleApps.length} application(s)
            </span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="input-dark rounded-lg px-3 py-1.5 text-xs"
            >
              <option value="">All statuses</option>
              {STATUS_ORDER.map((s) => (
                <option key={s} value={s}>
                  {s.charAt(0).toUpperCase() + s.slice(1)}
                </option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/[0.07] bg-white/[0.02] text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                <tr>
                  <th className="px-5 py-3">Role & Company</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Match</th>
                  <th className="px-5 py-3">Applied</th>
                  <th className="px-5 py-3">Next Interview</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {visibleApps.map((app) => (
                  <tr key={app.id} className="transition hover:bg-white/[0.03]">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-white">{app.job_title}</p>
                      <p className="text-xs text-slate-400">{app.job_company}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge value={app.status} />
                    </td>
                    <td className="px-5 py-3.5 text-xs font-bold tabular-nums">
                      {app.latest_score !== null && app.latest_analysis_id ? (
                        <Link
                          to={`/analyses/${app.latest_analysis_id}`}
                          className="text-cyan-300 hover:underline"
                        >
                          {app.latest_score.toFixed(0)}%
                        </Link>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-400 tabular-nums">
                      {formatDate(app.applied_at)}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-400 tabular-nums">
                      {formatDateTime(app.next_interview_at)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(app)}
                        className="btn-secondary mr-2 rounded-lg px-2.5 py-1 text-xs font-medium"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(app)}
                        className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Track new job modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!savingAdd) setAddOpen(false)
          }}
        >
          <div
            className="glass-panel w-full max-w-md rounded-2xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">Track Application</h2>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {addError && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
              >
                {addError}
              </div>
            )}
            {untrackedJobs.length === 0 ? (
              <div className="space-y-4">
                <p className="text-sm text-slate-300">
                  All your saved jobs are already tracked. Add another job description first to track a new role.
                </p>
                <Link
                  to="/jobs"
                  className="btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
                >
                  Go to Jobs
                </Link>
              </div>
            ) : (
              <form onSubmit={handleAdd} className="space-y-4">
                <div>
                  <label htmlFor="add-job" className="mb-1.5 block text-xs font-medium text-slate-300">
                    Job
                  </label>
                  <select
                    id="add-job"
                    value={addJobId}
                    onChange={(e) => setAddJobId(e.target.value)}
                    className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
                  >
                    {untrackedJobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.title} — {j.company}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="add-status" className="mb-1.5 block text-xs font-medium text-slate-300">
                    Initial status
                  </label>
                  <select
                    id="add-status"
                    value={addStatus}
                    onChange={(e) => setAddStatus(e.target.value as ApplicationStatus)}
                    className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
                  >
                    {STATUS_ORDER.map((s) => (
                      <option key={s} value={s}>
                        {s.charAt(0).toUpperCase() + s.slice(1)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="add-notes" className="mb-1.5 block text-xs font-medium text-slate-300">
                    Notes
                  </label>
                  <textarea
                    id="add-notes"
                    rows={3}
                    value={addNotes}
                    onChange={(e) => setAddNotes(e.target.value)}
                    className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setAddOpen(false)}
                    className="btn-secondary rounded-xl px-4 py-2 text-sm font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingAdd}
                    className="btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
                  >
                    {savingAdd && <Loader2 className="h-4 w-4 animate-spin" />}
                    {savingAdd ? 'Saving...' : 'Add'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Edit Application & Event Timeline Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!savingEdit) setEditing(null)
          }}
        >
          <div
            className="glass-panel flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-white">{editing.job_title}</h2>
                <p className="text-xs text-slate-400">{editing.job_company}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-5 overflow-y-auto p-6">
              {editError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
                >
                  {editError}
                </div>
              )}

              <form onSubmit={handleSaveEdit} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="edit-status" className="mb-1.5 block text-xs font-medium text-slate-300">
                      Status
                    </label>
                    <select
                      id="edit-status"
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as ApplicationStatus)}
                      className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
                    >
                      {STATUS_ORDER.map((s) => (
                        <option key={s} value={s}>
                          {s.charAt(0).toUpperCase() + s.slice(1)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="edit-interview" className="mb-1.5 block text-xs font-medium text-slate-300">
                      Next interview
                    </label>
                    <input
                      id="edit-interview"
                      type="datetime-local"
                      value={editInterview}
                      onChange={(e) => setEditInterview(e.target.value)}
                      className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>

                {editStatus !== editing.status && (
                  <div>
                    <label htmlFor="edit-event-note" className="mb-1.5 block text-xs font-medium text-slate-300">
                      Status change note (optional)
                    </label>
                    <input
                      id="edit-event-note"
                      type="text"
                      value={editEventNote}
                      onChange={(e) => setEditEventNote(e.target.value)}
                      placeholder="e.g., Recruiter scheduled technical screen"
                      className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="edit-notes" className="mb-1.5 block text-xs font-medium text-slate-300">
                    Notes
                  </label>
                  <textarea
                    id="edit-notes"
                    rows={4}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Interview feedback, recruiter contact, prep reminders..."
                    className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className="btn-secondary rounded-xl px-4 py-2 text-sm font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
                  >
                    {savingEdit && <Loader2 className="h-4 w-4 animate-spin" />}
                    {savingEdit ? 'Saving...' : 'Save changes'}
                  </button>
                </div>
              </form>

              {editing.events.length > 0 && (
                <div className="border-t border-white/[0.08] pt-4">
                  <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                    Status History
                  </h3>
                  <div className="space-y-2.5">
                    {editing.events.map((ev) => (
                      <div key={ev.id} className="flex items-start justify-between gap-3 text-xs">
                        <div>
                          <span className="font-semibold capitalize text-cyan-200">
                            {ev.new_status}
                          </span>
                          {ev.note && <span className="ml-2 text-slate-400">{ev.note}</span>}
                        </div>
                        <span className="shrink-0 text-slate-500 tabular-nums">
                          {formatDateTime(ev.occurred_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmDelete !== null}
        title="Remove application from tracker?"
        description={`Remove "${confirmDelete?.job_title}" at ${confirmDelete?.job_company} from your tracker? The saved job description will remain available.`}
        confirmLabel="Remove"
        loading={deleting}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => void executeDelete()}
      />
    </div>
  )
}
