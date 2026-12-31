import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// Explicit database ID required for AI Studio provisioned Firestore Enterprise instance.
// Force long-polling so connections never stall behind proxies, VPNs, or preview iframes.
function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const functions = getFunctions(app, 'asia-south1');
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerIds?: string[];
  };
}

export function formatFirestoreUserError(
  error: unknown,
  path: string | null = null,
  fallback = 'Something went wrong while communicating with the database. Please try again.'
): string {
  const rawMessage = error instanceof Error ? error.message : String(error || '');
  let code =
    error && typeof error === 'object' && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code.toLowerCase()
      : '';
  let detailText = rawMessage;
  let effectivePath = path || '';

  // Unwrap legacy JSON-formatted FirestoreErrorInfo messages so users never see raw JSON
  if (rawMessage.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage) as {
        error?: unknown;
        path?: unknown;
      };
      if (typeof parsed.error === 'string') {
        detailText = parsed.error;
      }
      if (!effectivePath && typeof parsed.path === 'string') {
        effectivePath = parsed.path;
      }
    } catch {
      // Fall through to string matching
    }
  }

  const lower = `${code} ${detailText}`.toLowerCase();
  const isFarmerVerificationPath =
    effectivePath.startsWith('farmerProfiles') || effectivePath.startsWith('stores');
  const isProductPath = effectivePath === 'products' || effectivePath.startsWith('products/');
  const isDeliveryPath =
    effectivePath === 'deliveryPartners' ||
    effectivePath.startsWith('deliveryPartners/') ||
    effectivePath === 'deliveryRequests' ||
    effectivePath.startsWith('deliveryRequests/') ||
    effectivePath === 'deliveryAssignments' ||
    effectivePath.startsWith('deliveryAssignments/') ||
    effectivePath === 'deliveryConfirmations' ||
    effectivePath.startsWith('deliveryConfirmations/') ||
    effectivePath === 'trackingEvents' ||
    effectivePath.startsWith('trackingEvents/') ||
    effectivePath === 'shipments' ||
    effectivePath.startsWith('shipments/');

  const isOrderPath =
    effectivePath === 'orders' ||
    effectivePath.startsWith('orders/') ||
    effectivePath === 'sellerOrders' ||
    effectivePath.startsWith('sellerOrders/') ||
    effectivePath === 'commissions' ||
    effectivePath.startsWith('commissions/') ||
    effectivePath === 'payments' ||
    effectivePath.startsWith('payments/') ||
    effectivePath === 'carts' ||
    effectivePath.startsWith('carts/');

  if (
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions')
  ) {
    if (isFarmerVerificationPath) {
      return 'Unable to access or submit your farm verification details due to missing permissions. Please ensure you are signed in with your verified, active farmer account and try again. If this persists, ask an administrator to publish the latest Firestore security rules.';
    }
    if (isProductPath) {
      return 'Unable to update this product due to missing permissions. Please confirm you are signed in with your verified, active, approved farmer account that owns this product, and try again.';
    }
    if (isOrderPath) {
      return 'Unable to place your order due to missing permissions. Please verify your email address, ensure your account is active, sign out and sign back in to refresh your session, and try again.';
    }
    if (isDeliveryPath) {
      const target = effectivePath || 'delivery data';
      return `Missing or insufficient permissions for ${target}. Please ensure you are signed in with a verified authorized account (Admin, assigned Delivery Partner, or order participant) and that the latest Firestore security rules are published.`;
    }
    return 'You do not have permission to perform this action right now. Please verify your account status and sign in again if needed.';
  }
  if (lower.includes('unauthenticated')) {
    return 'Your sign-in session has expired. Please sign in again and retry.';
  }
  if (lower.includes('resource-exhausted') || lower.includes('quota exceeded')) {
    return 'Database usage limit reached temporarily. Please try again later.';
  }
  if (lower.includes('unavailable') || lower.includes('client is offline')) {
    return 'Could not reach the database right now. Please check your internet connection and try again.';
  }
  if (lower.includes('deadline-exceeded') || lower.includes('timed out')) {
    return 'The request took too long to complete. Please check your connection and try again.';
  }
  if (lower.includes('invalid-argument')) {
    return 'Some submitted details are invalid. Please review the form fields and try again.';
  }
  if (lower.includes('not-found')) {
    return 'The requested record could not be found. Please refresh and try again.';
  }
  if (lower.includes('already-exists')) {
    return 'This record already exists. Please refresh the page to view the latest status.';
  }

  if (detailText && !detailText.trim().startsWith('{')) {
    return detailText;
  }
  return fallback;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errCode =
    error && typeof error === 'object' && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : undefined;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid || null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId || null,
      providerIds:
        auth.currentUser?.providerData?.map((provider) => provider.providerId) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify({ code: errCode || 'unknown', ...errInfo }));
  const friendlyError = new Error(formatFirestoreUserError(error, path)) as Error & {
    code?: string;
  };
  if (errCode) {
    friendlyError.code = errCode;
  }
  throw friendlyError;
}

export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    await getDocFromServer(doc(db, 'settings', 'marketplace'));
    return true;
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (msg.includes('client is offline') || msg.includes('unavailable')) {
      console.warn('Firestore connection temporarily unavailable; retrying automatically when online.');
      return false;
    }
    // Permission denied or missing doc still confirms live server connectivity
    return true;
  }
}
