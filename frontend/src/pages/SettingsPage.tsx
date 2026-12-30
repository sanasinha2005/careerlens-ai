import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  Database,
  Loader2,
  LogOut,
  Shield,
  Trash2,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import api, { getApiErrorMessage } from '../services/api'
import { formatDate } from '../utils/format'

export function SettingsPage() {
  const { user, updateProfile, logout, deleteAccount } = useAuth()
  const navigate = useNavigate()

  const [name, setName] = useState(user?.name || '')
  const [headline, setHeadline] = useState(user?.headline || '')
  const [saving, setSaving] = useState(false)
  const [profileMsg, setProfileMsg] = useState('')
  const [error, setError] = useState('')

  const [seeding, setSeeding] = useState(false)
  const [seedMsg, setSeedMsg] = useState('')

  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [deleting, setDeleting] = useState(false)

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    setProfileMsg('')
    try {
      await updateProfile({ name: name.trim(), headline: headline.trim() })
      setProfileMsg('Profile updated successfully.')
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to update profile.'))
    } finally {
      setSaving(false)
    }
  }

  const handleSeed = async () => {
    setSeeding(true)
    setError('')
    setSeedMsg('')
    try {
      const res = await api.post<{ message: string }>('/demo/seed')
      setSeedMsg(res.data.message)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not load fictional sample data.'))
    } finally {
      setSeeding(false)
    }
  }

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  const handleDeleteAccount = async (e: FormEvent) => {
    e.preventDefault()
    if (deleteConfirm.trim() !== 'DELETE') {
      setError('Type DELETE in uppercase to confirm account deletion.')
      return
    }
    setDeleting(true)
    setError('')
    try {
      await deleteAccount('DELETE')
      navigate('/login', { replace: true })
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to delete account.'))
      setDeleting(false)
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-white">Settings</h1>
        <p className="mt-1 text-sm text-slate-400">
          Manage your profile, session, privacy controls, and stored data.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}
      {profileMsg && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {profileMsg}
        </div>
      )}
      {seedMsg && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-4 py-3 text-sm text-cyan-200">
          <span>{seedMsg}</span>
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1 font-semibold text-white hover:underline"
          >
            Open dashboard
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* Profile */}
      <section className="glass-panel rounded-2xl p-6">
        <h2 className="text-base font-semibold text-white">Profile</h2>
        <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
          Member since {formatDate(user?.created_at)}
        </p>

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div>
            <label htmlFor="set-email" className="mb-1.5 block text-xs font-medium text-slate-300">
              Email
            </label>
            <input
              id="set-email"
              type="email"
              disabled
              value={user?.email || ''}
              className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="set-name" className="mb-1.5 block text-xs font-medium text-slate-300">
              Full name
            </label>
            <input
              id="set-name"
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="set-headline" className="mb-1.5 block text-xs font-medium text-slate-300">
              Target role / headline
            </label>
            <input
              id="set-headline"
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="e.g., Full-Stack Engineer"
              className="input-dark w-full rounded-xl px-3.5 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save profile
          </button>
        </form>
      </section>

      {/* Privacy & Sample data */}
      <section className="glass-panel rounded-2xl p-6">
        <div className="flex items-center gap-2">
          <Shield className="h-5 w-5 text-emerald-400" />
          <h2 className="text-base font-semibold text-white">Privacy & Data Handling</h2>
        </div>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-300">
          <li>All uploaded PDFs are stored privately under randomized keys scoped to your account.</li>
          <li>Core resume parsing, skill matching, and recommendations run locally with zero paid third-party LLM calls.</li>
          <li>Passwords are hashed with Argon2id; refresh sessions are stored as SHA-256 hashes in HTTP-only cookies and revoked on sign out.</li>
          <li>Scores estimate text and skill alignment only — they do not predict hiring probability.</li>
        </ul>

        <div className="mt-5 flex flex-wrap gap-3 border-t border-white/[0.08] pt-4">
          <button
            type="button"
            onClick={() => void handleSeed()}
            disabled={seeding}
            className="btn-secondary inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium"
          >
            {seeding ? <Loader2 className="h-4 w-4 animate-spin text-cyan-300" /> : <Database className="h-4 w-4 text-cyan-300" />}
            Load fictional sample data
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="btn-secondary inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </section>

      {/* Danger zone */}
      <section className="glass-panel rounded-2xl border-rose-500/30 bg-rose-950/20 p-6">
        <div className="flex items-center gap-2 text-rose-300">
          <AlertTriangle className="h-5 w-5" />
          <h2 className="text-base font-semibold">Delete Account & All Data</h2>
        </div>
        <p className="mt-2 text-sm text-rose-200/80">
          Permanently deletes your account, uploaded resume files, saved jobs, analyses, roadmaps, and application tracker history. This cannot be undone.
        </p>
        <form onSubmit={handleDeleteAccount} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="text"
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
            placeholder="Type DELETE to confirm"
            aria-label="Type DELETE to confirm account deletion"
            className="input-dark rounded-xl border-rose-500/35 px-3.5 py-2 text-sm focus:border-rose-400 focus:ring-rose-500/20"
          />
          <button
            type="submit"
            disabled={deleting || deleteConfirm.trim() !== 'DELETE'}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-400/40 bg-rose-600/90 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            Permanently delete account
          </button>
        </form>
      </section>
    </div>
  )
}
