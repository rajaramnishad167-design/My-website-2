import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type { AdminAuthStatus, AdminUserPublic } from '../../types/admin.ts';

interface AdminAuthGateProps {
  status: AdminAuthStatus | null;
  loadingStatus: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, user: AdminUserPublic) => void;
}

export const AdminAuthGate: React.FC<AdminAuthGateProps> = ({
  status,
  loadingStatus,
  onClose,
  onAuthenticated,
}) => {
  const isFirstRunSetup = Boolean(
    status && !status.initialized && !status.envControlled
  );

  const [name, setName] = useState('Super Admin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!email.trim() || !password) {
      setError('कृपया ईमेल और पासवर्ड दोनों दर्ज करें।');
      return;
    }

    if (isFirstRunSetup) {
      if (password.length < 8) {
        setError('पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।');
        return;
      }
      if (password !== confirmPassword) {
        setError('दोनों पासवर्ड एक जैसे नहीं हैं। कृपया पुनः जांचें।');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = isFirstRunSetup
        ? '/api/admin/auth/setup'
        : '/api/admin/auth/login';
      const payload = isFirstRunSetup
        ? { name: name.trim() || 'Super Admin', email: email.trim(), password }
        : { email: email.trim(), password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'लॉगिन असफल रहा।');
      }
      setPassword('');
      setConfirmPassword('');
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'सत्यापन में त्रुटि हुई।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Admin Dashboard Login"
    >
      <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-[#D6B26C]/45 bg-[#0B152B] text-[#F4F1EA] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#D6B26C]/20 bg-[#101E3A] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#D6B26C]/45 bg-[#16274B] text-[#D6B26C]">
              {isFirstRunSetup ? (
                <UserPlus className="h-4 w-4" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
            </div>
            <div>
              <h2 className="font-display text-xl font-semibold text-[#FBE6B2]">
                {isFirstRunSetup ? 'प्रथम-बार Admin सेटअप' : 'सुरक्षित Admin लॉगिन'}
              </h2>
              <p className="text-[11px] text-[#9EB0CE]">
                RK STUDIO · Backend-Protected Control Center
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="बंद करें"
            className="rounded-lg p-2 text-[#9EB0CE] hover:bg-[#16274B] hover:text-[#FBE6B2] transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          {loadingStatus ? (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-xs text-[#9EB0CE]">
              <Loader2 className="h-6 w-6 animate-spin text-[#D6B26C]" />
              <span>सुरक्षा स्थिति जांची जा रही है...</span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {isFirstRunSetup ? (
                <div className="rounded-xl border border-[#D6B26C]/35 bg-[#101E3A] p-3.5 text-xs leading-relaxed text-[#DCE2EE]">
                  पहली बार उपयोग हेतु अपना <span className="font-semibold text-[#FBE6B2]">Super Admin</span> खाता बनाएं। खाता बनते ही यह सेटअप स्वतः लॉक हो जाएगा और पासवर्ड सर्वर पर सुरक्षित हैश रूप में सेव होगा।
                </div>
              ) : (
                <p className="text-xs leading-relaxed text-[#9EB0CE]">
                  वेबसाइट सेटिंग्स, फ़ीचर्स, यूज़र, वर्ज़न हिस्ट्री और बैकअप प्रबंधित करने के लिए अपने सत्यापित Admin खाते से लॉगिन करें।
                </p>
              )}

              {isFirstRunSetup && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-setup-name"
                    className="block text-xs font-medium text-[#DCE2EE]"
                  >
                    Admin का नाम
                  </label>
                  <input
                    id="admin-setup-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="जैसे: Rajaram Nishad"
                    className="w-full rounded-lg border border-[#D6B26C]/30 bg-[#070E1D] px-3.5 py-2.5 text-sm text-[#FBE6B2] placeholder:text-[#8E7D6F] focus:border-[#D6B26C] focus:outline-none"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-email"
                  className="block text-xs font-medium text-[#DCE2EE]"
                >
                  Admin ईमेल पता
                </label>
                <input
                  id="admin-email"
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="your-admin@gmail.com"
                  className="w-full rounded-lg border border-[#D6B26C]/30 bg-[#070E1D] px-3.5 py-2.5 text-sm text-[#FBE6B2] placeholder:text-[#8E7D6F] focus:border-[#D6B26C] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-password"
                  className="block text-xs font-medium text-[#DCE2EE]"
                >
                  {isFirstRunSetup ? 'नया पासवर्ड (न्यूनतम 8 अक्षर)' : 'पासवर्ड'}
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={isFirstRunSetup ? 8 : 1}
                    autoComplete={isFirstRunSetup ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-[#D6B26C]/30 bg-[#070E1D] px-3.5 py-2.5 pr-10 text-sm text-[#FBE6B2] placeholder:text-[#8E7D6F] focus:border-[#D6B26C] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'पासवर्ड छुपाएं' : 'पासवर्ड दिखाएं'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#9EB0CE] hover:text-[#FBE6B2]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {isFirstRunSetup && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-confirm-password"
                    className="block text-xs font-medium text-[#DCE2EE]"
                  >
                    पासवर्ड की पुष्टि करें
                  </label>
                  <input
                    id="admin-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-[#D6B26C]/30 bg-[#070E1D] px-3.5 py-2.5 text-sm text-[#FBE6B2] placeholder:text-[#8E7D6F] focus:border-[#D6B26C] focus:outline-none"
                  />
                </div>
              )}

              {error && (
                <div
                  className="rounded-lg border border-red-500/45 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200"
                  role="alert"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#D6B26C] px-5 py-3 text-sm font-semibold text-[#070E1D] hover:bg-[#E5C787] disabled:opacity-60 transition-colors"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>सत्यापित हो रहा है...</span>
                  </>
                ) : isFirstRunSetup ? (
                  <>
                    <KeyRound className="h-4 w-4" />
                    <span>Super Admin सेटअप करें</span>
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4" />
                    <span>डैशबोर्ड में लॉगिन करें</span>
                  </>
                )}
              </button>

              <p className="text-[11px] text-center text-[#9E8F7E]">
                सत्र केवल अस्थायी मेमोरी में सुरक्षित रहता है · शेयर करने से पहले Settings → Secrets में ADMIN_EMAIL व ADMIN_PASSWORD भी सेट कर सकते हैं।
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
