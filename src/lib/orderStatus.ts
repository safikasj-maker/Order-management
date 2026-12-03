// Status flow, mirrored from the database function change_order_status (which is the real gatekeeper).
import type { Enums } from '../types/database'

export type OrderStatus = Enums<'order_status'>
export type OrderType = Enums<'order_type'>

const CHAINS: Record<OrderType, OrderStatus[]> = {
  pickup: ['new', 'confirmed', 'preparing', 'ready', 'picked_up', 'completed'],
  delivery: ['new', 'confirmed', 'preparing', 'ready', 'out_for_delivery', 'completed'],
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  new: 'New', confirmed: 'Confirmed', preparing: 'Preparing', ready: 'Ready',
  out_for_delivery: 'Out for delivery', picked_up: 'Picked up', completed: 'Completed', cancelled: 'Cancelled',
}

/** The only forward step offered, or null when the order is finished or cancelled. */
export function nextStatus(type: OrderType, status: OrderStatus): OrderStatus | null {
  const chain = CHAINS[type]; const i = chain.indexOf(status)
  return i >= 0 && i < chain.length - 1 ? chain[i + 1] : null
}

/** One step back (needs a reason). Not offered for new, completed or cancelled orders. */
export function previousStatus(type: OrderType, status: OrderStatus): OrderStatus | null {
  const chain = CHAINS[type]; const i = chain.indexOf(status)
  return i > 0 && status !== 'completed' ? chain[i - 1] : null
}

/** Button text for a forward step. */
export const ACTION_LABEL: Record<OrderStatus, string> = {
  new: 'New', confirmed: 'Confirm order', preparing: 'Start preparing', ready: 'Mark ready',
  out_for_delivery: 'Out for delivery', picked_up: 'Mark picked up', completed: 'Complete order', cancelled: 'Cancel',
}

export type ReorderLine = {
  productId: string; name: string; quantity: number
  oldPrice: number; currentPrice: number | null; inactive: boolean; priceChanged: boolean
}

/** Compare a past order's lines with today's products so the person can review before re-ordering. */
export function reorderPreview(
  lines: { product_id: string; product_name: string; unit_price: number; quantity: number }[],
  products: { id: string; name: string; price: number; active: boolean }[],
): ReorderLine[] {
  const byId = new Map(products.map((p) => [p.id, p]))
  return lines.map((l) => {
    const p = byId.get(l.product_id)
    const inactive = !p || !p.active
    return {
      productId: l.product_id, name: p?.name ?? l.product_name, quantity: l.quantity,
      oldPrice: Number(l.unit_price), currentPrice: p ? Number(p.price) : null,
      inactive, priceChanged: !inactive && Number(p!.price) !== Number(l.unit_price),
    }
  })
}
