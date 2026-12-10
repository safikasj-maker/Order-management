import { describe, expect, it } from 'vitest'
import { buildInvoice, buildSlips } from './print'

const items = [
  { id: 'i1', product_name: 'Chocolate cake', unit_price: 18.5, quantity: 3, line_total: 55.5 },
  { id: 'i2', product_name: 'Croissant', unit_price: 2.25, quantity: 4, line_total: 9 },
]
const order = { order_no: 12, order_type: 'delivery' as const, status: 'ready', due_at: '2026-12-10T06:00:00Z', notes: 'Ring the bell',
  total: 62.5, delivery_fee: 5, discount: 7, payment_status: 'unpaid' }
const stops = [
  { id: 's2', seq: 2, address: '2 Jalan B', contact_name: 'Aini', contact_phone: '60123456789', slot_start: null, slot_end: null, notes: null,
    stop_items: [{ quantity: 4, order_item_id: 'i2' }] },
  { id: 's1', seq: 1, address: '1 Jalan A', contact_name: null, contact_phone: null, slot_start: '2026-12-10T06:00:00Z', slot_end: '2026-12-10T07:00:00Z', notes: 'Gate B',
    stop_items: [{ quantity: 3, order_item_id: 'i1' }] },
]
const customer = { name: 'Lim', phone: '60170000000', address: null }

describe('order slips', () => {
  it('prints one slip per stop with only that stop\'s items, in stop order', () => {
    const slips = buildSlips(order, items, stops, customer)
    expect(slips.map((s) => s.heading)).toEqual(['DELIVERY · stop 1 of 2', 'DELIVERY · stop 2 of 2'])
    expect(slips[0].lines).toEqual([{ quantity: 3, name: 'Chocolate cake' }])
    expect(slips[1].lines).toEqual([{ quantity: 4, name: 'Croissant' }])
    expect(slips[0].notes).toEqual(['Ring the bell', 'Gate B'])
    expect(slips[1].notes).toEqual(['Ring the bell'])
    expect(slips[0].address).toBe('1 Jalan A')
    expect(slips[1].window).toBe('')
  })
  it('prints a single slip with every item for a pickup order', () => {
    const slips = buildSlips({ ...order, order_type: 'pickup' }, items, [], customer)
    expect(slips).toHaveLength(1)
    expect(slips[0].heading).toBe('PICKUP')
    expect(slips[0].lines).toHaveLength(2)
    expect(slips[0].address).toBeNull()
  })
  it('carries no prices and marks cancelled orders', () => {
    const [slip] = buildSlips({ ...order, status: 'cancelled' }, items, stops, customer)
    expect(slip.cancelled).toBe(true)
    expect(JSON.stringify(slip)).not.toMatch(/18\.5|55\.5|unit_price|total/)
  })
})

describe('invoice', () => {
  it('lists items, fee, discount, total and the balance after part payment', () => {
    const inv = buildInvoice(order, items, [{ amount: '20.00' }])
    expect(inv.lines.map((l) => l.lineTotal)).toEqual([55.5, 9])
    expect([inv.deliveryFee, inv.discount, inv.total, inv.paid, inv.balance]).toEqual([5, 7, 62.5, 20, 42.5])
    expect(inv.status).toBe('Part paid')
  })
  it('says Paid, Unpaid or Cancelled', () => {
    expect(buildInvoice(order, items, [{ amount: 62.5 }]).status).toBe('Paid')
    expect(buildInvoice(order, items, []).status).toBe('Unpaid')
    const c = buildInvoice({ ...order, status: 'cancelled' }, items, [{ amount: 62.5 }])
    expect(c.status).toBe('Cancelled')
    expect(c.cancelled).toBe(true)
  })
  it('never shows a negative balance after the total drops', () => {
    expect(buildInvoice({ ...order, total: 30 }, items, [{ amount: 62.5 }]).balance).toBe(0)
  })
})
