# Phase 2 plan: Delivery (flows 05, 06)

**Goal:** staff dispatch delivery stops to drivers; drivers complete them on their phones.
**Done when:** a 2-stop order is assigned to two drivers, each completes their stop, and the order completes by itself; a failed stop alerts staff and can be reassigned.

## Where we start (already built in Phase 0/1)
- `order_stops` (seq, address, contact, slot_start/slot_end, driver_id, status, failure_reason, delivered_at) and `stop_items` exist; `create_order` / `update_order` write stops as `unassigned`.
- RLS: drivers see only their own stops (and the order and items behind them); staff can update stops (driver assignment), drivers can update only their own stop's status columns (guard trigger). Drivers cannot see customers, payments or events.
- `change_order_status` moves orders along the chain. For delivery: Ready, Out for delivery, Completed.
- `cancel_order` already unassigns a cancelled order's stops.
- `update_order` resets driver assignment when stops are replaced (Phase 2 must warn about this).

## Decisions confirmed
| # | Question | Decision |
|---|---|---|
| D1 | Which stop collects payment on an unpaid multi-stop order? | **Staff only.** Drivers never collect or record payments. Staff record them on the order page (Phase 1D `record_payment`). No collect-payment function or driver payment screen is built. |
| D2 | Who moves a delivery order to Out for delivery / Completed? | **The stops do it automatically** (any stop out → order Out for delivery; all stops delivered → Completed). Staff keep Confirm, Preparing, Ready. Staff can still use a manual override with a reason if a stop can never be completed. |

## Defaults adopted (not yet challenged; change before 2A if wrong)
| # | Question | Default |
|---|---|---|
| D3 | When can a driver press Start? | Only when the order is Ready (and the stop is assigned to them). |
| D4 | What does a same-slot conflict mean? | The same driver already has another stop whose time window overlaps. Staff see a warning and can override. |
| D5 | Failed stop | Driver picks a reason; staff are alerted on the board; the order stays Out for delivery until staff reassign (stop goes back to Assigned/Unassigned) or cancel. |

## Sub-phases

### 2A: Database (rules live in the DB, with tests)
- **Stop state machine** in one function `change_stop_status(stop_id, new_status, reason?)`: Unassigned, Assigned, Out for delivery, Delivered / Failed (reason required); Failed can be reassigned. Drivers may only act on their own stops; staff/admin can act on any (logged). Start refused unless the order is Ready.
- **Assignment RPCs**: `assign_stop(stop_id, driver_id, override?)` returns a conflict warning unless `override`; `unassign_stop(stop_id)`; reassign = assign again (event logged with old and new driver). Only active drivers can be assigned.
- **Order linkage** (trigger or inside the RPCs): any stop Out for delivery → order Out for delivery; all non-cancelled stops Delivered → order Completed; progress "2 of 3 delivered" computed for the UI. Logged as order events with the stop as the cause.
- **No driver payment function** (D1). The driver's stop card shows whether the order is paid or has a balance, as a note for the driver only, with no collect button.
- **Events**: stop events (assigned, started, delivered, failed with reason, reassigned) written to `order_events` (details carry stop number and driver).
- **Lock down**: drop the direct staff and driver UPDATE policies on `order_stops` once the RPCs exist (keep SELECT policies); drivers read through RLS, write only through RPCs.
- **Realtime**: enable realtime on `order_stops` (RLS still applies, so drivers receive only their own changes).
- Tests (`supabase/tests/stops.test.sql`): every legal and illegal stop transition, driver cannot touch another driver's stop, Start refused when the order is not Ready, assign conflict warning and override, linkage to order status, driver cannot record payments, cancelled order stops, role and anon refusals.

### 2B: Staff Deliveries board
- New nav item "Deliveries" (admin + staff): list of stops by date, filters (date, driver, stop status, unassigned only), columns order #, stop, address, slot, driver, status.
- Assign / reassign / unassign from the row, with the conflict warning and override.
- Failed stops highlighted at the top with the reason; "N of M delivered" per order; link to the order.
- Order detail shows stops with their driver and status, and progress; a warning when editing stops that have a driver.

### 2C: Driver My Deliveries (mobile-first)
- Today sorted by slot, tabs for Upcoming and History; stop card with address, contact, items, notes, slot.
- Tap-to-call (`tel:`), open in maps (a maps link built from the address), Start (disabled with a reason until the order is Ready), Delivered, Failed (reason sheet). No payment actions (D1).
- Banners for reassigned and cancelled stops; clear retry state when a status update is slow or offline.

### 2D: Realtime, polish, exit check
- Realtime subscriptions: staff board updates when drivers change stops; drivers see new assignments and reassignments without refreshing.
- Role sweep: driver sees only own stops, cannot reach staff pages, cannot read customers or payments.
- Re-run all DB tests and the advisors; deploy; run the exit check on the Netlify site with Test Staff, Test Driver and a second driver.

## Testing
- DB tests as above, same rolled-back-transaction pattern.
- Front-end tests for the driver stop card states (Start disabled, reason sheet) and the board filters.
- Manual script on the live site: staff creates a 2-stop order, assigns two drivers, each driver completes, order completes; a failed stop is reassigned.

## Risks
| Risk | Mitigation |
|---|---|
| Two actors change the same stop at once | RPCs lock the stop row and re-check the status; the UI shows the current state after a refusal |
| Driver sees data they should not | Reads stay RLS-only; writes only via RPCs; DB tests for every driver action |
| Order status and stop status drift | One place (the RPCs) updates both in one transaction; tests assert the linkage |
| Needs a second test driver | Create `driver2@seed.test` the same way as the first; removed before go-live with the other seed users |
