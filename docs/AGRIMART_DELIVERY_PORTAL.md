# AgriMart → separate delivery portal

Both sites still use Firebase project `tangential-yew-pdrm3`. AgriMart stores orders, seller orders, delivery requests and tracking events in named Firestore database `ai-studio-f50a1f06-d37a-4df8-b60a-693e3c89fd7c`. Delivery stores its partner identities and zones in `ai-studio-18322687-ff45-4377-8ace-9aa338015782`.

The new AgriMart Live Orders section in the existing delivery-partner dashboard uses authenticated Cloud Functions in asia-south1. The authoritative delivery request and tracking timeline stay in AgriMart. There is no duplicate deliveryJobs copy, no database migration and no service account key in either frontend.

- Admin must activate the partner role in the delivery site, onboard a single active partner record using the verified sign-in email, and assign an active zone. Set the zone district to the same district spelling used by AgriMart's pickup addresses.
- An available partner sees pending offers in that pickup district; own assigned jobs are visible even offline. A pending offer does not contain full customer address or phone. Accept is a Firestore transaction; two partners cannot accept the same request. Only its assigned partner can advance one milestone at a time. AgriMart's existing read-only customer tracking listens to these same records.
- This panel refreshes every 15 seconds while the page is open; optional browser alerts require browser permission and are not closed-app push notifications. The list is bounded (40 pending offers, 100 own jobs), so a high-volume deployment will need pagination. The old dispatch UI and manually created jobs are unchanged.
- Online eligibility uses AgriMart's existing recorded payment state; payment capture and verification infrastructure are not changed. Do not use a real payment in the initial smoke test. Production online checkout should independently verify the captured Razorpay payment server-side, not rely solely on frontend-written payment flags.

## Deploy in order

1. Review/merge both related changes. Confirm the project and both named databases exist in Firebase Console; no cross-project IAM or new frontend variables required. Firebase Functions production deployment requires Blaze billing. The backend runtime is Node.js 22 (Node.js 20 was decommissioned on 30 October 2026). Confirm the runtime service account has Firestore read/write permissions in the two named databases. Keep the existing security rules unchanged.
2. From the AgriMart checkout, run `cd functions && npm install && npm test`, then return to the repo root.
3. Deploy the changed functions with the Firebase CLI (after authenticating as project owner):
   ```sh
   firebase deploy --only functions:onOrderPaidCreateDeliveryRequest,functions:notifyDeliveryPartners,functions:listPortalDeliveryRequests,functions:setPortalAvailability,functions:acceptDeliveryRequest,functions:rejectDeliveryRequest,functions:updateDeliveryStatus,functions:getOrderTracking --project tangential-yew-pdrm3
   ```
4. Redeploy the separate Delivery website from the matching branch. If the delivery site uses the checked-in Bun lockfile, use `bun install --frozen-lockfile` and `bun run build`.
5. In a staging/test setup, in the correct district create a dummy COD order after enabling the partner account and availability. Verify the offer appears, only one partner accepts, the assigned partner sees address, and statuses flow Accepted → Pickup Confirmed → Picked Up → Out for Delivery → Delivered in the customer's AgriMart dashboard. Repeat for multi-seller orders and cancelled orders. Never place real payments for smoke tests.

## Local integration tests

Run only with the Firestore emulator and a demo project:
```sh
cd functions && npm run build && node --test test/portalPolicy.test.cjs && cd ..
GCLOUD_PROJECT=demo-agrimart firebase emulators:exec --only firestore --project demo-agrimart "cd functions && GCLOUD_PROJECT=demo-agrimart node --test test/portalIntegration.test.cjs"
```

## Verification results (2026-12-30)

- Functions TypeScript build: passed.
- Six policy unit tests: passed (COD and recorded payment eligibility, cancellation, district authorization, address privacy, split-order aggregation).
- Two Firestore emulator integration tests with fake data in demo-agrimart: passed (two named databases, pending offer, wrong role/district denied, concurrent acceptance, invalid status denied, complete status timeline; order trigger, duplicate prevention, decline and availability).
- Both frontend websites: frozen Bun lockfile install, TypeScript check and Vite production build passed, including AgriMart's newer button/dashboard changes. Existing bundle-size warning is non-blocking.
- Live Firebase IAM, external payment capture, browser sign-in, notification delivery on the deployed sites and production Vercel deployment remain unverified. No live orders, payments, users, Firestore rules or databases were modified. Firebase CLI had no authorized account in this environment.
