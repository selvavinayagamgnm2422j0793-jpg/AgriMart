# Connecting the Separate Uzhavan Direct Delivery Website

External Delivery Web App URL: `https://uzhavan-direct-delivery-web.vercel.app/`

This guide connects your existing separate Delivery Partner website to the exact same Firebase project and Firestore database used by the main Uzhavan Direct / AgriMart e-commerce app. No redesign or replacement of your delivery website is required.

---

## 1. Shared Firebase Configuration

Point your Vercel delivery app's Firebase initialization at this **exact** project and **named Firestore database ID** (do NOT omit the second argument to `getFirestore`):

```ts
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  projectId: 'tangential-yew-pdrm3',
  appId: '1:671336032842:web:2b528c9da8114bceb454b3',
  apiKey: '<YOUR_PUBLIC_WEB_API_KEY>',
  authDomain: 'tangential-yew-pdrm3.firebaseapp.com',
  storageBucket: 'tangential-yew-pdrm3.firebasestorage.app',
  messagingSenderId: '671336032842',
};

const app = initializeApp(firebaseConfig);

// CRITICAL: pass the explicit named database ID
export const db = getFirestore(app, 'ai-studio-f50a1f06-d37a-4df8-b60a-693e3c89fd7c');
export const auth = getAuth(app);
```

Copy the exact public `apiKey` from `firebase-applet-config.json` into your Vercel project environment variables (never put Firebase Admin SDK credentials or service account JSON in Vercel frontend code).

---

## 2. Shared Firestore Collections

| Collection | Purpose |
| --- | --- |
| `orders` | Main customer orders (with `deliveryStatus`, `assignedPartnerId`, `assignedPartnerName`, `assignedPartnerPhone`) |
| `sellerOrders` | Per-farmer split orders |
| `shipments` | Shipment summary and history |
| `deliveryPartners` | Partner profile (`verificationStatus: 'approved'`, `isAvailable: boolean`, `fcmTokens: string[]`) |
| `deliveryRequests` | Open (`status: 'pending'`, `assignedPartnerId: null`) & assigned requests |
| `deliveryAssignments` | 1:1 atomic assignment lock doc keyed by `requestId` (prevents duplicate acceptance) |
| `trackingEvents` | Immutable append-only tracking timeline events shown live to customers |
| `notifications` | In-app notifications (`userId`, `orderId`, `deliveryRequestId`, `pickupLocation`, `deliveryLocation`, `deliveryFee`, `actionRequired`, `status`, `read`) |

---

## 3. Exact Workflow Statuses

Enforced in both `firestore.rules` and `functions/src/index.ts`:

```
pending -> accepted -> pickup_confirmed -> picked_up -> out_for_delivery -> delivered
```

- **Reject / Decline**: Adds the partner UID to `deliveryRequests/{requestId}.rejectedBy` while keeping `status: 'pending'` and `assignedPartnerId: null` so other eligible approved partners can still accept.
- **Accept**: Atomic Firestore `runTransaction` updates `deliveryRequests/{requestId}` **AND** creates `deliveryAssignments/{requestId}` in the same transaction. If two partners tap Accept simultaneously, Firestore aborts one automatically.
- **Status Updates**: Only the assigned `deliveryPartnerId` can advance status. Every update writes a new `trackingEvents` document, updates `orders` + `sellerOrders`, and creates a customer notification.
- **Customer Access**: Strictly VIEW-ONLY on `deliveryRequests`, `deliveryAssignments`, and `trackingEvents`.

---

## 4. Real-Time Queries for Your Vercel Delivery Website

1. **New Delivery Requests**:
   ```ts
   query(
     collection(db, 'deliveryRequests'),
     where('status', '==', 'pending'),
     limit(50)
   )
   ```
   Filter client-side to hide requests where `rejectedBy.includes(currentUid)`.

2. **My Assigned Deliveries** (Accepted, Pickup Pending, Picked Up, Out for Delivery, Delivered, Cancelled):
   ```ts
   query(
     collection(db, 'deliveryRequests'),
     where('assignedPartnerId', '==', currentUid),
     limit(100)
   )
   ```

3. **Earnings (from real completed assignments)**:
   ```ts
   query(
     collection(db, 'deliveryAssignments'),
     where('partnerId', '==', currentUid),
     limit(100)
   )
   ```
   Sum `deliveryFee` where `status === 'delivered'`.

4. **Notifications & Unread Count**:
   ```ts
   query(
     collection(db, 'notifications'),
     where('userId', '==', currentUid),
     limit(50)
   )
   ```

5. **Drop-In Mutations**:
   Reuse `acceptDeliveryRequest`, `rejectDeliveryRequest`, `advanceDeliveryStatus`, `togglePartnerAvailability`, and `updateDeliveryLiveLocation` from `src/services/deliveryService.ts`.

---

## 5. Deploying FCM Push Notifications & Cloud Functions

The ready-to-deploy Cloud Functions live in `/functions`:

```bash
cd functions
npm install
npm run build
firebase deploy --only functions
```

To enable browser push notifications (FCM):
1. In **Firebase Console → Project Settings → Cloud Messaging → Web Push certificates**, generate a VAPID key pair.
2. Set `VITE_FIREBASE_VAPID_KEY` in both apps' environment variables.
3. Host `public/firebase-messaging-sw.js` at the root of each site.
