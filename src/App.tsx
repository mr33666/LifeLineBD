import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  Ambulance,
  Bell,
  Bot,
  Building2,
  Compass,
  Droplets,
  FileArchive,
  HeartPulse,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Moon,
  PhoneCall,
  Pill,
  ShieldAlert,
  ShieldCheck,
  Sun,
  TriangleAlert,
  UserCheck,
  X,
} from 'lucide-react';
import { AiFamilyDisasterPanel } from './components/AiFamilyDisasterPanel';
import { AuthModal } from './components/AuthModal';
import { CareNetworksPanel } from './components/CareNetworksPanel';
import { HospitalDetailModal } from './components/HospitalDetailModal';
import { LiveMapPanel } from './components/LiveMapPanel';
import { RecordAdminPanel } from './components/RecordAdminPanel';
import { RolePortalPanel } from './components/RolePortalPanel';
import { SosEmergencyPanel } from './components/SosEmergencyPanel';
import { ROLE_LABELS, TEXT } from './i18n/translations';
import { apiFetch, getCustomAuthToken, setCustomAuthToken } from './lib/api';
import { auth, googleAuthProvider } from './lib/firebase';
import type {
  BloodRequest,
  ChatMessage,
  DirectoriesPayload,
  EmergencyContact,
  EmergencyRequest,
  GeoPoint,
  Hospital,
  Language,
  MedicalProfile,
  MedicalRecord,
  MedicationReminder,
  NavSection,
  NotificationItem,
  Trip,
  UserProfile,
  UserSession,
} from './types/lifeline';

const DEFAULT_DHAKA_POINT: GeoPoint = {
  lat: 23.7509,
  lng: 90.3911,
  accuracyM: 45,
  address: 'Shahbagh / Panthapath Corridor, Dhaka, Bangladesh',
  source: 'DEFAULT',
  updatedAt: Date.now(),
  consentGranted: false,
};

export default function App() {
  const [lang, setLang] = useState<Language>('en');
  const [darkMode, setDarkMode] = useState(false);
  const [activeNav, setActiveNav] = useState<NavSection>('portal');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [isOffline, setIsOffline] = useState(() => !navigator.onLine);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [sessions, setSessions] = useState<UserSession[]>([]);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [authModalRole, setAuthModalRole] = useState<string>('GENERAL_USER');

  const [location, setLocation] = useState<GeoPoint>(DEFAULT_DHAKA_POINT);
  const [isLiveSharing, setIsLiveSharing] = useState(false);
  const [shareToken, setShareToken] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const [directories, setDirectories] = useState<DirectoriesPayload | null>(null);
  const [inspectedHospital, setInspectedHospital] = useState<Hospital | null>(null);
  const [sosList, setSosList] = useState<EmergencyRequest[]>([]);
  const [bloodRequests, setBloodRequests] = useState<BloodRequest[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [medicalProfile, setMedicalProfile] = useState<MedicalProfile | null>(null);
  const [medicalRecords, setMedicalRecords] = useState<MedicalRecord[]>([]);
  const [medications, setMedications] = useState<MedicationReminder[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);

  const [prefillSos, setPrefillSos] = useState<{ category: string; description: string } | null>(null);
  const [incomingChat, setIncomingChat] = useState<ChatMessage | null>(null);
  const [liveToast, setLiveToast] = useState<string | null>(null);

  const t = TEXT[lang];

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const loadDirectories = useCallback(async (lat: number, lng: number) => {
    try {
      const [dirData, bloodReqs] = await Promise.all([
        apiFetch<DirectoriesPayload>(`/api/directories?lat=${lat}&lng=${lng}`),
        apiFetch<BloodRequest[]>('/api/blood-requests'),
      ]);
      setDirectories(dirData);
      setBloodRequests(bloodReqs);
    } catch {
      // handled gracefully
    }
  }, []);

  const loadUserWorkspace = useCallback(async () => {
    if (!auth.currentUser && !getCustomAuthToken()) {
      setUser(null);
      setSosList([]);
      setTrips([]);
      setContacts([]);
      setMedicalRecords([]);
      setMedications([]);
      setNotifications([]);
      return;
    }
    try {
      const [meData, sosData, tripData, contactData, recData, medData, notifData] = await Promise.all([
        apiFetch<{ user: UserProfile; medicalProfile: MedicalProfile | null; sessions: UserSession[] }>('/api/me'),
        apiFetch<EmergencyRequest[]>('/api/sos'),
        apiFetch<Trip[]>('/api/trips'),
        apiFetch<EmergencyContact[]>('/api/contacts'),
        apiFetch<MedicalRecord[]>('/api/medical-records?includeDeleted=true'),
        apiFetch<MedicationReminder[]>('/api/medications'),
        apiFetch<NotificationItem[]>('/api/notifications'),
      ]);
      setUser(meData.user);
      setMedicalProfile(meData.medicalProfile);
      setSessions(meData.sessions);
      setSosList(sosData);
      setTrips(tripData);
      setContacts(contactData);
      setMedicalRecords(recData);
      setMedications(medData);
      setNotifications(notifData);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sync account.');
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadDirectories(location.lat, location.lng), loadUserWorkspace()]);
  }, [loadDirectories, loadUserWorkspace, location.lat, location.lng]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async () => {
      setAuthLoading(false);
      await loadUserWorkspace();
    });
    return () => unsub();
  }, [loadUserWorkspace]);

  useEffect(() => {
    loadDirectories(location.lat, location.lng);
  }, [loadDirectories, location.lat, location.lng]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as { type: string; payload: unknown };
          if (msg.type === 'chat:message') {
            setIncomingChat(msg.payload as ChatMessage);
          } else if (msg.type === 'sos:created' || msg.type === 'sos:updated') {
            setLiveToast('Emergency SOS status updated in real time.');
            loadUserWorkspace();
          } else if (msg.type === 'trip:updated') {
            setLiveToast('Ambulance trip telemetry updated.');
            loadUserWorkspace();
          } else if (msg.type === 'blood:alert' || msg.type === 'disaster:alert' || msg.type === 'directory:updated') {
            loadDirectories(location.lat, location.lng);
          }
        } catch {
          // ignore invalid frames
        }
      };
      ws.onclose = () => {
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 4000);
        }
      };
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [loadDirectories, loadUserWorkspace, location.lat, location.lng]);

  useEffect(() => {
    if (!liveToast) return;
    const id = window.setTimeout(() => setLiveToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [liveToast]);

  const updatePositionWithAddress = useCallback(
    async (lat: number, lng: number, accuracyM: number, source: 'GPS' | 'MANUAL', explicitLabel?: string) => {
      let address = explicitLabel || `${lat.toFixed(5)}, ${lng.toFixed(5)} (Bangladesh)`;
      if (!explicitLabel) {
        try {
          const res = await apiFetch<{ address: string }>(`/api/maps/reverse-geocode?lat=${lat}&lng=${lng}`);
          if (res.address) address = res.address;
        } catch {
          // fallback coordinate label
        }
      }
      setLocation({
        lat,
        lng,
        accuracyM,
        address,
        source,
        updatedAt: Date.now(),
        consentGranted: source === 'GPS',
      });
      if (auth.currentUser || getCustomAuthToken()) {
        apiFetch('/api/location/update', {
          method: 'POST',
          body: JSON.stringify({ lat, lng, accuracyM, address, source }),
        }).catch(() => {});
      }
    },
    []
  );

  const handleRequestGps = () => {
    if (!('geolocation' in navigator)) {
      setLiveToast('Geolocation is not supported by this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        updatePositionWithAddress(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy, 'GPS');
      },
      () => {
        setLiveToast('Location permission denied. Select a Bangladesh area hub or pin manually on the map.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setLocation((prev) => ({
          ...prev,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: pos.coords.accuracy,
          source: 'GPS',
          updatedAt: Date.now(),
          consentGranted: true,
        }));
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 10000 }
    );
  };

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
    };
  }, []);

  const openAuthModal = (mode: 'login' | 'register' = 'login', role = 'GENERAL_USER') => {
    setAuthModalMode(mode);
    setAuthModalRole(role);
    setAuthModalOpen(true);
  };

  const handleGoogleSignInWithRole = async (role: string) => {
    setAuthError(null);
    setCustomAuthToken(null);
    await signInWithPopup(auth, googleAuthProvider);
    await apiFetch('/api/auth/google-role', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
    await loadUserWorkspace();
    setActiveNav('portal');
  };

  const handleSignOut = async () => {
    setCustomAuthToken(null);
    await signOut(auth).catch(() => {});
    setUser(null);
    setActiveNav('portal');
  };

  const handleCreateShareLink = async () => {
    if (!user) return openAuthModal('login', 'GENERAL_USER');
    try {
      const session = await apiFetch<{ shareToken: string }>('/api/location/share', {
        method: 'POST',
        body: JSON.stringify({ durationMinutes: 60 }),
      });
      setShareToken(session.shareToken);
      setIsLiveSharing(true);
    } catch {
      setLiveToast('Unable to start live sharing session.');
    }
  };

  const handleStopSharing = async () => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsLiveSharing(false);
    setShareToken(null);
    setLocation((prev) => ({ ...prev, consentGranted: false }));
    if (user) {
      await apiFetch('/api/location/share/stop', { method: 'POST' }).catch(() => {});
    }
  };

  const navItems: Array<{ id: NavSection; label: string; icon: typeof Compass }> = [
    { id: 'portal', label: user ? `${ROLE_LABELS[user.activeRole]?.[lang] || user.activeRole} Panel` : 'Public & Role Portals', icon: LayoutDashboard },
    { id: 'command', label: t.navCommand, icon: Compass },
    { id: 'sos', label: t.navSos, icon: ShieldAlert },
    { id: 'hospitals', label: t.navHospitals, icon: Building2 },
    { id: 'blood', label: t.navBlood, icon: Droplets },
    { id: 'ambulances', label: t.navAmbulances, icon: Ambulance },
    { id: 'ai', label: t.navAi, icon: Bot },
    { id: 'family', label: t.navFamily, icon: HeartPulse },
    { id: 'pharmacy', label: t.navPharmacy, icon: Pill },
    { id: 'disasters', label: t.navDisasters, icon: TriangleAlert },
    { id: 'records', label: t.navRecords, icon: FileArchive },
    { id: 'admin', label: t.navAdmin, icon: ShieldCheck },
  ];

  const unreadNotifs = notifications.filter((n) => !n.isRead).length;
  const activeRoleLabel = user ? ROLE_LABELS[user.activeRole]?.[lang] || user.activeRole : 'Public Citizen';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Strict 3-Zone Top Navigation Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/95">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-700 lg:hidden dark:border-slate-800 dark:text-slate-200"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setActiveNav('portal');
              }}
              className="text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-white"
            >
              {t.brand}
            </a>
          </div>

          {/* Zone 2: 5 Concise Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <button
              type="button"
              onClick={() => setActiveNav('portal')}
              className={`hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 ${
                activeNav === 'portal' ? 'text-slate-900 underline underline-offset-8 dark:text-white' : ''
              }`}
            >
              {t.navPortal}
            </button>
            <button
              type="button"
              onClick={() => setActiveNav('command')}
              className={`hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 ${
                activeNav === 'command' ? 'text-slate-900 underline underline-offset-8 dark:text-white' : ''
              }`}
            >
              {t.navCommand}
            </button>
            <button
              type="button"
              onClick={() => setActiveNav('hospitals')}
              className={`hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 ${
                activeNav === 'hospitals' ? 'text-slate-900 underline underline-offset-8 dark:text-white' : ''
              }`}
            >
              Hospitals
            </button>
            <button
              type="button"
              onClick={() => setActiveNav('blood')}
              className={`hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 ${
                activeNav === 'blood' ? 'text-slate-900 underline underline-offset-8 dark:text-white' : ''
              }`}
            >
              Blood
            </button>
            <button
              type="button"
              onClick={() => setActiveNav('ai')}
              className={`hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 ${
                activeNav === 'ai' ? 'text-slate-900 underline underline-offset-8 dark:text-white' : ''
              }`}
            >
              {t.navAi}
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setActiveNav('sos')}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              {t.triggerSos}
            </button>
          </div>
        </div>
      </header>

      {/* Main 1440px Sidebar + Workspace Shell */}
      <div className="mx-auto flex max-w-[1440px] gap-6 px-4 py-6 sm:px-6">
        <aside
          className={`${
            mobileMenuOpen ? 'fixed inset-y-0 left-0 z-50 w-72 overflow-y-auto bg-white p-4 shadow-xl dark:bg-slate-900' : 'hidden'
          } lg:block lg:w-64 lg:shrink-0`}
        >
          <div className="space-y-4">
            {/* Unmistakable Role Identity & Account Card */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              {authLoading ? (
                <p className="text-xs text-slate-500">Checking session...</p>
              ) : user ? (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="inline-flex items-center gap-1.5 text-xs font-bold text-red-600 dark:text-red-400">
                        <UserCheck className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{activeRoleLabel}</span>
                      </p>
                      <p className="mt-1 truncate font-display text-sm font-bold text-slate-900 dark:text-white">
                        {user.fullName}
                      </p>
                      <p className="truncate text-xs text-slate-500">{user.email}</p>
                      <p className="mt-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        {user.verificationStatus} {user.credentialRef ? `· ${user.credentialRef}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNotifDrawerOpen((v) => !v)}
                      className="relative rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300"
                      aria-label="Notifications"
                    >
                      <Bell className="h-4 w-4" />
                      {unreadNotifs > 0 && (
                        <span className="ml-1 text-[10px] font-bold text-red-600 tabular-nums">{unreadNotifs}</span>
                      )}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setActiveNav('admin')}
                      className="rounded-lg border border-slate-200 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      Switch Role
                    </button>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      <LogOut className="h-3 w-3" />
                      {t.signOut}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Public Citizen Mode
                  </p>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Sign in or register by role (Patient, Doctor, Hospital, Driver, Donor, Pharmacy, Admin).
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => openAuthModal('login', 'GENERAL_USER')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 whitespace-nowrap"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => openAuthModal('register', 'GENERAL_USER')}
                      className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 whitespace-nowrap"
                    >
                      Register
                    </button>
                  </div>
                </div>
              )}

              {authError && <p className="text-xs text-red-600">{authError}</p>}

              <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <div className="flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                      lang === 'en' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('bn')}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                      lang === 'bn' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    বাংলা
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setDarkMode((d) => !d)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  aria-label="Toggle dark mode"
                >
                  {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  {darkMode ? 'Light' : 'Dark'}
                </button>
              </div>
            </div>

            {/* Sidebar Module Navigation */}
            <nav className="rounded-xl border border-slate-200 bg-white p-2 space-y-0.5 dark:border-slate-800 dark:bg-slate-900">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Direct National Helpline Fallback */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-bold text-slate-900 dark:text-white">Bangladesh National Helplines</p>
              <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                <a href="tel:999" className="flex items-center justify-between hover:text-red-600">
                  <span>Police / Fire / Ambulance</span>
                  <strong className="font-mono-tabular text-red-600">999</strong>
                </a>
                <a href="tel:16263" className="flex items-center justify-between hover:text-slate-900">
                  <span>DGHS Shastho Batayon</span>
                  <strong className="font-mono-tabular">16263</strong>
                </a>
                <a href="tel:1090" className="flex items-center justify-between hover:text-slate-900">
                  <span>Disaster Early Warning</span>
                  <strong className="font-mono-tabular">1090</strong>
                </a>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="min-w-0 flex-1 space-y-6">
          {notifDrawerOpen && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  Notifications & Alert Log ({notifications.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setNotifDrawerOpen(false)}
                  className="text-xs text-slate-500"
                >
                  Close
                </button>
              </div>
              <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto">
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-500">No notifications yet.</p>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      onClick={async () => {
                        if (!n.isRead) {
                          await apiFetch(`/api/notifications/${n.id}/read`, { method: 'PATCH' });
                          await loadUserWorkspace();
                        }
                      }}
                      className="cursor-pointer rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-950"
                    >
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {n.title} · {n.channel}
                      </p>
                      <p className="text-slate-600 dark:text-slate-400">{n.message}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {liveToast && (
            <div className="rounded-xl border border-slate-300 bg-slate-900 px-4 py-2.5 text-xs font-medium text-white dark:bg-slate-100 dark:text-slate-900">
              {liveToast}
            </div>
          )}

          {/* Dedicated Role Portal / Public Citizen Hub */}
          {activeNav === 'portal' && (
            <RolePortalPanel
              lang={lang}
              user={user}
              location={location}
              directories={directories}
              medications={medications}
              onNavigate={setActiveNav}
              onOpenAuth={openAuthModal}
              onSelectLocationPreset={(lat, lng, addr) => updatePositionWithAddress(lat, lng, 25, 'MANUAL', addr)}
              onInspectHospital={(h) => setInspectedHospital(h)}
              onRefresh={refreshAll}
            />
          )}

          {activeNav === 'command' && (
            <>
              <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                  <div className="max-w-3xl space-y-2">
                    <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                      LifeLine Bangladesh · {t.tagline} · Active View: {activeRoleLabel}
                    </p>
                    <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl [text-wrap:balance] dark:text-white">
                      {t.heroHeadline}
                    </h1>
                    <p className="text-sm text-slate-600 dark:text-slate-300">{t.heroSub}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <a
                      href="tel:999"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200"
                    >
                      <PhoneCall className="h-3.5 w-3.5 text-red-600" />
                      {t.call999}
                    </a>
                    <button
                      type="button"
                      onClick={() => setActiveNav('ai')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap dark:bg-slate-100 dark:text-slate-900"
                    >
                      <Bot className="h-3.5 w-3.5" />
                      {t.navAi}
                    </button>
                  </div>
                </div>
              </section>

              <LiveMapPanel
                lang={lang}
                location={location}
                isOffline={isOffline}
                isLiveSharing={isLiveSharing}
                shareToken={shareToken}
                directories={directories}
                onRequestGps={handleRequestGps}
                onManualLocation={(lat, lng, label) => updatePositionWithAddress(lat, lng, 15, 'MANUAL', label)}
                onStopSharing={handleStopSharing}
                onCreateShareLink={handleCreateShareLink}
                onQuickSos={() => setActiveNav('sos')}
                onInspectHospital={(h) => setInspectedHospital(h)}
              />
            </>
          )}

          {activeNav === 'sos' && (
            <SosEmergencyPanel
              lang={lang}
              user={user}
              location={location}
              sosList={sosList}
              prefillCategory={prefillSos?.category}
              prefillDescription={prefillSos?.description}
              onRefresh={refreshAll}
              onRequireAuth={() => openAuthModal('login', 'GENERAL_USER')}
              incomingChat={incomingChat}
            />
          )}

          {(activeNav === 'hospitals' ||
            activeNav === 'blood' ||
            activeNav === 'ambulances' ||
            activeNav === 'pharmacy') && (
            <CareNetworksPanel
              mode={activeNav}
              lang={lang}
              user={user}
              location={location}
              directories={directories}
              bloodRequests={bloodRequests}
              trips={trips}
              medications={medications}
              onRefresh={refreshAll}
              onRequireAuth={() => openAuthModal('login', 'GENERAL_USER')}
              onInspectHospital={(h) => setInspectedHospital(h)}
            />
          )}

          {(activeNav === 'ai' || activeNav === 'family' || activeNav === 'disasters') && (
            <AiFamilyDisasterPanel
              mode={activeNav}
              lang={lang}
              user={user}
              location={location}
              directories={directories}
              contacts={contacts}
              medicalProfile={medicalProfile}
              medicalRecords={medicalRecords}
              onRefresh={refreshAll}
              onRequireAuth={() => openAuthModal('login', 'GENERAL_USER')}
              onPrefillSos={(cat, desc) => {
                setPrefillSos({ category: cat, description: desc });
                setActiveNav('sos');
              }}
            />
          )}

          {(activeNav === 'records' || activeNav === 'admin') && (
            <RecordAdminPanel
              mode={activeNav}
              lang={lang}
              user={user}
              sessions={sessions}
              onRefresh={refreshAll}
              onRequireAuth={() => openAuthModal('login', 'GENERAL_USER')}
            />
          )}

          <footer className="border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>LifeLine Bangladesh (LifeLine BD) · Connecting People, Saving Lives.</span>
              <span>All timestamps displayed in Bangladesh Standard Time (UTC+6)</span>
            </div>
          </footer>
        </main>
      </div>

      {/* Role-Specific Account Creation & Login Modal */}
      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        initialRole={authModalRole}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={async (signedInUser) => {
          setUser(signedInUser);
          await refreshAll();
          setActiveNav('portal');
          setLiveToast(`Signed in as ${ROLE_LABELS[signedInUser.activeRole]?.[lang] || signedInUser.activeRole}`);
        }}
        onGoogleSignInWithRole={handleGoogleSignInWithRole}
      />

      {/* Deep Hospital Detail Modal */}
      <HospitalDetailModal
        hospital={inspectedHospital}
        doctors={directories?.doctors || []}
        lang={lang}
        onClose={() => setInspectedHospital(null)}
        onRouteHospital={(h) => {
          setLiveToast(`Viewing ${h.name} on Command Map.`);
          setActiveNav('command');
        }}
        onBookDoctor={() => {
          setActiveNav('hospitals');
        }}
      />
    </div>
  );
}
