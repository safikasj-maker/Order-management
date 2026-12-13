# Phase 4 plan: Print and WhatsApp (flows 08, 09)

**Goal:** staff can print an order slip and an invoice, and send customers order messages through WhatsApp.
**Done when:** a 2-stop order prints one slip per stop and one invoice (with a "Cancelled" watermark when cancelled), and each trigger opens WhatsApp with the right message filled in and records whether staff sent or skipped it.

## Decisions confirmed
| # | Question | Decision |
|---|---|---|
| D1 | Tax line on invoices | **No tax line.** Invoice shows items, delivery fee, discount, total. A tax line can be added later if the business registers. |
| D2 | Order slip layout | **One slip per stop**: order number, customer, address, due time, that stop's items and notes. **No prices.** It serves the kitchen and the driver. |
| D3 | WhatsApp sending | **"Open in WhatsApp" link.** Staff click, WhatsApp opens with the message filled in, they press send. No provider, no cost. An automatic provider route is not part of this phase. |

## Defaults adopted (change before 4A if wrong)
| # | Question | Default |
|---|---|---|
| D4 | Paper | A4 for both, printed from the browser (Save as PDF works the same way). Thermal receipt printers are not designed for. |
| D5 | Invoice number | The order number. |
| D6 | Invoice payment details | Shows payments received and the balance, so it also works as a statement for part-paid orders. |
| D7 | Who can print and send | Admin and staff. Drivers see neither. |
| D8 | Message language | English. Staff can edit the text before opening WhatsApp. |
| D9 | Customer consent | Only order messages (confirmation, changes, cancellation, ready, out for delivery) to the number given for the order. No marketing messages. |
| D10 | "Sent" status | Staff confirm after sending ("Mark as sent") or choose "Skip". The app cannot see inside WhatsApp, so "Sent" means staff said so. |

## Sub-phases

### 4A: Business settings and print views
- **Database:** a one-row `business_settings` table (name, address, phone, invoice footer note, logo path) and a `branding` storage bucket for the logo. Admin and staff read; only admin writes. Drivers refused.
- **Admin page "Business"** (nav item): edit the details, upload and preview the logo (image type and size limits), live preview of the invoice header.
- **Print views** `/orders/:id/slip` and `/orders/:id/invoice` (admin and staff), with print-only styling that hides the app chrome. One slip page per stop; a pickup order gets one slip. The invoice shows business header and logo, customer, items, fee, discount, total, payments received and balance, payment status.
- **"Cancelled" watermark** on both when the order is cancelled.
- **Order page buttons:** Print slip, Print invoice.
- Tests: slip and invoice content builders (which stops, which items, totals match the order), watermark rule, RLS tests for settings and the logo bucket (staff read, staff cannot write, driver and signed-out refused), print preview checked in the browser on desktop and phone width.

### 4B: WhatsApp messages
- **Database:** `order_messages` (order, trigger, text, status sent or skipped, who, when), written through one RPC `log_order_message`. Admin and staff only; no direct writes.
- **Templates** for: order confirmed, order edited, order cancelled, ready for pickup, out for delivery. Each fills in the business name, order number, due time and items or total, and can be edited before sending.
- **Send dialog:** preview, an "Open in WhatsApp" button (a `wa.me` link with the customer's number and the text), then "Mark as sent" or "Skip". If the customer's number is missing or invalid, the button is disabled with the reason.
- **Order page:** a message status line per trigger (Sent / Skipped / Not sent) with who and when, and a prompt to send when a status change makes one due.
- Tests: template text for every trigger, link building (number format, encoding of line breaks, quotes and Chinese or Malay names), RPC tests for roles and for logging against cancelled orders.

### 4C: Exit check
- Re-run the new database tests and the advisors, deploy, then run the manual script: print a 2-stop order and a cancelled order, check the PDF on desktop and phone, send and skip a message.

## Risks
| Risk | Mitigation |
|---|---|
| Browser print differs between Chrome, Safari and phone | Check each; keep layout plain (no fixed heights, avoid page breaks inside a stop) |
| Logo upload abuse or huge files | Admin only, image types only, size limit, public bucket holds only the logo |
| "Sent" recorded when it wasn't sent | Wording makes clear it is staff-confirmed; skipped is recorded too |
| WhatsApp link opens with a wrong number | Use the saved canonical number; show it in the preview before opening |
| Customer message text injection (names with odd characters) | Plain text only, link-encoded, tested with quotes and non-Latin names |

## Exit check (4C)

### Automated part (done 2026-12-13)
- `supabase/tests/business-settings.test.sql`: 24 of 25 passed on the first run; the one failure was a wrong expectation (Supabase blocks direct SQL deletes on storage tables, the app deletes through the Storage API), corrected in the file. Covers who may read and change the settings and the logo bucket.
- `supabase/tests/order-messages.test.sql`: 28 of 28 passed (admin and staff only, no direct writes, text rules, history events).
- Front end: 110 tests and the production build pass (slip and invoice content, watermark rule, message wording, WhatsApp link encoding, which message is due, the send dialog).
- Security advisors: nothing new. Performance advisors: one harmless note (no index on `business_settings.updated_by`, a one-row table).
- Layout checked in the browser with sample data: slip, invoice, cancelled invoice, Business page, message panel and dialog, on desktop and phone width.

### Manual part (needs the build deployed; not done)
1. **Business page** (admin): enter the name, address, phone and a footer note; upload a PNG or JPG logo under 1 MB; confirm a 2 MB file and a `.svg` are refused; replace the logo; remove it.
2. **Slip, 2-stop order:** Print slip shows 2 sheets, each with only its own stop's items and no prices. Open the browser's print preview and check page breaks on desktop and on a phone.
3. **Invoice:** Print invoice shows the logo, items, fee, discount, total, paid and balance; Save as PDF opens correctly.
4. **Cancelled order:** both documents carry the CANCELLED watermark and the invoice shows no balance due.
5. **Staff** can print and send; a **driver** cannot reach `/orders/<id>/slip`, `/invoice` or `/admin/business`.
6. **Messages:** a new order prompts for the confirmation; "Open in WhatsApp" opens WhatsApp with the right number and text; "Mark as sent" is disabled until WhatsApp was opened; Skip works; the order page shows who and when; History lists the events. Try a customer with a bad phone number.
7. Move a pickup order to Ready and a delivery order to Out for delivery: the matching message is prompted. Edit an order after confirming: "order changed" is prompted. Cancel an order: the cancellation message is prompted.
