import { describe, expect, it } from 'vitest'
import { nextStatus, previousStatus, reorderPreview } from './orderStatus'

describe('status flow', () => {
  it('pickup goes ready -> picked_up -> completed', () => {
    expect(nextStatus('pickup', 'ready')).toBe('picked_up')
    expect(nextStatus('pickup', 'picked_up')).toBe('completed')
  })
  it('delivery goes ready -> out_for_delivery -> completed', () => {
    expect(nextStatus('delivery', 'ready')).toBe('out_for_delivery')
    expect(nextStatus('delivery', 'out_for_delivery')).toBe('completed')
  })
  it('offers nothing after completed or for cancelled', () => {
    expect(nextStatus('pickup', 'completed')).toBeNull()
    expect(nextStatus('pickup', 'cancelled')).toBeNull()
    expect(previousStatus('pickup', 'completed')).toBeNull()
    expect(previousStatus('pickup', 'new')).toBeNull()
    expect(previousStatus('delivery', 'preparing')).toBe('confirmed')
  })
})

describe('reorderPreview', () => {
  const products = [
    { id: 'a', name: 'Cake', price: 12, active: true },
    { id: 'b', name: 'Tart', price: 3, active: false },
    { id: 'c', name: 'Pie', price: 5, active: true },
  ]
  it('flags changed prices and inactive or missing products', () => {
    const r = reorderPreview([
      { product_id: 'a', product_name: 'Cake', unit_price: 10, quantity: 2 },
      { product_id: 'b', product_name: 'Tart', unit_price: 3, quantity: 1 },
      { product_id: 'c', product_name: 'Pie', unit_price: 5, quantity: 1 },
      { product_id: 'zzz', product_name: 'Gone', unit_price: 1, quantity: 1 },
    ], products)
    expect(r.map((x) => [x.priceChanged, x.inactive])).toEqual([[true, false], [false, true], [false, false], [false, true]])
    expect(r[0].currentPrice).toBe(12)
  })
})
