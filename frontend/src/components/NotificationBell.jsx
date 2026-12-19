import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, fmtDate } from '../api.js'
import { announce } from '../announce.js'
import Icon from './Icon.jsx'

const POLL_MS = 20000

/** Disclosure popover: Escape or a click outside closes it and returns focus to the button. */
export default function NotificationBell() {
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const buttonRef = useRef(null)
  const panelRef = useRef(null)
  const lastUnread = useRef(null)
  const panelId = useId()

  const load = useCallback(() => api.get('/notifications').then(setItems).catch(() => {}), [])
  useEffect(() => {
    load()
    const t = setInterval(load, POLL_MS)
    return () => clearInterval(t)
  }, [load])

  const unread = items.filter((n) => !n.is_read).length

  // Tell screen-reader users when new notifications arrive while they work.
  useEffect(() => {
    if (lastUnread.current !== null && unread > lastUnread.current) {
      announce(`${unread - lastUnread.current} new notification${unread - lastUnread.current > 1 ? 's' : ''}`)
    }
    lastUnread.current = unread
  }, [unread])

  const close = useCallback((restoreFocus = true) => {
    setOpen(false)
    if (restoreFocus) buttonRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && close()
    const onClick = (e) => {
      if (!panelRef.current?.contains(e.target) && !buttonRef.current?.contains(e.target)) close(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    panelRef.current?.querySelector('button')?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [open, close])

  async function openItem(n) {
    if (!n.is_read) await api.post(`/notifications/${n.id}/read`)
    setOpen(false)
    load()
    if (n.document_id) navigate(`/documents/${n.document_id}`)
  }

  async function readAll() {
    await api.post('/notifications/read-all')
    await load()
    announce('All notifications marked as read')
  }

  return (
    <div className="popover-wrap">
      <button
        ref={buttonRef}
        className="btn btn-ghost btn-icon"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => (open ? close() : setOpen(true))}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
      >
        <Icon name="bell" size={20} />
        {unread > 0 && <span className="count" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div ref={panelRef} id={panelId} className="popover" role="region" aria-label="Notifications">
          <div className="popover-head">
            <h2>Notifications</h2>
            {unread > 0 ? <button className="btn-link small" onClick={readAll}>Mark all read</button>
              : <button className="btn btn-ghost btn-sm btn-icon" onClick={() => close()} aria-label="Close notifications"><Icon name="x" size={16} /></button>}
          </div>
          {items.length === 0 ? (
            <div className="empty"><div className="empty-icon"><Icon name="bell" size={22} /></div><strong>You're all caught up</strong></div>
          ) : (
            <ul className="note-list">
              {items.slice(0, 20).map((n) => (
                <li key={n.id}>
                  <button className={`note ${n.is_read ? '' : 'unread'}`} onClick={() => openItem(n)}>
                    <span className="dot" aria-hidden="true" />
                    <span>
                      {!n.is_read && <span className="sr-only">Unread: </span>}
                      <span style={{ display: 'block' }}>{n.message}</span>
                      <span className="small muted">{fmtDate(n.created_at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
