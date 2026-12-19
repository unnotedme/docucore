import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import DocTable from '../components/DocTable.jsx'
import Icon from '../components/Icon.jsx'
import { Card, Loading, PageHeader } from '../components/ui.jsx'

const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export default function Dashboard() {
  const { user } = useAuth()
  const [stats, setStats] = useState(null)
  const [docs, setDocs] = useState(null)
  const reviewer = user.role !== 'student'

  useEffect(() => {
    api.get('/dashboard').then(setStats)
    api.get(reviewer ? '/documents?awaiting_me=true&limit=20' : '/documents?limit=20').then(setDocs)
  }, [reviewer])

  const s = stats?.by_status ?? {}
  const tiles = stats && [
    reviewer && { label: 'Awaiting your review', value: stats.awaiting_me, icon: 'inbox', tone: 'accent' },
    { label: 'Overdue', value: stats.overdue, icon: 'clock', tone: stats.overdue ? 'danger' : 'neutral' },
    !reviewer && { label: 'In review', value: s.in_review ?? 0, icon: 'hourglass', tone: 'accent' },
    { label: 'Changes requested', value: s.changes_requested ?? 0, icon: 'edit', tone: 'warn' },
    { label: 'Approved', value: s.approved ?? 0, icon: 'check', tone: 'ok' },
    { label: 'Rejected', value: s.rejected ?? 0, icon: 'x', tone: 'neutral' },
  ].filter(Boolean)

  return (
    <>
      <PageHeader
        docTitle="Dashboard"
        eyebrow={new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
        title={`${greeting()}, ${user.full_name.split(' ')[0]}`}
        subtitle={reviewer
          ? `Here's what needs attention${user.department ? ` in ${user.department.name}` : ' across all departments'}.`
          : 'Track the documents you have submitted.'}
        actions={<Link to="/upload" className="btn btn-primary"><Icon name="upload" size={16} />Upload document</Link>}
      />

      {!stats ? <Loading /> : (
        <section aria-labelledby="summary-heading">
          <h2 id="summary-heading" className="sr-only">Summary</h2>
          <ul className="stats">
            {tiles.map((t) => (
              <li key={t.label} className="card stat">
                <span className={`stat-icon ${t.tone}`}><Icon name={t.icon} size={20} /></span>
                <div>
                  <div className="stat-value">{t.value}</div>
                  <div className="stat-label">{t.label}</div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className={user.role === 'admin' && stats && Object.keys(stats.by_department).length ? 'grid-2' : ''}>
        <Card title={reviewer ? 'Your review queue' : 'Recent documents'}
          hint={reviewer ? 'Oldest deadlines need attention first.' : undefined}
          actions={<Link to="/documents" className="btn-link small">View all<Icon name="arrowRight" size={14} /></Link>}
          flush>
          {!docs ? <Loading /> : (
            <DocTable docs={docs} caption={reviewer ? 'Documents awaiting your review' : 'Your documents'}
              empty={reviewer ? 'Your queue is clear' : 'Nothing uploaded yet'}
              emptyHint={reviewer ? 'New documents routed to you will appear here.' : 'Upload a document to get started.'} />
          )}
        </Card>
        {user.role === 'admin' && stats && Object.keys(stats.by_department).length > 0 && (
          <Card title="Workload by department" hint="Documents currently assigned">
            <Bars data={stats.by_department} />
          </Card>
        )}
      </div>
    </>
  )
}

function Bars({ data }) {
  const max = Math.max(...Object.values(data))
  return (
    <ul className="bars">
      {Object.entries(data).sort((a, b) => b[1] - a[1]).map(([name, n]) => (
        <li key={name} className="bar-row">
          <span>{name}</span>
          <span className="bar-track" aria-hidden="true"><span className="bar-fill" style={{ width: `${(n / max) * 100}%`, display: 'block' }} /></span>
          <span className="n">{n}<span className="sr-only"> documents</span></span>
        </li>
      ))}
    </ul>
  )
}
