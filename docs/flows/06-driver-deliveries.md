# 06 — Driver: My Deliveries (Phase 2)

Primary role: Driver, mostly on a phone. Sees only stops assigned to them.

```mermaid
flowchart TD
    A[Driver login] --> B[My Deliveries: today, sorted by slot]
    B --> C[Tap a stop]
    C --> D[Stop detail: customer name, phone, address, items, notes, payment status, amount]
    D --> E[Tap-to-call / open address in maps]
    D --> F{Order Ready?}
    F -- No --> G[Start disabled: 'Not ready yet']
    F -- Yes --> H[Start delivery: status Out for delivery]
    H --> I{Outcome}
    I -- Delivered --> P{Order unpaid?}
    P -- Yes --> Q[Record payment: amount collected + method]
    P -- No --> J
    Q --> J[Mark Delivered, time recorded]
    I -- Could not deliver --> K[Pick reason, optional note] --> L[Status Failed, staff alerted]
    J --> M[Back to list, next stop]
    L --> M
    B --> N[Switch to other dates: upcoming and history]
```

## Screens implied
My Deliveries list (mobile-first), Stop detail with large action buttons, Failure reason sheet.

## Edge cases to design
- No deliveries assigned: empty state.
- Stop reassigned or order cancelled while open: banner and removed from list.
- Unpaid order: show "unpaid" and amount due clearly; the driver can record payment on delivery. Payment change is logged with the driver's name.
- Multi-stop unpaid order: decide which stop collects payment (not yet decided).
- Offline or slow connection when marking delivered: retry state.
