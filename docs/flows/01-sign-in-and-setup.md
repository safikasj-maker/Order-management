# 01 — Sign-in and Initial Setup (Phase 0)

Roles: Admin, Staff, Driver. Covers login, role-based landing pages, and Admin setup of menu and users.

## Sign-in and role routing
```mermaid
flowchart TD
    A[Open app] --> B[Login screen: email + password]
    B --> C{Credentials valid?}
    C -- No --> D[Inline error, retry]
    D --> B
    C -- Yes --> E{Role}
    E -- Admin --> F[Dashboard: today's orders, unpaid count, quick links to Reports/Admin]
    E -- Staff --> G[Order list for today + New Order button]
    E -- Driver --> H[My Deliveries]
    B --> I[Forgot password]
    I --> J[Enter email] --> K[Reset link sent] --> B
```

## Admin: first-time setup
```mermaid
flowchart TD
    A[Admin first login] --> B[Admin area]
    B --> C[Users]
    B --> D[Product menu]
    B --> E[Customers]
    C --> C1[Add user: name, email, role]
    C1 --> C2[Invite sent / temporary password]
    C --> C3[Edit role or deactivate user]
    D --> D1[Add product: name, price, active]
    D --> D2[Edit price - past orders keep old price]
    D --> D3[Deactivate product - hidden from order form]
    E --> E1[View / edit / merge customer records]
```

## Screens implied
Login, Forgot password, Admin dashboard, Staff order list, Driver deliveries, Users list/form, Product list/form, Customer list/form.

## Edge cases to design
- Driver or Staff opening an Admin URL → "no access" screen.
- Deactivated user attempting login.
- Product with price change shows a note: "applies to new orders only".
