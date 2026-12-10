import { Link, useParams } from 'react-router'
import { logoUrl, useBusiness, type Business } from '../api/business'
import { useOrder } from '../api/orders'
import { QueryState } from '../components/QueryState'
import { Button } from '../components/ui'
import { formatDate, formatDateTime, formatMoney, formatPhone } from '../lib/format'
import { buildInvoice, buildSlips, type Invoice, type Slip } from '../lib/print'

function Toolbar({ orderId, what }: { orderId: string; what: string }) {
  return (
    <div className="no-print print-bar">
      <Link to={`/orders/${orderId}`} className="fd-btn fd-btn--ghost">Back to order</Link>
      <Button onClick={() => window.print()}>Print {what}</Button>
      <span className="muted">To save a PDF, choose "Save as PDF" as the printer.</span>
    </div>
  )
}

function Letterhead({ b }: { b: Business }) {
  const logo = logoUrl(b.logo_path)
  return (
    <div className="sheet__head">
      {logo && <img src={logo} alt="" className="letterhead__logo" />}
      <div>
        {b.name && <strong className="sheet__biz">{b.name}</strong>}
        {b.address && <div>{b.address}</div>}
        {b.phone && <div>{b.phone}</div>}
      </div>
    </div>
  )
}

const Watermark = () => <div className="watermark" aria-hidden="true">CANCELLED</div>

function SlipSheet({ s }: { s: Slip }) {
  return (
    <section className="sheet">
      {s.cancelled && <Watermark />}
      <h1 className="sheet__title">Order #{s.orderNo}</h1>
      <p className="sheet__kind">{s.heading}</p>
      <p><strong>Due:</strong> {formatDateTime(s.dueAt)}{s.window ? ` · window ${s.window}` : ''}</p>
      <p><strong>Customer:</strong> {s.customerName}{s.customerPhone ? ` · ${formatPhone(s.customerPhone)}` : ''}</p>
      {s.address && <p><strong>Deliver to:</strong> {s.address}</p>}
      {(s.contactName || s.contactPhone) && <p><strong>Contact:</strong> {[s.contactName, s.contactPhone && formatPhone(s.contactPhone)].filter(Boolean).join(' · ')}</p>}
      <table className="sheet__table">
        <thead><tr><th className="num">Qty</th><th>Item</th></tr></thead>
        <tbody>{s.lines.map((l, i) => <tr key={i}><td className="num sheet__qty">{l.quantity}</td><td>{l.name}</td></tr>)}</tbody>
      </table>
      {s.notes.length > 0 && <div className="sheet__notes"><strong>Notes</strong>{s.notes.map((n, i) => <div key={i}>{n}</div>)}</div>}
    </section>
  )
}

export function SlipPage() {
  const { id } = useParams()
  const detail = useOrder(id)
  const biz = useBusiness()
  return (
    <QueryState query={detail}>
      {({ order, items, stops, customer }) => {
        const slips = buildSlips(order, items, stops, customer)
        return (
          <>
            <Toolbar orderId={order.id} what={slips.length > 1 ? `${slips.length} slips` : 'slip'} />
            {slips.map((s, i) => <SlipSheet key={i} s={s} />)}
            {biz.isError && <p className="no-print field__error">Business details could not be loaded.</p>}
          </>
        )
      }}
    </QueryState>
  )
}

function InvoiceSheet({ b, inv, customer, dueAt, createdAt }: { b: Business; inv: Invoice; customer: { name: string; phone: string; address: string | null } | null; dueAt: string | null; createdAt: string }) {
  return (
    <section className="sheet">
      {inv.cancelled && <Watermark />}
      <Letterhead b={b} />
      <h1 className="sheet__title">Invoice #{inv.number}</h1>
      <p>Date: {formatDate(createdAt)}{dueAt ? ` · Due: ${formatDateTime(dueAt)}` : ''}</p>
      <p><strong>Bill to:</strong> {customer?.name}{customer?.phone ? ` · ${formatPhone(customer.phone)}` : ''}{customer?.address ? <><br />{customer.address}</> : null}</p>
      <table className="sheet__table">
        <thead><tr><th>Item</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Amount</th></tr></thead>
        <tbody>
          {inv.lines.map((l, i) => <tr key={i}><td>{l.name}</td><td className="num">{l.quantity}</td><td className="num">{formatMoney(l.unitPrice)}</td><td className="num">{formatMoney(l.lineTotal)}</td></tr>)}
        </tbody>
      </table>
      <dl className="sheet__totals">
        {inv.deliveryFee > 0 && <><dt>Delivery fee</dt><dd>{formatMoney(inv.deliveryFee)}</dd></>}
        {inv.discount > 0 && <><dt>Discount</dt><dd>-{formatMoney(inv.discount)}</dd></>}
        <dt><strong>Total</strong></dt><dd><strong>{formatMoney(inv.total)}</strong></dd>
        <dt>Paid</dt><dd>{formatMoney(inv.paid)}</dd>
        {!inv.cancelled && <><dt><strong>Balance due</strong></dt><dd><strong>{formatMoney(inv.balance)}</strong></dd></>}
      </dl>
      <p className="sheet__status">{inv.status.toUpperCase()}</p>
      {b.footer_note && <p className="sheet__footer">{b.footer_note}</p>}
    </section>
  )
}

export function InvoicePage() {
  const { id } = useParams()
  const detail = useOrder(id)
  const biz = useBusiness()
  return (
    <QueryState query={biz}>
      {(b) => (
        <QueryState query={detail}>
          {({ order, items, payments, customer }) => (
            <>
              <Toolbar orderId={order.id} what="invoice" />
              <InvoiceSheet b={b} inv={buildInvoice(order, items, payments)} customer={customer} dueAt={order.due_at} createdAt={order.created_at} />
            </>
          )}
        </QueryState>
      )}
    </QueryState>
  )
}
