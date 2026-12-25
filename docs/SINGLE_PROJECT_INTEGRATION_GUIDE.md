# Uzhavan Direct — Single-Project Integration Guide (`tangential-yew-pdrm3`)

Both websites share **one** Firebase project, **one** Firestore database, and **one** Firebase Authentication project:

- **Firebase Project ID**: `tangential-yew-pdrm3`
- **Firestore Database ID**: `ai-studio-f50a1f06-d37a-4df8-b60a-693e3c89fd7c`
- **Main Website**: Uzhavan Direct / AgriMart (in this workspace)
- **Delivery Website**: `https://uzhavan-direct-delivery-web.vercel.app/` (separate Vercel repo)
- **Cloud Functions Region**: `asia-south1` (Firebase Cloud Functions 2nd Generation, single default Admin SDK instance)

---

## 1. The 7 Exported Cloud Functions (2nd Gen)

Located in `/functions/src/index.ts`:

1. **`onOrderPaidCreateDeliveryRequest`** (`onDocumentWritten` on `orders/{orderId}`)
   - Automatically creates idempotent `deliveryRequests` + `trackingEvents` for COD or server-verified paid (`paymentStatus === 'paid'`) orders.
   - Never creates delivery requests for failed/cancelled payments.
   - Stores `integrationStatus: 'synced'` and `integrationRequestId` on the `orders/{orderId}` doc.
2. **`acceptDeliveryRequest`** (`onCall`)
   - Verifies auth, `users/{uid}.role`, and `deliveryPartners/{uid}.verificationStatus === 'approved'`.
   - Uses an atomic Firestore transaction across `deliveryRequests` and `deliveryAssignments` so two partners can never accept the same request.
3. **`rejectDeliveryRequest`** (`onCall`)
   - Approved partner declines a pending request (`arrayUnion` on `rejectedBy`) without closing it for others.
4. **`updateDeliveryStatus`** (`onCall`)
   - Assigned approved partner only; enforces sequential transitions:
     `accepted → pickup_confirmed → picked_up → out_for_delivery → delivered`.
   - Updates `deliveryRequests`, `deliveryAssignments`, `orders`, `sellerOrders`, `shipments`, and appends immutable `trackingEvents` (+ optional real GPS `liveLocation`).
5. **`notifyDeliveryPartners`** (`onDocumentCreated` on `deliveryRequests/{requestId}`)
   - Sends in-app notifications + FCM push alerts strictly to approved & available delivery partners.
6. **`notifyCustomer`** (`onDocumentCreated` on `trackingEvents/{eventId}`)
   - Sends a customer notification on every delivery milestone (`payment_confirmed`, `accepted`, `pickup_confirmed`, `picked_up`, `out_for_delivery`, `delivered`).
7. **`getOrderTracking`** (`onCall` — strictly read-only)
   - Returns order status, delivery requests, and tracking events to the owning customer, assigned partner, owning farmer, or Admin.

---

## 2. Deploy Cloud Functions to `tangential-yew-pdrm3`

```bash
firebase login
firebase use tangential-yew-pdrm3

# Optional: configure allowed origins / App Check toggle
cp functions/.env.example functions/.env.tangential-yew-pdrm3

# Build and deploy Cloud Functions 2nd Gen
cd functions
npm install
npm run build
cd ..

firebase deploy --only functions --project tangential-yew-pdrm3
```

> Enable Firebase App Check in the Firebase Console once both web apps have reCAPTCHA site keys, then set `ENFORCE_APP_CHECK="true"` in `functions/.env.tangential-yew-pdrm3` and redeploy functions.

---

## 3. Connect Your Separate Delivery Website (`uzhavan-direct-delivery-web.vercel.app`)

Make sure the Delivery Website points to the **exact same Firebase config** (`projectId: "tangential-yew-pdrm3"`, `firestoreDatabaseId: "ai-studio-f50a1f06-d37a-4df8-b60a-693e3c89fd7c"`). Then call the same 2nd Gen callable functions:

```ts
import { getApp } from 'firebase/app';
import { getFunctions, httpsCallable } from 'firebase/functions';

const fns = getFunctions(getApp(), 'asia-south1');

// Accept (atomic single-winner lock)
await httpsCallable(fns, 'acceptDeliveryRequest')({ requestId });

// Reject (leaves request open for others)
await httpsCallable(fns, 'rejectDeliveryRequest')({ requestId, reason: 'Distance too far' });

// Advance status: pickup_confirmed -> picked_up -> out_for_delivery -> delivered
await httpsCallable(fns, 'updateDeliveryStatus')({
  requestId,
  nextStatus: 'out_for_delivery',
  location: { lat, lng }, // optional real GPS coords
});

// Read-only tracking lookup (for customer dashboards)
const { data } = await httpsCallable(fns, 'getOrderTracking')({ orderId });
```

Listen in real time with `onSnapshot` on:
- Open requests: `query(collection(db, 'deliveryRequests'), where('status', '==', 'pending'))`
- My assigned & history: `query(collection(db, 'deliveryRequests'), where('assignedPartnerId', '==', uid))`
- Notifications: `query(collection(db, 'notifications'), where('userId', '==', uid))`

---

## 4. Security Summary

- Existing `firestore.rules` and all 25 collections were inspected and **preserved intact** (zero data deleted or overwritten).
- Single default Admin SDK instance — no cross-project keys or service account JSON files anywhere in frontend code.
- Customers have **read-only** order tracking; direct client updates to protected delivery/integration fields are rejected by Firestore rules and validated on the server by Cloud Functions.

---

## 5. End-to-End Verification Checklist

> **Status**: Main website and 2nd Gen Cloud Functions code are complete and aligned. Full integration is **not yet verified live** because the Delivery Website repository is outside this workspace and `/functions/` has not yet been deployed to `tangential-yew-pdrm3`.

1. Deploy the 7 functions above with `firebase deploy --only functions --project tangential-yew-pdrm3`.
2. Connect the separate Delivery Website to `tangential-yew-pdrm3` and the callable functions above.
3. Place a real test-mode order (Razorpay Test Mode or COD) as a Customer on the main website.
4. Confirm `deliveryRequests` is created, `orders/{id}.integrationStatus` is `synced`, and approved delivery partners receive the notification.
5. Accept the request with one approved partner; confirm a second partner receives `already-exists`.
6. Advance `pickup_confirmed → picked_up → out_for_delivery → delivered` and verify the Customer Dashboard tracking updates in real time.
