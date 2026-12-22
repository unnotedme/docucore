import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { STATUS_LABELS, api, fmtDate, fmtSize } from '../api.js'
import { announce } from '../announce.js'
import Icon from '../components/Icon.jsx'
import { Alert, Card, Loading, PageHeader, StatusBadge } from '../components/ui.jsx'

const ACTIONS = {
  submitted: { label: 'Submitted', icon: 'send' },
  routed: { label: 'Routed automatically', icon: 'route' },
  rerouted: { label: 'Rerouted', icon: 'route' },
  approved: { label: 'Approved', icon: 'check' },
  rejected: { label: 'Rejected', icon: 'x' },
  changes_requested: { label: 'Changes requested', icon: 'edit' },
  new_version: { label: 'New version uploaded', icon: 'upload' },
  reclassified: { label: 'Reclassified', icon: 'tag' },
}

export default function DocumentDetail() {
  const { id } = useParams()
  const location = useLocation()
  const [doc, setDoc] = useState(null)
  const [audit, setAudit] = useState([])
  const [error, setError] = useState('')
  const [lost, setLost] = useState('')

  const load = useCallback(() => {
    api.get(`/documents/${id}`).then(setDoc).catch((e) => setError(e.message))
    api.get(`/documents/${id}/audit`).then(setAudit).catch(() => {})
  }, [id])
  useEffect(load, [load])

  // After a reroute or reclassification the reviewer may lose access; say so instead of showing an error.
  const onChanged = useCallback((updated, message) => {
    setDoc(updated)
    announce(message)
    api.get(`/documents/${id}/audit`).then(setAudit).catch(() => setLost(message))
  }, [id])

  if (lost) {
    return (
      <>
        <PageHeader title="Document handed off" eyebrow={<Link to="/documents"><Icon name="arrowLeft" size={14} />Documents</Link>} />
        <Alert kind="success">{lost} It is now with another department, so it has left your queue.</Alert>
      </>
    )
  }
  if (error && !doc) return <Alert>{error}</Alert>
  if (!doc) return <Loading label="Loading document…" />

  return (
    <>
      <PageHeader
        title={doc.title}
        docTitle={`${doc.title} (${STATUS_LABELS[doc.status]})`}
        eyebrow={<Link to="/documents"><Icon name="arrowLeft" size={14} />Documents</Link>}
        subtitle={`${doc.document_type?.name ?? 'Unclassified'}${doc.student ? ` · ${doc.student.full_name}` : ''} · ${doc.department?.name ?? ''}`}
        actions={<StatusBadge status={doc.status} large />}
      />

      {location.state?.justUploaded && (
        <Alert kind="success">
          Uploaded and routed to <strong>{doc.department?.name}</strong>. {doc.routing_reason}.
        </Alert>
      )}

      <section className="card" aria-labelledby="progress-heading">
        <h2 id="progress-heading" className="sr-only">Workflow progress</h2>
        <Stepper doc={doc} />
      </section>

      <div className="grid-2">
        <Card title="Details">
          <dl className="meta">
            <dt>Type</dt>
            <dd>
              {doc.document_type?.name ?? 'Unclassified'}
              <span className="sub">
                {doc.classification_source === 'auto'
                  ? `Detected automatically · ${Math.round(doc.classification_confidence * 100)}% confidence`
                  : doc.classification_source === 'none' ? 'Could not be detected; awaiting triage' : 'Chosen by uploader'}
              </span>
            </dd>
            <dt>Student</dt>
            <dd>
              {doc.student ? <>{doc.student.full_name}<span className="sub">{doc.student.student_number} · {doc.student.program}</span></> : '—'}
            </dd>
            <dt>Department</dt>
            <dd>{doc.department?.name}<span className="sub">{doc.routing_reason}</span></dd>
            <dt>Uploaded by</dt>
            <dd>{doc.uploaded_by.full_name}<span className="sub">{fmtDate(doc.created_at)}</span></dd>
            {doc.status === 'in_review' && (
              <>
                <dt>Due</dt>
                <dd>{fmtDate(doc.due_at)}</dd>
                <dt>Approvals</dt>
                <dd>
                  {doc.approvals_received} of {doc.approvals_required}
                  <div className="progress" role="progressbar" aria-label="Approvals received"
                    aria-valuemin={0} aria-valuemax={doc.approvals_required} aria-valuenow={doc.approvals_received}>
                    <span style={{ width: `${(doc.approvals_received / doc.approvals_required) * 100}%` }} />
                  </div>
                </dd>
              </>
            )}
          </dl>
        </Card>

        <Card title={doc.can_review ? 'Your review' : doc.can_add_version ? 'Next step' : 'Status'}>
          {doc.can_review && <ReviewPanel doc={doc} onChanged={onChanged} />}
          {doc.can_review && doc.can_add_version && <hr className="divider" />}
          {doc.can_add_version && <NewVersion doc={doc} onChanged={onChanged} />}
          {!doc.can_review && !doc.can_add_version && (
            <p className="muted">
              {['approved', 'rejected'].includes(doc.status) ? 'This document is closed. No further action is possible.'
                : doc.status === 'changes_requested' ? 'Waiting for the uploader to submit a new version.'
                : `Waiting on ${doc.department?.name ?? 'the reviewing department'}.`}
            </p>
          )}
        </Card>
      </div>

      <Card title="Versions" hint="Every upload is kept. Earlier versions stay downloadable." flush>
        <div className="table-wrap" role="region" aria-label="Versions table" tabIndex={0}>
          <table>
            <caption className="sr-only">Document versions, newest first</caption>
            <thead>
              <tr><th scope="col">Version</th><th scope="col">File</th><th scope="col">Uploaded</th><th scope="col">Checksum</th><th scope="col"><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {[...doc.versions].reverse().map((v) => (
                <tr key={v.id}>
                  <td>
                    <span className="primary">v{v.version_number}</span>
                    {v.version_number === doc.current_version && <> <span className="tag">Current</span></>}
                  </td>
                  <td>{v.filename}<span className="sub">{fmtSize(v.size_bytes)}{v.comment ? ` · “${v.comment}”` : ''}</span></td>
                  <td>{v.uploaded_by.full_name}<span className="sub">{fmtDate(v.created_at)}</span></td>
                  <td><span className="mono" title={v.sha256}>{v.sha256.slice(0, 12)}…</span></td>
                  <td style={{ textAlign: 'right' }}>
                    <button className="btn btn-secondary btn-sm"
                      onClick={() => api.download(doc.id, v.version_number, v.filename).then(() => announce(`Downloading ${v.filename}`))}
                      aria-label={`Download version ${v.version_number}, ${v.filename}`}>
                      <Icon name="download" size={15} />Download
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <HistoryTabs doc={doc} audit={audit} />
    </>
  )
}

function Stepper({ doc }) {
  const decided = ['approved', 'rejected'].includes(doc.status)
  const steps = [
    { label: 'Submitted', state: 'done' },
    { label: `Routed to ${doc.department?.code ?? '…'}`, state: 'done' },
    {
      label: doc.status === 'changes_requested' ? 'Changes requested' : 'In review',
      state: decided ? 'done' : doc.status === 'changes_requested' ? 'warn' : 'current',
    },
    {
      label: doc.status === 'approved' ? 'Approved' : doc.status === 'rejected' ? 'Rejected' : 'Decision',
      state: doc.status === 'approved' ? 'good' : doc.status === 'rejected' ? 'bad' : 'todo',
    },
  ]
  const icon = { done: 'check', good: 'check', bad: 'x', warn: 'edit' }
  const stateText = { done: 'completed', good: 'completed', bad: 'completed', warn: 'current step, action needed', current: 'current step', todo: 'not started' }
  return (
    <ol className="stepper">
      {steps.map((s, i) => (
        <li key={s.label} className={`step ${s.state === 'good' || s.state === 'bad' ? `done ${s.state}` : s.state}`}
          aria-current={s.state === 'current' || s.state === 'warn' ? 'step' : undefined}>
          <span className="step-dot" aria-hidden="true">{icon[s.state] ? <Icon name={icon[s.state]} size={15} strokeWidth={2.4} /> : i + 1}</span>
          <span>{s.label}<span className="sr-only">, {stateText[s.state]}</span></span>
        </li>
      ))}
    </ol>
  )
}

/** WAI-ARIA tabs: arrow keys, Home and End move between tabs; only the active tab is in the tab order. */
function HistoryTabs({ doc, audit }) {
  const tabs = [{ id: 'timeline', label: 'Workflow history' }, { id: 'audit', label: `Audit trail (${audit.length})` }]
  const [active, setActive] = useState('timeline')
  const refs = useRef({})

  function onKeyDown(e) {
    const i = tabs.findIndex((t) => t.id === active)
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    const tab = tabs[(next + tabs.length) % tabs.length]
    setActive(tab.id)
    refs.current[tab.id]?.focus()
  }

  return (
    <section className="card" aria-label="History">
      <div className="tabs" role="tablist" aria-label="History" onKeyDown={onKeyDown}>
        {tabs.map((t) => (
          <button key={t.id} ref={(el) => (refs.current[t.id] = el)} role="tab" id={`tab-${t.id}`} className="tab"
            aria-selected={active === t.id} aria-controls={`panel-${t.id}`} tabIndex={active === t.id ? 0 : -1}
            onClick={() => setActive(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="panel-timeline" aria-labelledby="tab-timeline" hidden={active !== 'timeline'} tabIndex={0}>
        <ol className="timeline">
          {[...doc.actions].reverse().map((a) => (
            <li key={a.id}>
              <span className={`t-icon ${a.action}`} aria-hidden="true"><Icon name={ACTIONS[a.action]?.icon ?? 'info'} size={16} /></span>
              <div>
                <div className="t-title">{ACTIONS[a.action]?.label ?? a.action}{a.department && <span className="muted" style={{ fontWeight: 400 }}> · {a.department.name}</span>}</div>
                <div className="t-meta">{a.actor?.full_name ?? 'DocuCore (automatic)'} · <time dateTime={a.created_at}>{fmtDate(a.created_at)}</time>{a.version_number ? ` · v${a.version_number}` : ''}</div>
                {a.comment && <div className="t-comment">{a.comment}</div>}
              </div>
            </li>
          ))}
        </ol>
      </div>
      <div role="tabpanel" id="panel-audit" aria-labelledby="tab-audit" hidden={active !== 'audit'} tabIndex={0}>
        <div className="card-body flush"><AuditTable rows={audit} caption="Audit trail for this document" /></div>
      </div>
    </section>
  )
}

export function AuditTable({ rows, caption = 'Audit events' }) {
  if (!rows.length) return <p className="muted" style={{ padding: '1.25rem' }}>No events.</p>
  return (
    <div className="table-wrap" role="region" aria-label={`${caption} table`} tabIndex={0}>
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">Event</th><th scope="col">Details</th><th scope="col">IP address</th></tr></thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.id}>
              <td style={{ whiteSpace: 'nowrap' }}><time dateTime={e.created_at}>{fmtDate(e.created_at)}</time></td>
              <td>{e.actor_email}</td>
              <td><span className="tag mono">{e.action}</span></td>
              <td className="details small"><Details data={e.details} /></td>
              <td className="small">{e.ip_address ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Details({ data }) {
  const entries = Object.entries(data ?? {}).filter(([, v]) => v !== null && v !== '' && !(Array.isArray(v) && !v.length))
  if (!entries.length) return <span className="muted">—</span>
  return entries.map(([k, v]) => (
    <span key={k} style={{ display: 'block' }}>
      <span className="muted">{k.replace(/_/g, ' ')}:</span> <DetailValue value={v} />
    </span>
  ))
}

function DetailValue({ value }) {
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  // Checksums are 64 hex characters: show the start, keep the full value for hover and screen readers.
  if (/^[0-9a-f]{40,}$/i.test(text)) {
    return <code className="hash" title={text} aria-label={text}>{text.slice(0, 12)}…</code>
  }
  return text
}

function ReviewPanel({ doc, onChanged }) {
  const [comment, setComment] = useState('')
  const [departments, setDepartments] = useState([])
  const [types, setTypes] = useState([])
  const [target, setTarget] = useState('')
  const [typeCode, setTypeCode] = useState('')
  const [error, setError] = useState('')
  const [commentError, setCommentError] = useState('')
  const [busy, setBusy] = useState(false)
  const commentRef = useRef(null)

  useEffect(() => {
    api.get('/departments').then(setDepartments)
    api.get('/document-types').then(setTypes)
  }, [])

  async function act(path, body, message, needsComment = false) {
    setError('')
    setCommentError('')
    if (needsComment && comment.trim().length < 3) {
      setCommentError('Add a comment (at least 3 characters) so the student knows what to do.')
      commentRef.current?.focus()
      return
    }
    setBusy(true)
    try {
      const updated = await api.post(`/documents/${doc.id}/${path}`, body)
      setComment('')
      onChanged(updated, message(updated))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      {error && <Alert>{error}</Alert>}
      <div className="action-group">
        <div className="field">
          <label htmlFor="review-comment">Comment</label>
          <textarea id="review-comment" ref={commentRef} rows={3} value={comment} onChange={(e) => setComment(e.target.value)}
            aria-describedby={`review-comment-hint${commentError ? ' review-comment-error' : ''}`} aria-invalid={commentError ? true : undefined} />
          <span id="review-comment-hint" className="hint">Optional when approving. Required to reject or request changes.</span>
          {commentError && <span id="review-comment-error" className="hint" style={{ color: 'var(--danger)' }}>{commentError}</span>}
        </div>
        <div className="row">
          <button className="btn btn-primary" disabled={busy}
            onClick={() => act('approve', { comment: comment || null }, (d) => d.status === 'approved' ? 'Document approved.' : `Approval recorded: ${d.approvals_received} of ${d.approvals_required}.`)}>
            <Icon name="check" size={16} />Approve
          </button>
          <button className="btn btn-secondary" disabled={busy}
            onClick={() => act('request-changes', { comment }, () => 'Changes requested. The uploader has been notified.', true)}>
            <Icon name="edit" size={16} />Request changes
          </button>
          <button className="btn btn-danger" disabled={busy}
            onClick={() => act('reject', { comment }, () => 'Document rejected. The uploader has been notified.', true)}>
            <Icon name="x" size={16} />Reject
          </button>
        </div>
      </div>

      <div className="action-group">
        <h3>Wrong place?</h3>
        <div className="inline-form">
          <div className="field">
            <label htmlFor="reroute-target">Send to another department</label>
            <select id="reroute-target" value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Choose a department</option>
              {departments.filter((d) => d.id !== doc.department?.id).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <button className="btn btn-secondary" disabled={!target || busy}
            onClick={() => act('reroute', { department_id: Number(target), comment: comment || null },
              (d) => `Rerouted to ${d.department.name}.`)}>
            <Icon name="route" size={16} />Reroute
          </button>
        </div>
        <div className="inline-form">
          <div className="field">
            <label htmlFor="reclassify-type">Change document type</label>
            <select id="reclassify-type" value={typeCode} onChange={(e) => setTypeCode(e.target.value)} aria-describedby="reclassify-hint">
              <option value="">Choose a type</option>
              {types.filter((t) => t.is_active).map((t) => <option key={t.id} value={t.code}>{t.name}</option>)}
            </select>
          </div>
          <button className="btn btn-secondary" disabled={!typeCode || busy}
            onClick={() => act('reclassify', { document_type_code: typeCode },
              (d) => `Reclassified as ${d.document_type.name} and routed to ${d.department.name}.`)}>
            <Icon name="tag" size={16} />Reclassify
          </button>
        </div>
        <p id="reclassify-hint" className="inline-hint">The document is routed again for the new type.</p>
      </div>
    </div>
  )
}

function NewVersion({ doc, onChanged }) {
  const [file, setFile] = useState(null)
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const form = new FormData()
    form.append('file', file)
    if (comment) form.append('comment', comment)
    try {
      const updated = await api.upload(`/documents/${doc.id}/versions`, form)
      e.target.reset()
      setFile(null)
      setComment('')
      onChanged(updated, `Version ${updated.current_version} uploaded and sent for review.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const lastChangeRequest = [...doc.actions].reverse().find((a) => a.action === 'changes_requested')

  return (
    <form onSubmit={submit} className="stack" aria-label="Upload a new version">
      {doc.status === 'changes_requested' && lastChangeRequest && (
        <Alert kind="info">
          <strong>{lastChangeRequest.actor?.full_name ?? 'The reviewer'} asked for changes:</strong> {lastChangeRequest.comment}
        </Alert>
      )}
      {error && <Alert>{error}</Alert>}
      <div className="field">
        <label htmlFor="version-file">New version<span className="req" aria-hidden="true">*</span></label>
        <input id="version-file" type="file" accept=".pdf,.png,.jpg,.jpeg,.docx,.txt" onChange={(e) => setFile(e.target.files[0])} required aria-describedby="version-file-hint" />
        <span id="version-file-hint" className="hint">Uploading restarts the review. Earlier approvals no longer count.</span>
      </div>
      <div className="field">
        <label htmlFor="version-comment">What changed?</label>
        <input id="version-comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000} />
      </div>
      <div><button className="btn btn-primary" disabled={!file || busy}><Icon name="upload" size={16} />Upload version {doc.current_version + 1}</button></div>
    </form>
  )
}
