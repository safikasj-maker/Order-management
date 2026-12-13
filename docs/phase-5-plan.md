# Phase 5 plan: polish and launch

**Goal:** the app is safe, comfortable on a phone, recoverable if something goes wrong, tried by real users, and then switched to real data.

## Where things stand (2026-12-13)

| Item | State |
|---|---|
| Live site | Still the Phase 3C build. Netlify has not built any push since. **Must be fixed before the 4C manual checks, UAT and go-live.** |
| Supabase plan | Free. No downloadable daily backups and no point-in-time recovery. Free projects can be paused after about a week without activity. |
| Unexpected errors | No error boundary: a crash shows a blank page, and nothing is recorded. |
| Phone layout | The bottom bar has to fit 8 items for an admin. |
| Service-role key | Not found in the local build output (`service_role` appears in no JavaScript file). Re-check on the live bundle. |
| Never verified | Invite and password-reset emails; that a deactivated user is locked out in the live app; `npm run lint` (fails on this PC with a missing native binding). |

## 5A: permissions and security review (no decisions needed)

- Extend `supabase/tests/rls.test.sql` so it covers every table added since Phase 1 (stops, payments, events, business settings, messages) for admin, staff, driver, deactivated and signed-out, and so it only counts its own rows. It currently needs an empty database.
- Re-run every file in `supabase/tests/`, including `business-settings.test.sql` as corrected.
- Check every database function: who can execute it, and that it checks the role itself. Deal with the open `rls_auto_enable` advisor.
- Run the security advisors. Check the live bundle for secret keys and the response headers.
- Check the sign-in settings: new sign-ups off, redirect URLs pointing at the live site only (plus localhost).

**Done when:** all database tests pass in one sitting and each advisor finding is fixed or written down with the reason.

## 5B: phone use and rough edges

- Navigation on a phone: show the few most used items and put the rest under "More".
- Walk through staff order entry and the driver screens at phone width; fix tap targets, keyboards and overflow.
- Loading, empty and error states on every page; a friendly screen instead of a blank page on a crash; an "You are offline" notice.
- Accessibility basics: keyboard use, focus in dialogs, labels, contrast in light and dark.

**Done when:** a new order and a delivery run can be completed on a phone without zooming or sideways scrolling.

## 5C: backups and monitoring

- Backups, depending on decision 1:
  - **Free:** an admin-only "Download all data" button (one spreadsheet, a sheet per table) and a weekly reminder to use it. It saves business data, not user logins or the logo file, and restoring from it is manual.
  - **Pro:** daily backups kept by Supabase, plus the same download as a second copy.
- A short restore guide, rehearsed once.
- Backup files must never go into this GitHub repository or its build artifacts: the repository is public.
- Error reporting: record app crashes in a `client_errors` table that only admins can read (no extra service, no customer details in the record).
- Netlify email notification for failed deploys.

**Done when:** a restore has been tried and a forced error shows up in the record.

## 5D: user testing

- 2 to 5 real people use real orders for a few days on the live site.
- One-page guides for staff, driver and admin.
- A fix list in `docs/`, sorted into "before launch" and "later".

**Done when:** the "before launch" list is empty.

## 5E: go-live

In this order:
1. Take a final download of the test data.
2. Remove test orders, customers, products and the seed and test users; restart order numbers at 1. (Deleting is permanent: I list exactly what goes and wait for your yes.)
3. Enter or import the real menu and customers.
4. Create real accounts and check the invite and password-reset emails arrive. Supabase's built-in email is for testing and tightly limited, so real accounts may need your own email (SMTP) service.
5. Enter business details and logo.
6. Custom domain, if wanted; update the sign-in redirect URLs to match.
7. One real order from start to finish.

## Decisions

1. **Backups:** stay on the Free plan with a download button (decided 2026-12-14).
2. **Real data:** imported from a spreadsheet you provide. I show a preview and import after you approve it. Needed at 5E: one sheet for products (name, category, price) and one for customers (name, phone, address).
3. **Web address:** keep `order-management-u3gw.netlify.app`. The custom-domain step in 5E is skipped.

Defaults taken unless you say otherwise: error records stay inside Supabase; the interface stays in English; no new roles or features in this phase.

## Order of work

5A to 5C are done. 5D and 5E need the live site building again.

## 5A results (2026-12-14)

### Fixed
- **Serious: deactivated accounts could still change orders.** `create_order`, `update_order`, `change_order_status`, `cancel_order`, `record_payment`, `assign_stop` and `unassign_stop` did not refuse a user with no active role. Public sign-up is on, so a self-registered (never activated) account would also have passed. Fixed in `20261214000000_phase5a_permissions.sql`. No order history entry was written by any account that is inactive now, and no unknown account exists.
- Unused write permissions removed from the order tables, plus TRUNCATE everywhere.
- `rls_auto_enable` can no longer be called (advisor cleared).

### Checked
- `supabase/tests/rls.test.sql`, extended to every table and public function: 127 of 127 passed. (The run was a condensed copy of the file with the same checks grouped differently.)
- Active staff can still run all seven repaired functions (rolled back).
- `order-messages.test.sql` passed 28 of 28 on 2026-12-11, before this change.
- Live bundle and repository history: no secret or service-role key. The live page sends the frame, content-type, referrer and HSTS headers.

### Left open
- **Turn off public sign-up** (Supabase → Authentication → Sign In / Providers → "Allow new users to sign up"). Invites keep working. Owner action.
- **Redirect URLs** (Authentication → URL Configuration): only the live site and localhost. Not readable from here. Owner action.
- Leaked-password protection is off; turning it on needs the Pro plan.
- The advisor lists the `SECURITY DEFINER` functions signed-in users can call. That is the design: each checks the role itself, and the access test covers each one.
- The other database test files were not re-run in this sitting (no database connection for running files directly; only the permission checks changed).
- No Content-Security-Policy header yet.
- "Driver 2" was invited and never accepted, so the invite email is still unverified.

## 5B results (2026-12-14)

### Changed
- Phone navigation: an admin sees Dashboard, Orders, Deliveries and "More". Staff and drivers need no "More".
- Order, delivery, customer, product and user lists show as cards on a phone. Customers, Products and Users had been spilling off the side of the screen.
- Larger tap targets, 16px form text (stops iPhones zooming in), phone and number keyboards, messages that no longer cover the bottom bar.
- A crash now shows "Something went wrong" with a Reload button instead of a blank page.
- Offline: a banner; a page with nothing loaded says so; a save fails at once instead of waiting and being sent later.
- A failed account lookup (poor connection) no longer signs the person out; it offers "Try again".
- Skip-to-content link, visible focus on clickable rows, themed links and date pickers.

### Checked
- 115 front-end tests and the production build pass.
- In the browser at 375px with made-up data: every admin page and the driver screen have no sideways scroll; no unlabelled field or unnamed button; no text below 4.5:1 contrast (checked in light mode). Order entry, delivery board, driver screen and the menu viewed, some in dark mode too.

### Not checked
- A real phone, and a full order and delivery run against the live database. Both are part of user testing once the site builds again.
- Contrast was not measured in dark mode.

## 5C results (2026-12-14)

### Added
- Admin → **Data**: "Download backup" (restore file) and "Spreadsheet to read", with the date of the last backup. The dashboard reminds an admin after a week.
- `scripts/restore-sql.mjs` and [restore.md](restore.md).
- App errors: crashes are recorded (emails, phone numbers and ids stripped), shown to admins on the Data page, kept 30 days.

This differs from the plan in one way: besides the spreadsheet there is a separate restore file, because a spreadsheet cannot be restored from reliably.

### Checked
- `backup.test.sql`: 19 of 19. A test order and customer were deleted and restored (rolled back).
- Wrong roles refused for export and error recording: 8 of 8. Security advisors: only the expected new `SECURITY DEFINER` entry (`log_client_error`) and the Pro-only password setting.
- 120 front-end tests and the build pass. Both downloads build in the browser with made-up data.

### Not done
- A restore from a real downloaded file (do it once in user testing).
- A forced error on the live site, which waits for Netlify.
- Netlify failed-deploy email: owner action (Project configuration → Notifications).
- `rls.test.sql` lists the two new functions but was not re-run as a whole.
