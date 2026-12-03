import { describe, expect, it } from 'vitest'
import { attentionOrder, conflictLines, mapsUrl, progressLabel, slotLabel, splitDriverStops, startBlockedReason, telUrl } from './deliveries'

describe('deliveries helpers', () => {
  it('shows progress', () => {
    expect(progressLabel([{ status: 'delivered' }, { status: 'assigned' }, { status: 'delivered' }])).toBe('2 of 3 delivered')
  })
  it('labels the window', () => {
    expect(slotLabel(null, null)).toBe('')
    expect(slotLabel('2030-01-01T10:00:00', null)).toBe('from 10:00')
    expect(slotLabel('2030-01-01T10:00:00', '2030-01-01T11:30:00')).toBe('10:00–11:30')
  })
  it('puts failed stops first, then unassigned', () => {
    const rows = [{ status: 'delivered', n: 1 }, { status: 'unassigned', n: 2 }, { status: 'failed', n: 3 }, { status: 'assigned', n: 4 }]
    expect(attentionOrder(rows).map((r) => r.n)).toEqual([3, 2, 1, 4])
  })
  it('describes conflicts', () => {
    const lines = conflictLines([{ order_no: 7, stop_seq: 2, slot_start: '2030-01-01T10:00:00', slot_end: '2030-01-01T11:00:00' }])
    expect(lines[0]).toContain('Order #7, stop 2')
    expect(lines[0]).toContain('10:00–11:00')
  })
})

describe('driver helpers', () => {
  const now = new Date(2026, 11, 3, 12, 0)
  const row = (status: string, when: Date | null) => ({ status, slot_start: when ? when.toISOString() : null, orders: { due_at: null as string | null } })

  it('splits stops into today, upcoming and history', () => {
    const rows = [
      row('assigned', new Date(2026, 11, 3, 18, 0)),
      row('assigned', new Date(2026, 11, 4, 9, 0)),
      row('delivered', new Date(2026, 11, 3, 8, 0)),
      row('failed', new Date(2026, 11, 5, 9, 0)),
      row('assigned', new Date(2026, 11, 2, 9, 0)),
    ]
    const p = splitDriverStops(rows, now)
    expect(p.today.map((r) => r.status)).toEqual(['assigned', 'assigned', 'failed'])
    expect(p.upcoming).toHaveLength(1)
    expect(p.history).toHaveLength(1)
  })

  it('blocks Start until the order is Ready', () => {
    expect(startBlockedReason({ status: 'assigned' }, 'preparing')).toMatch(/not Ready/)
    expect(startBlockedReason({ status: 'assigned' }, 'ready')).toBeNull()
  })

  it('builds call and maps links', () => {
    expect(telUrl('60123456789')).toBe('tel:+60123456789')
    expect(telUrl(null)).toBeNull()
    expect(mapsUrl('1 Jalan A, KL')).toContain('query=1%20Jalan%20A%2C%20KL')
  })
})
