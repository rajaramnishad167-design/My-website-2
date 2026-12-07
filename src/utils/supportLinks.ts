import {
  DEFAULT_SUPPORT_CONFIG,
  type CustomerSupportConfig,
} from '../types/admin.ts';

const SAFE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface SafeSupportLinks {
  mobileDisplay: string;
  callHref: string;
  whatsappDisplay: string;
  whatsappHref: string;
  emailDisplay: string;
  emailHref: string;
  supportHours: string;
  headline: string;
  subtext: string;
}

export function buildSafeSupportLinks(
  support?: Partial<CustomerSupportConfig>
): SafeSupportLinks {
  const merged = { ...DEFAULT_SUPPORT_CONFIG, ...(support || {}) };

  const mobileDigits =
    merged.mobileDisplay.replace(/\D/g, '').slice(0, 15) || '6265730692';
  const callDigits =
    merged.callNumber.replace(/\D/g, '').slice(0, 15) || `91${mobileDigits}`;
  const whatsappDigits =
    merged.whatsappNumber.replace(/\D/g, '').slice(0, 15) || '916265730692';
  const rawEmail = (merged.email || '').trim().toLowerCase();
  const safeEmail = SAFE_EMAIL_REGEX.test(rawEmail)
    ? rawEmail
    : 'rajaramnishad167@gmail.com';

  return {
    mobileDisplay: mobileDigits,
    callHref: `tel:+${callDigits}`,
    whatsappDisplay: whatsappDigits,
    whatsappHref: `https://wa.me/${whatsappDigits}`,
    emailDisplay: safeEmail,
    emailHref: `mailto:${safeEmail}`,
    supportHours: merged.supportHours || DEFAULT_SUPPORT_CONFIG.supportHours,
    headline: merged.headline || DEFAULT_SUPPORT_CONFIG.headline,
    subtext: merged.subtext || DEFAULT_SUPPORT_CONFIG.subtext,
  };
}
