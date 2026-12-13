import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { PAGE_SIZE, todayLocal, useOrders, type OrderFilters } from '../api/orders'
import { QueryState } from '../components/QueryState'
import { SelectField, TextField } from '../components/forms'
import { Badge, Button } from '../components/ui'
import { formatDateTime, formatMoney, formatPhone } from '../lib/format'
import { STATUS_LABEL } from '../lib/orderStatus'

export default function OrdersPage() {
  const navigate = useNavigate()
  const today = todayLocal()
  const [f, setF] = useState<OrderFilters>({ from: today, to: today, status: '', type: '', payment: '', search: '', page: 0 })
  const orders = useOrders(f)
  const set = (p: Partial<OrderFilters>) => setF((x) => ({ ...x, ...p, page: 'page' in p ? p.page! : 0 }))
  const isToday = f.from === today && f.to === today

  return (
    <>
      <div className="page-head">
        <h1>{isToday ? "Today's orders" : 'Orders'}</h1>
        <Link to="/orders/new" className="fd-btn">New order</Link>
      </div>

      <div className="filters">
        <TextField label="Search" type="search" placeholder="Name, phone or order #" value={f.search} onChange={(e) => set({ search: e.target.value })} />
        <TextField label="Due from" type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} />
        <TextField label="Due to" type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} />
        <SelectField label="Status" value={f.status} onChange={(e) => set({ status: e.target.value as OrderFilters['status'] })}>
          <option value="">All</option>
          {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </SelectField>
        <SelectField label="Type" value={f.type} onChange={(e) => set({ type: e.target.value as OrderFilters['type'] })}>
          <option value="">All</option><option value="pickup">Pickup</option><option value="delivery">Delivery</option>
        </SelectField>
        <SelectField label="Payment" value={f.payment} onChange={(e) => set({ payment: e.target.value as OrderFilters['payment'] })}>
          <option value="">All</option><option value="unpaid">Unpaid</option><option value="paid">Paid</option>
        </SelectField>
      </div>
      <div style={{ marginBottom: 12 }}>
        <Button variant="ghost" small onClick={() => set({ from: today, to: today })}>Today</Button>
        <Button variant="ghost" small onClick={() => set({ from: '', to: '' })}>All dates</Button>
      </div>

      <QueryState query={orders} isEmpty={(d) => d.rows.length === 0} emptyText={isToday ? 'No orders due today.' : 'No orders match.'}
        emptyAction={<Link to="/orders/new" className="fd-btn">New order</Link>}>
        {(d) => (
          <>
            <div className="fd-card table-wrap">
              <table className="table table--stack">
                <thead><tr><th>#</th><th>Customer</th><th>Due</th><th>Type</th><th>Status</th><th>Payment</th><th>Total</th></tr></thead>
                <tbody>
                  {d.rows.map((o) => (
                    <tr key={o.id} className="clickable" tabIndex={0} onClick={() => navigate(`/orders/${o.id}`)}
                      onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/orders/${o.id}`) }}>
                      <td data-label="Order"><Link to={`/orders/${o.id}`} onClick={(e) => e.stopPropagation()}>#{o.order_no}</Link></td>
                      <td data-label="Customer">{o.customers?.name}<br /><span className="muted">{formatPhone(o.customers?.phone)}</span></td>
                      <td data-label="Due">{formatDateTime(o.due_at)}</td>
                      <td data-label="Type">{o.order_type === 'delivery' ? 'Delivery' : 'Pickup'}</td>
                      <td data-label="Status"><Badge>{STATUS_LABEL[o.status]}</Badge></td>
                      <td data-label="Payment">{o.payment_status === 'paid' ? 'Paid' : 'Unpaid'}</td>
                      <td data-label="Total">{formatMoney(o.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pager">
              <span className="muted">{d.count} order{d.count === 1 ? '' : 's'}</span>
              <Button variant="ghost" small disabled={f.page === 0} onClick={() => set({ page: f.page - 1 })}>Previous</Button>
              <Button variant="ghost" small disabled={(f.page + 1) * PAGE_SIZE >= d.count} onClick={() => set({ page: f.page + 1 })}>Next</Button>
            </div>
          </>
        )}
      </QueryState>
    </>
  )
}
