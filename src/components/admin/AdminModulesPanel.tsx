import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  ShieldCheck,
  Activity,
  History,
  Crown,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Lock,
} from 'lucide-react';
import type {
  FeatureModuleItem,
  FeatureRegistryPayload,
  ModuleCategory,
  ModuleIconName,
  ModuleTier,
  StudioUserPublic,
} from '../../types/studio.ts';

interface AdminModulesPanelProps {
  token: string;
  registry: FeatureRegistryPayload;
  studioUsers: StudioUserPublic[];
  canWrite: boolean;
  onRegistryUpdated: (next: FeatureRegistryPayload) => void;
  onNotify: (type: 'ok' | 'err', msg: string) => void;
}

type FilterKey = 'all' | 'active' | 'disabled' | 'premium' | 'free' | 'new' | 'planned';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export const AdminModulesPanel: React.FC<AdminModulesPanelProps> = ({
  token,
  registry,
  studioUsers,
  canWrite,
  onRegistryUpdated,
  onNotify,
}) => {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [showAdd, setShowAdd] = useState(false);
  const [subView, setSubView] = useState<'modules' | 'verifier' | 'history' | 'health'>('modules');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [accessEditMod, setAccessEditMod] = useState<FeatureModuleItem | null>(null);

  const [newMod, setNewMod] = useState({
    key: '',
    name: '',
    description: '',
    icon: 'sparkles' as ModuleIconName,
    category: 'ai_future' as ModuleCategory,
    tier: 'premium' as ModuleTier,
    version: '0.1.0-planned',
  });

  const [manifestText, setManifestText] = useState(
    JSON.stringify(
      {
        key: 'ai_photo_editing',
        name: 'AI Photo Editing',
        version: '1.0.0',
        category: 'ai_future',
        tier: 'premium',
      },
      null,
      2
    )
  );
  const [verifyResult, setVerifyResult] = useState<{
    verified: boolean;
    isDeployedInBuild: boolean;
    issues: string[];
    note: string;
  } | null>(null);

  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const filtered = useMemo(() => {
    return registry.modules.filter((m) => {
      if (filter === 'active') return m.implemented && m.enabled;
      if (filter === 'disabled') return !m.enabled;
      if (filter === 'premium') return m.tier === 'premium';
      if (filter === 'free') return m.tier === 'free';
      if (filter === 'new') return m.isNew;
      if (filter === 'planned') return !m.implemented;
      return true;
    });
  }, [registry.modules, filter]);

  const patchModule = async (
    key: string,
    body: Record<string, unknown>,
    okMsg: string
  ) => {
    setBusyKey(key);
    try {
      const res = await fetch(`/api/admin/modules/${encodeURIComponent(key)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify('err', data.error || 'मॉड्यूल अपडेट असफल रहा।');
        return;
      }
      if (data.registry) onRegistryUpdated(data.registry);
      onNotify('ok', okMsg);
    } catch {
      onNotify('err', 'नेटवर्क त्रुटि।');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddModule = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('new');
    try {
      const res = await fetch('/api/admin/modules', {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...newMod, enabled: false }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify('err', data.error || 'मॉड्यूल नहीं जोड़ा जा सका।');
        return;
      }
      if (data.registry) onRegistryUpdated(data.registry);
      setShowAdd(false);
      setNewMod({
        key: '',
        name: '',
        description: '',
        icon: 'sparkles',
        category: 'ai_future',
        tier: 'premium',
        version: '0.1.0-planned',
      });
      onNotify('ok', 'नया फ़ीचर मॉड्यूल रजिस्ट्री में सुरक्षित रूप से जोड़ा गया।');
    } catch {
      onNotify('err', 'नेटवर्क त्रुटि।');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteModule = async (key: string) => {
    setBusyKey(key);
    try {
      const res = await fetch(`/api/admin/modules/${encodeURIComponent(key)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify('err', data.error || 'मॉड्यूल हटाया नहीं जा सका।');
        return;
      }
      if (data.registry) onRegistryUpdated(data.registry);
      onNotify('ok', 'कस्टम/रोडमैप मॉड्यूल हटाया गया।');
    } catch {
      onNotify('err', 'नेटवर्क त्रुटि।');
    } finally {
      setBusyKey(null);
    }
  };

  const handleVerifyManifest = async () => {
    setVerifyResult(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(manifestText);
    } catch {
      setVerifyResult({
        verified: false,
        isDeployedInBuild: false,
        issues: ['अमान्य JSON सिंटैक्स। कृपया सही JSON दर्ज करें।'],
        note: 'JSON पार्स नहीं हो सका।',
      });
      return;
    }
    setBusyKey('verify');
    try {
      const res = await fetch('/api/admin/modules/verify-manifest', {
        method: 'POST',
        headers,
        body: JSON.stringify({ manifest: parsed }),
      });
      const data = await res.json();
      setVerifyResult(data);
    } catch {
      onNotify('err', 'नेटवर्क त्रुटि।');
    } finally {
      setBusyKey(null);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-xs text-[#F4F1EA] focus:border-[#D6B26C] focus:outline-none';

  return (
    <div className="space-y-5">
      {/* Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
        {[
          { label: 'सक्रिय मॉड्यूल', val: registry.counts.active, cls: 'text-emerald-300' },
          { label: 'बंद (Disabled)', val: registry.counts.disabled, cls: 'text-[#9EB0CE]' },
          { label: 'प्रीमियम फ़ीचर्स', val: registry.counts.premium, cls: 'text-[#FBE6B2]' },
          { label: 'मुफ़्त फ़ीचर्स', val: registry.counts.free, cls: 'text-[#DCE2EE]' },
          { label: 'नए जोड़े गए', val: registry.counts.newlyAdded, cls: 'text-[#D6B26C]' },
          { label: 'भविष्य स्लॉट्स', val: registry.counts.plannedFuture, cls: 'text-sky-300' },
        ].map((c) => (
          <div key={c.label} className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-3.5">
            <p className="text-[11px] text-[#9EB0CE]">{c.label}</p>
            <p className={`mt-1 text-xl font-bold tabular-nums ${c.cls}`}>{c.val}</p>
          </div>
        ))}
      </div>

      {/* Sub Views */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6B26C]/15 pb-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'modules', label: 'फ़ीचर मॉड्यूल्स', icon: <Sparkles className="h-3.5 w-3.5" /> },
            { id: 'verifier', label: 'सुरक्षित Manifest जांच', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
            { id: 'history', label: `अपडेट इतिहास (${registry.history.length})`, icon: <History className="h-3.5 w-3.5" /> },
            { id: 'health', label: 'सिस्टम हेल्थ', icon: <Activity className="h-3.5 w-3.5" /> },
          ].map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setSubView(v.id as typeof subView)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                subView === v.id
                  ? 'bg-[#D6B26C] text-[#070E1D]'
                  : 'border border-[#D6B26C]/25 bg-[#101E3A] text-[#DCE2EE]'
              }`}
            >
              {v.icon}
              {v.label}
            </button>
          ))}
        </div>
        {canWrite && subView === 'modules' && (
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#D6B26C] px-3.5 py-1.5 text-xs font-bold text-[#070E1D] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            नया फ़ीचर जोड़ें
          </button>
        )}
      </div>

      {subView === 'modules' && (
        <div className="space-y-4">
          {showAdd && (
            <form
              onSubmit={handleAddModule}
              className="rounded-2xl border border-[#D6B26C]/45 bg-[#0B152B] p-5 space-y-3"
            >
              <h4 className="text-sm font-bold text-[#FBE6B2]">
                नया भविष्य फ़ीचर / मॉड्यूल रजिस्टर करें
              </h4>
              <p className="text-[11px] text-[#9EB0CE]">
                सुरक्षा व पारदर्शिता के लिए, बिना डिप्लॉय हुए कोड वाले नए मॉड्यूल &ldquo;Planned / Future&rdquo; स्थिति में सेव होते हैं और केवल कोड टेस्ट व डिप्लॉय होने के बाद ON किए जा सकते हैं।
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  value={newMod.key}
                  onChange={(e) => setNewMod({ ...newMod, key: e.target.value })}
                  placeholder="module_key (जैसे ai_retouch) *"
                  className={`${inputCls} font-mono`}
                />
                <input
                  type="text"
                  required
                  value={newMod.name}
                  onChange={(e) => setNewMod({ ...newMod, name: e.target.value })}
                  placeholder="फ़ीचर का नाम *"
                  className={inputCls}
                />
                <select
                  value={newMod.category}
                  onChange={(e) =>
                    setNewMod({ ...newMod, category: e.target.value as ModuleCategory })
                  }
                  className={inputCls}
                >
                  <option value="ai_future">AI & Future</option>
                  <option value="media">Media & Gallery</option>
                  <option value="downloads">Downloads</option>
                  <option value="business">Business & CRM</option>
                  <option value="customization">Customization</option>
                  <option value="core">Core</option>
                </select>
                <select
                  value={newMod.tier}
                  onChange={(e) => setNewMod({ ...newMod, tier: e.target.value as ModuleTier })}
                  className={inputCls}
                >
                  <option value="premium">Premium (Subscription)</option>
                  <option value="free">Free (All Users)</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  value={newMod.description}
                  onChange={(e) => setNewMod({ ...newMod, description: e.target.value })}
                  placeholder="फ़ीचर विवरण..."
                  className={`${inputCls} sm:col-span-3`}
                />
                <input
                  type="text"
                  value={newMod.version}
                  onChange={(e) => setNewMod({ ...newMod, version: e.target.value })}
                  placeholder="0.1.0-planned"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="rounded-lg border border-[#D6B26C]/25 px-3 py-1.5 text-xs text-[#DCE2EE] cursor-pointer"
                >
                  रद्द करें
                </button>
                <button
                  type="submit"
                  disabled={busyKey === 'new'}
                  className="rounded-lg bg-[#D6B26C] px-4 py-1.5 text-xs font-bold text-[#070E1D] cursor-pointer"
                >
                  रजिस्टर करें
                </button>
              </div>
            </form>
          )}

          {/* Filter Bar */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'सभी'],
                ['active', 'सक्रिय (ON)'],
                ['disabled', 'बंद (OFF)'],
                ['premium', 'प्रीमियम'],
                ['free', 'मुफ़्त'],
                ['new', 'नए'],
                ['planned', 'भविष्य स्लॉट्स (Planned)'],
              ] as Array<[FilterKey, string]>
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  filter === k
                    ? 'bg-[#D6B26C] text-[#070E1D]'
                    : 'border border-[#D6B26C]/20 bg-[#101E3A] text-[#DCE2EE]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Per-Studio Allowlist Editor */}
          {accessEditMod && (
            <div className="rounded-2xl border border-[#D6B26C] bg-[#0B152B] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[#FBE6B2]">
                  स्टूडियो एक्सेस नियंत्रण: {accessEditMod.name}
                </h4>
                <button
                  type="button"
                  onClick={() => setAccessEditMod(null)}
                  className="text-xs text-[#9EB0CE] cursor-pointer"
                >
                  बंद करें
                </button>
              </div>
              <p className="text-[11px] text-[#9EB0CE]">
                कोई स्टूडियो न चुनने पर यह फ़ीचर उसकी श्रेणी ({accessEditMod.tier.toUpperCase()}) के सभी स्टूडियो के लिए उपलब्ध रहेगा। विशिष्ट स्टूडियो चुनकर सीमित भी कर सकते हैं।
              </p>
              {studioUsers.length === 0 ? (
                <p className="text-xs text-[#9EB0CE]">अभी कोई पंजीकृत स्टूडियो नहीं है।</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {studioUsers.map((u) => {
                    const included = accessEditMod.allowedStudioIds.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          const nextIds = included
                            ? accessEditMod.allowedStudioIds.filter((id) => id !== u.id)
                            : [...accessEditMod.allowedStudioIds, u.id];
                          setAccessEditMod({ ...accessEditMod, allowedStudioIds: nextIds });
                        }}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer ${
                          included
                            ? 'border-[#D6B26C] bg-[#D6B26C]/20 text-[#FBE6B2]'
                            : 'border-[#D6B26C]/20 bg-[#101E3A] text-[#9EB0CE]'
                        }`}
                      >
                        {u.studioName}
                      </button>
                    );
                  })}
                </div>
              )}
              {canWrite && (
                <button
                  type="button"
                  onClick={() => {
                    patchModule(
                      accessEditMod.key,
                      { allowedStudioIds: accessEditMod.allowedStudioIds },
                      'स्टूडियो एक्सेस सूची सेव की गई।'
                    );
                    setAccessEditMod(null);
                  }}
                  className="rounded-lg bg-[#D6B26C] px-3.5 py-1.5 text-xs font-bold text-[#070E1D] cursor-pointer"
                >
                  एक्सेस सेव करें
                </button>
              )}
            </div>
          )}

          {/* Modules Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filtered.map((m) => (
              <div
                key={m.key}
                className="flex flex-col justify-between rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
                        <span className="text-[#9EB0CE]">{m.category}</span>
                        <span className="text-[#D6B26C]">v{m.version}</span>
                        {!m.implemented && (
                          <span className="text-sky-300">· CODE DEPLOYMENT PENDING</span>
                        )}
                      </div>
                      <h5 className="mt-1 text-sm font-bold text-[#FBE6B2]">{m.name}</h5>
                    </div>
                    <button
                      type="button"
                      disabled={!canWrite || !m.implemented || busyKey === m.key}
                      onClick={() =>
                        patchModule(
                          m.key,
                          { enabled: !m.enabled },
                          `"${m.name}" ${!m.enabled ? 'ON' : 'OFF'} किया गया।`
                        )
                      }
                      className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        m.implemented && m.enabled
                          ? 'bg-emerald-600 text-white'
                          : m.implemented
                            ? 'border border-[#D6B26C]/30 bg-[#070E1D] text-[#9EB0CE]'
                            : 'border border-sky-400/30 bg-[#070E1D] text-sky-300'
                      }`}
                      title={
                        m.implemented
                          ? 'फ़ीचर ON/OFF बदलें'
                          : 'कोड डिप्लॉय होने के बाद ही सक्रिय किया जा सकता है'
                      }
                    >
                      {!m.implemented ? (
                        <span className="inline-flex items-center gap-1">
                          <Lock className="h-3 w-3" /> Planned
                        </span>
                      ) : m.enabled ? (
                        'ON'
                      ) : (
                        'OFF'
                      )}
                    </button>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#9EB0CE]">
                    {m.description}
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#D6B26C]/10 pt-2.5 text-[11px]">
                  <span className="font-mono text-[#7B8EAD]">{m.key}</span>
                  <div className="flex items-center gap-1.5">
                    {canWrite && (
                      <>
                        <button
                          type="button"
                          disabled={busyKey === m.key}
                          onClick={() =>
                            patchModule(
                              m.key,
                              { tier: m.tier === 'premium' ? 'free' : 'premium' },
                              `"${m.name}" अब ${m.tier === 'premium' ? 'FREE' : 'PREMIUM'} है।`
                            )
                          }
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold cursor-pointer ${
                            m.tier === 'premium'
                              ? 'border-[#D6B26C]/50 text-[#FBE6B2]'
                              : 'border-emerald-400/35 text-emerald-300'
                          }`}
                        >
                          {m.tier === 'premium' && <Crown className="h-3 w-3" />}
                          {m.tier === 'premium' ? 'Premium' : 'Free'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setAccessEditMod(m)}
                          className="rounded-md border border-[#D6B26C]/25 px-2 py-0.5 text-[#DCE2EE] cursor-pointer"
                        >
                          एक्सेस {m.allowedStudioIds.length > 0 ? `(${m.allowedStudioIds.length})` : ''}
                        </button>
                        {!m.isSystem && (
                          <button
                            type="button"
                            onClick={() => handleDeleteModule(m.key)}
                            className="rounded-md border border-rose-500/30 p-1 text-rose-300 cursor-pointer"
                            title="हटाएं"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SAFE MANIFEST VERIFIER */}
      {subView === 'verifier' && (
        <div className="rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A] p-5 space-y-4">
          <div>
            <h4 className="text-sm font-bold text-[#FBE6B2]">
              सुरक्षित मॉड्यूल Manifest सत्यापन (Zero Code Execution)
            </h4>
            <p className="mt-1 text-xs text-[#9EB0CE]">
              भविष्य के अपडेट पैकेज के JSON manifest को सुरक्षित रूप से जांचें — किसी भी स्क्रिप्ट, HTML या असुरक्षित कुंजी को स्वतः अस्वीकार करता है।
            </p>
          </div>
          <textarea
            rows={8}
            value={manifestText}
            onChange={(e) => setManifestText(e.target.value)}
            className={`${inputCls} font-mono`}
          />
          <button
            type="button"
            disabled={!canWrite || busyKey === 'verify'}
            onClick={handleVerifyManifest}
            className="rounded-lg bg-[#D6B26C] px-4 py-2 text-xs font-bold text-[#070E1D] cursor-pointer"
          >
            Manifest सत्यापित करें
          </button>
          {verifyResult && (
            <div
              className={`rounded-xl border p-4 text-xs space-y-1.5 ${
                verifyResult.verified
                  ? 'border-emerald-400/40 bg-emerald-950/40 text-emerald-200'
                  : 'border-rose-400/40 bg-rose-950/40 text-rose-200'
              }`}
            >
              <p className="font-bold flex items-center gap-1.5">
                {verifyResult.verified ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <AlertTriangle className="h-4 w-4" />
                )}
                {verifyResult.note}
              </p>
              {verifyResult.issues?.map((iss, i) => (
                <p key={i}>• {iss}</p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* FEATURE UPDATE HISTORY */}
      {subView === 'history' && (
        <div className="rounded-2xl border border-[#D6B26C]/20 bg-[#101E3A] p-4 space-y-2">
          {registry.history.length === 0 ? (
            <p className="text-xs text-[#9EB0CE]">कोई इतिहास नहीं है।</p>
          ) : (
            registry.history.map((h) => (
              <div
                key={h.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[#D6B26C]/10 bg-[#0B152B] px-3.5 py-2.5 text-xs"
              >
                <div>
                  <p className="text-[#F4F1EA]">{h.summary}</p>
                  <p className="text-[10px] text-[#9EB0CE]">
                    {h.actorEmail} · {h.moduleKey} ({h.action})
                  </p>
                </div>
                <span className="text-[10px] text-[#7B8EAD] tabular-nums">
                  {new Date(h.timestamp).toLocaleString('en-IN')}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {/* SYSTEM HEALTH */}
      {subView === 'health' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4">
              <p className="text-[11px] text-[#9EB0CE]">सिस्टम स्थिति</p>
              <p className="mt-1 text-lg font-bold text-emerald-300 uppercase">
                {registry.health.status}
              </p>
            </div>
            <div className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4">
              <p className="text-[11px] text-[#9EB0CE]">वर्तमान वर्ज़न / Node</p>
              <p className="mt-1 text-sm font-bold text-[#FBE6B2] tabular-nums">
                v{registry.health.currentVersion} · {registry.health.nodeVersion}
              </p>
            </div>
            <div className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4">
              <p className="text-[11px] text-[#9EB0CE]">अपलोड्स फ़ाइलें</p>
              <p className="mt-1 text-sm font-bold text-[#F4F1EA] tabular-nums">
                {registry.health.uploadsFilesCount} फ़ाइलें ({formatBytes(registry.health.uploadsTotalBytes)})
              </p>
            </div>
            <div className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4">
              <p className="text-[11px] text-[#9EB0CE]">बैकअप स्नैपशॉट</p>
              <p className="mt-1 text-lg font-bold text-[#D6B26C] tabular-nums">
                {registry.health.backupsCount}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#D6B26C]/20 bg-[#101E3A] p-4">
            <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#D6B26C]">
              डेटा स्टोरेज व इंटीग्रेशन स्थिति
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
              {registry.health.stores.map((s) => (
                <div
                  key={s.name}
                  className="flex items-center justify-between rounded-lg border border-[#D6B26C]/15 bg-[#0B152B] px-3 py-2"
                >
                  <span className="font-mono text-[#DCE2EE]">{s.name}</span>
                  <span className="tabular-nums text-[#9EB0CE]">
                    {s.exists ? formatBytes(s.sizeBytes) : 'Pending'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
