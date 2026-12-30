import { useEffect, useState, type FormEvent } from 'react'
import { api, type SessionInfo } from '../api'
import { Button, Input, Label } from '../ui'
import { useSession } from './session'
import './auth.css'

function browserLabel(userAgent: string) {
  if (!userAgent) return 'Unknown browser'
  if (userAgent.includes('Edg/')) return 'Edge'
  if (userAgent.includes('Firefox/')) return 'Firefox'
  if (userAgent.includes('Chrome/')) return 'Chrome'
  if (userAgent.includes('Safari/')) return 'Safari'
  return userAgent.slice(0, 42)
}

export function AccountPage() {
  const { account, setAccount, signOut } = useSession()
  const [displayName, setDisplayName] = useState(account?.displayName || '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmEmail, setConfirmEmail] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [sessions, setSessions] = useState<SessionInfo[]>([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const loadSessions = async () => {
    setSessions(await api.sessions())
  }

  useEffect(() => {
    void loadSessions().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : 'Could not load sessions.')
    })
  }, [])

  const run = async (work: () => Promise<string>) => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      setMessage(await work())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  if (!account) return null

  return (
    <main className="wb-scroll-page" aria-label="Account">
      <div className="wb-page-inner account-page">
        <header className="account-head" data-tour="account-head">
          <p className="auth-kicker">Account</p>
          <h1>{account.displayName || account.email}</h1>
          <p>{account.email}</p>
          <div className="account-meta">
            <span>{account.emailVerified ? 'Email confirmed' : 'Email not confirmed'}</span>
            {account.hasPassword && <span>Password</span>}
            {account.providers.map((provider) => (
              <span key={provider}>{provider === 'google' ? 'Google' : provider}</span>
            ))}
          </div>
        </header>

        {error && <p className="auth-error" role="alert">{error}</p>}
        {message && <p className="auth-notice" role="status">{message}</p>}

        <section className="account-card">
          <h2>Name on this desk</h2>
          <form
            className="auth-form"
            onSubmit={(event: FormEvent) => {
              event.preventDefault()
              void run(async () => {
                const updated = await api.updateMe(displayName)
                setAccount(updated)
                return 'Name saved'
              })
            }}
          >
            <div className="auth-field">
              <Label htmlFor="account-name">Display name</Label>
              <Input id="account-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </div>
            <Button type="submit" variant="primary" disabled={busy}>Save name</Button>
          </form>
        </section>

        <section className="account-card">
          <h2>Password</h2>
          <form
            className="auth-form"
            onSubmit={(event: FormEvent) => {
              event.preventDefault()
              void run(async () => {
                await api.changePassword({ currentPassword, newPassword })
                setCurrentPassword('')
                setNewPassword('')
                return 'Password updated. Other sessions were signed out.'
              })
            }}
          >
            {account.hasPassword && (
              <div className="auth-field">
                <Label htmlFor="account-current">Current password</Label>
                <Input
                  id="account-current"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  autoComplete="current-password"
                />
              </div>
            )}
            <div className="auth-field">
              <Label htmlFor="account-new">New password</Label>
              <Input
                id="account-new"
                type="password"
                required
                minLength={15}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>
            <Button type="submit" variant="primary" disabled={busy}>Update password</Button>
          </form>
        </section>

        <section className="account-card">
          <h2>Sessions</h2>
          <ul className="account-sessions">
            {sessions.map((session) => (
              <li key={session.id}>
                <div>
                  <strong>{session.current ? 'This browser' : browserLabel(session.userAgent)}</strong>
                  <span>{session.ip} · last seen {new Date(session.lastSeenAt).toLocaleString()}</span>
                </div>
                {!session.current && (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await api.revokeSession(session.id)
                        await loadSessions()
                        return 'Session signed out'
                      })
                    }
                  >
                    End session
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const result = await api.revokeOtherSessions()
                await loadSessions()
                return `${result.revoked} other session${result.revoked === 1 ? '' : 's'} signed out`
              })
            }
          >
            Sign out other sessions
          </Button>
        </section>

        <section className="account-card account-danger">
          <h2>Delete account</h2>
          <p>This removes the profile, keys, matches, and application history for {account.email}.</p>
          {!account.hasPassword && (
            <p>Google-only accounts must sign in with Google again, then delete within 15 minutes.</p>
          )}
          <form
            className="auth-form"
            onSubmit={(event: FormEvent) => {
              event.preventDefault()
              void run(async () => {
                await api.deleteAccount({ confirmEmail, password: deletePassword })
                setAccount(null)
                return 'Account deleted'
              })
            }}
          >
            <div className="auth-field">
              <Label htmlFor="account-confirm">Type {account.email} to confirm</Label>
              <Input id="account-confirm" value={confirmEmail} onChange={(e) => setConfirmEmail(e.target.value)} />
            </div>
            {account.hasPassword && (
              <div className="auth-field">
                <Label htmlFor="account-delete-password">Password</Label>
                <Input
                  id="account-delete-password"
                  type="password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                />
              </div>
            )}
            <Button type="submit" variant="danger" disabled={busy}>Delete account</Button>
          </form>
        </section>

        <Button type="button" variant="ghost" onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
    </main>
  )
}
