# Order Management App — Overview Plan

## 1. Purpose
A web app for a food/bakery/catering business to capture orders, manage them through preparation and delivery, and keep all order data for sales reporting.

## 2. Confirmed requirements (from Q&A)
| Area | Decision |
|---|---|
| Business | Food / bakery / catering (made-to-order, date/time matters) |
| Users | Small team (2–5), separate logins with roles |
| Platform | Web app (browser, phone + PC) |
| Storage | Cloud database |
| Intake | Staff enter orders manually |
| Products | Fixed product menu with prices; total auto-calculated |
| Delivery | Delivery and pickup, with own drivers assigned to orders |
| Payment | Paid/unpaid status, payment method, delivery fee / discount |
| Reports | Daily/weekly/monthly sales, best sellers, customer history/repeat buyers, unpaid orders |
| Extras | Print/export order slip or invoice; export reports to Excel/CSV; customer notifications |
| Core fields | Name, Address, Contact, Order (items), Quantity, Total |

## 3. Modules
1. **Order intake** — form: customer (name, address, contact), items from menu + quantity, delivery/pickup, date/time, fee/discount, payment status/method, notes. Auto-total.
2. **Order management** — order list with search/filter (date, status, customer); status flow: New → Confirmed → Preparing → Ready → Out for delivery / Picked up → Completed (+ Cancelled); edit, print slip/invoice.
3. **Delivery management** — assign driver, delivery date/time slot, status, driver's own "my deliveries" view.
4. **Sales tracking & reports** — totals by day/week/month, best sellers, customer history, unpaid orders; export CSV/Excel.
5. **Admin** — product menu and prices, users and roles, customer records.
6. **Notifications** — order confirmation to customer (channel TBD, see open questions).

## 4. Roles
- **Owner/Admin**: everything, including reports, menu, users.
- **Staff**: create/edit orders, customers, assign deliveries, mark payments.
- **Driver**: sees only assigned deliveries; updates delivery status.

## 5. Data model (draft)
- `customers` (id, name, address, contact)
- `products` (id, name, price, active)
- `orders` (id, customer_id, order_type [delivery/pickup], due_datetime, status, delivery_fee, discount, total, payment_status, payment_method, notes, created_by, created_at)
- `order_items` (id, order_id, product_id, unit_price snapshot, quantity, line_total)
- `deliveries` (id, order_id, driver_id, slot, status, delivered_at)
- `users` / profiles (id, name, role)

Price is snapshotted on order items so later menu price changes don't alter past sales.

## 6. Proposed tech (to confirm — not yet decided)
Supabase (Postgres + Auth + row-level security for roles) with a browser front end (e.g. React/Next.js or a simple framework). Hosting: Netlify or similar. Alternatives to be discussed before build.

## 7. Phases
- **Phase 0 – Setup**: confirm stack, create DB schema, auth and roles.
- **Phase 1 – MVP (intake + management)**: menu admin, customers, order form with auto-total, order list/filter/status, payment fields.
- **Phase 2 – Delivery**: driver assignment, slots, driver view.
- **Phase 3 – Sales tracking**: reports (sales totals, best sellers, customer history, unpaid), CSV/Excel export.
- **Phase 4 – Output & notifications**: printable slip/invoice, customer notifications.
- **Phase 5 – Polish**: mobile UX, backups, permissions review, user testing.

## 8. Open questions
- Notification channel: SMS, WhatsApp, or email? (cost and provider differ)
- Invoice/slip content: business name, logo, tax/VAT?
- Currency and language of the UI?
- Does one order need multiple delivery addresses or stops?
- Do customers need a lookup/auto-fill when repeat buyers call?
- Stock/ingredient tracking: out of scope unless requested.
- Budget and target timeline?

## 9. Out of scope (for now)
Customer self-ordering portal, online payments, inventory/ingredient tracking, route optimization.
