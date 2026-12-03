import { formatDate, formatTime } from './format'
import type { Conflict } from '../api/deliveries'

export const STOP_STATUS_LABEL = {
  unassigned: 'Unassigned', assigned: 'Assigned', out_for_delivery: 'Out for delivery', delivered: 'Delivered', failed: 'Failed',
} as const

/** "09:00–10:30" / "from 09:00" / "" for a stop's delivery window. */
export function slotLabel(start: string | null, end: string | null): string {
  if (!start) return ''
  return end ? `${formatTime(start)}–${formatTime(end)}` : `from ${formatTime(start)}`
}

/** "1 of 3 delivered" for an order's stops. */
export function progressLabel(stops: { status: string }[]): string {
  return `${stops.filter((s) => s.status === 'delivered').length} of ${stops.length} delivered`
}

/** One line per overlapping stop, for the "assign anyway?" question. */
export function conflictLines(conflicts: Conflict[]): string[] {
  return conflicts.map((c) => `Order #${c.order_no}, stop ${c.stop_seq}${c.slot_start ? ` (${formatDate(c.slot_start)}, ${slotLabel(c.slot_start, c.slot_end)})` : ''}`)
}

/** Failed stops first, then unassigned, then the rest in their given order. */
export function attentionOrder<T extends { status: string }>(rows: T[]): T[] {
  const rank = (s: string) => (s === 'failed' ? 0 : s === 'unassigned' ? 1 : 2)
  return [...rows].sort((a, b) => rank(a.status) - rank(b.status))
}

// ───────── driver side ─────────

/** When a stop is due: its slot start, else the order's due time. */
export function stopWhen(s: { slot_start: string | null; orders: { due_at: string | null } }): string | null {
  return s.slot_start ?? s.orders.due_at
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

/** Today = open stops due today or earlier, plus any failed stop; Upcoming = later; History = delivered. */
export function splitDriverStops<T extends { status: string; slot_start: string | null; orders: { due_at: string | null } }>(rows: T[], now: Date) {
  const byTime = (a: T, b: T) => (stopWhen(a) ?? '').localeCompare(stopWhen(b) ?? '')
  const today: T[] = [], upcoming: T[] = [], history: T[] = []
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime()
  for (const r of rows) {
    if (r.status === 'delivered') { history.push(r); continue }
    const w = stopWhen(r)
    if (r.status === 'failed' || !w || new Date(w).getTime() < endOfToday) today.push(r)
    else upcoming.push(r)
  }
  today.sort(byTime); upcoming.sort(byTime)
  history.sort((a, b) => byTime(b, a))
  return { today, upcoming, history }
}

/** Why Start is unavailable, or null when the driver can press it. */
export function startBlockedReason(stop: { status: string }, orderStatus: string): string | null {
  if (stop.status !== 'assigned') return null
  return orderStatus === 'ready' ? null : 'Waiting for the kitchen: the order is not Ready yet'
}

export const telUrl = (phone: string | null) => (phone ? `tel:+${phone.replace(/\D/g, '')}` : null)

export const mapsUrl = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`

export const FAIL_REASONS = ['Customer not home', 'Customer not answering', 'Wrong or incomplete address', 'Customer refused the order', 'Could not reach the address'] as const

export { dayKey }
