import { useEffect, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth.jsx'
import Icon from '../components/Icon.jsx'
import { Alert } from '../components/ui.jsx'

export function AuthHero() {
  return (
    <aside className="auth-hero" aria-label="About DocuCore">
      <div className="brand">
        <span className="brand-mark"><Icon name="logo" size={18} strokeWidth={2} /></span>
        DocuCore
      </div>
      <div>
        <p className="hero-title">Every student document, in the right hands.</p>
        <p className="hero-lede">Upload once. DocuCore classifies it, routes it to the right office and tracks every decision.</p>
        <ul>
          <li><Icon name="sparkle" /> Automatic classification and routing</li>
          <li><Icon name="check" /> Approval workflows with version history</li>
          <li><Icon name="shield" /> Role-based access and a full audit trail</li>
        </ul>
      </div>
      <p className="small">Student Services · Document Management</p>
    </aside>
  )
}

export default function Login() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const errorRef = useRef(null)

  // Send people back to the page they asked for, but never back to sign-in or sign-out.
  const from = location.state?.from && !['/login', '/logout'].includes(location.state.from) ? location.state.from : '/'
  const expired = params.get('expired') === '1'

  useEffect(() => { document.title = 'Sign in · DocuCore' }, [])
  useEffect(() => { if (error) errorRef.current?.focus() }, [error])
  if (user) return <Navigate to={from} replace />

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await login(email.trim(), password)
      navigate(from, { replace: true })
    } catch (err) {
      setError(err.status === 401 ? 'That email and password don’t match. Check them and try again.' : (err.message || 'Sign-in failed. Try again.'))
      setPassword('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <AuthHero />
      <main className="auth-panel">
        <form className="auth-form" onSubmit={submit}>
          <div>
            <h1>Sign in</h1>
            <p className="muted" style={{ marginTop: '0.375rem' }}>Use your institutional account.</p>
          </div>
          {expired && !error && <Alert kind="info">Your session expired. Sign in again to continue.</Alert>}
          {error && <div ref={errorRef} tabIndex={-1} id="login-error"><Alert>{error}</Alert></div>}
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" inputMode="email" autoComplete="username" value={email}
              onChange={(e) => setEmail(e.target.value)} required autoFocus
              aria-invalid={error ? true : undefined} aria-describedby={error ? 'login-error' : undefined} />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <div className="password-wrap">
              <input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password}
                onChange={(e) => setPassword(e.target.value)} required
                aria-invalid={error ? true : undefined} aria-describedby={error ? 'login-error' : undefined} />
              <button type="button" className="btn btn-ghost btn-sm reveal" aria-pressed={showPassword}
                aria-controls="password" onClick={() => setShowPassword((v) => !v)}>
                <Icon name={showPassword ? 'eyeOff' : 'eye'} size={16} />{showPassword ? 'Hide' : 'Show'}
                <span className="sr-only"> password</span>
              </button>
            </div>
          </div>
          <button className="btn btn-primary btn-block" disabled={busy} aria-busy={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          <p className="auth-foot">Trouble signing in? Contact your DocuCore administrator.</p>
        </form>
      </main>
    </div>
  )
}
