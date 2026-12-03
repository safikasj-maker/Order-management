# 04 — Order Edit, Payment Update and Cancel (Phase 1)

Roles: Staff and Admin. Cancelling or moving a status backwards requires a reason.

## Edit order
```mermaid
flowchart TD
    A[Order detail] --> B[Edit]
    B --> C{Status}
    C -- New / Confirmed --> D[All fields editable]
    C -- Preparing / Ready --> E[Warning: kitchen already started] --> F[Limited edit: notes, stops, payment]
    C -- Completed / Cancelled --> G[Read-only, payment fields only]
    D --> H[Save] 
    F --> H
    H --> I[Totals recalculated]
    I --> J[Change logged: who, when]
    J --> K{Customer-visible change?}
    K -- Yes --> L[Prompt: send WhatsApp update - see 09]
    K -- No --> M[Back to order detail]
    L --> M
```

## Update payment on an existing order
```mermaid
flowchart TD
    A[Order detail: payment unpaid] --> B[Edit payment]
    B --> C[Set status Paid + method]
    C --> D[Save, logged with user and time]
```
Payment is recorded at order entry; later settlement can be done by Staff here or from the unpaid report, or by the Driver on delivery (see 06).

## Cancel or roll back status
```mermaid
flowchart TD
    A[Order detail] --> B{Action}
    B -- Cancel --> C[Reason dialog: required text or preset reason]
    B -- Step status back --> D[Reason dialog: required]
    C --> E{Reason entered?}
    D --> E
    E -- No --> F[Confirm disabled]
    E -- Yes --> G[Confirm]
    G --> H[Status updated, reason and user stored]
    H --> I{Cancelled order has driver or stops?}
    I -- Yes --> J[Unassign driver, notify driver view]
    I -- No --> K[Done]
    J --> K
    K --> L[Prompt: send WhatsApp cancellation notice - see 09]
```

## Edge cases to design
- Cancelled order already marked Paid → show a "refund needed" flag (refund handling itself is out of scope).
- Cancelled orders stay visible in the list, excluded from sales totals.
- Out for delivery orders: cancelling warns that the driver is en route.
