import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { assertOnlineForAuth } from '../lib/authErrors';
import { auth, db, googleProvider } from '../lib/firebase';
import {
  clearPendingRegistration,
  getPendingRegistration,
  normalizeRegisterRole,
  savePendingRegistration,
  type PendingDeliveryDetails,
  type PendingFarmerDetails,
  type PendingRegistration,
} from '../lib/pendingRegistration';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  type UserProfile,
  type UserRole,
  type VerificationStatus,
} from '../types';

export type AuthIssue =
  | null
  | 'missing_profile'
  | 'suspended'
  | 'email_unverified'
  | 'timeout';

const AUTH_INIT_TIMEOUT_MS = 10000;
const FIRESTORE_OP_TIMEOUT_MS = 10000;

class TimeoutError extends Error {
  constructor(label: string) {
    super(`Timed out while ${label}.`);
    this.name = 'TimeoutError';
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timerId: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    timerId = setTimeout(() => {
      reject(new TimeoutError(label));
    }, ms);
    promise.then(
      (value) => {
        if (timerId !== undefined) clearTimeout(timerId);
        resolve(value);
      },
      (err) => {
        if (timerId !== undefined) clearTimeout(timerId);
        reject(err);
      }
    );
  });
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  role: UserRole | null;
  farmerStatus: VerificationStatus | null;
  deliveryStatus: VerificationStatus | null;
  authReady: boolean;
  roleLoading: boolean;
  authIssue: AuthIssue;
  isAdmin: boolean;
  signInWithGoogleLogin: () => Promise<{ profile: UserProfile | null; issue: AuthIssue }>;
  signInWithEmail: (
    email: string,
    password: string
  ) => Promise<{ profile: UserProfile | null; issue: AuthIssue }>;
  registerCustomerWithEmail: (
    fullName: string,
    email: string,
    password: string,
    phone: string
  ) => Promise<{ user: User; needsEmailVerification: boolean }>;
  registerRoleWithGoogle: (
    roleType: Exclude<UserRole, 'admin'>
  ) => Promise<UserProfile>;
  registerRoleWithEmail: (
    fullName: string,
    email: string,
    password: string,
    phone: string,
    roleType: Exclude<UserRole, 'admin'>,
    pendingDetails?: {
      farmer?: PendingFarmerDetails;
      delivery?: PendingDeliveryDetails;
    }
  ) => Promise<{ user: User; needsEmailVerification: boolean }>;
  resetPassword: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  checkEmailVerificationStatus: () => Promise<{
    verified: boolean;
    profile: UserProfile | null;
    issue: AuthIssue;
  }>;
  completeVerifiedProfile: (payload: {
    fullName: string;
    phone: string;
    role: Exclude<UserRole, 'admin'>;
    farmer?: PendingFarmerDetails;
    delivery?: PendingDeliveryDetails;
  }) => Promise<{ profile: UserProfile; issue: AuthIssue }>;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
  clearAuthIssue: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface ResolvedAccount {
  profile: UserProfile | null;
  role: UserRole | null;
  farmerStatus: VerificationStatus | null;
  deliveryStatus: VerificationStatus | null;
  issue: AuthIssue;
}

async function ensureRoleSubdocsFromPending(
  fbUser: User,
  verifiedRole: UserRole,
  pending: PendingRegistration | null
): Promise<boolean> {
  if (!fbUser.emailVerified || !pending) return false;

  if (verifiedRole === 'farmer' && pending.farmer) {
    const fRef = doc(db, 'farmerProfiles', fbUser.uid);
    const sRef = doc(db, 'stores', fbUser.uid);
    const [fSnap, sSnap] = await Promise.all([
      withTimeout(getDoc(fRef), FIRESTORE_OP_TIMEOUT_MS, 'checking farmer profile'),
      withTimeout(getDoc(sRef), FIRESTORE_OP_TIMEOUT_MS, 'checking farmer store'),
    ]);
    const cleanMobile = (pending.phone || fbUser.phoneNumber || '').trim();
    const cleanEmail = (fbUser.email || pending.email || '').trim().toLowerCase().slice(0, 160);
    const cleanName = (pending.fullName || fbUser.displayName || 'Farmer').trim().slice(0, 120);
    const cleanFarmName = pending.farmer.farmName.trim().slice(0, 120);
    const cleanFarmAddress = pending.farmer.farmAddress.trim().slice(0, 300);
    const cleanState = pending.farmer.state.trim().slice(0, 80);
    const cleanDistrict = pending.farmer.district.trim().slice(0, 80);
    const cleanVillage = pending.farmer.village.trim().slice(0, 80);
    const cleanFarmType = pending.farmer.farmType.trim().slice(0, 60);
    const cleanPin = pending.farmer.pinCode.replace(/\D/g, '').slice(0, 6);
    const canCreateProfile =
      !fSnap.exists() &&
      /^\d{6}$/.test(cleanPin) &&
      cleanMobile.length >= 7 &&
      cleanEmail.length >= 3 &&
      cleanFarmName.length >= 2 &&
      cleanFarmAddress.length >= 4 &&
      cleanState.length >= 2 &&
      cleanDistrict.length >= 2 &&
      cleanVillage.length >= 1 &&
      cleanFarmType.length >= 2;
    const canCreateStore =
      !sSnap.exists() &&
      cleanFarmName.length >= 2 &&
      cleanState.length >= 2 &&
      cleanDistrict.length >= 2 &&
      cleanFarmType.length >= 2;

    if (canCreateProfile || canCreateStore) {
      const batch = writeBatch(db);
      if (canCreateProfile) {
        batch.set(fRef, {
          userId: fbUser.uid,
          fullName: cleanName,
          email: cleanEmail,
          mobile: cleanMobile.slice(0, 20),
          farmName: cleanFarmName,
          farmAddress: cleanFarmAddress,
          state: cleanState,
          district: cleanDistrict,
          village: cleanVillage,
          pinCode: cleanPin,
          farmType: cleanFarmType,
          ...(pending.farmer.documentName
            ? { documentName: pending.farmer.documentName.trim().slice(0, 160) }
            : {}),
          verificationStatus: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (canCreateStore) {
        batch.set(sRef, {
          sellerId: fbUser.uid,
          storeName: cleanFarmName,
          ownerName: cleanName,
          description: `${cleanFarmType} located in ${cleanVillage}, ${cleanDistrict}, ${cleanState}.`.slice(0, 600),
          state: cleanState,
          district: cleanDistrict,
          village: cleanVillage,
          farmType: cleanFarmType,
          approved: false,
          rating: 0,
          productCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await withTimeout(
        batch.commit(),
        FIRESTORE_OP_TIMEOUT_MS,
        'creating farmer profile and store'
      );
    }
    return fSnap.exists() || canCreateProfile;
  }

  if (verifiedRole === 'delivery' && pending.delivery) {
    const dRef = doc(db, 'deliveryPartners', fbUser.uid);
    const dSnap = await withTimeout(
      getDoc(dRef),
      FIRESTORE_OP_TIMEOUT_MS,
      'checking delivery partner profile'
    );
    const safePhone = (pending.phone || fbUser.phoneNumber || '').trim();
    let deliveryReady = dSnap.exists();
    if (!dSnap.exists() && safePhone.length >= 7) {
      await withTimeout(
        setDoc(dRef, {
          userId: fbUser.uid,
          fullName: (pending.fullName || fbUser.displayName || 'Delivery Partner').slice(0, 120),
          phone: safePhone.slice(0, 20),
          vehicleType: pending.delivery.vehicleType.slice(0, 40),
          state: pending.delivery.state.slice(0, 80),
          district: pending.delivery.district.slice(0, 80),
          verificationStatus: 'pending',
          isAvailable: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        FIRESTORE_OP_TIMEOUT_MS,
        'creating delivery partner profile'
      );
      deliveryReady = true;
    }
    return deliveryReady;
  }

  return verifiedRole === 'customer';
}

async function resolveAccountFromFirestore(
  fbUser: User,
  options: { allowCreateCustomerOnMissing: boolean }
): Promise<ResolvedAccount> {
  const isBootstrapAdmin =
    fbUser.emailVerified &&
    fbUser.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase();

  let hasAdminDoc = false;
  try {
    const adminSnap = await withTimeout(
      getDoc(doc(db, 'admins', fbUser.uid)),
      FIRESTORE_OP_TIMEOUT_MS,
      'checking admin access'
    );
    hasAdminDoc = adminSnap.exists();
  } catch {
    hasAdminDoc = false;
  }

  const userRef = doc(db, 'users', fbUser.uid);
  let snap;
  try {
    snap = await withTimeout(
      getDoc(userRef),
      FIRESTORE_OP_TIMEOUT_MS,
      'loading user profile'
    );
  } catch (err) {
    const isTimeout = err instanceof TimeoutError;
    if (isBootstrapAdmin || hasAdminDoc) {
      return {
        profile: {
          uid: fbUser.uid,
          fullName: fbUser.displayName || 'Administrator',
          email: fbUser.email || '',
          role: 'admin',
          status: 'active',
        },
        role: 'admin',
        farmerStatus: null,
        deliveryStatus: null,
        issue: null,
      };
    }
    return {
      profile: null,
      role: null,
      farmerStatus: null,
      deliveryStatus: null,
      issue: isTimeout
        ? 'timeout'
        : fbUser.emailVerified
          ? 'missing_profile'
          : 'email_unverified',
    };
  }

  if (!snap.exists()) {
    // Handle verified admin bootstrap cleanly
    if (isBootstrapAdmin || hasAdminDoc) {
      const adminProfile: UserProfile = {
        uid: fbUser.uid,
        fullName: (fbUser.displayName || 'AgriMart Admin').slice(0, 120),
        email: (fbUser.email || '').slice(0, 160),
        phone: (fbUser.phoneNumber || '').slice(0, 20),
        role: 'admin',
        status: 'active',
      };
      if (fbUser.emailVerified) {
        try {
          await withTimeout(
            setDoc(userRef, {
              ...adminProfile,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            FIRESTORE_OP_TIMEOUT_MS,
            'creating admin profile'
          );
        } catch {
          // non-blocking
        }
      }
      return {
        profile: adminProfile,
        role: 'admin',
        farmerStatus: null,
        deliveryStatus: null,
        issue: null,
      };
    }

    const pending = getPendingRegistration(fbUser.email, fbUser.uid);
    if (pending && fbUser.emailVerified) {
      const safeRole = normalizeRegisterRole(pending.role);
      const pendingProfile: UserProfile = {
        uid: fbUser.uid,
        fullName: (
          pending.fullName ||
          fbUser.displayName ||
          fbUser.email?.split('@')[0] ||
          'AgriMart User'
        ).slice(0, 120),
        email: (fbUser.email || pending.email).slice(0, 160),
        phone: (pending.phone || fbUser.phoneNumber || '').slice(0, 20),
        role: safeRole,
        status: 'active',
      };
      try {
        await withTimeout(
          setDoc(userRef, {
            ...pendingProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          FIRESTORE_OP_TIMEOUT_MS,
          'completing verified user profile'
        );
        const subdocsReady = await ensureRoleSubdocsFromPending(fbUser, safeRole, pending);
        if (subdocsReady) {
          clearPendingRegistration(fbUser.email);
        }
        return {
          profile: pendingProfile,
          role: safeRole,
          farmerStatus: safeRole === 'farmer' ? (subdocsReady ? 'pending' : null) : null,
          deliveryStatus: safeRole === 'delivery' ? (subdocsReady ? 'pending' : null) : null,
          issue: null,
        };
      } catch (err) {
        console.warn('Could not finish pending verified registration:', err);
        return {
          profile: null,
          role: null,
          farmerStatus: null,
          deliveryStatus: null,
          issue: err instanceof TimeoutError ? 'timeout' : 'missing_profile',
        };
      }
    }

    if (options.allowCreateCustomerOnMissing && fbUser.emailVerified) {
      const customerProfile: UserProfile = {
        uid: fbUser.uid,
        fullName: (fbUser.displayName || fbUser.email?.split('@')[0] || 'AgriMart Customer').slice(0, 120),
        email: (fbUser.email || '').slice(0, 160),
        phone: (fbUser.phoneNumber || '').slice(0, 20),
        role: 'customer',
        status: 'active',
      };
      try {
        await withTimeout(
          setDoc(userRef, {
            ...customerProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          FIRESTORE_OP_TIMEOUT_MS,
          'creating customer profile'
        );
      } catch (err) {
        return {
          profile: null,
          role: null,
          farmerStatus: null,
          deliveryStatus: null,
          issue: err instanceof TimeoutError ? 'timeout' : 'missing_profile',
        };
      }
      return {
        profile: customerProfile,
        role: 'customer',
        farmerStatus: null,
        deliveryStatus: null,
        issue: null,
      };
    }

    return {
      profile: null,
      role: null,
      farmerStatus: null,
      deliveryStatus: null,
      issue: fbUser.emailVerified ? 'missing_profile' : 'email_unverified',
    };
  }

  const raw = snap.data() as Record<string, unknown>;
  const rawRoleText =
    typeof raw.role === 'string' ? raw.role.trim().toLowerCase() : '';
  const parsedRole: UserRole =
    rawRoleText === 'admin' ||
    rawRoleText === 'farmer' ||
    rawRoleText === 'delivery' ||
    rawRoleText === 'customer'
      ? rawRoleText
      : 'customer';
  const verifiedRole: UserRole =
    isBootstrapAdmin || hasAdminDoc ? 'admin' : parsedRole;

  const normalizedStatusField =
    typeof raw.status === 'string' ? raw.status.trim().toLowerCase() : undefined;
  const normalizedAccountStatusField =
    typeof raw.accountStatus === 'string'
      ? raw.accountStatus.trim().toLowerCase()
      : undefined;
  const isBlockedFlag = raw.blocked === true;

  // Keep genuine admin suspension protection:
  // 1) Explicit `status: 'suspended'` written by AdminDashboard always blocks non-admin accounts.
  // 2) Only when `status` is absent, also honor `accountStatus: 'suspended'` or `blocked: true`.
  const isAccountSuspended =
    normalizedStatusField === 'suspended' ||
    (normalizedStatusField === undefined &&
      (normalizedAccountStatusField === 'suspended' || isBlockedFlag));

  const normalizedStatus: UserProfile['status'] = isAccountSuspended
    ? 'suspended'
    : 'active';

  const resolvedProfile: UserProfile = {
    ...(raw as unknown as UserProfile),
    uid: fbUser.uid,
    role: verifiedRole,
    status: normalizedStatus,
  };

  if (isAccountSuspended && verifiedRole !== 'admin') {
    console.warn('Account blocked as suspended:', {
      databaseId: firebaseConfig.firestoreDatabaseId,
      path: `users/${fbUser.uid}`,
      role: verifiedRole,
      status: raw.status ?? null,
      accountStatus: raw.accountStatus ?? null,
      blocked: raw.blocked ?? null,
    });
    return {
      profile: resolvedProfile,
      role: verifiedRole,
      farmerStatus: null,
      deliveryStatus: null,
      issue: 'suspended',
    };
  }

  if (!fbUser.emailVerified && verifiedRole !== 'admin') {
    return {
      profile: resolvedProfile,
      role: verifiedRole,
      farmerStatus: null,
      deliveryStatus: null,
      issue: 'email_unverified',
    };
  }

  const normalizeVerificationStatus = (value: unknown): VerificationStatus => {
    if (
      value === 'approved' ||
      value === 'rejected' ||
      value === 'suspended' ||
      value === 'pending'
    ) {
      return value;
    }
    return 'pending';
  };

  let farmerStatus: VerificationStatus | null = null;
  let deliveryStatus: VerificationStatus | null = null;

  const pendingForSubdoc = getPendingRegistration(fbUser.email, fbUser.uid);

  if (verifiedRole === 'farmer') {
    try {
      const fSnap = await withTimeout(
        getDoc(doc(db, 'farmerProfiles', fbUser.uid)),
        FIRESTORE_OP_TIMEOUT_MS,
        'loading farmer profile'
      );
      if (!fSnap.exists() && pendingForSubdoc?.role === 'farmer' && pendingForSubdoc.farmer) {
        const created = await ensureRoleSubdocsFromPending(fbUser, 'farmer', pendingForSubdoc);
        if (created) {
          clearPendingRegistration(fbUser.email);
          farmerStatus = 'pending';
        } else {
          farmerStatus = null;
        }
      } else {
        farmerStatus = fSnap.exists()
          ? normalizeVerificationStatus(fSnap.data().verificationStatus)
          : null;
      }
    } catch (err) {
      console.warn('Farmer verification profile lookup failed:', err);
      farmerStatus = null;
    }
  } else if (verifiedRole === 'delivery') {
    try {
      const dSnap = await withTimeout(
        getDoc(doc(db, 'deliveryPartners', fbUser.uid)),
        FIRESTORE_OP_TIMEOUT_MS,
        'loading delivery profile'
      );
      if (!dSnap.exists() && pendingForSubdoc?.role === 'delivery' && pendingForSubdoc.delivery) {
        await ensureRoleSubdocsFromPending(fbUser, 'delivery', pendingForSubdoc);
        clearPendingRegistration(fbUser.email);
        deliveryStatus = 'pending';
      } else {
        deliveryStatus = dSnap.exists()
          ? normalizeVerificationStatus(dSnap.data().verificationStatus)
          : 'pending';
      }
    } catch {
      deliveryStatus = 'pending';
    }
  }

  return {
    profile: resolvedProfile,
    role: verifiedRole,
    farmerStatus,
    deliveryStatus,
    issue: null,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [role, setRole] = useState<UserRole | null>(null);
  const [farmerStatus, setFarmerStatus] = useState<VerificationStatus | null>(null);
  const [deliveryStatus, setDeliveryStatus] = useState<VerificationStatus | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [roleLoading, setRoleLoading] = useState(false);
  const [authIssue, setAuthIssue] = useState<AuthIssue>(null);

  // Skip auto-hydrating while explicit login/registration flow is running so redirects stay deterministic
  const manualFlowRef = useRef(false);

  const applyResolved = useCallback((user: User | null, res: ResolvedAccount | null) => {
    setFirebaseUser(user);
    setProfile(res?.profile || null);
    setRole(res?.role || null);
    setFarmerStatus(res?.farmerStatus || null);
    setDeliveryStatus(res?.deliveryStatus || null);
    setAuthIssue(res?.issue || null);
  }, []);

  const hydrateUser = useCallback(
    async (user: User | null) => {
      if (!user) {
        applyResolved(null, null);
        setRoleLoading(false);
        setAuthReady(true);
        return;
      }
      setRoleLoading(true);
      try {
        const res = await withTimeout(
          resolveAccountFromFirestore(user, {
            allowCreateCustomerOnMissing: false,
          }),
          FIRESTORE_OP_TIMEOUT_MS * 2,
          'verifying account session'
        );
        applyResolved(user, res);
      } catch (err) {
        console.warn('Auth profile hydration failed:', err);
        applyResolved(user, {
          profile: null,
          role: null,
          farmerStatus: null,
          deliveryStatus: null,
          issue: err instanceof TimeoutError ? 'timeout' : 'missing_profile',
        });
      } finally {
        setRoleLoading(false);
        setAuthReady(true);
      }
    },
    [applyResolved]
  );

  useEffect(() => {
    let isMounted = true;
    let settled = false;
    const initTimer = window.setTimeout(() => {
      if (!settled && isMounted) {
        settled = true;
        console.warn('Firebase onAuthStateChanged did not respond within 10s; unlocking app UI.');
        if (auth.currentUser) {
          setAuthIssue('timeout');
        }
        setRoleLoading(false);
        setAuthReady(true);
      }
    }, AUTH_INIT_TIMEOUT_MS);

    let unsub: (() => void) | undefined;
    try {
      unsub = onAuthStateChanged(
        auth,
        (user) => {
          if (!isMounted) return;
          settled = true;
          window.clearTimeout(initTimer);
          if (manualFlowRef.current) return;
          void hydrateUser(user);
        },
        (err) => {
          if (!isMounted) return;
          settled = true;
          window.clearTimeout(initTimer);
          console.warn('Firebase Auth listener error:', err);
          applyResolved(null, null);
          setRoleLoading(false);
          setAuthReady(true);
        }
      );
    } catch (err) {
      settled = true;
      window.clearTimeout(initTimer);
      console.warn('Failed to attach Firebase Auth listener:', err);
      applyResolved(null, null);
      setRoleLoading(false);
      setAuthReady(true);
    }

    return () => {
      isMounted = false;
      window.clearTimeout(initTimer);
      if (unsub) unsub();
    };
  }, [applyResolved, hydrateUser]);

  const signInWithGoogleLogin = useCallback(async () => {
    manualFlowRef.current = true;
    setRoleLoading(true);
    setAuthIssue(null);
    try {
      assertOnlineForAuth();
      const cred = await signInWithPopup(auth, googleProvider);
      const res = await resolveAccountFromFirestore(cred.user, {
        allowCreateCustomerOnMissing: false,
      });
      if (res.issue === 'missing_profile') {
        // Check if this UID was permanently deleted by an admin (when server backend is active)
        let deletedByAdmin = false;
        try {
          const token = await cred.user.getIdToken();
          const checkResp = await fetch('/api/auth/check-deleted', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          });
          if (checkResp.ok) {
            const checkData = (await checkResp.json()) as { deletedByAdmin?: boolean };
            deletedByAdmin = Boolean(checkData.deletedByAdmin);
          }
        } catch {
          // Non-blocking when backend service account is unavailable
        }
        if (deletedByAdmin) {
          await signOut(auth).catch(() => {});
          applyResolved(null, {
            profile: null,
            role: null,
            farmerStatus: null,
            deliveryStatus: null,
            issue: 'missing_profile',
          });
          return { profile: null, issue: 'missing_profile' as const };
        }
        // Keep cred.user ONLY in blocked missing_profile state so user can explicitly complete
        // an incomplete registration or sign out (App.tsx still blocks all dashboards).
        applyResolved(cred.user, {
          profile: null,
          role: null,
          farmerStatus: null,
          deliveryStatus: null,
          issue: 'missing_profile',
        });
        return { profile: null, issue: 'missing_profile' as const };
      }
      applyResolved(cred.user, res);
      return { profile: res.profile, issue: res.issue };
    } finally {
      setRoleLoading(false);
      setAuthReady(true);
      manualFlowRef.current = false;
    }
  }, [applyResolved]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      manualFlowRef.current = true;
      setRoleLoading(true);
      setAuthIssue(null);
      try {
        assertOnlineForAuth();
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        // Always refresh token/verification status so verified links clicked elsewhere apply immediately
        try {
          await cred.user.reload();
          if (cred.user.emailVerified) {
            await cred.user.getIdToken(true);
          }
        } catch {
          // Continue with existing auth snapshot if reload fails transiently
        }
        const res = await resolveAccountFromFirestore(cred.user, {
          allowCreateCustomerOnMissing: false,
        });
        if (res.issue === 'missing_profile') {
          let deletedByAdmin = false;
          try {
            const token = await cred.user.getIdToken();
            const checkResp = await fetch('/api/auth/check-deleted', {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` },
            });
            if (checkResp.ok) {
              const checkData = (await checkResp.json()) as { deletedByAdmin?: boolean };
              deletedByAdmin = Boolean(checkData.deletedByAdmin);
            }
          } catch {
            // Non-blocking when backend service account is unavailable
          }
          if (deletedByAdmin) {
            await signOut(auth).catch(() => {});
            applyResolved(null, {
              profile: null,
              role: null,
              farmerStatus: null,
              deliveryStatus: null,
              issue: 'missing_profile',
            });
            return { profile: null, issue: 'missing_profile' as const };
          }
          applyResolved(cred.user, {
            profile: null,
            role: null,
            farmerStatus: null,
            deliveryStatus: null,
            issue: 'missing_profile',
          });
          return { profile: null, issue: 'missing_profile' as const };
        }
        applyResolved(cred.user, res);
        return { profile: res.profile, issue: res.issue };
      } finally {
        setRoleLoading(false);
        setAuthReady(true);
        manualFlowRef.current = false;
      }
    },
    [applyResolved]
  );

  const registerRoleWithGoogle = useCallback(
    async (roleType: Exclude<UserRole, 'admin'>): Promise<UserProfile> => {
      const safeRole = normalizeRegisterRole(roleType);
      manualFlowRef.current = true;
      setRoleLoading(true);
      try {
        assertOnlineForAuth();
        const cred = await signInWithPopup(auth, googleProvider);
        const fbUser = cred.user;
        const userRef = doc(db, 'users', fbUser.uid);
        const existingSnap = await withTimeout(
          getDoc(userRef),
          FIRESTORE_OP_TIMEOUT_MS,
          'checking existing account'
        );

        if (existingSnap.exists()) {
          const existing = existingSnap.data() as UserProfile;
          const existingRole =
            typeof existing.role === 'string'
              ? existing.role.trim().toLowerCase()
              : 'customer';
          if (existingRole !== safeRole && existingRole !== 'admin') {
            await signOut(auth).catch(() => {});
            throw new Error(
              `This Google account is already registered as a ${existingRole}. Duplicate accounts with a different role are not allowed. Please sign in on the Login page.`
            );
          }
          const res = await resolveAccountFromFirestore(fbUser, {
            allowCreateCustomerOnMissing: false,
          });
          applyResolved(fbUser, res);
          return existing;
        }

        const isBootstrapAdmin =
          fbUser.emailVerified &&
          fbUser.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase();

        const assignedRole: UserRole = isBootstrapAdmin ? 'admin' : safeRole;
        const newProfile: UserProfile = {
          uid: fbUser.uid,
          fullName: (fbUser.displayName || fbUser.email?.split('@')[0] || 'AgriMart User').slice(0, 120),
          email: (fbUser.email || '').slice(0, 160),
          phone: (fbUser.phoneNumber || '').slice(0, 20),
          role: assignedRole,
          status: 'active',
        };
        await withTimeout(
          setDoc(userRef, {
            ...newProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          FIRESTORE_OP_TIMEOUT_MS,
          'creating user profile'
        );
        applyResolved(fbUser, {
          profile: newProfile,
          role: assignedRole,
          farmerStatus: null,
          deliveryStatus: assignedRole === 'delivery' ? 'pending' : null,
          issue: null,
        });
        return newProfile;
      } finally {
        setRoleLoading(false);
        setAuthReady(true);
        manualFlowRef.current = false;
      }
    },
    [applyResolved]
  );

  const registerRoleWithEmail = useCallback(
    async (
      fullName: string,
      email: string,
      password: string,
      phone: string,
      roleType: Exclude<UserRole, 'admin'>,
      pendingDetails?: {
        farmer?: PendingFarmerDetails;
        delivery?: PendingDeliveryDetails;
      }
    ) => {
      const safeRole = normalizeRegisterRole(roleType);
      const cleanEmail = email.trim().toLowerCase();
      const cleanName = fullName.trim().slice(0, 120);
      const cleanPhone = phone.trim().slice(0, 20);

      manualFlowRef.current = true;
      try {
        assertOnlineForAuth();
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);

        // Store non-sensitive registration details (never password) so email-verified
        // sign-in completes users/{uid} and farmer/delivery sub-docs reliably.
        savePendingRegistration({
          uid: cred.user.uid,
          email: cleanEmail,
          fullName: cleanName,
          phone: cleanPhone,
          role: safeRole,
          farmer: pendingDetails?.farmer,
          delivery: pendingDetails?.delivery,
        });

        try {
          await updateProfile(cred.user, { displayName: cleanName });
        } catch {
          // non-blocking
        }

        if (cred.user.emailVerified) {
          await withTimeout(
            setDoc(doc(db, 'users', cred.user.uid), {
              uid: cred.user.uid,
              fullName: cleanName,
              email: cleanEmail,
              phone: cleanPhone,
              role: safeRole, // Never allows 'admin'
              status: 'active',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            FIRESTORE_OP_TIMEOUT_MS,
            'creating user profile'
          );
          if (safeRole === 'customer') {
            clearPendingRegistration(cleanEmail);
          }
          return { user: cred.user, needsEmailVerification: false };
        }

        try {
          await sendEmailVerification(cred.user);
        } catch (verifyErr) {
          console.warn('Email verification dispatch delayed:', verifyErr);
        }
        return { user: cred.user, needsEmailVerification: true };
      } finally {
        manualFlowRef.current = false;
      }
    },
    []
  );

  const registerCustomerWithEmail = useCallback(
    (fullName: string, email: string, password: string, phone: string) =>
      registerRoleWithEmail(fullName, email, password, phone, 'customer'),
    [registerRoleWithEmail]
  );

  const resetPassword = useCallback(async (email: string) => {
    assertOnlineForAuth();
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    assertOnlineForAuth();
    const user = auth.currentUser;
    if (!user) {
      throw new Error('Please sign in with your email and password first so we can resend your verification email.');
    }
    await user.reload();
    if (user.emailVerified) {
      await user.getIdToken(true);
      return;
    }
    await sendEmailVerification(user);
  }, []);

  const checkEmailVerificationStatus = useCallback(async () => {
    assertOnlineForAuth();
    const user = auth.currentUser;
    if (!user) {
      return { verified: false, profile: null, issue: 'email_unverified' as AuthIssue };
    }
    manualFlowRef.current = true;
    setRoleLoading(true);
    try {
      await user.reload();
      if (!user.emailVerified) {
        return { verified: false, profile: null, issue: 'email_unverified' as AuthIssue };
      }
      // Force-refresh ID token so Firestore Security Rules immediately see email_verified == true
      await user.getIdToken(true);
      const res = await resolveAccountFromFirestore(user, {
        allowCreateCustomerOnMissing: false,
      });
      applyResolved(user, res);
      return { verified: true, profile: res.profile, issue: res.issue };
    } finally {
      setRoleLoading(false);
      setAuthReady(true);
      manualFlowRef.current = false;
    }
  }, [applyResolved]);

  const completeVerifiedProfile = useCallback(
    async (payload: {
      fullName: string;
      phone: string;
      role: Exclude<UserRole, 'admin'>;
      farmer?: PendingFarmerDetails;
      delivery?: PendingDeliveryDetails;
    }) => {
      assertOnlineForAuth();
      const user = auth.currentUser;
      if (!user) {
        throw new Error('Please sign in again to complete your profile setup.');
      }
      await user.reload();
      if (!user.emailVerified) {
        throw new Error('Please verify your email address before completing your profile.');
      }
      await user.getIdToken(true);

      // Refuse restoring any UID recorded as permanently deleted by an administrator
      try {
        const token = await user.getIdToken();
        const checkResp = await fetch('/api/auth/check-deleted', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (checkResp.ok) {
          const checkData = (await checkResp.json()) as { deletedByAdmin?: boolean };
          if (checkData.deletedByAdmin) {
            await signOut(auth).catch(() => {});
            applyResolved(null, null);
            throw new Error(
              'This account was permanently deleted by an administrator and cannot be restored. Please contact support or register with a new account after deletion completes.'
            );
          }
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('permanently deleted')) {
          throw err;
        }
      }

      const safeRole = normalizeRegisterRole(payload.role);
      const userRef = doc(db, 'users', user.uid);
      const existingSnap = await withTimeout(
        getDoc(userRef),
        FIRESTORE_OP_TIMEOUT_MS,
        'checking existing profile'
      );
      if (existingSnap.exists()) {
        // Never overwrite an existing profile (preserves suspended status, role, and approvals)
        const res = await resolveAccountFromFirestore(user, {
          allowCreateCustomerOnMissing: false,
        });
        applyResolved(user, res);
        if (!res.profile) {
          throw new Error('Unable to load your existing profile.');
        }
        return { profile: res.profile, issue: res.issue };
      }

      const cleanName = (payload.fullName || user.displayName || user.email?.split('@')[0] || 'AgriMart User')
        .trim()
        .slice(0, 120);
      const cleanPhone = (payload.phone || user.phoneNumber || '').trim().slice(0, 20);
      const cleanEmail = (user.email || '').trim().toLowerCase().slice(0, 160);

      if (safeRole === 'farmer') {
        if (
          !payload.farmer ||
          payload.farmer.farmName.trim().length < 2 ||
          payload.farmer.farmAddress.trim().length < 4 ||
          payload.farmer.village.trim().length < 1 ||
          !/^\d{6}$/.test(payload.farmer.pinCode.trim()) ||
          cleanPhone.length < 7
        ) {
          throw new Error('Please complete all required farm verification details (including mobile number and 6-digit PIN code).');
        }
      }
      if (safeRole === 'delivery' && (!payload.delivery || cleanPhone.length < 7)) {
        throw new Error('Please enter your mobile number and delivery region details.');
      }

      manualFlowRef.current = true;
      setRoleLoading(true);
      try {
        const newProfile: UserProfile = {
          uid: user.uid,
          fullName: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          role: safeRole, // Strictly customer | farmer | delivery — never admin
          status: 'active',
        };
        await withTimeout(
          setDoc(userRef, {
            ...newProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          FIRESTORE_OP_TIMEOUT_MS,
          'creating user profile'
        );

        const subdocsReady = await ensureRoleSubdocsFromPending(user, safeRole, {
          uid: user.uid,
          email: cleanEmail,
          fullName: cleanName,
          phone: cleanPhone,
          role: safeRole,
          farmer: payload.farmer,
          delivery: payload.delivery,
          createdAtMs: Date.now(),
        });
        if (subdocsReady) {
          clearPendingRegistration(cleanEmail);
        }

        const resolved: ResolvedAccount = {
          profile: newProfile,
          role: safeRole,
          farmerStatus: safeRole === 'farmer' ? (subdocsReady ? 'pending' : null) : null,
          deliveryStatus: safeRole === 'delivery' ? (subdocsReady ? 'pending' : null) : null,
          issue: null,
        };
        applyResolved(user, resolved);
        return { profile: newProfile, issue: null };
      } finally {
        setRoleLoading(false);
        setAuthReady(true);
        manualFlowRef.current = false;
      }
    },
    [applyResolved]
  );

  const refreshProfile = useCallback(async () => {
    if (auth.currentUser) {
      await hydrateUser(auth.currentUser);
    }
  }, [hydrateUser]);

  const logout = useCallback(async () => {
    manualFlowRef.current = true;
    try {
      await signOut(auth);
      applyResolved(null, null);
    } finally {
      manualFlowRef.current = false;
      setRoleLoading(false);
      setAuthReady(true);
    }
  }, [applyResolved]);

  const clearAuthIssue = useCallback(() => setAuthIssue(null), []);

  const isAdmin =
    role === 'admin' ||
    (Boolean(firebaseUser?.emailVerified) &&
      firebaseUser?.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase());

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      profile,
      role: isAdmin ? 'admin' : role,
      farmerStatus,
      deliveryStatus,
      authReady,
      roleLoading,
      authIssue,
      isAdmin,
      signInWithGoogleLogin,
      signInWithEmail,
      registerCustomerWithEmail,
      registerRoleWithGoogle,
      registerRoleWithEmail,
      resetPassword,
      resendVerificationEmail,
      checkEmailVerificationStatus,
      completeVerifiedProfile,
      refreshProfile,
      logout,
      clearAuthIssue,
    }),
    [
      firebaseUser,
      profile,
      role,
      farmerStatus,
      deliveryStatus,
      authReady,
      roleLoading,
      authIssue,
      isAdmin,
      signInWithGoogleLogin,
      signInWithEmail,
      registerCustomerWithEmail,
      registerRoleWithGoogle,
      registerRoleWithEmail,
      resetPassword,
      resendVerificationEmail,
      checkEmailVerificationStatus,
      completeVerifiedProfile,
      refreshProfile,
      logout,
      clearAuthIssue,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
