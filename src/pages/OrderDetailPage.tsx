import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useCancelOrder, useChangeStatus, useOrder, useRecordPayment } from '../api/orders'
import { useProducts } from '../api/products'
import { errorMessage } from '../api/errors'
import { FormDialog } from '../components/FormDialog'
import { QueryState } from '../components/QueryState'
import { MoneyField, SelectField, TextAreaField } from '../components/forms'
import { useToast } from '../components/Toast'
import { Badge, Button, Card } from '../components/ui'
import { formatDateTime, formatMoney, formatPhone, parseMoney, PAYMENT_METHODS, paymentMethodLabel } from '../lib/format'
import { progressLabel, STOP_STATUS_LABEL } from '../lib/deliveries'
import { TRIGGER_LABEL, type Trigger } from '../lib/messages'
import OrderMessages from './OrderMessages'
import { ACTION_LABEL, nextStatus, previousStatus, reorderPreview, STATUS_LABEL } from '../lib/orderStatus'
import { t } from '../i18n'

type StopDetails = { stop_seq?: number; driver_name?: string; override?: boolean }
function stopEventText(type: string, d: StopDetails | null): string {
  const n = d?.stop_seq ? `stop ${d.stop_seq}` : 'a stop'
  switch (type) {
    case 'stop_assigned': return `assigned ${n} to ${d?.driver_name || 'a driver'}${d?.override ? ' (overlapping time, overridden)' : ''}`
    case 'stop_reassigned': return `reassigned ${n} to ${d?.driver_name || 'a driver'}${d?.override ? ' (overlapping time, overridden)' : ''}`
    case 'stop_unassigned': return `unassigned ${n}`
    case 'stop_started': return `started ${n}`
    case 'stop_delivered': return `delivered ${n}`
    case 'stop_failed': return `could not deliver ${n}`
    default: return type.replaceAll('_', ' ')
  }
}

const CANCEL_REASONS = ['Customer cancelled', 'Unable to fulfil', 'Unable to deliver', 'Duplicate order', 'Other']

export default function OrderDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const detail = useOrder(id)
  const products = useProducts()
  const change = useChangeStatus()
  const [backing, setBacking] = useState(false)
  const [reason, setReason] = useState('')
  const [reordering, setReordering] = useState(false)
  const pay = useRecordPayment()
  const cancel = useCancelOrder()
  const [paying, setPaying] = useState(false)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [preset, setPreset] = useState('')
  const [cancelNote, setCancelNote] = useState('')
  const [manual, setManual] = useState(false)
  const [manualReason, setManualReason] = useState('')

  async function doPay(orderId: string) {
    try {
      await pay.mutateAsync({ orderId, amount: parseMoney(amount)!, method })
      toast.success('Payment recorded')
      setPaying(false)
    } catch (e) { toast.error(errorMessage(e)) }
  }

  async function doCancel(orderId: string) {
    const reason = [preset, cancelNote.trim()].filter(Boolean).join(' — ')
    try {
      await cancel.mutateAsync({ orderId, reason })
      toast.success('Order cancelled')
      setCancelling(false); setPreset(''); setCancelNote('')
    } catch (e) { toast.error(errorMessage(e)) }
  }

  async function go(status: Parameters<typeof change.mutateAsync>[0]['status'], why?: string) {
    try {
      await change.mutateAsync({ orderId: id!, status, reason: why })
      toast.success(`Order is now ${STATUS_LABEL[status].toLowerCase()}`)
      setBacking(false); setReason('')
    } catch (e) { toast.error(errorMessage(e)) }
  }

  return (
    <QueryState query={detail}>
      {({ order, items, stops, payments, events }) => {
        const next = nextStatus(order.order_type, order.status)
        const stopDriven = order.order_type === 'delivery' && stops.length > 0 && next !== null && (next === 'out_for_delivery' || next === 'completed')
        const prev = previousStatus(order.order_type, order.status)
        const paid = payments.reduce((s, p) => s + Number(p.amount), 0)
        const balance = Number(order.total) - paid
        const editable = ['new', 'confirmed', 'preparing', 'ready'].includes(order.status)
        const canCancel = !['completed', 'cancelled'].includes(order.status)
        const canPay = order.status !== 'cancelled' && balance > 0
        const preview = reorderPreview(items, products.data ?? [])
        const cust = order.customers as { id: string; name: string; phone: string; address: string | null } | null
        const itemName = (itemId: string) => items.find((i) => i.id === itemId)?.product_name ?? 'Item'
        return (
          <>
            <div className="page-head">
              <h1>Order #{order.order_no} <Badge>{STATUS_LABEL[order.status]}</Badge></h1>
              <Link to="/orders" className="fd-btn fd-btn--ghost">Back to orders</Link>
            </div>

            <Card>
              <h2>Status</h2>
              <div className="dialog__actions" style={{ justifyContent: 'flex-start' }}>
                {next && !stopDriven && <Button disabled={change.isPending} onClick={() => go(next)}>{ACTION_LABEL[next]}</Button>}
                {next && stopDriven && (
                  <>
                    <span>Drivers update this order as they deliver. <strong>{progressLabel(stops)}</strong>.</span>
                    <Button variant="ghost" onClick={() => setManual(true)}>Move to {STATUS_LABEL[next].toLowerCase()} by hand…</Button>
                  </>
                )}
                {prev && <Button variant="ghost" onClick={() => setBacking(true)}>Move back to {STATUS_LABEL[prev].toLowerCase()}…</Button>}
                {editable && <Link to={`/orders/${order.id}/edit`} className="fd-btn fd-btn--quiet">Edit order</Link>}
                <Link to={`/orders/${order.id}/slip`} className="fd-btn fd-btn--ghost">Print slip</Link>
                <Link to={`/orders/${order.id}/invoice`} className="fd-btn fd-btn--ghost">Print invoice</Link>
                <Button variant="quiet" onClick={() => setReordering(true)}>Reorder</Button>
                {canCancel && <Button variant="ghost" onClick={() => setCancelling(true)}>Cancel order</Button>}
                {!next && <span className="muted">No further steps.</span>}
                {order.order_type === 'delivery' && stops.length > 0 && <Link to="/deliveries" className="fd-btn fd-btn--ghost">Deliveries board</Link>}
              </div>
            </Card>

            <Card>
              <h2>Customer and delivery</h2>
              {order.order_type === 'delivery' && stops.length > 1 && <p className="muted">{progressLabel(stops)}</p>}
              <p><strong>{cust?.name}</strong> · {formatPhone(cust?.phone)}</p>
              <p>{order.order_type === 'delivery' ? 'Delivery' : 'Pickup'} · due {formatDateTime(order.due_at)}</p>
              {order.notes && <p>Notes: {order.notes}</p>}
              {stops.map((s) => (
                <p key={s.id}>
                  <strong>Stop {s.seq}:</strong> {s.address}
                  {s.contact_name ? ` · ${s.contact_name}` : ''}{s.contact_phone ? ` ${formatPhone(s.contact_phone)}` : ''}
                  {' '}<Badge>{STOP_STATUS_LABEL[s.status]}</Badge>{s.profiles?.name ? <> · driver {s.profiles.name}</> : null}{s.status === 'failed' && s.failure_reason ? <> · <span className="field__error">{s.failure_reason}</span></> : null}{s.delivered_at ? <> · {formatDateTime(s.delivered_at)}</> : null}
                  <br /><span className="muted">{(s.stop_items as { quantity: number; order_item_id: string }[]).map((si) => `${si.quantity} × ${itemName(si.order_item_id)}`).join(', ')}</span>
                </p>
              ))}
            </Card>

            <Card>
              <h2>Items</h2>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Line</th></tr></thead>
                  <tbody>
                    {items.map((i) => (
                      <tr key={i.id}><td>{i.product_name}</td><td>{i.quantity}</td><td>{formatMoney(i.unit_price)}</td><td>{formatMoney(i.line_total)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {Number(order.delivery_fee) > 0 && <p>Delivery fee: {formatMoney(order.delivery_fee)}</p>}
              {Number(order.discount) > 0 && <p>Discount: -{formatMoney(order.discount)}</p>}
              <p><strong>Total: {formatMoney(order.total)}</strong></p>
            </Card>

            <Card>
              <h2>Payment</h2>
              <p>{order.payment_status === 'paid' ? 'Paid' : 'Not paid yet'}{order.payment_method ? ` · ${paymentMethodLabel(order.payment_method)}` : ''}</p>
              {payments.map((p) => <p key={p.id} className="muted">{formatMoney(p.amount)} {paymentMethodLabel(p.method)} · {formatDateTime(p.received_at)}</p>)}
              {payments.length > 0 && <p className="muted">Received so far: {formatMoney(paid)}</p>}
              {balance > 0 && order.status !== 'cancelled' && <p>Balance due: <strong>{formatMoney(balance)}</strong></p>}
              {order.refund_needed && <p><Badge>Refund needed</Badge> {formatMoney(paid)} was received before this order was cancelled.</p>}
              {canPay && <Button onClick={() => { setAmount(String(balance)); setMethod(''); setPaying(true) }}>Record payment</Button>}
            </Card>

            <OrderMessages order={order} items={items} stops={stops} payments={payments} customer={cust} events={events} />

            <Card>
              <h2>History</h2>
              <ul className="history">
                {events.map((e) => (
                  <li key={e.id}>
                    <span className="muted">{formatDateTime(e.created_at)}</span>{' '}
                    {(e.profiles as { name: string } | null)?.name || 'System'}:{' '}
                    {e.event_type === 'created' ? 'created the order'
                      : e.event_type === 'edited' ? 'edited the order'
                      : e.event_type === 'cancelled' ? 'cancelled the order'
                      : e.event_type.startsWith('message_') ? `${e.event_type === 'message_sent' ? 'marked as sent' : 'skipped'}: ${TRIGGER_LABEL[(e.details as { trigger?: Trigger } | null)?.trigger ?? 'confirmed'].toLowerCase()} message`
                      : e.event_type.startsWith('stop_') ? stopEventText(e.event_type, e.details as StopDetails | null)
                      : e.event_type === 'payment_recorded' ? `recorded a payment of ${formatMoney((e.details as { amount?: number } | null)?.amount)} (${paymentMethodLabel((e.details as { method?: string } | null)?.method)})`
                      : e.event_type === 'status_changed' ? `${STATUS_LABEL[e.from_status!]} → ${STATUS_LABEL[e.to_status!]}`
                      : e.event_type.replaceAll('_', ' ')}
                    {e.reason ? ` — ${e.reason}` : ''}
                  </li>
                ))}
              </ul>
            </Card>

            <FormDialog open={backing} title="Move order back" onClose={() => setBacking(false)}>
              <p>Moving back to <strong>{prev ? STATUS_LABEL[prev] : ''}</strong>. Say why so the history shows it.</p>
              <TextAreaField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
              <div className="dialog__actions">
                <Button variant="ghost" onClick={() => setBacking(false)}>{t('common.cancel')}</Button>
                <Button disabled={!reason.trim() || change.isPending} onClick={() => prev && go(prev, reason)}>{t('common.confirm')}</Button>
              </div>
            </FormDialog>

            <FormDialog open={manual} title="Move this order by hand" onClose={() => setManual(false)}>
              <p>The drivers normally move this order along as they deliver. Moving it yourself is recorded with your reason.</p>
              <TextAreaField label="Reason" value={manualReason} onChange={(e) => setManualReason(e.target.value)} />
              <div className="dialog__actions">
                <Button variant="ghost" onClick={() => setManual(false)}>{t('common.cancel')}</Button>
                <Button disabled={!manualReason.trim() || change.isPending || !next} onClick={async () => { if (next) { await go(next, manualReason); setManual(false); setManualReason('') } }}>{t('common.confirm')}</Button>
              </div>
            </FormDialog>

            <FormDialog open={paying} title="Record payment" onClose={() => setPaying(false)}>
              <p>Balance due: <strong>{formatMoney(balance)}</strong></p>
              <MoneyField label="Amount received" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <SelectField label="Method" value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="">Choose…</option>
                {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </SelectField>
              <div className="dialog__actions">
                <Button variant="ghost" onClick={() => setPaying(false)}>{t('common.cancel')}</Button>
                <Button disabled={!method || !(parseMoney(amount) && parseMoney(amount)! > 0) || pay.isPending} onClick={() => doPay(order.id)}>Record payment</Button>
              </div>
            </FormDialog>

            <FormDialog open={cancelling} title="Cancel this order?" onClose={() => setCancelling(false)}>
              {order.status === 'out_for_delivery' && <p role="alert" className="alert-danger">The driver is on the way with this order. Let them know before cancelling.</p>}
              {paid > 0 && <p>{formatMoney(paid)} has been received. The order will be flagged "refund needed".</p>}
              {stops.length > 0 && <p className="muted">Its delivery stops will be unassigned.</p>}
              <SelectField label="Reason" value={preset} onChange={(e) => setPreset(e.target.value)}>
                <option value="">Choose…</option>
                {CANCEL_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </SelectField>
              <TextAreaField label={preset === 'Other' ? 'Details (required)' : 'Details (optional)'} value={cancelNote} onChange={(e) => setCancelNote(e.target.value)} />
              <div className="dialog__actions">
                <Button variant="ghost" onClick={() => setCancelling(false)}>Keep order</Button>
                <Button disabled={!preset || (preset === 'Other' && !cancelNote.trim()) || cancel.isPending} onClick={() => doCancel(order.id)}>Cancel order</Button>
              </div>
            </FormDialog>

            <FormDialog open={reordering} title="Reorder" onClose={() => setReordering(false)}>
              <p>These items will be copied into a new order for {cust?.name}. Review before saving.</p>
              <ul>
                {preview.map((l) => (
                  <li key={l.productId}>
                    {l.quantity} × {l.name}
                    {l.inactive && <> — <strong>no longer available, will be left out</strong></>}
                    {l.priceChanged && <> — <strong>price changed: {formatMoney(l.oldPrice)} → {formatMoney(l.currentPrice)}</strong></>}
                  </li>
                ))}
              </ul>
              <div className="dialog__actions">
                <Button variant="ghost" onClick={() => setReordering(false)}>{t('common.cancel')}</Button>
                <Button disabled={products.isLoading} onClick={() => navigate('/orders/new', { state: { reorder: {
                  customer: cust, orderType: order.order_type,
                  items: preview.filter((l) => !l.inactive).map((l) => ({ productId: l.productId, quantity: l.quantity })),
                  notice: preview.filter((l) => l.inactive || l.priceChanged).map((l) =>
                    l.inactive ? `${l.name} is no longer available and was left out.`
                      : `${l.name} price changed from ${formatMoney(l.oldPrice)} to ${formatMoney(l.currentPrice)}.`),
                } } })}>Continue</Button>
              </div>
            </FormDialog>
          </>
        )
      }}
    </QueryState>
  )
}
