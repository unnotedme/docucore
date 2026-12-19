import { useEffect, useState } from 'react'
import { api } from '../api.js'
import { announce } from '../announce.js'
import { Alert, Loading, PageHeader } from '../components/ui.jsx'
import { AuditTable } from './DocumentDetail.jsx'

const FILTERS = [
  ['', 'All events'],
  ['auth.', 'Sign-ins and sign-outs'],
  ['document.', 'Documents'],
  ['document.downloaded', 'Downloads'],
  ['routing_rule.', 'Routing rules'],
  ['user.', 'User accounts'],
]

export default function Audit() {
  const [rows, setRows] = useState(null)
  const [action, setAction] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    api.get(`/audit?limit=300${action ? `&action=${encodeURIComponent(action)}` : ''}`)
      .then((r) => { setRows(r); announce(`${r.length} events shown`) })
      .catch((e) => setError(e.message))
  }, [action])

  return (
    <>
      <PageHeader title="Audit trail"
        subtitle="An append-only record of sign-ins, uploads, downloads, workflow decisions and configuration changes." />
      {error && <Alert>{error}</Alert>}
      <section className="card" aria-label="Audit events">
        <div className="toolbar">
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="audit-filter">Show</label>
            <select id="audit-filter" value={action} onChange={(e) => setAction(e.target.value)}>
              {FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
        </div>
        <div className="card-body flush">{!rows ? <Loading /> : <AuditTable rows={rows} caption="Audit events, newest first" />}</div>
      </section>
    </>
  )
}
