import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { DATABASE_ID } from './config';

// Single default Firebase Admin SDK instance — pinned explicitly to tangential-yew-pdrm3.
export const PROJECT_ID = process.env.GCLOUD_PROJECT || 'tangential-yew-pdrm3';
if (getApps().length === 0) {
  initializeApp({ projectId: PROJECT_ID });
}

export const db = getFirestore(DATABASE_ID);
export const messaging = getMessaging();
