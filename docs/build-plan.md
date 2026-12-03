# Order Management — Build Plan

Sources: [overview-plan.md](overview-plan.md) and [flows/](flows/00-flows-index.md).
Build approach: **take the existing UI from Claude Design as the front-end base, wire it to Supabase, deploy on Netlify.** Remaining screens not yet designed are generated in Claude Design as each phase needs them.

## Fixed inputs
| Item | Value |
|---|---|
| UI source | Claude Design artifact: https://claude.ai/artifact/TLE4UhsdJvL8Z8P5zfpMKK |
| Backend | Supabase project `ntnietiwdpyyqjjfyasi` (https://ntnietiwdpyyqjjfyasi.supabase.co) — Postgres, Auth, RLS |
| Hosting | Netlify (deploy from Git, env vars for Supabase URL + publishable key) |
| Roles | Admin, Staff, Driver |
| Notifications | WhatsApp, staff confirm each message |

## Guiding rules
1. **UI-first reuse**: import the Claude Design output, keep its look, replace mock data with Supabase calls screen by screen. Don't restyle unless asked.
2. **Security in the database**: RLS enforces roles; the UI only hides things. The Supabase publishable key is the only key in the browser; never ship the service-role key.
3. **Price snapshot** on order items; cancelled orders excluded from sales totals.
4. **Every phase ends deployable** on Netlify and demoable with real data.
5. Open items (VAT, currency, language, WhatsApp provider) are *not assumed*; each is a decision gate in the phase that needs it.

---

## Phase 0 — Foundation (flow 01)
**Goal:** a deployed shell where users sign in and land on the right page for their role.

| # | Task |
|---|---|
| 0.1 | Review the Claude Design artifact: list screens that exist vs. those missing against the flows (see "UI coverage checklist" below). |
| 0.2 | Export/import the design into a Git repo; choose framework (default: **Vite + React + TypeScript**, since Design output is React-friendly; Next.js only if SSR is wanted). Set up routing, shared layout, design tokens. |
| 0.3 | Supabase schema migration v1: `profiles` (id → auth.users, name, role, active), `customers`, `products`, `orders`, `order_items`, `order_stops`, `stop_items`, `payments`, `order_events` (audit log: who/when/what/reason). Enums for roles and statuses. |
| 0.4 | Auth: email+password login, forgot/reset password, invite user (Edge Function using service role, Admin only), block deactivated users. |
| 0.5 | RLS policies per role (Admin all; Staff orders/customers/deliveries/payments; Driver only own stops). Write SQL tests with each role. |
| 0.6 | Role-based routing + "no access" screen. Landing: Admin dashboard, Staff today's orders, Driver My Deliveries. |
| 0.7 | Netlify: connect repo, env vars, SPA redirect rule, preview deploys per branch. Seed script for dev data (test users per role, sample menu). |

**Done when:** three test users log in and land correctly; a Driver hitting an Admin URL sees "no access"; RLS tests pass; site live on Netlify.

**Schema note:** the flows require *multiple stops per order, each with own address, slot, driver, status* — so the draft `deliveries` table in the overview becomes `order_stops` (+ `stop_items`). Pickup orders use a single pickup time on the order.

---

## Phase 1 — Admin data and Order management (flows 01 admin, 02, 03, 04)
**Goal:** staff can take, track, edit and cancel orders.

### 1A — Admin: Products, Users, Customers
- Products list/form (add, edit price with "applies to new orders only" note, deactivate).
- Users list/form (add via invite, change role, deactivate).
- Customers list/form (view, edit, merge duplicates).

### 1B — Order entry
- New Order wizard: Customer → Order type (pickup / stops) → Items → Pricing & payment → Notes → Review.
- Phone lookup with normalization (store canonical format, e.g. digits only/E.164) → live match, auto-fill; "Create new customer" path.
- Auto totals (line total, fee, discount, order total) computed client-side for display **and** server-side (DB function/trigger) as source of truth.
- Validation: delivery needs ≥1 stop, past-date warning, inactive products blocked, unsaved-changes guard.
- Save as one transaction (RPC `create_order`) → status New; post-save prompts for WhatsApp/print are stubbed until Phase 4.

### 1C — Order list and detail
- List: search (customer / order no.), filters (date, status, type, payment); default today.
- Detail: status action bar showing next valid status only; stop list; payment block; event history.
- Repeat customer: history panel, **Reorder** (copy items, refresh prices, flag inactive/changed lines).

### 1D — Edit, payment update, cancel
- Edit rules by status (full / limited / read-only + payment only).
- Payment settle (Paid + method) logged with user/time.
- Cancel and status rollback with required reason (preset + free text); stored in `order_events`.
- Cancelled-but-paid → "refund needed" flag; cancelled stays in list, excluded from totals.

**Done when:** a full order can be created for a new and a repeat customer, moved New → Completed, edited, partly paid later, and cancelled with a reason; all changes appear in the audit trail.

---

## Phase 2 — Delivery (flows 05, 06)
**Goal:** dispatch stops to drivers; drivers complete them on their phones.

- **Deliveries board (Staff):** filter by date/driver/stop status; assign driver + slot; same-slot conflict warning with override; unassign/reassign.
- **Stop status machine** enforced in the DB: Unassigned → Assigned → Out for delivery → Delivered / Failed (reason) → reassign.
- **Order ↔ stop linkage** via trigger: all stops Delivered → order Completed; any Out for delivery → order Out for delivery; show "2 of 3 delivered".
- **Driver My Deliveries (mobile-first):** today sorted by slot, upcoming/history tabs, stop detail, tap-to-call, open in maps, Start disabled until order Ready, Delivered / Failed (reason sheet).
- **Collect payment on delivery** (RPC, logged with driver name).
- Banners for reassigned / cancelled stops; offline/slow retry state on status updates.
- Realtime subscription so staff see driver updates and drivers see reassignments without refresh.

**Decision gate:** multi-stop unpaid order — which stop collects payment (flow 06 marks it undecided). Proposed default: payment recorded against the order, collectable at any stop, with the amount collected shown per stop. Confirm before building.

**Done when:** a 2-stop order is assigned to two drivers, each completes their stop, and the order auto-completes; a failed stop alerts staff and can be reassigned.

---

## Phase 3 — Sales tracking and reports (flow 07)
**Goal:** Admin reports with export.

- Report SQL as views/RPCs (all exclude cancelled, use snapshot prices): sales totals by day/week/month/custom, best sellers (qty + revenue), customer history / repeat buyers, unpaid orders with age.
- Reports UI with range picker, chart, empty and loading states.
- Export CSV and Excel respecting active filters (CSV client-side; Excel via a small library such as SheetJS, or an Edge Function for large ranges).
- Admin dashboard widgets (today's orders, unpaid count) fed by the same RPCs.
- Unpaid report → open order → settle payment (reuses 1D).
- Index on `orders(due_at)`, `orders(status)`, `order_items(product_id)`; verify performance on seeded 10k+ orders.

**Done when:** totals reconcile with a manual sum of seeded data, exports open correctly in Excel, Staff/Driver cannot reach Reports (UI and RLS).

---

## Phase 4 — Print and WhatsApp (flows 08, 09)
**Goal:** documents and customer messages.

### 4A — Slip and invoice
- Print-optimised views: **order slip** (one per stop, with that stop's items) and **invoice** (business name + logo, customer, items, fee, discount, total, payment status).
- Print via browser dialog, Save PDF (print-to-PDF first; server PDF only if layouts need it), "Cancelled" watermark, check phone printing.
- Business settings (name, logo upload to Supabase Storage) in Admin.
- **Decision gates:** VAT line, currency formatting, kitchen vs. customer slip layout.

### 4B — WhatsApp
- **Decision gate (blocking):** provider (e.g. WhatsApp Business Cloud API directly, or a reseller such as Twilio), cost, template approval, customer opt-in handling. Start provider onboarding/template approval early — it has external lead time, so kick it off during Phase 2.
- Edge Function `send-whatsapp` holds provider credentials (never in the browser); `messages` table logs template, status, time, error.
- Send dialog with preview, staff confirm each message; triggers: order saved, edited, cancelled, out for delivery, ready for pickup. Skip is recorded.
- Status chip on order detail (Sent / Failed + retry), phone validity error path, optional message log page.
- Fallback if provider isn't ready: "Open in WhatsApp" (`wa.me` link with prefilled text) so staff can send manually.

**Done when:** each trigger shows the preview, sends (or falls back), and the result is visible on the order.

---

## Phase 5 — Polish and launch (overview Phase 5)
- Mobile UX pass (staff entry on phone, driver screens), accessibility, empty/error/loading states everywhere.
- Permissions review: re-run RLS tests for every role/table; Supabase security advisors; confirm no service-role key in client bundle.
- Backups: enable Supabase backups (PITR if plan allows) and document a restore drill; scheduled CSV export as a fallback.
- Monitoring: Supabase logs, Netlify deploy notifications, basic error reporting.
- UAT with 2–5 real users using real orders for a few days; fix list; training notes.
- Go-live: production data import (menu, customers), user accounts, custom domain.

---

## UI coverage checklist (fill in during Task 0.1)
Compare the Claude Design artifact against these. Mark each as **Exists / Partial / To design**.

| Screen | Flow | Phase | Status |
|---|---|---|---|
| Login, Forgot password | 01 | 0 | |
| Admin dashboard | 01 | 0 | |
| Staff order list (today) | 01/02 | 1 | |
| Users list/form | 01 | 1 | |
| Product list/form | 01 | 1 | |
| Customer list/form/merge | 01 | 1 | |
| New Order wizard (5 steps + review) | 02 | 1 | |
| Phone lookup + customer card + history + Reorder | 03 | 1 | |
| Order list filters, Order detail + status bar | 02 | 1 | |
| Edit order, payment edit, reason dialog | 04 | 1 | |
| Deliveries board + assign dialog | 05 | 2 | |
| Driver My Deliveries, stop detail, failure sheet | 06 | 2 | |
| Reports (4 types) + export | 07 | 3 | |
| Slip / invoice preview | 08 | 4 | |
| WhatsApp send dialog + status chip + log | 09 | 4 | |
| "No access", empty, error, offline states | all | 0–5 | |

Anything marked "To design" is generated in Claude Design right before its phase starts.

## Decisions needed (tracked)
| Decision | Needed by | Default if undecided |
|---|---|---|
| Framework (Vite+React vs Next.js) | Phase 0 | Vite + React + TS |
| Currency and UI language | Phase 1 (price formatting) | Single configurable currency constant |
| Multi-stop unpaid: who collects | Phase 2 | Collect at any stop, logged per stop |
| VAT/tax on invoice | Phase 4A | No tax line |
| Slip layout | Phase 4A | One layout, both kitchen and customer info |
| WhatsApp provider/templates/opt-in | Start in Phase 2, needed Phase 4B | `wa.me` manual fallback |
| Budget and timeline | Now | — (no dates assumed in this plan) |

## Risks
- **WhatsApp approval lead time** — mitigated by starting onboarding early and the `wa.me` fallback.
- **Design-to-code drift** — keep Design output as the visual source of truth; centralise tokens/components so later Design regenerations drop in.
- **Multi-stop complexity** (totals, slips, status linkage) — put the rules in DB functions/triggers with tests, not in the UI.
- **RLS mistakes** leaking data — role-based SQL tests are a Phase 0 exit criterion.
