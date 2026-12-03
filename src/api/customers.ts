import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { Tables } from '../types/database'
import { unwrap } from './client'

export type Customer = Tables<'customers'>
const key = ['customers'] as const

/** Live customers only (merged duplicates are hidden). Optional search by name or phone digits. */
export function useCustomers(search: string) {
  const q = search.trim()
  return useQuery({
    queryKey: [...key, q],
    queryFn: async () => {
      let query = supabase.from('customers').select('*').is('merged_into', null).order('name').limit(200)
      if (q) {
        const digits = q.replace(/\D/g, '')
        const safe = q.replace(/[%,()]/g, ' ')
        query = query.or(digits.length >= 3 ? `name.ilike.%${safe}%,phone.like.%${digits}%` : `name.ilike.%${safe}%`)
      }
      return unwrap(await query)
    },
  })
}

export type CustomerInput = { name: string; phone: string; address: string; notes: string }

export function useSaveCustomer() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...input }: CustomerInput & { id?: string }) => {
      const row = { name: input.name.trim(), phone: input.phone, address: input.address.trim() || null, notes: input.notes.trim() || null }
      if (id) unwrap(await supabase.from('customers').update(row).eq('id', id).select().single())
      else unwrap(await supabase.from('customers').insert(row).select().single())
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  })
}

export function useMergeCustomers() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ keepId, mergeId }: { keepId: string; mergeId: string }) => {
      unwrap(await supabase.rpc('merge_customers', { p_keep: keepId, p_merge: mergeId }))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  })
}
