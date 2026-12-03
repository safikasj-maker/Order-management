# 03 — Repeat Customer Order (Phase 1)

Primary role: Staff. A known customer calls; staff find them by phone and reuse their details.

```mermaid
flowchart TD
    A[New Order] --> B[Type phone number]
    B --> C{Match found?}
    C -- One match --> D[Customer card: name, address, contact, last order date]
    C -- No match --> E[Offer: Create new customer - see 02]
    D --> F{Details still correct?}
    F -- Yes --> G[Continue to order type and items]
    F -- No --> H[Edit customer details] --> I[Save to customer record] --> G
    D --> J[View customer history]
    J --> K[List of past orders + totals]
    K --> L{Reorder a past order?}
    L -- Yes --> M[Copy items into new order, prices refreshed to current menu] --> N[Review quantities and date]
    L -- No --> G
    N --> G
```

## Screens implied
Phone lookup field with live match, Customer card, Customer history panel, "Reorder" action.

## Edge cases to design
- Phone number typed in different formats.
- Reordered item now inactive or price changed → flag line items.
- Same phone number, different delivery address → address chosen per stop.
