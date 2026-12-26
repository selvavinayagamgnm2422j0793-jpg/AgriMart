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
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, db, googleProvider } from '../lib/firebase';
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
  | 'email_unverified';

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
    roleType: Exclude<UserRole, 'admin'>
  ) => Promise<{ user: User; needsEmailVerification: boolean }>;
  resetPassword: (email: string) => Promise<void>;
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

async function resolveAccountFromFirestore(
  fbUser: User,
  options: { allowCreateCustomerOnMissing: boolean }
): Promise<ResolvedAccount> {
  const isBootstrapAdmin =
    fbUser.emailVerified &&
    fbUser.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase();

  let hasAdminDoc = false;
  try {
    const adminSnap = await getDoc(doc(db, 'admins', fbUser.uid));
    hasAdminDoc = adminSnap.exists();
  } catch {
    hasAdminDoc = false;
  }

  const userRef = doc(db, 'users', fbUser.uid);
  let snap;
  try {
    snap = await getDoc(userRef);
  } catch {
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
      issue: fbUser.emailVerified ? 'missing_profile' : 'email_unverified',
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
          await setDoc(userRef, {
            ...adminProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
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

    if (options.allowCreateCustomerOnMissing && fbUser.emailVerified) {
      const customerProfile: UserProfile = {
        uid: fbUser.uid,
        fullName: (fbUser.displayName || fbUser.email?.split('@')[0] || 'AgriMart Customer').slice(0, 120),
        email: (fbUser.email || '').slice(0, 160),
        phone: (fbUser.phoneNumber || '').slice(0, 20),
        role: 'customer',
        status: 'active',
      };
      await setDoc(userRef, {
        ...customerProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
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

  if (verifiedRole === 'farmer') {
    try {
      const fSnap = await getDoc(doc(db, 'farmerProfiles', fbUser.uid));
      farmerStatus = fSnap.exists()
        ? normalizeVerificationStatus(fSnap.data().verificationStatus)
        : 'pending';
    } catch {
      farmerStatus = 'pending';
    }
  } else if (verifiedRole === 'delivery') {
    try {
      const dSnap = await getDoc(doc(db, 'deliveryPartners', fbUser.uid));
      deliveryStatus = dSnap.exists()
        ? normalizeVerificationStatus(dSnap.data().verificationStatus)
        : 'pending';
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
        const res = await resolveAccountFromFirestore(user, {
          allowCreateCustomerOnMissing: false,
        });
        applyResolved(user, res);
      } catch {
        applyResolved(user, {
          profile: null,
          role: null,
          farmerStatus: null,
          deliveryStatus: null,
          issue: 'missing_profile',
        });
      } finally {
        setRoleLoading(false);
        setAuthReady(true);
      }
    },
    [applyResolved]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (manualFlowRef.current) return;
      void hydrateUser(user);
    });
    return unsub;
  }, [hydrateUser]);

  const signInWithGoogleLogin = useCallback(async () => {
    manualFlowRef.current = true;
    setRoleLoading(true);
    setAuthIssue(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const res = await resolveAccountFromFirestore(cred.user, {
        allowCreateCustomerOnMissing: true,
      });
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
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        const res = await resolveAccountFromFirestore(cred.user, {
          allowCreateCustomerOnMissing: false,
        });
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
      manualFlowRef.current = true;
      setRoleLoading(true);
      try {
        const cred = await signInWithPopup(auth, googleProvider);
        const fbUser = cred.user;
        const userRef = doc(db, 'users', fbUser.uid);
        const existingSnap = await getDoc(userRef);

        if (existingSnap.exists()) {
          const existing = existingSnap.data() as UserProfile;
          const res = await resolveAccountFromFirestore(fbUser, {
            allowCreateCustomerOnMissing: false,
          });
          applyResolved(fbUser, res);
          return existing;
        }

        const isBootstrapAdmin =
          fbUser.emailVerified &&
          fbUser.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase();

        const assignedRole: UserRole = isBootstrapAdmin ? 'admin' : roleType;
        const newProfile: UserProfile = {
          uid: fbUser.uid,
          fullName: (fbUser.displayName || fbUser.email?.split('@')[0] || 'AgriMart User').slice(0, 120),
          email: (fbUser.email || '').slice(0, 160),
          phone: (fbUser.phoneNumber || '').slice(0, 20),
          role: assignedRole,
          status: 'active',
        };
        await setDoc(userRef, {
          ...newProfile,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        applyResolved(fbUser, {
          profile: newProfile,
          role: assignedRole,
          farmerStatus: assignedRole === 'farmer' ? 'pending' : null,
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
      roleType: Exclude<UserRole, 'admin'>
    ) => {
      manualFlowRef.current = true;
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: fullName.trim() });

        if (cred.user.emailVerified) {
          await setDoc(doc(db, 'users', cred.user.uid), {
            uid: cred.user.uid,
            fullName: fullName.trim().slice(0, 120),
            email: email.trim().slice(0, 160),
            phone: phone.trim().slice(0, 20),
            role: roleType, // Never allows 'admin'
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return { user: cred.user, needsEmailVerification: false };
        }

        try {
          await sendEmailVerification(cred.user);
        } catch {
          // non-blocking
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
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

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
