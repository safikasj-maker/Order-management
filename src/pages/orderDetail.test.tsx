import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

const order = (status: string) => ({
  order: { id: 'o1', order_no: 7, order_type: 'delivery', status, due_at: '2030-01-01T10:00:00Z', total: 20, delivery_fee: 0, discount: 0,
    notes: null, payment_status: 'unpaid', payment_method: null, refund_needed: false, updated_at: 'x',
    customers: { id: 'c1', name: 'Ann', phone: '60123456789', address: null } },
  items: [{ id: 'i1', product_id: 'p1', product_name: 'Cake', unit_price: 10, quantity: 2, line_total: 20 }],
  stops: [{ id: 's1', seq: 1, address: '1 Road', contact_name: null, contact_phone: null, status: 'assigned', stop_items: [{ quantity: 2, order_item_id: 'i1' }] }],
  payments: [], events: [],
})

let current = order('out_for_delivery')
vi.mock('../api/orders', () => ({
  useOrder: () => ({ data: current, isLoading: false, isError: false, error: null, status: 'success' }),
  useChangeStatus: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useRecordPayment: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCancelOrder: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))
vi.mock('../api/products', () => ({ useProducts: () => ({ data: [], isLoading: false }) }))
vi.mock('../components/Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('./OrderMessages', () => ({ default: () => null })) // covered by orderMessages.test.tsx

import OrderDetailPage from './OrderDetailPage'

function open(status: string) {
  current = order(status)
  render(<MemoryRouter initialEntries={['/orders/o1']}><Routes><Route path="/orders/:id" element={<OrderDetailPage />} /></Routes></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Cancel order' }))
}

describe('cancel dialog', () => {
  it('warns when the driver is on the way', () => {
    open('out_for_delivery')
    expect(screen.getByText(/driver is on the way/i)).toBeTruthy()
    expect(screen.getByText(/stops will be unassigned/i)).toBeTruthy()
  })
  it('has no driver warning for an order that is not out for delivery', () => {
    open('preparing')
    expect(screen.queryByText(/driver is on the way/i)).toBeNull()
  })
})
