import { useEffect, useState } from 'react';
import {
  Ambulance,
  Building2,
  Droplets,
  Eye,
  EyeOff,
  HeartPulse,
  Lock,
  LogIn,
  Pill,
  Radio,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, setCustomAuthToken } from '../lib/api';
import type { UserProfile } from '../types/lifeline';

const BD_DISTRICTS = [
  'Dhaka',
  'Chattogram',
  'Sylhet',
  'Rajshahi',
  'Khulna',
  'Barishal',
  'Rangpur',
  'Mymensingh',
  'Gazipur',
  'Narayanganj',
  'Cox’s Bazar',
  'Cumilla',
];

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export const PORTAL_ROLES = [
  {
    id: 'GENERAL_USER',
    title: 'Patient / Citizen',
    bn: 'রোগী / সাধারণ নাগরিক',
    desc: 'SOS dispatch, doctor booking, medical vault, live family GPS',
    icon: UserCheck,
    credLabel: '',
    orgLabel: '',
  },
  {
    id: 'DOCTOR',
    title: 'Doctor (BMDC)',
    bn: 'চিকিৎসক (বিএমডিসি)',
    desc: 'Patient queue, teleconsultation, digital Rx & ER triage',
    icon: Stethoscope,
    credLabel: 'BMDC Registration No. (e.g. BMDC-A-48210)',
    orgLabel: 'Specialty / Chamber Hospital',
  },
  {
    id: 'HOSPITAL_ADMIN',
    title: 'Hospital Admin',
    bn: 'হাসপাতাল প্রশাসক',
    desc: 'Update live ICU/CCU/NICU/General beds & ER readiness',
    icon: Building2,
    credLabel: 'DGHS Facility Reg. No. (e.g. DGHS-PVT-1042)',
    orgLabel: 'Hospital Name',
  },
  {
    id: 'AMBULANCE_DRIVER',
    title: 'Ambulance Driver',
    bn: 'অ্যাম্বুলেন্স চালক',
    desc: 'Receive live SOS dispatches, share GPS & manage trips',
    icon: Ambulance,
    credLabel: 'Vehicle Plate (e.g. DHAKA-METRO-CHHA-71-2349)',
    orgLabel: 'BRTA Driving License No.',
  },
  {
    id: 'BLOOD_DONOR',
    title: 'Blood Donor',
    bn: 'রক্তদাতা',
    desc: 'Respond to emergency blood alerts & toggle availability',
    icon: Droplets,
    credLabel: '',
    orgLabel: 'Preferred Donation Zone / Hospital',
  },
  {
    id: 'PHARMACY_ADMIN',
    title: 'Pharmacy Admin',
    bn: 'ফার্মেসি প্রশাসক',
    desc: 'Manage 24/7 duty status, insulin/emergency medicine stock',
    icon: Pill,
    credLabel: 'DGDA Pharmacy License No.',
    orgLabel: 'Pharmacy Name',
  },
  {
    id: 'VOLUNTEER',
    title: 'Volunteer',
    bn: 'স্বেচ্ছাসেবক',
    desc: 'Claim flood/cyclone relief tasks & disaster rescue ops',
    icon: HeartPulse,
    credLabel: 'Red Crescent / Volunteer ID (Optional)',
    orgLabel: 'District Relief Unit',
  },
  {
    id: 'FAMILY_MEMBER',
    title: 'Family Contact',
    bn: 'পরিবারের সদস্য',
    desc: 'Track shared SOS links & monitor loved ones safely',
    icon: Users,
    credLabel: '',
    orgLabel: 'Primary Family Circle Name',
  },
  {
    id: 'OPERATOR',
    title: 'Emergency Operator',
    bn: 'জরুরি অপারেটর',
    desc: 'Verify incoming 999/SOS alerts & assign ambulances',
    icon: Radio,
    credLabel: 'Dispatch Desk Badge ID',
    orgLabel: 'Command Center Division',
  },
  {
    id: 'SUPER_ADMIN',
    title: 'Platform Admin',
    bn: 'প্ল্যাটফর্ম অ্যাডমিন',
    desc: 'Verify doctors/hospitals, manage accounts & audit logs',
    icon: ShieldCheck,
    credLabel: 'Admin Authorization Ref',
    orgLabel: 'LifeLine BD Governance',
  },
] as const;

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register';
  initialRole?: string;
  onClose: () => void;
  onAuthSuccess: (user: UserProfile) => Promise<void>;
  onGoogleSignInWithRole: (role: string) => Promise<void>;
}

export function AuthModal({
  open,
  initialMode = 'login',
  initialRole = 'GENERAL_USER',
  onClose,
  onAuthSuccess,
  onGoogleSignInWithRole,
}: AuthModalProps) {
  const [tab, setTab] = useState<'login' | 'register'>(initialMode);
  const [selectedRole, setSelectedRole] = useState<string>(initialRole);
  const [autoDetectLoginRole, setAutoDetectLoginRole] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState('+880-17');
  const [district, setDistrict] = useState('Dhaka');
  const [bloodGroup, setBloodGroup] = useState('O+');
  const [credentialRef, setCredentialRef] = useState('');
  const [organizationName, setOrganizationName] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialMode);
      setSelectedRole(initialRole);
      setAutoDetectLoginRole(false);
      setError(null);
    }
  }, [open, initialMode, initialRole]);

  if (!open) return null;

  const activeRoleMeta = PORTAL_ROLES.find((r) => r.id === selectedRole) || PORTAL_ROLES[0];
  const ActiveRoleIcon = activeRoleMeta.icon;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (tab === 'register') {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            email,
            password,
            fullName,
            phone,
            district,
            bloodGroup,
            role: selectedRole,
            credentialRef,
            organizationName,
          }),
        });
        setCustomAuthToken(res.token);
        await onAuthSuccess(res.user);
        onClose();
      } else {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            email,
            password,
            expectedRole: autoDetectLoginRole ? 'AUTO' : selectedRole,
          }),
        });
        setCustomAuthToken(res.token);
        await onAuthSuccess(res.user);
        onClose();
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="LifeLine BD Account Portal"
    >
      <div className="relative grid max-h-[94vh] w-full max-w-5xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
        {/* Left Editorial Split Visual & Live Role Preview */}
        <aside className="relative hidden overflow-hidden bg-slate-950 text-white lg:col-span-5 lg:flex lg:flex-col lg:justify-between">
          <img
            src="/src/assets/images/auth_portal_care_1796389701319.jpg"
            alt="Bangladeshi medical specialist reviewing digital patient care telemetry"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-80"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/70 to-slate-950/45"
            aria-hidden="true"
          />

          <div className="relative z-10 p-8">
            <p className="text-xs font-medium tracking-wide text-slate-300">
              LifeLine Bangladesh · National Care Grid
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold leading-snug tracking-tight text-white">
              Connecting Patients, Clinicians & Emergency Dispatch
            </h2>
          </div>

          <div className="relative z-10 space-y-5 p-8">
            <div className="border-t border-white/20 pt-5">
              <div className="flex items-center gap-2 text-xs font-medium text-red-400">
                <ActiveRoleIcon className="h-4 w-4" />
                <span>
                  {autoDetectLoginRole && tab === 'login' ? 'Automatic Role Detection' : activeRoleMeta.bn}
                </span>
              </div>
              <h3 className="mt-1.5 font-display text-xl font-bold text-white">
                {autoDetectLoginRole && tab === 'login'
                  ? 'Direct Workspace Routing'
                  : `${activeRoleMeta.title} Portal`}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-200">
                {autoDetectLoginRole && tab === 'login'
                  ? 'Sign in with your email and password to open your registered dashboard automatically.'
                  : activeRoleMeta.desc}
              </p>
            </div>

            <div className="flex items-center gap-2 border-t border-white/15 pt-4 text-xs text-slate-300">
              <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>Salted server encryption · Verified BMDC, DGHS & BRTA registry</span>
            </div>
          </div>
        </aside>

        {/* Right Interactive Auth Workspace */}
        <div className="flex max-h-[94vh] flex-col overflow-y-auto lg:col-span-7">
          {/* Modal Top Bar */}
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 sm:px-8 dark:border-slate-800">
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                {tab === 'login' ? 'Sign In to Your Role Workspace' : 'Create a Role Account'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Choose your role portal so your dedicated dashboard opens right away.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              aria-label="Close sign in dialog"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-6 p-6 sm:p-8">
            {/* Login vs Create Account Switch */}
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  setError(null);
                }}
                className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold transition-all duration-150 whitespace-nowrap ${
                  tab === 'login'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('register');
                  setError(null);
                }}
                className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold transition-all duration-150 whitespace-nowrap ${
                  tab === 'register'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                Create New Account
              </button>
            </div>

            {/* Step 1: Role Selection */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {tab === 'register' ? 'Select Account Role' : 'Select Portal Role'}
                </p>
                {tab === 'login' && (
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={autoDetectLoginRole}
                      onChange={(e) => setAutoDetectLoginRole(e.target.checked)}
                      className="h-3.5 w-3.5 accent-red-600"
                    />
                    Auto-detect registered role
                  </label>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {PORTAL_ROLES.map((role) => {
                  const Icon = role.icon;
                  const active = selectedRole === role.id && (!autoDetectLoginRole || tab === 'register');
                  return (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => {
                        setSelectedRole(role.id);
                        setAutoDetectLoginRole(false);
                      }}
                      className={`flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 ${
                        active
                          ? 'border-red-600 bg-red-50/75 text-red-950 dark:border-red-500 dark:bg-red-950/40 dark:text-red-50'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${active ? 'text-red-600 dark:text-red-400' : 'text-slate-500'}`} />
                      <span className="text-xs font-semibold leading-tight">{role.title}</span>
                      <span className="text-[11px] leading-tight text-slate-500 dark:text-slate-400">{role.bn}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 2: Credentials Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              {tab === 'register' && (
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={selectedRole === 'DOCTOR' ? 'Dr. Tasnim Ahmed' : 'Your full name'}
                      className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Mobile Number
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+880-1711-000000"
                      className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Password {tab === 'register' ? '· min 6 characters' : ''}
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-3.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {tab === 'register' && (
                <>
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        District
                      </label>
                      <select
                        value={district}
                        onChange={(e) => setDistrict(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      >
                        {BD_DISTRICTS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Blood Group
                      </label>
                      <select
                        value={bloodGroup}
                        onChange={(e) => setBloodGroup(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      >
                        {BLOOD_GROUPS.map((bg) => (
                          <option key={bg} value={bg}>
                            {bg}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {(activeRoleMeta.credLabel || activeRoleMeta.orgLabel) && (
                    <div className="grid grid-cols-1 gap-3.5 border-t border-slate-200 pt-4 sm:grid-cols-2 dark:border-slate-800">
                      {activeRoleMeta.credLabel && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {activeRoleMeta.credLabel}
                          </label>
                          <input
                            type="text"
                            value={credentialRef}
                            onChange={(e) => setCredentialRef(e.target.value)}
                            placeholder="Registration, License, or Plate"
                            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          />
                        </div>
                      )}
                      {activeRoleMeta.orgLabel && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {activeRoleMeta.orgLabel}
                          </label>
                          <input
                            type="text"
                            value={organizationName}
                            onChange={(e) => setOrganizationName(e.target.value)}
                            placeholder="Hospital, Specialty, or Unit"
                            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {error && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-300">
                  {error}
                </p>
              )}

              <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row dark:border-slate-800">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-red-600 px-5 py-3 text-xs font-bold text-white transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 disabled:opacity-60 whitespace-nowrap"
                >
                  {loading
                    ? 'Authenticating...'
                    : tab === 'register'
                      ? `Create ${activeRoleMeta.title} Account`
                      : autoDetectLoginRole
                        ? 'Sign In & Open My Role Panel'
                        : `Sign In as ${activeRoleMeta.title}`}
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    setError(null);
                    try {
                      await onGoogleSignInWithRole(selectedRole);
                      onClose();
                    } catch (err: unknown) {
                      setError(err instanceof Error ? err.message : 'Google sign-in cancelled.');
                    }
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Continue with Google
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
