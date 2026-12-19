import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { STATUS_LABELS, api } from '../api.js'
import { announce } from '../announce.js'
import DocTable from '../components/DocTable.jsx'
import Icon from '../components/Icon.jsx'
import { Loading, PageHeader } from '../components/ui.jsx'

export default function Documents() {
  const [docs, setDocs] = useState(null)
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [departments, setDepartments] = useState([])
  const [department, setDepartment] = useState('')

  useEffect(() => { api.get('/departments').then(setDepartments) }, [])

  useEffect(() => {
    const params = new URLSearchParams({ limit: '200' })
    if (status) params.set('status', status)
    if (q) params.set('q', q)
    if (department) params.set('department_id', department)
    const t = setTimeout(() => api.get(`/documents?${params}`).then((d) => {
      setDocs(d)
      announce(`${d.length} document${d.length === 1 ? '' : 's'} found`)
    }), 250)
    return () => clearTimeout(t)
  }, [status, q, department])

  return (
    <>
      <PageHeader title="Documents" subtitle="Every document you have access to, newest activity first."
        actions={<Link to="/upload" className="btn btn-primary"><Icon name="upload" size={16} />Upload</Link>} />
      <section className="card" aria-label="Document list">
        <form className="toolbar" role="search" onSubmit={(e) => e.preventDefault()}>
          <div className="field grow">
            <label htmlFor="doc-search">Search</label>
            <div className="input-icon">
              <Icon name="search" size={16} />
              <input id="doc-search" type="search" placeholder="Title, student name or number" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="doc-status">Status</label>
            <select id="doc-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {Object.entries(STATUS_LABELS).filter(([k]) => k !== 'submitted').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="doc-dept">Department</label>
            <select id="doc-dept" value={department} onChange={(e) => setDepartment(e.target.value)}>
              <option value="">All departments</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
        </form>
        <div className="card-body flush">
          {!docs ? <Loading /> : <DocTable docs={docs} caption="Search results" empty="No matching documents" emptyHint="Try a different search or clear the filters." />}
        </div>
      </section>
    </>
  )
}
