// Customer messages: the wording, the WhatsApp link, and which message is due next.
import { slotLabel } from './deliveries'
import { formatDateTime, formatMoney } from './format'

export type Trigger = 'confirmed' | 'edited' | 'ready' | 'out_for_delivery' | 'cancelled'

export const TRIGGER_LABEL: Record<Trigger, string> = {
  confirmed: 'Order confirmation',
  edited: 'Order changed',
  ready: 'Ready for pickup',
  out_for_delivery: 'Out for delivery',
  cancelled: 'Order cancelled',
}

/** Which messages make sense for the order type. */
export const triggersFor = (orderType: 'pickup' | 'delivery'): Trigger[] =>
  orderType === 'pickup' ? ['confirmed', 'edited', 'ready', 'cancelled'] : ['confirmed', 'edited', 'out_for_delivery', 'cancelled']

export type MessageContext = {
  customerName: string
  business: { name: string; address: string; phone: string }
  order: { order_no: number; order_type: 'pickup' | 'delivery'; due_at: string | null; total: number | string; refund_needed?: boolean }
  items: { quantity: number; product_name: string }[]
  stops: { seq: number; address: string; slot_start: string | null; slot_end: string | null }[]
  paid: number
}

const itemLines = (c: MessageContext) => c.items.map((i) => `${i.quantity} × ${i.product_name}`).join('\n')

function where(c: MessageContext): string {
  if (c.order.order_type !== 'delivery' || c.stops.length === 0) return ''
  const lines = [...c.stops].sort((a, b) => a.seq - b.seq).map((s) => {
    const w = slotLabel(s.slot_start, s.slot_end)
    return `${c.stops.length > 1 ? `${s.seq}. ` : ''}${s.address}${w ? ` (${w})` : ''}`
  })
  return `Deliver to:\n${lines.join('\n')}`
}

function paymentLine(c: MessageContext): string {
  const balance = Math.round((Number(c.order.total) - c.paid) * 100) / 100
  return balance <= 0 ? 'Paid in full, thank you.' : `Balance to pay: ${formatMoney(balance)}`
}

function details(c: MessageContext): string {
  const when = `${c.order.order_type === 'pickup' ? 'Pickup' : 'Delivery'}: ${formatDateTime(c.order.due_at)}`
  return [when, where(c), `Items:\n${itemLines(c)}`, `Total: ${formatMoney(c.order.total)}\n${paymentLine(c)}`].filter(Boolean).join('\n\n')
}

/** The default text for a message. Staff can edit it before sending. */
export function messageText(trigger: Trigger, c: MessageContext): string {
  const biz = c.business.name.trim() || 'us'
  const hi = `Hi ${c.customerName},`
  const no = c.order.order_no
  switch (trigger) {
    case 'confirmed':
      return `${hi} thank you for your order #${no} with ${biz}.\n\n${details(c)}\n\nReply here if anything needs changing.`
    case 'edited':
      return `${hi} your order #${no} with ${biz} has been updated. Here are the details now:\n\n${details(c)}`
    case 'ready':
      return `${hi} your order #${no} is ready for pickup at ${biz}${c.business.address.trim() ? `, ${c.business.address.trim()}` : ''}.\n\n${paymentLine(c)}`
    case 'out_for_delivery':
      return `${hi} your order #${no} from ${biz} is out for delivery.\n\n${where(c)}${where(c) ? '\n\n' : ''}${paymentLine(c)}`
    case 'cancelled': {
      const contact = c.business.phone.trim() ? ` Please call us on ${c.business.phone.trim()} if you have any questions.` : ''
      return `${hi} your order #${no} with ${biz} has been cancelled.${c.order.refund_needed ? ' We will arrange your refund.' : ''}${contact}`
    }
  }
}

/** wa.me link with the number and text filled in, or null when the number cannot be a WhatsApp number. */
export function whatsappUrl(phone: string | null | undefined, text: string): string | null {
  const digits = (phone ?? '').replace(/\D/g, '')
  if (digits.length < 8 || digits.length > 15) return null
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

export type LoggedMessage = { trigger: Trigger; status: 'sent' | 'skipped'; created_at: string }

/** The most recent record for each message type. */
export function latestByTrigger<T extends { trigger: string; created_at: string }>(messages: T[]): Partial<Record<Trigger, T>> {
  const out: Partial<Record<Trigger, T>> = {}
  for (const m of messages) {
    const cur = out[m.trigger as Trigger]
    if (!cur || m.created_at > cur.created_at) out[m.trigger as Trigger] = m
  }
  return out
}

/** The message staff should send next, or null when nothing is waiting. Sent and skipped both count as handled. */
export function dueTrigger(
  order: { status: string; order_type: 'pickup' | 'delivery' },
  messages: { trigger: string; created_at: string }[],
  events: { event_type: string; created_at: string }[],
): Trigger | null {
  const done = latestByTrigger(messages)
  if (order.status === 'cancelled') return done.cancelled ? null : 'cancelled'
  if (order.status === 'out_for_delivery' && order.order_type === 'delivery' && !done.out_for_delivery) return 'out_for_delivery'
  if (order.status === 'ready' && order.order_type === 'pickup' && !done.ready) return 'ready'
  if (!done.confirmed && order.status !== 'completed') return 'confirmed'
  const lastMessage = messages.reduce((t, m) => (m.created_at > t ? m.created_at : t), '')
  const lastEdit = events.filter((e) => e.event_type === 'edited').reduce((t, e) => (e.created_at > t ? e.created_at : t), '')
  return lastEdit && lastEdit > lastMessage && order.status !== 'completed' ? 'edited' : null
}
