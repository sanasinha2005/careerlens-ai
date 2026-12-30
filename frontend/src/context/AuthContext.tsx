import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import api, { refreshAccessToken, setAccessToken, setSessionExpiredHandler } from '../services/api'
import type { AuthTokenResponse, User } from '../types/api'

interface AuthContextValue {
  user: User | null
  isLoading: boolean
  isAuthenticated: boolean
  login: (email: string, password: string) => Promise<User>
  register: (name: string, email: string, password: string, headline?: string) => Promise<User>
  logout: () => Promise<void>
  updateProfile: (payload: { name?: string; headline?: string }) => Promise<User>
  deleteAccount: (confirmation: string) => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null)
    })

    let active = true
    refreshAccessToken()
      .then((data) => {
        if (active && data) {
          setUser(data.user)
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
      setSessionExpiredHandler(null)
    }
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.post<AuthTokenResponse>('/auth/login', { email, password })
    setAccessToken(res.data.access_token)
    setUser(res.data.user)
    return res.data.user
  }, [])

  const register = useCallback(async (name: string, email: string, password: string, headline?: string) => {
    const res = await api.post<AuthTokenResponse>('/auth/register', {
      name,
      email,
      password,
      headline: headline?.trim() || undefined,
    })
    setAccessToken(res.data.access_token)
    setUser(res.data.user)
    return res.data.user
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout')
    } finally {
      setAccessToken(null)
      setUser(null)
    }
  }, [])

  const updateProfile = useCallback(async (payload: { name?: string; headline?: string }) => {
    const res = await api.patch<User>('/users/me', payload)
    setUser(res.data)
    return res.data
  }, [])

  const deleteAccount = useCallback(async (confirmation: string) => {
    await api.delete('/users/me', { data: { confirmation } })
    setAccessToken(null)
    setUser(null)
  }, [])

  const refreshUser = useCallback(async () => {
    const res = await api.get<User>('/users/me')
    setUser(res.data)
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: user !== null,
        login,
        register,
        logout,
        updateProfile,
        deleteAccount,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider')
  }
  return ctx
}
