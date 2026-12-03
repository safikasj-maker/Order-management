import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { errorMessage } from '../api/errors'
import { MoneyField, TextField } from './forms'
import { QueryState } from './QueryState'
import { ToastProvider, useToast } from './Toast'

describe('TextField', () => {
  it('links label, input and error message for accessibility', () => {
    render(<TextField label="Name" error="Required" />)
    const input = screen.getByLabelText('Name')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Required')
    expect(input.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id)
  })
  it('MoneyField shows the currency prefix', () => {
    render(<MoneyField label="Price" />)
    expect(screen.getByText('RM')).toBeInTheDocument()
  })
})

describe('errorMessage', () => {
  it('maps database codes to plain language and never leaks raw SQL', () => {
    expect(errorMessage({ code: '42501', message: 'permission denied for table orders' })).toMatch(/permission/i)
    expect(errorMessage({ code: '23505', message: 'duplicate key value violates unique constraint "x"' })).toMatch(/already exists/i)
    expect(errorMessage({ message: 'relation "x" does not exist' })).not.toMatch(/relation/)
  })
  it('passes through our own RPC messages', () => {
    expect(errorMessage({ code: 'P0001', message: 'Product is inactive' })).toBe('Product is inactive')
  })
})

function Probe({ result }: { result: 'ok' | 'empty' | 'fail' }) {
  const q = useQuery({
    queryKey: ['probe', result], retry: false,
    queryFn: async () => { if (result === 'fail') throw { code: '42501' }; return result === 'empty' ? [] : ['a'] },
  })
  return <QueryState query={q} isEmpty={(d) => d.length === 0} emptyText="Nothing">{(d) => <p>{d.join(',')}</p>}</QueryState>
}
const wrap = (ui: React.ReactNode) =>
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>)

describe('QueryState', () => {
  it('shows loading, then data', async () => {
    wrap(<Probe result="ok" />)
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(await screen.findByText('a')).toBeInTheDocument()
  })
  it('shows the empty state', async () => {
    wrap(<Probe result="empty" />)
    expect(await screen.findByText('Nothing')).toBeInTheDocument()
  })
  it('shows a friendly error with retry', async () => {
    wrap(<Probe result="fail" />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/permission/i)
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
  })
})

describe('Toast', () => {
  it('shows a message when triggered', async () => {
    const Btn = () => { const toast = useToast(); return <button onClick={() => toast.success('Saved')}>go</button> }
    render(<ToastProvider><Btn /></ToastProvider>)
    await userEvent.click(screen.getByText('go'))
    expect(screen.getByText('Saved')).toBeInTheDocument()
  })
})
