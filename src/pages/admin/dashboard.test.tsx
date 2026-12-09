import { describe, expect, it } from 'vitest'
import { tiles } from './DashboardPage'

const d = { today: '2026-12-09', due_today: 3, orders_today: 2, sales_today: 48.5, unpaid_count: 4, unpaid_amount: 120, failed_stops: 0 }

describe('dashboard tiles', () => {
  it('shows counts with amounts and links to the matching list', () => {
    const t = tiles(d)
    expect(t.map((x) => [x.label, x.value, x.to])).toEqual([
      ['Orders due today', 3, '/orders'],
      ['Entered today', 2, '/reports?tab=sales&range=today'],
      ['Unpaid orders', 4, '/reports?tab=unpaid'],
      ['Failed deliveries', 0, '/deliveries?status=failed'],
    ])
    expect(t[1].note).toContain('RM 48.50')
    expect(t[2].note).toContain('RM 120.00')
  })
  it('raises the alert only when a delivery failed', () => {
    expect(tiles(d)[3].alert).toBe(false)
    expect(tiles({ ...d, failed_stops: 2 })[3].alert).toBe(true)
  })
})
