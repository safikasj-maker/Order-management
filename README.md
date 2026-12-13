# Order Management

Web app for taking, tracking and delivering orders. React + TypeScript (Vite) front end, Supabase (Postgres, Auth, RLS) back end, hosted on Netlify. Plans live in [docs/](docs/build-plan.md).

## Setup

```powershell
npm install
copy .env.example .env      # then fill in the publishable key
npm run dev                 # http://localhost:5173
```

`.env` holds only browser-safe values: `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (Supabase dashboard → Project Settings → API Keys). **Never put the service-role key in `.env`, the repo, or Netlify build variables.**

## Database

SQL migrations are in `supabase/migrations/` and are applied in filename order (via the Supabase dashboard/CLI/MCP). Regenerate `src/types/database.ts` after any schema change.

### RLS tests
Paste [supabase/tests/rls.test.sql](supabase/tests/rls.test.sql) into the Supabase SQL editor (or `psql "$DATABASE_URL" -f ...`). It creates throwaway users and rows, checks every role, and **rolls back**. The last row reports `passed / failed / failures`; `failed` must be `0`. It counts only its own rows, so it can run alongside real data.

## First Admin
1. Supabase dashboard → Authentication → Users → Add user (tick *Auto Confirm User*).
2. SQL editor:
   ```sql
   update public.profiles set role = 'admin', active = true, name = 'Your Name'
   where id = (select id from auth.users where email = 'you@example.com');
   ```
3. In Authentication → URL Configuration set the Site URL and add redirect URLs (`http://localhost:5173/**` and your Netlify URLs); turn off "Allow new users to sign up".

Further users are invited by an Admin through the `invite-user` Edge Function (`supabase/functions/invite-user`).

## Dev seed data (never for production)
Creates `seed-admin`, `seed-staff` and `seed-driver` (`@seed.test`) with random passwords printed once, plus a sample menu and two customers.

```powershell
$env:SUPABASE_URL = "https://<ref>.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY = "<service role key>"   # from the dashboard; keep it out of files
$env:SEED_CONFIRM_PROJECT_REF = "<ref>"                  # must equal <ref>; guards against the wrong project
npm run seed
```
Re-running is safe. Delete the seed users before go-live.

## Deploy (Netlify)
`netlify.toml` sets the build (`npm run build`, publish `dist`), the SPA redirect and basic security headers.
1. Push the repo to GitHub, then Netlify → Add new site → Import from Git.
2. Site settings → Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. Enable branch deploys / deploy previews (on by default for imported sites).
4. Add the Netlify production URL and the preview-URL pattern (`https://*--<site>.netlify.app/**`) to Supabase Auth redirect URLs, and set the Site URL to the production URL.
