# 05 — Delivery Dispatch (Phase 2)

Primary role: Staff. Assign drivers and slots to the stops of delivery orders. An order can have multiple stops; each stop has its own address, slot, driver and status.

## Assign drivers
```mermaid
flowchart TD
    A[Deliveries board] --> B[Filter by date, driver, stop status]
    B --> C[List of stops: order, address, slot, driver, status]
    C --> D[Unassigned stop]
    D --> E[Assign driver]
    E --> F[Pick driver from active drivers]
    F --> G[Pick or confirm date and time slot]
    G --> H{Driver has another stop in same slot?}
    H -- Yes --> I[Warning, allow override]
    H -- No --> J[Save]
    I --> J
    J --> K[Stop status: Assigned]
    K --> L[Appears in driver's My Deliveries - see 06]
```

## Stop status model
```mermaid
stateDiagram-v2
    [*] --> Unassigned
    Unassigned --> Assigned
    Assigned --> OutForDelivery
    OutForDelivery --> Delivered
    OutForDelivery --> Failed: reason required
    Failed --> Assigned: reassign
    Assigned --> Unassigned: driver removed
```

## Order status linkage
```mermaid
flowchart TD
    A[All stops Delivered] --> B[Order status: Completed]
    C[Any stop Out for delivery] --> D[Order status: Out for delivery]
    E[Some stops Delivered, others pending] --> F[Order stays Out for delivery, shows 2 of 3 delivered]
```

## Edge cases to design
- Reassigning a stop already Out for delivery.
- Failed delivery: reason, reschedule or cancel.
- Order not yet Ready: stops can be assigned but driver can't start.
