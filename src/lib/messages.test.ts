import { describe, expect, it } from 'vitest'
import { dueTrigger, latestByTrigger, messageText, triggersFor, whatsappUrl, type MessageContext } from './messages'

const ctx: MessageContext = {
  customerName: 'Lim Wei Jie',
  business: { name: 'Sweet Crumbs', address: '12 Jalan Kek, KL', phone: '03-1234 5678' },
  order: { order_no: 12, order_type: 'delivery', due_at: '2026-12-10T06:00:00Z', total: 62.5 },
  items: [{ quantity: 3, product_name: 'Chocolate cake' }, { quantity: 4, product_name: 'Croissant' }],
  stops: [
    { seq: 2, address: '2 Jalan B', slot_start: null, slot_end: null },
    { seq: 1, address: '1 Jalan A', slot_start: '2026-12-10T06:00:00Z', slot_end: '2026-12-10T07:00:00Z' },
  ],
  paid: 20,
}

describe('message text', () => {
  it('confirms with when, where, items, total and the balance', () => {
    const t = messageText('confirmed', ctx)
    expect(t).toContain('Hi Lim Wei Jie, thank you for your order #12 with Sweet Crumbs.')
    expect(t).toContain('Delivery: 10 Dec 2026, 14:00')
    expect(t).toContain('1. 1 Jalan A (14:00–15:00)\n2. 2 Jalan B')
    expect(t).toContain('3 × Chocolate cake\n4 × Croissant')
    expect(t).toContain('Total: RM 62.50\nBalance to pay: RM 42.50')
  })
  it('says paid in full when nothing is owed', () => {
    expect(messageText('confirmed', { ...ctx, paid: 62.5 })).toContain('Paid in full')
  })
  it('keeps a pickup confirmation free of delivery wording', () => {
    const t = messageText('confirmed', { ...ctx, order: { ...ctx.order, order_type: 'pickup' }, stops: [] })
    expect(t).toContain('Pickup: 10 Dec 2026, 14:00')
    expect(t).not.toContain('Deliver to')
  })
  it('writes each of the other messages', () => {
    expect(messageText('edited', ctx)).toContain('has been updated')
    expect(messageText('ready', { ...ctx, order: { ...ctx.order, order_type: 'pickup' }, stops: [] })).toContain('ready for pickup at Sweet Crumbs, 12 Jalan Kek, KL')
    expect(messageText('out_for_delivery', ctx)).toContain('out for delivery')
    expect(messageText('cancelled', ctx)).toContain('has been cancelled. Please call us on 03-1234 5678')
    expect(messageText('cancelled', { ...ctx, order: { ...ctx.order, refund_needed: true } })).toContain('We will arrange your refund.')
  })
  it('copes with an empty business name', () => {
    expect(messageText('confirmed', { ...ctx, business: { name: '', address: '', phone: '' } })).toContain('with us.')
  })
  it('offers delivery or pickup messages to match the order', () => {
    expect(triggersFor('pickup')).toContain('ready')
    expect(triggersFor('pickup')).not.toContain('out_for_delivery')
    expect(triggersFor('delivery')).toContain('out_for_delivery')
    expect(triggersFor('delivery')).not.toContain('ready')
  })
})

describe('WhatsApp link', () => {
  it('uses the digits of the number and encodes the text', () => {
    const url = whatsappUrl('60123456789', 'Hi "Ah Kow"\nTotal: RM 5 & more ✓ 陈')!
    expect(url.startsWith('https://wa.me/60123456789?text=')).toBe(true)
    expect(decodeURIComponent(url.split('text=')[1])).toBe('Hi "Ah Kow"\nTotal: RM 5 & more ✓ 陈')
    expect(url).not.toMatch(/\n| |"/)
  })
  it('refuses a missing or impossible number', () => {
    expect(whatsappUrl(null, 'x')).toBeNull()
    expect(whatsappUrl('1234', 'x')).toBeNull()
    expect(whatsappUrl('1'.repeat(16), 'x')).toBeNull()
  })
})

describe('which message is due', () => {
  const pickup = { status: 'new', order_type: 'pickup' as const }
  const delivery = { status: 'new', order_type: 'delivery' as const }
  const at = (n: number) => `2026-12-10T0${n}:00:00Z`

  it('starts with the confirmation, and sent or skipped both count as handled', () => {
    expect(dueTrigger(pickup, [], [])).toBe('confirmed')
    expect(dueTrigger(pickup, [{ trigger: 'confirmed', created_at: at(1) }], [])).toBeNull()
  })
  it('asks for ready on pickup and out for delivery on delivery, not the other way round', () => {
    const sent = [{ trigger: 'confirmed', created_at: at(1) }]
    expect(dueTrigger({ ...pickup, status: 'ready' }, sent, [])).toBe('ready')
    expect(dueTrigger({ ...delivery, status: 'ready' }, sent, [])).toBeNull()
    expect(dueTrigger({ ...delivery, status: 'out_for_delivery' }, sent, [])).toBe('out_for_delivery')
    expect(dueTrigger({ ...pickup, status: 'out_for_delivery' }, sent, [])).toBeNull()
  })
  it('asks for a cancellation message once, and only that', () => {
    expect(dueTrigger({ ...pickup, status: 'cancelled' }, [], [])).toBe('cancelled')
    expect(dueTrigger({ ...pickup, status: 'cancelled' }, [{ trigger: 'cancelled', created_at: at(2) }], [])).toBeNull()
  })
  it('asks about an edit only when it came after the last message', () => {
    const sent = [{ trigger: 'confirmed', created_at: at(1) }]
    expect(dueTrigger(pickup, sent, [{ event_type: 'edited', created_at: at(2) }])).toBe('edited')
    expect(dueTrigger(pickup, sent, [{ event_type: 'edited', created_at: at(0) }])).toBeNull()
    expect(dueTrigger(pickup, [...sent, { trigger: 'edited', created_at: at(3) }], [{ event_type: 'edited', created_at: at(2) }])).toBeNull()
  })
  it('does not nag about a finished order', () => {
    expect(dueTrigger({ ...pickup, status: 'completed' }, [], [])).toBeNull()
  })
  it('finds the latest record per message type', () => {
    const m = [{ trigger: 'ready', created_at: at(1), n: 1 }, { trigger: 'ready', created_at: at(2), n: 2 }, { trigger: 'edited', created_at: at(0), n: 3 }]
    expect(latestByTrigger(m).ready?.n).toBe(2)
    expect(latestByTrigger(m).edited?.n).toBe(3)
  })
})
