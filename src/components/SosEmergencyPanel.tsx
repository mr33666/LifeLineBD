import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, MessageSquare, PhoneCall, Send, ShieldAlert, Star, XCircle } from 'lucide-react';
import { EMERGENCY_CATEGORIES, formatBst } from '../i18n/translations';
import { apiFetch } from '../lib/api';
import type { ChatMessage, EmergencyRequest, GeoPoint, Language, UserProfile } from '../types/lifeline';

const STATUS_PIPELINE = [
  'CREATED',
  'VERIFIED',
  'ASSIGNED',
  'ACCEPTED',
  'RESPONDING',
  'ARRIVED',
  'IN_PROGRESS',
  'COMPLETED',
] as const;

interface SosEmergencyPanelProps {
  lang: Language;
  user: UserProfile | null;
  location: GeoPoint;
  sosList: EmergencyRequest[];
  prefillCategory?: string;
  prefillDescription?: string;
  onRefresh: () => Promise<void>;
  onRequireAuth: () => void;
  incomingChat: ChatMessage | null;
}

export function SosEmergencyPanel({
  lang,
  user,
  location,
  sosList,
  prefillCategory,
  prefillDescription,
  onRefresh,
  onRequireAuth,
  incomingChat,
}: SosEmergencyPanelProps) {
  const [category, setCategory] = useState(prefillCategory || 'MEDICAL');
  const [priority, setPriority] = useState('CRITICAL');
  const [description, setDescription] = useState(prefillDescription || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedSosId, setSelectedSosId] = useState<number | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [feedbackRating, setFeedbackRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState('');

  useEffect(() => {
    if (prefillCategory) setCategory(prefillCategory);
    if (prefillDescription) setDescription(prefillDescription);
  }, [prefillCategory, prefillDescription]);

  const activeSos = sosList.find((s) => s.id === selectedSosId) || sosList[0] || null;
  const activeRoomId = activeSos ? `sos:${activeSos.code}` : null;

  useEffect(() => {
    if (!activeRoomId || !user) return;
    apiFetch<ChatMessage[]>(`/api/chat/${encodeURIComponent(activeRoomId)}`)
      .then(setChatMessages)
      .catch(() => {});
  }, [activeRoomId, user]);

  useEffect(() => {
    if (incomingChat && activeRoomId && incomingChat.roomId === activeRoomId) {
      setChatMessages((prev) => (prev.some((m) => m.id === incomingChat.id) ? prev : [...prev, incomingChat]));
    }
  }, [incomingChat, activeRoomId]);

  const handleTriggerSos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const created = await apiFetch<EmergencyRequest>('/api/sos', {
        method: 'POST',
        body: JSON.stringify({
          category,
          priority,
          lat: location.lat,
          lng: location.lng,
          accuracyM: location.accuracyM,
          address: location.address,
          description: description.trim() || `Urgent ${category} assistance requested.`,
        }),
      });
      setDescription('');
      setSelectedSosId(created.id);
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create SOS request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (id: number, status: string, reason?: string) => {
    try {
      await apiFetch(`/api/sos/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          reason: reason || `Updated to ${status}`,
          assignedResponderName: status === 'ASSIGNED' ? user?.fullName || 'Rapid Unit 01' : undefined,
          assignedVehiclePlate: status === 'ASSIGNED' ? 'DHAKA-METRO-CHHA-71-2349' : undefined,
        }),
      });
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoomId || !chatInput.trim()) return;
    try {
      const sent = await apiFetch<ChatMessage>(`/api/chat/${encodeURIComponent(activeRoomId)}`, {
        method: 'POST',
        body: JSON.stringify({ body: chatInput.trim() }),
      });
      setChatMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      setChatInput('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    }
  };

  const handleFeedback = async (id: number) => {
    try {
      await apiFetch(`/api/sos/${id}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ rating: feedbackRating, comment: feedbackComment }),
      });
      setFeedbackComment('');
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save feedback.');
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: 1-Tap SOS & Category Form */}
      <div className="space-y-4 lg:col-span-5">
        <form
          onSubmit={handleTriggerSos}
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {lang === 'bn' ? 'জরুরি এসওএস অনুরোধ' : 'Emergency SOS Dispatch'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Attaches live GPS ({location.lat.toFixed(4)}, {location.lng.toFixed(4)}) & notifies family contacts
              </p>
            </div>
            <a
              href="tel:999"
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              999
            </a>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {lang === 'bn' ? 'জরুরি ধরন নির্বাচন করুন' : 'Emergency Category'}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {EMERGENCY_CATEGORIES.map((cat) => (
                <button
                  key={cat.code}
                  type="button"
                  onClick={() => setCategory(cat.code)}
                  className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                    category === cat.code
                      ? 'border-red-600 bg-red-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  {lang === 'bn' ? cat.bn : cat.en}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="CRITICAL">CRITICAL (Life-Threatening)</option>
                <option value="HIGH">HIGH (Urgent Response)</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">GPS Status</label>
              <div className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono-tabular text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                ±{Math.round(location.accuracyM)}m · {location.source}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {lang === 'bn' ? 'পরিস্থিতির বিবরণ ও ল্যান্ডমার্ক' : 'Situation Details & Landmark'}
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                lang === 'bn'
                  ? 'রোগীর অবস্থা, ঠিকানা বা নিকটস্থ ল্যান্ডমার্ক লিখুন...'
                  : 'Describe patient condition, floor/gate, or nearest landmark...'
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-3 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60"
          >
            <ShieldAlert className="h-4 w-4" />
            {submitting
              ? 'Dispatching SOS...'
              : user
                ? lang === 'bn'
                  ? 'এখনই এসওএস পাঠান'
                  : 'Send Confirmed SOS Request'
                : 'Sign In to Dispatch SOS'}
          </button>
        </form>

        {/* SOS Request List */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Your Emergency Requests ({sosList.length})
          </h3>
          {sosList.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">No SOS requests recorded yet.</p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {sosList.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedSosId(item.id)}
                  className={`flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors ${
                    activeSos?.id === item.id ? 'bg-slate-50 px-2 rounded-lg dark:bg-slate-800/60' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold font-mono-tabular text-slate-900 dark:text-white">
                      {item.code} · {item.category}
                    </p>
                    <p className="truncate text-xs text-slate-500">{item.address}</p>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-red-600 dark:text-red-400">{item.status}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right: Active Workflow Tracker, Timeline & Real-Time Chat */}
      <div className="space-y-4 lg:col-span-7">
        {activeSos ? (
          <>
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                      {activeSos.code}
                    </span>
                    <span>·</span>
                    <span>{activeSos.category}</span>
                    <span>·</span>
                    <span>Priority {activeSos.priority}</span>
                  </div>
                  <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white">{activeSos.address}</h3>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{activeSos.description}</p>
                </div>
                <div className="text-right text-xs">
                  <p className="font-bold text-red-600 dark:text-red-400">{activeSos.status}</p>
                  <p className="mt-0.5 tabular-nums text-slate-500">{formatBst(activeSos.createdAt)}</p>
                </div>
              </div>

              {/* 8-Stage Lifecycle Progress */}
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {STATUS_PIPELINE.map((step, idx) => {
                  const currentIdx = STATUS_PIPELINE.indexOf(activeSos.status as (typeof STATUS_PIPELINE)[number]);
                  const reached = currentIdx >= idx;
                  return (
                    <div
                      key={step}
                      className={`rounded-lg border px-2.5 py-2 text-xs font-medium ${
                        reached
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                          : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400'
                      }`}
                    >
                      <span className="tabular-nums">{idx + 1}.</span> {step.replace('_', ' ')}
                    </div>
                  );
                })}
              </div>

              {/* Action Controls */}
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                {activeSos.status !== 'COMPLETED' && activeSos.status !== 'CANCELLED' && (
                  <>
                    {STATUS_PIPELINE.indexOf(activeSos.status as (typeof STATUS_PIPELINE)[number]) <
                      STATUS_PIPELINE.length - 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const idx = STATUS_PIPELINE.indexOf(activeSos.status as (typeof STATUS_PIPELINE)[number]);
                          const next = STATUS_PIPELINE[Math.max(0, idx + 1)];
                          handleStatusChange(activeSos.id, next);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Advance Stage
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleStatusChange(activeSos.id, 'CANCELLED', 'Cancelled by requester')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel Request
                    </button>
                  </>
                )}
              </div>

              {/* Post-Completion Feedback */}
              {activeSos.status === 'COMPLETED' && !activeSos.feedbackRating && (
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <Star className="h-4 w-4 text-amber-500" />
                  <select
                    value={feedbackRating}
                    onChange={(e) => setFeedbackRating(Number(e.target.value))}
                    className="rounded border border-slate-200 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>
                        {n} / 5 Stars
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={feedbackComment}
                    onChange={(e) => setFeedbackComment(e.target.value)}
                    placeholder="Emergency response feedback..."
                    className="flex-1 rounded border border-slate-200 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() => handleFeedback(activeSos.id)}
                    className="rounded bg-slate-900 px-3 py-1 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
                  >
                    Submit Feedback
                  </button>
                </div>
              )}

              {/* Status Timeline */}
              {activeSos.timeline && activeSos.timeline.length > 0 && (
                <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <Clock className="h-3.5 w-3.5" />
                    Status Audit Timeline (BST UTC+6)
                  </h4>
                  <div className="mt-2 space-y-1.5">
                    {activeSos.timeline.map((ev) => (
                      <div key={ev.id} className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                        <span>
                          <strong className="text-slate-800 dark:text-slate-200">{ev.toStatus}</strong> · {ev.reason} (by{' '}
                          {ev.changedByName})
                        </span>
                        <span className="tabular-nums">{formatBst(ev.changedAt)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Real-Time Emergency Chat */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-slate-700 dark:text-slate-300" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Live Emergency Coordination Chat · {activeSos.code}
                  </h3>
                </div>
                <span className="text-xs text-slate-500">WebSocket Encrypted Channel</span>
              </div>

              <div className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
                {chatMessages.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No messages yet. Send pickup directions or patient updates to assigned responders.
                  </p>
                ) : (
                  chatMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`rounded-lg p-2.5 text-xs ${
                        msg.senderUid === user?.uid
                          ? 'ml-8 bg-slate-900 text-white dark:bg-slate-800'
                          : 'mr-8 bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 opacity-75">
                        <span className="font-semibold">
                          {msg.senderName} · {msg.senderRole}
                        </span>
                        <span className="tabular-nums">{formatBst(msg.sentAt)}</span>
                      </div>
                      <p className="mt-1 text-sm">{msg.body}</p>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleSendChat} className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Type message to responder / hospital / operator..."
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                >
                  <Send className="h-3.5 w-3.5" />
                  Send
                </button>
              </form>
            </div>
          </>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
            <ShieldAlert className="mx-auto h-8 w-8 text-red-600" />
            <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">No Active SOS Selected</h3>
            <p className="mt-1 text-sm text-slate-500">
              Select a category on the left and confirm your SOS request to activate live GPS sharing, contact alerts, and real-time responder chat.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
