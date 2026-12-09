import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { UseQueryResult } from '@tanstack/react-query'
import { useBestSellers, useCustomerReport, useSalesReport, useUnpaidReport, type CustomerRow, type SalesRow, type SellerRow, type UnpaidRow } from '../../api/reports'
import { SelectField, TextField } from '../../components/forms'
import { QueryState } from '../../components/QueryState'
import { useToast } from '../../components/Toast'
import { Badge, Button, Card } from '../../components/ui'
import { formatDate, formatMoney, formatPhone, roundMoney } from '../../lib/format'
import { STATUS_LABEL } from '../../lib/orderStatus'
import {
  businessToday, defaultBucket, downloadCsv, downloadXlsx, periodLabel, presetRange, rangeProblem,
  type Bucket, type Column, type Preset, type Range,
} from '../../lib/reports'

const TABS = [
  { id: 'sales', label: 'Sales' },
  { id: 'sellers', label: 'Best sellers' },
  { id: 'customers', label: 'Customers' },
  { id: 'unpaid', label: 'Unpaid' },
] as const
type Tab = (typeof TABS)[number]['id']

const PRESETS: { id: Preset; label: string }[] = [
  { id: 'today', label: 'Today' }, { id: 'week', label: 'This week' }, { id: 'month', label: 'This month' }, { id: 'custom', label: 'Custom' },
]

const phone = (p: string) => formatPhone(p).replace(/^\+/, '') // a leading + reads as a formula in CSV

const salesColumns: Column<SalesRow>[] = [
  { header: 'Period starting', kind: 'date', value: (r) => r.period },
  { header: 'Orders', kind: 'int', value: (r) => r.orders },
  { header: 'Sales (RM)', kind: 'money', value: (r) => r.sales },
  { header: 'Collected (RM)', kind: 'money', value: (r) => r.collected },
  { header: 'Outstanding (RM)', kind: 'money', value: (r) => r.outstanding },
]
const sellerColumns: Column<SellerRow>[] = [
  { header: 'Item', kind: 'text', value: (r) => r.product_name },
  { header: 'Quantity', kind: 'int', value: (r) => r.quantity },
  { header: 'Item value (RM)', kind: 'money', value: (r) => r.item_value },
]
const customerColumns: Column<CustomerRow>[] = [
  { header: 'Customer', kind: 'text', value: (r) => r.name },
  { header: 'Phone', kind: 'text', value: (r) => phone(r.phone) },
  { header: 'Orders in range', kind: 'int', value: (r) => r.orders },
  { header: 'Spend in range (RM)', kind: 'money', value: (r) => r.spend },
  { header: 'Orders ever', kind: 'int', value: (r) => r.all_time_orders },
  { header: 'Repeat buyer', kind: 'text', value: (r) => (r.is_repeat ? 'Yes' : 'No') },
  { header: 'Last order', kind: 'date', value: (r) => r.last_order },
]
const unpaidColumns: Column<UnpaidRow>[] = [
  { header: 'Order', kind: 'int', value: (r) => r.order_no },
  { header: 'Customer', kind: 'text', value: (r) => r.customer_name },
  { header: 'Phone', kind: 'text', value: (r) => phone(r.customer_phone) },
  { header: 'Order date', kind: 'date', value: (r) => r.order_date },
  { header: 'Age (days)', kind: 'int', value: (r) => r.age_days },
  { header: 'Status', kind: 'text', value: (r) => STATUS_LABEL[r.status] },
  { header: 'Total (RM)', kind: 'money', value: (r) => r.total },
  { header: 'Paid (RM)', kind: 'money', value: (r) => r.paid },
  { header: 'Balance (RM)', kind: 'money', value: (r) => r.balance },
]

const sum = <T,>(rows: T[], pick: (r: T) => number) => roundMoney(rows.reduce((t, r) => t + Number(pick(r)), 0))

function Stats({ items }: { items: [string, string | number][] }) {
  return (
    <dl className="stats">
      {items.map(([label, value]) => <div key={label} className="fd-card stats__item"><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  )
}

function ExportButtons<T>({ name, columns, rows }: { name: string; columns: Column<T>[]; rows: T[] }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  async function excel() {
    setBusy(true)
    try { await downloadXlsx(name, columns, rows) }
    catch { toast.error('Could not create the Excel file. Try CSV, or reload the page.') }
    finally { setBusy(false) }
  }
  return (
    <div className="export">
      <Button variant="ghost" small onClick={() => downloadCsv(name, columns, rows)}>Export CSV</Button>
      <Button variant="ghost" small disabled={busy} onClick={excel}>{busy ? 'Preparing…' : 'Export Excel'}</Button>
    </div>
  )
}

function Report<T>({ query, empty, children }: { query: UseQueryResult<T[]>; empty: string; children: (rows: T[]) => ReactNode }) {
  return <QueryState query={query} isEmpty={(d) => d.length === 0} emptyText={empty}>{children}</QueryState>
}

function SalesChart({ rows, bucket }: { rows: SalesRow[]; bucket: Bucket }) {
  const max = Math.max(...rows.map((r) => Number(r.sales)))
  const every = Math.ceil(rows.length / 8) // label at most about 8 bars
  return (
    <Card>
      <p className="muted chart__max">Highest: {formatMoney(max)}</p>
      <div className="chart" role="img" aria-label={`Sales by ${bucket}. The figures are in the table below.`}>
        {rows.map((r, i) => (
          <div key={r.period} className="chart__col" title={`${periodLabel(r.period, bucket)}: ${formatMoney(r.sales)}, ${r.orders} orders`}>
            <div className="chart__track">
              <div className="chart__bar" style={{ height: `${max > 0 ? (Number(r.sales) / max) * 100 : 0}%` }} />
            </div>
            <span className="chart__label">{i % every === 0 ? periodLabel(r.period, bucket) : ''}</span>
          </div>
        ))}
      </div>
    </Card>
  )
}

function Sales({ range, bucket }: { range: Range; bucket: Bucket }) {
  const q = useSalesReport(range, bucket, true)
  return (
    <QueryState query={q} isEmpty={(d) => d.every((r) => Number(r.orders) === 0)} emptyText="No sales in this date range.">
      {(rows) => (
        <>
          <Stats items={[
            ['Sales', formatMoney(sum(rows, (r) => r.sales))],
            ['Orders', sum(rows, (r) => r.orders)],
            ['Collected', formatMoney(sum(rows, (r) => r.collected))],
            ['Outstanding', formatMoney(sum(rows, (r) => r.outstanding))],
          ]} />
          <SalesChart rows={rows} bucket={bucket} />
          <ExportButtons name={`sales_${range.from}_to_${range.to}_by_${bucket}`} columns={salesColumns} rows={rows} />
          <div className="fd-card table-wrap">
            <table className="table">
              <thead><tr><th>{bucket === 'day' ? 'Day' : bucket === 'week' ? 'Week from' : 'Month'}</th><th className="num">Orders</th><th className="num">Sales</th><th className="num">Collected</th><th className="num">Outstanding</th></tr></thead>
              <tbody>
                {rows.filter((r) => Number(r.orders) > 0).map((r) => (
                  <tr key={r.period}>
                    <td>{periodLabel(r.period, bucket)}</td><td className="num">{r.orders}</td><td className="num">{formatMoney(r.sales)}</td>
                    <td className="num">{formatMoney(r.collected)}</td><td className="num">{formatMoney(r.outstanding)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </QueryState>
  )
}

function BestSellers({ range }: { range: Range }) {
  const q = useBestSellers(range, true)
  return (
    <Report query={q} empty="Nothing was ordered in this date range.">
      {(rows) => (
        <>
          <p className="muted">Item value uses the price saved on each order. Delivery fees and discounts are not included, so this will not match the sales total.</p>
          <ExportButtons name={`best-sellers_${range.from}_to_${range.to}`} columns={sellerColumns} rows={rows} />
          <div className="fd-card table-wrap">
            <table className="table">
              <thead><tr><th>Item</th><th className="num">Quantity</th><th className="num">Item value</th></tr></thead>
              <tbody>
                {rows.map((r) => <tr key={r.product_id}><td>{r.product_name}</td><td className="num">{r.quantity}</td><td className="num">{formatMoney(r.item_value)}</td></tr>)}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Report>
  )
}

function Customers({ range }: { range: Range }) {
  const q = useCustomerReport(range, true)
  const [repeatOnly, setRepeatOnly] = useState(false)
  return (
    <Report query={q} empty="No customers ordered in this date range.">
      {(all) => {
        const rows = repeatOnly ? all.filter((r) => r.is_repeat) : all
        return (
          <>
            <Stats items={[['Customers', all.length], ['Repeat buyers', all.filter((r) => r.is_repeat).length]]} />
            <label className="check"><input type="checkbox" checked={repeatOnly} onChange={(e) => setRepeatOnly(e.target.checked)} /> Repeat buyers only</label>
            <ExportButtons name={`customers_${range.from}_to_${range.to}`} columns={customerColumns} rows={rows} />
            <div className="fd-card table-wrap">
              <table className="table">
                <thead><tr><th>Customer</th><th>Phone</th><th className="num">Orders</th><th className="num">Spend</th><th>Last order</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.customer_id}>
                      <td>{r.name} {r.is_repeat && <Badge>Repeat</Badge>}</td><td>{formatPhone(r.phone)}</td>
                      <td className="num">{r.orders}</td><td className="num">{formatMoney(r.spend)}</td><td>{formatDate(r.last_order)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )
      }}
    </Report>
  )
}

function Unpaid({ range }: { range: Range | null }) {
  const q = useUnpaidReport(range, true)
  return (
    <Report query={q} empty={range ? 'No unpaid orders in this date range.' : 'No unpaid orders.'}>
      {(rows) => (
        <>
          <Stats items={[['Unpaid orders', rows.length], ['Amount owed', formatMoney(sum(rows, (r) => r.balance))]]} />
          <ExportButtons name={range ? `unpaid_${range.from}_to_${range.to}` : `unpaid_all_${businessToday()}`} columns={unpaidColumns} rows={rows} />
          <div className="fd-card table-wrap">
            <table className="table">
              <thead><tr><th>Order</th><th>Customer</th><th>Order date</th><th className="num">Age</th><th>Status</th><th className="num">Total</th><th className="num">Balance</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.order_id}>
                    <td><Link to={`/orders/${r.order_id}`}>#{r.order_no}</Link></td><td>{r.customer_name}</td><td>{formatDate(r.order_date)}</td>
                    <td className="num">{r.age_days} {r.age_days === 1 ? 'day' : 'days'}</td><td>{STATUS_LABEL[r.status]}</td>
                    <td className="num">{formatMoney(r.total)}</td><td className="num">{formatMoney(r.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Report>
  )
}

export default function ReportsPage() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = TABS.find((t) => t.id === params.get('tab'))?.id ?? 'sales'
  const today = businessToday()
  const [preset, setPreset] = useState<Preset>(params.get('range') === 'today' ? 'today' : 'month')
  const [custom, setCustom] = useState<Range>(() => presetRange('month', today))
  const [chosenBucket, setBucket] = useState<Bucket | ''>('')
  const [limitUnpaid, setLimitUnpaid] = useState(false)

  const range = preset === 'custom' ? custom : presetRange(preset, today)
  const showRange = tab !== 'unpaid' || limitUnpaid
  const problem = showRange ? rangeProblem(range) : null
  const bucket = chosenBucket || defaultBucket(range)

  return (
    <>
      <div className="page-head"><h1>Reports</h1></div>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <Button key={t.id} role="tab" aria-selected={tab === t.id} small variant={tab === t.id ? 'primary' : 'ghost'} onClick={() => setParams({ tab: t.id }, { replace: true })}>{t.label}</Button>
        ))}
      </div>

      {tab === 'unpaid' && (
        <label className="check"><input type="checkbox" checked={limitUnpaid} onChange={(e) => setLimitUnpaid(e.target.checked)} /> Only orders entered in a date range</label>
      )}
      {showRange && (
        <div className="filters">
          <SelectField label="Dates (by order date)" value={preset} onChange={(e) => {
            const next = e.target.value as Preset
            if (next === 'custom') setCustom(range)
            setPreset(next); setBucket('')
          }}>
            {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </SelectField>
          {preset === 'custom' && (
            <>
              <TextField label="From" type="date" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
              <TextField label="To" type="date" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
            </>
          )}
          {tab === 'sales' && (
            <SelectField label="Group by" value={bucket} onChange={(e) => setBucket(e.target.value as Bucket)}>
              <option value="day">Day</option><option value="week">Week</option><option value="month">Month</option>
            </SelectField>
          )}
        </div>
      )}

      {problem ? <p role="alert" className="field__error">{problem}</p> : (
        <>
          {tab === 'sales' && <Sales range={range} bucket={bucket} />}
          {tab === 'sellers' && <BestSellers range={range} />}
          {tab === 'customers' && <Customers range={range} />}
          {tab === 'unpaid' && <Unpaid range={limitUnpaid ? range : null} />}
        </>
      )}
    </>
  )
}
