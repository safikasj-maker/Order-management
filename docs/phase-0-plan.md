# Phase 0 — Foundation: Execution Plan

Source: [build-plan.md](build-plan.md) Phase 0, [flows/01-sign-in-and-setup.md](flows/01-sign-in-and-setup.md).
**Goal:** a deployed shell where users sign in and land on the right page for their role.
**Done when:** three test users (Admin/Staff/Driver) log in and land correctly; a Driver opening an Admin URL sees "no access"; RLS tests pass; site is live on Netlify.

## Prerequisites (confirm before starting)
- [ ] Access to the Claude Design artifact (https://claude.ai/artifact/TLE4UhsdJvL8Z8P5zfpMKK).
- [ ] Supabase project `ntnietiwdpyyqjjfyasi` accessible (the Supabase MCP needs sign-in via `/mcp`); decide whether to use a separate dev project/branch so seed data doesn't touch production.
- [ ] Git host + Netlify account chosen (GitHub assumed).
- [ ] Framework decision: **Vite + React + TypeScript** (default; no SSR need identified).

## Dependency order
```
0.1 Review design ─► 0.2 Repo + shell ─┐
0.3 Schema ─► 0.4 Auth ─► 0.5 RLS+tests ┼─► 0.6 Role routing ─► 0.7 Netlify + seed ─► Exit check
```
0.1/0.2 and 0.3 can run in parallel (they touch different areas: front-end repo vs. `supabase/migrations`).

## 0.1 Review the design artifact
- Open the artifact; fill the **UI coverage checklist** in build-plan.md (Exists / Partial / To design) for every row.
- Phase-0-critical screens: Login, Forgot password, Admin dashboard, Staff order list shell, Driver My Deliveries shell, "No access", empty/error/loading states.
- Output: filled checklist + list of screens to generate in Claude Design before Phase 1 (not now).
- **Done:** checklist saved; no Phase-0 screen is "To design" (or the gaps are generated now).

## 0.2 Repo, framework, shell
1. `git init`, create remote repo, `.gitignore` (env files, `node_modules`, `dist`).
2. Scaffold Vite + React + TS; add `react-router`, `@supabase/supabase-js`, a data-fetching lib (TanStack Query).
3. Import Design output: extract design tokens (colors, type, spacing) into one tokens file/CSS variables; build shared `AppLayout` (nav, header, user menu) and reusable primitives so later Design regenerations drop in.
4. Routes (placeholders): `/login`, `/forgot-password`, `/reset-password`, `/admin`, `/orders`, `/deliveries/mine`, `/no-access`.
5. `.env.example` with `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`. **No service-role key in the repo or client.**
- **Done:** `npm run dev` shows the styled shell; build passes.

## 0.3 Schema migration v1 (`supabase/migrations/`)
- Enums: `user_role (admin, staff, driver)`, `order_type (pickup, delivery)`, `order_status (new, confirmed, preparing, ready, out_for_delivery, picked_up, completed, cancelled)`, `stop_status (unassigned, assigned, out_for_delivery, delivered, failed)`, `payment_status`, `payment_method` (method values left open — add via migration when decided).
- Tables per build plan: `profiles` (id → `auth.users`, name, role, active), `customers` (phone stored in canonical normalized form, unique), `products` (price, active), `orders`, `order_items` (unit_price snapshot, qty, line_total), `order_stops`, `stop_items`, `payments`, `order_events` (who/when/what/reason).
- FKs, `created_at/updated_at`, indexes on FKs, `orders(due_at)`, `orders(status)`.
- Trigger: create `profiles` row on `auth.users` insert (default role locked down; role set only by admin).
- Helper SQL functions `current_role()` and `is_active_user()` (`SECURITY DEFINER`, fixed `search_path`) for use in policies.
- Apply via migration (not ad-hoc SQL); generate TS types into the repo.
- **Done:** migration applies cleanly on a fresh/dev DB; types generated; Supabase advisors show no new warnings.

## 0.4 Auth
- Email + password login with inline error; forgot/reset password flow (Supabase reset email → `/reset-password`).
- Session context in the app; fetch `profiles` row after login; **block deactivated users** (sign out + message), enforced in RLS too, not just UI.
- Invite user: Edge Function `invite-user` (service role, key only in function secrets). Verifies caller is an active Admin, then invites by email and sets name/role on the profile. Role changes/deactivation via Admin-only path.
- Configure Supabase Auth: site URL + redirect URLs (localhost, Netlify prod, Netlify previews); disable open sign-ups.
- Create the first Admin manually (dashboard) and document it.
- **Done:** login/logout/reset work; deactivated user rejected; invite works end to end for Admin and is refused for Staff/Driver.

## 0.5 RLS policies + tests
- Enable RLS on **every** table; default deny.
- Policies: Admin all; Staff — orders, order_items, customers, order_stops/stop_items, payments (read products); Driver — only `order_stops` (and joined order/customer/items fields they need) where `driver_id = auth.uid()`, status updates limited to their stops; `order_events` insert via function, read per role; `profiles` — read own, Admin manage all; deactivated users get nothing.
- Prevent privilege escalation: users cannot change their own `role`/`active`.
- Tests: SQL (pgTAP or a script using `set local role` + `request.jwt.claims`) for each role × table × operation, plus a deactivated user and an anonymous caller. Store in `supabase/tests/`.
- **Done:** all tests pass; run-able with one command; anon sees nothing.

## 0.6 Role-based routing + no-access
- `RequireAuth` and `RequireRole` route guards; unauthenticated → `/login`.
- Post-login landing: Admin → dashboard, Staff → today's orders, Driver → My Deliveries (shells with empty states; real data in later phases).
- `/no-access` screen; Admin URLs hit by Staff/Driver show it (UI only — RLS is the real control).
- Loading state while the profile resolves (avoid flash of wrong page).
- **Done:** all 3 roles land correctly; direct URL to another role's page shows "no access".

## 0.7 Netlify + seed
- Connect repo; build `npm run build`, publish `dist`; env vars for Supabase URL + publishable key; `_redirects`/`netlify.toml` SPA rule `/* /index.html 200`; branch previews on.
- Seed script (dev only, never run on production): one user per role (created via Auth admin API using a locally supplied key), sample menu products, a few customers.
- Short README: setup, env vars, migrations, running RLS tests, creating first Admin.
- **Done:** production URL live; preview deploy works for a branch.

## Exit check (run in order)
1. Fresh DB → migrations → seed → RLS tests green.
2. On the Netlify URL: log in as each role, confirm landing page.
3. Driver visits `/admin` → "no access"; direct API query as Driver for other drivers' stops returns nothing.
4. Deactivate Staff user → login refused.
5. Browser bundle search confirms no service-role key.

## Risks / decisions in this phase
| Item | Mitigation |
|---|---|
| RLS gaps leaking data | Tests are an exit criterion; deny by default |
| Design-to-code drift | Single tokens file + shared components |
| Production seeded by accident | Separate dev branch/project; seed script guarded by env check |
| Payment method / status enum values undecided | Keep enums minimal; extend by migration |
| Currency/language undecided | Not needed in Phase 0 (deferred to Phase 1 per build plan) |
