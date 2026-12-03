# 08 — Print Slip and Invoice (Phase 4)

Primary role: Staff.

```mermaid
flowchart TD
    A[Order detail] --> B[Print / Export]
    B --> C{Document}
    C -- Order slip --> D[Preview: order no, customer, items, due time, stops, notes]
    C -- Invoice --> E[Preview: business header, customer, items, fee, discount, total, payment status]
    D --> F{Action}
    E --> F
    F -- Print --> G[Browser print dialog]
    F -- Save PDF --> H[Download PDF]
    F -- Send via WhatsApp --> I[See 09]
```

## Decisions
- Slip and invoice header show business name and logo.
- Multi-stop order: one slip per stop, each with that stop's items.

## Open items (not decided, do not assume)
- Tax/VAT line on the invoice.
- Currency formatting.
- Slip layout: kitchen-focused or customer-focused, or both.

## Edge cases to design
- Cancelled order: watermark "Cancelled".
- Printing from phone.
