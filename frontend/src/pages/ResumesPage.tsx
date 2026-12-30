import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import {
  AlertCircle,
  Download,
  Eye,
  FileText,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import api, { getApiErrorMessage } from '../services/api'
import { ConfirmModal } from '../components/ConfirmModal'
import { StatusBadge } from '../components/StatusBadge'
import { formatBytes, formatDate } from '../utils/format'
import type { ResumeDetail, ResumeSummary } from '../types/api'

export function ResumesPage() {
  const [resumes, setResumes] = useState<ResumeSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [label, setLabel] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [dragActive, setDragActive] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [showTextModal, setShowTextModal] = useState(false)
  const [textLabel, setTextLabel] = useState('')
  const [pastedText, setPastedText] = useState('')
  const [savingText, setSavingText] = useState(false)
  const [modalError, setModalError] = useState('')

  const [selected, setSelected] = useState<ResumeDetail | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<ResumeSummary | null>(null)
  const [deleting, setDeleting] = useState(false)

  const loadResumes = useCallback(async () => {
    setError('')
    try {
      const res = await api.get<ResumeSummary[]>('/resumes')
      setResumes(res.data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load resumes.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadResumes()
  }, [loadResumes])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showTextModal && !savingText) setShowTextModal(false)
        if (selected) setSelected(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showTextModal, savingText, selected])

  const uploadFile = async (file: File) => {
    setError('')
    setSuccess('')
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('Only PDF files (.pdf) are supported. Use "Paste text resume" for other formats.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('File exceeds the 5 MB limit.')
      return
    }

    const formData = new FormData()
    formData.append('file', file)
    if (label.trim()) {
      formData.append('label', label.trim())
    }

    setUploading(true)
    setUploadProgress(0)
    try {
      const res = await api.post<ResumeDetail>('/resumes', formData, {
        onUploadProgress: (evt) => {
          if (evt.total) {
            setUploadProgress(Math.round((evt.loaded * 100) / evt.total))
          }
        },
      })
      setLabel('')
      if (fileInputRef.current) fileInputRef.current.value = ''
      if (res.data.parse_status === 'ready') {
        setSuccess(
          `Uploaded "${res.data.label || res.data.original_filename}" and extracted ${res.data.skill_count} skill(s).`,
        )
      } else {
        setError(
          res.data.parse_error_message ||
            'File uploaded, but text extraction failed. You can paste resume text manually.',
        )
      }
      await loadResumes()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Upload failed.'))
    } finally {
      setUploading(false)
      setUploadProgress(0)
    }
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragActive(false)
    const file = e.dataTransfer.files?.[0]
    if (file) void uploadFile(file)
  }

  const handlePasteSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setModalError('')
    if (textLabel.trim().length < 2) {
      setModalError('Please enter a label of at least 2 characters.')
      return
    }
    if (pastedText.trim().length < 25) {
      setModalError('Please paste at least 25 characters of resume text.')
      return
    }
    setSavingText(true)
    setError('')
    setSuccess('')
    try {
      const res = await api.post<ResumeDetail>('/resumes/text', {
        label: textLabel.trim(),
        text: pastedText,
      })
      setShowTextModal(false)
      setTextLabel('')
      setPastedText('')
      setSuccess(`Saved "${res.data.label}" with ${res.data.skill_count} extracted skill(s).`)
      await loadResumes()
    } catch (err) {
      setModalError(getApiErrorMessage(err, 'Unable to save resume text.'))
    } finally {
      setSavingText(false)
    }
  }

  const openDetail = async (id: number) => {
    setLoadingDetail(true)
    setError('')
    try {
      const res = await api.get<ResumeDetail>(`/resumes/${id}`)
      setSelected(res.data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not load resume details.'))
    } finally {
      setLoadingDetail(false)
    }
  }

  const handleDownload = async (resume: ResumeSummary) => {
    setError('')
    try {
      const res = await api.get<Blob>(`/resumes/${resume.id}/download`, {
        responseType: 'blob',
      })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = resume.original_filename
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to download file.'))
    }
  }

  const executeDelete = async () => {
    if (!confirmDelete) return
    setDeleting(true)
    setError('')
    setSuccess('')
    try {
      await api.delete(`/resumes/${confirmDelete.id}`)
      if (selected?.id === confirmDelete.id) setSelected(null)
      setConfirmDelete(null)
      setSuccess('Resume deleted.')
      await loadResumes()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to delete resume.'))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">Resumes</h1>
          <p className="mt-1 text-sm text-slate-400">
            Upload PDF versions (max 5 MB), inspect extracted skills, or paste text manually for scanned documents.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setModalError('')
            setShowTextModal(true)
          }}
          className="btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
        >
          <Plus className="h-4 w-4 text-cyan-300" />
          Paste text resume
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {success}
        </div>
      )}

      {/* Upload zone */}
      <div className="glass-panel rounded-2xl p-6">
        <div className="mb-4 max-w-sm">
          <label htmlFor="resume-label" className="mb-1.5 block text-xs font-medium text-slate-300">
            Version label <span className="font-normal text-slate-500">(optional)</span>
          </label>
          <input
            id="resume-label"
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g., Backend Engineer v2"
            className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
          />
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragActive(true)
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-11 text-center transition ${
            dragActive
              ? 'border-cyan-400 bg-cyan-500/10 shadow-[0_0_30px_-10px_rgba(34,211,238,0.4)]'
              : 'border-white/15 bg-slate-950/40 hover:border-cyan-400/40'
          }`}
        >
          <div className="mb-3 flex h-13 w-13 items-center justify-center rounded-2xl border border-cyan-400/30 bg-cyan-500/10 text-cyan-300 shadow-[0_0_24px_-8px_rgba(34,211,238,0.6)]">
            <Upload className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold text-white">
            Drop a PDF resume here, or browse from your computer
          </p>
          <p className="mt-1 text-xs text-slate-400">
            PDF only · Max 5 MB · Stored privately under your account
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="sr-only"
            id="resume-file-input"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void uploadFile(file)
            }}
          />
          <label
            htmlFor="resume-file-input"
            className="btn-primary mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            Choose PDF file
          </label>

          {uploading && (
            <div className="mt-5 w-full max-w-xs">
              <div className="h-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
              <p className="mt-1.5 text-xs text-cyan-300 tabular-nums">
                Uploading & parsing... {uploadProgress}%
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Saved resumes */}
      <section className="glass-panel rounded-2xl">
        <div className="border-b border-white/[0.07] px-5 py-4">
          <h2 className="text-base font-semibold text-white">
            Saved Resume Versions ({resumes.length})
          </h2>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-cyan-400" />
          </div>
        ) : resumes.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <FileText className="mx-auto h-9 w-9 text-slate-600" />
            <p className="mt-3 text-sm font-medium text-slate-300">No resumes uploaded yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Upload a PDF or paste text above to extract skills and run alignment analyses.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {resumes.map((r) => (
              <div
                key={r.id}
                className="flex flex-col gap-3 px-5 py-4 transition hover:bg-white/[0.03] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <FileText className="h-4 w-4 shrink-0 text-cyan-400" />
                    <p className="truncate text-sm font-semibold text-white">
                      {r.label || r.original_filename}
                    </p>
                    <StatusBadge value={r.parse_status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-400 tabular-nums">
                    {r.original_filename} · {formatBytes(r.byte_size)} · {r.page_count} page(s) ·{' '}
                    {r.skill_count} extracted skill(s) · Added {formatDate(r.created_at)}
                  </p>
                  {r.parse_error_message && (
                    <p className="mt-1 text-xs text-rose-300">{r.parse_error_message}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void openDetail(r.id)}
                    className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
                  >
                    <Eye className="h-3.5 w-3.5 text-cyan-300" />
                    Inspect
                  </button>
                  {r.has_file && (
                    <button
                      type="button"
                      onClick={() => void handleDownload(r)}
                      className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
                      title="Download PDF"
                    >
                      <Download className="h-3.5 w-3.5" />
                      PDF
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(r)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
                    aria-label={`Delete ${r.label || r.original_filename}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Paste Text Modal */}
      {showTextModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!savingText) setShowTextModal(false)
          }}
        >
          <div
            className="glass-panel w-full max-w-2xl rounded-2xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">Paste Resume Text</h2>
              <button
                type="button"
                onClick={() => setShowTextModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-4 text-xs text-slate-400">
              Helpful if your PDF is scanned/image-only or if you want to quickly test a tailored resume draft.
            </p>
            {modalError && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
              >
                {modalError}
              </div>
            )}
            <form onSubmit={handlePasteSubmit} className="space-y-4">
              <div>
                <label htmlFor="paste-label" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Label
                </label>
                <input
                  id="paste-label"
                  type="text"
                  required
                  value={textLabel}
                  onChange={(e) => setTextLabel(e.target.value)}
                  placeholder="e.g., Full-Stack Draft v1"
                  className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="paste-text" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Resume text
                </label>
                <textarea
                  id="paste-text"
                  required
                  minLength={25}
                  rows={10}
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  placeholder="Paste your resume summary, skills, projects, and experience..."
                  className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowTextModal(false)}
                  className="btn-secondary rounded-xl px-4 py-2 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingText}
                  className="btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
                >
                  {savingText && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save resume
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail Inspector Modal */}
      {(selected || loadingDetail) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setSelected(null)}
        >
          <div
            className="glass-panel flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-white">
                  {selected?.label || selected?.original_filename || 'Loading...'}
                </h2>
                {selected && (
                  <p className="text-xs text-slate-400">
                    {selected.skill_count} extracted skills · {selected.page_count} page(s)
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="Close inspector"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {loadingDetail ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="h-7 w-7 animate-spin text-cyan-400" />
              </div>
            ) : (
              selected && (
                <div className="space-y-5 overflow-y-auto p-6">
                  <div>
                    <h3 className="mb-2.5 text-sm font-semibold text-white">
                      Detected Skills ({selected.extracted_skills.length})
                    </h3>
                    {selected.extracted_skills.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        No skills from the curated taxonomy were matched in this text.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {selected.extracted_skills.map((s) => (
                          <span
                            key={s.name}
                            title={s.evidence}
                            className="inline-flex items-center rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 text-xs font-medium text-cyan-200"
                          >
                            {s.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h3 className="mb-2 text-sm font-semibold text-white">Extracted Text</h3>
                    <pre className="max-h-96 overflow-auto rounded-xl border border-white/[0.08] bg-slate-950/70 p-4 font-sans text-xs leading-relaxed whitespace-pre-wrap text-slate-300">
                      {selected.extracted_text || 'No extracted text available.'}
                    </pre>
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmDelete !== null}
        title="Delete resume version?"
        description={`Delete "${confirmDelete?.label || confirmDelete?.original_filename}"? Any analyses tied to this resume version will also be removed.`}
        confirmLabel="Delete resume"
        loading={deleting}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => void executeDelete()}
      />
    </div>
  )
}
