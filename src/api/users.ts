import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { Tables } from '../types/database'
import { unwrap } from './client'

export type UserProfile = Tables<'profiles'>
const key = ['users'] as const

export function useUsers() {
  return useQuery({
    queryKey: key,
    queryFn: async () => unwrap(await supabase.from('profiles').select('*').order('name')),
  })
}

export function useUpdateUser() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...patch }: { id: string; name?: string; role?: UserProfile['role']; active?: boolean }) => {
      // select() so a silently-filtered update (RLS) shows up as "not found" instead of looking like success
      unwrap(await supabase.from('profiles').update(patch).eq('id', id).select().single())
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  })
}

export type InviteInput = { email: string; name: string; role: UserProfile['role'] }

/** Calls the admin-only invite-user Edge Function (the service-role key lives only there). */
export function useInviteUser() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: InviteInput) => {
      const { data, error } = await supabase.functions.invoke('invite-user', { body: input })
      if (error) {
        // The function returns { error } with a safe message in the body; read it when we can.
        let message = 'Could not send the invite.'
        try {
          const body = await (error as { context?: Response }).context?.json()
          if (body?.error) message = body.error
        } catch { /* keep default */ }
        throw { code: 'P0001', message }
      }
      return data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  })
}
