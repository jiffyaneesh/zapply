import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { api, ApiError, setUnauthorizedHandler, type Account } from '../api'

type SessionState = {
  ready: boolean
  account: Account | null
  bootError: string
  refresh: () => Promise<void>
  setAccount: (account: Account | null) => void
  signOut: () => Promise<void>
}

const SessionContext = createContext<SessionState | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [account, setAccountState] = useState<Account | null>(null)
  const [bootError, setBootError] = useState('')
  // Bumped whenever login, verify, or sign-out writes the account, so a slow
  // boot /api/me cannot overwrite a session that started after it.
  const generation = useRef(0)

  const setAccount = useCallback((next: Account | null) => {
    generation.current += 1
    setAccountState(next)
    setBootError('')
    setReady(true)
  }, [])

  const refresh = useCallback(async () => {
    const mine = generation.current
    try {
      const user = await api.me()
      if (generation.current !== mine) return
      setAccountState(user)
      setBootError('')
    } catch (err) {
      if (generation.current !== mine) return
      if (err instanceof ApiError && err.status === 401) {
        setAccountState(null)
        setBootError('')
      } else {
        setBootError('Could not reach the server. Check that the API is running, then retry.')
      }
    } finally {
      if (generation.current === mine) setReady(true)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    setUnauthorizedHandler(() => {
      generation.current += 1
      setAccountState(null)
    })
    return () => setUnauthorizedHandler(null)
  }, [])

  const signOut = useCallback(async () => {
    try {
      await api.logout()
    } finally {
      setAccount(null)
    }
  }, [setAccount])

  const value = useMemo(
    () => ({ ready, account, bootError, refresh, setAccount, signOut }),
    [ready, account, bootError, refresh, setAccount, signOut],
  )

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession() {
  const value = useContext(SessionContext)
  if (!value) throw new Error('useSession needs SessionProvider')
  return value
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { ready, account, bootError, refresh } = useSession()
  const location = useLocation()
  if (!ready) {
    return (
      <div className="auth-boot" role="status">
        Opening your workbench…
      </div>
    )
  }
  if (bootError && !account) {
    return (
      <div className="auth-boot" role="alert">
        <p>{bootError}</p>
        <button type="button" className="auth-retry" onClick={() => void refresh()}>
          Retry
        </button>
      </div>
    )
  }
  if (!account) {
    const next = `${location.pathname}${location.search}`
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />
  }
  return children
}
