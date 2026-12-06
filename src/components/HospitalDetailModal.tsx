import {
  Activity,
  Ambulance,
  Building2,
  Calendar,
  Clock,
  Droplets,
  MapPin,
  Navigation,
  PhoneCall,
  ShieldCheck,
  Stethoscope,
  Wind,
  X,
} from 'lucide-react';
import { formatBst } from '../i18n/translations';
import type { Doctor, Hospital, Language } from '../types/lifeline';

interface HospitalDetailModalProps {
  hospital: Hospital | null;
  doctors: Doctor[];
  lang: Language;
  onClose: () => void;
  onRouteHospital?: (hospital: Hospital) => void;
  onBookDoctor?: (doctor: Doctor) => void;
}

export function HospitalDetailModal({
  hospital,
  doctors,
  lang,
  onClose,
  onRouteHospital,
  onBookDoctor,
}: HospitalDetailModalProps) {
  if (!hospital) return null;

  const attachedDoctors = doctors.filter((d) => d.hospitalId === hospital.id);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={hospital.name}
    >
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white/95 px-6 py-4 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                {hospital.verifiedStatus} · {hospital.regNo}
              </span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {hospital.facilityType.replace('_', ' ')}
              </span>
              <span className="font-mono-tabular font-semibold text-red-600 dark:text-red-400">
                {hospital.distanceKm} km away
              </span>
            </div>
            <h2 className="mt-1.5 text-xl font-extrabold text-slate-900 dark:text-white">
              {lang === 'bn' ? hospital.nameBn : hospital.name}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {hospital.nameBn !== hospital.name && lang === 'en' ? `${hospital.nameBn} · ` : ''}
              {hospital.traumaLevel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label="Close hospital details"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-6 p-6">
          {/* Location & Hotline Strip */}
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950">
            <div className="space-y-1.5 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                <MapPin className="h-4 w-4 text-red-600" />
                {hospital.upazilaThana}, {hospital.district} ({hospital.division} Division)
              </p>
              <p className="text-slate-600 dark:text-slate-300">{hospital.address}</p>
              <p className="font-mono-tabular text-slate-500">
                GPS: {hospital.lat.toFixed(5)}, {hospital.lng.toFixed(5)}
              </p>
              <p className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                <Clock className="h-3.5 w-3.5" />
                {hospital.visitingHours}
              </p>
            </div>
            <div className="flex flex-col justify-between gap-2 text-xs">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  ER Triage / Admission Ticket: <span className="tabular-nums">৳{hospital.emergencyFeeBdt}</span>
                </p>
                <p className="text-slate-500">
                  Primary ER: <strong className="text-red-600">{hospital.erPhone}</strong>
                  {hospital.hotlineSecondary ? ` · Desk: ${hospital.hotlineSecondary}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={`tel:${hospital.erPhone}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700"
                >
                  <PhoneCall className="h-3.5 w-3.5" />
                  Call ER {hospital.erPhone}
                </a>
                {onRouteHospital && (
                  <button
                    type="button"
                    onClick={() => {
                      onRouteHospital(hospital);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Route & ETA on Map
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Critical Care Bed Matrix */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                <Activity className="h-4 w-4 text-red-600" />
                Live Bed & Critical Care Availability
              </h3>
              <span className="text-xs tabular-nums text-slate-500">
                {hospital.dataFresh
                  ? `Verified Fresh (${hospital.bedDataAgeMinutes}m ago · ${formatBst(hospital.bedUpdatedAt)})`
                  : `Last updated ${formatBst(hospital.bedUpdatedAt)} — Call ER to confirm`}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                { label: 'ICU Beds', value: hospital.icuBedsAvailable },
                { label: 'Cardiac CCU', value: hospital.ccuBedsAvailable },
                { label: 'Neonatal NICU', value: hospital.nicuBedsAvailable },
                { label: 'Burn Unit', value: hospital.burnUnitBedsAvailable },
                { label: 'General Ward', value: hospital.generalBedsAvailable },
              ].map((bed) => (
                <div
                  key={bed.label}
                  className="rounded-xl border border-slate-200 bg-white p-3 text-center dark:border-slate-800 dark:bg-slate-950"
                >
                  <p className="text-[11px] font-medium text-slate-500">{bed.label}</p>
                  <p className="mt-1 text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {hospital.dataFresh ? bed.value : 'Verify'}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Infrastructure & Diagnostic Capabilities */}
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Infrastructure & Emergency Readiness</h3>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 text-xs">
              {[
                { label: '24/7 Emergency Room', ok: hospital.erAvailable, icon: Building2 },
                { label: 'Central Oxygen Plant', ok: hospital.oxygenAvailable, icon: Wind },
                { label: 'In-House Blood Bank', ok: hospital.hasBloodBank, icon: Droplets },
                { label: '24/7 CT Scan & MRI', ok: hospital.hasCtMri, icon: Activity },
                { label: 'Renal Dialysis Unit', ok: hospital.hasDialysis, icon: ShieldCheck },
                { label: 'Ambulance Bay / Helipad', ok: hospital.hasAmbulanceBay, icon: Ambulance, extra: hospital.hasHelipad ? ' (Helipad)' : '' },
              ].map((cap) => {
                const Icon = cap.icon;
                return (
                  <div
                    key={cap.label}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                      cap.ok
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200'
                        : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 font-medium">
                      <Icon className="h-3.5 w-3.5" />
                      {cap.label}
                      {cap.extra || ''}
                    </span>
                    <span className="font-bold">{cap.ok ? 'YES' : 'NO'}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Clinical Departments & Services */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Clinical Departments</h4>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(hospital.departmentsJson.length > 0 ? hospital.departmentsJson : hospital.servicesJson).map((dept) => (
                  <span
                    key={dept}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    {dept}
                  </span>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Specialized Units</h4>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {hospital.servicesJson.map((srv) => (
                  <span
                    key={srv}
                    className="rounded-md border border-red-200 bg-red-50/60 px-2 py-1 text-xs font-medium text-red-800 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-200"
                  >
                    {srv}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Attached BMDC Specialists */}
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
              <Stethoscope className="h-4 w-4 text-slate-600 dark:text-slate-300" />
              On-Roster BMDC Specialists ({attachedDoctors.length})
            </h3>
            {attachedDoctors.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                24/7 Duty Emergency Medical Officers on call via ER desk {hospital.erPhone}.
              </p>
            ) : (
              <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {attachedDoctors.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {lang === 'bn' ? doc.nameBn : doc.name}
                      </p>
                      <p className="text-xs font-medium text-red-600 dark:text-red-400">{doc.specialization}</p>
                      <p className="truncate text-[11px] text-slate-500">
                        {doc.bmdcReg} · {doc.chamberSchedule} · ৳{doc.consultationFeeBdt}
                      </p>
                    </div>
                    {onBookDoctor && (
                      <button
                        type="button"
                        onClick={() => {
                          onBookDoctor(doc);
                          onClose();
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                      >
                        <Calendar className="h-3 w-3" />
                        Book
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
