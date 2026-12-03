import type { PostgrestError } from '@supabase/supabase-js'

/** Unwrap a Supabase response: return data, or throw the error so TanStack Query surfaces it. */
export function unwrap<T>(res: { data: T | null; error: PostgrestError | null }): T {
  if (res.error) throw res.error
  return res.data as T
}
