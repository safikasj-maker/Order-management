import { describe, expect, it } from 'vitest'
import { attentionOrder, conflictLines, progressLabel, slotLabel } from './deliveries'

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
