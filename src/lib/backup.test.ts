import { describe, expect, it, vi } from 'vitest'
import { backupDue, backupSheets, fileStamp, type Backup } from './backup'

const rpc = vi.hoisted(() => vi.fn().mockResolvedValue({ error: null }))
vi.mock('./supabase', () => ({ supabase: { rpc } }))
import { reportError, scrub } from './errorReport'

describe('backup', () => {
  it('is due when there is none or the last is a week old', () => {
    const now = new Date('2026-12-14T12:00:00Z')
    expect(backupDue(null, now)).toBe(true)
    expect(backupDue('2026-12-08T12:00:00Z', now)).toBe(false)
    expect(backupDue('2026-12-07T12:00:00Z', now)).toBe(true)
  })
  it('names the file by date and time', () => {
    expect(fileStamp(new Date(2026, 0, 2, 3, 4))).toBe('order-backup-2026-01-02-0304')
  })
  it('makes a sheet per table with order numbers and names added', () => {
    const b: Backup = { format: 'order-backup', version: 1, created_at: 'x', tables: {
      customers: [{ id: 'c1', name: '=1+1' }],
      orders: [{ id: 'o1', order_no: 7, customer_id: 'c1', total: 20, notes: null }],
      payments: [],
    } }
    const [cust, orders, payments] = backupSheets(b)
    expect(cust.sheet).toBe('customers')
    expect(cust.data[1]).toContainEqual({ value: '=1+1', type: String })
    expect(orders.data[0].map((c) => c?.value)).toEqual(['customer', 'id', 'order_no', 'customer_id', 'total', 'notes'])
    expect(orders.data[1][0]).toEqual({ value: '=1+1', type: String })
    expect(orders.data[1][5]).toBeNull()
    expect(payments.data).toHaveLength(1)
  })
})

describe('error record', () => {
  it('strips emails, phone numbers and ids', () => {
    expect(scrub('no user ann@example.com at +60 12-345 6789 for 1f0e2d3c-1111-2222-3333-444455556666'))
      .toBe('no user [email] at [number] for :id')
    expect(scrub('at x (index.js:12:3456)')).toBe('at x (index.js:12:3456)')
  })
  it('records each problem once and skips connection noise', () => {
    reportError(new Error('boom 60123456789'))
    reportError(new Error('boom 60123456789'))
    reportError(new Error('TypeError: Failed to fetch'))
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc.mock.calls[0][1].p_message).toBe('boom [number]')
  })
})
