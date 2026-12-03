import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { Tables } from '../types/database'

export type Profile = Tables<'profiles'>

type AuthState = {
  loading: boolean
  session: Session | null
  profile: Profile | null
  /** Set when a signed-in account was rejected (e.g. deactivated); shown on the login page. */
  blockedReason: string | null
  signIn: (email: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
  clearBlocked: () => void
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [sessionReady, setSessionReady] = useState(false)
  const [profileLoading, setProfileLoading] = useState(false)
  const [blockedReason, setBlockedReason] = useState<string | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setSessionReady(true)
    })
    // Keep this callback synchronous; no supabase calls inside it.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id ?? null

  useEffect(() => {
    if (!userId) {
      setProfile(null)
      return
    }
    let cancelled = false
    setProfileLoading(true)
    supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()
      .then(async ({ data, error }) => {
        if (cancelled) return
        if (error || !data || !data.active) {
          // No profile, lookup failed, or deactivated: refuse access.
          setBlockedReason(
            data && !data.active
              ? 'This account is deactivated or not yet activated. Ask an admin.'
              : 'Could not load your account. Please try again.',
          )
          setProfile(null)
          setProfileLoading(false)
          await supabase.auth.signOut()
          return
        }
        setProfile(data)
        setProfileLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  const signIn = useCallback(async (email: string, password: string) => {
    setBlockedReason(null)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    return error ? 'Incorrect email or password.' : null
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
  }, [])

  const clearBlocked = useCallback(() => setBlockedReason(null), [])

  const value = useMemo<AuthState>(
    () => ({
      loading: !sessionReady || (!!userId && profileLoading) || (!!userId && !profile && !blockedReason),
      session,
      profile,
      blockedReason,
      signIn,
      signOut,
      clearBlocked,
    }),
    [sessionReady, userId, profileLoading, profile, blockedReason, session, signIn, signOut, clearBlocked],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

export const landingPath: Record<Profile['role'], string> = {
  admin: '/admin',
  staff: '/orders',
  driver: '/deliveries/mine',
}
