import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ result: { data: null as unknown, error: null as unknown }, signOut: vi.fn() }))
vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signOut: db.signOut,
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => db.result }) }) }),
  },
}))

import { AuthProvider } from './AuthProvider'
import { RequireAuth } from './guards'

describe('a failed account lookup', () => {
  it('keeps the person signed in and lets them try again', async () => {
    db.result = { data: null, error: { message: 'Failed to fetch' } }
    render(
      <AuthProvider><MemoryRouter><Routes><Route element={<RequireAuth />}><Route path="/" element={<p>signed in</p>} /></Route></Routes></MemoryRouter></AuthProvider>,
    )
    const retry = await screen.findByRole('button', { name: 'Try again' })
    expect(db.signOut).not.toHaveBeenCalled()
    db.result = { data: { id: 'u1', role: 'staff', active: true, name: 'Ann' }, error: null }
    fireEvent.click(retry)
    await waitFor(() => expect(screen.getByText('signed in')).toBeTruthy())
  })
})
