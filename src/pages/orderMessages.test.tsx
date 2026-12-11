import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, expect, it, vi, beforeEach } from 'vitest'

let messages: { trigger: string; status: string; created_at: string; profiles: { name: string } | null }[] = []
const log = vi.fn().mockResolvedValue('m1')
const toast = { success: vi.fn(), error: vi.fn() }
vi.mock('../api/messages', () => ({
  useOrderMessages: () => ({ data: messages, isError: false }),
  useLogMessage: () => ({ mutateAsync: log, isPending: false }),
}))
vi.mock('../api/business', () => ({ useBusiness: () => ({ data: { name: 'Sweet Crumbs', address: '1 Road', phone: '03-1' } }) }))
vi.mock('../components/Toast', () => ({ useToast: () => toast }))

import OrderMessages from './OrderMessages'

const base = {
  order: { id: 'o1', order_no: 7, order_type: 'pickup' as const, status: 'new', due_at: '2030-01-01T10:00:00Z', total: 20, refund_needed: false },
  items: [{ quantity: 2, product_name: 'Cake' }], stops: [], payments: [], events: [],
}
const show = (customer = { name: 'Ann', phone: '60123456789' }) => render(<OrderMessages {...base} customer={customer} />)

beforeEach(() => { messages = []; log.mockClear(); vi.stubGlobal('open', vi.fn()) })

describe('customer messages panel', () => {
  it('prompts for the confirmation on a new order and lists the pickup messages', () => {
    show()
    expect(screen.getByText(/Next to send/i).textContent).toContain('order confirmation')
    expect(screen.getByText('Ready for pickup')).toBeTruthy()
    expect(screen.queryByText('Out for delivery')).toBeNull()
  })

  it('shows who marked a message as sent and stops prompting', () => {
    messages = [{ trigger: 'confirmed', status: 'sent', created_at: '2030-01-01T01:00:00Z', profiles: { name: 'Sam' } }]
    show()
    expect(screen.queryByText(/Next to send/i)).toBeNull()
    expect(screen.getByText('Marked sent')).toBeTruthy()
    expect(screen.getByText(/Sam,/)).toBeTruthy()
  })

  it('only allows "Mark as sent" after WhatsApp was opened, then records the text', async () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Message customer' }))
    const mark = screen.getByRole('button', { name: 'Mark as sent' }) as HTMLButtonElement
    expect(mark.disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Open in WhatsApp' }))
    expect((window.open as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatch(/^https:\/\/wa\.me\/60123456789\?text=/)
    expect(mark.disabled).toBe(false)
    fireEvent.click(mark)
    await waitFor(() => expect(log).toHaveBeenCalled())
    expect(log.mock.calls[0][0]).toMatchObject({ orderId: 'o1', trigger: 'confirmed', status: 'sent' })
    expect(log.mock.calls[0][0].body).toContain('thank you for your order #7 with Sweet Crumbs')
  })

  it('records a skip without any text', async () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Message customer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    await waitFor(() => expect(log).toHaveBeenCalledWith({ orderId: 'o1', trigger: 'confirmed', status: 'skipped', body: undefined }))
  })

  it('explains an unusable phone number and offers no WhatsApp button', () => {
    show({ name: 'Ann', phone: '123' })
    fireEvent.click(screen.getByRole('button', { name: 'Message customer' }))
    expect(screen.getByRole('alert').textContent).toMatch(/can't be used for WhatsApp/)
    expect(screen.queryByRole('button', { name: 'Open in WhatsApp' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Skip' })).toBeTruthy()
  })
})
