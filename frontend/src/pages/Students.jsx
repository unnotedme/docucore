import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api.js'
import { announce } from '../announce.js'
import DocTable from '../components/DocTable.jsx'
import Icon from '../components/Icon.jsx'
import { Alert, Card, Empty, Loading, PageHeader, initials } from '../components/ui.jsx'

const EMPTY = { student_number: '', full_name: '', email: '', program: 'Undergraduate' }

export default function Students() {
  const { id } = useParams()
  if (id) return <StudentFile id={id} />
  return <StudentList />
}

function StudentList() {
  const [students, setStudents] = useState(null)
  const [q, setQ] = useState('')
  const [form, setForm] = useState(EMPTY)
  const [error, setError] = useState('')

  useEffect(() => {
    const t = setTimeout(() => api.get(`/students${q ? `?q=${encodeURIComponent(q)}` : ''}`).then(setStudents), 200)
    return () => clearTimeout(t)
  }, [q])

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })

  async function create(e) {
    e.preventDefault()
    setError('')
    try {
      const s = await api.post('/students', { ...form, email: form.email || null })
      setStudents((list) => [...(list ?? []), s].sort((a, b) => a.full_name.localeCompare(b.full_name)))
      setForm(EMPTY)
      announce(`Added ${s.full_name}`)
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <>
      <PageHeader title="Students" subtitle="Open a student to see every document on file for them." />
      <div className="grid-2">
        <section className="card" aria-label="Student directory">
          <form className="toolbar" role="search" onSubmit={(e) => e.preventDefault()}>
            <div className="field grow">
              <label htmlFor="student-search">Search students</label>
              <div className="input-icon">
                <Icon name="search" size={16} />
                <input id="student-search" type="search" placeholder="Name or student number" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
            </div>
          </form>
          <div className="card-body flush">
            {!students ? <Loading /> : !students.length ? <Empty icon="users" title="No students found" /> : (
              <div className="table-wrap" role="region" aria-label="Students table" tabIndex={0}>
                <table>
                  <caption className="sr-only">Students</caption>
                  <thead><tr><th scope="col">Student</th><th scope="col">Number</th><th scope="col">Program</th></tr></thead>
                  <tbody>
                    {students.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <div className="user-chip">
                            <span className="avatar" aria-hidden="true">{initials(s.full_name)}</span>
                            <div className="who">
                              <Link className="primary" to={`/students/${s.id}`}>{s.full_name}</Link>
                              <span className="sub">{s.email}</span>
                            </div>
                          </div>
                        </td>
                        <td className="mono">{s.student_number}</td>
                        <td><span className="tag">{s.program}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        <Card title="Add a student" as="div">
          <form className="stack" onSubmit={create}>
            {error && <Alert>{error}</Alert>}
            <div className="field">
              <label htmlFor="sn">Student number<span className="req" aria-hidden="true">*</span></label>
              <input id="sn" value={form.student_number} onChange={set('student_number')} required />
            </div>
            <div className="field">
              <label htmlFor="fn">Full name<span className="req" aria-hidden="true">*</span></label>
              <input id="fn" value={form.full_name} onChange={set('full_name')} required autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="em">Email</label>
              <input id="em" type="email" value={form.email} onChange={set('email')} autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="pg">Program</label>
              <select id="pg" value={form.program} onChange={set('program')}>
                <option>Undergraduate</option><option>Graduate</option>
              </select>
            </div>
            <div><button className="btn btn-primary"><Icon name="plus" size={16} />Add student</button></div>
          </form>
        </Card>
      </div>
    </>
  )
}

function StudentFile({ id }) {
  const [student, setStudent] = useState(null)
  const [docs, setDocs] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    api.get(`/students/${id}`).then(setStudent).catch((e) => setError(e.message))
    api.get(`/students/${id}/documents`).then(setDocs).catch(() => setDocs([]))
  }, [id])
  if (error) return <Alert>{error}</Alert>
  if (!student) return <Loading />
  return (
    <>
      <PageHeader
        eyebrow={<Link to="/students"><Icon name="arrowLeft" size={14} />Students</Link>}
        title={student.full_name}
        subtitle={[student.student_number, student.program, student.email].filter(Boolean).join(' · ')}
        actions={<Link to="/upload" className="btn btn-secondary"><Icon name="upload" size={16} />Upload for student</Link>}
      />
      <Card title="Documents on file" flush>
        {!docs ? <Loading /> : <DocTable docs={docs} caption={`Documents for ${student.full_name}`} empty="No documents on file" />}
      </Card>
    </>
  )
}
