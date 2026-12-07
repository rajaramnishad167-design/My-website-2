import React, { useMemo, useState } from 'react';
import {
  Search,
  UserCheck,
  UserX,
  Trash2,
  KeyRound,
  Copy,
  Check,
  Edit3,
  Shield,
  X,
} from 'lucide-react';
import type {
  AdminStudioOverviewPayload,
  StudioPermissions,
  StudioUserPublic,
} from '../../types/studio.ts';

interface AdminStudiosPanelProps {
  token: string;
  overview: AdminStudioOverviewPayload;
  canWrite: boolean;
  onOverviewUpdated: (next: AdminStudioOverviewPayload) => void;
  onNotify: (type: 'ok' | 'err', msg: string) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`;
}

const PERM_LABELS: Array<{ key: keyof StudioPermissions; label: string }> = [
  { key: 'canCreateProjects', label: 'नए प्रोजेक्ट्स बनाएं' },
  { key: 'canUploadPhotos', label: 'फ़ोटो अपलोड' },
  { key: 'canUploadVideos', label: 'वीडियो अपलोड' },
  { key: 'canDownloadPdf', label: 'PDF डाउनलोड' },
  { key: 'canDownloadZip', label: 'ZIP डाउनलोड' },
  { key: 'canGenerateQr', label: 'QR कोड जनरेशन' },
];

export const AdminStudiosPanel: React.FC<AdminStudiosPanelProps> = ({
  token,
  overview,
  canWrite,
  onOverviewUpdated,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'blocked'>('all');
  const [selectedUser, setSelectedUser] = useState<StudioUserPublic | null>(null);
  const [editForm, setEditForm] = useState({
    studioName: '',
    ownerName: '',
    mobile: '',
    whatsapp: '',
    city: '',
  });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [issuedReset, setIssuedReset] = useState<{
    email: string;
    code: string;
    expiresAt: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const authHeaders = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return overview.users.filter((u) => {
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (!q) return true;
      return (
        u.studioName.toLowerCase().includes(q) ||
        u.ownerName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.mobile.includes(q) ||
        u.city.toLowerCase().includes(q)
      );
    });
  }, [overview.users, search, statusFilter]);

  const patchUser = async (
    id: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    setBusy(id);
    try {
      const res = await fetch(`/api/admin/studio-users/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify('err', data.error || 'अपडेट असफल रहा।');
        return;
      }
      if (data.overview) {
        onOverviewUpdated(data.overview);
        if (selectedUser?.id === id) {
          const fresh = data.overview.users.find((x: StudioUserPublic) => x.id === id);
          if (fresh) setSelectedUser(fresh);
        }
      }
      onNotify('ok', successMsg);
    } catch {
      onNotify('err', 'नेटवर्क त्रुटि।');
    } finally {
      setBusy(null);
    }
  };

  const deleteUser = async (id: string) => {
    setBusy(id);
    try {
      const res = await fetch(`/api/admin/studio-users/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify('err', data.error || 'अकाउंट हटाया नहीं जा सका।');
        return;
      }
      setConfirmDeleteId(null);
      if (selectedUser?.id === id) setSelectedUser(null);
      if (data.overview) onOverviewUpdated(data.overview);
      onNotify('ok', 'स्टूडियो अकाउंट हटाया गया।');
    } catch {
      onNotify('err', 'नेटवर्क त्रुटि।');
    } finally {
      setBusy(null);
    }
  };

  const issueResetCode = async (userId: string) => {
    setBusy(`reset-${userId}`);
    try {
      const res = await fetch(
        `/api/admin/studio-users/${encodeURIComponent(userId)}/issue-reset-code`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const data = await res.json();
      if (!res.ok) {
        onNotify('err', data.error || 'रीसेट कोड जारी नहीं हो सका।');
        return;
      }
      setIssuedReset({
        email: data.email,
        code: data.resetCode,
        expiresAt: data.expiresAt,
      });
      if (data.overview) onOverviewUpdated(data.overview);
      onNotify('ok', 'वन-टाइम पासवर्ड रीसेट कोड (15 मिनट वैध) जारी किया गया।');
    } catch {
      onNotify('err', 'नेटवर्क त्रुटि।');
    } finally {
      setBusy(null);
    }
  };

  const openEditor = (u: StudioUserPublic) => {
    setSelectedUser(u);
    setEditForm({
      studioName: u.studioName,
      ownerName: u.ownerName,
      mobile: u.mobile,
      whatsapp: u.whatsapp,
      city: u.city,
    });
  };

  const inputCls =
    'w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-xs text-[#F4F1EA] focus:border-[#D6B26C] focus:outline-none';

  return (
    <div className="space-y-5">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4">
          <p className="text-[11px] text-[#9EB0CE]">कुल पंजीकृत स्टूडियो</p>
          <p className="mt-1 text-2xl font-bold text-[#FBE6B2] tabular-nums">
            {overview.summary.totalRegisteredUsers}
          </p>
        </div>
        <div className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4">
          <p className="text-[11px] text-[#9EB0CE]">सक्रिय अकाउंट</p>
          <p className="mt-1 text-2xl font-bold text-emerald-300 tabular-nums">
            {overview.summary.activeUsers}
          </p>
        </div>
        <div className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4">
          <p className="text-[11px] text-[#9EB0CE]">ब्लॉक / सस्पेंडेड</p>
          <p className="mt-1 text-2xl font-bold text-rose-300 tabular-nums">
            {overview.summary.blockedUsers}
          </p>
        </div>
        <div className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4">
          <p className="text-[11px] text-[#9EB0CE]">पासवर्ड रीसेट अनुरोध</p>
          <p className="mt-1 text-2xl font-bold text-amber-300 tabular-nums">
            {overview.summary.pendingResetRequests}
          </p>
        </div>
      </div>

      {/* Issued Reset Code Banner */}
      {issuedReset && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D6B26C] bg-[#16274B] p-4">
          <div>
            <p className="text-xs font-bold text-[#FBE6B2]">
              वन-टाइम रीसेट कोड जारी ({issuedReset.email})
            </p>
            <p className="mt-1 font-mono text-lg font-bold tracking-widest text-white">
              {issuedReset.code}
            </p>
            <p className="text-[11px] text-[#9EB0CE]">
              केवल 1 बार उपयोग · 15 मिनट में समाप्त — सुरक्षित रूप से यूज़र को WhatsApp पर भेजें।
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(issuedReset.code);
                setCopiedCode(true);
                window.setTimeout(() => setCopiedCode(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D6B26C] px-3 py-1.5 text-xs font-bold text-[#070E1D] cursor-pointer"
            >
              {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedCode ? 'कॉपी हुआ' : 'कोड कॉपी करें'}
            </button>
            <button
              type="button"
              onClick={() => setIssuedReset(null)}
              className="rounded-lg border border-[#D6B26C]/30 p-1.5 text-[#DCE2EE] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#9EB0CE]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="स्टूडियो, मालिक, ईमेल, मोबाइल या शहर खोजें..."
            className="w-full rounded-xl border border-[#D6B26C]/25 bg-[#101E3A] pl-9 pr-3 py-2 text-xs text-[#F4F1EA]"
          />
        </div>
        <div className="flex items-center gap-1.5">
          {(['all', 'active', 'blocked'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                statusFilter === s
                  ? 'bg-[#D6B26C] text-[#070E1D]'
                  : 'border border-[#D6B26C]/25 bg-[#101E3A] text-[#DCE2EE]'
              }`}
            >
              {s === 'all' ? 'सभी' : s === 'active' ? 'सक्रिय' : 'ब्लॉक'}
            </button>
          ))}
        </div>
      </div>

      {/* Selected User Detail Drawer */}
      {selectedUser && (
        <div className="rounded-2xl border border-[#D6B26C]/45 bg-[#0B152B] p-5 space-y-4">
          <div className="flex items-start justify-between gap-3 border-b border-[#D6B26C]/15 pb-3">
            <div>
              <h4 className="text-base font-bold text-[#FBE6B2]">
                {selectedUser.studioName} — विवरण व अनुमतियाँ
              </h4>
              <p className="text-xs text-[#9EB0CE]">
                {selectedUser.email} · ID: {selectedUser.id} · प्लान:{' '}
                <span className="text-[#D6B26C]">{selectedUser.subscription.planName}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedUser(null)}
              className="rounded-lg border border-[#D6B26C]/25 p-1 text-[#9EB0CE] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              type="text"
              value={editForm.studioName}
              onChange={(e) => setEditForm({ ...editForm, studioName: e.target.value })}
              placeholder="स्टूडियो नाम"
              className={inputCls}
            />
            <input
              type="text"
              value={editForm.ownerName}
              onChange={(e) => setEditForm({ ...editForm, ownerName: e.target.value })}
              placeholder="मालिक का नाम"
              className={inputCls}
            />
            <input
              type="text"
              value={editForm.mobile}
              onChange={(e) => setEditForm({ ...editForm, mobile: e.target.value })}
              placeholder="मोबाइल"
              className={inputCls}
            />
            <input
              type="text"
              value={editForm.whatsapp}
              onChange={(e) => setEditForm({ ...editForm, whatsapp: e.target.value })}
              placeholder="WhatsApp"
              className={inputCls}
            />
            <input
              type="text"
              value={editForm.city}
              onChange={(e) => setEditForm({ ...editForm, city: e.target.value })}
              placeholder="शहर"
              className={inputCls}
            />
          </div>

          {canWrite && (
            <button
              type="button"
              disabled={busy === selectedUser.id}
              onClick={() =>
                patchUser(selectedUser.id, editForm, 'स्टूडियो प्रोफ़ाइल अपडेट की गई।')
              }
              className="rounded-lg bg-[#D6B26C] px-4 py-1.5 text-xs font-bold text-[#070E1D] cursor-pointer"
            >
              प्रोफ़ाइल बदलाव सेव करें
            </button>
          )}

          {/* Granular Permissions */}
          <div className="border-t border-[#D6B26C]/15 pt-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#D6B26C]">
              <Shield className="h-3.5 w-3.5" />
              यूज़र अनुमतियाँ (User Permissions)
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {PERM_LABELS.map((perm) => {
                const checked = selectedUser.permissions[perm.key];
                return (
                  <label
                    key={perm.key}
                    className="flex items-center justify-between rounded-lg border border-[#D6B26C]/20 bg-[#101E3A] px-3 py-2 text-xs text-[#DCE2EE] cursor-pointer"
                  >
                    <span>{perm.label}</span>
                    <input
                      type="checkbox"
                      disabled={!canWrite || busy === selectedUser.id}
                      checked={checked}
                      onChange={(e) =>
                        patchUser(
                          selectedUser.id,
                          {
                            permissions: {
                              ...selectedUser.permissions,
                              [perm.key]: e.target.checked,
                            },
                          },
                          `"${perm.label}" अनुमति अपडेट हुई।`
                        )
                      }
                      className="accent-[#D6B26C]"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Users Table */}
      <div className="overflow-x-auto rounded-2xl border border-[#D6B26C]/20 bg-[#101E3A]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#D6B26C]/20 bg-[#0B152B] text-[#D6B26C] uppercase tracking-wider text-[11px]">
            <tr>
              <th className="px-4 py-3">स्टूडियो / मालिक</th>
              <th className="px-4 py-3">संपर्क</th>
              <th className="px-4 py-3">सब्सक्रिप्शन</th>
              <th className="px-4 py-3">प्रोजेक्ट्स / स्टोरेज</th>
              <th className="px-4 py-3">स्थिति</th>
              <th className="px-4 py-3 text-right">एक्शन</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D6B26C]/10">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[#9EB0CE]">
                  कोई पंजीकृत स्टूडियो यूज़र नहीं मिला।
                </td>
              </tr>
            ) : (
              filtered.map((u) => (
                <tr key={u.id} className="hover:bg-[#16274B]/50">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      {u.logoUrl ? (
                        <img
                          src={u.logoUrl}
                          alt={u.studioName}
                          className="h-8 w-8 rounded-md object-cover border border-[#D6B26C]/30"
                        />
                      ) : (
                        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#070E1D] border border-[#D6B26C]/25 font-bold text-[#D6B26C]">
                          {u.studioName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <p className="font-semibold text-[#FBE6B2]">{u.studioName}</p>
                        <p className="text-[#9EB0CE]">
                          {u.ownerName} {u.city ? `· ${u.city}` : ''}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[#DCE2EE]">
                    <p>{u.email}</p>
                    <p className="text-[#9EB0CE] tabular-nums">{u.mobile}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[#F4F1EA]">
                      {u.subscription.isPremiumActive ? u.subscription.planName : 'Free'}
                    </p>
                    <p className="text-[11px] text-[#9EB0CE] tabular-nums">
                      {u.subscription.isPremiumActive
                        ? `${u.subscription.remainingDays} दिन शेष`
                        : u.subscription.status}
                    </p>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-[#DCE2EE]">
                    <p>{u.projectsCount} साइट्स · {u.customersCount} ग्राहक</p>
                    <p className="text-[#9EB0CE]">
                      {formatBytes(u.storageUsedBytes)} · {u.totalDownloads} DL
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`font-bold ${
                        u.status === 'active' ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {u.status === 'active' ? 'Active' : 'Blocked'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditor(u)}
                        className="rounded-md border border-[#D6B26C]/30 p-1.5 text-[#FBE6B2] cursor-pointer"
                        title="विवरण / अनुमतियाँ"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      {canWrite && (
                        <>
                          <button
                            type="button"
                            disabled={busy === `reset-${u.id}`}
                            onClick={() => issueResetCode(u.id)}
                            className="rounded-md border border-[#D6B26C]/30 p-1.5 text-[#D6B26C] cursor-pointer"
                            title="1-टाइम पासवर्ड रीसेट कोड"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy === u.id}
                            onClick={() =>
                              patchUser(
                                u.id,
                                { status: u.status === 'active' ? 'blocked' : 'active' },
                                u.status === 'active'
                                  ? `"${u.studioName}" ब्लॉक किया गया।`
                                  : `"${u.studioName}" पुनः सक्रिय किया गया।`
                              )
                            }
                            className={`rounded-md border p-1.5 cursor-pointer ${
                              u.status === 'active'
                                ? 'border-amber-400/35 text-amber-300'
                                : 'border-emerald-400/35 text-emerald-300'
                            }`}
                            title={u.status === 'active' ? 'सस्पेंड/ब्लॉक करें' : 'एक्टिवेट करें'}
                          >
                            {u.status === 'active' ? (
                              <UserX className="h-3.5 w-3.5" />
                            ) : (
                              <UserCheck className="h-3.5 w-3.5" />
                            )}
                          </button>
                          {confirmDeleteId === u.id ? (
                            <button
                              type="button"
                              onClick={() => deleteUser(u.id)}
                              className="rounded-md bg-rose-600 px-2 py-1 text-[10px] font-bold text-white cursor-pointer"
                            >
                              हटाएं
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(u.id)}
                              className="rounded-md border border-rose-500/30 p-1.5 text-rose-300 cursor-pointer"
                              title="अकाउंट हटाएं"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Password Reset Requests */}
      {overview.resetRequests.length > 0 && (
        <div className="rounded-2xl border border-[#D6B26C]/20 bg-[#101E3A] p-4">
          <h4 className="mb-3 text-sm font-bold text-[#FBE6B2]">
            पासवर्ड रीसेट अनुरोध ({overview.resetRequests.length})
          </h4>
          <div className="space-y-2">
            {overview.resetRequests.slice(0, 10).map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D6B26C]/15 bg-[#0B152B] px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-[#F4F1EA]">{r.studioName}</span>{' '}
                  <span className="text-[#9EB0CE]">({r.email} · {r.mobile})</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] uppercase text-[#D6B26C] font-semibold">
                    {r.status}
                  </span>
                  {canWrite && (r.status === 'pending' || r.status === 'expired') && (
                    <button
                      type="button"
                      onClick={() => issueResetCode(r.userId)}
                      className="rounded-md bg-[#D6B26C] px-2.5 py-1 text-[11px] font-bold text-[#070E1D] cursor-pointer"
                    >
                      कोड जारी करें
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
