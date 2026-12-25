import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { DATABASE_ID } from './config';

// Single default Firebase Admin SDK instance — NO second app or cross-project credentials.
if (getApps().length === 0) {
  initializeApp();
}

export const db = getFirestore(DATABASE_ID);
export const messaging = getMessaging();
