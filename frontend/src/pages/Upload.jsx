import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, fmtSize } from '../api.js'
import { announce } from '../announce.js'
import { useAuth } from '../auth.jsx'
import Icon from '../components/Icon.jsx'
import { Alert, Card, PageHeader } from '../components/ui.jsx'

const ACCEPT = '.pdf,.png,.jpg,.jpeg,.docx,.txt'

export default function Upload() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [types, setTypes] = useState([])
  const [students, setStudents] = useState([])
  const [title, setTitle] = useState('')
  const [typeCode, setTypeCode] = useState('')
  const [studentId, setStudentId] = useState('')
  const [file, setFile] = useState(null)
  const [dragging, setDragging] = useState(false)
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const fileInput = useRef(null)
  const isStudent = user.role === 'student'

  useEffect(() => {
    api.get('/document-types').then((t) => setTypes(t.filter((x) => x.is_active)))
    if (!isStudent) api.get('/students').then(setStudents)
  }, [isStudent])

  // Live preview of where the document will go (reviewers only; students see the result after upload).
  useEffect(() => {
    if (isStudent || (!title && !file)) { setPreview(null); return }
    const t = setTimeout(() => {
      api.post('/routing/preview', {
        title, filename: file?.name ?? '', document_type_code: typeCode || null,
        student_id: studentId ? Number(studentId) : null,
      }).then(setPreview).catch(() => setPreview(null))
    }, 350)
    return () => clearTimeout(t)
  }, [title, file, typeCode, studentId, isStudent])

  function pick(f) {
    if (!f) return
    setFile(f)
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '))
    announce(`Selected ${f.name}, ${fmtSize(f.size)}`)
  }

  function clearFile() {
    setFile(null)
    if (fileInput.current) fileInput.current.value = ''
    fileInput.current?.focus()
    announce('File removed')
  }

  async function submit(e) {
    e.preventDefault()
    if (!file) { setError('Choose a file to upload.'); fileInput.current?.focus(); return }
    setBusy(true)
    setError('')
    const form = new FormData()
    form.append('file', file)
    form.append('title', title)
    if (typeCode) form.append('document_type_code', typeCode)
    if (studentId) form.append('student_id', studentId)
    try {
      const doc = await api.upload('/documents', form)
      navigate(`/documents/${doc.id}`, { state: { justUploaded: true } })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title="Upload a document"
        subtitle="DocuCore detects the document type and sends it to the right office. You can pick the type yourself if you know it." />
      <div className="grid-2">
        <Card title="Document" as="div">
          <form className="stack" onSubmit={submit} noValidate>
            {error && <Alert>{error}</Alert>}

            <div className="field">
              <span className="label" id="file-label">File<span className="req" aria-hidden="true">*</span></span>
              {!file ? (
                <div className={`dropzone ${dragging ? 'dragging' : ''}`}
                  onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files[0]) }}>
                  <span className="dz-icon" aria-hidden="true"><Icon name="upload" size={22} /></span>
                  <strong>Drop a file here or browse</strong>
                  <span className="small muted" id="file-hint">PDF, Word, image or text · up to 20 MB</span>
                  {/* The real input covers the zone: clickable, keyboard-focusable and announced with its label. */}
                  <input ref={fileInput} type="file" accept={ACCEPT} aria-labelledby="file-label" aria-describedby="file-hint"
                    required onChange={(e) => pick(e.target.files[0])} />
                </div>
              ) : (
                <div className="file-pill">
                  <span className="stat-icon accent" aria-hidden="true"><Icon name="file" size={18} /></span>
                  <div className="grow">
                    <div className="name">{file.name}</div>
                    <div className="small muted">{fmtSize(file.size)}</div>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={clearFile} aria-label={`Remove ${file.name}`}>
                    <Icon name="x" size={16} />Remove
                  </button>
                </div>
              )}
            </div>

            <div className="field">
              <label htmlFor="title">Title<span className="req" aria-hidden="true">*</span></label>
              <input id="title" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200}
                aria-describedby="title-hint" />
              <span id="title-hint" className="hint">A short description, such as “Fall 2026 transcript”. Words in the title help detection.</span>
            </div>

            <div className="field">
              <label htmlFor="type">Document type</label>
              <select id="type" value={typeCode} onChange={(e) => setTypeCode(e.target.value)}>
                <option value="">Detect automatically</option>
                {types.map((t) => <option key={t.id} value={t.code}>{t.name}</option>)}
              </select>
            </div>

            {!isStudent && (
              <div className="field">
                <label htmlFor="student">Student</label>
                <select id="student" value={studentId} onChange={(e) => setStudentId(e.target.value)}>
                  <option value="">Not linked to a student</option>
                  {students.map((s) => <option key={s.id} value={s.id}>{s.full_name} · {s.student_number} · {s.program}</option>)}
                </select>
              </div>
            )}

            <div>
              <button className="btn btn-primary" disabled={busy} aria-busy={busy}>
                <Icon name="send" size={16} />{busy ? 'Uploading…' : 'Upload and route'}
              </button>
            </div>
          </form>
        </Card>

        <Card title="Where it goes" as="aside" hint={isStudent ? undefined : 'Updates as you type.'}>
          {isStudent ? (
            <ol className="route-steps" style={{ gap: '0.75rem' }}>
              <li><strong>1. Detect.</strong> We read the title and file name to work out the document type.</li>
              <li><strong>2. Route.</strong> It goes to the office that handles that type, such as the Registrar or Financial Aid.</li>
              <li><strong>3. Review.</strong> You'll get a notification when it is approved or if changes are needed.</li>
            </ol>
          ) : preview ? (
            <div className="route-card" aria-live="polite">
              <span className="route-icon" aria-hidden="true"><Icon name="route" size={18} /></span>
              <div>
                <div className="small muted">Will be routed to</div>
                <strong style={{ fontSize: '1.05rem' }}>{preview.department.name}</strong>
                <ul className="route-steps">
                  <li>Type: {preview.document_type?.name ?? 'Unclassified'}
                    {preview.classification_source === 'auto' && ` (${Math.round(preview.confidence * 100)}% match on “${preview.matched_keywords.join('”, “')}”)`}
                  </li>
                  <li>Why: {preview.reason}</li>
                </ul>
              </div>
            </div>
          ) : (
            <p className="muted">Choose a file or enter a title to see where the document will be routed.</p>
          )}
        </Card>
      </div>
    </>
  )
}
