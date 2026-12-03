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
