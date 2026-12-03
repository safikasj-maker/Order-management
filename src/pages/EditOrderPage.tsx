import { Link, Navigate, useParams } from 'react-router'
import { useOrder } from '../api/orders'
import { QueryState } from '../components/QueryState'
import { Card } from '../components/ui'
import { formFromOrder } from '../lib/orderMath'
import NewOrderPage from './NewOrderPage'

/** Loads a saved order and opens the order form on it. What can change depends on the order's status. */
export default function EditOrderPage() {
  const { id } = useParams()
  const detail = useOrder(id)
  return (
    <QueryState query={detail}>
      {({ order, items, stops }) => {
        if (!['new', 'confirmed', 'preparing', 'ready'].includes(order.status)) {
          return (
            <Card>
              <h1>Order #{order.order_no}</h1>
              <p className="muted">This order can no longer be edited. You can still record a payment from its page.</p>
              <Link to={`/orders/${order.id}`} className="fd-btn fd-btn--quiet">Back to the order</Link>
            </Card>
          )
        }
        if (!id) return <Navigate to="/orders" replace />
        return (
          <NewOrderPage key={order.updated_at} edit={{
            orderId: order.id, orderNo: order.order_no, initial: formFromOrder(order, items, stops),
            restricted: order.status === 'preparing' || order.status === 'ready',
            existingProductIds: items.map((i) => i.product_id),
            assignedStops: stops.filter((s) => s.driver_id).length,
          }} />
        )
      }}
    </QueryState>
  )
}
