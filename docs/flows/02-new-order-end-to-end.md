# 02 — New Order, End to End (Phase 1)

Primary role: Staff. A new customer calls; staff capture the order, payment is recorded at entry, and the order moves through the status flow.

## Order entry
```mermaid
flowchart TD
    A[Staff taps New Order] --> B[Step 1: Customer]
    B --> B1[Enter phone number]
    B1 --> B2{Existing customer?}
    B2 -- Yes --> B3[Auto-fill name, address, contact] --> C
    B2 -- No --> B4[Enter name, address, contact] --> C
    C[Step 2: Order type] --> C1{Delivery or Pickup?}
    C1 -- Pickup --> C2[Set pickup date/time]
    C1 -- Delivery --> C3[Add one or more stops]
    C3 --> C4[Per stop: address, date, time slot, items for that stop]
    C2 --> D
    C4 --> D
    D[Step 3: Items] --> D1[Pick product from menu + quantity]
    D1 --> D2[Line total auto-calculated]
    D2 --> D3{Add more items?}
    D3 -- Yes --> D1
    D3 -- No --> E
    E[Step 4: Pricing and payment] --> E1[Delivery fee, discount]
    E1 --> E2[Order total auto-calculated]
    E2 --> E3[Payment status: Paid / Unpaid]
    E3 --> E4{Paid?}
    E4 -- Yes --> E5[Select payment method]
    E4 -- No --> F
    E5 --> F
    F[Step 5: Notes] --> G[Review summary]
    G --> H{Valid?}
    H -- No --> I[Highlight missing fields] --> B
    H -- Yes --> J[Save order: status New]
    J --> K[Prompt: Send WhatsApp confirmation? / Print slip?]
    K --> L[Order detail screen]
```

## Status progression after saving
```mermaid
flowchart LR
    New --> Confirmed --> Preparing --> Ready
    Ready -->|Delivery| OutForDelivery[Out for delivery] --> Completed
    Ready -->|Pickup| PickedUp[Picked up] --> Completed
```

## Order list (entry point to the above)
```mermaid
flowchart TD
    A[Order list] --> B[Search by customer or order number]
    A --> C[Filter: date, status, type, payment]
    A --> D[Tap order] --> E[Order detail]
    E --> F[Change status button, next valid status only]
    E --> G[Edit / Cancel - see 04]
    E --> H[Assign driver - see 05]
    E --> I[Print slip / invoice - see 08]
```

## Screens implied
New Order wizard (5 steps + review), Order list with filters, Order detail with status action bar.

## Edge cases to design
- Delivery order with no stop added → blocked.
- Due date/time in the past → warning.
- Inactive product not selectable.
- Multi-stop: totals still show one order total; each stop lists its own items.
- Unsaved changes warning when leaving the form.
