import { useEffect, useRef } from 'react'
import { STATUS_LABELS } from '../api.js'
import Icon from './Icon.jsx'

/**
 * Page title block. Sets document.title (WCAG 2.4.2) and moves focus to the heading after client-side
 * navigation, so keyboard and screen-reader users land at the start of the new page (WCAG 2.4.3).
 */
export function PageHeader({ title, subtitle, eyebrow, actions, docTitle }) {
  const ref = useRef(null)
  useEffect(() => {
    document.title = `${docTitle ?? title} · DocuCore`
  }, [title, docTitle])
  useEffect(() => {
    if (window.__docucoreNavigated) ref.current?.focus({ preventScroll: false })
  }, [])
  return (
    <header className="page-header">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 ref={ref} tabIndex={-1}>{title}</h1>
        {subtitle && <p className="subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </header>
  )
}

const STATUS_ICONS = { in_review: 'hourglass', changes_requested: 'edit', approved: 'check', rejected: 'x', submitted: 'send' }

// Status is shown with text and an icon, never by color alone (WCAG 1.4.1).
export function StatusBadge({ status, large = false }) {
  return (
    <span className={`badge ${status} ${large ? 'lg' : ''}`}>
      <Icon name={STATUS_ICONS[status] ?? 'info'} size={14} strokeWidth={2.2} />
      {STATUS_LABELS[status] ?? status}
    </span>
  )
}

export function Card({ title, hint, actions, children, flush = false, as: Tag = 'section', labelledBy, ...rest }) {
  const headingId = labelledBy ?? (title ? `card-${String(title).toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined)
  return (
    <Tag className="card" aria-labelledby={title && Tag !== 'div' ? headingId : undefined} {...rest}>
      {(title || actions) && (
        <div className="card-header">
          <div>
            {title && <h2 id={headingId}>{title}</h2>}
            {hint && <p className="hint">{hint}</p>}
          </div>
          {actions && <div className="row">{actions}</div>}
        </div>
      )}
      <div className={`card-body ${flush ? 'flush' : ''}`}>{children}</div>
    </Tag>
  )
}

export function Alert({ kind = 'error', children }) {
  const icon = { error: 'alert', info: 'info', success: 'check' }[kind]
  // Errors interrupt (role=alert); info and success are polite (role=status).
  return (
    <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <Icon name={icon} size={18} />
      <div>{children}</div>
    </div>
  )
}

export function Empty({ icon = 'inbox', title, children }) {
  return (
    <div className="empty">
      <div className="empty-icon"><Icon name={icon} size={22} /></div>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  )
}

export function Loading({ label = 'Loading…' }) {
  return (
    <div className="loading" role="status">
      <span className="spinner" aria-hidden="true" />
      {label}
    </div>
  )
}

/** Labelled form field. Wires the label, hint and error to the control with ids. */
export function Field({ id, label, hint, error, required, children, className = '' }) {
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined
  const control = typeof children === 'function'
    ? children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined, required })
    : children
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}{required && <span className="req" aria-hidden="true">*</span>}</label>
      {control}
      {hint && <span id={hintId} className="hint">{hint}</span>}
      {error && <span id={errorId} className="hint" style={{ color: 'var(--danger)' }}>{error}</span>}
    </div>
  )
}

export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase()
