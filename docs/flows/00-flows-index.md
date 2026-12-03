# UI/UX Flows — Index

Source: [overview-plan.md](../overview-plan.md). Each file below is one end-to-end user journey, written as Mermaid diagrams for use as input to Claude Design.

## Decisions applied (from Q&A)
| Topic | Decision |
|---|---|
| File split | By user journey |
| Format | Mermaid flow diagrams |
| Scope | All phases 0–5 |
| Notification channel | WhatsApp |
| Customer lookup | By phone number only (auto-fills name, address, contact) |
| Delivery stops | Multiple stops per order, each with own address, slot, driver, status |
| Cancel / status rollback | Staff and Admin, a reason is required and stored |
| Payment recording | At order entry (paid/unpaid, method, fee, discount) |

| Settling unpaid orders | Staff (order or unpaid report) and Driver (on delivery) can record payment later |
| WhatsApp sending | Staff confirm each message with a preview |
| Multi-stop slips | One slip per stop |
| Invoice/slip header | Business name and logo shown |

## Roles
- **Admin (Owner)**: everything.
- **Staff**: orders, customers, deliveries, payments.
- **Driver**: only own assigned stops; updates stop status.

## Journeys
| # | File | Phase | Primary role |
|---|---|---|---|
| 01 | [01-sign-in-and-setup.md](01-sign-in-and-setup.md) | 0 | All / Admin |
| 02 | [02-new-order-end-to-end.md](02-new-order-end-to-end.md) | 1 | Staff |
| 03 | [03-repeat-customer-order.md](03-repeat-customer-order.md) | 1 | Staff |
| 04 | [04-order-edit-and-cancel.md](04-order-edit-and-cancel.md) | 1 | Staff / Admin |
| 05 | [05-delivery-dispatch.md](05-delivery-dispatch.md) | 2 | Staff |
| 06 | [06-driver-deliveries.md](06-driver-deliveries.md) | 2 | Driver |
| 07 | [07-sales-reports-and-export.md](07-sales-reports-and-export.md) | 3 | Admin |
| 08 | [08-print-slip-and-invoice.md](08-print-slip-and-invoice.md) | 4 | Staff |
| 09 | [09-whatsapp-notifications.md](09-whatsapp-notifications.md) | 4 | System / Staff |

## Order status model (shared by all flows)
```mermaid
stateDiagram-v2
    [*] --> New
    New --> Confirmed
    Confirmed --> Preparing
    Preparing --> Ready
    Ready --> OutForDelivery: delivery order
    Ready --> PickedUp: pickup order
    OutForDelivery --> Completed
    PickedUp --> Completed
    New --> Cancelled: reason required
    Confirmed --> Cancelled: reason required
    Preparing --> Cancelled: reason required
    Ready --> Cancelled: reason required
```

## Open items still unresolved (do not assume in design)
- Tax/VAT line on the invoice.
- Currency and UI language.
- Budget and timeline.
- WhatsApp provider and message templates (see 09).
