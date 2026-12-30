import { formatFirestoreUserError } from './firebase';

export type AuthErrorContext = 'login' | 'register' | 'google' | 'reset';

export function getFirebaseErrorCode(err: unknown): string {
  if (!err || typeof err !== 'object') return '';
  const code = (err as { code?: unknown }).code;
  if (typeof code === 'string' && code.length > 0) return code;
  const message = err instanceof Error ? err.message : String(err);
  const match = message.match(/\(?(auth\/[a-z0-9-]+)\)?/i);
  return match ? match[1].toLowerCase() : '';
}

export function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export function assertOnlineForAuth(): void {
  if (isBrowserOffline()) {
    const err = new Error(
      'You appear to be offline. Please check your internet connection and try again.'
    ) as Error & { code?: string };
    err.code = 'auth/network-request-failed';
    throw err;
  }
}

export function formatFirebaseAuthError(
  err: unknown,
  context: AuthErrorContext = 'login'
): string {
  const code = getFirebaseErrorCode(err);
  const raw = err instanceof Error ? err.message : String(err || '');

  switch (code) {
    case 'auth/network-request-failed':
      if (isBrowserOffline()) {
        return 'Your device appears to be offline. Reconnect to the internet and try again.';
      }
      return 'Unable to reach Firebase Authentication from this browser (auth/network-request-failed). Please disable ad-blockers or privacy shields for this site, check VPN/firewall settings blocking googleapis.com, or try another browser/network. No incomplete data was saved.';
    case 'auth/email-already-in-use':
      return context === 'register'
        ? 'An account with this email already exists in Firebase Authentication. If you previously registered or an earlier signup was interrupted, sign in on the Login page (or use Forgot Password) to continue.'
        : 'This email is already linked to an existing account. Please sign in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password is too weak. Please use at least 6 characters with a mix of letters and numbers.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email address or password. Please check your credentials and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts from this device. Please wait a few minutes and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled by an administrator. Please contact AgriMart support.';
    case 'auth/operation-not-allowed':
      return context === 'register'
        ? 'Email/Password registration is currently disabled in Firebase Console. Please use Register with Google below.'
        : 'Email/Password sign-in is currently disabled in Firebase Console. Please continue with Google Sign-In.';
    case 'auth/popup-closed-by-user':
      return 'The Google sign-in window was closed before completing.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Firebase Authentication. Please verify Authorized Domains in Firebase Console (project tangential-yew-pdrm3).';
    case 'auth/api-key-not-valid':
    case 'auth/invalid-api-key':
      return 'Firebase API key configuration is invalid. Please contact the administrator.';
    case 'auth/quota-exceeded':
      return 'Authentication service quota exceeded temporarily. Please try again in a few minutes.';
    case 'auth/internal-error':
      return 'Firebase Authentication encountered a temporary internal error. Please try again in a moment.';
    default:
      if (raw.toLowerCase().includes('network-request-failed')) {
        return 'Unable to reach Firebase Authentication from this browser (auth/network-request-failed). Please check ad-blockers, Brave Shields, VPN/firewall rules, or your internet connection and try again.';
      }
      if (
        raw.trim().startsWith('{') ||
        raw.toLowerCase().includes('permission-denied') ||
        raw.toLowerCase().includes('insufficient permissions')
      ) {
        return formatFirestoreUserError(err);
      }
      return raw || (context === 'register' ? 'Registration failed. Please try again.' : 'Sign-in failed. Please try again.');
  }
}
