import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useCreateOrder, useUpdateOrder } from '../api/orders'
import { useCustomers, type Customer } from '../api/customers'
import { useProducts } from '../api/products'
import { errorMessage } from '../api/errors'
import { MoneyField, SelectField, TextAreaField, TextField } from '../components/forms'
import { useToast } from '../components/Toast'
import { Button, Card } from '../components/ui'
import { formatMoney, formatPhone, PAYMENT_METHODS } from '../lib/format'
import {
  buildPayload, buildUpdatePayload, computeTotals, emptyForm, emptyStop, mergedItems, validate, type FormStop, type OrderForm,
} from '../lib/orderMath'
import { useUnsavedChangesWarning } from '../lib/useUnsavedChanges'

export type EditConfig = {
  orderId: string; orderNo: number; initial: OrderForm
  restricted: boolean // preparing / ready: only notes and stops can change
  existingProductIds: string[]
  assignedStops: number // stops that already have a driver; saving resets them
}

export default function NewOrderPage({ edit }: { edit?: EditConfig }) {
  const navigate = useNavigate()
  const toast = useToast()
  const products = useProducts()
  const create = useCreateOrder()
  const update = useUpdateOrder()
  const restricted = edit?.restricted ?? false
  const location = useLocation()
  const reorder = (location.state as { reorder?: {
    customer: { id: string; name: string; phone: string; address: string | null } | null
    orderType: OrderForm['orderType']; items: { productId: string; quantity: number }[]; notice: string[]
  } } | null)?.reorder
  const [form, setForm] = useState<OrderForm>(() => edit ? edit.initial : reorder ? {
    ...emptyForm(), orderType: reorder.orderType, items: reorder.items,
    customerId: reorder.customer?.id ?? null, customerName: reorder.customer?.name ?? '',
    customerPhone: reorder.customer?.phone ?? '', customerAddress: reorder.customer?.address ?? '',
  } : emptyForm())
  const [dirty, setDirty] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const [lookup, setLookup] = useState('')
  const matches = useCustomers(lookup.trim().length >= 3 ? lookup : '\u0000')
  useUnsavedChangesWarning(dirty)

  const all = useMemo(() => products.data ?? [], [products.data])
  const existing = useMemo(() => new Set(edit?.existingProductIds ?? []), [edit])
  const active = all.filter((p) => p.active || existing.has(p.id))
  const dueUnchanged = !!edit && form.dueDate === edit.initial.dueDate && form.dueTime === edit.initial.dueTime
  const errors = validate(form, all, new Date(), { dueUnchanged, existingProductIds: existing })
  const show = (k: string) => (submitted ? errors[k] : undefined)
  const totals = computeTotals(form.items, all, form.deliveryFee, form.discount)
  const lines = mergedItems(form.items)

  function patch(p: Partial<OrderForm>) { setDirty(true); setForm((f) => ({ ...f, ...p })) }
  function patchStop(i: number, p: Partial<FormStop>) {
    patch({ stops: form.stops.map((s, idx) => (idx === i ? { ...s, ...p } : s)) })
  }
  function pick(c: Customer) {
    setLookup('')
    patch({ customerId: c.id, customerName: c.name, customerPhone: c.phone, customerAddress: c.address ?? '', updateCustomer: false })
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitted(true); setServerError(null)
    if (Object.keys(errors).length) return
    try {
      if (edit) {
        await update.mutateAsync({ orderId: edit.orderId, payload: buildUpdatePayload(form, restricted) })
        setDirty(false)
        toast.success(`Order #${edit.orderNo} updated`)
        navigate(`/orders/${edit.orderId}`)
        return
      }
      const res = await create.mutateAsync(buildPayload(form))
      setDirty(false)
      toast.success(`Order #${res.order_no} saved`)
      navigate('/orders')
    } catch (err) { setServerError(errorMessage(err)) }
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="page-head"><h1>{edit ? `Edit order #${edit.orderNo}` : reorder ? 'Reorder' : 'New order'}</h1></div>
      {reorder?.notice.length ? <Card><ul>{reorder.notice.map((m) => <li key={m}>{m}</li>)}</ul><p className="muted">Set a new due date and time, then review.</p></Card> : null}

      <Card>
        <h2>Customer</h2>
        {edit ? (
          <p><strong>{form.customerName}</strong> · {formatPhone(form.customerPhone)}</p>
        ) : form.customerId ? (
          <>
            <p><strong>{form.customerName}</strong> · {formatPhone(form.customerPhone)}</p>
            <label className="check">
              <input type="checkbox" checked={form.updateCustomer} onChange={(e) => patch({ updateCustomer: e.target.checked })} />
              {' '}Edit this customer's details
            </label>
            {form.updateCustomer && (
              <>
                <TextField label="Name" value={form.customerName} onChange={(e) => patch({ customerName: e.target.value })} />
                <TextField label="Phone" type="tel" value={form.customerPhone} onChange={(e) => patch({ customerPhone: e.target.value })} />
                <TextField label="Address" value={form.customerAddress} onChange={(e) => patch({ customerAddress: e.target.value })} />
              </>
            )}
            <Button type="button" variant="ghost" small onClick={() => patch({ customerId: null, customerName: '', customerPhone: '', customerAddress: '', updateCustomer: false })}>
              Choose a different customer
            </Button>
          </>
        ) : (
          <>
            <TextField label="Find a customer by phone or name" value={lookup} placeholder="e.g. 012-345 6789"
              onChange={(e) => setLookup(e.target.value)} />
            {lookup.trim().length >= 3 && (matches.data ?? []).length > 0 && (
              <ul className="pick-list">
                {(matches.data ?? []).slice(0, 5).map((c) => (
                  <li key={c.id}>
                    <Button type="button" variant="quiet" small onClick={() => pick(c)}>
                      {c.name} · {formatPhone(c.phone)}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <p className="muted">Not found? Enter a new customer:</p>
            <TextField label="Name" value={form.customerName} error={show('customerName')} onChange={(e) => patch({ customerName: e.target.value })} />
            <TextField label="Phone" type="tel" value={form.customerPhone} error={show('customerPhone')} onChange={(e) => patch({ customerPhone: e.target.value })} />
            <TextField label="Address (optional)" value={form.customerAddress} onChange={(e) => patch({ customerAddress: e.target.value })} />
          </>
        )}
      </Card>

      <Card>
        <h2>Pickup or delivery</h2>
        <SelectField label="Type" value={form.orderType} disabled={!!edit} onChange={(e) => patch({ orderType: e.target.value as OrderForm['orderType'] })}>
          <option value="pickup">Pickup</option>
          <option value="delivery">Delivery</option>
        </SelectField>
        <TextField label="Due date" type="date" disabled={restricted} value={form.dueDate} error={show('due')} onChange={(e) => patch({ dueDate: e.target.value })} />
        <TextField label="Due time" type="time" disabled={restricted} value={form.dueTime} onChange={(e) => patch({ dueTime: e.target.value })} />

        {edit && edit.assignedStops > 0 && form.orderType === 'delivery' && (
          <p role="alert" className="alert-danger">Saving changes to a delivery order unassigns its drivers ({edit.assignedStops} stop{edit.assignedStops === 1 ? '' : 's'} assigned). Assign them again from the Deliveries board.</p>
        )}
        {form.orderType === 'delivery' && form.stops.map((s, i) => (
          <fieldset key={i} className="stop">
            <legend>Stop {i + 1}</legend>
            <TextField label="Address" value={s.address} error={show(`stop${i}.address`)} onChange={(e) => patchStop(i, { address: e.target.value })} />
            <TextField label="Contact name" value={s.contactName} onChange={(e) => patchStop(i, { contactName: e.target.value })} />
            <TextField label="Contact phone" type="tel" value={s.contactPhone} error={show(`stop${i}.contactPhone`)} onChange={(e) => patchStop(i, { contactPhone: e.target.value })} />
            <TextField label="Window from" type="time" value={s.slotStart} onChange={(e) => patchStop(i, { slotStart: e.target.value })} />
            <TextField label="Window to" type="time" value={s.slotEnd} error={show(`stop${i}.slot`)} onChange={(e) => patchStop(i, { slotEnd: e.target.value })} />
            <TextField label="Stop notes" value={s.notes} onChange={(e) => patchStop(i, { notes: e.target.value })} />
            {form.stops.length > 1 && lines.map((l) => (
              <TextField key={l.productId} label={`${all.find((p) => p.id === l.productId)?.name ?? 'Item'} for this stop`} type="number" min={0}
                value={s.alloc[l.productId] ?? 0}
                onChange={(e) => patchStop(i, { alloc: { ...s.alloc, [l.productId]: Number(e.target.value) } })} />
            ))}
            {form.stops.length > 1 && (
              <Button type="button" variant="ghost" small onClick={() => patch({ stops: form.stops.filter((_, idx) => idx !== i) })}>Remove stop</Button>
            )}
          </fieldset>
        ))}
        {form.orderType === 'delivery' && (
          <>
            {submitted && errors.alloc && <p role="alert" className="field__error">{errors.alloc}</p>}
            <Button type="button" variant="quiet" small onClick={() => patch({ stops: [...form.stops, emptyStop()] })}>Add another stop</Button>
            <MoneyField label="Delivery fee" disabled={restricted} value={form.deliveryFee} error={show('deliveryFee')} onChange={(e) => patch({ deliveryFee: e.target.value })} />
          </>
        )}
      </Card>

      <Card>
        <h2>Items</h2>
        {restricted && <p className="muted">Items can't be changed once preparation has started.</p>}
        {products.isLoading && <p className="muted">Loading products…</p>}
        {form.items.map((it, i) => (
          <div key={i} className="item-row">
            <SelectField label="Product" disabled={restricted} value={it.productId}
              onChange={(e) => patch({ items: form.items.map((x, idx) => (idx === i ? { ...x, productId: e.target.value } : x)) })}>
              <option value="">Choose…</option>
              {active.map((p) => <option key={p.id} value={p.id}>{p.name} · {formatMoney(p.price)}</option>)}
            </SelectField>
            <TextField label="Quantity" type="number" inputMode="numeric" min={1} disabled={restricted} value={it.quantity}
              onChange={(e) => patch({ items: form.items.map((x, idx) => (idx === i ? { ...x, quantity: Number(e.target.value) } : x)) })} />
            {!restricted && <Button type="button" variant="ghost" small onClick={() => patch({ items: form.items.filter((_, idx) => idx !== i) })}>Remove</Button>}
          </div>
        ))}
        {submitted && errors.items && <p role="alert" className="field__error">{errors.items}</p>}
        {!restricted && <Button type="button" variant="quiet" small onClick={() => patch({ items: [...form.items, { productId: '', quantity: 1 }] })}>Add item</Button>}
      </Card>

      <Card>
        <h2>{edit ? 'Discount and notes' : 'Payment and notes'}</h2>
        <MoneyField label="Discount" disabled={restricted} value={form.discount} error={show('discount')} onChange={(e) => patch({ discount: e.target.value })} />
        {edit && <p className="muted">Payments are recorded from the order page.</p>}
        {!edit && <SelectField label="Payment" value={form.payStatus} onChange={(e) => patch({ payStatus: e.target.value as OrderForm['payStatus'], payMethod: '' })}>
          <option value="unpaid">Not paid yet</option>
          <option value="paid">Paid</option>
        </SelectField>}
        {!edit && form.payStatus === 'paid' && (
          <SelectField label="Method" value={form.payMethod} error={show('payMethod')} onChange={(e) => patch({ payMethod: e.target.value })}>
            <option value="">Choose…</option>
            {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </SelectField>
        )}
        <TextAreaField label="Notes (optional)" value={form.notes} onChange={(e) => patch({ notes: e.target.value })} />
      </Card>

      <Card>
        <h2>Review</h2>
        <p>Items: {formatMoney(totals.subtotal)}</p>
        {totals.fee > 0 && <p>Delivery fee: {formatMoney(totals.fee)}</p>}
        {totals.discount > 0 && <p>Discount: -{formatMoney(totals.discount)}</p>}
        <p><strong>Total: {formatMoney(totals.total)}</strong></p>
        {serverError && <p role="alert" className="field__error">{serverError}</p>}
        <div className="dialog__actions">
          <Button type="button" variant="ghost" onClick={() => navigate(edit ? `/orders/${edit.orderId}` : '/orders')}>Cancel</Button>
          <Button type="submit" disabled={create.isPending || update.isPending}>{edit ? 'Save changes' : 'Save order'}</Button>
        </div>
      </Card>
    </form>
  )
}
