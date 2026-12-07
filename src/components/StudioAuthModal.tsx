import React, { useState } from 'react';
import {
  X,
  Lock,
  Mail,
  User,
  Building2,
  Phone,
  MapPin,
  Eye,
  EyeOff,
  ArrowRight,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react';
import type { StudioUserPublic } from '../types/studio.ts';
import type { CustomerSupportConfig } from '../types/admin.ts';
import { buildSafeSupportLinks } from '../utils/supportLinks.ts';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

interface StudioAuthModalProps {
  initialMode?: AuthMode;
  supportConfig?: Partial<CustomerSupportConfig>;
  onClose: () => void;
  onAuthenticated: (token: string, user: StudioUserPublic) => void;
}

export const StudioAuthModal: React.FC<StudioAuthModalProps> = ({
  initialMode = 'login',
  supportConfig,
  onClose,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  // Login fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Register fields
  const [studioName, setStudioName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [mobile, setMobile] = useState('');
  const [city, setCity] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Reset password fields
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const safeSupport = buildSafeSupportLinks(supportConfig);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setInfo(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch('/api/studio/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'लॉगिन असफल रहा। कृपया ईमेल व पासवर्ड जांचें।');
        return;
      }
      if (data.token && data.user) {
        onAuthenticated(data.token, data.user);
      }
    } catch {
      setError('सर्वर से संपर्क नहीं हो सका। कृपया पुनः प्रयास करें।');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (password.length < 8) {
      setError('पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।');
      return;
    }
    if (password !== confirmPassword) {
      setError('पासवर्ड और कन्फर्म पासवर्ड मेल नहीं खाते।');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/studio/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studioName: studioName.trim(),
          ownerName: ownerName.trim(),
          email: email.trim(),
          mobile: mobile.trim(),
          city: city.trim(),
          password,
          confirmPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'पंजीकरण असफल रहा।');
        return;
      }
      if (data.token && data.user) {
        onAuthenticated(data.token, data.user);
      }
    } catch {
      setError('सर्वर से संपर्क नहीं हो सका। कृपया पुनः प्रयास करें।');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch('/api/studio/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'अनुरोध नहीं भेजा जा सका।');
        return;
      }
      setInfo(
        data.message ||
          'यदि यह ईमेल पंजीकृत है, तो पासवर्ड रीसेट अनुरोध सुरक्षित रूप से दर्ज कर लिया गया है। वन-टाइम रीसेट कोड प्राप्त करने के लिए RK Studio Admin से WhatsApp पर संपर्क करें।'
      );
    } catch {
      setError('सर्वर से संपर्क नहीं हो सका।');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (newPassword.length < 8) {
      setError('नया पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('नया पासवर्ड और कन्फर्म पासवर्ड मेल नहीं खाते।');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/studio/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          resetCode: resetCode.trim().toUpperCase(),
          newPassword,
          confirmPassword: confirmNewPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'पासवर्ड रीसेट असफल रहा।');
        return;
      }
      setPassword('');
      setResetCode('');
      setNewPassword('');
      setConfirmNewPassword('');
      setMode('login');
      setInfo('पासवर्ड सफलतापूर्वक बदल गया है! अब नए पासवर्ड से लॉगिन करें।');
    } catch {
      setError('सर्वर से संपर्क नहीं हो सका।');
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'w-full rounded-xl border border-[#D6B26C]/25 bg-[#070E1D] pl-10 pr-4 py-2.5 text-sm text-[#F4F1EA] placeholder-[#7B8EAD] focus:border-[#D6B26C] focus:outline-none transition-colors';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040914]/85 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="RK Studio Account Access"
    >
      <div className="relative w-full max-w-lg rounded-2xl border border-[#D6B26C]/35 bg-[#0B152B] shadow-2xl overflow-hidden my-auto">
        {/* Top Header */}
        <div className="flex items-start justify-between border-b border-[#D6B26C]/20 bg-[#101E3A] px-6 py-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D6B26C]">
              RK STUDIO · PARTNER PORTAL
            </p>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-[#FBE6B2]">
              {mode === 'login' && 'स्टूडियो लॉगिन'}
              {mode === 'register' && 'नया स्टूडियो पंजीकरण (मुफ़्त)'}
              {mode === 'forgot' && 'पासवर्ड भूल गए?'}
              {mode === 'reset' && 'नया पासवर्ड सेट करें'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#D6B26C]/25 p-2 text-[#DCE2EE] hover:border-[#D6B26C] hover:text-[#FBE6B2] transition-colors cursor-pointer"
            aria-label="बंद करें"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switch Tabs */}
        <div className="grid grid-cols-2 border-b border-[#D6B26C]/15 bg-[#091224]">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`py-3 text-sm font-semibold transition-colors cursor-pointer border-b-2 ${
              mode === 'login'
                ? 'border-[#D6B26C] text-[#FBE6B2] bg-[#101E3A]/60'
                : 'border-transparent text-[#9EB0CE] hover:text-[#F4F1EA]'
            }`}
          >
            लॉगिन करें
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`py-3 text-sm font-semibold transition-colors cursor-pointer border-b-2 ${
              mode === 'register'
                ? 'border-[#D6B26C] text-[#FBE6B2] bg-[#101E3A]/60'
                : 'border-transparent text-[#9EB0CE] hover:text-[#F4F1EA]'
            }`}
          >
            मुफ़्त रजिस्टर करें
          </button>
        </div>

        <div className="p-6 max-h-[75vh] overflow-y-auto">
          {error && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/50 px-3.5 py-3 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {info && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-3.5 py-3 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
              <span>{info}</span>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#DCE2EE]">
                  ईमेल पता (Email)
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#D6B26C]/70" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="studio@example.com"
                    className={inputClass}
                    autoComplete="email"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-[#DCE2EE]">
                    पासवर्ड (Password)
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-xs font-medium text-[#D6B26C] hover:text-[#FBE6B2] cursor-pointer"
                  >
                    पासवर्ड भूल गए?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#D6B26C]/70" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="अपना पासवर्ड दर्ज करें"
                    className={`${inputClass} pr-10`}
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-3 top-2.5 p-0.5 text-[#9EB0CE] hover:text-[#FBE6B2] cursor-pointer"
                    aria-label="पासवर्ड दिखाएं/छिपाएं"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D6B26C] px-5 py-3 text-sm font-bold text-[#070E1D] hover:bg-[#E5C787] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {loading ? 'लॉगिन हो रहा है...' : 'मेरे डैशबोर्ड में लॉगिन करें'}
                {!loading && <ArrowRight className="h-4 w-4" />}
              </button>

              <div className="flex items-center justify-between pt-2 text-xs text-[#9EB0CE]">
                <span>रीसेट कोड पहले से है?</span>
                <button
                  type="button"
                  onClick={() => switchMode('reset')}
                  className="font-semibold text-[#D6B26C] hover:text-[#FBE6B2] cursor-pointer"
                >
                  कोड से पासवर्ड बदलें
                </button>
              </div>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A]/70 px-3.5 py-2.5 text-xs text-[#DCE2EE] flex items-center gap-2.5">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#D6B26C]" />
                <span>
                  मुफ़्त अकाउंट में <strong className="text-[#FBE6B2]">असीमित वेडिंग प्रोजेक्ट्स</strong> बनाएं व सेव करें। प्रीमियम PDF/ZIP डाउनलोड ₹700 (7 दिन) से।
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#DCE2EE]">
                    स्टूडियो नाम *
                  </label>
                  <div className="relative">
                    <Building2 className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#D6B26C]/70" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={studioName}
                      onChange={(e) => setStudioName(e.target.value)}
                      placeholder="जैसे: Royal Films Studio"
                      className={inputClass}
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#DCE2EE]">
                    ओनर नाम (Owner Name) *
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#D6B26C]/70" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="आपका पूरा नाम"
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#DCE2EE]">
                    मोबाइल / WhatsApp नंबर *
                  </label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#D6B26C]/70" />
                    <input
                      type="tel"
                      required
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      placeholder="10-अंकीय नंबर"
                      className={inputClass}
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#DCE2EE]">
                    शहर (City)
                  </label>
                  <div className="relative">
                    <MapPin className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#D6B26C]/70" />
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="जैसे: रायपुर"
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#DCE2EE]">
                  ईमेल पता (Email) *
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#D6B26C]/70" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="studio@example.com"
                    className={inputClass}
                    autoComplete="email"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#DCE2EE]">
                    पासवर्ड (कम से कम 8 अक्षर) *
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#D6B26C]/70" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className={inputClass}
                      autoComplete="new-password"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#DCE2EE]">
                    कन्फर्म पासवर्ड *
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#D6B26C]/70" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="दोबारा दर्ज करें"
                      className={inputClass}
                      autoComplete="new-password"
                    />
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#9EB0CE] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPassword}
                  onChange={(e) => setShowPassword(e.target.checked)}
                  className="accent-[#D6B26C]"
                />
                पासवर्ड दिखाएं
              </label>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D6B26C] px-5 py-3 text-sm font-bold text-[#070E1D] hover:bg-[#E5C787] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {loading ? 'अकाउंट बन रहा है...' : 'मुफ़्त स्टूडियो अकाउंट बनाएं'}
                {!loading && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgot} className="space-y-4">
              <p className="text-xs leading-relaxed text-[#9EB0CE]">
                सुरक्षा के लिए पासवर्ड रीसेट कोड केवल सत्यापन के बाद RK Studio Admin द्वारा जारी किया जाता है। नीचे अपना पंजीकृत ईमेल सबमिट करें:
              </p>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#DCE2EE]">
                  पंजीकृत ईमेल पता
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#D6B26C]/70" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="studio@example.com"
                    className={inputClass}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D6B26C] px-5 py-3 text-sm font-bold text-[#070E1D] hover:bg-[#E5C787] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {loading ? 'अनुरोध भेजा जा रहा है...' : 'रीसेट अनुरोध भेजें'}
              </button>

              <div className="rounded-xl border border-[#D6B26C]/20 bg-[#101E3A]/60 p-3.5 space-y-2">
                <p className="text-xs text-[#DCE2EE]">
                  त्वरित वन-टाइम रीसेट कोड (15 मिनट वैध) प्राप्त करने के लिए संपर्क करें:
                </p>
                <a
                  href={`${safeSupport.whatsappHref}?text=${encodeURIComponent(
                    `नमस्ते RK Studio, मुझे अपने स्टूडियो अकाउंट (${email || 'ईमेल'}) का पासवर्ड रीसेट कोड चाहिए।`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-950/50 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/50 transition-colors"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  WhatsApp Admin (+{safeSupport.whatsappDisplay})
                </a>
              </div>

              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-[#9EB0CE] hover:text-[#F4F1EA] cursor-pointer"
                >
                  ← लॉगिन पर वापस जाएं
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('reset')}
                  className="font-semibold text-[#D6B26C] hover:text-[#FBE6B2] cursor-pointer"
                >
                  रीसेट कोड दर्ज करें →
                </button>
              </div>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={handleReset} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#DCE2EE]">
                  पंजीकृत ईमेल पता
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#D6B26C]/70" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="studio@example.com"
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#DCE2EE]">
                  वन-टाइम रीसेट कोड (Admin से प्राप्त)
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#D6B26C]/70" />
                  <input
                    type="text"
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value.toUpperCase())}
                    placeholder="जैसे: RK-XXXX-XXXX"
                    className={`${inputClass} uppercase tracking-wider font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#DCE2EE]">
                    नया पासवर्ड (8+ अक्षर)
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#D6B26C]/70" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••••"
                      className={inputClass}
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#DCE2EE]">
                    कन्फर्म नया पासवर्ड
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#D6B26C]/70" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="दोबारा दर्ज करें"
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D6B26C] px-5 py-3 text-sm font-bold text-[#070E1D] hover:bg-[#E5C787] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {loading ? 'अपडेट हो रहा है...' : 'नया पासवर्ड सेव करें'}
              </button>

              <button
                type="button"
                onClick={() => switchMode('login')}
                className="w-full text-center text-xs text-[#9EB0CE] hover:text-[#F4F1EA] cursor-pointer pt-1"
              >
                ← लॉगिन पर वापस जाएं
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
