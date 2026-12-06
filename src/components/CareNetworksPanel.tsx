import { useState } from 'react';
import {
  Ambulance as AmbulanceIcon,
  Building2,
  Calendar,
  Droplets,
  Navigation,
  PhoneCall,
  Pill,
  Search,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { formatBst } from '../i18n/translations';
import { apiFetch } from '../lib/api';
import type {
  BloodRequest,
  DirectoriesPayload,
  GeoPoint,
  Hospital,
  Language,
  MedicationReminder,
  Trip,
  UserProfile,
} from '../types/lifeline';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

interface CareNetworksPanelProps {
  mode: 'hospitals' | 'blood' | 'ambulances' | 'pharmacy';
  lang: Language;
  user: UserProfile | null;
  location: GeoPoint;
  directories: DirectoriesPayload | null;
  bloodRequests: BloodRequest[];
  trips: Trip[];
  medications: MedicationReminder[];
  onRefresh: () => Promise<void>;
  onRequireAuth: () => void;
  onInspectHospital?: (hospital: Hospital) => void;
}

export function CareNetworksPanel({
  mode,
  lang,
  user,
  location,
  directories,
  bloodRequests,
  trips,
  medications,
  onRefresh,
  onRequireAuth,
  onInspectHospital,
}: CareNetworksPanelProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [districtFilter, setDistrictFilter] = useState<string>('ALL');
  const [selectedBloodGroup, setSelectedBloodGroup] = useState<string>('');
  const [bookingDoctorId, setBookingDoctorId] = useState<number | null>(null);
  const [bookingMode, setBookingMode] = useState<'IN_PERSON' | 'ONLINE'>('IN_PERSON');
  const [bookingTime, setBookingTime] = useState('2026-12-05T10:30');
  const [bloodPatientName, setBloodPatientName] = useState('');
  const [bloodHospitalName, setBloodHospitalName] = useState('Dhaka Medical College Hospital');
  const [bloodUnits, setBloodUnits] = useState(1);
  const [donorBloodGroup, setDonorBloodGroup] = useState('O+');
  const [donorDistrict, setDonorDistrict] = useState('Dhaka');
  const [medName, setMedName] = useState('');
  const [medDosage, setMedDosage] = useState('1 tablet after meal');
  const [medTime, setMedTime] = useState('09:00');
  const [medRefill, setMedRefill] = useState('2026-12-20');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const q = searchTerm.trim().toLowerCase();

  const handleBookAppointment = async (doctorId: number, hospitalId: number) => {
    if (!user) return onRequireAuth();
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({ doctorId, hospitalId, mode: bookingMode, scheduledAt: bookingTime }),
      });
      setBookingDoctorId(null);
      setNotice('Appointment confirmed and recorded in your Medical & Consultation Record Center.');
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Appointment booking failed.');
    }
  };

  const handleDispatchAmbulance = async (ambulanceId: number, hospitalName: string) => {
    if (!user) return onRequireAuth();
    setError(null);
    setNotice(null);
    try {
      const targetHospital = directories?.hospitals.find((h) => h.name === hospitalName) || directories?.hospitals[0];
      await apiFetch('/api/trips', {
        method: 'POST',
        body: JSON.stringify({
          ambulanceId,
          pickupLat: location.lat,
          pickupLng: location.lng,
          pickupAddress: location.address,
          destLat: targetHospital?.lat ?? 23.7258,
          destLng: targetHospital?.lng ?? 90.3976,
          destAddress: targetHospital?.name ?? hospitalName,
        }),
      });
      setNotice('Verified ambulance dispatched! Live ETA and route tracking activated.');
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ambulance dispatch failed.');
    }
  };

  const handleAdvanceTrip = async (tripId: number, status: string) => {
    try {
      await apiFetch(`/api/trips/${tripId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update trip.');
    }
  };

  const handleCreateBloodRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequireAuth();
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/blood-requests', {
        method: 'POST',
        body: JSON.stringify({
          patientName: bloodPatientName.trim() || user.fullName,
          bloodGroup: selectedBloodGroup || 'O+',
          unitsNeeded: bloodUnits,
          hospitalName: bloodHospitalName,
          district: 'Dhaka',
          lat: location.lat,
          lng: location.lng,
          urgency: 'CRITICAL',
        }),
      });
      setBloodPatientName('');
      setNotice('Urgent blood request broadcasted to compatible verified donors nearby.');
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to post blood request.');
    }
  };

  const handleRegisterDonor = async () => {
    if (!user) return onRequireAuth();
    try {
      await apiFetch('/api/blood-donors/register', {
        method: 'POST',
        body: JSON.stringify({
          bloodGroup: donorBloodGroup,
          district: donorDistrict,
          lat: location.lat,
          lng: location.lng,
          phone: user.phone || '+880-1700-000000',
        }),
      });
      setNotice(`Registered as verified ${donorBloodGroup} blood donor in ${donorDistrict}.`);
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Donor registration failed.');
    }
  };

  const handleRespondBlood = async (requestId: number) => {
    if (!user) return onRequireAuth();
    try {
      await apiFetch(`/api/blood-requests/${requestId}/respond`, { method: 'PATCH' });
      setNotice('Thank you! Matched as responding donor for this emergency blood request.');
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to respond.');
    }
  };

  const handleAddMedication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequireAuth();
    if (!medName.trim()) return;
    try {
      await apiFetch('/api/medications', {
        method: 'POST',
        body: JSON.stringify({
          medicineName: medName.trim(),
          dosage: medDosage,
          scheduleTime: medTime,
          refillDate: medRefill,
        }),
      });
      setMedName('');
      setNotice('Medication reminder scheduled.');
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save medication reminder.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Shared Search & Feedback Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by hospital, thana, doctor specialty, district, medicine, or plate..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-white"
          />
        </div>
        {(mode === 'hospitals' || mode === 'ambulances') && (
          <select
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            aria-label="Filter by Bangladesh district"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="ALL">All Bangladesh Divisions</option>
            <option value="Dhaka">Dhaka</option>
            <option value="Chattogram">Chattogram</option>
            <option value="Sylhet">Sylhet</option>
            <option value="Rajshahi">Rajshahi</option>
            <option value="Khulna">Khulna</option>
            <option value="Barishal">Barishal</option>
          </select>
        )}
        {notice && <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{notice}</p>}
        {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
      </div>

      {/* 1. HOSPITALS & DOCTORS */}
      {mode === 'hospitals' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="relative h-52 w-full bg-slate-200 dark:bg-slate-800">
                <img
                  src="/src/assets/images/modern_hospital_bangladesh_1796386717523.jpg"
                  alt="Verified multi-specialty hospital in Bangladesh"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="p-5 space-y-2">
                <p className="text-xs font-medium text-slate-500">DGHS Verified Network · Freshness Monitored</p>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {lang === 'bn' ? 'যাচাইকৃত হাসপাতাল ও জরুরি বিভাগ' : 'Verified Hospitals & Live ER Readiness'}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  ICU and general bed counts are displayed only when verified and updated within the 120-minute freshness window.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
              {directories?.hospitals
                .filter(
                  (h) =>
                    (districtFilter === 'ALL' || h.district === districtFilter) &&
                    (!q ||
                      h.name.toLowerCase().includes(q) ||
                      h.district.toLowerCase().includes(q) ||
                      h.upazilaThana.toLowerCase().includes(q) ||
                      h.servicesJson.some((s) => s.toLowerCase().includes(q)))
                )
                .map((h) => (
                  <div
                    key={h.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {h.upazilaThana}, {h.district} · {h.regNo}
                        </span>
                        <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                          {h.distanceKm} km
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">
                        {lang === 'bn' ? h.nameBn : h.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">{h.address}</p>
                      <p className="mt-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        {h.traumaLevel} · ER Fee ৳{h.emergencyFeeBdt}
                      </p>

                      <div className="mt-3 grid grid-cols-4 gap-2 border-y border-slate-100 py-2.5 text-center dark:border-slate-800">
                        <div>
                          <p className="text-[11px] text-slate-500">ICU</p>
                          <p className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                            {h.dataFresh ? h.icuBedsAvailable : 'Verify'}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500">CCU</p>
                          <p className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                            {h.dataFresh ? h.ccuBedsAvailable : 'Verify'}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500">NICU</p>
                          <p className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                            {h.dataFresh ? h.nicuBedsAvailable : 'Verify'}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500">General</p>
                          <p className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                            {h.dataFresh ? h.generalBedsAvailable : 'Verify'}
                          </p>
                        </div>
                      </div>
                      <p className="mt-2 text-[11px] text-slate-600 dark:text-slate-400">
                        {h.hasCtMri ? 'CT/MRI · ' : ''}
                        {h.hasBloodBank ? 'Blood Bank · ' : ''}
                        {h.hasDialysis ? 'Dialysis · ' : ''}
                        {h.oxygenAvailable ? 'Central O₂' : ''}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2">
                      <span className="text-[11px] tabular-nums text-slate-500">
                        {formatBst(h.bedUpdatedAt)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {onInspectHospital && (
                          <button
                            type="button"
                            onClick={() => onInspectHospital(h)}
                            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                          >
                            Details
                          </button>
                        )}
                        <a
                          href={`tel:${h.erPhone}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap"
                        >
                          <PhoneCall className="h-3 w-3" />
                          ER {h.erPhone}
                        </a>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </div>

          {/* Verified Doctors Directory */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <img
                  src="/src/assets/images/doctor_bangladesh_portrait_1796386718930.jpg"
                  alt="BMDC verified specialist physician in Bangladesh"
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                />
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    BMDC-Verified Specialists & Online Consultations
                  </h3>
                  <p className="text-xs text-slate-500">Book in-person emergency follow-ups or teleconsultation</p>
                </div>
              </div>
              <Stethoscope className="h-5 w-5 text-slate-400" />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {directories?.doctors
                .filter(
                  (d) =>
                    !q ||
                    d.name.toLowerCase().includes(q) ||
                    d.specialization.toLowerCase().includes(q) ||
                    d.hospitalName.toLowerCase().includes(q)
                )
                .map((doc) => (
                  <div
                    key={doc.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                        {doc.bmdcReg}
                      </span>
                      <span className="tabular-nums">৳{doc.consultationFeeBdt}</span>
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                        {lang === 'bn' ? doc.nameBn : doc.name}
                      </h4>
                      <p className="text-xs font-medium text-red-600 dark:text-red-400">{doc.specialization}</p>
                      <p className="text-xs text-slate-500">
                        {doc.qualification} · {doc.experienceYears} yrs exp
                      </p>
                      <p className="mt-1 flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400">
                        <Building2 className="h-3.5 w-3.5" />
                        {doc.hospitalName}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Chamber: {doc.chamberSchedule} ({doc.languages})
                      </p>
                    </div>

                    {bookingDoctorId === doc.id ? (
                      <div className="space-y-2 border-t border-slate-200 pt-2.5 dark:border-slate-800">
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={bookingMode}
                            onChange={(e) => setBookingMode(e.target.value as 'IN_PERSON' | 'ONLINE')}
                            className="rounded border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                          >
                            <option value="IN_PERSON">In-Person</option>
                            <option value="ONLINE">Online Video</option>
                          </select>
                          <input
                            type="datetime-local"
                            value={bookingTime}
                            onChange={(e) => setBookingTime(e.target.value)}
                            className="rounded border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleBookAppointment(doc.id, doc.hospitalId)}
                            className="flex-1 rounded-lg bg-slate-900 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                          >
                            Confirm Booking
                          </button>
                          <button
                            type="button"
                            onClick={() => setBookingDoctorId(null)}
                            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-600 dark:border-slate-700"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setBookingDoctorId(doc.id)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white py-2 text-xs font-semibold text-slate-900 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                      >
                        <Calendar className="h-3.5 w-3.5" />
                        Book Consultation
                      </button>
                    )}
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. BLOOD DONORS & BLOOD BANKS */}
      {mode === 'blood' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <form
              onSubmit={handleCreateBloodRequest}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Urgent Blood Request</h2>
                <Droplets className="h-5 w-5 text-red-600" />
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {BLOOD_GROUPS.map((bg) => (
                  <button
                    key={bg}
                    type="button"
                    onClick={() => setSelectedBloodGroup(selectedBloodGroup === bg ? '' : bg)}
                    className={`rounded-lg border py-2 text-xs font-bold ${
                      selectedBloodGroup === bg
                        ? 'border-red-600 bg-red-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200'
                    }`}
                  >
                    {bg}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={bloodPatientName}
                onChange={(e) => setBloodPatientName(e.target.value)}
                placeholder="Patient name (optional)"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={bloodHospitalName}
                  onChange={(e) => setBloodHospitalName(e.target.value)}
                  placeholder="Hospital"
                  className="col-span-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={bloodUnits}
                  onChange={(e) => setBloodUnits(Number(e.target.value))}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-red-600 py-2.5 text-xs font-bold text-white hover:bg-red-700"
              >
                Broadcast Blood Request ({selectedBloodGroup || 'O+'})
              </button>
            </form>

            {/* Register as Verified Donor */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Become a Verified Blood Donor</h3>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={donorBloodGroup}
                  onChange={(e) => setDonorBloodGroup(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      Group {bg}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={donorDistrict}
                  onChange={(e) => setDonorDistrict(e.target.value)}
                  placeholder="District"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <button
                type="button"
                onClick={handleRegisterDonor}
                className="w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
              >
                Register Donor Availability
              </button>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-7">
            {/* Active Blood Requests */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Active Blood Requests ({bloodRequests.length})
              </h3>
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {bloodRequests.length === 0 ? (
                  <p className="py-3 text-xs text-slate-500">No active emergency blood requests right now.</p>
                ) : (
                  bloodRequests.map((req) => (
                    <div key={req.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {req.bloodGroup} · {req.unitsNeeded} Unit(s) · {req.hospitalName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {req.code} · Patient: {req.patientName} · {formatBst(req.createdAt)}
                        </p>
                      </div>
                      {req.status === 'OPEN' ? (
                        <button
                          type="button"
                          onClick={() => handleRespondBlood(req.id)}
                          className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                        >
                          I Can Donate
                        </button>
                      ) : (
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          {req.status} ({req.matchedDonorName})
                        </span>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Verified Blood Banks + Stock Expiry */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Verified Blood Banks & Stock Expiry Alerts
              </h3>
              <div className="mt-3 space-y-4">
                {directories?.bloodBanks.map((bank) => (
                  <div key={bank.id} className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">{bank.name}</p>
                        <p className="text-xs text-slate-500">
                          {bank.address} · {bank.distanceKm} km
                        </p>
                      </div>
                      <a href={`tel:${bank.phone}`} className="text-xs font-semibold text-red-600">
                        {bank.phone}
                      </a>
                    </div>
                    <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-8">
                      {BLOOD_GROUPS.map((bg) => {
                        const stock = bank.inventoryJson[bg];
                        return (
                          <div
                            key={bg}
                            className="rounded border border-slate-100 bg-slate-50 p-1.5 text-center dark:border-slate-800 dark:bg-slate-950"
                          >
                            <p className="text-[11px] font-bold text-red-600">{bg}</p>
                            <p className="text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                              {stock?.units ?? 0}u
                            </p>
                            <p className="text-[10px] tabular-nums text-slate-400">
                              {stock?.nearestExpiry?.slice(5) || '—'}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Smart Compatible Donors */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Nearby Verified Donors ({directories?.bloodDonors.length ?? 0})
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {directories?.bloodDonors
                  .filter((d) => !selectedBloodGroup || d.bloodGroup === selectedBloodGroup)
                  .map((donor) => (
                    <div
                      key={donor.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                    >
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {donor.fullName} · <span className="text-red-600">{donor.bloodGroup}</span>
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {donor.district} · {donor.distanceKm} km · {donor.totalDonations} donations
                        </p>
                      </div>
                      <a
                        href={`tel:${donor.phone}`}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        Call
                      </a>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. AMBULANCE & LIVE TRIPS */}
      {mode === 'ambulances' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <img
                src="/src/assets/images/dhaka_emergency_ambulance_1796386716980.jpg"
                alt="Verified LifeLine Bangladesh emergency medical ambulance at hospital bay"
                referrerPolicy="no-referrer"
                className="h-52 w-full object-cover"
              />
              <div className="p-5 space-y-2">
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  BRTA & Hospital Verified Fleet
                </p>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Verified Ambulance Dispatch & Live Trips
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Verified medical ambulances carry oxygen, trauma kits, and licensed drivers—clearly separated from non-medical transport.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
              {directories?.ambulances
                .filter(
                  (a) =>
                    (districtFilter === 'ALL' || a.district === districtFilter) &&
                    (!q ||
                      a.vehiclePlate.toLowerCase().includes(q) ||
                      a.hospitalName.toLowerCase().includes(q) ||
                      a.district.toLowerCase().includes(q))
                )
                .map((amb) => (
                  <div
                    key={amb.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {amb.isVerifiedAmbulance ? 'Verified Ambulance' : 'Support Vehicle'}
                        </span>
                        <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                          ETA {amb.etaMinutes} min · {amb.isOnline ? 'Online' : 'Offline'}
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">
                        {amb.vehicleType.replace('_', ' ')} · {amb.vehiclePlate}
                      </h3>
                      <p className="text-xs text-slate-500">
                        Driver: {amb.driverName} ({amb.licenseNo})
                      </p>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        Base: {amb.hospitalName} ({amb.district}) · {amb.distanceKm} km · Base ৳{amb.baseFareBdt} + ৳{amb.perKmFareBdt}/km
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Onboard: {amb.equipmentJson.join(' · ')}
                      </p>
                    </div>
                    <div className="mt-3 flex items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => handleDispatchAmbulance(amb.id, amb.hospitalName)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-600 py-2 text-xs font-semibold text-white hover:bg-red-700"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        Dispatch Now
                      </button>
                      <a
                        href={`tel:${amb.driverPhone}`}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        Call
                      </a>
                    </div>
                  </div>
                ))}
            </div>
          </div>

          {/* Active & Recent Ambulance Trips */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <AmbulanceIcon className="h-4 w-4 text-red-600" />
              Active & Recent Ambulance Trips ({trips.length})
            </h3>
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {trips.length === 0 ? (
                <p className="py-3 text-xs text-slate-500">No ambulance trips logged yet.</p>
              ) : (
                trips.map((trip) => (
                  <div key={trip.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="text-xs font-bold font-mono-tabular text-slate-900 dark:text-white">
                        {trip.code} · {trip.status}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {trip.pickupAddress} → {trip.destAddress}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {trip.distanceKm} km · ETA {trip.etaMinutes} min · Fare ৳{trip.fareBdt} ({trip.paymentStatus}) ·{' '}
                        {formatBst(trip.startedAt)}
                      </p>
                    </div>
                    {trip.status !== 'COMPLETED' && trip.status !== 'CANCELLED' && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleAdvanceTrip(trip.id, trip.status === 'EN_ROUTE' ? 'ARRIVED' : 'COMPLETED')}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                        >
                          {trip.status === 'EN_ROUTE' ? 'Mark Arrived' : 'Complete & Pay ৳' + trip.fareBdt}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdvanceTrip(trip.id, 'CANCELLED')}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 dark:border-slate-700"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. PHARMACY & MEDICATION REMINDERS */}
      {mode === 'pharmacy' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    DGDA-Verified Pharmacies & Medicine Stock
                  </h2>
                  <p className="text-xs text-slate-500">
                    Prescription-only medicines require a valid doctor prescription before dispensing.
                  </p>
                </div>
                <Pill className="h-5 w-5 text-slate-400" />
              </div>

              <div className="space-y-3">
                {directories?.pharmacies
                  .filter(
                    (p) =>
                      !q ||
                      p.name.toLowerCase().includes(q) ||
                      p.medicinesJson.some(
                        (m) => m.name.toLowerCase().includes(q) || m.generic.toLowerCase().includes(q)
                      )
                  )
                  .map((pharm) => (
                    <div key={pharm.id} className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{pharm.name}</h3>
                          <p className="text-xs text-slate-500">
                            {pharm.address} · {pharm.distanceKm} km · {pharm.isOpen24h ? 'Open 24 Hours' : 'Day Shift'}
                          </p>
                        </div>
                        <a href={`tel:${pharm.phone}`} className="text-xs font-semibold text-red-600">
                          {pharm.phone}
                        </a>
                      </div>
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800">
                              <th className="py-1.5 font-medium">Medicine</th>
                              <th className="py-1.5 font-medium">Generic</th>
                              <th className="py-1.5 font-medium text-right">Price</th>
                              <th className="py-1.5 font-medium text-right">Control</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {pharm.medicinesJson.map((m) => (
                              <tr key={m.name}>
                                <td className="py-1.5 font-medium text-slate-900 dark:text-white">{m.name}</td>
                                <td className="py-1.5 text-slate-500">{m.generic}</td>
                                <td className="py-1.5 text-right tabular-nums">৳{m.priceBdt}</td>
                                <td className="py-1.5 text-right text-slate-600 dark:text-slate-300">
                                  {m.rxRequired ? 'Rx Required' : 'OTC'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <form
              onSubmit={handleAddMedication}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900"
            >
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Medication & Refill Reminders</h3>
              <input
                type="text"
                value={medName}
                onChange={(e) => setMedName(e.target.value)}
                placeholder="Medicine name (from your prescription)"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={medDosage}
                  onChange={(e) => setMedDosage(e.target.value)}
                  placeholder="Dosage"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="time"
                  value={medTime}
                  onChange={(e) => setMedTime(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="date"
                  value={medRefill}
                  onChange={(e) => setMedRefill(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
              >
                Add Medication Schedule
              </button>
            </form>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Your Scheduled Medications ({medications.length})
              </h3>
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {medications.length === 0 ? (
                  <p className="py-2 text-xs text-slate-500">No medication reminders scheduled yet.</p>
                ) : (
                  medications.map((m) => (
                    <div key={m.id} className="flex items-center justify-between py-2.5 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">{m.medicineName}</p>
                        <p className="text-slate-500 tabular-nums">
                          {m.dosage} · Daily at {m.scheduleTime} · Refill {m.refillDate}
                        </p>
                      </div>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        {m.isActive ? 'Active' : 'Paused'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
