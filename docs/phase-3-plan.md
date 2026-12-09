# Phase 3 plan: Sales tracking and reports (flow 07)

**Goal:** Admin sees sales reports and can export them.
**Done when:** totals match a manual sum of known data, exports open correctly in Excel, and Staff and Drivers cannot open Reports or call the report functions.

## Decisions confirmed
| # | Question | Decision |
|---|---|---|
| D1 | Which date does a sale count on? | **The order date** (the day the order was entered), not the due date. |
| D2 | Which orders count? | **All orders that are not cancelled**, whatever their status. |

## Defaults adopted (change before 3A if wrong)
| # | Question | Default |
|---|---|---|
| D3 | Day boundaries | Malaysia time (Asia/Kuala_Lumpur). Weeks start on Monday. |
| D4 | What is "sales"? | The order total (items + delivery fee − discount), paid or not. Collected and outstanding amounts are shown beside it. |
| D5 | Best sellers | Quantity and item value at the price saved on the order. Delivery fee and order discount are not split across items, so this will not add up to the sales total. |
| D6 | Unpaid orders | Not cancelled and balance above zero (total minus recorded payments). Age is days since the order date. |
| D7 | Repeat buyer | A customer with 2 or more orders that are not cancelled. |

## Sub-phases

### 3A: Database
- Admin-only functions, one per report: sales by day, week or month for a date range (orders, sales, collected, outstanding); best sellers; customers (orders, spend, last order date); unpaid orders with age; dashboard counts.
- Each refuses Staff, Driver and signed-out callers.
- Add an index on `orders(created_at)`. The other indexes the build plan lists already exist.
- Tests (`supabase/tests/reports.test.sql`, rolled back): totals against a hand-worked data set, cancelled orders excluded, midnight and week boundaries in Malaysia time, partial payments, role refusals, and a timing check with 10,000 generated orders.

### 3B: Reports page (Admin)
- New nav item "Reports": tabs for Sales, Best sellers, Customers, Unpaid.
- Date range picker (Today, This week, This month, Custom), a bar chart for sales, loading and empty states.
- Unpaid rows open the order, where payment is recorded as now.
- Export CSV and Excel of what is on screen, with the active filters. Cells starting with `=`, `+`, `-` or `@` are neutralised so a customer name cannot run as a formula.

### 3C: Admin dashboard
- Replaces the placeholder: orders due today, sales entered today, unpaid count and amount, failed delivery stops. Each links to its list.

### 3D: Exit check
- Re-run the report tests and the advisors, deploy, and compare the reports on the live site with a hand sum of a few known orders.

## Risks
| Risk | Mitigation |
|---|---|
| "Sales today" (order date) is confused with "orders due today" | Label both plainly on the dashboard and say "by order date" on Reports |
| Editing an order changes past figures | Expected: totals follow the order as it is now, on its original order date |
| Test orders distort the figures | Clear test data before the exit check or before go-live |
