import { Link } from 'react-router-dom'
import { fmtDate } from '../api.js'
import Icon from './Icon.jsx'
import { Empty, StatusBadge } from './ui.jsx'

export { StatusBadge }

const isOverdue = (d) => d.status === 'in_review' && d.due_at && new Date(d.due_at) < new Date()
const shortDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—')

export default function DocTable({ docs, caption = 'Documents', empty = 'No documents yet.', emptyHint }) {
  if (!docs.length) return <Empty title={empty}>{emptyHint}</Empty>
  return (
    // Focusable, labelled scroll container so keyboard users can scroll wide tables (WCAG 2.1.1).
    <div className="table-wrap" role="region" aria-label={`${caption} table`} tabIndex={0}>
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Document</th>
            <th scope="col">Student</th>
            <th scope="col">Department</th>
            <th scope="col">Status</th>
            <th scope="col">Due</th>
            <th scope="col">Updated</th>
          </tr>
        </thead>
        <tbody>
          {docs.map((d) => (
            <tr key={d.id}>
              <td>
                <Link className="primary" to={`/documents/${d.id}`}>{d.title}</Link>
                <span className="sub">{d.document_type?.name ?? 'Unclassified'} · v{d.current_version}</span>
              </td>
              <td>
                {d.student ? <>{d.student.full_name}<span className="sub">{d.student.student_number}</span></> : <span className="muted">—</span>}
              </td>
              <td>{d.department?.name ?? '—'}</td>
              <td><StatusBadge status={d.status} /></td>
              <td className="nowrap">
                {d.status !== 'in_review' ? <span className="muted">—</span>
                  : isOverdue(d) ? <span className="overdue"><Icon name="clock" size={14} />Overdue · {shortDate(d.due_at)}</span>
                  : shortDate(d.due_at)}
              </td>
              <td className="nowrap"><time dateTime={d.updated_at} title={fmtDate(d.updated_at)}>{shortDate(d.updated_at)}</time></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
