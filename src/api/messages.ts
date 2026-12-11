import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { Trigger } from '../lib/messages'
import type { Tables } from '../types/database'
import { unwrap } from './client'

export type OrderMessage = Tables<'order_messages'> & { profiles: { name: string } | null }

export const useOrderMessages = (orderId: string | undefined) => useQuery({
  queryKey: ['orders', 'messages', orderId], // under 'orders' so realtime and order changes refresh it
  enabled: !!orderId,
  queryFn: async () => unwrap(await supabase.from('order_messages').select('*, profiles(name)').eq('order_id', orderId!).order('created_at')) as unknown as OrderMessage[],
})

export function useLogMessage() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { orderId: string; trigger: Trigger; status: 'sent' | 'skipped'; body?: string }) =>
      unwrap(await supabase.rpc('log_order_message', { p_order_id: v.orderId, p_trigger: v.trigger, p_status: v.status, p_body: v.body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['orders'] }),
  })
}
