import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

/**
 * Refreshes stop and order lists when anyone changes them. Row-level security decides which
 * changes each user receives, so a driver is only told about their own stops.
 * Changes are coalesced so a burst (one RPC touches a stop and its order) causes one refetch.
 */
export function useRealtimeSync(enabled: boolean) {
  const qc = useQueryClient()
  useEffect(() => {
    if (!enabled) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        qc.invalidateQueries({ queryKey: ['deliveries'] })
        qc.invalidateQueries({ queryKey: ['orders'] })
        qc.invalidateQueries({ queryKey: ['reports'] })
      }, 300)
    }
    const channel = supabase.channel('stops-and-orders')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_stops' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, refresh)
      // After a dropped connection comes back we may have missed changes.
      .subscribe((status) => { if (status === 'SUBSCRIBED') refresh() })
    return () => { clearTimeout(timer); supabase.removeChannel(channel) }
  }, [enabled, qc])
}
