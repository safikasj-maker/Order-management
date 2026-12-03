# 09 — WhatsApp Notifications (Phase 4)

Channel: WhatsApp. Provider and message templates are not yet decided.

```mermaid
flowchart TD
    A[Trigger] --> B{Event}
    B --> C[Order saved]
    B --> D[Order edited]
    B --> E[Order cancelled]
    B --> F[Out for delivery]
    B --> G[Ready for pickup]
    C --> H[Prompt staff: Send WhatsApp?]
    D --> H
    E --> H
    F --> H
    G --> H
    H --> I{Staff choice}
    I -- Skip --> J[No message, noted on order]
    I -- Send --> K[Preview message text]
    K --> L{Customer phone valid and WhatsApp-capable?}
    L -- No --> M[Error: fix number or skip]
    L -- Yes --> N[Send]
    N --> O{Delivered?}
    O -- Yes --> P[Order shows 'Message sent' with time]
    O -- No --> Q[Order shows 'Failed' with retry]
```

Decision: staff confirm each message after previewing it; nothing is sent automatically.

## Screens implied
Send-message dialog with preview, message status chip on order detail, optional message log.

## Open items
- WhatsApp provider, cost, and approved templates.
- Customer opt-in handling.
