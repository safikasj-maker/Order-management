import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { useAuth, type Profile } from '../auth/AuthProvider'
import { useRealtimeSync } from '../api/realtime'
import { ErrorBoundary } from './ErrorBoundary'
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
  { to: '/admin/data', label: 'Data', roles: ['admin'] },
  { to: '/deliveries/mine', label: 'My Deliveries', roles: ['driver'] },
]

export function AppLayout() {
  const { profile, signOut } = useAuth()
  const { pathname } = useLocation()
  const [moreOpen, setMoreOpen] = useState(false)
  useRealtimeSync(!!profile)
  useEffect(() => setMoreOpen(false), [pathname])

  const visible = links.filter((l) => profile && l.roles.includes(profile.role))
  // A phone's bottom bar holds four items; with more, the rest go under "More".
  const split = visible.length > 4 ? 3 : visible.length
  const extras = visible.slice(split)
  const inExtras = extras.some((l) => pathname === l.to || pathname.startsWith(`${l.to}/`))
  const item = (l: (typeof links)[number]) => (
    // "end" stops Dashboard (/admin) from also lighting up on /admin/products and friends.
    <NavLink key={l.to} to={l.to} end={l.to === '/admin' || l.to === '/deliveries'} className="fd-nav" onClick={() => setMoreOpen(false)}><i />{l.label}</NavLink>
  )

  return (
    <div className="shell">
      <a href="#main" className="skip-link">Skip to content</a>
      <nav className="shell__side" aria-label="Main" onKeyDown={(e) => { if (e.key === 'Escape') setMoreOpen(false) }}>
        <div className="shell__brand">Orders</div>
        {visible.slice(0, split).map(item)}
        {extras.length > 0 && (
          <>
            <button type="button" className="fd-nav nav-more" aria-expanded={moreOpen} aria-controls="nav-extras"
              data-current={inExtras || undefined} onClick={() => setMoreOpen((o) => !o)}><i />More</button>
            <div id="nav-extras" className="nav-extras" data-open={moreOpen || undefined}>{extras.map(item)}</div>
          </>
        )}
      </nav>
      <main className="shell__main" id="main" tabIndex={-1}>
        <div className="shell__bar">
          <span className="muted">{profile?.name || profile?.role}</span>
          <Button variant="ghost" small onClick={signOut}>Sign out</Button>
        </div>
        <ErrorBoundary key={pathname}><Outlet /></ErrorBoundary>
      </main>
    </div>
  )
}
