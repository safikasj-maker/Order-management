import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

let role = 'admin'
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ profile: { role, name: 'Ann' }, signOut: vi.fn() }) }))
vi.mock('../api/realtime', () => ({ useRealtimeSync: () => {} }))

import { AppLayout } from './AppLayout'
import { ErrorBoundary } from './ErrorBoundary'
import { OfflineNotice } from './OfflineNotice'

const open = (path = '/orders') => render(
  <MemoryRouter initialEntries={[path]}><Routes><Route element={<AppLayout />}><Route path="*" element={<p>page</p>} /></Route></Routes></MemoryRouter>,
)

describe('navigation', () => {
  it('puts an admin\'s extra pages under "More" and closes it after choosing one', () => {
    role = 'admin'; open()
    const more = screen.getByRole('button', { name: 'More' })
    expect(more.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(more)
    expect(more.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(screen.getByRole('link', { name: 'Reports' }))
    expect(more.getAttribute('aria-expanded')).toBe('false')
    expect(more.getAttribute('data-current')).toBe('true')
  })
  it('needs no "More" for staff or drivers', () => {
    role = 'staff'; const a = open()
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Customers' })).toBeTruthy()
    a.unmount()
    role = 'driver'; open('/deliveries/mine')
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull()
  })
})

describe('crash screen', () => {
  it('replaces a crashed page with a way to reload', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Boom = (): never => { throw new Error('boom') }
    render(<ErrorBoundary><Boom /></ErrorBoundary>)
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy()
    vi.restoreAllMocks()
  })
})

describe('offline notice', () => {
  it('appears while offline and goes away again', () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    render(<OfflineNotice />)
    expect(screen.queryByRole('alert')).toBeNull()
    online.mockReturnValue(false)
    act(() => { window.dispatchEvent(new Event('offline')) })
    expect(screen.getByRole('alert').textContent).toContain('offline')
    online.mockReturnValue(true)
    act(() => { window.dispatchEvent(new Event('online')) })
    expect(screen.queryByRole('alert')).toBeNull()
    online.mockRestore()
  })
})
