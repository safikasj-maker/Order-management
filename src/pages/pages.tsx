import { Link } from 'react-router'
import { Badge, Card } from '../components/ui'

const Page = ({ title, note }: { title: string; note: string }) => (
  <>
    <h1>{title}</h1>
    <p className="muted">{note}</p>
    <Card><Badge>Placeholder</Badge><p style={{ marginTop: 12 }}>Built in a later task.</p></Card>
  </>
)

export const AdminDashboard = () => <Page title="Dashboard" note="Admin landing: today's orders, unpaid count." />
export const OrdersToday = () => (
  <>
    <div className="page-head"><h1>Today's orders</h1><Link to="/orders/new" className="fd-btn">New order</Link></div>
    <Page title="Order list" note="The order list arrives in the next step." />
  </>
)
export const MyDeliveries = () => <Page title="My Deliveries" note="Driver landing." />

/** Shown inside the app layout when a signed-in user opens a page their role can't use. */
export const NoAccess = () => (
  <Card>
    <h1>No access</h1>
    <p className="muted">Your role can't open this page.</p>
    <Link to="/" className="fd-btn fd-btn--quiet">Go to my page</Link>
  </Card>
)
