import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Sprout,
  Truck,
  User,
} from 'lucide-react';
import { FARM_TYPES, getDistrictsForState, INDIAN_STATES } from '../constants/indiaLocations';
import { useAuth } from '../context/AuthContext';
import { useMarketplace } from '../context/MarketplaceContext';
import {
  submitDeliveryPartnerApplication,
  submitFarmerApplication,
  uploadFileToStorage,
} from '../services/marketplaceService';
import type { AppRoute } from '../types';

interface RegisterPageProps {
  initialRole?: 'customer' | 'farmer' | 'delivery';
  navigate: (next: AppRoute, replace?: boolean) => void;
}

export function RegisterPage({ initialRole = 'customer', navigate }: RegisterPageProps) {
  const { registerRoleWithEmail, registerRoleWithGoogle, logout } = useAuth();
  const { pushToast } = useMarketplace();
  const [roleType, setRoleType] = useState<'customer' | 'farmer' | 'delivery'>(initialRole);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [completedMsg, setCompletedMsg] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Common fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Farmer fields
  const [farmName, setFarmName] = useState('');
  const [farmAddress, setFarmAddress] = useState('');
  const [state, setState] = useState('Tamil Nadu');
  const [district, setDistrict] = useState('Thanjavur');
  const [village, setVillage] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [farmType, setFarmType] = useState(FARM_TYPES[0]);
  const [docFile, setDocFile] = useState<File | null>(null);

  // Delivery fields
  const [vehicleType, setVehicleType] = useState('Electric Two-Wheeler');

  const districts = getDistrictsForState(state);

  const handleStateChange = (nextState: string) => {
    setState(nextState);
    const list = getDistrictsForState(nextState);
    setDistrict(list[0] || '');
  };

  const handleGoogleRegister = async () => {
    setError('');
    setLoading(true);
    try {
      const p = await registerRoleWithGoogle(roleType);
      if (roleType === 'farmer' && farmName.trim()) {
        let documentUrl: string | undefined;
        if (docFile) {
          try {
            documentUrl = await uploadFileToStorage('verifications', p.uid, docFile);
          } catch {
            // Optional upload failure shouldn't block registration
          }
        }
        await submitFarmerApplication(p.uid, p.email, {
          fullName: fullName || p.fullName,
          mobile: phone || p.phone || '9000000000',
          farmName,
          farmAddress: farmAddress || `${village || district}, ${state}`,
          state,
          district,
          village: village || district,
          pinCode: /^\d{6}$/.test(pinCode) ? pinCode : '600001',
          farmType,
          documentName: docFile?.name,
          documentUrl,
        });
      } else if (roleType === 'delivery' && phone.trim()) {
        await submitDeliveryPartnerApplication(p.uid, {
          fullName: fullName || p.fullName,
          phone,
          vehicleType,
          state,
          district,
        });
      }

      // Send all users through the same common login page after registration
      await logout();
      setCompletedMsg(
        roleType === 'farmer'
          ? 'Your Farmer account application has been created and is pending Admin approval. Sign in on the common login page to view your status.'
          : roleType === 'delivery'
            ? 'Your Delivery Partner account application has been created and is pending Admin approval. Sign in on the common login page to view your status.'
            : 'Your Customer account is ready. Please sign in on the common login page.'
      );
      pushToast('Registration submitted successfully.', 'success');
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Google registration failed.';
      setError(raw);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (roleType === 'farmer' && !/^\d{6}$/.test(pinCode)) {
      setError('Please enter a valid 6-digit Indian PIN code.');
      return;
    }

    setLoading(true);
    try {
      const { user, needsEmailVerification } = await registerRoleWithEmail(
        fullName,
        email,
        password,
        phone,
        roleType
      );

      if (!needsEmailVerification) {
        if (roleType === 'farmer') {
          let documentUrl: string | undefined;
          if (docFile) {
            try {
              documentUrl = await uploadFileToStorage('verifications', user.uid, docFile);
            } catch {
              // optional
            }
          }
          await submitFarmerApplication(user.uid, email, {
            fullName,
            mobile: phone,
            farmName,
            farmAddress,
            state,
            district,
            village,
            pinCode,
            farmType,
            documentName: docFile?.name,
            documentUrl,
          });
        } else if (roleType === 'delivery') {
          await submitDeliveryPartnerApplication(user.uid, {
            fullName,
            phone,
            vehicleType,
            state,
            district,
          });
        }
      }

      // Sign out so every user authenticates through the single common login page
      await logout();
      setCompletedMsg(
        needsEmailVerification
          ? 'Account created! A verification email has been sent to your inbox. Please verify your email, then sign in through the common login page.'
          : roleType === 'farmer'
            ? 'Farmer application submitted for Admin review. Sign in on the common login page to track verification.'
            : roleType === 'delivery'
              ? 'Delivery partner application submitted for Admin review. Sign in on the common login page.'
              : 'Account created! Sign in on the common login page to start shopping.'
      );
      pushToast('Account created successfully.', 'success');
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Registration failed.';
      if (raw.includes('auth/operation-not-allowed')) {
        setError(
          'Email/Password registration is not enabled yet in Firebase Console. Please use Register with Google below.'
        );
      } else if (raw.includes('auth/email-already-in-use')) {
        setError('An account with this email already exists. Please sign in on the common login page.');
      } else {
        setError(raw);
      }
    } finally {
      setLoading(false);
    }
  };

  if (completedMsg) {
    return (
      <main className="min-h-[calc(100vh-140px)] flex items-center justify-center px-4 py-12 bg-canvas-50">
        <div className="max-w-lg w-full bg-white border border-border-hairline rounded-2xl p-8 text-center space-y-5">
          <div className="w-14 h-14 rounded-full bg-fresh-50 text-fresh-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h1 className="font-display text-2xl font-bold text-charcoal-900">
            Registration complete
          </h1>
          <p className="text-sm text-charcoal-600 leading-relaxed">{completedMsg}</p>
          <button
            type="button"
            onClick={() => navigate({ page: 'login' }, true)}
            className="w-full py-3 rounded-lg bg-forest-900 hover:bg-forest-800 text-white text-sm font-semibold cursor-pointer"
          >
            Go to Common Login Page
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-4xl mx-auto px-4 lg:px-6 py-10">
      <button
        type="button"
        onClick={() => navigate({ page: 'login' })}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-charcoal-500 hover:text-forest-900 mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Login
      </button>

      <div className="bg-white border border-border-hairline rounded-2xl p-6 sm:p-10 space-y-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-charcoal-900">
            Create an AgriMart Account
          </h1>
          <p className="text-sm text-charcoal-500 mt-1">
            Choose an account type below. After registration, all users sign in via the same common login page. Admin accounts cannot be self-registered.
          </p>
        </div>

        {/* Account Type Selector (strictly NO Admin option) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { id: 'customer', label: 'Customer', desc: 'Buy fresh produce directly', Icon: User },
            { id: 'farmer', label: 'Farmer / Seller', desc: 'Sell harvests & manage store', Icon: Sprout },
            { id: 'delivery', label: 'Delivery Partner', desc: 'Fulfill local farm pickups', Icon: Truck },
          ].map(({ id, label, desc, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setRoleType(id as typeof roleType);
                setError('');
              }}
              className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                roleType === id
                  ? 'border-forest-900 bg-fresh-50'
                  : 'border-border-hairline hover:border-charcoal-500'
              }`}
            >
              <Icon className={`w-5 h-5 mb-2 ${roleType === id ? 'text-forest-900' : 'text-charcoal-500'}`} />
              <p className="text-sm font-bold text-charcoal-900">{label}</p>
              <p className="text-xs text-charcoal-500 mt-0.5">{desc}</p>
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="reg-name" className="text-xs font-semibold text-charcoal-700">Full Name</label>
              <input id="reg-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Ravi Kumar" className="w-full px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
            </div>
            <div className="space-y-1">
              <label htmlFor="reg-phone" className="text-xs font-semibold text-charcoal-700">Mobile Number</label>
              <input id="reg-phone" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" className="w-full px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
            </div>
            <div className="space-y-1">
              <label htmlFor="reg-email" className="text-xs font-semibold text-charcoal-700">Email Address</label>
              <input id="reg-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="w-full px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
            </div>
            <div className="space-y-1">
              <label htmlFor="reg-pass" className="text-xs font-semibold text-charcoal-700">Password</label>
              <div className="relative">
                <input id="reg-pass" type={showPassword ? 'text' : 'password'} required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimum 6 characters" className="w-full px-3.5 pr-10 py-2.5 rounded-lg border border-border-hairline text-sm" />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-charcoal-500 cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {roleType === 'farmer' && (
            <div className="space-y-4 pt-4 border-t border-border-hairline">
              <h2 className="font-display text-sm font-bold text-forest-900">
                Farm Verification Details (Admin approval required before publishing)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input required placeholder="Farm / Store Name" value={farmName} onChange={(e) => setFarmName(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
                <select value={farmType} onChange={(e) => setFarmType(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm bg-white">
                  {FARM_TYPES.map((ft) => <option key={ft} value={ft}>{ft}</option>)}
                </select>
              </div>
              <input required placeholder="Farm Address" value={farmAddress} onChange={(e) => setFarmAddress(e.target.value)} className="w-full px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <select value={state} onChange={(e) => handleStateChange(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm bg-white">
                  {INDIAN_STATES.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
                <select value={district} onChange={(e) => setDistrict(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm bg-white">
                  {districts.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input required placeholder="Village / Town" value={village} onChange={(e) => setVillage(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm" />
                <input required maxLength={6} placeholder="6-digit PIN Code" value={pinCode} onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm tabular-nums" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-charcoal-700">Verification Document (Optional — PDF / Image)</label>
                <input type="file" accept="image/*,application/pdf" onChange={(e) => setDocFile(e.target.files?.[0] || null)} className="w-full text-xs text-charcoal-700 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-fresh-50 file:text-forest-900 file:font-semibold" />
              </div>
            </div>
          )}

          {roleType === 'delivery' && (
            <div className="space-y-4 pt-4 border-t border-border-hairline">
              <h2 className="font-display text-sm font-bold text-forest-900">
                Delivery Region & Vehicle (Admin approval required)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <select value={vehicleType} onChange={(e) => setVehicleType(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm bg-white">
                  <option value="Electric Two-Wheeler">Electric Two-Wheeler</option>
                  <option value="Motorbike">Motorbike</option>
                  <option value="Cargo Auto / 3-Wheeler">Cargo Auto / 3-Wheeler</option>
                  <option value="Mini Truck / Van">Mini Truck / Van</option>
                </select>
                <select value={state} onChange={(e) => handleStateChange(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm bg-white">
                  {INDIAN_STATES.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
                <select value={district} onChange={(e) => setDistrict(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-border-hairline text-sm bg-white">
                  {districts.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-3 rounded-lg bg-forest-900 hover:bg-forest-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              Create {roleType === 'farmer' ? 'Farmer' : roleType === 'delivery' ? 'Delivery Partner' : 'Customer'} Account
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => void handleGoogleRegister()}
              className="py-3 px-5 rounded-lg border border-charcoal-900/20 bg-white hover:bg-canvas-50 text-charcoal-900 text-sm font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              Register with Google
            </button>
          </div>
        </form>

        <p className="text-center text-sm text-charcoal-500 pt-2 border-t border-border-hairline">
          Already have an account?{' '}
          <button
            type="button"
            onClick={() => navigate({ page: 'login' })}
            className="font-semibold text-forest-900 hover:underline cursor-pointer"
          >
            Sign in on common login page
          </button>
        </p>
      </div>
    </main>
  );
}
