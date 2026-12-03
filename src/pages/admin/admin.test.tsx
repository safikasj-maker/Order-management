import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({ tables: {} as Record<string, unknown[]>, role: 'admin' as 'admin' | 'staff' }))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const c: any = {}
      for (const m of ['select', 'order', 'is', 'limit', 'or', 'eq', 'update', 'insert', 'single']) c[m] = () => c
      c.then = (res: (v: unknown) => unknown) => res({ data: mock.tables[table] ?? [], error: null })
      return c
    },
    rpc: async () => ({ data: null, error: null }),
    functions: { invoke: async () => ({ data: {}, error: null }) },
  },
}))
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ profile: { id: 'me', role: mock.role, name: 'Me', active: true } }),
}))

import { ToastProvider } from '../../components/Toast'
import CustomersPage from './CustomersPage'
import ProductsPage from './ProductsPage'
import UsersPage from './UsersPage'

const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider><MemoryRouter>{ui}</MemoryRouter></ToastProvider>
    </QueryClientProvider>,
  )

beforeEach(() => {
  mock.role = 'admin'
  mock.tables = {
    products: [
      { id: 'p1', name: 'Chocolate cake', price: 18.5, active: true },
      { id: 'p2', name: 'Old pie', price: 5, active: false },
    ],
    customers: [
      { id: 'c1', name: 'Alice', phone: '60123456789', address: '1 Road', merged_into: null },
    ],
    profiles: [
      { id: 'me', name: 'Me', email: 'me@x.test', role: 'admin', active: true },
      { id: 'u2', name: 'Sam', email: 'sam@x.test', role: 'staff', active: true },
    ],
  }
})

describe('Products page', () => {
  it('lists active products in RM and hides inactive ones until asked', async () => {
    wrap(<ProductsPage />)
    expect(await screen.findByText('Chocolate cake')).toBeInTheDocument()
    expect(screen.getByText('RM 18.50')).toBeInTheDocument()
    expect(screen.queryByText('Old pie')).not.toBeInTheDocument()
    await userEvent.click(screen.getByLabelText(/show inactive/i))
    expect(screen.getByText('Old pie')).toBeInTheDocument()
  })

  it('validates the add form and warns that price edits only affect new orders', async () => {
    wrap(<ProductsPage />)
    await screen.findByText('Chocolate cake')
    await userEvent.click(screen.getByRole('button', { name: 'Add product' }))
    const dlg = screen.getByRole('dialog', { name: 'Add product', hidden: true })
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save' }))
    expect(await within(dlg).findAllByRole('alert')).toHaveLength(2) // name + price
    await userEvent.click(within(dlg).getByRole('button', { name: 'Cancel' }))

    await userEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0])
    expect(await screen.findByText(/applies to new orders only/i)).toBeInTheDocument()
  })
})

describe('Customers page', () => {
  it('shows formatted phone numbers and previews the saved form while typing', async () => {
    wrap(<CustomersPage />)
    expect(await screen.findByText('+60 12-345 6789')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add customer' }))
    const dlg = screen.getByRole('dialog', { name: 'Add customer', hidden: true })
    await userEvent.type(within(dlg).getByLabelText('Phone'), '012 987 6543')
    expect(within(dlg).getByText(/saved as \+60 12-987 6543/i)).toBeInTheDocument()
  })

  it('rejects an invalid phone number', async () => {
    wrap(<CustomersPage />)
    await screen.findByText('Alice')
    await userEvent.click(screen.getByRole('button', { name: 'Add customer' }))
    const dlg = screen.getByRole('dialog', { name: 'Add customer', hidden: true })
    await userEvent.type(within(dlg).getByLabelText('Name'), 'Bob')
    await userEvent.type(within(dlg).getByLabelText('Phone'), 'abc')
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save' }))
    expect(await within(dlg).findByText('Enter a valid phone number')).toBeInTheDocument()
  })

  it('offers Merge only to admins', async () => {
    wrap(<CustomersPage />)
    await screen.findByText('Alice')
    expect(screen.getByRole('button', { name: 'Merge…' })).toBeInTheDocument()
  })
})

describe('Customers page as staff', () => {
  it('has no Merge button', async () => {
    mock.role = 'staff'
    wrap(<CustomersPage />)
    await screen.findByText('Alice')
    expect(screen.queryByRole('button', { name: 'Merge…' })).not.toBeInTheDocument()
  })
})

describe('Users page', () => {
  it("locks the signed-in admin's own role and status", async () => {
    wrap(<UsersPage />)
    expect(await screen.findByText('sam@x.test')).toBeInTheDocument()
    const rows = screen.getAllByRole('row')
    await userEvent.click(within(rows[1]).getByRole('button', { name: 'Edit' })) // first data row = me
    const dlg = screen.getByRole('dialog', { name: 'Edit user', hidden: true })
    expect(within(dlg).getByLabelText('Role')).toBeDisabled()
    expect(within(dlg).getByLabelText(/active/i)).toBeDisabled()
  })

  it("lets an admin edit someone else's role", async () => {
    wrap(<UsersPage />)
    await screen.findByText('sam@x.test')
    const rows = screen.getAllByRole('row')
    await userEvent.click(within(rows[2]).getByRole('button', { name: 'Edit' }))
    const dlg = screen.getByRole('dialog', { name: 'Edit user', hidden: true })
    expect(within(dlg).getByLabelText('Role')).toBeEnabled()
  })
})
