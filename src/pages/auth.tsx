import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { landingPath, useAuth } from '../auth/AuthProvider'
import { AccountError } from '../auth/guards'
import { Button, Card } from '../components/ui'
import { supabase } from '../lib/supabase'

function Field({ id, label, type, value, onChange, autoComplete }: {
  id: string; label: string; type: string; value: string
  onChange: (v: string) => void; autoComplete?: string
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="fd-input">
        <input id={id} type={type} value={value} required autoComplete={autoComplete}
          onChange={(e) => onChange(e.target.value)} />
      </div>
    </div>
  )
}

const Error = ({ msg }: { msg: string | null }) =>
  msg ? <p role="alert" style={{ color: 'var(--danger)' }}>{msg}</p> : null

export function Login() {
  const { session, profile, loading, loadFailed, blockedReason, signIn, clearBlocked } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!loading && session && profile) return <Navigate to={landingPath[profile.role]} replace />
  if (!loading && session && loadFailed) return <AccountError />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    clearBlocked()
    setError(await signIn(email.trim(), password))
    setBusy(false)
  }

  return (
    <div className="center"><Card>
      <h1>Sign in</h1>
      <form onSubmit={submit}>
        <Field id="email" label="Email" type="email" value={email} onChange={setEmail} autoComplete="username" />
        <Field id="password" label="Password" type="password" value={password} onChange={setPassword} autoComplete="current-password" />
        <Error msg={error ?? blockedReason} />
        <Button type="submit" disabled={busy || loading}>{busy ? 'Signing in…' : 'Sign in'}</Button>
      </form>
      <p style={{ marginTop: 16 }}><Link to="/forgot-password">Forgot password?</Link></p>
    </Card></div>
  )
}

export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    // Always show the same confirmation so the form can't be used to discover which emails have accounts.
    await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` })
    setSent(true)
    setBusy(false)
  }

  return (
    <div className="center"><Card>
      <h1>Forgot password</h1>
      {sent ? (
        <p>If that email has an account, a reset link is on its way.</p>
      ) : (
        <form onSubmit={submit}>
          <Field id="email" label="Email" type="email" value={email} onChange={setEmail} autoComplete="username" />
          <Button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</Button>
        </form>
      )}
      <p style={{ marginTop: 16 }}><Link to="/login">Back to sign in</Link></p>
    </Card></div>
  )
}

/** Landing page for both password-reset and invite links: the link signs the user in, then they set a password. */
export function ResetPassword() {
  const { session, loading } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [waited, setWaited] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setWaited(true), 3000)
    return () => clearTimeout(t)
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (password.length < 8) return setError('Use at least 8 characters.')
    if (password !== confirm) return setError('Passwords do not match.')
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) return setError(error.message)
    navigate('/', { replace: true })
  }

  return (
    <div className="center"><Card>
      <h1>Set a new password</h1>
      {!session ? (
        <p className="muted">
          {loading || !waited ? 'Checking your link…' : 'This link is invalid or has expired. Request a new one.'}
          {waited && !session && <><br /><Link to="/forgot-password">Forgot password</Link></>}
        </p>
      ) : (
        <form onSubmit={submit}>
          <Field id="pw" label="New password" type="password" value={password} onChange={setPassword} autoComplete="new-password" />
          <Field id="pw2" label="Confirm password" type="password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
          <Error msg={error} />
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</Button>
        </form>
      )}
    </Card></div>
  )
}
