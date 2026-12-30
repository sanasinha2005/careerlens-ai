import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import type { ApiErrorBody, AuthTokenResponse } from '../types/api'

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api/v1'

// Access token is kept strictly in memory (never localStorage) to minimize XSS blast radius.
let accessToken: string | null = null
let onSessionExpired: (() => void) | null = null
let refreshPromise: Promise<string | null> | null = null

export function setAccessToken(token: string | null): void {
  accessToken = token
}

export function getAccessToken(): string | null {
  return accessToken
}

export function setSessionExpiredHandler(handler: (() => void) | null): void {
  onSessionExpired = handler
}

const api = axios.create({
  baseURL,
  timeout: 20000,
  withCredentials: true,
})

const authRefreshClient = axios.create({
  baseURL,
  timeout: 15000,
  withCredentials: true,
})

export async function refreshAccessToken(): Promise<AuthTokenResponse | null> {
  try {
    const response = await authRefreshClient.post<AuthTokenResponse>('/auth/refresh')
    setAccessToken(response.data.access_token)
    return response.data
  } catch {
    setAccessToken(null)
    return null
  }
}

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (accessToken) {
    config.headers = config.headers ?? {}
    config.headers.Authorization = `Bearer ${accessToken}`
  }
  return config
})

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorBody>) => {
    const original = error.config as RetryableRequestConfig | undefined
    const status = error.response?.status
    const url = original?.url ?? ''
    const isAuthRoute =
      url.includes('/auth/login') ||
      url.includes('/auth/register') ||
      url.includes('/auth/refresh') ||
      url.includes('/auth/logout')

    if (status === 401 && original && !original._retry && !isAuthRoute) {
      original._retry = true
      if (!refreshPromise) {
        refreshPromise = refreshAccessToken()
          .then((data) => data?.access_token ?? null)
          .finally(() => {
            refreshPromise = null
          })
      }
      const newToken = await refreshPromise
      if (newToken) {
        original.headers = original.headers ?? {}
        original.headers.Authorization = `Bearer ${newToken}`
        return api(original)
      }
      if (onSessionExpired) {
        onSessionExpired()
      }
    }
    return Promise.reject(error)
  },
)

export function getApiErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (axios.isAxiosError<ApiErrorBody>(err)) {
    const body = err.response?.data
    if (body?.errors && body.errors.length > 0) {
      const first = body.errors[0]
      return `${first.field ? `${first.field}: ` : ''}${first.message}`
    }
    if (body?.message) return body.message
    if (typeof body?.detail === 'string') return body.detail
    if (err.code === 'ECONNABORTED') return 'The request timed out. Please check your connection and try again.'
    if (!err.response) return 'Unable to reach the CareerLens AI server. Make sure the backend is running.'
  }
  if (err instanceof Error && err.message) return err.message
  return fallback
}

export default api
