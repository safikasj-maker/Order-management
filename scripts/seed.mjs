// DEV-ONLY seed: one test user per role, a sample menu and a couple of customers.
// Needs the Supabase service-role key, which must NEVER go in the repo or the browser.
//
// PowerShell:
//   $env:SUPABASE_URL = "https://<ref>.supabase.co"
//   $env:SUPABASE_SERVICE_ROLE_KEY = "<service role key>"
//   $env:SEED_CONFIRM_PROJECT_REF = "<ref>"      # must match the URL: guards against seeding the wrong project
//   npm run seed
//
// Safe to re-run: existing users/products/customers are left alone.
import { createClient } from '@supabase/supabase-js'
import { randomBytes } from 'node:crypto'

const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const confirm = process.env.SEED_CONFIRM_PROJECT_REF

if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (see header of scripts/seed.mjs).')
const ref = new URL(url).hostname.split('.')[0]
if (confirm !== ref) throw new Error(`Refusing to seed: set SEED_CONFIRM_PROJECT_REF=${ref} to confirm this is the project you mean.`)
if (process.env.NODE_ENV === 'production') throw new Error('Refusing to seed with NODE_ENV=production.')

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

const users = [
  { email: 'seed-admin@seed.test', name: 'Seed Admin', role: 'admin' },
  { email: 'seed-staff@seed.test', name: 'Seed Staff', role: 'staff' },
  { email: 'seed-driver@seed.test', name: 'Seed Driver', role: 'driver' },
]

const { data: existing, error: listErr } = await db.auth.admin.listUsers({ perPage: 1000 })
if (listErr) throw listErr

console.log('Users (passwords are printed once; store them in a password manager):')
for (const u of users) {
  const found = existing.users.find((x) => x.email === u.email)
  let id = found?.id
  if (!found) {
    const password = randomBytes(12).toString('base64url')
    const { data, error } = await db.auth.admin.createUser({
      email: u.email, password, email_confirm: true, user_metadata: { name: u.name },
    })
    if (error) throw error
    id = data.user.id
    console.log(`  ${u.role.padEnd(7)} ${u.email}  password: ${password}`)
  } else {
    console.log(`  ${u.role.padEnd(7)} ${u.email}  (already exists, password unchanged)`)
  }
  const { error } = await db.from('profiles').update({ name: u.name, role: u.role, active: true }).eq('id', id)
  if (error) throw error
}

const products = [
  ['Chocolate cake (whole)', 18.5], ['Vanilla cupcake (box of 6)', 9], ['Sourdough loaf', 4.5],
  ['Catering platter (10 people)', 65], ['Croissant', 2.25],
]
for (const [name, price] of products) {
  const { data } = await db.from('products').select('id').eq('name', name).maybeSingle()
  if (!data) {
    const { error } = await db.from('products').insert({ name, price })
    if (error) throw error
  }
}

const customers = [
  ['Test Customer One', '27820000101', '1 Example Street'],
  ['Test Customer Two', '27820000102', '2 Sample Avenue'],
]
for (const [name, phone, address] of customers) {
  const { data } = await db.from('customers').select('id').eq('phone', phone).maybeSingle()
  if (!data) {
    const { error } = await db.from('customers').insert({ name, phone, address })
    if (error) throw error
  }
}

console.log('Seed complete.')
