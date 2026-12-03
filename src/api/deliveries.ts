import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { Enums, Tables } from '../types/database'
import { unwrap } from './client'

export type StopStatus = Enums<'stop_status'>
export type Driver = { id: string; name: string }

export function useDrivers() {
  return useQuery({
    queryKey: ['drivers'],
    queryFn: async () =>
      unwrap(await supabase.from('profiles').select('id, name').eq('role', 'driver').eq('active', true).order('name')) as Driver[],
  })
}

export type StopFilters = {
  from: string; to: string // YYYY-MM-DD on the order's due date; empty = no limit
  driver: '' | 'none' | string // '' all, 'none' unassigned, or a driver id
  status: '' | StopStatus
}

export type StopRow = Tables<'order_stops'> & {
  profiles: { name: string } | null
  orders: {
    order_no: number; status: Enums<'order_status'>; due_at: string | null
    customers: { name: string } | null
    order_stops: { status: StopStatus }[]
  }
}

const startOfDay = (s: string) => new Date(`${s}T00:00:00`).toISOString()
const endOfDay = (s: string) => new Date(`${s}T23:59:59.999`).toISOString()

export function useStops(f: StopFilters) {
  return useQuery({
    queryKey: ['deliveries', f],
    queryFn: async () => {
      let q = supabase.from('order_stops')
        .select('*, profiles(name), orders!inner(order_no, status, due_at, customers(name), order_stops(status))')
        .neq('orders.status', 'cancelled')
        .order('slot_start', { ascending: true, nullsFirst: false })
        .order('seq', { ascending: true })
        .limit(300)
      if (f.from) q = q.gte('orders.due_at', startOfDay(f.from))
      if (f.to) q = q.lte('orders.due_at', endOfDay(f.to))
      if (f.driver === 'none') q = q.is('driver_id', null)
      else if (f.driver) q = q.eq('driver_id', f.driver)
      if (f.status) q = q.eq('status', f.status)
      const res = await q
      if (res.error) throw res.error
      return res.data as unknown as StopRow[]
    },
  })
}

export type Conflict = { order_no: number; stop_seq: number; slot_start: string | null; slot_end: string | null }
export type AssignResult = { assigned: boolean; conflict: boolean; conflicts?: Conflict[] }

const refresh = (qc: ReturnType<typeof useQueryClient>) => {
  qc.invalidateQueries({ queryKey: ['deliveries'] })
  qc.invalidateQueries({ queryKey: ['orders'] })
}

export function useAssignStop() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { stopId: string; driverId: string; override?: boolean }) =>
      unwrap(await supabase.rpc('assign_stop', { p_stop_id: v.stopId, p_driver_id: v.driverId, p_override: v.override ?? false })) as unknown as AssignResult,
    onSuccess: () => refresh(qc),
  })
}

export function useUnassignStop() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (stopId: string) => {
      const res = await supabase.rpc('unassign_stop', { p_stop_id: stopId })
      if (res.error) throw res.error
    },
    onSuccess: () => refresh(qc),
  })
}

// ───────── driver side ─────────

export type MyStop = Tables<'order_stops'> & {
  orders: { order_no: number; status: Enums<'order_status'>; due_at: string | null; payment_status: Enums<'payment_status'>; notes: string | null }
  stop_items: { quantity: number; order_items: { product_name: string } | null }[]
}

/** The signed-in driver's stops. Row-level security limits this to their own; the filter is belt and braces. */
export function useMyStops(driverId: string | undefined) {
  return useQuery({
    queryKey: ['deliveries', 'mine', driverId],
    enabled: !!driverId,
    queryFn: async () => {
      const res = await supabase.from('order_stops')
        .select('*, orders!inner(order_no, status, due_at, payment_status, notes), stop_items(quantity, order_items(product_name))')
        .eq('driver_id', driverId!)
        .neq('orders.status', 'cancelled')
        .order('slot_start', { ascending: true, nullsFirst: false })
        .limit(300)
      if (res.error) throw res.error
      return res.data as unknown as MyStop[]
    },
  })
}

export function useChangeStopStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { stopId: string; status: StopStatus; reason?: string }) =>
      unwrap(await supabase.rpc('change_stop_status', { p_stop_id: v.stopId, p_new: v.status, p_reason: v.reason })),
    onSettled: () => refresh(qc),
  })
}
