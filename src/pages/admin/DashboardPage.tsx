import { Link } from 'react-router'
import { useDashboard, type Dashboard } from '../../api/reports'
import { QueryState } from '../../components/QueryState'
import { formatDate, formatMoney } from '../../lib/format'

type Tile = { label: string; value: string | number; note: string; to: string; alert?: boolean }

/** The tiles, in the order staff care about them. Exported for the test. */
export function tiles(d: Dashboard): Tile[] {
  return [
    { label: 'Orders due today', value: d.due_today, note: 'To make, deliver or collect today', to: '/orders' },
    { label: 'Entered today', value: d.orders_today, note: `${formatMoney(d.sales_today)} in sales, by order date`, to: '/reports?tab=sales&range=today' },
    { label: 'Unpaid orders', value: d.unpaid_count, note: `${formatMoney(d.unpaid_amount)} still owed`, to: '/reports?tab=unpaid' },
    { label: 'Failed deliveries', value: d.failed_stops, note: d.failed_stops > 0 ? 'Need to be reassigned' : 'None waiting', to: '/deliveries?status=failed', alert: d.failed_stops > 0 },
  ]
}

export default function DashboardPage() {
  const q = useDashboard()
  return (
    <>
      <div className="page-head">
        <h1>Dashboard</h1>
        <Link to="/orders/new" className="fd-btn">New order</Link>
      </div>
      <QueryState query={q}>
        {(d) => (
          <>
            <p className="muted">{formatDate(d.today)}</p>
            <div className="tiles">
              {tiles(d).map((t) => (
                <Link key={t.label} to={t.to} className={`fd-card tile${t.alert ? ' tile--alert' : ''}`}>
                  <span className="tile__label">{t.label}</span>
                  <span className="tile__value">{t.value}</span>
                  <span className="tile__note">{t.note}</span>
                </Link>
              ))}
            </div>
          </>
        )}
      </QueryState>
    </>
  )
}
