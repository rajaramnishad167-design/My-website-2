import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Plus,
  Trash2,
  Download,
  IndianRupee,
  Crown,
  Settings,
  Edit3,
  Copy,
  Check,
  ShieldCheck,
  RefreshCw,
  Power,
  CreditCard,
  Lock,
} from 'lucide-react';
import type {
  AdminStudioOverviewPayload,
  SubscriptionPlan,
} from '../../types/studio.ts';
import { downloadPaymentReceiptPng } from '../../utils/receiptDownload.ts';

interface AdminSubscriptionsPanelProps {
  token: string;
  overview: AdminStudioOverviewPayload;
  canWrite: boolean;
  onOverviewUpdated: (next: AdminStudioOverviewPayload) => void;
  onNotify: (type: 'ok' | 'err', msg: string) => void;
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export const AdminSubscriptionsPanel: React.FC<AdminSubscriptionsPanelProps> = ({
  token,
  overview,
  canWrite,
  onOverviewUpdated,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'payments' | 'subscriptions' | 'plans' | 'gateway'>('payments');
  const [busy, setBusy] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  // Manual activate/extend state
  const [manualUserId, setManualUserId] = useState('');
  const [manualPlanId, setManualPlanId] = useState(overview.plans[0]?.id || 'plan-7-days');
  const [manualDays, setManualDays] = useState('');
  const [manualAmount, setManualAmount] = useState('');
  const [manualNote, setManualNote] = useState('');

  // Plan editor
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);
  const [showNewPlan, setShowNewPlan] = useState(false);
  const [planForm, setPlanForm] = useState({
    name: '',
    tagline: '',
    priceInr: '700',
    durationDays: '7',
    maxStorageMb: '2048',
    badge: '',
    highlightsText: '',
  });

  // Payment gateway settings
  const [gwForm, setGwForm] = useState({
    upiId: overview.paymentConfig.upiId,
    upiDisplayName: overview.paymentConfig.upiDisplayName,
    paymentInstructions: overview.paymentConfig.paymentInstructions,
    supportWhatsapp: overview.paymentConfig.supportWhatsapp,
  });
  const [copiedSecretName, setCopiedSecretName] = useState<string | null>(null);
  const [rzpTestResult, setRzpTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const reviewPayment = async (paymentId: string, decision: 'approve' | 'reject') => {
    setBusy(paymentId);
    try {
      const res = await fetch(
        `/api/admin/payments/${encodeURIComponent(paymentId)}/verify`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            decision,
            adminNote: reviewNotes[paymentId] || '',
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        onNotify('err', data.error || 'भुगतान समीक्षा असफल रही।');
        return;
      }
      if (data.overview) onOverviewUpdated(data.overview);
      onNotify(
        'ok',
        decision === 'approve'
          ? 'भुगतान सत्यापित, रसीद जनरेट एवं सब्सक्रिप्शन सक्रिय किया गया!'
          : 'भुगतान अस्वीकृत (Rejected) किया गया।'
      );
    } catch {
      onNotify('err', 'नेटवर्क त्रुटि।');
    } finally {
      setBusy(null);
    }
  };

  const runUserSubAction = async (
    userId: string,
    payload: Record<string, unknown>,
    msg: string
  ) => {
    setBusy(userId);
    try {
      const res = await fetch(
        `/api/admin/studio-users/${encodeURIComponent(userId)}/subscription`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        onNotify('err', data.error || 'सब्सक्रिप्शन अपडेट असफल रहा।');
        return;
      }
      if (data.overview) onOverviewUpdated(data.overview);
      onNotify('ok', msg);
    } catch {
      onNotify('err', 'नेटवर्क त्रुटि।');
    } finally {
      setBusy(null);
    }
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const highlights = planForm.highlightsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const body = {
      name: planForm.name.trim(),
      tagline: planForm.tagline.trim(),
      priceInr: Number(planForm.priceInr) || 0,
      durationDays: Number(planForm.durationDays) || 7,
      maxStorageMb: Number(planForm.maxStorageMb) || 2048,
      maxProjects: 0, // unlimited wedding projects
      badge: planForm.badge.trim(),
      highlights: highlights.length > 0 ? highlights : undefined,
    };
    const isEdit = Boolean(editingPlan);
    setBusy('plan-save');
    try {
      const res = await fetch(
        isEdit ? `/api/admin/plans/${encodeURIComponent(editingPlan!.id)}` : '/api/admin/plans',
        {
          method: isEdit ? 'PATCH' : 'POST',
          headers,
          body: JSON.stringify(body),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        onNotify('err', data.error || 'प्लान सेव नहीं हो सका।');
        return;
      }
      if (data.overview) onOverviewUpdated(data.overview);
      setEditingPlan(null);
      setShowNewPlan(false);
      onNotify('ok', isEdit ? 'प्लान अपडेट हुआ।' : 'नया सब्सक्रिप्शन प्लान जोड़ा गया।');
    } catch {
      onNotify('err', 'नेटवर्क त्रुटि।');
    } finally {
      setBusy(null);
    }
  };

  const handleDeletePlan = async (id: string) => {
    setBusy(id);
    try {
      const res = await fetch(`/api/admin/plans/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify('err', data.error || 'प्लान हटाया नहीं जा सका।');
        return;
      }
      if (data.overview) onOverviewUpdated(data.overview);
      onNotify('ok', 'प्लान हटा दिया गया।');
    } catch {
      onNotify('err', 'नेटवर्क त्रुटि।');
    } finally {
      setBusy(null);
    }
  };

  const handleSaveGateway = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('gw');
    try {
      const res = await fetch('/api/admin/payment-settings', {
        method: 'PATCH',
        headers,
        body: JSON.stringify(gwForm),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify('err', data.error || 'UPI सेटिंग्स सेव नहीं हो सकीं।');
        return;
      }
      if (data.overview) onOverviewUpdated(data.overview);
      onNotify('ok', 'UPI पेमेंट सेटिंग्स अपडेट की गईं।');
    } catch {
      onNotify('err', 'नेटवर्क त्रुटि।');
    } finally {
      setBusy(null);
    }
  };

  const handleToggleRazorpay = async (nextEnabled: boolean) => {
    setBusy('rzp-toggle');
    try {
      const res = await fetch('/api/admin/payment-settings', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ razorpayEnabled: nextEnabled }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify('err', data.error || 'Razorpay स्थिति अपडेट नहीं हो सकी।');
        return;
      }
      if (data.overview) onOverviewUpdated(data.overview);
      onNotify(
        'ok',
        nextEnabled
          ? 'Razorpay ऑनलाइन गेटवे सक्रिय (LIVE) कर दिया गया है!'
          : 'Razorpay ऑनलाइन गेटवे निष्क्रिय (OFF) किया गया — अभी UPI/QR सक्रिय है।'
      );
    } catch {
      onNotify('err', 'नेटवर्क त्रुटि।');
    } finally {
      setBusy(null);
    }
  };

  const handleToggleUpiFallback = async (keepUpi: boolean) => {
    setBusy('rzp-upi');
    try {
      const res = await fetch('/api/admin/payment-settings', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ razorpayAutoFallbackToUpi: keepUpi }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify('err', data.error || 'सेटिंग सेव नहीं हो सकी।');
        return;
      }
      if (data.overview) onOverviewUpdated(data.overview);
      onNotify('ok', keepUpi ? 'UPI/QR विकल्प साथ में चालू रखा गया।' : 'UPI/QR विकल्प अपडेट किया गया।');
    } catch {
      onNotify('err', 'नेटवर्क त्रुटि।');
    } finally {
      setBusy(null);
    }
  };

  const handleTestRazorpay = async () => {
    setBusy('rzp-test');
    setRzpTestResult(null);
    try {
      const res = await fetch('/api/admin/payment-settings/test-razorpay', {
        method: 'POST',
        headers,
      });
      const data = await res.json();
      if (data.overview) onOverviewUpdated(data.overview);
      const ok = Boolean(res.ok && data.ok);
      const msg =
        data.message ||
        data.error ||
        (ok ? 'Razorpay कनेक्शन सफल।' : 'Razorpay कनेक्शन जांच असफल।');
      setRzpTestResult({ ok, message: msg });
      onNotify(ok ? 'ok' : 'err', msg);
    } catch {
      setRzpTestResult({ ok: false, message: 'सर्वर से कनेक्शन जांच नहीं हो सकी।' });
      onNotify('err', 'नेटवर्क त्रुटि।');
    } finally {
      setBusy(null);
    }
  };

  const handleCopySecretKeyName = async (keyName: string) => {
    try {
      await navigator.clipboard.writeText(keyName);
      setCopiedSecretName(keyName);
      window.setTimeout(() => setCopiedSecretName(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const pendingPayments = overview.payments.filter(
    (p) => p.status === 'pending_verification'
  );
  const inputCls =
    'w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-xs text-[#F4F1EA] focus:border-[#D6B26C] focus:outline-none';

  return (
    <div className="space-y-5">
      {/* Revenue & Subscription KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            label: 'कुल आय (Revenue)',
            val: `₹${overview.summary.totalRevenueInr.toLocaleString('en-IN')}`,
            cls: 'text-[#FBE6B2]',
          },
          {
            label: 'पेंडिंग UPI जांच',
            val: overview.summary.pendingPayments,
            cls: 'text-amber-300',
          },
          {
            label: 'सक्रिय प्लान',
            val: overview.summary.activeSubscriptions,
            cls: 'text-emerald-300',
          },
          {
            label: 'शीघ्र समाप्त (≤2d)',
            val: overview.summary.expiringSoonSubscriptions,
            cls: 'text-amber-200',
          },
          {
            label: 'समाप्त (Expired)',
            val: overview.summary.expiredSubscriptions,
            cls: 'text-[#9EB0CE]',
          },
          {
            label: 'सस्पेंडेड',
            val: overview.summary.suspendedSubscriptions,
            cls: 'text-rose-300',
          },
        ].map((k) => (
          <div
            key={k.label}
            className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-3.5"
          >
            <p className="text-[11px] text-[#9EB0CE]">{k.label}</p>
            <p className={`mt-1 text-xl font-bold tabular-nums ${k.cls}`}>{k.val}</p>
          </div>
        ))}
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-[#D6B26C]/15 pb-3">
        {[
          { id: 'payments', label: `भुगतान व सत्यापन (${pendingPayments.length} पेंडिंग)`, icon: <IndianRupee className="h-3.5 w-3.5" /> },
          { id: 'subscriptions', label: 'सभी सब्सक्रिप्शन', icon: <Crown className="h-3.5 w-3.5" /> },
          { id: 'plans', label: `प्लान मैनेजर (${overview.plans.length})`, icon: <Edit3 className="h-3.5 w-3.5" /> },
          { id: 'gateway', label: 'UPI / गेटवे सेटिंग्स', icon: <Settings className="h-3.5 w-3.5" /> },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              subTab === t.id
                ? 'bg-[#D6B26C] text-[#070E1D]'
                : 'border border-[#D6B26C]/25 bg-[#101E3A] text-[#DCE2EE]'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* PAYMENTS QUEUE & HISTORY */}
      {subTab === 'payments' && (
        <div className="space-y-5">
          {pendingPayments.length > 0 && (
            <div className="rounded-2xl border border-amber-400/40 bg-[#16274B] p-4 space-y-3">
              <h4 className="text-sm font-bold text-[#FBE6B2]">
                सत्यापन प्रतीक्षित UPI / QR भुगतान ({pendingPayments.length})
              </h4>
              {pendingPayments.map((pay) => (
                <div
                  key={pay.id}
                  className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-[#D6B26C]/25 bg-[#0B152B] p-3.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-[#FBE6B2]">
                      {pay.studioName} ({pay.ownerName}) — ₹{pay.amountInr.toLocaleString('en-IN')} · {pay.planName}
                    </p>
                    <p className="mt-0.5 text-[#DCE2EE] font-mono">
                      UTR: <strong className="text-amber-300">{pay.utrNumber}</strong> · Order: {pay.orderId}
                    </p>
                    <p className="text-[11px] text-[#9EB0CE]">
                      {pay.userEmail} · {pay.userMobile} · {pay.payerUpiId || pay.method.toUpperCase()}
                    </p>
                  </div>
                  {canWrite && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={reviewNotes[pay.id] || ''}
                        onChange={(e) =>
                          setReviewNotes({ ...reviewNotes, [pay.id]: e.target.value })
                        }
                        placeholder="नोट (वैकल्पिक)"
                        className="w-40 rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-2.5 py-1.5 text-xs text-[#F4F1EA]"
                      />
                      <button
                        type="button"
                        disabled={busy === pay.id}
                        onClick={() => reviewPayment(pay.id, 'approve')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        सत्यापित व सक्रिय करें
                      </button>
                      <button
                        type="button"
                        disabled={busy === pay.id}
                        onClick={() => reviewPayment(pay.id, 'reject')}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-600 cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        अस्वीकृत
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="overflow-x-auto rounded-2xl border border-[#D6B26C]/20 bg-[#101E3A]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D6B26C]/20 bg-[#0B152B] text-[#D6B26C] text-[11px] uppercase">
                <tr>
                  <th className="px-4 py-3">रसीद / ऑर्डर</th>
                  <th className="px-4 py-3">स्टूडियो</th>
                  <th className="px-4 py-3">प्लान / राशि</th>
                  <th className="px-4 py-3">UTR / माध्यम</th>
                  <th className="px-4 py-3">स्थिति</th>
                  <th className="px-4 py-3 text-right">रसीद</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6B26C]/10">
                {overview.payments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-[#9EB0CE]">
                      अभी कोई भुगतान रिकॉर्ड नहीं है।
                    </td>
                  </tr>
                ) : (
                  overview.payments.map((pay) => (
                    <tr key={pay.id} className="hover:bg-[#16274B]/40">
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold text-[#F4F1EA]">
                          {pay.receiptNumber || pay.orderId}
                        </p>
                        <p className="text-[10px] text-[#9EB0CE]">{fmtDate(pay.createdAt)}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#FBE6B2]">{pay.studioName}</p>
                        <p className="text-[11px] text-[#9EB0CE]">{pay.userEmail}</p>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <p className="font-bold text-[#F4F1EA]">
                          ₹{pay.amountInr.toLocaleString('en-IN')}
                        </p>
                        <p className="text-[11px] text-[#9EB0CE]">
                          {pay.planName} ({pay.durationDays}d)
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-[#DCE2EE]">
                        <p>{pay.utrNumber || '—'}</p>
                        <p className="text-[10px] text-[#9EB0CE] uppercase">{pay.method}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-bold ${
                            pay.status === 'verified'
                              ? 'text-emerald-300'
                              : pay.status === 'pending_verification'
                                ? 'text-amber-300'
                                : pay.status === 'rejected'
                                  ? 'text-rose-300'
                                  : 'text-[#9EB0CE]'
                          }`}
                        >
                          {pay.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {pay.status === 'verified' ? (
                          <button
                            type="button"
                            onClick={() => downloadPaymentReceiptPng(pay)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#D6B26C]/35 px-2.5 py-1 text-[11px] text-[#FBE6B2] cursor-pointer"
                          >
                            <Download className="h-3 w-3" />
                            PNG
                          </button>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ALL SUBSCRIPTIONS + MANUAL ACTIVATE */}
      {subTab === 'subscriptions' && (
        <div className="space-y-5">
          {canWrite && overview.users.length > 0 && (
            <div className="rounded-2xl border border-[#D6B26C]/30 bg-[#101E3A] p-4 space-y-3">
              <h4 className="text-sm font-bold text-[#FBE6B2]">
                मैन्युअल सब्सक्रिप्शन सक्रिय / विस्तार करें
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <select
                  value={manualUserId}
                  onChange={(e) => setManualUserId(e.target.value)}
                  className={inputCls}
                >
                  <option value="">स्टूडियो चुनें...</option>
                  {overview.users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.studioName} ({u.email})
                    </option>
                  ))}
                </select>
                <select
                  value={manualPlanId}
                  onChange={(e) => setManualPlanId(e.target.value)}
                  className={inputCls}
                >
                  {overview.plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — ₹{p.priceInr} ({p.durationDays}d)
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={manualDays}
                  onChange={(e) => setManualDays(e.target.value)}
                  placeholder="कस्टम दिन (वैकल्पिक)"
                  className={inputCls}
                />
                <input
                  type="number"
                  min={0}
                  value={manualAmount}
                  onChange={(e) => setManualAmount(e.target.value)}
                  placeholder="राशि ₹ (रसीद हेतु)"
                  className={inputCls}
                />
                <input
                  type="text"
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  placeholder="नोट (जैसे Cash/UPI)"
                  className={inputCls}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!manualUserId || busy === manualUserId}
                  onClick={() =>
                    runUserSubAction(
                      manualUserId,
                      {
                        action: 'activate',
                        planId: manualPlanId,
                        durationDays: manualDays ? Number(manualDays) : undefined,
                        amountInr: manualAmount !== '' ? Number(manualAmount) : undefined,
                        note: manualNote,
                        recordReceipt: true,
                      },
                      'सब्सक्रिप्शन सफलतापूर्वक सक्रिय किया गया!'
                    )
                  }
                  className="rounded-lg bg-[#D6B26C] px-4 py-1.5 text-xs font-bold text-[#070E1D] disabled:opacity-50 cursor-pointer"
                >
                  प्लान सक्रिय करें (रसीद सहित)
                </button>
                <button
                  type="button"
                  disabled={!manualUserId || busy === manualUserId}
                  onClick={() =>
                    runUserSubAction(
                      manualUserId,
                      {
                        action: 'extend',
                        planId: manualPlanId,
                        durationDays: manualDays ? Number(manualDays) : 7,
                        note: manualNote,
                      },
                      'वैधता दिन सफलतापूर्वक बढ़ाए गए!'
                    )
                  }
                  className="rounded-lg border border-[#D6B26C]/45 px-4 py-1.5 text-xs font-bold text-[#FBE6B2] disabled:opacity-50 cursor-pointer"
                >
                  वैधता बढ़ाएं (Extend)
                </button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded-2xl border border-[#D6B26C]/20 bg-[#101E3A]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D6B26C]/20 bg-[#0B152B] text-[#D6B26C] text-[11px] uppercase">
                <tr>
                  <th className="px-4 py-3">स्टूडियो</th>
                  <th className="px-4 py-3">प्लान</th>
                  <th className="px-4 py-3">प्रारंभ → समाप्ति</th>
                  <th className="px-4 py-3">शेष / स्थिति</th>
                  <th className="px-4 py-3 text-right">त्वरित एक्शन</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6B26C]/10">
                {overview.subscriptions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-[#9EB0CE]">
                      अभी कोई सब्सक्रिप्शन रिकॉर्ड नहीं है।
                    </td>
                  </tr>
                ) : (
                  overview.subscriptions.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#FBE6B2]">{s.studioName}</p>
                        <p className="text-[11px] text-[#9EB0CE]">{s.userEmail}</p>
                      </td>
                      <td className="px-4 py-3 text-[#DCE2EE] tabular-nums">
                        {s.planName} · ₹{s.priceInr}
                      </td>
                      <td className="px-4 py-3 text-[#DCE2EE] tabular-nums">
                        {fmtDate(s.startDate)} → {fmtDate(s.expiryDate)}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <span
                          className={`font-bold ${
                            s.lifecycleStatus === 'active'
                              ? 'text-emerald-300'
                              : s.lifecycleStatus === 'expiring_soon'
                                ? 'text-amber-300'
                                : s.lifecycleStatus === 'suspended'
                                  ? 'text-rose-300'
                                  : 'text-[#9EB0CE]'
                          }`}
                        >
                          {s.lifecycleStatus === 'active' || s.lifecycleStatus === 'expiring_soon'
                            ? `${s.remainingDays} दिन शेष`
                            : s.lifecycleStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canWrite && (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                runUserSubAction(
                                  s.userId,
                                  { action: 'extend', durationDays: 7 },
                                  '+7 दिन जोड़े गए।'
                                )
                              }
                              className="rounded-md border border-[#D6B26C]/35 px-2 py-1 text-[11px] text-[#FBE6B2] cursor-pointer"
                            >
                              +7d
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                runUserSubAction(
                                  s.userId,
                                  { action: 'extend', durationDays: 30 },
                                  '+30 दिन जोड़े गए।'
                                )
                              }
                              className="rounded-md border border-[#D6B26C]/35 px-2 py-1 text-[11px] text-[#FBE6B2] cursor-pointer"
                            >
                              +30d
                            </button>
                            {s.status === 'active' && (
                              <button
                                type="button"
                                onClick={() =>
                                  runUserSubAction(
                                    s.userId,
                                    { action: 'suspend' },
                                    'सब्सक्रिप्शन सस्पेंड किया गया (डेटा सुरक्षित)।'
                                  )
                                }
                                className="rounded-md border border-rose-500/35 px-2 py-1 text-[11px] text-rose-300 cursor-pointer"
                              >
                                Suspend
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PLANS MANAGER */}
      {subTab === 'plans' && (
        <div className="space-y-4">
          {canWrite && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setEditingPlan(null);
                  setPlanForm({
                    name: '',
                    tagline: '',
                    priceInr: '700',
                    durationDays: '7',
                    maxStorageMb: '2048',
                    badge: '',
                    highlightsText: '',
                  });
                  setShowNewPlan((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D6B26C] px-3.5 py-2 text-xs font-bold text-[#070E1D] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                नया प्लान जोड़ें
              </button>
            </div>
          )}

          {(showNewPlan || editingPlan) && (
            <form
              onSubmit={handleSavePlan}
              className="rounded-2xl border border-[#D6B26C]/45 bg-[#0B152B] p-5 space-y-3"
            >
              <h4 className="text-sm font-bold text-[#FBE6B2]">
                {editingPlan ? `एडिट: ${editingPlan.name}` : 'नया सब्सक्रिप्शन प्लान'}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <input
                  type="text"
                  required
                  value={planForm.name}
                  onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                  placeholder="प्लान नाम *"
                  className={inputCls}
                />
                <input
                  type="number"
                  required
                  min={0}
                  value={planForm.priceInr}
                  onChange={(e) => setPlanForm({ ...planForm, priceInr: e.target.value })}
                  placeholder="कीमत (₹)"
                  className={inputCls}
                />
                <input
                  type="number"
                  required
                  min={1}
                  value={planForm.durationDays}
                  onChange={(e) => setPlanForm({ ...planForm, durationDays: e.target.value })}
                  placeholder="वैधता (दिन)"
                  className={inputCls}
                />
                <input
                  type="number"
                  required
                  min={100}
                  value={planForm.maxStorageMb}
                  onChange={(e) => setPlanForm({ ...planForm, maxStorageMb: e.target.value })}
                  placeholder="स्टोरेज (MB)"
                  className={inputCls}
                />
                <input
                  type="text"
                  value={planForm.badge}
                  onChange={(e) => setPlanForm({ ...planForm, badge: e.target.value })}
                  placeholder="बैज (जैसे सबसे लोकप्रिय)"
                  className={inputCls}
                />
              </div>
              <input
                type="text"
                value={planForm.tagline}
                onChange={(e) => setPlanForm({ ...planForm, tagline: e.target.value })}
                placeholder="संक्षिप्त विवरण (Tagline)"
                className={inputCls}
              />
              <textarea
                rows={3}
                value={planForm.highlightsText}
                onChange={(e) => setPlanForm({ ...planForm, highlightsText: e.target.value })}
                placeholder="मुख्य फ़ीचर्स (हर लाइन में 1 बिंदु)"
                className={inputCls}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingPlan(null);
                    setShowNewPlan(false);
                  }}
                  className="rounded-lg border border-[#D6B26C]/25 px-3 py-1.5 text-xs text-[#DCE2EE] cursor-pointer"
                >
                  रद्द करें
                </button>
                <button
                  type="submit"
                  disabled={busy === 'plan-save'}
                  className="rounded-lg bg-[#D6B26C] px-4 py-1.5 text-xs font-bold text-[#070E1D] cursor-pointer"
                >
                  प्लान सेव करें
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {overview.plans.map((p) => (
              <div
                key={p.id}
                className="rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A] p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D6B26C]">
                        {p.badge || p.id}
                      </p>
                      <h4 className="text-lg font-bold text-[#FBE6B2]">{p.name}</h4>
                    </div>
                    <p className="text-2xl font-bold text-white tabular-nums">
                      ₹{p.priceInr.toLocaleString('en-IN')}
                      <span className="block text-right text-[11px] font-normal text-[#9EB0CE]">
                        {p.durationDays} दिन · {p.maxStorageMb} MB
                      </span>
                    </p>
                  </div>
                  <p className="mt-1 text-xs text-[#9EB0CE]">{p.tagline}</p>
                </div>
                {canWrite && (
                  <div className="mt-4 flex items-center gap-2 pt-3 border-t border-[#D6B26C]/15">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPlan(p);
                        setShowNewPlan(false);
                        setPlanForm({
                          name: p.name,
                          tagline: p.tagline,
                          priceInr: String(p.priceInr),
                          durationDays: String(p.durationDays),
                          maxStorageMb: String(p.maxStorageMb),
                          badge: p.badge || '',
                          highlightsText: (p.highlights || []).join('\n'),
                        });
                      }}
                      className="rounded-lg border border-[#D6B26C]/35 px-3 py-1.5 text-xs font-semibold text-[#FBE6B2] cursor-pointer"
                    >
                      एडिट करें
                    </button>
                    {overview.plans.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeletePlan(p.id)}
                        className="rounded-lg border border-rose-500/35 px-2.5 py-1.5 text-xs text-rose-300 cursor-pointer inline-flex items-center gap-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        हटाएं
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* UPI / PAYMENT GATEWAY SETTINGS */}
      {subTab === 'gateway' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
          {/* Card 1: Direct UPI / QR Configuration */}
          <form
            onSubmit={handleSaveGateway}
            className="rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A] p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-base font-bold text-[#FBE6B2]">
                  1. डायरेक्ट UPI / QR सेटिंग्स (सक्रिय)
                </h4>
                <p className="mt-0.5 text-[11px] text-[#9EB0CE]">
                  अपने बैंक से जुड़ी UPI ID डालें — हर प्लान के लिए लाइव QR कोड अपने-आप बनेगा।
                </p>
              </div>
              <span className="shrink-0 rounded border border-emerald-400/40 bg-emerald-950/50 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                ACTIVE
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="mb-1 block text-xs text-[#DCE2EE]">UPI ID *</label>
                <input
                  type="text"
                  required
                  value={gwForm.upiId}
                  onChange={(e) => setGwForm({ ...gwForm, upiId: e.target.value })}
                  placeholder="6265730692@ybl"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#DCE2EE]">प्राप्तकर्ता नाम (Display Name)</label>
                <input
                  type="text"
                  required
                  value={gwForm.upiDisplayName}
                  onChange={(e) => setGwForm({ ...gwForm, upiDisplayName: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#DCE2EE]">भुगतान निर्देश (Checkout Note)</label>
              <textarea
                rows={2}
                value={gwForm.paymentInstructions}
                onChange={(e) => setGwForm({ ...gwForm, paymentInstructions: e.target.value })}
                className={inputCls}
              />
            </div>

            {canWrite && (
              <button
                type="submit"
                disabled={busy === 'gw'}
                className="rounded-lg bg-[#D6B26C] px-5 py-2.5 text-xs font-bold text-[#070E1D] hover:bg-[#E5C787] disabled:opacity-60 cursor-pointer"
              >
                {busy === 'gw' ? 'सेव हो रहा है...' : 'UPI सेटिंग्स सेव करें'}
              </button>
            )}
          </form>

          {/* Card 2: Razorpay Launch Control (Keys stored strictly in server Settings -> Secrets) */}
          <div className="rounded-2xl border border-[#D6B26C]/35 bg-[#101E3A] p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#D6B26C]/40 bg-[#16274B] text-[#D6B26C]">
                  <CreditCard className="h-4 w-4" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-[#FBE6B2]">
                    2. Razorpay ऑनलाइन गेटवे (पब्लिक लॉन्च विकल्प)
                  </h4>
                  <p className="mt-0.5 text-[11px] text-[#9EB0CE]">
                    बैकएंड पूरी तरह तैयार है (ऑर्डर API + HMAC-SHA256 सत्यापन)। वेबसाइट पब्लिक करने के बाद Keys जोड़कर नीचे से चालू करें।
                  </p>
                </div>
              </div>
              <span
                className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-bold ${
                  overview.paymentConfig.razorpayReady
                    ? 'border-emerald-400/45 bg-emerald-950/60 text-emerald-300'
                    : overview.paymentConfig.razorpayConfigured
                      ? 'border-amber-400/45 bg-amber-950/60 text-amber-200'
                      : 'border-[#D6B26C]/30 bg-[#070E1D] text-[#9EB0CE]'
                }`}
              >
                {overview.paymentConfig.razorpayReady
                  ? overview.paymentConfig.razorpayMode === 'live'
                    ? 'LIVE · ON'
                    : 'TEST · ON'
                  : overview.paymentConfig.razorpayConfigured
                    ? 'READY · OFF'
                    : 'STANDBY'}
              </span>
            </div>

            {/* Live Server Secrets Readiness Matrix (No secret inputs in browser!) */}
            <div className="rounded-xl border border-[#D6B26C]/20 bg-[#070E1D] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#D6B26C]">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5" />
                  सर्वर Secrets स्थिति (Settings → Secrets)
                </span>
                <span className="text-[#9EB0CE]">
                  Mode:{' '}
                  <strong className="text-[#FBE6B2]">
                    {overview.paymentConfig.razorpayMode === 'live'
                      ? 'Live'
                      : overview.paymentConfig.razorpayMode === 'test'
                        ? 'Test'
                        : 'Pending'}
                  </strong>
                </span>
              </div>

              {/* Row 1: RAZORPAY_KEY_ID */}
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#D6B26C]/15 bg-[#0B152B] px-3 py-2 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <code className="font-mono text-[11px] font-semibold text-[#FBE6B2]">
                      RAZORPAY_KEY_ID
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopySecretKeyName('RAZORPAY_KEY_ID')}
                      className="inline-flex items-center gap-1 rounded border border-[#D6B26C]/25 px-1.5 py-0.5 text-[10px] text-[#9EB0CE] hover:text-[#FBE6B2] cursor-pointer"
                      title="नाम कॉपी करें"
                    >
                      {copiedSecretName === 'RAZORPAY_KEY_ID' ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                  {overview.paymentConfig.razorpayKeyIdMasked && (
                    <p className="mt-0.5 font-mono text-[10px] text-[#9EB0CE]">
                      {overview.paymentConfig.razorpayKeyIdMasked}
                    </p>
                  )}
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold ${
                    overview.paymentConfig.razorpayKeyIdPresent
                      ? 'text-emerald-300'
                      : 'text-amber-300'
                  }`}
                >
                  {overview.paymentConfig.razorpayKeyIdPresent ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" /> जुड़ा है
                    </>
                  ) : (
                    <>
                      <XCircle className="h-3.5 w-3.5" /> बाकी है
                    </>
                  )}
                </span>
              </div>

              {/* Row 2: RAZORPAY_KEY_SECRET */}
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#D6B26C]/15 bg-[#0B152B] px-3 py-2 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <code className="font-mono text-[11px] font-semibold text-[#FBE6B2]">
                      RAZORPAY_KEY_SECRET
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopySecretKeyName('RAZORPAY_KEY_SECRET')}
                      className="inline-flex items-center gap-1 rounded border border-[#D6B26C]/25 px-1.5 py-0.5 text-[10px] text-[#9EB0CE] hover:text-[#FBE6B2] cursor-pointer"
                      title="नाम कॉपी करें"
                    >
                      {copiedSecretName === 'RAZORPAY_KEY_SECRET' ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                  <p className="mt-0.5 text-[10px] text-[#9EB0CE]">
                    केवल सर्वर पर एन्क्रिप्टेड रहता है (ब्राउज़र में कभी नहीं दिखता)
                  </p>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold ${
                    overview.paymentConfig.razorpayKeySecretPresent
                      ? 'text-emerald-300'
                      : 'text-amber-300'
                  }`}
                >
                  {overview.paymentConfig.razorpayKeySecretPresent ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" /> सुरक्षित
                    </>
                  ) : (
                    <>
                      <XCircle className="h-3.5 w-3.5" /> बाकी है
                    </>
                  )}
                </span>
              </div>
            </div>

            {/* Activation Toggle + UPI Fallback + Test Button */}
            <div className="rounded-xl border border-[#D6B26C]/25 bg-[#0B152B] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-[#FBE6B2]">
                    Razorpay चेकआउट चालू / बंद (Activation Switch)
                  </p>
                  <p className="text-[11px] text-[#9EB0CE]">
                    {overview.paymentConfig.razorpayConfigured
                      ? 'Keys जुड़ चुकी हैं — अब 1 क्लिक में ऑनलाइन पेमेंट चालू या बंद करें।'
                      : 'Keys जोड़ने के बाद यह बटन अनलॉक हो जाएगा (अभी सुरक्षित रूप से OFF है)।'}
                  </p>
                </div>
                {canWrite && (
                  <button
                    type="button"
                    disabled={
                      busy === 'rzp-toggle' ||
                      (!overview.paymentConfig.razorpayEnabled &&
                        !overview.paymentConfig.razorpayConfigured)
                    }
                    onClick={() =>
                      void handleToggleRazorpay(!overview.paymentConfig.razorpayEnabled)
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      overview.paymentConfig.razorpayEnabled
                        ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                        : 'bg-[#D6B26C] text-[#070E1D] hover:bg-[#E5C787]'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                    {busy === 'rzp-toggle'
                      ? 'अपडेट...'
                      : overview.paymentConfig.razorpayEnabled
                        ? 'चालू है (ON) — बंद करें'
                        : 'Active करें (ON)'}
                  </button>
                )}
              </div>

              {canWrite && (
                <label className="flex items-center gap-2 pt-2 border-t border-[#D6B26C]/15 text-xs text-[#DCE2EE] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={overview.paymentConfig.razorpayAutoFallbackToUpi}
                    disabled={busy === 'rzp-upi'}
                    onChange={(e) => void handleToggleUpiFallback(e.target.checked)}
                    className="accent-[#D6B26C]"
                  />
                  <span>Razorpay चालू होने पर भी डायरेक्ट UPI / QR विकल्प दिखाएं</span>
                </label>
              )}

              {canWrite && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy === 'rzp-test'}
                    onClick={() => void handleTestRazorpay()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/45 bg-[#101E3A] px-3.5 py-2 text-xs font-semibold text-[#FBE6B2] hover:border-[#D6B26C] disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 text-[#D6B26C] ${
                        busy === 'rzp-test' ? 'animate-spin' : ''
                      }`}
                    />
                    {busy === 'rzp-test' ? 'जांचा जा रहा है...' : 'Keys व कनेक्शन जांचें'}
                  </button>
                </div>
              )}

              {rzpTestResult && (
                <div
                  className={`rounded-lg border px-3 py-2 text-[11px] ${
                    rzpTestResult.ok
                      ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-200'
                      : 'border-amber-500/40 bg-amber-950/45 text-amber-200'
                  }`}
                >
                  {rzpTestResult.message}
                </div>
              )}
            </div>

            {/* Post-Publish Activation Steps */}
            <div className="rounded-xl border border-[#D6B26C]/15 bg-[#070E1D] p-4 space-y-1.5 text-[11px] text-[#9EB0CE]">
              <p className="inline-flex items-center gap-1.5 font-semibold text-[#FBE6B2]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#D6B26C]" />
                वेबसाइट पब्लिक करने के बाद Active करने के 4 आसान स्टेप्स:
              </p>
              <ol className="list-decimal list-inside space-y-1 pl-1">
                <li>Razorpay अकाउंट पर KYC पूरी कर अपना बैंक अकाउंट लिंक करें।</li>
                <li>Razorpay Dashboard → Settings → API Keys से Live Key ID और Key Secret बनाएं।</li>
                <li>सुरक्षा के लिए दोनों को यहाँ <strong className="text-[#DCE2EE]">Settings → Secrets</strong> में ऊपर दिए नामों से सेव करें (वेबसाइट फॉर्म में नहीं)।</li>
                <li>यहाँ <strong className="text-[#DCE2EE]">Keys व कनेक्शन जांचें</strong> दबाएं और <strong className="text-[#DCE2EE]">Active करें (ON)</strong> चालू कर दें।</li>
              </ol>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
