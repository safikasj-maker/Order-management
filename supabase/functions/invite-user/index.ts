// Admin-only: invite a user by email and set their name/role. Uses the service-role key,
// which exists only here (injected by Supabase as a function secret), never in the browser.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const ROLES = ['admin', 'staff', 'driver']

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const authHeader = req.headers.get('Authorization') ?? ''

  // 1. Who is calling?
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: userData, error: userErr } = await asCaller.auth.getUser()
  if (userErr || !userData.user) return json({ error: 'Not signed in' }, 401)

  // 2. Must be an active Admin (checked with the service role so RLS can't hide the row).
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: caller } = await admin.from('profiles').select('role, active').eq('id', userData.user.id).maybeSingle()
  if (!caller || !caller.active || caller.role !== 'admin') return json({ error: 'Admins only' }, 403)

  // 3. Validate input.
  let body: { email?: string; name?: string; role?: string }
  try { body = await req.json() } catch { return json({ error: 'Invalid JSON' }, 400) }
  const email = (body.email ?? '').trim().toLowerCase()
  const name = (body.name ?? '').trim()
  const role = body.role ?? ''
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Invalid email' }, 400)
  if (!name) return json({ error: 'Name is required' }, 400)
  if (!ROLES.includes(role)) return json({ error: 'Invalid role' }, 400)

  // 4. Invite, then set profile (trigger created it as inactive driver).
  const origin = req.headers.get('origin') ?? Deno.env.get('SITE_URL') ?? ''
  const { data: invited, error: inviteErr } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { name },
    redirectTo: origin ? `${origin}/reset-password` : undefined,
  })
  if (inviteErr || !invited.user) return json({ error: inviteErr?.message ?? 'Invite failed' }, 400)

  const { error: profErr } = await admin
    .from('profiles').update({ name, role, active: true }).eq('id', invited.user.id)
  if (profErr) {
    await admin.auth.admin.deleteUser(invited.user.id) // don't leave a half-set-up user
    return json({ error: 'Could not set up profile' }, 500)
  }

  return json({ id: invited.user.id, email, name, role })
})
