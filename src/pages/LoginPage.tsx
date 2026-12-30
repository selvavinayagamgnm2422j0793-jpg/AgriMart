import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { FARM_TYPES, getDistrictsForState, INDIAN_STATES } from '../constants/indiaLocations';
import { useAuth } from '../context/AuthContext';
import { useMarketplace } from '../context/MarketplaceContext';
import { formatFirebaseAuthError } from '../lib/authErrors';
import type { SelfRegisterRole } from '../lib/pendingRegistration';
import { getDashboardRouteForRole, type AppRoute } from '../types';

interface LoginPageProps {
  redirectNotice?: string;
  navigate: (next: AppRoute, replace?: boolean) => void;
}

function formatAuthError(err: unknown, context: 'login' | 'google' | 'reset' = 'login'): string {
  return formatFirebaseAuthError(err, context);
}

export function LoginPage({ redirectNotice, navigate }: LoginPageProps) {
  const {
    firebaseUser,
    signInWithEmail,
    signInWithGoogleLogin,
    resetPassword,
    resendVerificationEmail,
    checkEmailVerificationStatus,
    completeVerifiedProfile,
    logout,
    authIssue,
    clearAuthIssue,
  } = useAuth();
  const { pushToast } = useMarketplace();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [verifySentMsg, setVerifySentMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Incomplete verified-profile recovery form state (never allows admin role)
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryRole, setRecoveryRole] = useState<SelfRegisterRole>('customer');
  const [recoveryName, setRecoveryName] = useState('');
  const [recoveryPhone, setRecoveryPhone] = useState('');
  const [recoveryFarmName, setRecoveryFarmName] = useState('');
  const [recoveryFarmAddress, setRecoveryFarmAddress] = useState('');
  const [recoveryState, setRecoveryState] = useState('Tamil Nadu');
  const [recoveryDistrict, setRecoveryDistrict] = useState('Thanjavur');
  const [recoveryVillage, setRecoveryVillage] = useState('');
  const [recoveryPinCode, setRecoveryPinCode] = useState('');
  const [recoveryFarmType, setRecoveryFarmType] = useState(FARM_TYPES[0]);
  const [recoveryVehicle, setRecoveryVehicle] = useState('Electric Two-Wheeler');

  const recoveryDistricts = getDistrictsForState(recoveryState);

  const handleIssueFeedback = (issue: string | null) => {
    if (issue === 'suspended') {
      setError('Your account has been suspended by an administrator. Please contact AgriMart support.');
      return true;
    }
    if (issue === 'missing_profile') {
      setError(
        'This account has been deleted or is not registered with AgriMart. Please register again to create a new account.'
      );
      return true;
    }
    if (issue === 'email_unverified') {
      setError(
        'Please verify your email address using the link sent to your inbox before accessing your dashboard.'
      );
      return true;
    }
    if (issue === 'timeout') {
      setError(
        'Could not reach the server to verify your account in time. Please check your internet connection and try again.'
      );
      return true;
    }
    return false;
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    clearAuthIssue();
    setLoading(true);
    try {
      const { profile, issue } = await signInWithEmail(email, password);
      if (handleIssueFeedback(issue)) return;
      if (!profile) {
        setError('Unable to verify your account profile. Please try again.');
        return;
      }
      pushToast(`Welcome back, ${profile.fullName}`, 'success');
      navigate(getDashboardRouteForRole(profile.role), true);
    } catch (err) {
      setError(formatAuthError(err, 'login'));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError('');
    clearAuthIssue();
    setLoading(true);
    try {
      const { profile, issue } = await signInWithGoogleLogin();
      if (handleIssueFeedback(issue)) return;
      if (!profile) {
        setError('Unable to verify your account profile. Please try again.');
        return;
      }
      pushToast(`Signed in as ${profile.fullName}`, 'success');
      navigate(getDashboardRouteForRole(profile.role), true);
    } catch (err) {
      setError(formatAuthError(err, 'google'));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setResetSent(false);
    if (!email.trim().includes('@')) {
      setError('Enter your registered email address.');
      return;
    }
    setLoading(true);
    try {
      await resetPassword(email);
      setResetSent(true);
      pushToast('Password reset link sent to your email.', 'success');
    } catch (err) {
      setError(formatAuthError(err, 'reset'));
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setError('');
    setVerifySentMsg('');
    setLoading(true);
    try {
      await resendVerificationEmail();
      setVerifySentMsg('Verification email sent! Please check your inbox and spam folder, then click "I\'ve Verified — Continue".');
      pushToast('Verification email sent.', 'success');
    } catch (err) {
      setError(formatAuthError(err, 'login'));
    } finally {
      setLoading(false);
    }
  };

  const handleCheckVerification = async () => {
    setError('');
    setVerifySentMsg('');
    setLoading(true);
    try {
      const res = await checkEmailVerificationStatus();
      if (!res.verified) {
        setError('Your email is not verified yet. Open the verification link in your inbox, then try again.');
        return;
      }
      if (handleIssueFeedback(res.issue)) return;
      if (res.profile) {
        pushToast(`Email verified! Welcome, ${res.profile.fullName}`, 'success');
        navigate(getDashboardRouteForRole(res.profile.role), true);
      }
    } catch (err) {
      setError(formatAuthError(err, 'login'));
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await completeVerifiedProfile({
        fullName: recoveryName || firebaseUser?.displayName || '',
        phone: recoveryPhone,
        role: recoveryRole,
        farmer:
          recoveryRole === 'farmer'
            ? {
                farmName: recoveryFarmName,
                farmAddress: recoveryFarmAddress,
                state: recoveryState,
                district: recoveryDistrict,
                village: recoveryVillage,
                pinCode: recoveryPinCode,
                farmType: recoveryFarmType,
              }
            : undefined,
        delivery:
          recoveryRole === 'delivery'
            ? {
                vehicleType: recoveryVehicle,
                state: recoveryState,
                district: recoveryDistrict,
              }
            : undefined,
      });
      if (handleIssueFeedback(res.issue)) return;
      setRecoveryOpen(false);
      pushToast(
        res.profile.role === 'farmer'
          ? 'Farmer profile submitted for Admin approval.'
          : res.profile.role === 'delivery'
            ? 'Delivery partner profile submitted for Admin approval.'
            : `Welcome to AgriMart, ${res.profile.fullName}`,
        'success'
      );
      navigate(getDashboardRouteForRole(res.profile.role), true);
    } catch (err) {
      setError(formatAuthError(err, 'login'));
    } finally {
      setLoading(false);
    }
  };

  const activeIssueMessage =
    error ||
    (authIssue === 'suspended'
      ? 'Your account has been suspended by an administrator. Please contact AgriMart support.'
      : authIssue === 'missing_profile'
        ? 'Your email is authenticated in Firebase, but no AgriMart profile exists in our database (incomplete registration or previously deleted account).'
        : authIssue === 'email_unverified'
          ? 'Please verify your email address before signing in to your dashboard.'
          : authIssue === 'timeout'
            ? 'Could not reach the server to verify your account in time. Please check your internet connection and try again.'
            : '');

  return (
    <main className="min-h-[calc(100vh-140px)] flex items-center justify-center px-4 py-12 bg-canvas-50">
      <div className="w-full max-w-[960px] grid grid-cols-1 lg:grid-cols-[380px_1fr] rounded-2xl overflow-hidden border border-border-hairline bg-white shadow-sm">
        {/* Left Brand Panel */}
        <aside className="bg-forest-900 text-white p-8 lg:p-10 flex flex-col justify-between gap-8">
          <div className="space-y-4">
            <p className="text-xs font-semibold text-harvest-400 tracking-wide">
              AgriMart Account Portal
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold leading-tight">
              Sign in to continue
            </h1>
            <p className="text-sm text-white/80 leading-relaxed">
              Use your email address or Google account. AgriMart automatically verifies your account role and opens your authorized dashboard.
            </p>
          </div>

          <div className="space-y-3 pt-6 border-t border-white/15 text-xs text-white/80">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-harvest-400 shrink-0 mt-0.5" />
              <span>Role and account status are verified against Cloud Firestore on every sign-in.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-harvest-400 shrink-0 mt-0.5" />
              <span>Protected dashboard routes block unauthorized access automatically.</span>
            </div>
          </div>
        </aside>

        {/* Right Single Common Login Form */}
        <section className="p-6 sm:p-10 flex flex-col justify-center">
          {redirectNotice && !activeIssueMessage && (
            <div className="mb-5 p-3.5 rounded-lg bg-harvest-50 border border-harvest-400/40 text-xs text-charcoal-900">
              {redirectNotice}
            </div>
          )}

          {verifySentMsg && (
            <div className="mb-4 p-3.5 rounded-lg bg-fresh-50 border border-fresh-600/30 text-xs text-forest-900 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-fresh-600" />
              <span>{verifySentMsg}</span>
            </div>
          )}

          {activeIssueMessage && (
            <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-2.5 leading-relaxed">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{activeIssueMessage}</span>
              </div>

              {authIssue === 'email_unverified' && firebaseUser && (
                <div className="pl-6 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleResendVerification()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Resend Verification Email
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleCheckVerification()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-forest-900 text-forest-900 bg-white hover:bg-fresh-50 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    I&apos;ve Verified — Continue
                  </button>
                </div>
              )}

              {(authIssue === 'missing_profile' ||
                activeIssueMessage.toLowerCase().includes('deleted') ||
                activeIssueMessage.toLowerCase().includes('not registered') ||
                activeIssueMessage.toLowerCase().includes('invalid email')) && (
                <div className="pl-6 flex flex-wrap gap-2">
                  {authIssue === 'missing_profile' && firebaseUser?.emailVerified && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setRecoveryName(firebaseUser.displayName || '');
                        setRecoveryPhone(firebaseUser.phoneNumber || '');
                        setRecoveryOpen((prev) => !prev);
                      }}
                      className="inline-flex items-center px-3.5 py-1.5 rounded-lg bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer transition-colors"
                    >
                      {recoveryOpen ? 'Hide Profile Setup' : 'Complete Profile Setup'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setRecoveryOpen(false);
                      void logout();
                      clearAuthIssue();
                      navigate({ page: 'register', roleType: 'customer' });
                    }}
                    className="inline-flex items-center px-3.5 py-1.5 rounded-lg border border-charcoal-900/20 bg-white hover:bg-canvas-50 text-charcoal-900 text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Register Now
                  </button>
                  {firebaseUser && (
                    <button
                      type="button"
                      onClick={() => {
                        setRecoveryOpen(false);
                        void logout();
                        clearAuthIssue();
                        setError('');
                      }}
                      className="inline-flex items-center px-3 py-1.5 rounded-lg text-red-800 underline text-xs font-semibold cursor-pointer"
                    >
                      Sign Out
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {recoveryOpen && authIssue === 'missing_profile' && firebaseUser?.emailVerified && (
            <form
              onSubmit={(e) => void handleCompleteProfile(e)}
              className="mb-5 p-4 rounded-xl border border-forest-900/20 bg-canvas-50 space-y-3"
            >
              <div>
                <h3 className="text-sm font-bold text-charcoal-900">Complete Your AgriMart Profile</h3>
                <p className="text-xs text-charcoal-600 mt-0.5">
                  Verified email: <strong>{firebaseUser.email}</strong>. Select your role to finish registration. Farmers and Delivery Partners remain pending Admin approval.
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['customer', 'farmer', 'delivery'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRecoveryRole(r)}
                    className={`py-2 px-2 rounded-lg border text-xs font-semibold cursor-pointer capitalize ${
                      recoveryRole === r
                        ? 'border-forest-900 bg-fresh-50 text-forest-900'
                        : 'border-border-hairline bg-white text-charcoal-700'
                    }`}
                  >
                    {r === 'delivery' ? 'Delivery' : r}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  required
                  placeholder="Full Name"
                  value={recoveryName}
                  onChange={(e) => setRecoveryName(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-border-hairline bg-white text-xs"
                />
                <input
                  required={recoveryRole !== 'customer'}
                  placeholder="Mobile Number"
                  value={recoveryPhone}
                  onChange={(e) => setRecoveryPhone(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-border-hairline bg-white text-xs"
                />
              </div>
              {recoveryRole === 'farmer' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    required
                    placeholder="Farm / Store Name"
                    value={recoveryFarmName}
                    onChange={(e) => setRecoveryFarmName(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-border-hairline bg-white text-xs"
                  />
                  <select
                    value={recoveryFarmType}
                    onChange={(e) => setRecoveryFarmType(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-border-hairline bg-white text-xs"
                  >
                    {FARM_TYPES.map((ft) => (
                      <option key={ft} value={ft}>{ft}</option>
                    ))}
                  </select>
                  <input
                    required
                    placeholder="Farm Address"
                    value={recoveryFarmAddress}
                    onChange={(e) => setRecoveryFarmAddress(e.target.value)}
                    className="sm:col-span-2 px-3 py-2 rounded-lg border border-border-hairline bg-white text-xs"
                  />
                  <select
                    value={recoveryState}
                    onChange={(e) => {
                      const next = e.target.value;
                      setRecoveryState(next);
                      setRecoveryDistrict(getDistrictsForState(next)[0] || '');
                    }}
                    className="px-3 py-2 rounded-lg border border-border-hairline bg-white text-xs"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                  <select
                    value={recoveryDistrict}
                    onChange={(e) => setRecoveryDistrict(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-border-hairline bg-white text-xs"
                  >
                    {recoveryDistricts.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                  <input
                    required
                    placeholder="Village / Town"
                    value={recoveryVillage}
                    onChange={(e) => setRecoveryVillage(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-border-hairline bg-white text-xs"
                  />
                  <input
                    required
                    maxLength={6}
                    placeholder="6-digit PIN Code"
                    value={recoveryPinCode}
                    onChange={(e) => setRecoveryPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="px-3 py-2 rounded-lg border border-border-hairline bg-white text-xs tabular-nums"
                  />
                </div>
              )}
              {recoveryRole === 'delivery' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select
                    value={recoveryVehicle}
                    onChange={(e) => setRecoveryVehicle(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-border-hairline bg-white text-xs"
                  >
                    <option value="Electric Two-Wheeler">Electric Two-Wheeler</option>
                    <option value="Motorbike">Motorbike</option>
                    <option value="Cargo Auto / 3-Wheeler">Cargo Auto / 3-Wheeler</option>
                    <option value="Mini Truck / Van">Mini Truck / Van</option>
                  </select>
                  <select
                    value={recoveryState}
                    onChange={(e) => {
                      const next = e.target.value;
                      setRecoveryState(next);
                      setRecoveryDistrict(getDistrictsForState(next)[0] || '');
                    }}
                    className="px-3 py-2 rounded-lg border border-border-hairline bg-white text-xs"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                  <select
                    value={recoveryDistrict}
                    onChange={(e) => setRecoveryDistrict(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-border-hairline bg-white text-xs"
                  >
                    {recoveryDistricts.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
              )}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-lg bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {loading ? 'Saving profile...' : 'Save Profile & Continue'}
              </button>
            </form>
          )}

          {forgotMode ? (
            <div className="space-y-5">
              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setError('');
                  setResetSent(false);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-charcoal-500 hover:text-forest-900 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Sign In
              </button>

              <div>
                <h2 className="font-display text-xl font-bold text-charcoal-900">
                  Reset your password
                </h2>
                <p className="text-sm text-charcoal-500 mt-1">
                  Enter the email address associated with your AgriMart account and we will send a password reset link.
                </p>
              </div>

              {resetSent && (
                <div className="p-3.5 rounded-lg bg-fresh-50 border border-fresh-600/30 text-xs text-forest-900 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-fresh-600" />
                  <span>Password reset instructions have been sent to <strong>{email}</strong>. Check your inbox and spam folder.</span>
                </div>
              )}

              <form onSubmit={(e) => void handleForgotSubmit(e)} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="reset-email" className="text-xs font-semibold text-charcoal-700">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-charcoal-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="reset-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-border-hairline text-sm focus:outline-none focus:border-fresh-600"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-lg bg-forest-900 hover:bg-forest-800 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  Send Reset Link
                </button>
              </form>
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-2xl font-bold text-charcoal-900">
                  Log in to AgriMart
                </h2>
                <p className="text-sm text-charcoal-500 mt-1">
                  Enter your credentials to access your account.
                </p>
              </div>

              <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="login-email" className="text-xs font-semibold text-charcoal-700">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-charcoal-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-border-hairline text-sm focus:outline-none focus:border-fresh-600"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="login-password" className="text-xs font-semibold text-charcoal-700">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotMode(true);
                        setError('');
                      }}
                      className="text-xs font-semibold text-fresh-600 hover:text-forest-900 hover:underline cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-charcoal-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-10 pr-11 py-2.5 rounded-lg border border-border-hairline text-sm focus:outline-none focus:border-fresh-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-charcoal-500 hover:text-charcoal-900 p-1 cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-lg bg-forest-900 hover:bg-forest-800 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  Login
                </button>
              </form>

              <div className="relative flex items-center py-1">
                <div className="flex-1 border-t border-border-hairline" />
                <span className="px-3 text-xs text-charcoal-500">or</span>
                <div className="flex-1 border-t border-border-hairline" />
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleGoogleLogin()}
                className="w-full py-3 px-4 rounded-lg border border-charcoal-900/20 bg-white hover:bg-canvas-50 text-charcoal-900 text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                Continue with Google
              </button>

              <p className="text-center text-sm text-charcoal-500 pt-2">
                New to AgriMart?{' '}
                <button
                  type="button"
                  onClick={() => navigate({ page: 'register' })}
                  className="font-semibold text-forest-900 hover:text-harvest-600 hover:underline cursor-pointer"
                >
                  Create Account
                </button>
              </p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
