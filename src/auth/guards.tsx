import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth, type Profile } from './AuthProvider'
import { NoAccess } from '../pages/pages'
import { Button } from '../components/ui'

export const Loading = () => <p className="center muted" role="status">Loading…</p>

export function AccountError() {
  const { retry, signOut } = useAuth()
  return (
    <div className="center"><div className="fd-card">
      <h2>Could not load your account</h2>
      <p role="alert">Check your connection, then try again.</p>
      <div className="dialog__actions">
        <Button variant="ghost" onClick={signOut}>Sign out</Button>
        <Button onClick={retry}>Try again</Button>
      </div>
    </div></div>
  )
}

/** Signed-in, active users only. While the profile resolves we show a loader (no flash of the wrong page). */
export function RequireAuth() {
  const { loading, session, profile, loadFailed } = useAuth()
  const location = useLocation()
  if (loading) return <Loading />
  if (session && loadFailed) return <AccountError />
  if (!session || !profile) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}

/** UI-level gate only; the database (RLS) is what actually protects the data. */
export function RequireRole({ roles }: { roles: Profile['role'][] }) {
  const { profile } = useAuth()
  if (!profile || !roles.includes(profile.role)) return <NoAccess />
  return <Outlet />
}
