# Phase 1 — Admin Data and Order Management: Execution Plan

Source: [build-plan.md](build-plan.md) Phase 1, flows [01](flows/01-sign-in-and-setup.md), [02](flows/02-new-order-end-to-end.md), [03](flows/03-repeat-customer-order.md), [04](flows/04-order-edit-and-cancel.md). Builds on the Phase 0 foundation ([phase-0-plan.md](phase-0-plan.md)).

**Goal:** staff can take, track, edit and cancel orders; Admin maintains products, users and customers.
**Done when:** a full order can be created for a new and a repeat customer, moved New → Completed, edited, partly paid later, and cancelled with a reason; every change appears in the audit trail; role tests still pass.

## Where Phase 0 leaves us (what changes)
- Schema, RLS and auth exist. Staff/Admin can currently write `orders`, `order_items`, `payments` and `order_events` **directly** through the API. That is too loose for money and audit data, so Phase 1 moves all order writes into database functions (RPCs) and then **removes the direct write policies** (task 1.0.4).
- `payments.method` and `orders.payment_method` are free text; Phase 1 fixes the list of methods.
- The Claude Design file contains only tokens and generic components, **not these screens** (see "Design gate").

## Decisions confirmed (2026-12-03)
| Decision | Answer | How it is applied |
|---|---|---|
| Currency | Malaysian ringgit (MYR, shown "RM") | One currency constant in `src/lib/format.ts`; amounts stored as `numeric(10,2)`; display `RM 18.50` |
| UI language | English now, translatable later | All user-facing text goes through a small `t()`/message-catalogue layer from day one; only an English catalogue is written |
| Phone country code | +60 (Malaysia) | `normalize_phone` stores digits only with country code: a leading `0` becomes `60` (`012-345 6789` → `60123456789`); input already starting `+60`/`60` is kept; other international numbers are kept as typed digits. Same logic in the DB and the app |
| Payment methods | Cash, Bank transfer, Mobile money / e-wallet | Stored values `cash`, `bank_transfer`, `ewallet`; validated in the RPCs; list lives in one constant. Card is not offered (add later by updating the constant and RPC check) |

## Decision gates still open (defaults apply if undecided)
| Decision | Needed by | Default if undecided |
|---|---|---|
| "Partly paid" meaning | 1B/1D | Order is `unpaid` or `paid`; partial amounts are tracked in `payments` rows and shown as "paid X of Y"; no third status |
| Past due date | 1B | Warn, allow save |
| Who may cancel / roll back | 1D | Staff and Admin, reason required (per flow 04) |
| Order number format | 1B | Existing sequential `order_no` |

## Design gate (do first)
Generate these screens in Claude Design, using the Foodora tokens already in the app, before building each sub-phase:
- **1A:** Users list/form, Product list/form, Customer list/form/merge.
- **1B:** New Order wizard (5 steps + review), phone lookup + customer card.
- **1C:** Order list with filters, Order detail with status bar, customer history, Reorder.
- **1D:** Edit order, payment edit, reason dialog.
Fill in the UI coverage checklist in `build-plan.md` as each lands. If a design isn't ready, build from the existing tokens/components and restyle later.

## Dependency order
```
1.0 Foundations ─► 1A Admin screens ─────────────┐
       └────────► 1B Order entry ─► 1C List/detail ─► 1D Edit/payment/cancel ─► Exit check
```
1A and the 1B database work (RPCs) can run in parallel; 1C needs 1B; 1D needs 1C.

## 1.0 Foundations (shared)
1. **Form and validation stack:** add `react-hook-form` and `zod`; shared form components (field, select, money input, date-time input), toast, confirm dialog, table with empty/loading/error states.
2. **Formatting helpers:** currency, date/time, phone display in `src/lib/format.ts`; `normalizePhone()` mirrored in the DB (`private.normalize_phone`) so lookups agree.
3. **Typed data layer:** `src/api/*.ts` modules per area (products, customers, orders, users) wrapping Supabase calls with TanStack Query hooks; regenerate `src/types/database.ts` after every migration.
4. **Lock down writes:** after each RPC below exists, drop the Staff/Admin direct insert/update/delete policies on `orders`, `order_items`, `order_stops`, `stop_items`, `payments`, `order_events` and grant execute on the RPCs to `authenticated` (each RPC checks the caller's role). Update `rls.test.sql` to match.
5. **Audit helper:** `private.log_event(order_id, type, from, to, reason, details)` used by every RPC; `order_events` stays append-only.

## 1A — Admin: Products, Users, Customers
**Products** (Admin only to write; Staff read)
- List (search, active filter), add/edit form (name, price ≥ 0, active). Editing price shows "applies to new orders only". Deactivate/reactivate (no delete). Inactive products are hidden from the order form.
- DB: existing RLS covers it; add a unique case-insensitive name index (migration).

**Users** (Admin only)
- List (name, email, role, active), **Invite** dialog calling the existing `invite-user` function (name, email, role), edit role, deactivate/reactivate.
- DB: `admin_set_user(user_id, role, active)` RPC. Guards: an Admin cannot deactivate or demote themselves, and the last active Admin cannot be removed. Surface function errors (invalid email, already registered).
- Needs email shown: add a `profiles`-joined view or store `email` on `profiles` (trigger copies it from `auth.users`); decide in the task.

**Customers** (Admin + Staff)
- List (search by name/phone), view, edit, **merge duplicates**.
- DB: `merge_customers(keep_id, merge_id)` RPC (Admin only): move orders, set `merged_into`, log it, refuse if either id is already merged. Phone uniqueness already allows only one live record per number.
- **Done:** an Admin can invite a user, change a price, deactivate a product and merge two customers; non-Admins see none of the write controls and RLS refuses their API calls.

## 1B — Order entry
**Database**
- `private.normalize_phone(text)` and RPC `find_customer_by_phone(text)` (returns match + last order date).
- RPC `create_order(payload jsonb)` in one transaction:
  - customer (existing id, or create new from name/phone/address);
  - order type, due time, fee, discount, notes, payment status/method;
  - items (`product_id`, `quantity`) — **server reads the current price and name and snapshots them**; inactive products are refused;
  - for delivery: ≥ 1 stop, each with address, slot, contact and `stop_items`; the quantities per order item across stops must add up to the ordered quantity;
  - total = Σ line totals + fee − discount (must be ≥ 0), computed server-side only (`orders.total` is never taken from the client);
  - if "paid", insert a `payments` row for the total; write the `created` event; status `new`.
- Payment methods validated against the agreed list.

**UI**
- New Order wizard: Customer → Order type → Items → Pricing & payment → Notes → Review (flow 02). Live total display is client-side for convenience; the saved total is whatever the RPC returns.
- Phone lookup with live match, customer card, "Create new customer" path (flow 03). Different formats typed (`082…`, `+27…`) resolve to the same record.
- Validation: delivery needs a stop, past-date warning, inactive products blocked, unsaved-changes guard (router blocker + `beforeunload`).
- After save: go to order detail; WhatsApp/print prompts are stubbed until Phase 4.
- **Done:** a pickup and a 2-stop delivery order can be saved for a new and an existing customer; saved totals match a hand calculation; refreshing a product price afterwards does not change old orders.

## 1C — Order list and detail
- **List:** default today's orders (by `due_at`), search (customer name/phone, order no.), filters (date range, status, type, payment), pagination; Staff landing page replaces the placeholder (`/orders`), Admin dashboard gets today's count and unpaid count.
- **Detail:** header (customer, type, due, status chip), items, stops, payment block, notes, event history. **Status bar shows only the next valid status** (flow 02).
- DB: `change_order_status(order_id, new_status, reason?)` RPC with the allowed-transition table (New → Confirmed → Preparing → Ready → Out for delivery/Picked up → Completed; delivery vs pickup branches). Forward steps need no reason; going backward requires one; invalid jumps are refused. Logs every change. (Stop-driven changes arrive in Phase 2.)
- **Customer history and Reorder:** history panel on the customer card (past orders + totals); `reorder_preview(order_id)` returns items with current prices and flags lines that are inactive or whose price changed; the wizard opens pre-filled for review.
- **Done:** an order moves New → Completed through the UI, an illegal transition is refused by the database, and Reorder flags a changed price and an inactive product.

## 1D — Edit, payment update, cancel
- `update_order(order_id, payload)` RPC with **edit rules by status**: New/Confirmed → all fields; Preparing/Ready → warn, only notes, stops and payment; Completed/Cancelled → payment only. Recomputes totals, writes an event with a before/after summary.
- `record_payment(order_id, amount, method)` RPC: adds a payment row, sets `payment_status = paid` when the sum reaches the total, logs who/when. Staff and Admin only (drivers come in Phase 2).
- `cancel_order(order_id, reason)` RPC: reason required (preset list + free text); sets `cancelled`, unassigns any stops (stops set to unassigned), sets `refund_needed` if payments exist, logs the reason. Cancelling an order that is out for delivery shows a "driver is en route" warning in the UI.
- Cancelled orders stay visible in the list; a single shared SQL expression/view excludes them from every sales total later (Phase 3).
- UI: Edit form (reuse wizard components, locked fields per status), payment dialog, reason dialog with Confirm disabled until a reason is entered, "refund needed" flag.
- **Done:** matches the Phase 1 exit criterion; the audit trail shows every action with user, time and reason.

## Testing
- **Database tests** (`supabase/tests/`): extend `rls.test.sql` for the tightened policies, and add `orders.rpc.test.sql` covering totals math, price snapshot, inactive product refusal, stop-quantity check, every legal and illegal status transition, edit rules per status, payment settling, cancel with/without payments, merge customers, last-Admin guard. Same rolled-back-transaction pattern.
- **Frontend:** component tests for the order total display and form validation (Vitest + Testing Library); a short manual script for the wizard, list and edit flows on the Netlify preview, as Staff and as Admin.
- **Role sweep:** after each sub-phase, sign in as Admin, Staff and Driver and confirm nothing new leaks to Driver and Staff cannot reach Admin screens.
- Re-run the Supabase security and performance advisors after each migration.

## Risks
| Risk | Mitigation |
|---|---|
| Totals or snapshot logic drifting between UI and DB | One source of truth (RPC); UI only displays what the RPC returns |
| Multi-stop item allocation errors | Validate inside `create_order`/`update_order`; tests with 1, 2 and uneven splits |
| Staff keep direct table write access and bypass audit | Task 1.0.4 removes those policies; tested |
| Phone-format mismatches creating duplicate customers | Normalise in the DB; unique index on live customers; merge tool |
| Screens not designed yet | Design gate per sub-phase; fall back to tokens/components |
| Test data pollution in the live project | Seed only `@seed.test` users and clearly named test rows; clean up before go-live |

## Suggested task order
1. Resolve the decision gates (currency, country code, payment methods).
2. 1.0 foundations (form stack, API layer, `normalize_phone`, `log_event`).
3. 1A in parallel with the 1B RPCs (`create_order`, `find_customer_by_phone`) and their SQL tests.
4. 1B wizard, then 1C list/detail/status/reorder, then 1D.
5. Lock down direct writes, rerun all tests, deploy, run the exit check on the Netlify site.
