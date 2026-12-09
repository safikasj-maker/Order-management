import { Link } from 'react-router'
import { Card } from '../components/ui'

/** Shown inside the app layout when a signed-in user opens a page their role can't use. */
export const NoAccess = () => (
  <Card>
    <h1>No access</h1>
    <p className="muted">Your role can't open this page.</p>
    <Link to="/" className="fd-btn fd-btn--quiet">Go to my page</Link>
  </Card>
)
