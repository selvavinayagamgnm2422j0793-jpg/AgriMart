# AgriMart Security Specification

## 1. Data Invariants
1. A user cannot self-assign `role: "admin"` during registration or profile updates.
2. Only `approved` farmers (verified by Admin in `farmerProfiles/{uid}`) can publish `active` products to `products`.
3. A farmer can only update or delete their own products (`resource.data.sellerId == request.auth.uid`) and cannot alter `sellerId`, `storeId`, or `createdAt`.
4. Customers can only read/write their own `carts/{uid}`, `wishlists/{uid}`, `addresses`, `orders`, and `supportTickets`.
5. Each `sellerOrder` is visible only to its `sellerId`, its `customerId`, its assigned `deliveryPartnerId`, or an `admin`.
6. Payment verification statuses (`paid`, `refunded`), commissions, payouts, and audit logs cannot be arbitrarily modified by non-admin users.
7. Every public `list` query on `products` restricts unauthenticated/non-owner visitors to `status == 'active'`, and `stores` restricts to `approved == true`.
8. Document IDs match `^[a-zA-Z0-9_\-]+$` (max 128 chars) and all strings/arrays enforce size limits.

## 2. Adversarial "Dirty Dozen" Payloads Blocked
1. Self-signup with `{ role: "admin" }` -> DENIED by `users` create rule.
2. Updating own `users/{uid}` with `{ role: "admin" }` -> DENIED by `affectedKeys().hasOnly(['fullName','phone','updatedAt'])`.
3. Spoofed admin email with `email_verified: false` -> DENIED by `request.auth.token.email_verified == true`.
4. Unapproved farmer publishing `{ status: "active" }` product -> DENIED by `isApprovedFarmer()`.
5. Farmer A editing Farmer B's product -> DENIED by `existing().sellerId == request.auth.uid`.
6. Injecting shadow field `{ isVerified: true }` on product update -> DENIED by `hasOnly(...)`.
7. Injecting 100KB string in `products.name` or ID path -> DENIED by `isValidId()` and `.size() <= 140`.
8. Customer reading another customer's `users/{otherId}` or `orders` -> DENIED by `customerId == request.auth.uid`.
9. Customer modifying `orders.paymentStatus` to `"paid"` -> DENIED by status/admin gate.
10. Non-admin modifying `settings/marketplace` commission rate -> DENIED by `isAdmin()`.
11. Unassigned delivery partner updating someone else's `shipments/{id}` -> DENIED by `existing().deliveryPartnerId == request.auth.uid`.
12. Farmer deleting another farmer's `payouts` or writing `auditLogs` -> DENIED by `isAdmin()`.
