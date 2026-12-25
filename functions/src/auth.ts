import crypto from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { db } from './firebase';

export interface VerifiedCaller {
  uid: string;
  role: 'admin' | 'farmer' | 'delivery' | 'customer' | 'unknown';
  status: string;
  isAdmin: boolean;
}

export interface ApprovedPartnerRecord {
  userId: string;
  fullName: string;
  phone: string;
  verificationStatus: string;
  isAvailable: boolean;
}

export function makeDeterministicId(prefix: string, seed: string): string {
  return `${prefix}_${crypto.createHash('sha256').update(seed).digest('hex').slice(0, 24)}`;
}

/**
 * Validates the authenticated caller's identity and reads their authoritative role
 * directly from the existing `admins` and `users` collections.
 */
export async function verifyCallerRole(uid: string): Promise<VerifiedCaller> {
  const [adminSnap, userSnap] = await Promise.all([
    db.collection('admins').doc(uid).get(),
    db.collection('users').doc(uid).get(),
  ]);

  const userData = userSnap.exists ? (userSnap.data() as Record<string, unknown>) : null;
  const isAdmin = adminSnap.exists || userData?.role === 'admin';
  const rawRole = isAdmin
    ? 'admin'
    : typeof userData?.role === 'string'
      ? userData.role
      : 'unknown';
  const status = typeof userData?.status === 'string' ? userData.status : 'active';

  if (status === 'suspended' && !isAdmin) {
    throw new HttpsError('permission-denied', 'Your account is suspended.');
  }

  return {
    uid,
    role:
      rawRole === 'admin' ||
      rawRole === 'farmer' ||
      rawRole === 'delivery' ||
      rawRole === 'customer'
        ? rawRole
        : 'unknown',
    status,
    isAdmin,
  };
}

/**
 * Confirms the caller has role 'delivery' AND an approved record in `deliveryPartners`.
 */
export async function requireApprovedDeliveryPartner(
  uid: string
): Promise<ApprovedPartnerRecord> {
  const caller = await verifyCallerRole(uid);
  if (caller.role !== 'delivery' && !caller.isAdmin) {
    throw new HttpsError('permission-denied', 'Only registered delivery partners can perform this action.');
  }

  const partnerSnap = await db.collection('deliveryPartners').doc(uid).get();
  if (!partnerSnap.exists) {
    throw new HttpsError('permission-denied', 'Delivery partner profile not found.');
  }

  const data = partnerSnap.data() as Record<string, unknown>;
  const verificationStatus = String(data.verificationStatus || 'pending');
  if (verificationStatus !== 'approved') {
    throw new HttpsError('permission-denied', 'Your delivery partner account is not yet approved.');
  }

  return {
    userId: uid,
    fullName: String(data.fullName || 'Delivery Partner').slice(0, 120),
    phone: String(data.phone || '').slice(0, 20),
    verificationStatus,
    isAvailable: data.isAvailable !== false,
  };
}
