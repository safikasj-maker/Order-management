import { t } from '../i18n'

type PgLike = { code?: string; message?: string; details?: string }

/** Turn a Supabase/Postgres/network error into text a person can act on. Raw SQL messages are never shown. */
export function errorMessage(err: unknown): string {
  const e = err as PgLike | undefined
  if (!e) return t('common.error')
  switch (e.code) {
    case '42501': return t('error.forbidden')       // RLS / privilege
    case '23505': return t('error.duplicate')       // unique violation
    case 'PGRST116': return t('error.notFound')     // no rows for .single()
  }
  if (e.message && /failed to fetch|load failed|network/i.test(e.message)) return t('error.network')
  // Our own RPCs raise exceptions with errcode P0001 and a safe, human message.
  if (e.code === 'P0001' && e.message) return e.message
  return t('common.error')
}
