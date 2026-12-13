// Records crashes so an admin can see them. Customer details are stripped out, and reporting never throws.
import { supabase } from './supabase'

/** Remove anything that looks like an email address, phone number or record id. */
export function scrub(text: string): string {
  return text
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/\+?\d[\d ()-]{6,}\d/g, '[number]')
}

const seen = new Set<string>()
const NOISE = /failed to fetch|load failed|networkerror|resizeobserver/i

export function reportError(error: unknown): void {
  const e = error instanceof Error ? error : new Error(String(error))
  const message = scrub(e.message || e.name).slice(0, 500)
  if (!message || NOISE.test(message) || seen.has(message) || seen.size >= 10) return
  seen.add(message)
  // Stack lines point into the app's own files; only addresses of those, line and column.
  const stack = e.stack?.split('\n').slice(0, 12).join('\n').replace(/https?:\/\/[^/]+/g, '')
  void Promise.resolve(supabase.rpc('log_client_error', {
    p_message: message, p_stack: stack?.slice(0, 2000), p_path: scrub(window.location.pathname), p_user_agent: navigator.userAgent,
  })).catch(() => {})
}

export function installErrorReporting(): void {
  window.addEventListener('error', (ev) => reportError(ev.error ?? ev.message))
  window.addEventListener('unhandledrejection', (ev) => reportError(ev.reason))
}
