import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { Json } from '../types/database'
import { unwrap } from './client'
import type { buildPayload } from '../lib/orderMath'

export type CreatedOrder = { id: string; order_no: number; total: number }

/** Creates an order through the create_order database function (the only way orders are written). */
export function useCreateOrder() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload: ReturnType<typeof buildPayload>) =>
      unwrap(await supabase.rpc('create_order', { p_payload: payload as unknown as Json })) as unknown as CreatedOrder,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['orders'] })
      qc.invalidateQueries({ queryKey: ['customers'] })
    },
  })
}

// ───────────── reading orders (1C) ─────────────
import { useQuery } from '@tanstack/react-query'
import type { Enums, Tables } from '../types/database'

export type OrderFilters = {
  from: string; to: string // YYYY-MM-DD (local) on due date; empty = no limit
  status: '' | Enums<'order_status'>; type: '' | Enums<'order_type'>; payment: '' | Enums<'payment_status'>
  search: string; page: number
}
export const PAGE_SIZE = 25
export const todayLocal = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const startOfDay = (s: string) => new Date(`${s}T00:00:00`).toISOString()
const endOfDay = (s: string) => new Date(`${s}T23:59:59.999`).toISOString()

export type OrderRow = Tables<'orders'> & { customers: { name: string; phone: string } | null }

export function useOrders(f: OrderFilters) {
  return useQuery({
    queryKey: ['orders', 'list', f],
    queryFn: async () => {
      let q = supabase.from('orders').select('*, customers(name, phone)', { count: 'exact' })
        .order('due_at', { ascending: true }).order('order_no', { ascending: true })
        .range(f.page * PAGE_SIZE, f.page * PAGE_SIZE + PAGE_SIZE - 1)
      if (f.from) q = q.gte('due_at', startOfDay(f.from))
      if (f.to) q = q.lte('due_at', endOfDay(f.to))
      if (f.status) q = q.eq('status', f.status)
      if (f.type) q = q.eq('order_type', f.type)
      if (f.payment) q = q.eq('payment_status', f.payment)
      const s = f.search.trim()
      if (s) {
        const digits = s.replace(/\D/g, '')
        const safe = s.replace(/[%,()]/g, ' ')
        const cust = unwrap(await supabase.from('customers').select('id')
          .or(digits.length >= 3 ? `name.ilike.%${safe}%,phone.like.%${digits}%` : `name.ilike.%${safe}%`).limit(200))
        const ids = cust.map((c) => c.id)
        const parts: string[] = []
        if (ids.length) parts.push(`customer_id.in.(${ids.join(',')})`)
        if (/^#?\d{1,9}$/.test(s)) parts.push(`order_no.eq.${s.replace('#', '')}`)
        if (!parts.length) return { rows: [] as OrderRow[], count: 0 }
        q = q.or(parts.join(','))
      }
      const res = await q
      if (res.error) throw res.error
      return { rows: res.data as unknown as OrderRow[], count: res.count ?? 0 }
    },
  })
}

export function useOrder(id: string | undefined) {
  return useQuery({
    queryKey: ['orders', 'one', id],
    enabled: !!id,
    queryFn: async () => {
      const order = unwrap(await supabase.from('orders').select('*, customers(id, name, phone, address)').eq('id', id!).single()) as unknown as Tables<'orders'> & { customers: { id: string; name: string; phone: string; address: string | null } | null }
      const items = unwrap(await supabase.from('order_items').select('*').eq('order_id', id!).order('created_at'))
      const stops = unwrap(await supabase.from('order_stops').select('*, stop_items(quantity, order_item_id), profiles(name)').eq('order_id', id!).order('seq')) as unknown as (Tables<'order_stops'> & { stop_items: { quantity: number; order_item_id: string }[]; profiles: { name: string } | null })[]
      const payments = unwrap(await supabase.from('payments').select('*').eq('order_id', id!).order('received_at'))
      const events = unwrap(await supabase.from('order_events').select('*, profiles(name)').eq('order_id', id!).order('created_at')) as unknown as (Tables<'order_events'> & { profiles: { name: string } | null })[]
      return { order, items, stops, payments, events, customer: order.customers }
    },
  })
}

export function useCustomerOrders(customerId: string | undefined) {
  return useQuery({
    queryKey: ['orders', 'customer', customerId],
    enabled: !!customerId,
    queryFn: async () => unwrap(await supabase.from('orders').select('id, order_no, order_type, status, total, due_at')
      .eq('customer_id', customerId!).order('created_at', { ascending: false }).limit(50)),
  })
}

export function useChangeStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { orderId: string; status: Enums<'order_status'>; reason?: string }) => {
      const res = await supabase.rpc('change_order_status', { p_order_id: v.orderId, p_new: v.status, p_reason: v.reason })
      if (res.error) throw res.error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['orders'] }),
  })
}

// ───────────── editing, payments, cancelling (1D) ─────────────
const refresh = (qc: ReturnType<typeof useQueryClient>) => qc.invalidateQueries({ queryKey: ['orders'] })

export function useUpdateOrder() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { orderId: string; payload: unknown }) =>
      unwrap(await supabase.rpc('update_order', { p_order_id: v.orderId, p_payload: v.payload as Json })),
    onSuccess: () => refresh(qc),
  })
}

export function useRecordPayment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { orderId: string; amount: number; method: string }) =>
      unwrap(await supabase.rpc('record_payment', { p_order_id: v.orderId, p_amount: v.amount, p_method: v.method })),
    onSuccess: () => refresh(qc),
  })
}

export function useCancelOrder() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { orderId: string; reason: string }) => {
      const res = await supabase.rpc('cancel_order', { p_order_id: v.orderId, p_reason: v.reason })
      if (res.error) throw res.error
    },
    onSuccess: () => refresh(qc),
  })
}
