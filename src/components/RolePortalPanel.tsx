import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Ambulance as AmbulanceIcon,
  Building2,
  Calendar,
  CheckCircle2,
  Droplets,
  FileText,
  HeartPulse,
  Link2,
  MapPin,
  Navigation,
  PhoneCall,
  Pill,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  Users,
} from 'lucide-react';
import { formatBst, ROLE_LABELS } from '../i18n/translations';
import { apiFetch } from '../lib/api';
import type {
  Ambulance,
  Appointment,
  BloodBank,
  BloodDonor,
  BloodRequest,
  DirectoriesPayload,
  EmergencyRequest,
  GeoPoint,
  Hospital,
  Language,
  MedicationReminder,
  NavSection,
  Pharmacy,
  Trip,
  UserProfile,
} from '../types/lifeline';
import { PORTAL_ROLES } from './AuthModal';

export const BD_LOCATION_PRESETS = [
  { id: 'shahbagh', label: 'Dhaka — Shahbagh / DMCH', lat: 23.7258, lng: 90.3976, address: 'Shahbagh Medical Corridor, Dhaka 1000' },
  { id: 'dhanmondi', label: 'Dhaka — Dhanmondi 27', lat: 23.7524, lng: 90.3765, address: 'Dhanmondi 27, Dhaka 1209' },
  { id: 'bashundhara', label: 'Dhaka — Bashundhara R/A', lat: 23.8103, lng: 90.4314, address: 'Bashundhara R/A Block E, Dhaka 1229' },
  { id: 'gulshan', label: 'Dhaka — Gulshan 2 / Banani', lat: 23.7925, lng: 90.4078, address: 'Gulshan-Banani Diplomatic Zone, Dhaka 1212' },
  { id: 'mirpur', label: 'Dhaka — Mirpur 10 Circle', lat: 23.8069, lng: 90.3687, address: 'Mirpur 10 Roundabout, Dhaka 1216' },
  { id: 'uttara', label: 'Dhaka — Uttara Sector 7', lat: 23.8685, lng: 90.3982, address: 'Uttara Sector 7, Airport Rd, Dhaka 1230' },
  { id: 'chattogram', label: 'Chattogram — Panchlaish / CMCH', lat: 22.3596, lng: 91.8313, address: 'Panchlaish Medical Zone, Chattogram 4203' },
  { id: 'sylhet', label: 'Sylhet — Kajolshah / Osmani', lat: 24.9006, lng: 91.8535, address: 'Kajolshah Medical Road, Sylhet 3100' },
  { id: 'rajshahi', label: 'Rajshahi — Laxmipur Medical Mor', lat: 24.3712, lng: 88.5872, address: 'Laxmipur Medical Mor, Rajshahi 6000' },
  { id: 'khulna', label: 'Khulna — Boyra / KMCH', lat: 22.8421, lng: 89.5382, address: 'Boyra Sonadanga, Khulna 9000' },
  { id: 'barishal', label: 'Barishal — Sher-e-Bangla Medical', lat: 22.6873, lng: 90.3609, address: 'Band Road, Barishal 8200' },
];

interface PortalSummaryPayload {
  role: string;
  patientAppointments: Appointment[];
  doctorAppointments: Appointment[];
  mySos: EmergencyRequest[];
  activeNetworkSos: EmergencyRequest[];
  trips: Trip[];
  myDonor: BloodDonor | null;
  bloodBanks: BloodBank[];
  bloodRequests: BloodRequest[];
  managedHospital: Hospital | null;
  managedAmbulance: Ambulance | null;
  managedPharmacy: Pharmacy | null;
}

interface RolePortalPanelProps {
  lang: Language;
  user: UserProfile | null;
  location: GeoPoint;
  directories: DirectoriesPayload | null;
  medications: MedicationReminder[];
  onNavigate: (nav: NavSection) => void;
  onOpenAuth: (mode: 'login' | 'register', role?: string) => void;
  onSelectLocationPreset: (lat: number, lng: number, address: string) => void;
  onInspectHospital: (hospital: Hospital) => void;
  onRefresh: () => Promise<void>;
}

export function RolePortalPanel({
  lang,
  user,
  location,
  directories,
  medications,
  onNavigate,
  onOpenAuth,
  onSelectLocationPreset,
  onInspectHospital,
  onRefresh,
}: RolePortalPanelProps) {
  const [summary, setSummary] = useState<PortalSummaryPayload | null>(null);
  const [rxInputs, setRxInputs] = useState<Record<number, string>>({});
  const [hospitalBeds, setHospitalBeds] = useState({
    icuBedsAvailable: 0,
    ccuBedsAvailable: 0,
    nicuBedsAvailable: 0,
    burnUnitBedsAvailable: 0,
    generalBedsAvailable: 0,
    erAvailable: true,
    oxygenAvailable: true,
  });
  const [shareLookupToken, setShareLookupToken] = useState('');
  const [shareLookupResult, setShareLookupResult] = useState<{ address: string; lat: number; lng: number; recordedAt: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    if (!user) {
      setSummary(null);
      return;
    }
    try {
      const data = await apiFetch<PortalSummaryPayload>('/api/portal/summary');
      setSummary(data);
      if (data.managedHospital) {
        setHospitalBeds({
          icuBedsAvailable: data.managedHospital.icuBedsAvailable,
          ccuBedsAvailable: data.managedHospital.ccuBedsAvailable,
          nicuBedsAvailable: data.managedHospital.nicuBedsAvailable,
          burnUnitBedsAvailable: data.managedHospital.burnUnitBedsAvailable,
          generalBedsAvailable: data.managedHospital.generalBedsAvailable,
          erAvailable: data.managedHospital.erAvailable,
          oxygenAvailable: data.managedHospital.oxygenAvailable,
        });
      }
    } catch {
      // handled gracefully
    }
  }, [user]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary, user?.activeRole]);

  // 1. PUBLIC CITIZEN DISCOVERY PORTAL (NO LOGIN REQUIRED)
  if (!user) {
    const totalIcu = directories?.hospitals.reduce((acc, h) => acc + h.icuBedsAvailable, 0) ?? 0;
    const totalCcuNicu =
      directories?.hospitals.reduce((acc, h) => acc + h.ccuBedsAvailable + h.nicuBedsAvailable, 0) ?? 0;
    const onlineAmbulances = directories?.ambulances.filter((a) => a.isOnline).length ?? 0;
    const activeBloodUnits = (directories?.bloodBanks.length ?? 0) + (directories?.bloodDonors.length ?? 0);

    return (
      <div className="space-y-8">
        {/* Asymmetric Split Hero + Live Location Preset Selector */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
            {/* Left Typographic Hero & Location Selector */}
            <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7 lg:p-10">
              <div className="space-y-4">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Public Citizen Access · No sign-in required for directories & 999
                </p>

                <h1 className="font-display text-3xl font-bold leading-[1.12] tracking-tight text-slate-900 text-balance sm:text-4xl dark:text-white">
                  {lang === 'bn'
                    ? 'বাংলাদেশের যাচাইকৃত হাসপাতাল, আইসিইউ ও জরুরি অ্যাম্বুলেন্স নেটওয়ার্ক'
                    : 'Verified hospitals, live ICU beds, and instant emergency dispatch across Bangladesh.'}
                </h1>

                <p className="max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Choose your neighborhood below to inspect live ICU, CCU, NICU, and Burn Unit beds, trauma levels, BMDC specialist schedules, and nearby standby ambulances.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login', 'GENERAL_USER')}
                    className="rounded-lg bg-red-600 px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 whitespace-nowrap"
                  >
                    Sign In or Create Role Account
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('command')}
                    className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    Open Live GPS Map
                  </button>
                </div>
              </div>

              {/* Realistic Bangladesh Location Presets */}
              <div className="mt-8 border-t border-slate-100 pt-5 dark:border-slate-800">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                    <MapPin className="h-3.5 w-3.5 text-red-600" />
                    Select Realistic Bangladesh Area
                  </span>
                  <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                    {location.address} · {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {BD_LOCATION_PRESETS.map((preset) => {
                    const isActive = location.address.includes(preset.address.split(',')[0]);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSelectLocationPreset(preset.lat, preset.lng, preset.address)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          isActive
                            ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Full-Height Editorial Emergency Bay Visual */}
            <div className="relative min-h-[280px] overflow-hidden bg-slate-900 lg:col-span-5">
              <img
                src="/src/assets/images/hero_dhaka_emergency_1796389701903.jpg"
                alt="Hospital emergency bay and ambulance standby in Dhaka, Bangladesh"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div
                className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent"
                aria-hidden="true"
              />
              <div className="absolute inset-x-0 bottom-0 p-6 text-white">
                <p className="text-xs font-medium text-slate-300">
                  National Emergency Helpline: 999 · Sorted from active area
                </p>
                <div className="mt-3 grid grid-cols-3 divide-x divide-white/20 border-t border-white/20 pt-3">
                  <div className="pr-3">
                    <p className="font-mono-tabular text-xl font-bold">{directories?.hospitals.length ?? 12}</p>
                    <p className="text-xs text-slate-300">Hospitals</p>
                  </div>
                  <div className="px-3">
                    <p className="font-mono-tabular text-xl font-bold">{directories?.doctors.length ?? 9}</p>
                    <p className="text-xs text-slate-300">BMDC Doctors</p>
                  </div>
                  <div className="pl-3">
                    <p className="font-mono-tabular text-xl font-bold">{directories?.ambulances.length ?? 6}</p>
                    <p className="text-xs text-slate-300">Ambulances</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Full-Width 4-Column Readiness Strip */}
          <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 border-t border-slate-200 bg-slate-50/70 sm:grid-cols-4 sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="px-6 py-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">ICU Beds Open Now</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">{totalIcu}</p>
            </div>
            <div className="px-6 py-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">CCU & NICU Capacity</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">{totalCcuNicu}</p>
            </div>
            <div className="px-6 py-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Ambulances On Standby</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">{onlineAmbulances}</p>
            </div>
            <div className="px-6 py-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Blood Banks & Donors</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">{activeBloodUnits}</p>
            </div>
          </div>
        </section>

        {/* 01. Dedicated Role Portals & Account Creation Matrix */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                01. Dedicated Dashboards by User Role
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Each user category signs into an isolated portal tailored to their clinical, dispatch, or personal care workflow.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenAuth('register', 'GENERAL_USER')}
              className="text-xs font-semibold text-red-600 hover:underline whitespace-nowrap"
            >
              Create New Account →
            </button>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
            {PORTAL_ROLES.map((role) => {
              const Icon = role.icon;
              return (
                <div
                  key={role.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-slate-700"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Icon className="h-4 w-4 text-red-600" />
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{role.bn}</span>
                    </div>
                    <h3 className="mt-2.5 font-display text-sm font-bold text-slate-900 dark:text-white">
                      {role.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{role.desc}</p>
                  </div>

                  <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => onOpenAuth('login', role.id)}
                      className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 whitespace-nowrap"
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('register', role.id)}
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Register
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 02. Nearest Verified Hospitals with Live Clinical Detail */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                02. Nearest Verified Hospitals & Trauma Centers ({directories?.hospitals.length ?? 0})
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Sorted by road distance from {location.address}. Inspect ICU/CCU/NICU/Burn beds, diagnostic labs, and BMDC doctors.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('hospitals')}
              className="text-xs font-semibold text-red-600 hover:underline whitespace-nowrap"
            >
              View All {directories?.hospitals.length ?? 12} Hospitals →
            </button>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {directories?.hospitals.slice(0, 6).map((h) => (
              <div
                key={h.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-slate-700"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="truncate font-medium text-emerald-700 dark:text-emerald-400">
                      {h.upazilaThana} · {h.district}
                    </span>
                    <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {h.distanceKm} km
                    </span>
                  </div>

                  <h3 className="mt-1.5 font-display text-base font-bold text-slate-900 dark:text-white">
                    {lang === 'bn' ? h.nameBn : h.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{h.traumaLevel}</p>

                  {/* Hairline-divided Bed Strip (No nested boxes) */}
                  <div className="mt-4 grid grid-cols-4 divide-x divide-slate-200 border-y border-slate-200 py-2.5 text-center dark:divide-slate-800 dark:border-slate-800">
                    <div>
                      <span className="text-[11px] text-slate-500">ICU</span>
                      <p className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                        {h.icuBedsAvailable}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500">CCU</span>
                      <p className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                        {h.ccuBedsAvailable}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500">NICU</span>
                      <p className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                        {h.nicuBedsAvailable}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500">General</span>
                      <p className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                        {h.generalBedsAvailable}
                      </p>
                    </div>
                  </div>

                  <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">
                    {[
                      h.erAvailable ? '24/7 ER' : null,
                      h.oxygenAvailable ? 'Central O₂' : null,
                      h.hasBloodBank ? 'Blood Bank' : null,
                      h.hasCtMri ? 'CT / MRI' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>

                <div className="mt-4 flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onInspectHospital(h)}
                    className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 whitespace-nowrap"
                  >
                    Full Details
                  </button>
                  <a
                    href={`tel:${h.erPhone}`}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 whitespace-nowrap"
                  >
                    <PhoneCall className="h-3.5 w-3.5" />
                    {h.erPhone}
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // 2. AUTHENTICATED ROLE-SPECIFIC WORKSPACE
  const role = user.activeRole;
  const roleLabel = ROLE_LABELS[role]?.[lang] || role;

  return (
    <div className="space-y-6">
      {/* Unmistakable Role Identity Header */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-red-600 dark:text-red-400">
                <UserCheck className="h-3.5 w-3.5" />
                Signed in as {roleLabel}
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">{user.verificationStatus}</span>
              {user.credentialRef && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="font-mono-tabular text-slate-600 dark:text-slate-300">ID: {user.credentialRef}</span>
                </>
              )}
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {user.fullName} — {roleLabel} Workspace
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {user.email} · {user.district || 'Dhaka'} · {user.organizationName || 'LifeLine BD Network'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('command')}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Open Live GPS Map
            </button>
            <button
              type="button"
              onClick={() => onNavigate('sos')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-red-700 whitespace-nowrap"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              SOS Center
            </button>
          </div>
        </div>
        {notice && <p className="mt-3 text-xs font-semibold text-emerald-700 dark:text-emerald-400">{notice}</p>}
        {error && <p className="mt-3 text-xs font-semibold text-red-600 dark:text-red-400">{error}</p>}
      </section>

      {/* PANEL A: DOCTOR WORKSPACE */}
      {role === 'DOCTOR' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                <Stethoscope className="h-4 w-4 text-red-600" />
                Patient Consultation & Telemedicine Queue ({summary?.doctorAppointments.length ?? 0})
              </h2>
              <p className="text-xs text-slate-500">
                Write digital prescriptions directly into the patient’s Medical Vault and mark consultations complete.
              </p>
              <div className="mt-4 space-y-3">
                {!summary || summary.doctorAppointments.length === 0 ? (
                  <p className="text-xs text-slate-500">No patient appointments queued yet.</p>
                ) : (
                  summary.doctorAppointments.map((apt) => (
                    <div key={apt.id} className="rounded-xl border border-slate-200 p-4 space-y-2.5 dark:border-slate-800">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            Patient: {apt.patientName || `User #${apt.patientId}`} · {apt.mode}
                          </p>
                          <p className="text-xs text-slate-500">
                            {apt.doctorName} · {apt.hospitalName} · Scheduled {apt.scheduledAt}
                          </p>
                        </div>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                          {apt.status}
                        </span>
                      </div>
                      {apt.prescriptionSummary && (
                        <p className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                          Issued Rx: {apt.prescriptionSummary}
                        </p>
                      )}
                      {apt.status !== 'COMPLETED' && (
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <input
                            type="text"
                            value={rxInputs[apt.id] || ''}
                            onChange={(e) => setRxInputs((p) => ({ ...p, [apt.id]: e.target.value }))}
                            placeholder="Write Rx / clinical note (e.g. Tab Napa 500mg TDS x 5 days)..."
                            className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              setError(null);
                              try {
                                await apiFetch(`/api/appointments/${apt.id}/status`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({
                                    status: 'COMPLETED',
                                    prescriptionSummary: rxInputs[apt.id] || 'Clinical review completed; follow-up in 7 days.',
                                  }),
                                });
                                setNotice('Consultation completed and Rx saved to patient Medical Vault.');
                                await loadSummary();
                              } catch (err: unknown) {
                                setError(err instanceof Error ? err.message : 'Unable to complete consultation.');
                              }
                            }}
                            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                          >
                            Complete & Issue Rx
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Activity className="h-4 w-4 text-red-600" />
                Active Emergency Medical SOS Feed ({summary?.activeNetworkSos.length ?? 0})
              </h3>
              <div className="mt-3 space-y-2.5">
                {!summary || summary.activeNetworkSos.length === 0 ? (
                  <p className="text-xs text-slate-500">No active emergency SOS alerts right now.</p>
                ) : (
                  summary.activeNetworkSos.map((sos) => (
                    <div key={sos.id} className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
                      <p className="font-bold text-red-600">
                        {sos.code} · {sos.category} ({sos.priority})
                      </p>
                      <p className="mt-0.5 font-medium text-slate-900 dark:text-white">{sos.address}</p>
                      <p className="mt-0.5 text-slate-500">{sos.description}</p>
                      <button
                        type="button"
                        onClick={() => onNavigate('sos')}
                        className="mt-2 rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
                      >
                        Open Triage Chat
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PANEL B: HOSPITAL ADMIN WORKSPACE */}
      {role === 'HOSPITAL_ADMIN' && summary?.managedHospital && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {summary.managedHospital.name} — Live Bed & ER Control
                </h2>
                <p className="text-xs text-slate-500">
                  {summary.managedHospital.regNo} · Updates broadcast immediately to public citizens & ambulances
                </p>
              </div>
              <Building2 className="h-5 w-5 text-red-600" />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {(
                [
                  ['icuBedsAvailable', 'ICU Beds'],
                  ['ccuBedsAvailable', 'CCU Beds'],
                  ['nicuBedsAvailable', 'NICU Beds'],
                  ['burnUnitBedsAvailable', 'Burn Unit'],
                  ['generalBedsAvailable', 'General Beds'],
                ] as const
              ).map(([field, label]) => (
                <div key={field} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <label className="block text-[11px] font-semibold text-slate-500">{label}</label>
                  <input
                    type="number"
                    min={0}
                    value={hospitalBeds[field]}
                    onChange={(e) => setHospitalBeds((b) => ({ ...b, [field]: Number(e.target.value) }))}
                    className="mt-1 w-full rounded border border-slate-200 px-2 py-1 text-sm font-bold tabular-nums dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={hospitalBeds.erAvailable}
                  onChange={(e) => setHospitalBeds((b) => ({ ...b, erAvailable: e.target.checked }))}
                />
                24/7 Emergency Room Accepting Patients
              </label>
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={hospitalBeds.oxygenAvailable}
                  onChange={(e) => setHospitalBeds((b) => ({ ...b, oxygenAvailable: e.target.checked }))}
                />
                Central Liquid Oxygen Active
              </label>
            </div>

            <button
              type="button"
              onClick={async () => {
                setError(null);
                try {
                  await apiFetch(`/api/hospitals/${summary.managedHospital!.id}/capacity`, {
                    method: 'PATCH',
                    body: JSON.stringify(hospitalBeds),
                  });
                  setNotice('Hospital ICU/General bed counts updated with fresh 120-min timestamp.');
                  await Promise.all([loadSummary(), onRefresh()]);
                } catch (err: unknown) {
                  setError(err instanceof Error ? err.message : 'Failed to update hospital bed counts.');
                }
              }}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
            >
              Publish Live Bed Update
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Incoming Ambulance Trips ({summary.trips.filter((t) => t.status !== 'COMPLETED').length})
            </h3>
            <div className="space-y-2">
              {summary.trips.slice(0, 5).map((trip) => (
                <div key={trip.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
                  <p className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                    {trip.code} · {trip.status}
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">
                    {trip.pickupAddress} → {trip.destAddress}
                  </p>
                  <p className="text-slate-500 tabular-nums">ETA {trip.etaMinutes} min · {trip.distanceKm} km</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PANEL C: AMBULANCE / EMERGENCY DRIVER WORKSPACE */}
      {(role === 'AMBULANCE_DRIVER' || role === 'EMERGENCY_DRIVER') && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Vehicle & Duty Status</h2>
              <AmbulanceIcon className="h-5 w-5 text-red-600" />
            </div>
            {summary?.managedAmbulance && (
              <div className="space-y-3 text-xs">
                <p className="font-bold text-slate-900 dark:text-white">
                  {summary.managedAmbulance.vehicleType.replace('_', ' ')} · {summary.managedAmbulance.vehiclePlate}
                </p>
                <p className="text-slate-500">
                  License: {summary.managedAmbulance.licenseNo} · Base: {summary.managedAmbulance.hospitalName}
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  Equipment: {summary.managedAmbulance.equipmentJson.join(', ')}
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    setError(null);
                    try {
                      await apiFetch(`/api/ambulances/${summary.managedAmbulance!.id}/duty`, {
                        method: 'PATCH',
                        body: JSON.stringify({
                          isOnline: !summary.managedAmbulance!.isOnline,
                          lat: location.lat,
                          lng: location.lng,
                        }),
                      });
                      setNotice('Ambulance duty & GPS location synced.');
                      await Promise.all([loadSummary(), onRefresh()]);
                    } catch (err: unknown) {
                      setError(err instanceof Error ? err.message : 'Failed to update duty status.');
                    }
                  }}
                  className={`w-full rounded-lg py-2.5 text-xs font-bold text-white ${
                    summary.managedAmbulance.isOnline ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-slate-800 hover:bg-slate-700'
                  }`}
                >
                  {summary.managedAmbulance.isOnline ? 'ON DUTY (Click to Go Offline)' : 'OFFLINE (Click to Go On Duty)'}
                </button>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Active Ambulance Dispatches ({summary?.trips.length ?? 0})
            </h3>
            {!summary || summary.trips.length === 0 ? (
              <p className="text-xs text-slate-500">No active dispatch trips assigned yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {summary.trips.map((trip) => (
                  <div key={trip.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                    <div>
                      <p className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                        {trip.code} · {trip.status}
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">
                        {trip.pickupAddress} → {trip.destAddress}
                      </p>
                      <p className="text-slate-500 tabular-nums">
                        {trip.distanceKm} km · ETA {trip.etaMinutes} min · ৳{trip.fareBdt}
                      </p>
                    </div>
                    {trip.status !== 'COMPLETED' && trip.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        onClick={async () => {
                          setError(null);
                          try {
                            await apiFetch(`/api/trips/${trip.id}/status`, {
                              method: 'PATCH',
                              body: JSON.stringify({ status: trip.status === 'EN_ROUTE' ? 'ARRIVED' : 'COMPLETED' }),
                            });
                            setNotice(`Trip ${trip.code} updated.`);
                            await Promise.all([loadSummary(), onRefresh()]);
                          } catch (err: unknown) {
                            setError(err instanceof Error ? err.message : 'Failed to update trip status.');
                          }
                        }}
                        className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
                      >
                        {trip.status === 'EN_ROUTE' ? 'Mark Arrived' : 'Complete Trip'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PANEL D: BLOOD DONOR WORKSPACE */}
      {role === 'BLOOD_DONOR' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Blood Donor Readiness</h2>
              <Droplets className="h-5 w-5 text-red-600" />
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Registered Blood Group: <strong className="text-red-600">{user.bloodGroup || 'O+'}</strong> · 90-day safe interval rule applies between whole-blood donations.
            </p>
            {summary?.myDonor ? (
              <button
                type="button"
                onClick={async () => {
                  setError(null);
                  try {
                    await apiFetch('/api/blood-donors/availability', {
                      method: 'PATCH',
                      body: JSON.stringify({ isAvailable: !summary.myDonor!.isAvailable }),
                    });
                    setNotice('Donor availability updated.');
                    await Promise.all([loadSummary(), onRefresh()]);
                  } catch (err: unknown) {
                    setError(err instanceof Error ? err.message : 'Failed to update donor status.');
                  }
                }}
                className={`w-full rounded-lg py-2.5 text-xs font-bold text-white ${
                  summary.myDonor.isAvailable ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-slate-700 hover:bg-slate-800'
                }`}
              >
                {summary.myDonor.isAvailable ? 'Available to Donate (Click to Pause)' : 'Paused (Click to Mark Available)'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('blood')}
                className="w-full rounded-lg bg-red-600 py-2.5 text-xs font-bold text-white hover:bg-red-700"
              >
                Complete Donor Directory Card
              </button>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Urgent Blood Requests ({summary?.bloodRequests.length ?? 0})
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {!summary || summary.bloodRequests.length === 0 ? (
                <p className="text-xs text-slate-500">No open blood requests right now.</p>
              ) : (
                summary.bloodRequests.map((req) => (
                  <div key={req.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">
                        {req.bloodGroup} · {req.unitsNeeded} unit(s) · {req.hospitalName}
                      </p>
                      <p className="text-slate-500">
                        {req.code} · {req.patientName} · {formatBst(req.createdAt)}
                      </p>
                    </div>
                    {req.status === 'OPEN' ? (
                      <button
                        type="button"
                        onClick={async () => {
                          setError(null);
                          try {
                            await apiFetch(`/api/blood-requests/${req.id}/respond`, { method: 'PATCH' });
                            setNotice('Matched as responding donor!');
                            await Promise.all([loadSummary(), onRefresh()]);
                          } catch (err: unknown) {
                            setError(err instanceof Error ? err.message : 'Failed to respond to blood request.');
                          }
                        }}
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700"
                      >
                        Pledge Donation
                      </button>
                    ) : (
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        {req.status} ({req.matchedDonorName})
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* PANEL E: PHARMACY ADMIN WORKSPACE */}
      {role === 'PHARMACY_ADMIN' && summary?.managedPharmacy && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                <Pill className="h-4 w-4 text-red-600" />
                {summary.managedPharmacy.name} — Live Stock & Cold-Chain Control
              </h2>
              <p className="text-xs text-slate-500">{summary.managedPharmacy.licenseNo} · {summary.managedPharmacy.address}</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                setError(null);
                try {
                  await apiFetch(`/api/pharmacies/${summary.managedPharmacy!.id}/stock`, {
                    method: 'PATCH',
                    body: JSON.stringify({ isOpen24h: !summary.managedPharmacy!.isOpen24h }),
                  });
                  setNotice('Pharmacy shift status updated.');
                  await Promise.all([loadSummary(), onRefresh()]);
                } catch (err: unknown) {
                  setError(err instanceof Error ? err.message : 'Failed to update pharmacy status.');
                }
              }}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold dark:border-slate-700"
            >
              {summary.managedPharmacy.isOpen24h ? '24/7 Open (Switch to Day Shift)' : 'Day Shift (Switch to 24/7)'}
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {summary.managedPharmacy.medicinesJson.map((med, idx) => (
              <div
                key={med.name}
                className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
              >
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">{med.name}</p>
                  <p className="text-slate-500">
                    {med.generic} · ৳{med.priceBdt} · {med.rxRequired ? 'Rx' : 'OTC'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    setError(null);
                    try {
                      const nextMeds = summary.managedPharmacy!.medicinesJson.map((m, i) =>
                        i === idx ? { ...m, inStock: !m.inStock } : m
                      );
                      await apiFetch(`/api/pharmacies/${summary.managedPharmacy!.id}/stock`, {
                        method: 'PATCH',
                        body: JSON.stringify({ medicinesJson: nextMeds }),
                      });
                      setNotice(`Updated stock for ${med.name}.`);
                      await Promise.all([loadSummary(), onRefresh()]);
                    } catch (err: unknown) {
                      setError(err instanceof Error ? err.message : 'Failed to update medicine stock.');
                    }
                  }}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold text-white ${
                    med.inStock ? 'bg-emerald-600' : 'bg-slate-600'
                  }`}
                >
                  {med.inStock ? 'In Stock' : 'Out'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PANEL F: OPERATOR / VOLUNTEER WORKSPACE */}
      {(role === 'OPERATOR' || role === 'VOLUNTEER') && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
              <Radio className="h-4 w-4 text-red-600" />
              Live SOS Verification & Dispatch Queue ({summary?.activeNetworkSos.length ?? 0})
            </h2>
            {!summary || summary.activeNetworkSos.length === 0 ? (
              <p className="text-xs text-slate-500">All emergency incidents are currently resolved.</p>
            ) : (
              <div className="space-y-2.5">
                {summary.activeNetworkSos.map((sos) => (
                  <div key={sos.id} className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-2 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tabular font-bold text-red-600">
                        {sos.code} · {sos.category} · {sos.status}
                      </span>
                      <span className="tabular-nums text-slate-500">{formatBst(sos.createdAt)}</span>
                    </div>
                    <p className="font-semibold text-slate-900 dark:text-white">{sos.address}</p>
                    <p className="text-slate-500">{sos.description}</p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          setError(null);
                          try {
                            await apiFetch(`/api/sos/${sos.id}/status`, {
                              method: 'PATCH',
                              body: JSON.stringify({
                                status: sos.status === 'CREATED' ? 'VERIFIED' : 'ASSIGNED',
                                assignedResponderName: user.fullName,
                                reason: `Action by ${role}`,
                              }),
                            });
                            setNotice(`SOS ${sos.code} updated.`);
                            await loadSummary();
                          } catch (err: unknown) {
                            setError(err instanceof Error ? err.message : 'Failed to update SOS status.');
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {sos.status === 'CREATED' ? 'Verify SOS' : 'Assign Rapid Team'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('sos')}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold dark:border-slate-700"
                      >
                        Open Incident Room
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Volunteer Disaster Tasks</h3>
            {directories?.volunteerTasks.map((t) => (
              <div key={t.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
                <p className="font-bold text-slate-900 dark:text-white">{t.title}</p>
                <p className="text-slate-500">
                  {t.district} · {t.status} · {t.assignedVolunteerName}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PANEL G: FAMILY MEMBER WORKSPACE */}
      {role === 'FAMILY_MEMBER' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-red-600" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Family Live SOS Tracking Token Lookup
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Paste an expiring live location share token (e.g. <code className="font-mono-tabular">LLBD-...</code> or{' '}
            <code className="font-mono-tabular">SOS-...</code>) shared by your family member to verify their live coordinates.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={shareLookupToken}
              onChange={(e) => setShareLookupToken(e.target.value)}
              placeholder="Enter share token..."
              className="flex-1 min-w-[220px] rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono-tabular dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={async () => {
                setError(null);
                setShareLookupResult(null);
                try {
                  const res = await apiFetch<{ latestLocation: { address: string; lat: number; lng: number; recordedAt: string } | null }>(
                    `/api/location/share/${encodeURIComponent(shareLookupToken.trim())}`
                  );
                  if (res.latestLocation) {
                    setShareLookupResult(res.latestLocation);
                  } else {
                    setNotice('Token active — waiting for first GPS fix.');
                  }
                } catch (err: unknown) {
                  setError(err instanceof Error ? err.message : 'Token invalid or expired.');
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white dark:bg-slate-100 dark:text-slate-900"
            >
              <Link2 className="h-3.5 w-3.5" />
              Verify Live Location
            </button>
          </div>
          {shareLookupResult && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">
              <p className="font-bold">Live Position Verified: {shareLookupResult.address}</p>
              <p className="font-mono-tabular">
                Coordinates: {shareLookupResult.lat.toFixed(5)}, {shareLookupResult.lng.toFixed(5)} · Updated{' '}
                {formatBst(shareLookupResult.recordedAt)}
              </p>
            </div>
          )}
        </div>
      )}

      {/* PANEL H: PATIENT / GENERAL USER OR ADMIN DEFAULT PORTAL */}
      {(role === 'GENERAL_USER' || role === 'ADMIN' || role === 'SUPER_ADMIN') && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                  <Calendar className="h-4 w-4 text-red-600" />
                  My Doctor Consultations & Prescriptions ({summary?.patientAppointments.length ?? 0})
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('hospitals')}
                  className="text-xs font-bold text-red-600 hover:underline"
                >
                  Book New Doctor →
                </button>
              </div>
              <div className="mt-3 space-y-2.5">
                {!summary || summary.patientAppointments.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No appointments booked yet. Visit Hospitals & Doctors to book an in-person or video consultation.
                  </p>
                ) : (
                  summary.patientAppointments.map((apt) => (
                    <div key={apt.id} className="rounded-xl border border-slate-200 p-3.5 text-xs dark:border-slate-800">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {apt.doctorName} · {apt.mode}
                        </span>
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">{apt.status}</span>
                      </div>
                      <p className="text-slate-500">
                        {apt.hospitalName} · Scheduled {apt.scheduledAt}
                      </p>
                      {apt.prescriptionSummary && (
                        <p className="mt-1.5 rounded bg-slate-50 p-2 font-medium text-slate-800 dark:bg-slate-950 dark:text-slate-200">
                          Doctor Rx: {apt.prescriptionSummary}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {['ADMIN', 'SUPER_ADMIN'].includes(role) && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 flex items-center justify-between gap-4 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    Platform Governance & Verification Center
                  </h3>
                  <p className="text-xs text-slate-500">
                    Review newly registered doctors/hospitals, manage accounts, and audit logs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="shrink-0 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-bold text-white dark:bg-slate-100 dark:text-slate-900"
                >
                  Open Admin Console
                </button>
              </div>
            )}
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <HeartPulse className="h-4 w-4 text-red-600" />
                Personal Safety & Care Quick Actions
              </h3>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => onNavigate('sos')}
                  className="flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2.5 font-bold text-white hover:bg-red-700"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  1-Tap SOS
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('ambulances')}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2.5 font-semibold dark:border-slate-700"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  Ambulances
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('family')}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2.5 font-semibold dark:border-slate-700"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Medical Vault
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('records')}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2.5 font-semibold dark:border-slate-700"
                >
                  <Activity className="h-3.5 w-3.5" />
                  All Records
                </button>
              </div>
              <p className="text-xs text-slate-500">
                Active Medications Scheduled: <strong>{medications.length}</strong> · Active SOS Alerts:{' '}
                <strong>{summary?.mySos.filter((s) => s.status !== 'COMPLETED').length ?? 0}</strong>
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
