import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Eye, EyeOff, Moon, Sun } from 'lucide-react'
import { api, ApiError, type Account, type AuthConfig } from '../api'
import { WORKBENCH_PATH } from '../landing/paths'
import { Button, Input, Label, useTheme } from '../ui'
import { useDocumentScroll } from '../ui/documentScroll'
import { useSession } from './session'
import './auth.css'

export type AuthMode = 'login' | 'signup' | 'forgot' | 'reset' | 'verify'

const COPY: Record<AuthMode, { kicker: string; title: string; lead: string; action: string }> = {
  login: {
    kicker: 'Workbench',
    title: 'Open your dossier',
    lead: 'Sign in to score roles, review tailored pages, and approve every submit.',
    action: 'Sign in',
  },
  signup: {
    kicker: 'New dossier',
    title: 'Start a private workbench',
    lead: 'Your profile, keys, and applications stay on this account. Confirm the email before the desk opens.',
    action: 'Create account',
  },
  forgot: {
    kicker: 'Recovery',
    title: 'Send a reset link',
    lead: 'If that email has an account, the link arrives shortly. It works once.',
    action: 'Send reset link',
  },
  reset: {
    kicker: 'Recovery',
    title: 'Choose a new password',
    lead: 'Use a phrase of at least 15 characters. Other sessions will be signed out.',
    action: 'Save password',
  },
  verify: {
    kicker: 'Confirm',
    title: 'Confirm your email',
    lead: 'This opens the workbench and claims any local data left from before accounts.',
    action: 'Confirm email',
  },
}

let verifyFlight: { token: string; promise: Promise<Account> } | null = null

function verifyOnce(token: string) {
  if (verifyFlight?.token === token) return verifyFlight.promise
  const promise = api.verify(token).catch((err: unknown) => {
    if (verifyFlight?.promise === promise) verifyFlight = null
    throw err
  })
  verifyFlight = { token, promise }
  return promise
}

function hashToken() {
  const raw = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash
  return new URLSearchParams(raw).get('token') || ''
}

function safeNext(raw: string | null) {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw === '/') return WORKBENCH_PATH
  return raw
}

export function AuthScreen({ mode }: { mode: AuthMode }) {
  useDocumentScroll()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { account, setAccount } = useSession()
  const { isDark, toggleTheme } = useTheme()
  const [config, setConfig] = useState<AuthConfig | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [displayName, setDisplayName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [unverified, setUnverified] = useState(false)
  const [signupSent, setSignupSent] = useState(false)
  const [verifyFailed, setVerifyFailed] = useState(false)
  const token = useMemo(() => hashToken(), [])
  const copy = COPY[mode]
  const next = safeNext(params.get('next'))

  useEffect(() => {
    void api.authConfig().then(setConfig).catch(() => setConfig(null))
  }, [])

  useEffect(() => {
    if (account && (mode === 'login' || mode === 'signup' || mode === 'verify')) {
      navigate(next === WORKBENCH_PATH || mode === 'verify' ? WORKBENCH_PATH : next, { replace: true })
    }
  }, [account, mode, navigate, next])

  useEffect(() => {
    const googleError = params.get('error')
    if (googleError === 'google_disabled') setError('Google sign-in is not configured on this server.')
    else if (googleError === 'google_unverified') setError('Google did not confirm that email address.')
    else if (googleError === 'google') setError('Google sign-in did not finish. Try again.')
  }, [params])

  useEffect(() => {
    if (mode !== 'verify' || !token) return
    let cancelled = false
    setBusy(true)
    setVerifyFailed(false)
    void verifyOnce(token)
      .then((user) => {
        if (cancelled) return
        setAccount(user)
        navigate(WORKBENCH_PATH, { replace: true })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setVerifyFailed(true)
        setError(err instanceof Error ? err.message : 'This link is invalid or expired.')
      })
      .finally(() => {
        if (!cancelled) setBusy(false)
      })
    return () => {
      cancelled = true
    }
  }, [mode, navigate, setAccount, token])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setNotice('')
    setUnverified(false)
    setBusy(true)
    try {
      if (mode === 'login') {
        const user = await api.login({ email, password })
        setAccount(user)
        navigate(next, { replace: true })
      } else if (mode === 'signup') {
        await api.signup({ email, password, displayName })
        setSignupSent(true)
        setPassword('')
      } else if (mode === 'forgot') {
        await api.forgot(email)
        setNotice('If that email has an account, a reset link is on its way.')
      } else if (mode === 'reset') {
        if (!token) throw new Error('This reset link is missing its token.')
        await api.resetPassword(token, password)
        setNotice('Password saved. Sign in with the new one.')
        setPassword('')
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'email_unverified') {
        setUnverified(true)
        setError(err.message)
      } else {
        setError(err instanceof Error ? err.message : 'Something went wrong.')
      }
    } finally {
      setBusy(false)
    }
  }

  const resend = async () => {
    setBusy(true)
    setError('')
    try {
      await api.resendVerification(email)
      setNotice('If that email still needs confirmation, a new link is on its way.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend the link.')
    } finally {
      setBusy(false)
    }
  }

  const showGoogle = Boolean(config?.googleEnabled) && (mode === 'login' || mode === 'signup')
  const passwordMin = config?.passwordMin ?? 15
  const resetDone = mode === 'reset' && notice.startsWith('Password saved')
  const needsPassword = mode === 'login' || mode === 'signup' || mode === 'reset'

  return (
    <div className="auth-shell">
      <aside className="auth-dossier">
        <div className="auth-stamp" aria-hidden="true">Z</div>
        <p className="auth-dossier-kicker">Application desk</p>
        <h2>Nothing leaves until you stamp it.</h2>
        <ol className="auth-stages">
          <li><span>01</span> Score the role</li>
          <li><span>02</span> Tailor the page</li>
          <li><span>03</span> Fill the form</li>
          <li><span>04</span> Approve the submit</li>
        </ol>
        <p className="auth-dossier-note">Each account keeps its own profile, keys, and approval codes.</p>
      </aside>

      <main className="auth-panel">
        <button
          type="button"
          className="auth-theme"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {isDark ? <Sun size={16} strokeWidth={1.5} /> : <Moon size={16} strokeWidth={1.5} />}
        </button>

        <section className="auth-card">
          <p className="auth-kicker">{copy.kicker}</p>
          <h1>{mode === 'verify' && verifyFailed ? 'This link did not work' : copy.title}</h1>
          <p className="auth-lead">
            {mode === 'verify' && verifyFailed
              ? 'Ask for a new confirmation. The old link cannot be used again.'
              : resetDone
                ? 'Other sessions were signed out.'
                : copy.lead}
          </p>

          {mode === 'verify' && !token && (
            <p className="auth-error" role="alert">This confirmation link is missing its token.</p>
          )}
          {mode === 'verify' && token && busy && !verifyFailed && (
            <p className="auth-notice" role="status">Confirming your email…</p>
          )}
          {mode === 'verify' && error && <p className="auth-error" role="alert">{error}</p>}

          {mode === 'verify' && (verifyFailed || !token) && (
            <form
              className="auth-form"
              onSubmit={(event) => {
                event.preventDefault()
                void resend()
              }}
            >
              <div className="auth-field">
                <Label htmlFor="auth-email">Email</Label>
                <Input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                />
              </div>
              {notice && <p className="auth-notice" role="status">{notice}</p>}
              <Button type="submit" variant="primary" disabled={busy || !email}>
                {busy ? 'Sending…' : 'Send a new link'}
              </Button>
            </form>
          )}

          {signupSent && (
            <div className="auth-sent" role="status">
              <p className="auth-notice">
                Check {email} for a confirmation link. It expires in 24 hours. On a local server without mail, the link is printed in the API log.
              </p>
              <Button type="button" variant="ghost" onClick={() => void resend()} disabled={busy}>
                Resend confirmation
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setSignupSent(false)
                  setNotice('')
                  setError('')
                }}
              >
                Use a different email
              </Button>
            </div>
          )}

          {resetDone && (
            <div className="auth-sent" role="status">
              <p className="auth-notice">Password saved. Sign in with the new one.</p>
              <Link className="auth-google" to="/login">Sign in</Link>
            </div>
          )}

          {mode !== 'verify' && !signupSent && !resetDone && (
            <form className="auth-form" onSubmit={(event) => void submit(event)}>
              {mode === 'signup' && (
                <div className="auth-field">
                  <Label htmlFor="auth-name">Name</Label>
                  <Input
                    id="auth-name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    autoComplete="name"
                  />
                </div>
              )}
              {mode !== 'reset' && (
                <div className="auth-field">
                  <Label htmlFor="auth-email">Email</Label>
                  <Input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    autoFocus
                  />
                </div>
              )}
              {needsPassword && (
                <div className="auth-field">
                  <Label htmlFor="auth-password">Password</Label>
                  <div className="auth-password">
                    <Input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={mode === 'login' ? 1 : passwordMin}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    />
                    <button
                      type="button"
                      className="auth-reveal"
                      onClick={() => setShowPassword((open) => !open)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff size={16} strokeWidth={1.5} /> : <Eye size={16} strokeWidth={1.5} />}
                    </button>
                  </div>
                  {mode !== 'login' && <p className="auth-hint">At least {passwordMin} characters. A short phrase works.</p>}
                </div>
              )}

              {error && <p className="auth-error" role="alert">{error}</p>}
              {notice && <p className="auth-notice" role="status">{notice}</p>}
              {unverified && (
                <Button type="button" variant="ghost" onClick={() => void resend()} disabled={busy || !email}>
                  Resend confirmation
                </Button>
              )}
              <Button type="submit" variant="primary" disabled={busy}>
                {busy ? 'Working…' : copy.action}
              </Button>
            </form>
          )}

          {showGoogle && !signupSent && (
            <a className="auth-google" href={`/api/auth/google/start?next=${encodeURIComponent(next)}`}>
              <GoogleMark />
              Continue with Google
            </a>
          )}

          <nav className="auth-links" aria-label="Account">
            <Link to="/">Zapply</Link>
            {mode !== 'login' && !resetDone && <Link to="/login">Sign in</Link>}
            {mode !== 'signup' && <Link to="/signup">Create account</Link>}
            {mode !== 'forgot' && mode !== 'reset' && <Link to="/forgot">Forgot password</Link>}
          </nav>
        </section>
      </main>
    </div>
  )
}

function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
      <path fill="#4285F4" d="M17.6 9.2c0-.6-.1-1.2-.2-1.8H9v3.4h4.8c-.2 1.1-.8 2-1.8 2.6v2.2h2.9c1.7-1.6 2.7-3.9 2.7-6.4z" />
      <path fill="#34A853" d="M9 18c2.4 0 4.5-.8 6-2.2l-2.9-2.2c-.8.6-1.9.9-3.1.9-2.4 0-4.4-1.6-5.1-3.8H.9v2.3C2.4 16 5.5 18 9 18z" />
      <path fill="#FBBC05" d="M3.9 10.7c-.2-.6-.3-1.2-.3-1.7s.1-1.2.3-1.7V5H.9C.3 6.2 0 7.6 0 9s.3 2.8.9 4l3-2.3z" />
      <path fill="#EA4335" d="M9 3.6c1.3 0 2.5.5 3.4 1.3L15 2.3C13.5.9 11.4 0 9 0 5.5 0 2.4 2 .9 5l3 2.3C4.6 5.2 6.6 3.6 9 3.6z" />
    </svg>
  )
}
