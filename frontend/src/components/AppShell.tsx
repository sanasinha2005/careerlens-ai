import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  BrainCircuit,
  Briefcase,
  FileText,
  KanbanSquare,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Sparkles,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import api from '../services/api'

const navItems = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/resumes', label: 'Resumes', icon: FileText },
  { to: '/jobs', label: 'Jobs', icon: Briefcase },
  { to: '/analyze', label: 'Analyze', icon: Sparkles },
  { to: '/applications', label: 'Applications', icon: KanbanSquare },
  { to: '/settings', label: 'Settings', icon: Settings },
]

const PAGE_LABELS: Record<string, string> = {
  '/dashboard': 'Command Center',
  '/resumes': 'Resume Vault',
  '/jobs': 'Target Roles',
  '/analyze': 'Alignment Engine',
  '/applications': 'Application Pipeline',
  '/settings': 'Account & Privacy',
}

export function AppShell() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [apiOnline, setApiOnline] = useState<boolean | null>(null)

  useEffect(() => {
    let active = true
    api
      .get('/health')
      .then(() => {
        if (active) setApiOnline(true)
      })
      .catch(() => {
        if (active) setApiOnline(false)
      })
    return () => {
      active = false
    }
  }, [location.pathname])

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  const currentTitle =
    PAGE_LABELS[location.pathname] ||
    (location.pathname.startsWith('/analyses/')
      ? 'Analysis Report'
      : location.pathname.startsWith('/roadmap/')
        ? 'Preparation Roadmap'
        : 'CareerLens AI')

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#080d1b]/95 backdrop-blur-2xl">
      <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4.5">
        <NavLink
          to="/dashboard"
          className="flex items-center gap-3"
          onClick={() => setMobileOpen(false)}
        >
          <div className="relative flex h-9.5 w-9.5 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-indigo-600 to-cyan-500 text-white shadow-[0_0_24px_-4px_rgba(34,211,238,0.55)]">
            <BrainCircuit className="h-5 w-5" />
          </div>
          <div>
            <span className="block text-sm font-bold tracking-tight text-white">
              CareerLens <span className="text-cyan-300">AI</span>
            </span>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
              Intelligence OS
            </span>
          </div>
        </NavLink>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-5" aria-label="Main navigation">
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `group relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                isActive
                  ? 'border border-cyan-400/25 bg-gradient-to-r from-indigo-500/20 to-cyan-500/10 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                  : 'border border-transparent text-slate-400 hover:bg-white/[0.05] hover:text-slate-100'
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-gradient-to-b from-indigo-400 to-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
                )}
                <Icon
                  className={`h-4.5 w-4.5 shrink-0 transition-colors ${
                    isActive ? 'text-cyan-300' : 'text-slate-400 group-hover:text-cyan-200'
                  }`}
                />
                <span>{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Engine status chip */}
      <div className="mx-3 mb-3 rounded-xl border border-white/[0.07] bg-slate-900/60 px-3.5 py-2.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-slate-400">API Engine</span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span
              className={`h-2 w-2 rounded-full ${
                apiOnline === null
                  ? 'bg-slate-500'
                  : apiOnline
                    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                    : 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.9)]'
              }`}
            />
            <span
              className={
                apiOnline === null
                  ? 'text-slate-400'
                  : apiOnline
                    ? 'text-emerald-300'
                    : 'text-rose-300'
              }
            >
              {apiOnline === null ? 'Checking' : apiOnline ? 'Online' : 'Offline'}
            </span>
          </span>
        </div>
      </div>

      <div className="border-t border-white/[0.07] p-4">
        <div className="mb-3 flex items-center gap-3 px-1">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-cyan-400/30 bg-gradient-to-br from-indigo-500/30 to-cyan-500/20 text-sm font-bold text-cyan-200">
            {user?.name?.charAt(0).toUpperCase() || 'U'}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">{user?.name}</p>
            <p className="truncate text-xs text-slate-400">{user?.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="btn-secondary flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-white/[0.07] lg:fixed lg:inset-y-0 lg:z-40 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] border-r border-white/10 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/[0.07] bg-[#060913]/80 px-4 py-3 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 lg:hidden">
              <BrainCircuit className="h-5 w-5 text-cyan-400" />
              <span className="text-sm font-bold text-white">CareerLens AI</span>
            </div>
            <div className="hidden items-center gap-2 lg:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.9)]" />
              <span className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
                {currentTitle}
              </span>
            </div>
          </div>

          <Link
            to="/analyze"
            className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
          >
            <Sparkles className="h-3.5 w-3.5" />
            New Analysis
          </Link>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
