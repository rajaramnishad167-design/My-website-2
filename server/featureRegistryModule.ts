import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, NextFunction, Request, Response } from 'express';
import type {
  FeatureHistoryEntry,
  FeatureModuleItem,
  FeatureRegistryPayload,
  ModuleCategory,
  ModuleIconName,
  ModuleRole,
  ModuleTier,
  SystemHealthReport,
} from '../src/types/studio.ts';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const KEY_REGEX = /^[a-zA-Z][a-zA-Z0-9_-]{1,48}$/;
const SEMVER_REGEX = /^v?\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/;

const VALID_CATEGORIES: ReadonlySet<ModuleCategory> = new Set([
  'core',
  'media',
  'downloads',
  'ai_future',
  'business',
  'customization',
]);

const VALID_TIERS: ReadonlySet<ModuleTier> = new Set(['free', 'premium']);

const VALID_ROLES: ReadonlySet<ModuleRole> = new Set([
  'guest',
  'studio_free',
  'studio_premium',
  'admin',
]);

const VALID_ICONS: ReadonlySet<ModuleIconName> = new Set([
  'sparkles',
  'book',
  'image',
  'video',
  'download',
  'qr',
  'palette',
  'calendar',
  'smartphone',
  'wand',
  'scissors',
  'shield',
  'users',
  'heart',
  'file',
  'phone',
]);

/**
 * Authoritative allowlist of module keys whose actual code exists in this deployed build.
 * Prevents pretending an undeveloped roadmap module can be flipped live without real code.
 */
export const DEPLOYED_MODULE_KEYS: ReadonlySet<string> = new Set([
  'unlimitedProjects',
  'familySection',
  'eventsSection',
  'photoGallery',
  'videoGallery',
  'rsvpForm',
  'customerSupport',
  'contactCardDownload',
  'patrikaDownload',
  'albumPdfDownload',
  'photoZipDownload',
  'socialMediaPack',
  'advancedQrCode',
  'premiumTemplates',
  'premiumCustomization',
  'aiCardScanner',
  'songTrimmer',
  'customerCrm',
]);

interface FeatureModulesStore {
  schemaVersion: number;
  modules: FeatureModuleItem[];
  history: FeatureHistoryEntry[];
}

interface AdminSessionLike {
  userId: string;
  email: string;
  name: string;
  role: 'super_admin' | 'admin' | 'editor' | 'viewer';
}

interface FeatureRegistryDeps {
  dataDir: string;
  uploadsDir: string;
  getCurrentVersion: () => string;
  getVerifiedAdminSession: (req: Request) => AdminSessionLike | null;
  getUpiConfigured: () => boolean;
}

const NOW_SEED = '2026-12-07T00:00:00.000Z';

function buildSeedModules(): FeatureModuleItem[] {
  return [
    // --- FREE DEPLOYED CORE MODULES ---
    {
      key: 'unlimitedProjects',
      name: 'Unlimited Wedding Projects',
      description: 'हर पंजीकृत स्टूडियो मुफ़्त में असीमित वेडिंग वेबसाइट बना, सेव और एडिट कर सकता है।',
      icon: 'heart',
      category: 'core',
      tier: 'free',
      requiresSubscription: false,
      implemented: true,
      enabled: true,
      isNew: false,
      isSystem: true,
      version: '3.0.0',
      status: 'active',
      allowedRoles: ['studio_free', 'studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { allowPublicGuestView: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'customerCrm',
      name: 'Customer Profiles & CRM',
      description: 'ग्राहकों के नाम, मोबाइल, WhatsApp, विवाह दिनांक और नोट्स सुरक्षित रूप से मैनेज करें।',
      icon: 'users',
      category: 'business',
      tier: 'free',
      requiresSubscription: false,
      implemented: true,
      enabled: true,
      isNew: true,
      isSystem: true,
      version: '3.0.0',
      status: 'active',
      allowedRoles: ['studio_free', 'studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { whatsappQuickChat: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'familySection',
      name: 'परिवारजन एवं विनीत सेक्शन',
      description: 'वर पक्ष, कन्या पक्ष, ननिहाल पक्ष, विनीत व स्वागत उत्सव जैसे कस्टम परिवार समूह।',
      icon: 'users',
      category: 'core',
      tier: 'free',
      requiresSubscription: false,
      implemented: true,
      enabled: true,
      isNew: false,
      isSystem: true,
      version: '2.0.0',
      status: 'active',
      allowedRoles: ['guest', 'studio_free', 'studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { maxGroupsPerProject: 12 },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'eventsSection',
      name: 'मांगलिक कार्यक्रम टाइमलाइन',
      description: 'हल्दी, मेहंदी, संगीत, शुभ विवाह व रिसेप्शन की तारीख़, समय और स्थान।',
      icon: 'calendar',
      category: 'core',
      tier: 'free',
      requiresSubscription: false,
      implemented: true,
      enabled: true,
      isNew: false,
      isSystem: true,
      version: '2.0.0',
      status: 'active',
      allowedRoles: ['guest', 'studio_free', 'studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { showDressCode: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'photoGallery',
      name: 'Wedding Photo Gallery & Cropper',
      description: 'मल्टी-फ़ोटो अपलोड, पर-कार्ड रिप्लेस, इंटरैक्टिव क्रॉप/रीसाइज़ और लाइटबॉक्स।',
      icon: 'image',
      category: 'media',
      tier: 'free',
      requiresSubscription: false,
      implemented: true,
      enabled: true,
      isNew: false,
      isSystem: true,
      version: '2.5.0',
      status: 'active',
      allowedRoles: ['guest', 'studio_free', 'studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { maxPhotoMb: 12 },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'videoGallery',
      name: 'Wedding Highlight Videos',
      description: 'MP4, WebM और MOV वेडिंग फ़िल्में व प्री-वेडिंग टीज़र अपलोड व स्ट्रीमिंग प्लेयर।',
      icon: 'video',
      category: 'media',
      tier: 'free',
      requiresSubscription: false,
      implemented: true,
      enabled: true,
      isNew: true,
      isSystem: true,
      version: '3.0.0',
      status: 'active',
      allowedRoles: ['guest', 'studio_free', 'studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { maxVideoMb: 60 },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'rsvpForm',
      name: 'Guest RSVP & Blessings',
      description: 'अतिथियों की उपस्थिति पुष्टि, कुल संख्या व शुभकामना संदेश सूची।',
      icon: 'heart',
      category: 'core',
      tier: 'free',
      requiresSubscription: false,
      implemented: true,
      enabled: true,
      isNew: false,
      isSystem: true,
      version: '2.0.0',
      status: 'active',
      allowedRoles: ['guest', 'studio_free', 'studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { whatsappShareButton: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'customerSupport',
      name: 'Direct Customer Support',
      description: 'बिना लॉगिन सीधा कॉल, WhatsApp चैट और Gmail संपर्क सेक्शन।',
      icon: 'phone',
      category: 'core',
      tier: 'free',
      requiresSubscription: false,
      implemented: true,
      enabled: true,
      isNew: false,
      isSystem: true,
      version: '2.1.0',
      status: 'active',
      allowedRoles: ['guest', 'studio_free', 'studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { showHours: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'contactCardDownload',
      name: 'Clean Modern Contact Card (PNG & VCF)',
      description: 'कपल का नाम, विवाह दिनांक और स्टूडियो WhatsApp वाला डाउनलोड करने योग्य कॉन्टैक्ट कार्ड।',
      icon: 'file',
      category: 'downloads',
      tier: 'free',
      requiresSubscription: false,
      implemented: true,
      enabled: true,
      isNew: true,
      isSystem: true,
      version: '2.6.0',
      status: 'active',
      allowedRoles: ['guest', 'studio_free', 'studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { includeVCard: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'patrikaDownload',
      name: 'Digital Wedding Invitations (HD Patrika PNG)',
      description: 'कस्टम फ़्लोरल बैकग्राउंड, आर्च युगल फ़ोटो और पिता-ऊपर/माता-नीचे नामों वाली HD पत्रिका।',
      icon: 'file',
      category: 'downloads',
      tier: 'free',
      requiresSubscription: false,
      implemented: true,
      enabled: true,
      isNew: false,
      isSystem: true,
      version: '2.4.0',
      status: 'active',
      allowedRoles: ['guest', 'studio_free', 'studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { widthPx: 1200, heightPx: 1800 },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'aiCardScanner',
      name: 'AI Wedding Card Auto-Fill Scanner',
      description: 'छपे हुए शादी कार्ड की फ़ोटो स्कैन कर नाम, तारीख़ व परिवारजन स्वतः भरें।',
      icon: 'sparkles',
      category: 'ai_future',
      tier: 'free',
      requiresSubscription: false,
      implemented: true,
      enabled: true,
      isNew: false,
      isSystem: true,
      version: '2.1.0',
      status: 'active',
      allowedRoles: ['studio_free', 'studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { fatherFirstExtraction: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'songTrimmer',
      name: 'Wedding Music Upload & Trimmer',
      description: 'पृष्ठभूमि मंगल संगीत अपलोड और स्टार्ट/एंड ट्रिम करने की सुविधा।',
      icon: 'scissors',
      category: 'media',
      tier: 'free',
      requiresSubscription: false,
      implemented: true,
      enabled: true,
      isNew: false,
      isSystem: true,
      version: '2.0.0',
      status: 'active',
      allowedRoles: ['studio_free', 'studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { maxAudioMb: 15 },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },

    // --- PREMIUM DEPLOYED SUBSCRIPTION MODULES ---
    {
      key: 'albumPdfDownload',
      name: 'Complete Wedding Album PDF',
      description: 'रॉयल कवर, सभी हाई-रेज़ फ़ोटो स्प्रेड्स, हिंदी कैप्शन और स्टूडियो संपर्क पेज सहित A4 PDF।',
      icon: 'book',
      category: 'downloads',
      tier: 'premium',
      requiresSubscription: true,
      implemented: true,
      enabled: true,
      isNew: true,
      isSystem: true,
      version: '3.0.0',
      status: 'active',
      allowedRoles: ['studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { quality: 92, orientation: 'landscape' },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'photoZipDownload',
      name: 'High-Resolution Photos ZIP Download',
      description: 'सभी मूल हाई-रेज़ोल्यूशन शादी की तस्वीरों का एक-क्लिक क्रमबद्ध ZIP आर्काइव।',
      icon: 'download',
      category: 'downloads',
      tier: 'premium',
      requiresSubscription: true,
      implemented: true,
      enabled: true,
      isNew: true,
      isSystem: true,
      version: '3.0.0',
      status: 'active',
      allowedRoles: ['studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { includeReadme: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'socialMediaPack',
      name: 'Social Media Resized Pack ZIP',
      description: 'Instagram Post (1080×1080), Story/Status (1080×1920) व Share (1200×630) ऑटो-रीसाइज़्ड पैक।',
      icon: 'smartphone',
      category: 'downloads',
      tier: 'premium',
      requiresSubscription: true,
      implemented: true,
      enabled: true,
      isNew: true,
      isSystem: true,
      version: '3.0.0',
      status: 'active',
      allowedRoles: ['studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { allowWatermarkToggle: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'advancedQrCode',
      name: 'Advanced QR Code Share Card',
      description: 'प्रिंट-रेडी Royal Dark Blue & Gold QR शेयर कार्ड PNG डाउनलोड व कस्टम ब्रांडिंग।',
      icon: 'qr',
      category: 'customization',
      tier: 'premium',
      requiresSubscription: true,
      implemented: true,
      enabled: true,
      isNew: true,
      isSystem: true,
      version: '3.0.0',
      status: 'active',
      allowedRoles: ['studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { cardResolutionPx: 900 },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'premiumTemplates',
      name: 'Premium Wedding Album Templates',
      description: 'Royal Midnight Blue & Gold थीम व प्रीमियम फ़्लोरल स्टेशनरी पत्रिका लेआउट।',
      icon: 'palette',
      category: 'customization',
      tier: 'premium',
      requiresSubscription: true,
      implemented: true,
      enabled: true,
      isNew: true,
      isSystem: true,
      version: '3.0.0',
      status: 'active',
      allowedRoles: ['studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { defaultPalette: 'royal-navy-gold' },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'premiumCustomization',
      name: 'Premium Website Customization & Branding',
      description: 'कस्टम स्टूडियो लोगो, संपर्क सिंक और डाउनलोड प्रतिबंध हटाने की सुविधा।',
      icon: 'shield',
      category: 'customization',
      tier: 'premium',
      requiresSubscription: true,
      implemented: true,
      enabled: true,
      isNew: true,
      isSystem: true,
      version: '3.0.0',
      status: 'active',
      allowedRoles: ['studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { showStudioLogoInHeader: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },

    // --- FUTURE EXPANSION MODULE SLOTS (Honest roadmap — code deployment required before activation) ---
    {
      key: 'ai_photo_editing',
      name: 'AI Photo Editing',
      description: 'ऑटो कलर ग्रेडिंग, स्किन रीटचिंग व बैकग्राउंड एन्हांसमेंट (कोड मॉड्यूल विकास व डिप्लॉयमेंट के बाद सक्रिय होगा)।',
      icon: 'wand',
      category: 'ai_future',
      tier: 'premium',
      requiresSubscription: true,
      implemented: false,
      enabled: false,
      isNew: false,
      isSystem: false,
      version: '0.1.0-planned',
      status: 'planned',
      allowedRoles: ['studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { requiresBuildDeployment: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'ai_album_designer',
      name: 'AI Wedding Album Designer',
      description: 'ऑटो-कोलाज और स्मार्ट स्प्रेड लेआउट जनरेटर (भविष्य के मॉड्यूल डिप्लॉयमेंट के लिए तैयार)।',
      icon: 'sparkles',
      category: 'ai_future',
      tier: 'premium',
      requiresSubscription: true,
      implemented: false,
      enabled: false,
      isNew: false,
      isSystem: false,
      version: '0.1.0-planned',
      status: 'planned',
      allowedRoles: ['studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { requiresBuildDeployment: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'online_photo_editor',
      name: 'Online Photo Editor',
      description: 'ब्राउज़र में फ़िल्टर, ब्राइटनेस, कंट्रास्ट व टेक्स्ट ओवरले एडिटर (भविष्य का मॉड्यूल)।',
      icon: 'image',
      category: 'media',
      tier: 'premium',
      requiresSubscription: true,
      implemented: false,
      enabled: false,
      isNew: false,
      isSystem: false,
      version: '0.1.0-planned',
      status: 'planned',
      allowedRoles: ['studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { requiresBuildDeployment: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'online_video_editor',
      name: 'Online Video Editor',
      description: 'रील ट्रिमिंग, म्यूज़िक सिंक व टाइटल कार्ड वीडियो एडिटर (भविष्य का मॉड्यूल)।',
      icon: 'video',
      category: 'media',
      tier: 'premium',
      requiresSubscription: true,
      implemented: false,
      enabled: false,
      isNew: false,
      isSystem: false,
      version: '0.1.0-planned',
      status: 'planned',
      allowedRoles: ['studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { requiresBuildDeployment: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'advanced_photo_gallery',
      name: 'Advanced Photo Gallery (AI Face Search)',
      description: 'अतिथि सेल्फ़ी से अपनी तस्वीरें खोजें व स्मार्ट फ़ेवरेट सिलेक्शन (भविष्य का मॉड्यूल)।',
      icon: 'sparkles',
      category: 'media',
      tier: 'premium',
      requiresSubscription: true,
      implemented: false,
      enabled: false,
      isNew: false,
      isSystem: false,
      version: '0.1.0-planned',
      status: 'planned',
      allowedRoles: ['studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { requiresBuildDeployment: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'online_booking_system',
      name: 'Online Booking System',
      description: 'स्टूडियो बुकिंग कैलेंडर, पैकेज कोटेशन और एडवांस रसीद प्रबंधन (भविष्य का मॉड्यूल)।',
      icon: 'calendar',
      category: 'business',
      tier: 'premium',
      requiresSubscription: true,
      implemented: false,
      enabled: false,
      isNew: false,
      isSystem: false,
      version: '0.1.0-planned',
      status: 'planned',
      allowedRoles: ['studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { requiresBuildDeployment: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'mobile_app_integration',
      name: 'Mobile Application Integration',
      description: 'Android / iOS स्टूडियो ऐप सिंक व पुश नोटिफिकेशन API (भविष्य का मॉड्यूल)।',
      icon: 'smartphone',
      category: 'business',
      tier: 'premium',
      requiresSubscription: true,
      implemented: false,
      enabled: false,
      isNew: false,
      isSystem: false,
      version: '0.1.0-planned',
      status: 'planned',
      allowedRoles: ['studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { requiresBuildDeployment: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
    {
      key: 'new_download_formats',
      name: 'New Download Formats (RAW / Print Spreads)',
      description: 'CMYK प्रिंट स्प्रेड PDF, TIFF और 4K WebP बैच एक्सपोर्ट (भविष्य का मॉड्यूल)।',
      icon: 'download',
      category: 'downloads',
      tier: 'premium',
      requiresSubscription: true,
      implemented: false,
      enabled: false,
      isNew: false,
      isSystem: false,
      version: '0.1.0-planned',
      status: 'planned',
      allowedRoles: ['studio_premium', 'admin'],
      allowedStudioIds: [],
      settings: { requiresBuildDeployment: true },
      createdAt: NOW_SEED,
      updatedAt: NOW_SEED,
      updatedBy: 'system',
    },
  ];
}

function cleanStr(val: unknown, maxLen = 160): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[<>]/g, '').trim().slice(0, maxLen);
}

function stripDangerousKeys<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((v) => stripDangerousKeys(v)) as unknown as T;
  }
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      out[k] = stripDangerousKeys(v);
    }
    return out as T;
  }
  return input;
}

function sanitizeSettingsMap(
  raw: unknown
): Record<string, string | number | boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string | number | boolean> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 16) break;
    if (FORBIDDEN_KEYS.has(k) || !/^[a-zA-Z0-9_.-]{1,40}$/.test(k)) continue;
    if (typeof v === 'boolean') {
      out[k] = v;
      count += 1;
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      out[k] = v;
      count += 1;
    } else if (typeof v === 'string') {
      out[k] = cleanStr(v, 140);
      count += 1;
    }
  }
  return out;
}

function atomicWriteJson(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

export function createFeatureRegistryModule(deps: FeatureRegistryDeps) {
  const storeFile = path.join(deps.dataDir, 'feature-modules.json');
  const backupsDir = path.join(deps.dataDir, 'backups');

  function ensureStore(): FeatureModulesStore {
    if (!fs.existsSync(storeFile)) {
      const seeded: FeatureModulesStore = {
        schemaVersion: 1,
        modules: buildSeedModules(),
        history: [
          {
            id: `fh_${crypto.randomBytes(5).toString('hex')}`,
            timestamp: new Date().toISOString(),
            actorEmail: 'system',
            moduleKey: 'registry',
            moduleName: 'Feature Management Registry',
            action: 'created',
            summary:
              'RK STUDIO v3.0 मॉड्यूलर फ़ीचर रजिस्ट्री प्रारंभ की गई (18 सक्रिय/तैयार मॉड्यूल + 8 भविष्य विस्तार स्लॉट)।',
          },
        ],
      };
      atomicWriteJson(storeFile, seeded);
      return seeded;
    }
    try {
      const parsed = JSON.parse(
        fs.readFileSync(storeFile, 'utf8')
      ) as FeatureModulesStore;
      if (parsed && Array.isArray(parsed.modules) && parsed.modules.length > 0) {
        return parsed;
      }
    } catch {
      // re-seed below if corrupted
    }
    const fallback: FeatureModulesStore = {
      schemaVersion: 1,
      modules: buildSeedModules(),
      history: [],
    };
    atomicWriteJson(storeFile, fallback);
    return fallback;
  }

  function saveStore(store: FeatureModulesStore): void {
    atomicWriteJson(storeFile, store);
  }

  function appendHistory(
    store: FeatureModulesStore,
    actorEmail: string,
    moduleKey: string,
    moduleName: string,
    action: FeatureHistoryEntry['action'],
    summary: string
  ): void {
    store.history.unshift({
      id: `fh_${crypto.randomBytes(5).toString('hex')}`,
      timestamp: new Date().toISOString(),
      actorEmail,
      moduleKey,
      moduleName,
      action,
      summary,
    });
    if (store.history.length > 120) {
      store.history = store.history.slice(0, 120);
    }
  }

  function buildHealthReport(): SystemHealthReport {
    const storeNames = [
      'weddings.json',
      'studio-users.json',
      'studio-customers.json',
      'subscription-plans.json',
      'subscriptions.json',
      'payments.json',
      'download-stats.json',
      'feature-modules.json',
      'platform-store.json',
      'admin-auth.json',
    ];
    const stores = storeNames.map((name) => {
      const p = path.resolve(deps.dataDir, name);
      if (!p.startsWith(deps.dataDir + path.sep) || !fs.existsSync(p)) {
        return { name, exists: false, sizeBytes: 0 };
      }
      try {
        return { name, exists: true, sizeBytes: fs.statSync(p).size };
      } catch {
        return { name, exists: false, sizeBytes: 0 };
      }
    });

    let uploadsFilesCount = 0;
    let uploadsTotalBytes = 0;
    if (fs.existsSync(deps.uploadsDir)) {
      try {
        for (const f of fs.readdirSync(deps.uploadsDir)) {
          const rp = path.resolve(deps.uploadsDir, f);
          if (!rp.startsWith(deps.uploadsDir + path.sep)) continue;
          const st = fs.statSync(rp);
          if (st.isFile()) {
            uploadsFilesCount += 1;
            uploadsTotalBytes += st.size;
          }
        }
      } catch {
        // ignore
      }
    }

    let backupsCount = 0;
    if (fs.existsSync(backupsDir)) {
      try {
        backupsCount = fs
          .readdirSync(backupsDir)
          .filter((f) => f.endsWith('.json')).length;
      } catch {
        // ignore
      }
    }

    const coreHealthy = stores
      .filter((s) => s.name === 'weddings.json' || s.name === 'platform-store.json')
      .every((s) => s.exists);

    return {
      status: coreHealthy ? 'healthy' : 'attention',
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      currentVersion: deps.getCurrentVersion(),
      aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      razorpayConfigured: Boolean(
        process.env.RAZORPAY_KEY_ID?.trim() &&
          process.env.RAZORPAY_KEY_SECRET?.trim()
      ),
      upiConfigured: deps.getUpiConfigured(),
      stores,
      uploadsFilesCount,
      uploadsTotalBytes,
      backupsCount,
      checkedAt: new Date().toISOString(),
    };
  }

  function buildPayload(): FeatureRegistryPayload {
    const store = ensureStore();
    const modules = store.modules;
    return {
      modules,
      history: store.history.slice(0, 60),
      counts: {
        total: modules.length,
        active: modules.filter((m) => m.implemented && m.enabled).length,
        disabled: modules.filter((m) => !m.enabled).length,
        premium: modules.filter((m) => m.tier === 'premium').length,
        free: modules.filter((m) => m.tier === 'free').length,
        newlyAdded: modules.filter((m) => m.isNew).length,
        implemented: modules.filter((m) => m.implemented).length,
        plannedFuture: modules.filter((m) => !m.implemented).length,
      },
      health: buildHealthReport(),
    };
  }

  function getModulePolicy(
    key: string,
    defaultPremium: boolean
  ): { enabled: boolean; isPremium: boolean; allowedStudioIds: string[] } {
    const store = ensureStore();
    const mod = store.modules.find((m) => m.key === key);
    if (!mod) {
      return { enabled: true, isPremium: defaultPremium, allowedStudioIds: [] };
    }
    return {
      enabled: mod.implemented && mod.enabled,
      isPremium: mod.tier === 'premium' || mod.requiresSubscription,
      allowedStudioIds: Array.isArray(mod.allowedStudioIds)
        ? mod.allowedStudioIds
        : [],
    };
  }

  function requireAdminRead(req: Request, res: Response, next: NextFunction): void {
    if (!deps.getVerifiedAdminSession(req)) {
      res.status(401).json({ error: 'Admin प्रमाणीकरण आवश्यक है।' });
      return;
    }
    next();
  }

  function requireAdminWrite(req: Request, res: Response, next: NextFunction): void {
    const admin = deps.getVerifiedAdminSession(req);
    if (!admin) {
      res.status(401).json({ error: 'Admin प्रमाणीकरण आवश्यक है।' });
      return;
    }
    if (admin.role !== 'super_admin' && admin.role !== 'admin') {
      res.status(403).json({ error: 'केवल Admin या Super Admin मॉड्यूल बदल सकते हैं।' });
      return;
    }
    next();
  }

  function mountRoutes(app: Express): void {
    // Public non-sensitive module availability summary
    app.get('/api/modules/public', (_req: Request, res: Response) => {
      const store = ensureStore();
      const map: Record<string, { enabled: boolean; tier: ModuleTier; implemented: boolean }> = {};
      for (const m of store.modules) {
        map[m.key] = {
          enabled: m.implemented && m.enabled,
          tier: m.tier,
          implemented: m.implemented,
        };
      }
      res.json({ modules: map });
    });

    app.get(
      '/api/admin/modules',
      requireAdminRead,
      (_req: Request, res: Response) => {
        res.json(buildPayload());
      }
    );

    // Register a new module entry (strictly declarative metadata — ZERO code execution)
    app.post(
      '/api/admin/modules',
      requireAdminWrite,
      (req: Request, res: Response) => {
        const admin = deps.getVerifiedAdminSession(req)!;
        const body = stripDangerousKeys(
          (req.body || {}) as Record<string, unknown>
        );

        const rawKey = cleanStr(body.key, 48);
        const name = cleanStr(body.name, 80);
        const description = cleanStr(body.description, 260);
        const iconRaw = cleanStr(body.icon, 24) as ModuleIconName;
        const catRaw = cleanStr(body.category, 24) as ModuleCategory;
        const tierRaw = cleanStr(body.tier, 16) as ModuleTier;
        const versionRaw = cleanStr(body.version, 28) || '0.1.0-planned';

        if (!KEY_REGEX.test(rawKey)) {
          res.status(400).json({
            error: 'Module Key अक्षर से शुरू होना चाहिए और केवल a-z, 0-9, _ या - उपयोग करें।',
          });
          return;
        }
        if (name.length < 2) {
          res.status(400).json({ error: 'फ़ीचर का नाम आवश्यक है।' });
          return;
        }
        if (!SEMVER_REGEX.test(versionRaw)) {
          res.status(400).json({ error: 'मान्य वर्ज़न फ़ॉर्मेट दर्ज करें (जैसे 1.0.0)।' });
          return;
        }

        const store = ensureStore();
        if (store.modules.some((m) => m.key.toLowerCase() === rawKey.toLowerCase())) {
          res.status(409).json({ error: 'यह Module Key पहले से मौजूद है।' });
          return;
        }

        const isActuallyDeployed = DEPLOYED_MODULE_KEYS.has(rawKey);
        const requestedEnabled = body.enabled === true;
        if (requestedEnabled && !isActuallyDeployed) {
          res.status(400).json({
            error:
              'इस नए मॉड्यूल का कोड अभी डिप्लॉय नहीं हुआ है। इसे "Planned / Future" के रूप में रजिस्टर करें और कोड टेस्ट व डिप्लॉय होने के बाद सक्रिय करें।',
          });
          return;
        }

        const tier: ModuleTier = VALID_TIERS.has(tierRaw) ? tierRaw : 'premium';
        const rolesInput = Array.isArray(body.allowedRoles) ? body.allowedRoles : [];
        const allowedRoles = rolesInput.filter(
          (r): r is ModuleRole => typeof r === 'string' && VALID_ROLES.has(r as ModuleRole)
        );
        const studioIdsInput = Array.isArray(body.allowedStudioIds)
          ? body.allowedStudioIds
          : [];
        const allowedStudioIds = studioIdsInput
          .filter((id): id is string => typeof id === 'string' && /^stu_[a-z0-9]{6,32}$/.test(id))
          .slice(0, 100);

        const now = new Date().toISOString();
        const item: FeatureModuleItem = {
          key: rawKey,
          name,
          description:
            description ||
            'भविष्य के विस्तार हेतु रजिस्टर्ड मॉड्यूल (कोड डिप्लॉयमेंट के बाद सक्रिय करें)।',
          icon: VALID_ICONS.has(iconRaw) ? iconRaw : 'sparkles',
          category: VALID_CATEGORIES.has(catRaw) ? catRaw : 'ai_future',
          tier,
          requiresSubscription: tier === 'premium' || body.requiresSubscription === true,
          implemented: isActuallyDeployed,
          enabled: isActuallyDeployed && requestedEnabled,
          isNew: true,
          isSystem: false,
          version: versionRaw.replace(/^v/i, ''),
          status: isActuallyDeployed
            ? requestedEnabled
              ? 'active'
              : 'disabled'
            : 'planned',
          allowedRoles:
            allowedRoles.length > 0
              ? allowedRoles
              : tier === 'premium'
                ? ['studio_premium', 'admin']
                : ['guest', 'studio_free', 'studio_premium', 'admin'],
          allowedStudioIds,
          settings: sanitizeSettingsMap(body.settings),
          createdAt: now,
          updatedAt: now,
          updatedBy: admin.email,
        };

        store.modules.unshift(item);
        appendHistory(
          store,
          admin.email,
          item.key,
          item.name,
          'created',
          `नया फ़ीचर मॉड्यूल "${item.name}" (${item.tier}, ${
            item.implemented ? 'deployed' : 'planned roadmap slot'
          }) जोड़ा गया।`
        );
        saveStore(store);

        res.status(201).json({ ok: true, module: item, registry: buildPayload() });
      }
    );

    // Update or Toggle module
    app.patch(
      '/api/admin/modules/:key',
      requireAdminWrite,
      (req: Request, res: Response) => {
        const admin = deps.getVerifiedAdminSession(req)!;
        const key = cleanStr(req.params.key, 48);
        const store = ensureStore();
        const mod = store.modules.find((m) => m.key === key);
        if (!mod) {
          res.status(404).json({ error: 'फ़ीचर मॉड्यूल नहीं मिला।' });
          return;
        }

        const body = stripDangerousKeys(
          (req.body || {}) as Record<string, unknown>
        );
        const prevEnabled = mod.enabled;
        const prevTier = mod.tier;

        if (typeof body.enabled === 'boolean') {
          if (body.enabled && !mod.implemented && !DEPLOYED_MODULE_KEYS.has(mod.key)) {
            res.status(400).json({
              error:
                `"${mod.name}" अभी भविष्य (Planned) मॉड्यूल है जिसका कोड बिल्ड में डिप्लॉय नहीं है। केवल विकसित और सत्यापित मॉड्यूल ही ON किए जा सकते हैं।`,
            });
            return;
          }
          mod.enabled = body.enabled;
          mod.status = mod.enabled ? 'active' : mod.implemented ? 'disabled' : 'planned';
        }

        if (typeof body.name === 'string' && body.name.trim().length >= 2) {
          mod.name = cleanStr(body.name, 80);
        }
        if (typeof body.description === 'string') {
          mod.description = cleanStr(body.description, 260);
        }
        if (typeof body.icon === 'string' && VALID_ICONS.has(body.icon as ModuleIconName)) {
          mod.icon = body.icon as ModuleIconName;
        }
        if (
          typeof body.category === 'string' &&
          VALID_CATEGORIES.has(body.category as ModuleCategory)
        ) {
          mod.category = body.category as ModuleCategory;
        }
        if (typeof body.tier === 'string' && VALID_TIERS.has(body.tier as ModuleTier)) {
          mod.tier = body.tier as ModuleTier;
          mod.requiresSubscription = mod.tier === 'premium';
        }
        if (typeof body.requiresSubscription === 'boolean') {
          mod.requiresSubscription = body.requiresSubscription;
          mod.tier = body.requiresSubscription ? 'premium' : 'free';
        }
        if (typeof body.isNew === 'boolean') mod.isNew = body.isNew;
        if (typeof body.version === 'string' && SEMVER_REGEX.test(body.version.trim())) {
          mod.version = body.version.trim().replace(/^v/i, '');
        }
        if (Array.isArray(body.allowedRoles)) {
          const valid = body.allowedRoles.filter(
            (r): r is ModuleRole => typeof r === 'string' && VALID_ROLES.has(r as ModuleRole)
          );
          if (valid.length > 0) mod.allowedRoles = valid;
        }
        if (Array.isArray(body.allowedStudioIds)) {
          mod.allowedStudioIds = body.allowedStudioIds
            .filter(
              (id): id is string =>
                typeof id === 'string' && /^stu_[a-z0-9]{6,32}$/.test(id)
            )
            .slice(0, 100);
        }
        if (body.settings && typeof body.settings === 'object') {
          mod.settings = sanitizeSettingsMap(body.settings);
        }

        mod.updatedAt = new Date().toISOString();
        mod.updatedBy = admin.email;

        const action: FeatureHistoryEntry['action'] =
          prevEnabled !== mod.enabled
            ? 'toggled'
            : prevTier !== mod.tier
              ? 'tier_changed'
              : 'updated';

        const summary =
          action === 'toggled'
            ? `"${mod.name}" को ${mod.enabled ? 'सक्रिय (ON)' : 'निष्क्रिय (OFF)'} किया गया।`
            : action === 'tier_changed'
              ? `"${mod.name}" का स्तर ${prevTier.toUpperCase()} से बदलकर ${mod.tier.toUpperCase()} किया गया।`
              : `"${mod.name}" की सेटिंग्स व अनुमतियाँ अपडेट की गईं।`;

        appendHistory(store, admin.email, mod.key, mod.name, action, summary);
        saveStore(store);

        res.json({ ok: true, module: mod, registry: buildPayload() });
      }
    );

    // Safe declarative Module Manifest verifier (blocks executable scripts/HTML/forbidden keys)
    app.post(
      '/api/admin/modules/verify-manifest',
      requireAdminWrite,
      (req: Request, res: Response) => {
        const admin = deps.getVerifiedAdminSession(req)!;
        const body = stripDangerousKeys(
          (req.body || {}) as { manifest?: unknown }
        );
        const manifest = body.manifest;
        if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
          res.status(400).json({ error: 'मान्य JSON manifest ऑब्जेक्ट आवश्यक है।' });
          return;
        }
        const m = manifest as Record<string, unknown>;
        const serialized = JSON.stringify(m);
        const issues: string[] = [];

        if (serialized.length > 16384) {
          issues.push('Manifest का आकार 16 KB से अधिक नहीं होना चाहिए।');
        }
        if (/<script|javascript:|eval\(|new Function|__proto__/i.test(serialized)) {
          issues.push('असुरक्षित स्क्रिप्ट या कोड पैटर्न पाया गया — अस्वीकृत।');
        }
        const key = typeof m.key === 'string' ? m.key.trim() : '';
        if (!KEY_REGEX.test(key)) {
          issues.push('मान्य "key" (a-z, 0-9, _, -) आवश्यक है।');
        }
        if (typeof m.name !== 'string' || m.name.trim().length < 2) {
          issues.push('मान्य "name" आवश्यक है।');
        }
        if (typeof m.version !== 'string' || !SEMVER_REGEX.test(m.version.trim())) {
          issues.push('मान्य SemVer "version" (जैसे 1.0.0) आवश्यक है।');
        }

        const isDeployedInBuild = key ? DEPLOYED_MODULE_KEYS.has(key) : false;
        const verified = issues.length === 0;

        if (verified) {
          const store = ensureStore();
          appendHistory(
            store,
            admin.email,
            key,
            String(m.name),
            'verified',
            `Manifest सत्यापित (${isDeployedInBuild ? 'कोड बिल्ड में उपलब्ध' : 'कोड डिप्लॉयमेंट प्रतीक्षित'})।`
          );
          saveStore(store);
        }

        res.json({
          verified,
          isDeployedInBuild,
          issues,
          note: verified
            ? isDeployedInBuild
              ? 'Manifest सुरक्षित है और इस मॉड्यूल का कोड वर्तमान बिल्ड में उपलब्ध है।'
              : 'Manifest स्कीमा सुरक्षित है, लेकिन इसे ON करने से पहले डेवलपर द्वारा इसका कोड टेस्ट व डिप्लॉय करना आवश्यक है।'
            : 'सत्यापन में त्रुटियाँ मिलीं।',
        });
      }
    );

    app.delete(
      '/api/admin/modules/:key',
      requireAdminWrite,
      (req: Request, res: Response) => {
        const admin = deps.getVerifiedAdminSession(req)!;
        const key = cleanStr(req.params.key, 48);
        const store = ensureStore();
        const idx = store.modules.findIndex((m) => m.key === key);
        if (idx === -1) {
          res.status(404).json({ error: 'मॉड्यूल नहीं मिला।' });
          return;
        }
        if (store.modules[idx].isSystem) {
          res.status(400).json({ error: 'सिस्टम कोर मॉड्यूल को हटाया नहीं जा सकता (केवल OFF करें)।' });
          return;
        }
        const [removed] = store.modules.splice(idx, 1);
        appendHistory(
          store,
          admin.email,
          removed.key,
          removed.name,
          'deleted',
          `कस्टम/भविष्य मॉड्यूल "${removed.name}" हटाया गया।`
        );
        saveStore(store);

        res.json({ ok: true, registry: buildPayload() });
      }
    );
  }

  return {
    mountRoutes,
    getModulePolicy,
    buildPayload,
    buildHealthReport,
  };
}
