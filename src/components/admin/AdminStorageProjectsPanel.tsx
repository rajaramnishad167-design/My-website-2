import React, { useMemo, useState } from 'react';
import { ExternalLink, Trash2, Search, HardDrive, Download } from 'lucide-react';
import type { AdminStudioOverviewPayload } from '../../types/studio.ts';

interface AdminStorageProjectsPanelProps {
  token: string;
  overview: AdminStudioOverviewPayload;
  canWrite: boolean;
  onOverviewUpdated: (next: AdminStudioOverviewPayload) => void;
  onOpenProjectLive: (slug: string) => void;
  onNotify: (type: 'ok' | 'err', msg: string) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`;
}

export const AdminStorageProjectsPanel: React.FC<AdminStorageProjectsPanelProps> = ({
  token,
  overview,
  canWrite,
  onOverviewUpdated,
  onOpenProjectLive,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [confirmSlug, setConfirmSlug] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return overview.projects;
    return overview.projects.filter(
      (p) =>
        p.groomName.toLowerCase().includes(q) ||
        p.brideName.toLowerCase().includes(q) ||
        p.studioName.toLowerCase().includes(q) ||
        (p.ownerEmail || '').toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q)
    );
  }, [overview.projects, search]);

  const handleDelete = async (slug: string) => {
    setBusy(slug);
    try {
      const res = await fetch(`/api/admin/projects/${encodeURIComponent(slug)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify('err', data.error || 'प्रोजेक्ट हटाया नहीं जा सका।');
        return;
      }
      setConfirmSlug(null);
      if (data.overview) onOverviewUpdated(data.overview);
      onNotify('ok', `प्रोजेक्ट "${slug}" हटा दिया गया।`);
    } catch {
      onNotify('err', 'नेटवर्क त्रुटि।');
    } finally {
      setBusy(null);
    }
  };

  const dl = overview.summary.downloadsByType;

  return (
    <div className="space-y-5">
      {/* Storage & Downloads Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4">
          <p className="text-[11px] text-[#9EB0CE]">कुल वेडिंग प्रोजेक्ट्स</p>
          <p className="mt-1 text-2xl font-bold text-[#FBE6B2] tabular-nums">
            {overview.summary.totalWeddingProjects}
          </p>
          <p className="text-[11px] text-[#7B8EAD] tabular-nums">
            {overview.summary.totalPhotos} फ़ोटो · {overview.summary.totalVideos} वीडियो
          </p>
        </div>
        <div className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4">
          <p className="text-[11px] text-[#9EB0CE] inline-flex items-center gap-1">
            <HardDrive className="h-3 w-3 text-[#D6B26C]" /> कुल स्टोरेज उपयोग
          </p>
          <p className="mt-1 text-2xl font-bold text-[#F4F1EA] tabular-nums">
            {formatBytes(overview.summary.totalUploadsBytes)}
          </p>
          <p className="text-[11px] text-[#7B8EAD] tabular-nums">
            सक्रिय प्रोजेक्ट्स: {formatBytes(overview.summary.totalStorageBytes)}
          </p>
        </div>
        <div className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4">
          <p className="text-[11px] text-[#9EB0CE] inline-flex items-center gap-1">
            <Download className="h-3 w-3 text-[#D6B26C]" /> कुल डाउनलोड्स
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-300 tabular-nums">
            {overview.summary.totalDownloads}
          </p>
          <p className="text-[11px] text-[#7B8EAD] tabular-nums">
            PDF: {dl.pdf} · ZIP: {dl.zip} · Social: {dl.social}
          </p>
        </div>
        <div className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4">
          <p className="text-[11px] text-[#9EB0CE]">पत्रिका / QR / कॉन्टैक्ट</p>
          <p className="mt-1 text-2xl font-bold text-[#D6B26C] tabular-nums">
            {dl.patrika + dl.qr + dl.contact_png + dl.vcard}
          </p>
          <p className="text-[11px] text-[#7B8EAD] tabular-nums">
            Patrika: {dl.patrika} · QR: {dl.qr} · Card: {dl.contact_png + dl.vcard}
          </p>
        </div>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#9EB0CE]" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="कपल, स्टूडियो, ओनर ईमेल या slug खोजें..."
          className="w-full rounded-xl border border-[#D6B26C]/25 bg-[#101E3A] pl-9 pr-3 py-2 text-xs text-[#F4F1EA]"
        />
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-[#D6B26C]/20 bg-[#101E3A]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#D6B26C]/20 bg-[#0B152B] text-[#D6B26C] text-[11px] uppercase">
            <tr>
              <th className="px-4 py-3">वेडिंग वेबसाइट</th>
              <th className="px-4 py-3">स्टूडियो / ओनर</th>
              <th className="px-4 py-3">मीडिया / स्टोरेज</th>
              <th className="px-4 py-3">डाउनलोड्स</th>
              <th className="px-4 py-3">RSVP</th>
              <th className="px-4 py-3 text-right">एक्शन</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D6B26C]/10">
            {filtered.map((p) => (
              <tr key={p.slug} className="hover:bg-[#16274B]/50">
                <td className="px-4 py-3">
                  <p className="font-semibold text-[#FBE6B2]">
                    {p.groomName} संग {p.brideName}
                  </p>
                  <p className="text-[11px] text-[#9EB0CE]">
                    /{p.slug} · {p.weddingDateDisplay}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <p className="text-[#F4F1EA]">{p.studioName}</p>
                  <p className="text-[11px] text-[#9EB0CE]">
                    {p.ownerEmail || 'Public Demo'}
                  </p>
                </td>
                <td className="px-4 py-3 tabular-nums text-[#DCE2EE]">
                  <p>{p.photosCount} फ़ोटो · {p.videosCount} वीडियो</p>
                  <p className="text-[#9EB0CE]">{formatBytes(p.storageBytes)}</p>
                </td>
                <td className="px-4 py-3 tabular-nums text-[#DCE2EE]">
                  <p className="font-semibold">{p.downloads.total}</p>
                  <p className="text-[10px] text-[#9EB0CE]">
                    PDF:{p.downloads.pdf} · ZIP:{p.downloads.zip} · QR:{p.downloads.qr}
                  </p>
                </td>
                <td className="px-4 py-3 tabular-nums text-[#DCE2EE]">
                  {p.rsvpCount} ({p.totalGuests})
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenProjectLive(p.slug)}
                      className="rounded-md border border-[#D6B26C]/30 p-1.5 text-[#FBE6B2] cursor-pointer"
                      title="लाइव खोलें"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                    {canWrite && p.slug !== 'rajaram-pooja' && (
                      confirmSlug === p.slug ? (
                        <button
                          type="button"
                          disabled={busy === p.slug}
                          onClick={() => handleDelete(p.slug)}
                          className="rounded-md bg-rose-600 px-2 py-1 text-[10px] font-bold text-white cursor-pointer"
                        >
                          हटाएं
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmSlug(p.slug)}
                          className="rounded-md border border-rose-500/30 p-1.5 text-rose-300 cursor-pointer"
                          title="प्रोजेक्ट हटाएं"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
