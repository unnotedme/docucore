import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { ROLE_LABELS } from './api.js'
import { AuthProvider, useAuth } from './auth.jsx'
import Icon from './components/Icon.jsx'
import NotificationBell from './components/NotificationBell.jsx'
import { Loading, initials } from './components/ui.jsx'
import Audit from './pages/Audit.jsx'
import Dashboard from './pages/Dashboard.jsx'
import DocumentDetail from './pages/DocumentDetail.jsx'
import Documents from './pages/Documents.jsx'
import Login from './pages/Login.jsx'
import Logout from './pages/Logout.jsx'
import Routing from './pages/Routing.jsx'
import Settings from './pages/Settings.jsx'
import Students from './pages/Students.jsx'
import Upload from './pages/Upload.jsx'
import { IS_DEMO } from './demo/backend.js'

const DRAWER_QUERY = '(max-width: 900px)'
const COLLAPSE_KEY = 'docucore.sidebarCollapsed'

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setMatches(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])
  return matches
}

function NavItem({ to, icon, children, end }) {
  return (
    // `title` gives a tooltip when the sidebar is collapsed to icons; the visible-or-sr-only text is the name.
    <NavLink to={to} end={end} title={children}>
      <Icon name={icon} size={18} />
      <span className="nav-text">{children}</span>
    </NavLink>
  )
}

function Shell() {
  const { user, loading } = useAuth()
  const location = useLocation()
  const first = useRef(true)
  const isDrawer = useMediaQuery(DRAWER_QUERY)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === 'true')
  const menuButton = useRef(null)
  const sidebar = useRef(null)

  // After the first render, page headers take focus on navigation (see PageHeader).
  useEffect(() => {
    if (first.current) first.current = false
    else window.__docucoreNavigated = true
    setDrawerOpen(false)
  }, [location.pathname])

  useEffect(() => { localStorage.setItem(COLLAPSE_KEY, String(collapsed)) }, [collapsed])
  useEffect(() => { if (!isDrawer) setDrawerOpen(false) }, [isDrawer])

  // Return focus to the menu button once the page behind is interactive again (it is inert while the drawer is open).
  const restoreFocus = useRef(false)
  const closeDrawer = useCallback(() => {
    restoreFocus.current = true
    setDrawerOpen(false)
  }, [])
  useEffect(() => {
    if (!drawerOpen && restoreFocus.current) {
      restoreFocus.current = false
      menuButton.current?.focus()
    }
  }, [drawerOpen])

  // Modal drawer: focus moves in, Tab is trapped, Escape closes, the page behind is inert and doesn't scroll.
  useEffect(() => {
    if (!drawerOpen) return
    const el = sidebar.current
    el?.querySelector('a, button')?.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeDrawer(); return }
      if (e.key !== 'Tab' || !el) return
      const items = [...el.querySelectorAll('a[href], button:not([disabled])')]
      const firstItem = items[0], lastItem = items[items.length - 1]
      if (e.shiftKey && document.activeElement === firstItem) { e.preventDefault(); lastItem.focus() }
      else if (!e.shiftKey && document.activeElement === lastItem) { e.preventDefault(); firstItem.focus() }
    }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [drawerOpen, closeDrawer])

  if (loading) return <Loading label="Loading DocuCore…" />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  const isStaff = user.role === 'admin' || user.role === 'staff'
  const menuOpen = isDrawer ? drawerOpen : !collapsed
  const menuLabel = isDrawer ? (drawerOpen ? 'Close menu' : 'Open menu') : (collapsed ? 'Expand sidebar' : 'Collapse sidebar')

  const shellClass = ['shell', !isDrawer && collapsed && 'collapsed', isDrawer && 'drawer', drawerOpen && 'nav-open'].filter(Boolean).join(' ')

  return (
    <div className={shellClass}>
      <a className="skip-link" href="#main">Skip to main content</a>
      {/* A plain container: the <nav> inside is the landmark. As an open drawer it becomes a labelled modal dialog. */}
      <div id="sidebar" ref={sidebar} className="sidebar"
        inert={isDrawer && !drawerOpen ? true : undefined}
        role={isDrawer ? (drawerOpen ? 'dialog' : undefined) : 'complementary'}
        aria-modal={isDrawer && drawerOpen ? true : undefined}
        aria-label={isDrawer ? (drawerOpen ? 'Menu' : undefined) : 'Sidebar'}>
        <div className="sidebar-head">
          <Link to="/" className="brand" aria-label="DocuCore home">
            <span className="brand-mark"><Icon name="logo" size={18} strokeWidth={2} /></span>
            <span className="brand-text">DocuCore</span>
          </Link>
          {isDrawer && (
            <button className="btn btn-ghost btn-icon" onClick={closeDrawer} aria-label="Close menu">
              <Icon name="x" size={20} />
            </button>
          )}
        </div>
        <nav className="nav" aria-label="Main">
          <div className="nav-label" aria-hidden="true">Workspace</div>
          <NavItem to="/" icon="dashboard" end>Dashboard</NavItem>
          <NavItem to="/documents" icon="files">Documents</NavItem>
          <NavItem to="/upload" icon="upload">Upload</NavItem>
          {isStaff && (
            <>
              <div className="nav-label" aria-hidden="true">Administration</div>
              <NavItem to="/students" icon="users">Students</NavItem>
              <NavItem to="/routing" icon="route">Routing</NavItem>
            </>
          )}
          {user.role === 'admin' && <NavItem to="/audit" icon="shield">Audit trail</NavItem>}
          <div className="nav-label" aria-hidden="true">Account</div>
          <NavItem to="/settings" icon="settings">Settings</NavItem>
        </nav>
        <div className="sidebar-footer">
          <Link to="/settings" className="user-chip" title={`${user.full_name}: account settings`}>
            <span className="avatar" aria-hidden="true">{initials(user.full_name)}</span>
            <span className="who">
              <span className="who-name">{user.full_name}</span>
              <span className="muted small">{ROLE_LABELS[user.role]}{user.department ? ` · ${user.department.code}` : ''}</span>
            </span>
          </Link>
          <Link to="/logout" className="btn btn-ghost btn-sm signout" title="Sign out">
            <Icon name="logout" size={16} /><span className="nav-text">Sign out</span>
          </Link>
        </div>
      </div>
      {isDrawer && drawerOpen && <div className="backdrop" onClick={closeDrawer} aria-hidden="true" />}

      <div className="main" inert={isDrawer && drawerOpen ? true : undefined}>
        <header className="topbar">
          <button ref={menuButton} className="btn btn-ghost btn-icon" aria-label={menuLabel}
            aria-expanded={menuOpen} aria-controls="sidebar"
            onClick={() => (isDrawer ? setDrawerOpen(true) : setCollapsed((c) => !c))}>
            <Icon name={isDrawer ? 'menu' : 'sidebar'} size={20} />
          </button>
          {isDrawer && (
            <Link to="/" className="brand topbar-brand" aria-label="DocuCore home">
              <span className="brand-mark"><Icon name="logo" size={16} strokeWidth={2} /></span>
              <span>DocuCore</span>
            </Link>
          )}
          <div className="topbar-end">
            {IS_DEMO && <span className="demo-pill" title="This demo runs in your browser. Reloading the page resets all data.">Demo · resets on reload</span>}
            <NotificationBell />
          </div>
        </header>
        <main id="main" className="content" tabIndex={-1}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/documents" element={<Documents />} />
            <Route path="/documents/:id" element={<DocumentDetail />} />
            <Route path="/upload" element={<Upload />} />
            <Route path="/students" element={<Students />} />
            <Route path="/students/:id" element={<Students />} />
            <Route path="/routing" element={<Routing />} />
            <Route path="/audit" element={<Audit />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      {/* One polite live region for status announcements (see announce.js). */}
      <div id="announcer" className="sr-only" role="status" aria-live="polite" aria-atomic="true" />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/logout" element={<Logout />} />
        <Route path="/*" element={<Shell />} />
      </Routes>
    </AuthProvider>
  )
}
