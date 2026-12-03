# 07 — Sales Reports and Export (Phase 3)

Primary role: Admin.

```mermaid
flowchart TD
    A[Reports] --> B{Report type}
    B --> C[Sales totals]
    B --> D[Best sellers]
    B --> E[Customer history / repeat buyers]
    B --> F[Unpaid orders]
    C --> C1[Pick range: day / week / month / custom]
    C1 --> C2[Totals, order count, delivery fees, discounts, chart]
    D --> D1[Pick range] --> D2[Products ranked by quantity and revenue]
    E --> E1[Search customer or list repeat buyers] --> E2[Order count, total spent, last order] --> E3[Open customer order history]
    F --> F1[List unpaid orders: customer, due date, amount, age] --> F2[Open order to update payment - see 04]
    C2 --> G[Export]
    D2 --> G
    E2 --> G
    F1 --> G
    G --> H{Format}
    H -- CSV --> I[Download file]
    H -- Excel --> I
```

## Rules to reflect in the design
- Cancelled orders excluded from sales totals.
- Totals use price snapshots on order items, not current menu prices.
- Staff and Driver cannot open Reports.

## Edge cases to design
- Empty range: "no orders for this period".
- Large date range: loading state.
- Export respects the active filters.
