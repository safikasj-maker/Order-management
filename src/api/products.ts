import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { Tables } from '../types/database'
import { unwrap } from './client'

export type Product = Tables<'products'>
const key = ['products'] as const

export function useProducts() {
  return useQuery({
    queryKey: key,
    queryFn: async () => unwrap(await supabase.from('products').select('*').order('name')),
  })
}

export type ProductInput = { name: string; price: number; active: boolean }

export function useSaveProduct() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...input }: ProductInput & { id?: string }) => {
      const name = input.name.trim()
      if (id) unwrap(await supabase.from('products').update({ ...input, name }).eq('id', id).select().single())
      else unwrap(await supabase.from('products').insert({ ...input, name }).select().single())
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  })
}
