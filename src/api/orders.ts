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
