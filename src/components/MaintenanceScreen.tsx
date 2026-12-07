import React from 'react';
import { Clock, Mail, MessageCircle, Phone, Shield, Wrench } from 'lucide-react';
import type { CustomerSupportConfig, MaintenanceConfig } from '../types/admin.ts';
import { buildSafeSupportLinks } from '../utils/supportLinks.ts';

interface MaintenanceScreenProps {
  studioName: string;
  version: string;
  maintenance: MaintenanceConfig;
  support: CustomerSupportConfig;
  onOpenAdminLogin: () => void;
}

export const MaintenanceScreen: React.FC<MaintenanceScreenProps> = ({
  studioName,
  version,
  maintenance,
  support,
  onOpenAdminLogin,
}) => {
  const links = buildSafeSupportLinks(support);

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#101E3A] via-[#0B152B] to-[#070E1D] text-[#F4F1EA] flex flex-col items-center justify-center px-6 py-16">
      <div className="w-full max-w-2xl rounded-3xl border border-[#D6B26C]/45 bg-[#101E3A]/95 p-8 sm:p-12 text-center shadow-2xl space-y-7">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-[#D6B26C]/50 bg-[#16274B] text-[#D6B26C]">
          <Wrench className="h-7 w-7" />
        </div>

        <div className="space-y-3">
          <p className="text-xs font-semibold tracking-wider text-[#D6B26C]">
            {studioName} · v{version}
          </p>
          <h1
            className="font-display text-3xl sm:text-5xl font-semibold text-[#FBE6B2]"
            style={{ textWrap: 'balance' }}
          >
            {maintenance.headline || 'वेबसाइट अपडेट चल रहा है'}
          </h1>
          <p className="mx-auto max-w-lg text-sm sm:text-base leading-relaxed text-[#DCE2EE]/85">
            {maintenance.message}
          </p>
        </div>

        {maintenance.estimatedReturn && (
          <div className="inline-flex items-center gap-2 rounded-xl border border-[#D6B26C]/35 bg-[#0B152B] px-4 py-2 text-xs font-medium text-[#FBE6B2]">
            <Clock className="h-4 w-4 text-[#D6B26C]" />
            <span>अनुमानित समय: {maintenance.estimatedReturn}</span>
          </div>
        )}

        {maintenance.showSupportLinks && (
          <div className="border-t border-[#D6B26C]/20 pt-6 space-y-4">
            <p className="text-xs font-medium text-[#9EB0CE]">
              तत्काल सहायता के लिए सीधे संपर्क करें (Customer Support)
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <a
                href={links.callHref}
                className="inline-flex items-center gap-2 rounded-lg bg-[#D6B26C] px-4 py-2.5 text-sm font-semibold text-[#101E3A] hover:bg-[#E5C787] transition-colors"
              >
                <Phone className="h-4 w-4" />
                <span>कॉल: {links.mobileDisplay}</span>
              </a>
              <a
                href={links.whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-[#D6B26C]/50 bg-[#1B3466] px-4 py-2.5 text-sm font-semibold text-[#FBE6B2] hover:bg-[#22407A] transition-colors"
              >
                <MessageCircle className="h-4 w-4 text-[#D6B26C]" />
                <span>WhatsApp</span>
              </a>
              <a
                href={links.emailHref}
                className="inline-flex items-center gap-2 rounded-lg border border-[#D6B26C]/40 bg-[#0B152B] px-4 py-2.5 text-sm font-medium text-[#FBE6B2] hover:border-[#D6B26C] transition-colors"
              >
                <Mail className="h-4 w-4 text-[#D6B26C]" />
                <span>Gmail</span>
              </a>
            </div>
          </div>
        )}

        <div className="border-t border-[#D6B26C]/15 pt-5">
          <button
            type="button"
            onClick={onOpenAdminLogin}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9EB0CE] hover:text-[#D6B26C] transition-colors"
          >
            <Shield className="h-3.5 w-3.5" />
            <span>Admin लॉगिन</span>
          </button>
        </div>
      </div>
    </div>
  );
};
