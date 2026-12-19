import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { getToken, logoutRequest } from '../api.js'
import { useAuth } from '../auth.jsx'
import Icon from '../components/Icon.jsx'
import { Loading } from '../components/ui.jsx'
import { AuthHero } from './Login.jsx'

/** Sign-out page: records the sign-out on the server, clears the session, then confirms. */
export default function Logout() {
  const { logout } = useAuth()
  const [done, setDone] = useState(!getToken())
  const started = useRef(false)
  const heading = useRef(null)

  useEffect(() => {
    document.title = 'Signed out · DocuCore'
    if (started.current) return // StrictMode runs effects twice in development
    started.current = true
    if (!getToken()) return
    logoutRequest().finally(() => {
      logout()
      setDone(true)
    })
  }, [logout])

  useEffect(() => { if (done) heading.current?.focus() }, [done])

  return (
    <div className="auth">
      <AuthHero />
      <main className="auth-panel">
        {!done ? <Loading label="Signing you out…" /> : (
          <div className="signed-out">
            <span className="done-icon" aria-hidden="true"><Icon name="check" size={26} strokeWidth={2.4} /></span>
            <h1 ref={heading} tabIndex={-1}>You’re signed out</h1>
            <p className="muted">
              Your session in this browser has ended. If you’re on a shared or public computer, close the browser window too.
            </p>
            <Link to="/login" className="btn btn-primary btn-block"><Icon name="arrowRight" size={16} />Sign in again</Link>
          </div>
        )}
      </main>
    </div>
  )
}
