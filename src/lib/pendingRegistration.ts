export type SelfRegisterRole = 'customer' | 'farmer' | 'delivery';

const STORAGE_KEY = 'agrimart_pending_registrations_v1';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface PendingFarmerDetails {
  farmName: string;
  farmAddress: string;
  state: string;
  district: string;
  village: string;
  pinCode: string;
  farmType: string;
  documentName?: string;
}

export interface PendingDeliveryDetails {
  vehicleType: string;
  state: string;
  district: string;
}

export interface PendingRegistration {
  uid?: string;
  email: string;
  fullName: string;
  phone: string;
  role: SelfRegisterRole;
  farmer?: PendingFarmerDetails;
  delivery?: PendingDeliveryDetails;
  createdAtMs: number;
}

export function normalizeRegisterRole(input: unknown): SelfRegisterRole {
  const value = typeof input === 'string' ? input.trim().toLowerCase() : '';
  if (value === 'farmer' || value === 'delivery' || value === 'customer') {
    return value;
  }
  return 'customer';
}

function readAll(): Record<string, PendingRegistration> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const now = Date.now();
    const cleaned: Record<string, PendingRegistration> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const entry = v as PendingRegistration;
      if (
        typeof entry.email !== 'string' ||
        typeof entry.createdAtMs !== 'number' ||
        now - entry.createdAtMs > MAX_AGE_MS
      ) {
        continue;
      }
      if (entry.role !== 'customer' && entry.role !== 'farmer' && entry.role !== 'delivery') {
        continue;
      }
      cleaned[k] = entry;
    }
    return cleaned;
  } catch {
    return {};
  }
}

function writeAll(map: Record<string, PendingRegistration>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

/**
 * Persists non-sensitive registration details (NEVER passwords) so that after
 * email verification, the user's exact selected role and farmer/delivery
 * application documents are written safely to the named Firestore database
 * without weakening Firestore Security Rules.
 */
export function savePendingRegistration(
  data: Omit<PendingRegistration, 'createdAtMs'>
): void {
  const emailKey = data.email.trim().toLowerCase();
  if (!emailKey) return;
  const map = readAll();
  const safeRole = normalizeRegisterRole(data.role);
  map[emailKey] = {
    uid: data.uid,
    email: emailKey,
    fullName: data.fullName.trim().slice(0, 120),
    phone: data.phone.trim().slice(0, 20),
    role: safeRole,
    farmer:
      safeRole === 'farmer' && data.farmer
        ? {
            farmName: data.farmer.farmName.trim().slice(0, 120),
            farmAddress: data.farmer.farmAddress.trim().slice(0, 300),
            state: data.farmer.state.trim().slice(0, 80),
            district: data.farmer.district.trim().slice(0, 80),
            village: data.farmer.village.trim().slice(0, 80),
            pinCode: data.farmer.pinCode.replace(/\D/g, '').slice(0, 6),
            farmType: data.farmer.farmType.trim().slice(0, 60),
            documentName: data.farmer.documentName
              ? data.farmer.documentName.slice(0, 160)
              : undefined,
          }
        : undefined,
    delivery:
      safeRole === 'delivery' && data.delivery
        ? {
            vehicleType: data.delivery.vehicleType.trim().slice(0, 40),
            state: data.delivery.state.trim().slice(0, 80),
            district: data.delivery.district.trim().slice(0, 80),
          }
        : undefined,
    createdAtMs: Date.now(),
  };
  writeAll(map);
}

export function getPendingRegistration(
  email: string | null | undefined,
  uid?: string
): PendingRegistration | null {
  const emailKey = (email || '').trim().toLowerCase();
  if (!emailKey && !uid) return null;
  const map = readAll();
  if (emailKey && map[emailKey]) {
    const entry = map[emailKey];
    if (!uid || !entry.uid || entry.uid === uid) {
      return entry;
    }
  }
  if (uid) {
    for (const entry of Object.values(map)) {
      if (entry.uid === uid) return entry;
    }
  }
  return null;
}

export function clearPendingRegistration(email: string | null | undefined): void {
  const emailKey = (email || '').trim().toLowerCase();
  if (!emailKey) return;
  const map = readAll();
  if (emailKey in map) {
    delete map[emailKey];
    writeAll(map);
  }
}
