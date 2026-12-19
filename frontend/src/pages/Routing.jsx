import { useCallback, useEffect, useState } from 'react'
import { api } from '../api.js'
import { announce } from '../announce.js'
import { useAuth } from '../auth.jsx'
import Icon from '../components/Icon.jsx'
import { Alert, Card, Empty, PageHeader } from '../components/ui.jsx'

const EMPTY_RULE = { name: '', priority: 100, document_type_id: '', student_program: '', title_contains: '', target_department_id: '' }

export default function Routing() {
  const { user } = useAuth()
  const isAdmin = user.role === 'admin'
  const [departments, setDepartments] = useState([])
  const [types, setTypes] = useState([])
  const [rules, setRules] = useState([])
  const [students, setStudents] = useState([])
  const [rule, setRule] = useState(EMPTY_RULE)
  const [test, setTest] = useState({ title: '', filename: '', student_id: '' })
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    api.get('/departments').then(setDepartments)
    api.get('/document-types').then(setTypes)
    api.get('/routing-rules').then(setRules)
    api.get('/students').then(setStudents)
  }, [])
  useEffect(load, [load])

  const dept = (id) => departments.find((d) => d.id === id)?.name ?? '—'
  const typeName = (id) => types.find((t) => t.id === id)?.name
  const setR = (key) => (e) => setRule({ ...rule, [key]: e.target.value })

  async function addRule(e) {
    e.preventDefault()
    setError('')
    const blank = (v) => (v === '' ? null : v)
    try {
      await api.post('/routing-rules', {
        ...rule, priority: Number(rule.priority), target_department_id: Number(rule.target_department_id),
        document_type_id: rule.document_type_id ? Number(rule.document_type_id) : null,
        student_program: blank(rule.student_program), title_contains: blank(rule.title_contains),
      })
      announce(`Rule “${rule.name}” added`)
      setRule(EMPTY_RULE)
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  async function removeRule(r) {
    if (!window.confirm(`Delete the rule “${r.name}”? Documents already routed are not affected.`)) return
    await api.del(`/routing-rules/${r.id}`)
    announce(`Rule “${r.name}” deleted`)
    load()
  }

  async function runTest(e) {
    e.preventDefault()
    const r = await api.post('/routing/preview', { ...test, student_id: test.student_id ? Number(test.student_id) : null })
    setResult(r)
  }

  return (
    <>
      <PageHeader title="Routing"
        subtitle="Documents go to the first matching rule, lowest priority number first. If no rule matches, they go to their type's default department. Unrecognised documents go to the Registrar for triage." />

      <Card title="Try the router" hint="A dry run: nothing is saved.">
        <form className="stack" onSubmit={runTest}>
          <div className="rule-form" style={{ padding: 0, background: 'none', border: 0 }}>
            <div className="field">
              <label htmlFor="t-title">Document title<span className="req" aria-hidden="true">*</span></label>
              <input id="t-title" value={test.title} onChange={(e) => setTest({ ...test, title: e.target.value })} required placeholder="e.g. Spring transcript" />
            </div>
            <div className="field">
              <label htmlFor="t-file">File name</label>
              <input id="t-file" value={test.filename} onChange={(e) => setTest({ ...test, filename: e.target.value })} placeholder="e.g. i20_form.pdf" />
            </div>
            <div className="field">
              <label htmlFor="t-student">Student</label>
              <select id="t-student" value={test.student_id} onChange={(e) => setTest({ ...test, student_id: e.target.value })}>
                <option value="">No student</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.program})</option>)}
              </select>
            </div>
          </div>
          <div><button className="btn btn-primary"><Icon name="route" size={16} />Test routing</button></div>
        </form>
        <div aria-live="polite">
          {result && (
            <div className="route-card" style={{ marginTop: '1rem' }}>
              <span className="route-icon" aria-hidden="true"><Icon name="arrowRight" size={18} /></span>
              <div>
                <div className="small muted">Result</div>
                <strong>{result.department.name}</strong>
                <ul className="route-steps">
                  <li>Type: {result.document_type?.name ?? 'Unclassified'}
                    {result.classification_source === 'auto' && ` (${Math.round(result.confidence * 100)}%, matched “${result.matched_keywords.join('”, “')}”)`}</li>
                  <li>Why: {result.reason}</li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </Card>

      <section className="card" aria-labelledby="rules-heading">
        <div className="card-header">
          <div><h2 id="rules-heading">Routing rules</h2><p className="hint">Overrides for special cases.</p></div>
        </div>
        <div className="card-body flush">
          {!rules.length ? <Empty icon="route" title="No rules yet">Every document goes to its type's default department.</Empty> : (
            <div className="table-wrap" role="region" aria-label="Routing rules table" tabIndex={0}>
              <table>
                <caption className="sr-only">Routing rules in priority order</caption>
                <thead><tr>
                  <th scope="col">Priority</th><th scope="col">Rule</th><th scope="col">Conditions</th><th scope="col">Routes to</th>
                  {isAdmin && <th scope="col"><span className="sr-only">Actions</span></th>}
                </tr></thead>
                <tbody>
                  {rules.map((r) => (
                    <tr key={r.id}>
                      <td><span className="tag mono">{r.priority}</span></td>
                      <td className="primary">{r.name}</td>
                      <td className="small">
                        {[r.document_type_id && `Type is ${typeName(r.document_type_id)}`,
                          r.student_program && `Program is ${r.student_program}`,
                          r.title_contains && `Title contains “${r.title_contains}”`].filter(Boolean).join(' and ') || 'Always'}
                      </td>
                      <td><span style={{ display: 'inline-flex', gap: '0.375rem', alignItems: 'center' }}><Icon name="arrowRight" size={14} />{dept(r.target_department_id)}</span></td>
                      {isAdmin && (
                        <td style={{ textAlign: 'right' }}>
                          <button className="btn btn-ghost btn-sm" onClick={() => removeRule(r)} aria-label={`Delete rule ${r.name}`}>
                            <Icon name="trash" size={15} />Delete
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {isAdmin && (
          <form className="rule-form" onSubmit={addRule} aria-labelledby="new-rule-heading">
            <h3 id="new-rule-heading" style={{ gridColumn: '1 / -1' }}>Add a rule</h3>
            {error && <div style={{ gridColumn: '1 / -1' }}><Alert>{error}</Alert></div>}
            <div className="field">
              <label htmlFor="r-name">Rule name<span className="req" aria-hidden="true">*</span></label>
              <input id="r-name" value={rule.name} onChange={setR('name')} required />
            </div>
            <div className="field">
              <label htmlFor="r-priority">Priority</label>
              <input id="r-priority" type="number" min="1" value={rule.priority} onChange={setR('priority')} aria-describedby="r-priority-hint" />
              <span id="r-priority-hint" className="hint">Lower numbers are checked first.</span>
            </div>
            <div className="field">
              <label htmlFor="r-target">Route to<span className="req" aria-hidden="true">*</span></label>
              <select id="r-target" value={rule.target_department_id} onChange={setR('target_department_id')} required>
                <option value="">Choose a department</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="r-type">When document type is</label>
              <select id="r-type" value={rule.document_type_id} onChange={setR('document_type_id')}>
                <option value="">Any type</option>
                {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="r-program">And student program is</label>
              <input id="r-program" value={rule.student_program} onChange={setR('student_program')} placeholder="Any program" />
            </div>
            <div className="field">
              <label htmlFor="r-title">And title contains</label>
              <input id="r-title" value={rule.title_contains} onChange={setR('title_contains')} placeholder="Any title" />
            </div>
            <div className="actions"><button className="btn btn-primary"><Icon name="plus" size={16} />Add rule</button></div>
          </form>
        )}
      </section>

      <Card title="Document types" hint="Keywords drive automatic detection." flush>
        <div className="table-wrap" role="region" aria-label="Document types table" tabIndex={0}>
          <table>
            <caption className="sr-only">Document types</caption>
            <thead><tr><th scope="col">Type</th><th scope="col">Default department</th><th scope="col">Keywords</th><th scope="col">Approvals</th><th scope="col">Review time</th></tr></thead>
            <tbody>
              {types.map((t) => (
                <tr key={t.id}>
                  <td><span className="primary">{t.name}</span><span className="sub mono">{t.code}</span></td>
                  <td>{dept(t.default_department_id)}</td>
                  <td className="small">{t.keywords.split(',').map((k) => <span key={k} className="tag" style={{ margin: '0 0.25rem 0.25rem 0' }}>{k.trim()}</span>)}</td>
                  <td>{t.required_approvals}</td>
                  <td>{t.sla_days} days</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  )
}
