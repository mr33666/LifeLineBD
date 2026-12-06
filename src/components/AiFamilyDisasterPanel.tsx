import { useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  Bot,
  FileText,
  HeartPulse,
  Mic,
  Send,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  Volume2,
} from 'lucide-react';
import { formatBst } from '../i18n/translations';
import { apiFetch } from '../lib/api';
import type {
  DirectoriesPayload,
  EmergencyContact,
  GeoPoint,
  Language,
  MedicalProfile,
  MedicalRecord,
  UserProfile,
} from '../types/lifeline';

interface AiAssistPayload {
  reply: string;
  urgencyLevel: 'LIFE_THREATENING' | 'URGENT' | 'MODERATE' | 'INFORMATIONAL';
  recommendedCategory: string;
  shouldPromptSos: boolean;
  firstAidSteps: string[];
  disclaimer: string;
}

interface AiFamilyDisasterPanelProps {
  mode: 'ai' | 'family' | 'disasters';
  lang: Language;
  user: UserProfile | null;
  location: GeoPoint;
  directories: DirectoriesPayload | null;
  contacts: EmergencyContact[];
  medicalProfile: MedicalProfile | null;
  medicalRecords: MedicalRecord[];
  onRefresh: () => Promise<void>;
  onRequireAuth: () => void;
  onPrefillSos: (category: string, description: string) => void;
}

export function AiFamilyDisasterPanel({
  mode,
  lang,
  user,
  location,
  directories,
  contacts,
  medicalProfile,
  medicalRecords,
  onRefresh,
  onRequireAuth,
  onPrefillSos,
}: AiFamilyDisasterPanelProps) {
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiHistory, setAiHistory] = useState<Array<{ query: string; response: AiAssistPayload }>>([]);
  const [listening, setListening] = useState(false);

  const [contactName, setContactName] = useState('');
  const [contactRel, setContactRel] = useState('Spouse / Family');
  const [contactPhone, setContactPhone] = useState('');

  const [medForm, setMedForm] = useState<MedicalProfile>({
    bloodGroup: medicalProfile?.bloodGroup || 'O+',
    allergies: medicalProfile?.allergies || 'None recorded',
    conditions: medicalProfile?.conditions || 'None recorded',
    medications: medicalProfile?.medications || 'None recorded',
    vaccinations: medicalProfile?.vaccinations || 'Standard immunization',
    emergencyNotes: medicalProfile?.emergencyNotes || '',
    consentShareWithResponders: medicalProfile?.consentShareWithResponders ?? true,
  });

  const [recType, setRecType] = useState('DIAGNOSTIC');
  const [recTitle, setRecTitle] = useState('');
  const [recProvider, setRecProvider] = useState('');
  const [recSummary, setRecSummary] = useState('');
  const [showArchivedRecords, setShowArchivedRecords] = useState(false);

  const [disasterTitle, setDisasterTitle] = useState('');
  const [disasterType, setDisasterType] = useState('FLOOD');
  const [disasterDistrict, setDisasterDistrict] = useState('Sylhet');
  const [disasterDesc, setDisasterDesc] = useState('');

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setError(null);
    const queryText = aiPrompt.trim();
    try {
      const result = await apiFetch<AiAssistPayload>('/api/ai/assist', {
        method: 'POST',
        body: JSON.stringify({
          message: queryText,
          language: lang,
          district: 'Dhaka',
        }),
      });
      setAiHistory((prev) => [{ query: queryText, response: result }, ...prev]);
      setAiPrompt('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'AI Emergency Assistant unavailable.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleVoiceInput = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setError('Browser speech recognition is not supported here. Please type your emergency query.');
      return;
    }

    const rec = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    rec.lang = lang === 'bn' ? 'bn-BD' : 'en-US';
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || '';
      if (transcript) setAiPrompt((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  const speakText = (text: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === 'bn' ? 'bn-BD' : 'en-US';
    window.speechSynthesis.speak(utterance);
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequireAuth();
    try {
      await apiFetch('/api/contacts', {
        method: 'POST',
        body: JSON.stringify({ name: contactName, relationship: contactRel, phone: contactPhone }),
      });
      setContactName('');
      setContactPhone('');
      setNotice('Emergency contact verified and added to your safety circle.');
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add contact.');
    }
  };

  const handleSaveMedicalProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequireAuth();
    try {
      await apiFetch('/api/medical-profile', {
        method: 'PUT',
        body: JSON.stringify(medForm),
      });
      setNotice('Emergency medical profile saved.');
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save medical profile.');
    }
  };

  const handleAddMedicalRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequireAuth();
    try {
      await apiFetch('/api/medical-records', {
        method: 'POST',
        body: JSON.stringify({
          recordType: recType,
          title: recTitle,
          providerName: recProvider,
          summary: recSummary,
          recordedDate: new Date().toISOString().slice(0, 10),
        }),
      });
      setRecTitle('');
      setRecProvider('');
      setRecSummary('');
      setNotice('Medical record encrypted & saved.');
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save record.');
    }
  };

  const handleReportDisaster = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequireAuth();
    try {
      await apiFetch('/api/disasters', {
        method: 'POST',
        body: JSON.stringify({
          title: disasterTitle,
          eventType: disasterType,
          severity: 'HIGH',
          district: disasterDistrict,
          lat: location.lat,
          lng: location.lng,
          description: disasterDesc,
        }),
      });
      setDisasterTitle('');
      setDisasterDesc('');
      setNotice('Disaster/rescue incident reported to LifeLine BD operations.');
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to submit incident.');
    }
  };

  const handleClaimTask = async (taskId: number) => {
    if (!user) return onRequireAuth();
    try {
      await apiFetch(`/api/volunteer-tasks/${taskId}/claim`, { method: 'POST' });
      setNotice('Volunteer rescue task assigned to you.');
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to claim task.');
    }
  };

  return (
    <div className="space-y-6">
      {notice && <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{notice}</p>}
      {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}

      {/* 1. AI EMERGENCY ASSISTANT */}
      {mode === 'ai' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <form
              onSubmit={handleAiSubmit}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-2.5">
                <Bot className="h-5 w-5 text-red-600" />
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {lang === 'bn' ? 'বাংলা ও ইংরেজি এআই জরুরি সহায়ক' : 'Bilingual AI Emergency Assistant'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    First-aid steps, medical report explanations, and user-confirmed SOS routing
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  lang === 'bn' ? 'হঠাৎ বুকে ব্যথা ও শ্বাসকষ্ট হলে কী করব?' : 'Chest pain and shortness of breath first aid?',
                  lang === 'bn' ? 'সড়ক দুর্ঘটনায় রক্তপাত বন্ধ করার উপায়' : 'How to control bleeding in a road accident?',
                  lang === 'bn' ? 'বন্যার পানিতে ডুবে যাওয়া ব্যক্তিকে প্রাথমিক চিকিৎসা' : 'Flood drowning emergency first aid steps',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setAiPrompt(sample)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                  >
                    {sample}
                  </button>
                ))}
              </div>

              <textarea
                rows={4}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder={
                  lang === 'bn'
                    ? 'আপনার জরুরি প্রশ্ন বাংলা বা ইংরেজিতে লিখুন অথবা মাইক্রোফোন ব্যবহার করুন...'
                    : 'Ask a first-aid question, paste a lab report summary, or describe symptoms...'
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleVoiceInput}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                    listening
                      ? 'border-red-600 bg-red-50 text-red-700'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Mic className="h-3.5 w-3.5" />
                  {listening ? 'Listening...' : 'Voice Input'}
                </button>
                <button
                  type="submit"
                  disabled={aiLoading}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900"
                >
                  <Send className="h-3.5 w-3.5" />
                  {aiLoading ? 'Analyzing...' : 'Get Guidance'}
                </button>
              </div>

              <p className="text-[11px] text-slate-500">
                Safety Notice: This assistant provides non-diagnostic first-aid guidance and never replaces a licensed physician or auto-dispatches ambulances without your confirmation.
              </p>
            </form>
          </div>

          <div className="space-y-4 lg:col-span-7">
            {aiHistory.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
                <Bot className="mx-auto h-8 w-8 text-slate-400" />
                <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
                  Ask in Bangla or English
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Responses include urgency triage, safe interim steps, voice playback, and optional 1-click SOS pre-fill.
                </p>
              </div>
            ) : (
              aiHistory.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{item.query}</p>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-bold ${
                          item.response.urgencyLevel === 'LIFE_THREATENING'
                            ? 'text-red-600'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {item.response.urgencyLevel.replace('_', ' ')}
                      </span>
                      <button
                        type="button"
                        onClick={() => speakText(item.response.reply)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        <Volume2 className="h-3 w-3" />
                        Speak
                      </button>
                    </div>
                  </div>

                  <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">{item.response.reply}</p>

                  {item.response.firstAidSteps.length > 0 && (
                    <ol className="list-decimal space-y-1 pl-5 text-xs text-slate-700 dark:text-slate-300">
                      {item.response.firstAidSteps.map((step, sIdx) => (
                        <li key={sIdx}>{step}</li>
                      ))}
                    </ol>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500">{item.response.disclaimer}</p>
                    {item.response.shouldPromptSos && (
                      <button
                        type="button"
                        onClick={() => onPrefillSos(item.response.recommendedCategory, item.query)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap"
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Review & Confirm SOS
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 2. FAMILY SAFETY & PRIVATE MEDICAL VAULT */}
      {mode === 'family' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Emergency Contacts */}
          <div className="space-y-4 lg:col-span-5">
            <form
              onSubmit={handleAddContact}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Trusted Family & SOS Contacts</h2>
                <Users className="h-4 w-4 text-slate-400" />
              </div>
              <input
                type="text"
                required
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Contact full name"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={contactRel}
                  onChange={(e) => setContactRel(e.target.value)}
                  placeholder="Relationship"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="tel"
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+880-17..."
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Add Verified Contact
              </button>
            </form>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Emergency Circle ({contacts.length})
              </h3>
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {contacts.length === 0 ? (
                  <p className="py-2 text-xs text-slate-500">No emergency contacts saved yet.</p>
                ) : (
                  contacts.map((c) => (
                    <div key={c.id} className="flex items-center justify-between py-2.5 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {c.name} · {c.relationship}
                        </p>
                        <p className="text-slate-500 font-mono-tabular">
                          {c.phone} · {c.notifyOnSos ? 'SOS Alerts On' : 'Muted'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/contacts/${c.id}`, { method: 'DELETE' });
                          await onRefresh();
                        }}
                        className="text-slate-400 hover:text-red-600"
                        aria-label="Remove contact"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Emergency Medical Profile & Records */}
          <div className="space-y-4 lg:col-span-7">
            <form
              onSubmit={handleSaveMedicalProfile}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                  <HeartPulse className="h-4 w-4 text-red-600" />
                  Emergency Medical Profile
                </h3>
                <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={medForm.consentShareWithResponders}
                    onChange={(e) =>
                      setMedForm((f) => ({ ...f, consentShareWithResponders: e.target.checked }))
                    }
                  />
                  Share during active SOS
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Blood Group</label>
                  <input
                    type="text"
                    value={medForm.bloodGroup}
                    onChange={(e) => setMedForm((f) => ({ ...f, bloodGroup: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Allergies</label>
                  <input
                    type="text"
                    value={medForm.allergies}
                    onChange={(e) => setMedForm((f) => ({ ...f, allergies: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Conditions</label>
                  <input
                    type="text"
                    value={medForm.conditions}
                    onChange={(e) => setMedForm((f) => ({ ...f, conditions: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Vaccinations</label>
                  <input
                    type="text"
                    value={medForm.vaccinations}
                    onChange={(e) => setMedForm((f) => ({ ...f, vaccinations: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
              >
                Save Medical Profile
              </button>
            </form>

            {/* Private Medical Records Vault */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <FileText className="h-4 w-4 text-slate-500" />
                  Medical Documents & Prescriptions
                </h3>
                <button
                  type="button"
                  onClick={() => setShowArchivedRecords((v) => !v)}
                  className="text-xs font-medium text-slate-600 underline dark:text-slate-300"
                >
                  {showArchivedRecords ? 'Hide Archived' : 'View Archived'}
                </button>
              </div>

              <form onSubmit={handleAddMedicalRecord} className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <select
                  value={recType}
                  onChange={(e) => setRecType(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="DIAGNOSTIC">Diagnostic</option>
                  <option value="PRESCRIPTION">Prescription</option>
                  <option value="CONSULTATION">Consultation</option>
                  <option value="VACCINATION">Vaccination</option>
                </select>
                <input
                  type="text"
                  required
                  value={recTitle}
                  onChange={(e) => setRecTitle(e.target.value)}
                  placeholder="Report title"
                  className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={recProvider}
                  onChange={(e) => setRecProvider(e.target.value)}
                  placeholder="Hospital / Doctor"
                  className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                >
                  Add Record
                </button>
              </form>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {medicalRecords
                  .filter((r) => showArchivedRecords || !r.deletedAt)
                  .map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {r.title} · <span className="text-slate-500">{r.recordType}</span>
                        </p>
                        <p className="text-slate-500">
                          {r.providerName} · {r.recordedDate} · {r.visibility}
                        </p>
                      </div>
                      {r.deletedAt ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/medical-records/${r.id}/restore`, { method: 'POST' });
                            await onRefresh();
                          }}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-200"
                        >
                          <ArchiveRestore className="h-3.5 w-3.5" />
                          Restore
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/medical-records/${r.id}`, { method: 'DELETE' });
                            await onRefresh();
                          }}
                          className="text-slate-400 hover:text-red-600"
                          aria-label="Soft delete record"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. DISASTER MANAGEMENT & VOLUNTEER RESCUE */}
      {mode === 'disasters' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <form
              onSubmit={handleReportDisaster}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Report Disaster / Rescue Need</h2>
                <AlertTriangle className="h-4 w-4 text-amber-600" />
              </div>
              <input
                type="text"
                required
                value={disasterTitle}
                onChange={(e) => setDisasterTitle(e.target.value)}
                placeholder="Incident headline (e.g. Riverbank flood rescue needed)"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={disasterType}
                  onChange={(e) => setDisasterType(e.target.value)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="FLOOD">Flood</option>
                  <option value="CYCLONE">Cyclone</option>
                  <option value="FIRE">Fire</option>
                  <option value="ROAD_ACCIDENT">Major Road Accident</option>
                  <option value="RESCUE">Rescue Operation</option>
                </select>
                <input
                  type="text"
                  value={disasterDistrict}
                  onChange={(e) => setDisasterDistrict(e.target.value)}
                  placeholder="District"
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <textarea
                rows={3}
                value={disasterDesc}
                onChange={(e) => setDisasterDesc(e.target.value)}
                placeholder="People trapped, shelter access, or rescue boat/equipment needed..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                className="w-full rounded-lg bg-red-600 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Submit Incident Report
              </button>
            </form>

            {/* Volunteer Rescue Tasks */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Volunteer Rescue Coordination ({directories?.volunteerTasks.length ?? 0})
              </h3>
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {directories?.volunteerTasks.map((task) => (
                  <div key={task.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{task.title}</p>
                      <p className="text-slate-500">
                        {task.district} · {task.assignedVolunteerName} · {task.status}
                      </p>
                    </div>
                    {task.status === 'OPEN' && (
                      <button
                        type="button"
                        onClick={() => handleClaimTask(task.id)}
                        className="shrink-0 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
                      >
                        Join Task
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Verified National Disaster Advisories
              </h3>
              <div className="mt-3 space-y-3">
                {directories?.disasters.map((d) => (
                  <div key={d.id} className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-bold text-red-600">
                        {d.eventType} · {d.severity}
                      </span>
                      <span className="tabular-nums">
                        {d.district} · {formatBst(d.createdAt)}
                      </span>
                    </div>
                    <h4 className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                      {lang === 'bn' ? d.titleBn : d.title}
                    </h4>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{d.description}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Emergency Shelters Near You
              </h3>
              <div className="mt-3 space-y-3">
                {directories?.shelters.map((s) => (
                  <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{s.name}</p>
                      <p className="text-xs text-slate-500">{s.address}</p>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{s.facilities}</p>
                    </div>
                    <div className="text-right text-xs tabular-nums">
                      <p className="font-bold text-emerald-700 dark:text-emerald-400">
                        {s.capacity - s.occupancy} spots open
                      </p>
                      <p className="text-slate-500">
                        {s.occupancy}/{s.capacity} · {s.distanceKm} km
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
