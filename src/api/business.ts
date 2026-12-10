import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { Tables } from '../types/database'
import { unwrap } from './client'

export type Business = Tables<'business_settings'>
const key = ['business'] as const

export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const
export const LOGO_MAX_BYTES = 1_048_576 // matches the bucket's own limit

/** Why a chosen file can't be used as the logo, or null when it is fine. */
export function logoProblem(file: { type: string; size: number }): string | null {
  if (!(LOGO_TYPES as readonly string[]).includes(file.type)) return 'Use a PNG, JPG or WebP image.'
  if (file.size > LOGO_MAX_BYTES) return 'The image is over 1 MB. Use a smaller one.'
  return null
}

export const logoUrl = (path: string | null) => (path ? supabase.storage.from('branding').getPublicUrl(path).data.publicUrl : null)

/** Admin and staff can read; staff need it to print. */
export const useBusiness = () => useQuery({
  queryKey: key,
  staleTime: 60_000,
  queryFn: async () => unwrap(await supabase.from('business_settings').select('*').eq('id', true).single()) as unknown as Business,
})

type Details = { name: string; address: string; phone: string; footer_note: string }

export function useSaveBusiness() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (d: Details) => {
      unwrap(await supabase.from('business_settings').update(d).eq('id', true).select().single())
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  })
}

export function useChangeLogo() {
  const qc = useQueryClient()
  return useMutation({
    /** file = null removes the logo. The new file is saved before the old one is deleted. */
    mutationFn: async ({ file, oldPath }: { file: File | null; oldPath: string | null }) => {
      let path: string | null = null
      if (file) {
        const problem = logoProblem(file)
        if (problem) throw new Error(problem)
        const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
        path = `logo-${Date.now()}.${ext}`
        const up = await supabase.storage.from('branding').upload(path, file, { contentType: file.type, upsert: false })
        if (up.error) throw up.error
      }
      unwrap(await supabase.from('business_settings').update({ logo_path: path }).eq('id', true).select().single())
      if (oldPath) await supabase.storage.from('branding').remove([oldPath]) // best effort: a leftover file is harmless
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  })
}
