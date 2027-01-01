import { HttpsError } from 'firebase-functions/v2/https';
import { deliveryPortalDb } from './firebase';
import { normalizeDistrict } from './portalPolicy';
import type { ApprovedPartnerRecord } from './auth';

export interface PortalPartner extends ApprovedPartnerRecord {
  district: string;
  portalPartnerId: string;
  zoneDistrict: string;
}

export async function requirePortalPartner(auth: { uid: string; token: { email?: string; email_verified?: boolean } }): Promise<PortalPartner> {
  if (auth.token.email_verified !== true || !auth.token.email) {
    throw new HttpsError('permission-denied', 'Sign in with a verified delivery partner email.');
  }
  const uid = auth.uid;
  const profile = (await deliveryPortalDb.collection('users').doc(uid).get()).data();
  if (!profile || profile.role !== 'delivery_partner' || profile.active !== true) {
    throw new HttpsError('permission-denied', 'Ask the delivery admin to activate your delivery partner role.');
  }
  // Existing admin UI may have onboarded the partner by verified email before account creation.
  const byUid = await deliveryPortalDb.collection('deliveryPartners').doc(uid).get();
  const email = auth.token.email.toLowerCase();
  const matches = byUid.exists ? [byUid] : (await deliveryPortalDb
    .collection('deliveryPartners').where('email', '==', email).limit(2).get()).docs;
  if (matches.length !== 1) {
    throw new HttpsError('permission-denied', 'Ask the delivery admin to link one partner record to your account email.');
  }
  const partner = matches[0].data();
  if (!partner || partner.active !== true || String(partner.email || '').toLowerCase() !== email) {
    throw new HttpsError('permission-denied', 'Your delivery partner record is not active.');
  }
  const zoneId = String(partner.zoneId || '');
  if (!zoneId || zoneId.includes('/')) throw new HttpsError('failed-precondition', 'Ask your admin to assign a delivery zone.');
  const zone = (await deliveryPortalDb.collection('deliveryZones').doc(zoneId).get()).data();
  const district = normalizeDistrict(zone?.district);
  if (!zone || zone.active !== true || !district) {
    throw new HttpsError('failed-precondition', 'Your assigned delivery zone is not active.');
  }
  return {
    userId: uid, fullName: String(partner.displayName || profile.displayName || 'Delivery Partner').slice(0, 120),
    phone: String(partner.phone || profile.phone || '').slice(0, 20),
    verificationStatus: 'approved', isAvailable: partner.availability === 'available', district, portalPartnerId: matches[0].id, zoneDistrict: String(zone.district).trim(),
  };
}
