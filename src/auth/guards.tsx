import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth, type Profile } from './AuthProvider'
import { NoAccess } from '../pages/pages'

export const Loading = () => <p className="center muted" role="status">Loading…</p>

/** Signed-in, active users only. While the profile resolves we show a loader (no flash of the wrong page). */
export function RequireAuth() {
  const { loading, session, profile } = useAuth()
  const location = useLocation()
  if (loading) return <Loading />
  if (!session || !profile) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}

/** UI-level gate only; the database (RLS) is what actually protects the data. */
export function RequireRole({ roles }: { roles: Profile['role'][] }) {
  const { profile } = useAuth()
  if (!profile || !roles.includes(profile.role)) return <NoAccess />
  return <Outlet />
}
