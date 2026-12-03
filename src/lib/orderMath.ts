// Order-entry logic that does not touch the screen or the network: totals, validation, and the payload sent to
// the create_order database function. The database recomputes everything; this is for instant feedback.
import { normalizePhone, parseMoney, roundMoney } from './format'

export type ProductLite = { id: string; name: string; price: number; active: boolean }
export type FormItem = { productId: string; quantity: number }
export type FormStop = {
  address: string; contactName: string; contactPhone: string
  slotStart: string; slotEnd: string // "HH:MM" on the due date, optional
  notes: string
  alloc: Record<string, number> // productId -> quantity, used only when there are 2+ stops
}
export type OrderForm = {
  customerId: string | null
  customerName: string
  customerPhone: string
  customerAddress: string
  updateCustomer: boolean
  orderType: 'pickup' | 'delivery'
  dueDate: string // YYYY-MM-DD
  dueTime: string // HH:MM
  deliveryFee: string
  discount: string
  items: FormItem[]
  stops: FormStop[]
  payStatus: 'unpaid' | 'paid'
  payMethod: string
  notes: string
}

export const emptyStop = (): FormStop => ({
  address: '', contactName: '', contactPhone: '', slotStart: '', slotEnd: '', notes: '', alloc: {},
})

export const emptyForm = (): OrderForm => ({
  customerId: null, customerName: '', customerPhone: '', customerAddress: '', updateCustomer: false,
  orderType: 'pickup', dueDate: '', dueTime: '', deliveryFee: '', discount: '',
  items: [], stops: [emptyStop()], payStatus: 'unpaid', payMethod: '', notes: '',
})

/** Items merged by product (the same product added twice becomes one line), zero/negative lines dropped. */
export function mergedItems(items: FormItem[]): FormItem[] {
  const m = new Map<string, number>()
  for (const i of items) if (i.productId && i.quantity > 0) m.set(i.productId, (m.get(i.productId) ?? 0) + i.quantity)
  return [...m].map(([productId, quantity]) => ({ productId, quantity }))
}

export function computeTotals(items: FormItem[], products: ProductLite[], fee: string, discount: string) {
  const price = new Map(products.map((p) => [p.id, p.price]))
  const subtotal = roundMoney(mergedItems(items).reduce((s, i) => s + (price.get(i.productId) ?? 0) * i.quantity, 0))
  const f = parseMoney(fee) ?? 0
  const d = parseMoney(discount) ?? 0
  return { subtotal, fee: f, discount: d, total: roundMoney(subtotal + f - d) }
}

export const dueAtIso = (date: string, time: string): string | null => {
  if (!date || !time) return null
  const d = new Date(`${date}T${time}`)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

export const isPastDue = (date: string, time: string, now = new Date()) => {
  const iso = dueAtIso(date, time)
  return iso !== null && new Date(iso).getTime() < now.getTime()
}

/** Quantity of each product given to each stop. One stop gets everything; several use the allocation grid. */
export function stopAllocations(form: OrderForm): Record<string, number>[] {
  const items = mergedItems(form.items)
  if (form.stops.length === 1) return [Object.fromEntries(items.map((i) => [i.productId, i.quantity]))]
  return form.stops.map((s) => s.alloc)
}

export type FormErrors = Record<string, string>

export type ValidateOptions = { dueUnchanged?: boolean; existingProductIds?: Set<string> }

export function validate(form: OrderForm, products: ProductLite[], now = new Date(), opts: ValidateOptions = {}): FormErrors {
  const e: FormErrors = {}
  const byId = new Map(products.map((p) => [p.id, p]))

  if (!form.customerId) {
    if (!form.customerName.trim()) e.customerName = 'Customer name is required'
    if (!normalizePhone(form.customerPhone)) e.customerPhone = 'Enter a valid phone number'
  }

  if (!form.dueDate || !form.dueTime) e.due = 'Set a due date and time'
  else if (!opts.dueUnchanged && isPastDue(form.dueDate, form.dueTime, now)) e.due = 'The due date and time is in the past'

  const items = mergedItems(form.items)
  if (items.length === 0) e.items = 'Add at least one item'
  else if (items.some((i) => !byId.get(i.productId)?.active && !opts.existingProductIds?.has(i.productId))) e.items = 'An item is no longer available'
  if (form.items.some((i) => !Number.isInteger(i.quantity) || i.quantity < 1)) e.items = 'Quantities must be at least 1'

  if (form.deliveryFee && parseMoney(form.deliveryFee) === null) e.deliveryFee = 'Enter a valid amount'
  if (form.discount && parseMoney(form.discount) === null) e.discount = 'Enter a valid amount'
  if (!e.items && computeTotals(form.items, products, form.deliveryFee, form.discount).total < 0) {
    e.discount = 'The discount is larger than the order total'
  }

  if (form.payStatus === 'paid' && !form.payMethod) e.payMethod = 'Choose a payment method'

  if (form.orderType === 'delivery') {
    if (form.stops.length === 0) e.stops = 'Add at least one delivery stop'
    form.stops.forEach((s, i) => {
      if (!s.address.trim()) e[`stop${i}.address`] = 'Enter the delivery address'
      if (s.contactPhone.trim() && !normalizePhone(s.contactPhone)) e[`stop${i}.contactPhone`] = 'Enter a valid phone number'
      if (s.slotStart && s.slotEnd && s.slotEnd < s.slotStart) e[`stop${i}.slot`] = 'The end time is before the start time'
    })
    if (form.stops.length > 1 && !e.items) {
      const allocs = stopAllocations(form)
      for (const it of items) {
        const sum = allocs.reduce((s, a) => s + (a[it.productId] ?? 0), 0)
        if (sum !== it.quantity) {
          e.alloc = `Stop quantities for "${byId.get(it.productId)?.name ?? 'item'}" must add up to ${it.quantity}`
          break
        }
      }
    }
  }
  return e
}

/** The JSON sent to public.create_order. Prices and totals are NOT sent: the database decides them. */
export function buildPayload(form: OrderForm) {
  const items = mergedItems(form.items)
  const slotIso = (t: string) => (t ? dueAtIso(form.dueDate, t) : null)
  const allocs = form.orderType === 'delivery' ? stopAllocations(form) : []
  return {
    customer: form.customerId
      ? {
          id: form.customerId, update_details: form.updateCustomer,
          ...(form.updateCustomer
            ? { name: form.customerName.trim(), phone: form.customerPhone, address: form.customerAddress.trim() }
            : {}),
        }
      : { name: form.customerName.trim(), phone: form.customerPhone, address: form.customerAddress.trim() },
    order_type: form.orderType,
    due_at: dueAtIso(form.dueDate, form.dueTime),
    delivery_fee: form.orderType === 'delivery' ? (parseMoney(form.deliveryFee) ?? 0) : 0,
    discount: parseMoney(form.discount) ?? 0,
    notes: form.notes.trim(),
    payment: { status: form.payStatus, method: form.payStatus === 'paid' ? form.payMethod : null },
    items: items.map((i) => ({ product_id: i.productId, quantity: i.quantity })),
    stops: form.orderType === 'delivery'
      ? form.stops.map((s, idx) => ({
          address: s.address.trim(), contact_name: s.contactName.trim(), contact_phone: s.contactPhone.trim(),
          slot_start: slotIso(s.slotStart), slot_end: slotIso(s.slotEnd), notes: s.notes.trim(),
          items: items
            .map((i) => ({ product_id: i.productId, quantity: allocs[idx]?.[i.productId] ?? 0 }))
            .filter((x) => x.quantity > 0),
        }))
      : [],
  }
}

// ───────────── editing an existing order ─────────────
const pad = (n: number) => String(n).padStart(2, '0')
const localDate = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const localTime = (iso: string) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }

type OrderLike = {
  order_type: 'pickup' | 'delivery'; due_at: string | null; delivery_fee: number; discount: number; notes: string | null
  customers: { id: string; name: string; phone: string; address: string | null } | null
}
type ItemLike = { id: string; product_id: string; quantity: number }
type StopLike = {
  address: string; contact_name: string | null; contact_phone: string | null; slot_start: string | null; slot_end: string | null
  notes: string | null; stop_items: { quantity: number; order_item_id: string }[]
}

/** Fill the order form from a saved order so it can be edited. */
export function formFromOrder(order: OrderLike, items: ItemLike[], stops: StopLike[]): OrderForm {
  const productOf = new Map(items.map((i) => [i.id, i.product_id]))
  return {
    ...emptyForm(),
    customerId: order.customers?.id ?? null, customerName: order.customers?.name ?? '',
    customerPhone: order.customers?.phone ?? '', customerAddress: order.customers?.address ?? '',
    orderType: order.order_type,
    dueDate: order.due_at ? localDate(order.due_at) : '', dueTime: order.due_at ? localTime(order.due_at) : '',
    deliveryFee: Number(order.delivery_fee) ? String(order.delivery_fee) : '',
    discount: Number(order.discount) ? String(order.discount) : '',
    items: items.map((i) => ({ productId: i.product_id, quantity: i.quantity })),
    stops: stops.length ? stops.map((s) => ({
      address: s.address, contactName: s.contact_name ?? '', contactPhone: s.contact_phone ?? '',
      slotStart: s.slot_start ? localTime(s.slot_start) : '', slotEnd: s.slot_end ? localTime(s.slot_end) : '',
      notes: s.notes ?? '',
      alloc: Object.fromEntries(s.stop_items.map((si) => [productOf.get(si.order_item_id) ?? '', si.quantity])),
    })) : [emptyStop()],
    notes: order.notes ?? '',
  }
}

/** Payload for update_order. At the "restricted" stage (preparing/ready) only notes and stops are sent. */
export function buildUpdatePayload(form: OrderForm, restricted: boolean) {
  const full = buildPayload(form)
  const base = { notes: full.notes, stops: full.stops }
  return restricted
    ? base
    : { ...base, due_at: full.due_at, delivery_fee: full.delivery_fee, discount: full.discount, items: full.items }
}
