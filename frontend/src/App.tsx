
import { useEffect, useState } from 'react'
import { BrainCircuit, Server, Activity } from 'lucide-react'
import api from './services/api'

interface HealthResponse {
  status: string
  service: string
  version: string
  environment: string
}

function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    api.get<HealthResponse>('/health')
      .then(response => {
        setHealth(response.data)
      })
      .catch(() => {
        setError('Unable to connect to backend')
      })
      .finally(() => {
        setLoading(false)
      })
  }, [])

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <main className="mx-auto max-w-5xl px-6 py-20">

        <div className="flex items-center gap-3 mb-6">
          <BrainCircuit size={40} className="text-blue-400" />
          <h1 className="text-4xl font-bold">
            CareerLens AI
          </h1>
        </div>

        <p className="text-slate-400 text-lg mb-12">
          Intelligent career planning, resume analysis
          and job application management.
        </p>

        <div className="grid gap-6 md:grid-cols-2">

          <div className="rounded-xl border border-slate-800
                          bg-slate-900 p-6">
            <Activity className="text-green-400 mb-4" />
            <h2 className="text-xl font-semibold">
              Frontend Status
            </h2>
            <p className="mt-3 text-green-400">
              Operational
            </p>
          </div>

          <div className="rounded-xl border border-slate-800
                          bg-slate-900 p-6">
            <Server className="text-blue-400 mb-4" />

            <h2 className="text-xl font-semibold">
              Backend Status
            </h2>

            {loading && (
              <p className="mt-3 text-yellow-400">
                Connecting...
              </p>
            )}

            {error && (
              <p className="mt-3 text-red-400">
                {error}
              </p>
            )}

            {health && (
              <div className="mt-3 space-y-2">
                <p className="text-green-400">
                  Connected successfully
                </p>
                <p>Status: {health.status}</p>
                <p>Version: {health.version}</p>
                <p>Environment: {health.environment}</p>
              </div>
            )}

          </div>
        </div>

      </main>
    </div>
  )
}

export default App
