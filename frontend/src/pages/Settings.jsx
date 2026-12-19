import { Link } from 'react-router-dom'
import { ROLE_LABELS } from '../api.js'
import { useAuth } from '../auth.jsx'
import Icon from '../components/Icon.jsx'
import { Card, PageHeader, initials } from '../components/ui.jsx'
import { ThemeOptions } from '../theme.jsx'

const ACCESS = {
  admin: 'You can see every document, manage routing rules and document types, and read the audit trail.',
  staff: 'You can see and review documents routed to your department.',
  student: 'You can upload documents and follow the ones on your student record.',
}

export default function Settings() {
  const { user } = useAuth()
  return (
    <>
      <PageHeader title="Settings" subtitle="Personal preferences for this browser, and your account details." />

      <Card title="Appearance" hint="Saved on this device.">
        <ThemeOptions />
      </Card>

      <Card title="Account">
        <div className="account-head">
          <span className="avatar lg" aria-hidden="true">{initials(user.full_name)}</span>
          <div>
            <div className="who-name" style={{ fontSize: '1.05rem' }}>{user.full_name}</div>
            <div className="muted">{user.email}</div>
          </div>
        </div>
        <dl className="meta" style={{ marginTop: '1.25rem' }}>
          <dt>Role</dt><dd>{ROLE_LABELS[user.role]}</dd>
          {user.department && (<><dt>Department</dt><dd>{user.department.name}</dd></>)}
          <dt>Access</dt><dd>{ACCESS[user.role]}</dd>
        </dl>
        <p className="small muted" style={{ marginTop: '1rem' }}>To change your name, email or role, contact a DocuCore administrator.</p>
      </Card>

      <Card title="Session">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <p className="muted" style={{ maxWidth: '52ch' }}>
            Signing out ends your session in this browser. On a shared computer, always sign out when you're done.
          </p>
          <Link to="/logout" className="btn btn-secondary"><Icon name="logout" size={16} />Sign out</Link>
        </div>
      </Card>
    </>
  )
}
