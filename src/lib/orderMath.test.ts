import { describe, expect, it } from 'vitest'
import {
  buildPayload, buildUpdatePayload, formFromOrder, computeTotals, dueAtIso, emptyForm, emptyStop, isPastDue, mergedItems, validate, type OrderForm, type ProductLite,
} from './orderMath'

const products: ProductLite[] = [
  { id: 'cake', name: 'Cake', price: 10, active: true },
  { id: 'tart', name: 'Tart', price: 2.5, active: true },
  { id: 'old', name: 'Old', price: 1, active: false },
]
const base = (over: Partial<OrderForm> = {}): OrderForm => ({
  ...emptyForm(), customerName: 'Ann', customerPhone: '012-345 6789', dueDate: '2030-01-01', dueTime: '10:00',
  items: [{ productId: 'cake', quantity: 2 }], ...over,
})

describe('totals', () => {
  it('merges duplicate products', () => {
    expect(mergedItems([{ productId: 'cake', quantity: 1 }, { productId: 'cake', quantity: 2 }, { productId: 'tart', quantity: 0 }]))
      .toEqual([{ productId: 'cake', quantity: 3 }])
  })
  it('adds fee and subtracts discount', () => {
    const t = computeTotals([{ productId: 'cake', quantity: 3 }, { productId: 'tart', quantity: 2 }], products, '5', '1')
    expect(t).toEqual({ subtotal: 35, fee: 5, discount: 1, total: 39 })
  })
  it('does not drift on cents', () => {
    expect(computeTotals([{ productId: 'tart', quantity: 3 }], products, '0.1', '').total).toBe(7.6)
  })
})

describe('due date', () => {
  it('needs both date and time', () => {
    expect(dueAtIso('2030-01-01', '')).toBeNull()
    expect(dueAtIso('2030-01-01', '10:00')).not.toBeNull()
  })
  it('detects the past', () => {
    expect(isPastDue('2020-01-01', '10:00')).toBe(true)
    expect(isPastDue('2999-01-01', '10:00')).toBe(false)
  })
})

describe('validate', () => {
  it('accepts a good pickup order', () => expect(validate(base(), products)).toEqual({}))
  it('needs customer details for a new customer, not for an existing one', () => {
    expect(Object.keys(validate(base({ customerName: '', customerPhone: 'abc' }), products))).toEqual(['customerName', 'customerPhone'])
    expect(validate(base({ customerId: 'c1', customerName: '', customerPhone: '' }), products)).toEqual({})
  })
  it('needs items, a due time, and a method when paid', () => {
    const e = validate(base({ items: [], dueTime: '', payStatus: 'paid' }), products)
    expect(e.items).toBeTruthy(); expect(e.due).toBeTruthy(); expect(e.payMethod).toBeTruthy()
  })
  it('rejects inactive products and zero quantities', () => {
    expect(validate(base({ items: [{ productId: 'old', quantity: 1 }] }), products).items).toBeTruthy()
    expect(validate(base({ items: [{ productId: 'cake', quantity: 0 }] }), products).items).toBeTruthy()
  })
  it('rejects a due date in the past', () => {
    expect(validate(base({ dueDate: '2020-01-01' }), products).due).toBe('The due date and time is in the past')
  })
  it('rejects a discount bigger than the total', () => {
    expect(validate(base({ discount: '500' }), products).discount).toBeTruthy()
  })
  it('delivery: needs an address; one stop needs no allocation', () => {
    expect(validate(base({ orderType: 'delivery' }), products)['stop0.address']).toBeTruthy()
    const ok = base({ orderType: 'delivery', stops: [{ ...emptyStop(), address: '1 Road' }] })
    expect(validate(ok, products)).toEqual({})
  })
  it('delivery: several stops must add up per product', () => {
    const f = base({
      orderType: 'delivery',
      stops: [{ ...emptyStop(), address: 'A', alloc: { cake: 1 } }, { ...emptyStop(), address: 'B', alloc: { cake: 0 } }],
    })
    expect(validate(f, products).alloc).toContain('"Cake" must add up to 2')
    f.stops[1].alloc = { cake: 1 }
    expect(validate(f, products).alloc).toBeUndefined()
  })
  it('rejects a slot that ends before it starts', () => {
    const f = base({ orderType: 'delivery', stops: [{ ...emptyStop(), address: 'A', slotStart: '12:00', slotEnd: '11:00' }] })
    expect(validate(f, products)['stop0.slot']).toBeTruthy()
  })
})

describe('buildPayload', () => {
  it('pickup: no stops, no fee, no prices', () => {
    const p = buildPayload(base({ deliveryFee: '9' }))
    expect(p.stops).toEqual([]); expect(p.delivery_fee).toBe(0)
    expect(p.items).toEqual([{ product_id: 'cake', quantity: 2 }])
    expect(JSON.stringify(p)).not.toMatch(/price|total/)
  })
  it('delivery with one stop gives it every item', () => {
    const p = buildPayload(base({ orderType: 'delivery', stops: [{ ...emptyStop(), address: ' 1 Road ' }] }))
    expect(p.stops[0].address).toBe('1 Road')
    expect(p.stops[0].items).toEqual([{ product_id: 'cake', quantity: 2 }])
  })
  it('delivery with two stops uses the allocation and skips zeros', () => {
    const p = buildPayload(base({
      orderType: 'delivery', items: [{ productId: 'cake', quantity: 3 }],
      stops: [{ ...emptyStop(), address: 'A', alloc: { cake: 3 } }, { ...emptyStop(), address: 'B', alloc: { cake: 0 } }],
    }))
    expect(p.stops[0].items).toEqual([{ product_id: 'cake', quantity: 3 }])
    expect(p.stops[1].items).toEqual([])
  })
  it('existing customer sends only the id unless details are updated', () => {
    expect(buildPayload(base({ customerId: 'c1' })).customer).toEqual({ id: 'c1', update_details: false })
    expect(buildPayload(base({ customerId: 'c1', updateCustomer: true })).customer).toMatchObject({ id: 'c1', update_details: true, name: 'Ann' })
  })
  it('paid sends the method, unpaid sends none', () => {
    expect(buildPayload(base({ payStatus: 'paid', payMethod: 'cash' })).payment).toEqual({ status: 'paid', method: 'cash' })
    expect(buildPayload(base()).payment).toEqual({ status: 'unpaid', method: null })
  })
})

describe('editing', () => {
  const order = {
    order_type: 'delivery' as const, due_at: '2030-01-01T10:30:00', delivery_fee: 5, discount: 0, notes: 'n',
    customers: { id: 'c1', name: 'Ann', phone: '60123456789', address: null },
  }
  const items = [{ id: 'i1', product_id: 'cake', quantity: 3 }]
  const stops = [
    { address: 'A', contact_name: null, contact_phone: null, slot_start: null, slot_end: null, notes: null, stop_items: [{ quantity: 1, order_item_id: 'i1' }] },
    { address: 'B', contact_name: 'Bo', contact_phone: null, slot_start: null, slot_end: null, notes: null, stop_items: [{ quantity: 2, order_item_id: 'i1' }] },
  ]
  it('fills the form from a saved order', () => {
    const f = formFromOrder(order, items, stops)
    expect(f.customerId).toBe('c1'); expect(f.deliveryFee).toBe('5'); expect(f.discount).toBe('')
    expect(f.dueDate).toBe('2030-01-01'); expect(f.dueTime).toBe('10:30')
    expect(f.stops.map((s) => s.alloc.cake)).toEqual([1, 2])
    expect(validate(f, products, new Date('2029-01-01'))).toEqual({})
  })
  it('restricted updates send only notes and stops', () => {
    const f = formFromOrder(order, items, stops)
    expect(Object.keys(buildUpdatePayload(f, true)).sort()).toEqual(['notes', 'stops'])
    expect(Object.keys(buildUpdatePayload(f, false)).sort()).toEqual(['delivery_fee', 'discount', 'due_at', 'items', 'notes', 'stops'])
  })
  it('an unchanged past due date does not block editing', () => {
    const f = formFromOrder({ ...order, due_at: '2020-01-01T10:00:00' }, items, stops)
    expect(validate(f, products).due).toBeTruthy()
    expect(validate(f, products, new Date(), { dueUnchanged: true }).due).toBeUndefined()
  })
  it('a product already on the order stays allowed after it is deactivated', () => {
    const f = base({ items: [{ productId: 'old', quantity: 1 }] })
    expect(validate(f, products).items).toBeTruthy()
    expect(validate(f, products, new Date(), { existingProductIds: new Set(['old']) }).items).toBeUndefined()
  })
})
