import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { Bucket, Range } from '../lib/reports'
import type { Database } from '../types/database'

type Fn = Database['public']['Functions']
export type SalesRow = Fn['report_sales']['Returns'][number]
export type SellerRow = Fn['report_best_sellers']['Returns'][number]
export type CustomerRow = Fn['report_customers']['Returns'][number]
export type UnpaidRow = Fn['report_unpaid']['Returns'][number]

const PAGE = 1000 // the API returns at most this many rows per request

/** Reads every row, so totals and exports are never silently cut off. */
async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const all: T[] = []
  for (;;) {
    const res = await page(all.length, all.length + PAGE - 1)
    if (res.error) throw res.error
    all.push(...(res.data ?? []))
    if ((res.data?.length ?? 0) < PAGE) return all
  }
}

export const useSalesReport = (r: Range, bucket: Bucket, enabled: boolean) => useQuery({
  queryKey: ['reports', 'sales', r.from, r.to, bucket],
  enabled,
  queryFn: () => fetchAll<SalesRow>((a, b) => supabase.rpc('report_sales', { p_from: r.from, p_to: r.to, p_bucket: bucket }).range(a, b)),
})

export const useBestSellers = (r: Range, enabled: boolean) => useQuery({
  queryKey: ['reports', 'sellers', r.from, r.to],
  enabled,
  queryFn: () => fetchAll<SellerRow>((a, b) => supabase.rpc('report_best_sellers', { p_from: r.from, p_to: r.to }).range(a, b)),
})

export const useCustomerReport = (r: Range, enabled: boolean) => useQuery({
  queryKey: ['reports', 'customers', r.from, r.to],
  enabled,
  queryFn: () => fetchAll<CustomerRow>((a, b) => supabase.rpc('report_customers', { p_from: r.from, p_to: r.to }).range(a, b)),
})

/** r = null means every unpaid order, however old. */
export const useUnpaidReport = (r: Range | null, enabled: boolean) => useQuery({
  queryKey: ['reports', 'unpaid', r?.from ?? '', r?.to ?? ''],
  enabled,
  queryFn: () => fetchAll<UnpaidRow>((a, b) => supabase.rpc('report_unpaid', r ? { p_from: r.from, p_to: r.to } : {}).range(a, b)),
})

export type Dashboard = {
  today: string
  due_today: number; orders_today: number; sales_today: number
  unpaid_count: number; unpaid_amount: number; failed_stops: number
}

export const useDashboard = () => useQuery({
  queryKey: ['reports', 'dashboard'],
  queryFn: async () => {
    const res = await supabase.rpc('report_dashboard')
    if (res.error) throw res.error
    return res.data as unknown as Dashboard
  },
})
