// What goes on the printed order slip and invoice. Kept apart from the screens so it can be tested.
import { slotLabel } from './deliveries'
import { roundMoney } from './format'

type Item = { id: string; product_name: string; unit_price: number | string; quantity: number; line_total: number | string | null }
type Stop = {
  id: string; seq: number; address: string; contact_name: string | null; contact_phone: string | null
  slot_start: string | null; slot_end: string | null; notes: string | null
  stop_items: { quantity: number; order_item_id: string }[]
}
type Order = {
  order_no: number; order_type: 'pickup' | 'delivery'; status: string; due_at: string | null; notes: string | null
  total: number | string; delivery_fee: number | string; discount: number | string; payment_status: string
}
type Customer = { name: string; phone: string; address: string | null } | null

export type Slip = {
  orderNo: number
  heading: string // "PICKUP" or "DELIVERY · stop 1 of 2"
  customerName: string
  customerPhone: string
  contactName: string | null
  contactPhone: string | null
  address: string | null
  dueAt: string | null
  window: string // "14:00–15:00", or "" when the stop has no slot
  lines: { quantity: number; name: string }[]
  notes: string[]
  cancelled: boolean
}

/** One slip per delivery stop (that stop's items only), or a single slip for a pickup order. No prices. */
export function buildSlips(order: Order, items: Item[], stops: Stop[], customer: Customer): Slip[] {
  const base = {
    orderNo: order.order_no, customerName: customer?.name ?? '', customerPhone: customer?.phone ?? '',
    dueAt: order.due_at, cancelled: order.status === 'cancelled',
  }
  if (order.order_type === 'pickup' || stops.length === 0) {
    return [{
      ...base, heading: 'PICKUP', contactName: null, contactPhone: null, address: null, window: '',
      lines: items.map((i) => ({ quantity: i.quantity, name: i.product_name })),
      notes: order.notes ? [order.notes] : [],
    }]
  }
  const name = (id: string) => items.find((i) => i.id === id)?.product_name ?? 'Item'
  return [...stops].sort((a, b) => a.seq - b.seq).map((s) => ({
    ...base,
    heading: `DELIVERY · stop ${s.seq} of ${stops.length}`,
    contactName: s.contact_name, contactPhone: s.contact_phone, address: s.address,
    window: slotLabel(s.slot_start, s.slot_end),
    lines: s.stop_items.map((si) => ({ quantity: si.quantity, name: name(si.order_item_id) })),
    notes: [order.notes, s.notes].filter((n): n is string => !!n),
  }))
}

export type Invoice = {
  number: number
  lines: { name: string; quantity: number; unitPrice: number; lineTotal: number }[]
  deliveryFee: number
  discount: number
  total: number
  paid: number
  balance: number
  status: 'Cancelled' | 'Paid' | 'Part paid' | 'Unpaid'
  cancelled: boolean
}

export function buildInvoice(order: Order, items: Item[], payments: { amount: number | string }[]): Invoice {
  const total = Number(order.total)
  const paid = roundMoney(payments.reduce((s, p) => s + Number(p.amount), 0))
  const balance = Math.max(roundMoney(total - paid), 0)
  const cancelled = order.status === 'cancelled'
  return {
    number: order.order_no,
    lines: items.map((i) => ({
      name: i.product_name, quantity: i.quantity, unitPrice: Number(i.unit_price),
      lineTotal: Number(i.line_total ?? Number(i.unit_price) * i.quantity),
    })),
    deliveryFee: Number(order.delivery_fee), discount: Number(order.discount), total, paid, balance,
    status: cancelled ? 'Cancelled' : balance <= 0 ? 'Paid' : paid > 0 ? 'Part paid' : 'Unpaid',
    cancelled,
  }
}
