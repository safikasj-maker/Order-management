import { NavLink, Outlet } from 'react-router'
import { useAuth, type Profile } from '../auth/AuthProvider'
import { useRealtimeSync } from '../api/realtime'
import { Button } from './ui'

const links: { to: string; label: string; roles: Profile['role'][] }[] = [
  { to: '/admin', label: 'Dashboard', roles: ['admin'] },
  { to: '/orders', label: 'Orders', roles: ['admin', 'staff'] },
  { to: '/deliveries', label: 'Deliveries', roles: ['admin', 'staff'] },
  { to: '/customers', label: 'Customers', roles: ['admin', 'staff'] },
  { to: '/reports', label: 'Reports', roles: ['admin'] },
  { to: '/admin/products', label: 'Products', roles: ['admin'] },
  { to: '/admin/users', label: 'Users', roles: ['admin'] },
  { to: '/admin/business', label: 'Business', roles: ['admin'] },
  { to: '/deliveries/mine', label: 'My Deliveries', roles: ['driver'] },
]

export function AppLayout() {
  const { profile, signOut } = useAuth()
  useRealtimeSync(!!profile)
  const visible = links.filter((l) => profile && l.roles.includes(profile.role))
  return (
    <div className="shell">
      <nav className="shell__side" aria-label="Main">
        <div className="shell__brand">Orders</div>
        {visible.map((l) => (
          <NavLink key={l.to} to={l.to} className="fd-nav"><i />{l.label}</NavLink>
        ))}
      </nav>
      <main className="shell__main">
        <div className="shell__bar">
          <span className="muted">{profile?.name || profile?.role}</span>
          <Button variant="ghost" small onClick={signOut}>Sign out</Button>
        </div>
        <Outlet />
      </main>
    </div>
  )
}
