import { useEffect, useState } from 'react';
import { Download, Printer, Search, ShieldCheck } from 'lucide-react';
import { formatBst, ROLE_LABELS } from '../i18n/translations';
import { apiFetch } from '../lib/api';
import type { Language, UnifiedRecord, UserProfile, UserSession } from '../types/lifeline';

const RECORD_SECTIONS = [
  'ALL',
  'EMERGENCY',
  'LOCATION_HISTORY',
  'AMBULANCE_TRIPS',
  'BLOOD_DONATION',
  'MEDICAL_RECORDS',
  'CONSULTATIONS',
  'HOSPITALS',
  'USER_ACTIVITY',
  'NOTIFICATIONS',
  'PAYMENTS',
  'SECURITY_AUDIT',
] as const;

interface AdminOverviewPayload {
  metrics: {
    totalUsers: number;
    totalHospitals: number;
    verifiedDoctors: number;
    totalBloodDonors: number;
    onlineAmbulances: number;
    activeSos: number;
    completedSos: number;
    activeTrips: number;
    openBloodRequests: number;
  };
  users: UserProfile[];
  auditLogs: Array<{
    id: number;
    actorName: string;
    actorRole: string;
    action: string;
    targetTable: string;
    targetId: string;
    reason: string;
    createdAt: string;
  }>;
}

interface RecordAdminPanelProps {
  mode: 'records' | 'admin';
  lang: Language;
  user: UserProfile | null;
  sessions: UserSession[];
  onRefresh: () => Promise<void>;
  onRequireAuth: () => void;
}

export function RecordAdminPanel({
  mode,
  lang,
  user,
  sessions,
  onRefresh,
  onRequireAuth,
}: RecordAdminPanelProps) {
  const [section, setSection] = useState<string>('ALL');
  const [query, setQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [records, setRecords] = useState<UnifiedRecord[]>([]);
  const [selectedRecord, setSelectedRecord] = useState<UnifiedRecord | null>(null);
  const [page, setPage] = useState(1);
  const [adminData, setAdminData] = useState<AdminOverviewPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pageSize = 12;

  useEffect(() => {
    if (!user) return;
    if (mode === 'records') {
      setLoading(true);
      setError(null);
      apiFetch<{ records: UnifiedRecord[] }>(
        `/api/records?section=${encodeURIComponent(section)}&q=${encodeURIComponent(query)}`
      )
        .then((res) => {
          const list = [...res.records];
          if (sortOrder === 'oldest') list.reverse();
          setRecords(list);
          setPage(1);
        })
        .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load records.'))
        .finally(() => setLoading(false));
    } else if (mode === 'admin' && ['SUPER_ADMIN', 'ADMIN', 'OPERATOR'].includes(user.activeRole)) {
      setLoading(true);
      setError(null);
      apiFetch<AdminOverviewPayload>('/api/admin/overview')
        .then(setAdminData)
        .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Admin overview unavailable.'))
        .finally(() => setLoading(false));
    }
  }, [mode, user, section, query, sortOrder]);

  const exportCsv = () => {
    const header = ['Record ID', 'Section', 'Title', 'Details', 'Status', 'Timestamp (BST)'];
    const rows = records.map((r) => [
      r.id,
      r.section,
      `"${r.title.replace(/"/g, '""')}"`,
      `"${r.subtitle.replace(/"/g, '""')}"`,
      r.status,
      formatBst(r.utcTimestamp),
    ]);
    const csv = [header.join(','), ...rows.map((row) => row.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lifeline-bd-records-${section.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!user) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <ShieldCheck className="mx-auto h-8 w-8 text-slate-400" />
        <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">Authentication Required</h3>
        <p className="mt-1 text-sm text-slate-500">
          Sign in to access your authorized Record Center, Device Sessions, and Role Governance console.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  if (mode === 'records') {
    const totalPages = Math.max(1, Math.ceil(records.length / pageSize));
    const paged = records.slice((page - 1) * pageSize, page * pageSize);

    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {lang === 'bn' ? 'ইউনিফাইড রেকর্ড সেন্টার' : 'Unified 12-Section Record Center'}
              </h2>
              <p className="text-xs text-slate-500">
                Stored in UTC · Displayed in Bangladesh Standard Time (UTC+6) · Authorized access only
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                <Printer className="h-3.5 w-3.5" />
                Print
              </button>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by ID, title, status, or description..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <select
              value={section}
              onChange={(e) => setSection(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {RECORD_SECTIONS.map((s) => (
                <option key={s} value={s}>
                  {s.replace('_', ' ')}
                </option>
              ))}
            </select>
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
            </select>
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}

          {/* Data Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <th className="py-2.5 pr-3 font-semibold">Record ID</th>
                  <th className="py-2.5 pr-3 font-semibold">Category</th>
                  <th className="py-2.5 pr-3 font-semibold">Summary</th>
                  <th className="py-2.5 pr-3 font-semibold">Status</th>
                  <th className="py-2.5 text-right font-semibold">Timestamp (BST)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      Loading authorized records...
                    </td>
                  </tr>
                ) : paged.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      No matching records found.
                    </td>
                  </tr>
                ) : (
                  paged.map((rec) => (
                    <tr
                      key={`${rec.section}-${rec.id}`}
                      onClick={() => setSelectedRecord(rec)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2.5 pr-3 font-mono-tabular font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {rec.id}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {rec.section}
                      </td>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-slate-900 dark:text-white">{rec.title}</p>
                        <p className="text-slate-500">{rec.subtitle}</p>
                      </td>
                      <td className="py-2.5 pr-3 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {rec.status}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-slate-500 whitespace-nowrap">
                        {formatBst(rec.utcTimestamp)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800">
            <span className="tabular-nums">
              Showing {paged.length} of {records.length} records
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                Prev
              </button>
              <span className="tabular-nums">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                Next
              </button>
            </div>
          </div>
        </div>

        {/* Selected Record Inspector */}
        {selectedRecord && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Record Detail · {selectedRecord.id}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="text-xs text-slate-500 hover:text-slate-900"
              >
                Close
              </button>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-50 p-3 text-xs font-mono-tabular text-slate-800 dark:bg-slate-950 dark:text-slate-200">
              {JSON.stringify(selectedRecord.details, null, 2)}
            </pre>
          </div>
        )}
      </div>
    );
  }

  // ADMIN & SUPER ADMIN GOVERNANCE + ROLE SWITCHER
  const hasAdminAccess = ['SUPER_ADMIN', 'ADMIN', 'OPERATOR'].includes(user.activeRole);

  return (
    <div className="space-y-6">
      {/* Multi-Role & Device Session Management */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Role Switcher & Multi-Role Permissions
          </h2>
          <p className="text-xs text-slate-500">
            Active Role: <strong className="text-slate-900 dark:text-white">{user.activeRole}</strong> · Account{' '}
            {user.accountStatus} · Verification {user.verificationStatus}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {Object.entries(ROLE_LABELS).map(([roleKey, label]) => {
              const isActive = user.activeRole === roleKey;
              return (
                <button
                  key={roleKey}
                  type="button"
                  onClick={async () => {
                    await apiFetch('/api/me', {
                      method: 'PATCH',
                      body: JSON.stringify({ requestRole: roleKey, activeRole: roleKey }),
                    });
                    await onRefresh();
                  }}
                  className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                    isActive
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  {lang === 'bn' ? label.bn : label.en}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Active Devices & Login Sessions</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {sessions.slice(0, 5).map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900 dark:text-white">{s.deviceLabel}</p>
                  <p className="text-slate-500 tabular-nums">
                    {s.platform} · {formatBst(s.lastActiveAt)}
                  </p>
                </div>
                {s.isActive ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch('/api/sessions/revoke', {
                        method: 'POST',
                        body: JSON.stringify({ sessionId: s.id }),
                      });
                      await onRefresh();
                    }}
                    className="rounded border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    Revoke
                  </button>
                ) : (
                  <span className="text-slate-400">Revoked</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {hasAdminAccess && adminData ? (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { label: 'Total Users', value: adminData.metrics.totalUsers },
              { label: 'Verified Hospitals', value: adminData.metrics.totalHospitals },
              { label: 'Verified Doctors', value: adminData.metrics.verifiedDoctors },
              { label: 'Online Ambulances', value: adminData.metrics.onlineAmbulances },
              { label: 'Active SOS', value: adminData.metrics.activeSos },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <p className="text-xs text-slate-500">{stat.label}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{stat.value}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                User Verification & Account Governance
              </h3>
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {adminData.users.map((u) => (
                  <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {u.fullName} · {u.activeRole}
                      </p>
                      <p className="text-slate-500">
                        {u.email} · {u.verificationStatus} · {u.accountStatus}
                      </p>
                    </div>
                    {['SUPER_ADMIN', 'ADMIN'].includes(user.activeRole) && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch('/api/admin/verify', {
                              method: 'PATCH',
                              body: JSON.stringify({ userId: u.id, verificationStatus: 'VERIFIED' }),
                            });
                            const fresh = await apiFetch<AdminOverviewPayload>('/api/admin/overview');
                            setAdminData(fresh);
                          }}
                          className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          Verify
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch('/api/admin/verify', {
                              method: 'PATCH',
                              body: JSON.stringify({
                                userId: u.id,
                                accountStatus: u.accountStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                              }),
                            });
                            const fresh = await apiFetch<AdminOverviewPayload>('/api/admin/overview');
                            setAdminData(fresh);
                          }}
                          className="rounded border border-slate-200 px-2.5 py-1 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-200"
                        >
                          {u.accountStatus === 'ACTIVE' ? 'Suspend' : 'Activate'}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Tamper-Evident Admin Audit Trail</h3>
              <div className="mt-3 max-h-80 space-y-2 overflow-y-auto">
                {adminData.auditLogs.map((log) => (
                  <div key={log.id} className="rounded-lg border border-slate-100 p-2.5 text-xs dark:border-slate-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {log.action} · {log.targetTable}#{log.targetId}
                      </span>
                      <span className="tabular-nums text-slate-500">{formatBst(log.createdAt)}</span>
                    </div>
                    <p className="mt-0.5 text-slate-500">
                      Actor: {log.actorName} ({log.actorRole}) {log.reason ? `· ${log.reason}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          Switch your role above to <strong>Emergency Operator</strong>, <strong>Admin</strong>, or{' '}
          <strong>Super Admin</strong> to inspect the live Operations & Audit Governance console.
        </div>
      )}
    </div>
  );
}
