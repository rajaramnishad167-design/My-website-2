import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  PaymentGatewaySettings,
  PaymentMethodType,
  PaymentRecord,
  ProjectDownloadAccess,
  StudioSubscriptionRecord,
  SubscriptionLifecycleStatus,
  SubscriptionPlan,
  SubscriptionSummary,
} from '../src/types/studio.ts';
import type { WeddingProject } from '../src/types/wedding.ts';

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;
const EXPIRING_SOON_DAYS = 2;
const UTR_REGEX = /^[A-Z0-9]{8,30}$/;
const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,40}$/;

export const DEFAULT_SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: 'plan-7-days',
    name: '7 Days Premium Pass',
    tagline: 'शादी सप्ताह व त्वरित एल्बम डिलीवरी के लिए आदर्श',
    priceInr: 700,
    priceMonthlyInr: 700,
    durationDays: 7,
    badge: 'त्वरित पैक',
    maxProjects: 0, // 0 = UNLIMITED wedding projects
    maxStorageMb: 2048,
    allowVideos: true,
    allowPdf: true,
    allowZip: true,
    allowSocialPack: true,
    allowPremiumTemplates: true,
    allowQr: true,
    allowCustomBranding: true,
    highlights: [
      '7 दिनों के लिए सभी प्रीमियम फ़ीचर्स सक्रिय',
      'संपूर्ण वेडिंग एल्बम PDF डाउनलोड',
      'सभी हाई-रेज़ोल्यूशन फ़ोटो ZIP डाउनलोड',
      'सोशल मीडिया रीसाइज़्ड पैक (Post/Story/Share)',
      'प्रिंट-रेडी Royal QR शेयर कार्ड डाउनलोड',
      'असीमित वेडिंग प्रोजेक्ट्स व ग्राहक प्रोफ़ाइल',
    ],
    active: true,
    isDefault: true,
    updatedAt: '2026-12-07T00:00:00.000Z',
  },
  {
    id: 'plan-1-month',
    name: '1 Month Premium Pass',
    tagline: 'पेशेवर स्टूडियो व पूर्ण वेडिंग सीज़न के लिए सर्वश्रेष्ठ',
    priceInr: 1500,
    priceMonthlyInr: 1500,
    durationDays: 30,
    badge: 'सबसे लोकप्रिय',
    maxProjects: 0, // 0 = UNLIMITED wedding projects
    maxStorageMb: 6144,
    allowVideos: true,
    allowPdf: true,
    allowZip: true,
    allowSocialPack: true,
    allowPremiumTemplates: true,
    allowQr: true,
    allowCustomBranding: true,
    highlights: [
      '30 दिनों के लिए सभी प्रीमियम फ़ीचर्स सक्रिय',
      'संपूर्ण वेडिंग एल्बम PDF डाउनलोड (बिना सीमा)',
      'सभी हाई-रेज़ोल्यूशन फ़ोटो ZIP डाउनलोड',
      'प्रीमियम एल्बम टेम्पलेट्स व कस्टम स्टूडियो ब्रांडिंग',
      'एडवांस्ड QR कोड शेयर कार्ड और सोशल पैक',
      '6 GB सुरक्षित फ़ोटो व वीडियो स्टोरेज + असीमित प्रोजेक्ट्स',
    ],
    active: true,
    isDefault: false,
    updatedAt: '2026-12-07T00:00:00.000Z',
  },
];

interface PlansStore {
  schemaVersion: number;
  plans: SubscriptionPlan[];
}

interface SubscriptionsStore {
  schemaVersion: number;
  records: StudioSubscriptionRecord[];
}

interface PaymentsStore {
  schemaVersion: number;
  settings: {
    upiId: string;
    upiDisplayName: string;
    paymentInstructions: string;
    supportWhatsapp: string;
    razorpayEnabled?: boolean;
    razorpayAutoFallbackToUpi?: boolean;
    updatedAt: string;
  };
  payments: PaymentRecord[];
}

export interface ModulePolicyLookup {
  (key: string, defaultPremium: boolean): {
    enabled: boolean;
    isPremium: boolean;
    allowedStudioIds: string[];
  };
}

function atomicWriteJson(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function cleanStr(val: unknown, maxLen = 160): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[<>]/g, '').trim().slice(0, maxLen);
}

function normalizePlan(raw: Partial<SubscriptionPlan>): SubscriptionPlan {
  const price = Math.max(
    0,
    Math.round(Number(raw.priceInr ?? raw.priceMonthlyInr ?? 700) || 0)
  );
  const days = Math.max(1, Math.min(3650, Math.round(Number(raw.durationDays) || 30)));
  return {
    id: String(raw.id || `plan-${crypto.randomBytes(3).toString('hex')}`),
    name: String(raw.name || 'Premium Pass'),
    tagline: String(raw.tagline || ''),
    priceInr: price,
    priceMonthlyInr: price,
    durationDays: days,
    badge: raw.badge ? String(raw.badge) : undefined,
    maxProjects: Math.max(0, Math.round(Number(raw.maxProjects ?? 0) || 0)),
    maxStorageMb: Math.max(100, Math.round(Number(raw.maxStorageMb ?? 2048) || 2048)),
    allowVideos: raw.allowVideos !== false,
    allowPdf: raw.allowPdf !== false,
    allowZip: raw.allowZip !== false,
    allowSocialPack: raw.allowSocialPack !== false,
    allowPremiumTemplates: raw.allowPremiumTemplates !== false,
    allowQr: raw.allowQr !== false,
    allowCustomBranding: raw.allowCustomBranding !== false,
    highlights: Array.isArray(raw.highlights)
      ? raw.highlights.map((h) => String(h).trim()).filter(Boolean).slice(0, 8)
      : [],
    active: raw.active !== false,
    isDefault: Boolean(raw.isDefault),
    updatedAt: String(raw.updatedAt || new Date().toISOString()),
  };
}

export function createSubscriptionService(
  dataDir: string,
  getModulePolicy?: ModulePolicyLookup
) {
  const plansFile = path.join(dataDir, 'subscription-plans.json');
  const subsFile = path.join(dataDir, 'subscriptions.json');
  const paymentsFile = path.join(dataDir, 'payments.json');

  function ensurePlansStore(): PlansStore {
    if (!fs.existsSync(plansFile)) {
      const seeded: PlansStore = {
        schemaVersion: 2,
        plans: structuredClone(DEFAULT_SUBSCRIPTION_PLANS),
      };
      atomicWriteJson(plansFile, seeded);
      return seeded;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(plansFile, 'utf8')) as PlansStore;
      if (parsed && Array.isArray(parsed.plans) && parsed.plans.length > 0) {
        // Auto-upgrade legacy v1 seed if untouched (starter/royal-pro/signature -> exact ₹700 7d & ₹1500 30d)
        if (
          parsed.schemaVersion === 1 &&
          parsed.plans.some((p) => p.id === 'starter') &&
          !parsed.plans.some((p) => p.id === 'plan-7-days')
        ) {
          const upgraded: PlansStore = {
            schemaVersion: 2,
            plans: structuredClone(DEFAULT_SUBSCRIPTION_PLANS),
          };
          atomicWriteJson(plansFile, upgraded);
          return upgraded;
        }
        return {
          schemaVersion: parsed.schemaVersion || 2,
          plans: parsed.plans.map(normalizePlan),
        };
      }
    } catch {
      // fall through
    }
    const fallback: PlansStore = {
      schemaVersion: 2,
      plans: structuredClone(DEFAULT_SUBSCRIPTION_PLANS),
    };
    atomicWriteJson(plansFile, fallback);
    return fallback;
  }

  function savePlansStore(store: PlansStore): void {
    atomicWriteJson(plansFile, {
      schemaVersion: 2,
      plans: store.plans.map(normalizePlan),
    });
  }

  function ensureSubsStore(): SubscriptionsStore {
    if (!fs.existsSync(subsFile)) {
      const init: SubscriptionsStore = { schemaVersion: 1, records: [] };
      atomicWriteJson(subsFile, init);
      return init;
    }
    try {
      const parsed = JSON.parse(
        fs.readFileSync(subsFile, 'utf8')
      ) as SubscriptionsStore;
      if (parsed && Array.isArray(parsed.records)) return parsed;
    } catch {
      // fall through
    }
    return { schemaVersion: 1, records: [] };
  }

  function saveSubsStore(store: SubscriptionsStore): void {
    atomicWriteJson(subsFile, store);
  }

  function ensurePaymentsStore(): PaymentsStore {
    if (!fs.existsSync(paymentsFile)) {
      const init: PaymentsStore = {
        schemaVersion: 1,
        settings: {
          upiId: (process.env.STUDIO_UPI_ID || '').trim() || '6265730692@ybl',
          upiDisplayName: (process.env.STUDIO_UPI_NAME || '').trim() || 'RK Studio',
          paymentInstructions:
            'ऊपर दिए UPI QR कोड को स्कैन करें या UPI ऐप से सटीक राशि भेजें, फिर 12-अंकीय UTR / Transaction Reference नंबर दर्ज करें। सत्यापन के तुरंत बाद प्रीमियम प्लान सक्रिय हो जाएगा।',
          supportWhatsapp: '916265730692',
          updatedAt: new Date().toISOString(),
        },
        payments: [],
      };
      atomicWriteJson(paymentsFile, init);
      return init;
    }
    try {
      const parsed = JSON.parse(
        fs.readFileSync(paymentsFile, 'utf8')
      ) as PaymentsStore;
      if (parsed && Array.isArray(parsed.payments) && parsed.settings) {
        return parsed;
      }
    } catch {
      // fall through
    }
    return {
      schemaVersion: 1,
      settings: {
        upiId: (process.env.STUDIO_UPI_ID || '').trim() || '6265730692@ybl',
        upiDisplayName: (process.env.STUDIO_UPI_NAME || '').trim() || 'RK Studio',
        paymentInstructions:
          'UPI QR स्कैन कर भुगतान करें और UTR नंबर सबमिट करें।',
        supportWhatsapp: '916265730692',
        razorpayEnabled: false,
        razorpayAutoFallbackToUpi: true,
        updatedAt: new Date().toISOString(),
      },
      payments: [],
    };
  }

  function savePaymentsStore(store: PaymentsStore): void {
    atomicWriteJson(paymentsFile, store);
  }

  function maskPublicKeyId(raw: string): string {
    if (!raw) return '';
    if (raw.length <= 12) return `${raw.slice(0, 4)}••••`;
    return `${raw.slice(0, 9)}••••${raw.slice(-4)}`;
  }

  function detectRazorpayMode(keyId: string, configured: boolean): 'live' | 'test' | 'unconfigured' {
    if (!configured) return 'unconfigured';
    if (keyId.startsWith('rzp_live_')) return 'live';
    if (keyId.startsWith('rzp_test_')) return 'test';
    return 'test';
  }

  function getPaymentGatewaySettings(): PaymentGatewaySettings {
    const store = ensurePaymentsStore();
    const envUpi = (process.env.STUDIO_UPI_ID || '').trim();
    const envName = (process.env.STUDIO_UPI_NAME || '').trim();
    const rzpKey = (process.env.RAZORPAY_KEY_ID || '').trim();
    const rzpSecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
    const razorpayConfigured = Boolean(rzpKey && rzpSecret);
    const razorpayEnabled = Boolean(store.settings.razorpayEnabled) && razorpayConfigured;
    const razorpayReady = razorpayConfigured && razorpayEnabled;
    const razorpayAutoFallbackToUpi =
      store.settings.razorpayAutoFallbackToUpi !== false;

    return {
      upiId: envUpi || store.settings.upiId || '6265730692@ybl',
      upiDisplayName: envName || store.settings.upiDisplayName || 'RK Studio',
      paymentInstructions: store.settings.paymentInstructions,
      supportWhatsapp: store.settings.supportWhatsapp || '916265730692',
      razorpayConfigured,
      razorpayEnabled,
      razorpayReady,
      razorpayKeyIdPresent: Boolean(rzpKey),
      razorpayKeySecretPresent: Boolean(rzpSecret),
      razorpayKeyIdMasked: maskPublicKeyId(rzpKey),
      razorpayMode: detectRazorpayMode(rzpKey, razorpayConfigured),
      razorpayAutoFallbackToUpi,
      razorpayKeyId: razorpayReady ? rzpKey : '',
      updatedAt: store.settings.updatedAt,
    };
  }

  function updatePaymentGatewaySettings(input: {
    upiId?: unknown;
    upiDisplayName?: unknown;
    paymentInstructions?: unknown;
    supportWhatsapp?: unknown;
    razorpayEnabled?: unknown;
    razorpayAutoFallbackToUpi?: unknown;
  }): PaymentGatewaySettings {
    const store = ensurePaymentsStore();
    if (typeof input.upiId === 'string' && input.upiId.trim()) {
      const candidate = input.upiId.trim();
      if (!UPI_ID_REGEX.test(candidate)) {
        throw new Error('कृपया मान्य UPI ID दर्ज करें (जैसे 6265730692@ybl)।');
      }
      store.settings.upiId = candidate;
    }
    if (typeof input.upiDisplayName === 'string' && input.upiDisplayName.trim()) {
      store.settings.upiDisplayName = cleanStr(input.upiDisplayName, 80);
    }
    if (typeof input.paymentInstructions === 'string') {
      store.settings.paymentInstructions = cleanStr(input.paymentInstructions, 360);
    }
    if (typeof input.supportWhatsapp === 'string') {
      const digits = input.supportWhatsapp.replace(/\D/g, '').slice(0, 15);
      if (digits.length >= 10) {
        store.settings.supportWhatsapp = digits.length === 10 ? `91${digits}` : digits;
      }
    }
    if (typeof input.razorpayEnabled === 'boolean') {
      if (input.razorpayEnabled) {
        const rzpKey = (process.env.RAZORPAY_KEY_ID || '').trim();
        const rzpSecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
        if (!rzpKey || !rzpSecret) {
          throw new Error(
            'Razorpay चालू करने से पहले Settings → Secrets में RAZORPAY_KEY_ID और RAZORPAY_KEY_SECRET जोड़ें।'
          );
        }
      }
      store.settings.razorpayEnabled = input.razorpayEnabled;
    }
    if (typeof input.razorpayAutoFallbackToUpi === 'boolean') {
      store.settings.razorpayAutoFallbackToUpi = input.razorpayAutoFallbackToUpi;
    }
    store.settings.updatedAt = new Date().toISOString();
    savePaymentsStore(store);
    return getPaymentGatewaySettings();
  }

  async function testRazorpayConnection(): Promise<{
    ok: boolean;
    mode: 'live' | 'test' | 'unconfigured';
    message: string;
  }> {
    const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
    const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
    if (!keyId || !keySecret) {
      return {
        ok: false,
        mode: 'unconfigured',
        message:
          'Settings → Secrets में RAZORPAY_KEY_ID और RAZORPAY_KEY_SECRET अभी सेट नहीं हैं। पब्लिक करने के बाद दोनों जोड़कर दोबारा जांचें।',
      };
    }

    const mode = detectRazorpayMode(keyId, true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const res = await fetch('https://api.razorpay.com/v1/orders?count=1', {
        method: 'GET',
        headers: {
          Authorization: `Basic ${authHeader}`,
        },
        signal: controller.signal,
      });
      if (res.ok) {
        return {
          ok: true,
          mode,
          message: `Razorpay कनेक्शन सफल! (${mode === 'live' ? 'Live Mode' : 'Test Mode'}) — अब आप नीचे से इसे Active कर सकते हैं।`,
        };
      }
      if (res.status === 401) {
        return {
          ok: false,
          mode,
          message:
            'Razorpay ने Keys अस्वीकार कीं (401)। कृपया Settings → Secrets में RAZORPAY_KEY_ID और RAZORPAY_KEY_SECRET सही-सही जांचें।',
        };
      }
      return {
        ok: false,
        mode,
        message: `Razorpay API से त्रुटि मिली (Status ${res.status})। कृपया थोड़ी देर बाद पुनः प्रयास करें।`,
      };
    } catch {
      return {
        ok: false,
        mode,
        message: 'Razorpay सर्वर से संपर्क नहीं हो सका (नेटवर्क/टाइमआउट)।',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  function buildUpiDeepLink(params: {
    upiId: string;
    upiName: string;
    amountInr: number;
    orderId: string;
    planName: string;
  }): string {
    const note = `${params.orderId} ${params.planName}`.slice(0, 60);
    const qs = new URLSearchParams({
      pa: params.upiId,
      pn: params.upiName,
      am: String(params.amountInr),
      cu: 'INR',
      tn: note,
      tr: params.orderId,
    });
    return `upi://pay?${qs.toString()}`;
  }

  /**
   * Automatically sweeps expired active subscriptions without touching
   * any user account, wedding project, photo, video, or customer data.
   */
  function sweepExpiredSubscriptions(): SubscriptionsStore {
    const store = ensureSubsStore();
    const now = Date.now();
    let dirty = false;
    for (const rec of store.records) {
      if (rec.status === 'active' && new Date(rec.expiryDate).getTime() <= now) {
        rec.status = 'expired';
        rec.updatedAt = new Date().toISOString();
        dirty = true;
      }
    }
    if (dirty) saveSubsStore(store);
    return store;
  }

  function summarizeRecord(rec: StudioSubscriptionRecord | null): SubscriptionSummary {
    if (!rec) {
      return {
        status: 'free',
        isPremiumActive: false,
        planId: null,
        planName: 'Free Studio Account',
        priceInr: 0,
        durationDays: 0,
        startDate: null,
        expiryDate: null,
        remainingDays: 0,
        remainingHours: 0,
        expiryWarning: null,
        recordId: null,
        note: 'असीमित वेडिंग प्रोजेक्ट्स मुफ़्त बनाएं व सेव करें। प्रीमियम PDF/ZIP डाउनलोड के लिए प्लान लें।',
      };
    }

    const now = Date.now();
    const expMs = new Date(rec.expiryDate).getTime();
    const diffMs = Math.max(0, expMs - now);
    const remainingHours = Math.ceil(diffMs / MS_PER_HOUR);
    const remainingDays = Math.ceil(diffMs / MS_PER_DAY);

    if (rec.status === 'suspended') {
      return {
        status: 'suspended',
        isPremiumActive: false,
        planId: rec.planId,
        planName: rec.planName,
        priceInr: rec.priceInr,
        durationDays: rec.durationDays,
        startDate: rec.startDate,
        expiryDate: rec.expiryDate,
        remainingDays: 0,
        remainingHours: 0,
        expiryWarning:
          'आपका प्रीमियम सब्सक्रिप्शन Admin द्वारा अस्थायी रूप से रोका (Suspended) गया है। आपका पूरा डेटा सुरक्षित है।',
        recordId: rec.id,
        note: rec.note,
      };
    }

    if (rec.status === 'expired' || expMs <= now) {
      return {
        status: 'expired',
        isPremiumActive: false,
        planId: rec.planId,
        planName: rec.planName,
        priceInr: rec.priceInr,
        durationDays: rec.durationDays,
        startDate: rec.startDate,
        expiryDate: rec.expiryDate,
        remainingDays: 0,
        remainingHours: 0,
        expiryWarning:
          'आपका सब्सक्रिप्शन समाप्त हो चुका है। आपके सभी प्रोजेक्ट्स और फ़ोटो पूरी तरह सुरक्षित हैं — प्रीमियम डाउनलोड फिर से चालू करने के लिए रिन्यू करें।',
        recordId: rec.id,
        note: rec.note,
      };
    }

    const lifecycle: SubscriptionLifecycleStatus =
      remainingDays <= EXPIRING_SOON_DAYS ? 'expiring_soon' : 'active';

    return {
      status: lifecycle,
      isPremiumActive: true,
      planId: rec.planId,
      planName: rec.planName,
      priceInr: rec.priceInr,
      durationDays: rec.durationDays,
      startDate: rec.startDate,
      expiryDate: rec.expiryDate,
      remainingDays,
      remainingHours,
      expiryWarning:
        lifecycle === 'expiring_soon'
          ? `ध्यान दें: आपका "${rec.planName}" केवल ${remainingDays} दिन (${remainingHours} घंटे) में समाप्त होने वाला है। समय पर रिन्यू करें।`
          : null,
      recordId: rec.id,
      note: rec.note,
    };
  }

  function getLatestUserRecord(
    userId: string,
    store?: SubscriptionsStore
  ): StudioSubscriptionRecord | null {
    const s = store || sweepExpiredSubscriptions();
    const matches = s.records
      .filter((r) => r.userId === userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    // Prefer an active record if present
    return matches.find((r) => r.status === 'active') || matches[0] || null;
  }

  function getUserSubscriptionSummary(userId: string): SubscriptionSummary {
    const rec = getLatestUserRecord(userId);
    return summarizeRecord(rec);
  }

  /**
   * Activates or extends a user's subscription. If the user already has an active
   * non-expired subscription, new validity days stack on top of the current expiry date!
   */
  function activateOrExtendSubscription(params: {
    userId: string;
    planId: string;
    planName: string;
    priceInr: number;
    durationDays: number;
    activatedBy: string;
    paymentId?: string | null;
    note?: string;
    mode?: 'activate' | 'extend';
  }): StudioSubscriptionRecord {
    const store = sweepExpiredSubscriptions();
    const now = Date.now();
    const existingActive = store.records.find(
      (r) => r.userId === params.userId && r.status === 'active'
    );

    const addMs = Math.max(1, Math.round(params.durationDays)) * MS_PER_DAY;
    const nowIso = new Date(now).toISOString();

    if (existingActive && new Date(existingActive.expiryDate).getTime() > now) {
      const currentExpMs = new Date(existingActive.expiryDate).getTime();
      existingActive.expiryDate = new Date(currentExpMs + addMs).toISOString();
      existingActive.durationDays += Math.max(1, Math.round(params.durationDays));
      if (params.mode !== 'extend') {
        existingActive.planId = params.planId;
        existingActive.planName = params.planName;
        existingActive.priceInr = params.priceInr;
      }
      existingActive.activatedBy = params.activatedBy;
      if (params.paymentId) existingActive.paymentId = params.paymentId;
      existingActive.note = params.note || existingActive.note;
      existingActive.updatedAt = nowIso;
      saveSubsStore(store);
      return existingActive;
    }

    const startDate = nowIso;
    const expiryDate = new Date(now + addMs).toISOString();
    const rec: StudioSubscriptionRecord = {
      id: `sub_${crypto.randomBytes(6).toString('hex')}`,
      userId: params.userId,
      planId: params.planId,
      planName: params.planName,
      priceInr: params.priceInr,
      durationDays: Math.max(1, Math.round(params.durationDays)),
      status: 'active',
      startDate,
      expiryDate,
      activatedBy: params.activatedBy,
      paymentId: params.paymentId || null,
      note: params.note || 'प्रीमियम सब्सक्रिप्शन सक्रिय',
      updatedAt: nowIso,
    };
    store.records.unshift(rec);
    saveSubsStore(store);
    return rec;
  }

  function suspendUserSubscription(
    userId: string,
    actorEmail: string,
    note?: string
  ): StudioSubscriptionRecord | null {
    const store = sweepExpiredSubscriptions();
    const rec = getLatestUserRecord(userId, store);
    if (!rec) return null;
    rec.status = 'suspended';
    rec.activatedBy = actorEmail;
    rec.note = note || 'Admin द्वारा निलंबित (Suspended)';
    rec.updatedAt = new Date().toISOString();
    saveSubsStore(store);
    return rec;
  }

  function generateReceiptNumber(payments: PaymentRecord[]): string {
    const year = new Date().getFullYear();
    const seq = String(
      payments.filter((p) => p.receiptNumber).length + 1001
    );
    return `RKRCP-${year}-${seq}`;
  }

  async function createPaymentOrder(params: {
    userId: string;
    studioName: string;
    ownerName: string;
    userEmail: string;
    userMobile: string;
    planId: string;
    method: PaymentMethodType;
  }): Promise<{
    payment: PaymentRecord;
    upiDeepLink: string;
    gatewayConfig: PaymentGatewaySettings;
  }> {
    const plans = ensurePlansStore().plans;
    const plan = plans.find((p) => p.id === params.planId && p.active);
    if (!plan) {
      throw new Error('चयनित सब्सक्रिप्शन प्लान उपलब्ध नहीं है।');
    }

    const gw = getPaymentGatewaySettings();
    const orderId = `RKORD-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    let gatewayOrderId: string | null = null;
    if (params.method === 'razorpay') {
      const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
      const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
      if (!keyId || !keySecret) {
        throw new Error(
          'ऑनलाइन पेमेंट गेटवे (Razorpay) अभी सर्वर Secrets में कॉन्फ़िगर नहीं है। कृपया UPI या QR Code से भुगतान करें।'
        );
      }
      if (!gw.razorpayEnabled) {
        throw new Error(
          'Razorpay ऑनलाइन गेटवे अभी Admin द्वारा निष्क्रिय (OFF) रखा गया है। कृपया UPI या QR Code से भुगतान करें।'
        );
      }
      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Math.round(plan.priceInr * 100), // paise
          currency: 'INR',
          receipt: orderId,
          notes: {
            userId: params.userId,
            planId: plan.id,
            studioName: params.studioName,
          },
        }),
      });
      if (!rzpRes.ok) {
        throw new Error('पेमेंट गेटवे ऑर्डर बनाने में समस्या आई। कृपया UPI/QR विकल्प उपयोग करें।');
      }
      const rzpData = (await rzpRes.json()) as { id?: string };
      if (!rzpData.id) {
        throw new Error('पेमेंट गेटवे से अमान्य प्रतिक्रिया मिली।');
      }
      gatewayOrderId = rzpData.id;
    }

    const store = ensurePaymentsStore();
    const record: PaymentRecord = {
      id: `pay_${crypto.randomBytes(6).toString('hex')}`,
      orderId,
      receiptNumber: null,
      userId: params.userId,
      studioName: params.studioName,
      ownerName: params.ownerName,
      userEmail: params.userEmail,
      userMobile: params.userMobile,
      planId: plan.id,
      planName: plan.name,
      amountInr: plan.priceInr,
      durationDays: plan.durationDays,
      method: params.method,
      status: 'initiated',
      utrNumber: '',
      payerUpiId: '',
      gatewayOrderId,
      gatewayPaymentId: null,
      adminNote: '',
      createdAt: new Date().toISOString(),
      submittedAt: null,
      verifiedAt: null,
      verifiedBy: null,
      subscriptionStartDate: null,
      subscriptionExpiryDate: null,
    };

    store.payments.unshift(record);
    savePaymentsStore(store);

    const upiDeepLink = buildUpiDeepLink({
      upiId: gw.upiId,
      upiName: gw.upiDisplayName,
      amountInr: plan.priceInr,
      orderId,
      planName: plan.name,
    });

    return { payment: record, upiDeepLink, gatewayConfig: gw };
  }

  /**
   * Prevents fake payment confirmations:
   * - Validates UTR format (8-30 alphanumeric chars)
   * - Blocks duplicate UTR reuse across ALL payments
   * - Marks payment as 'pending_verification' (NEVER auto-activates without Admin or cryptographic gateway check!)
   */
  function submitUpiPaymentProof(params: {
    userId: string;
    orderId: string;
    utrNumber: string;
    payerUpiId?: string;
    method?: 'upi' | 'qr';
  }): PaymentRecord {
    const store = ensurePaymentsStore();
    const payment = store.payments.find(
      (p) => p.orderId === params.orderId && p.userId === params.userId
    );
    if (!payment) {
      throw new Error('ऑर्डर रिकॉर्ड नहीं मिला। कृपया नया ऑर्डर बनाएं।');
    }
    if (payment.status === 'verified') {
      throw new Error('यह भुगतान पहले ही सत्यापित हो चुका है।');
    }

    const cleanedUtr = params.utrNumber.replace(/\s+/g, '').toUpperCase();
    if (!UTR_REGEX.test(cleanedUtr)) {
      throw new Error(
        'कृपया मान्य UTR / Transaction Reference नंबर दर्ज करें (8 से 30 अक्षर/अंक, बिना चिह्न के)।'
      );
    }

    // Prevent replay/duplicate UTR attack across any order
    const duplicate = store.payments.find(
      (p) =>
        p.id !== payment.id &&
        p.status !== 'rejected' &&
        p.utrNumber &&
        p.utrNumber.toUpperCase() === cleanedUtr
    );
    if (duplicate) {
      throw new Error(
        'यह UTR / Transaction नंबर पहले से किसी अन्य भुगतान में उपयोग किया जा चुका है।'
      );
    }

    const payerUpi = cleanStr(params.payerUpiId || '', 80);
    if (payerUpi && !UPI_ID_REGEX.test(payerUpi)) {
      throw new Error('कृपया मान्य Payer UPI ID दर्ज करें या खाली छोड़ें।');
    }

    payment.utrNumber = cleanedUtr;
    payment.payerUpiId = payerUpi;
    if (params.method === 'upi' || params.method === 'qr') {
      payment.method = params.method;
    }
    payment.status = 'pending_verification';
    payment.submittedAt = new Date().toISOString();
    payment.adminNote = '';
    savePaymentsStore(store);

    return payment;
  }

  /**
   * Cryptographically verifies Razorpay HMAC-SHA256 payment signature on the backend.
   */
  function verifyRazorpayPayment(params: {
    userId: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }): { payment: PaymentRecord; subscription: StudioSubscriptionRecord } {
    const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
    if (!keySecret) {
      throw new Error('Razorpay गेटवे सर्वर पर कॉन्फ़िगर नहीं है।');
    }

    const store = ensurePaymentsStore();
    const payment = store.payments.find(
      (p) =>
        p.userId === params.userId && p.gatewayOrderId === params.razorpayOrderId
    );
    if (!payment) {
      throw new Error('पेमेंट ऑर्डर नहीं मिला।');
    }
    if (payment.status === 'verified') {
      const existing = getLatestUserRecord(params.userId)!;
      return { payment, subscription: existing };
    }

    const expectedSig = crypto
      .createHmac('sha256', keySecret)
      .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
      .digest('hex');

    const a = Buffer.from(expectedSig, 'hex');
    const b = Buffer.from(params.razorpaySignature.trim(), 'hex');
    if (a.length !== b.length || a.length === 0 || !crypto.timingSafeEqual(a, b)) {
      throw new Error('पेमेंट सिग्नेचर सत्यापन असफल रहा (अमान्य भुगतान)।');
    }

    const sub = activateOrExtendSubscription({
      userId: payment.userId,
      planId: payment.planId,
      planName: payment.planName,
      priceInr: payment.amountInr,
      durationDays: payment.durationDays,
      activatedBy: 'razorpay_hmac_verified',
      paymentId: payment.id,
      note: `Razorpay Verified (${params.razorpayPaymentId})`,
    });

    payment.status = 'verified';
    payment.gatewayPaymentId = params.razorpayPaymentId;
    payment.utrNumber = params.razorpayPaymentId;
    payment.receiptNumber = generateReceiptNumber(store.payments);
    payment.verifiedAt = new Date().toISOString();
    payment.verifiedBy = 'razorpay_gateway';
    payment.subscriptionStartDate = sub.startDate;
    payment.subscriptionExpiryDate = sub.expiryDate;
    savePaymentsStore(store);

    return { payment, subscription: sub };
  }

  /**
   * Admin verifies (approves) or rejects a submitted UPI/QR payment securely on the server.
   */
  function adminReviewPayment(params: {
    paymentId: string;
    decision: 'approve' | 'reject';
    adminEmail: string;
    adminNote?: string;
  }): { payment: PaymentRecord; subscription: StudioSubscriptionRecord | null } {
    const store = ensurePaymentsStore();
    const payment = store.payments.find((p) => p.id === params.paymentId);
    if (!payment) {
      throw new Error('भुगतान रिकॉर्ड नहीं मिला।');
    }
    if (payment.status === 'verified') {
      throw new Error('यह भुगतान पहले ही सत्यापित किया जा चुका है।');
    }

    const note = cleanStr(params.adminNote || '', 220);
    if (params.decision === 'reject') {
      payment.status = 'rejected';
      payment.adminNote = note || 'UTR सत्यापन मेल नहीं खाया — अस्वीकृत।';
      payment.verifiedAt = new Date().toISOString();
      payment.verifiedBy = params.adminEmail;
      savePaymentsStore(store);
      return { payment, subscription: null };
    }

    const sub = activateOrExtendSubscription({
      userId: payment.userId,
      planId: payment.planId,
      planName: payment.planName,
      priceInr: payment.amountInr,
      durationDays: payment.durationDays,
      activatedBy: params.adminEmail,
      paymentId: payment.id,
      note: note || `UPI/QR सत्यापित (UTR: ${payment.utrNumber || 'Manual'})`,
    });

    payment.status = 'verified';
    payment.receiptNumber = generateReceiptNumber(store.payments);
    payment.adminNote = note || 'भुगतान सत्यापित एवं प्लान सक्रिय।';
    payment.verifiedAt = new Date().toISOString();
    payment.verifiedBy = params.adminEmail;
    payment.subscriptionStartDate = sub.startDate;
    payment.subscriptionExpiryDate = sub.expiryDate;
    savePaymentsStore(store);

    return { payment, subscription: sub };
  }

  function recordAdminManualPayment(params: {
    userId: string;
    studioName: string;
    ownerName: string;
    userEmail: string;
    userMobile: string;
    plan: SubscriptionPlan;
    durationDays: number;
    amountInr: number;
    adminEmail: string;
    note: string;
    sub: StudioSubscriptionRecord;
  }): PaymentRecord {
    const store = ensurePaymentsStore();
    const now = new Date().toISOString();
    const rec: PaymentRecord = {
      id: `pay_${crypto.randomBytes(6).toString('hex')}`,
      orderId: `RKMAN-${Date.now().toString(36).toUpperCase()}`,
      receiptNumber: generateReceiptNumber(store.payments),
      userId: params.userId,
      studioName: params.studioName,
      ownerName: params.ownerName,
      userEmail: params.userEmail,
      userMobile: params.userMobile,
      planId: params.plan.id,
      planName: params.plan.name,
      amountInr: Math.max(0, Math.round(params.amountInr)),
      durationDays: params.durationDays,
      method: 'admin_manual',
      status: 'verified',
      utrNumber: 'ADMIN-ACTIVATED',
      payerUpiId: '',
      gatewayOrderId: null,
      gatewayPaymentId: null,
      adminNote: params.note,
      createdAt: now,
      submittedAt: now,
      verifiedAt: now,
      verifiedBy: params.adminEmail,
      subscriptionStartDate: params.sub.startDate,
      subscriptionExpiryDate: params.sub.expiryDate,
    };
    store.payments.unshift(rec);
    savePaymentsStore(store);
    return rec;
  }

  function getUserPayments(userId: string): PaymentRecord[] {
    return ensurePaymentsStore()
      .payments.filter((p) => p.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  function getAllPayments(): PaymentRecord[] {
    return ensurePaymentsStore().payments.sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }

  function getUserStorageLimitMb(userId: string): number {
    const summary = getUserSubscriptionSummary(userId);
    const plans = ensurePlansStore().plans;
    if (summary.isPremiumActive && summary.planId) {
      const p = plans.find((pl) => pl.id === summary.planId);
      if (p) return p.maxStorageMb;
    }
    // Generous free tier storage so free users can build & save unlimited wedding projects
    return 1024; // 1 GB free editing storage
  }

  function checkPolicy(
    moduleKey: string,
    defaultPremium: boolean,
    ownerId: string | undefined,
    isPremiumActive: boolean,
    isAdminPreview: boolean
  ): { allowed: boolean; lockedByPremium: boolean } {
    const pol = getModulePolicy
      ? getModulePolicy(moduleKey, defaultPremium)
      : { enabled: true, isPremium: defaultPremium, allowedStudioIds: [] };

    if (!pol.enabled && !isAdminPreview) {
      return { allowed: false, lockedByPremium: false };
    }
    if (isAdminPreview) return { allowed: true, lockedByPremium: false };

    // Unowned shared demo project (rajaram-pooja) remains open for guest demo
    if (!ownerId) return { allowed: true, lockedByPremium: false };

    // Optional studio-specific allowlist override
    if (pol.allowedStudioIds.length > 0 && !pol.allowedStudioIds.includes(ownerId)) {
      return { allowed: false, lockedByPremium: pol.isPremium };
    }

    if (pol.isPremium && !isPremiumActive) {
      return { allowed: false, lockedByPremium: true };
    }
    return { allowed: true, lockedByPremium: false };
  }

  function evaluateProjectDownloadAccess(
    project: WeddingProject,
    options?: {
      isAdminPreview?: boolean;
      ownerPermissions?: {
        canDownloadPdf: boolean;
        canDownloadZip: boolean;
        canGenerateQr: boolean;
      };
    }
  ): ProjectDownloadAccess {
    const isAdmin = Boolean(options?.isAdminPreview);
    const ownerId = project.ownerId;
    const summary = ownerId
      ? getUserSubscriptionSummary(ownerId)
      : summarizeRecord(null);
    const isPremium = ownerId ? summary.isPremiumActive : true;

    const pdfCheck = checkPolicy('albumPdfDownload', true, ownerId, isPremium, isAdmin);
    const zipCheck = checkPolicy('photoZipDownload', true, ownerId, isPremium, isAdmin);
    const socialCheck = checkPolicy('socialMediaPack', true, ownerId, isPremium, isAdmin);
    const patrikaCheck = checkPolicy('patrikaDownload', false, ownerId, isPremium, isAdmin);
    const contactCheck = checkPolicy('contactCardDownload', false, ownerId, isPremium, isAdmin);
    const qrCheck = checkPolicy('advancedQrCode', true, ownerId, isPremium, isAdmin);

    const perms = options?.ownerPermissions;
    const allowPdf = pdfCheck.allowed && (isAdmin || !perms || perms.canDownloadPdf);
    const allowZip = zipCheck.allowed && (isAdmin || !perms || perms.canDownloadZip);
    const allowQr = qrCheck.allowed && (isAdmin || !perms || perms.canGenerateQr);

    return {
      slug: project.slug,
      isOwnedByStudio: Boolean(ownerId),
      ownerStudioName: project.ownerStudioName || (ownerId ? project.studioName : null),
      subscriptionStatus: ownerId ? summary.status : 'active',
      isPremiumActive: isPremium,
      expiryDate: ownerId ? summary.expiryDate : null,
      remainingDays: ownerId ? summary.remainingDays : 0,
      allowed: {
        pdf: allowPdf,
        zip: allowZip,
        social: socialCheck.allowed && (isAdmin || !perms || perms.canDownloadZip),
        patrika: patrikaCheck.allowed,
        contactCard: contactCheck.allowed,
        advancedQr: allowQr,
      },
      premiumLocked: {
        pdf: pdfCheck.lockedByPremium,
        zip: zipCheck.lockedByPremium,
        social: socialCheck.lockedByPremium,
        patrika: patrikaCheck.lockedByPremium,
        advancedQr: qrCheck.lockedByPremium,
      },
    };
  }

  return {
    ensurePlansStore,
    savePlansStore,
    sweepExpiredSubscriptions,
    summarizeRecord,
    getUserSubscriptionSummary,
    activateOrExtendSubscription,
    suspendUserSubscription,
    getPaymentGatewaySettings,
    updatePaymentGatewaySettings,
    testRazorpayConnection,
    createPaymentOrder,
    submitUpiPaymentProof,
    verifyRazorpayPayment,
    adminReviewPayment,
    recordAdminManualPayment,
    getUserPayments,
    getAllPayments,
    getUserStorageLimitMb,
    evaluateProjectDownloadAccess,
  };
}

export type SubscriptionService = ReturnType<typeof createSubscriptionService>;
