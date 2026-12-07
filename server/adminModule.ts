import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  DEFAULT_SUPPORT_CONFIG,
  type AdminAuditEntry,
  type AdminAuthStatus,
  type AdminOverviewStats,
  type AdminProjectOverview,
  type AdminRole,
  type AdminUserPublic,
  type BackupMetadata,
  type ConfigSnapshot,
  type FeatureCategory,
  type FeatureFlagItem,
  type FeatureStage,
  type MaintenanceConfig,
  type PublicSiteConfig,
  type ReleaseType,
  type VersionRelease,
  type WebsiteSettings,
} from '../src/types/admin.ts';
import type { WeddingProject } from '../src/types/wedding.ts';

const CURRENT_SCHEMA_VERSION = 1;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOGIN_MAX_ATTEMPTS = 12;
const BACKUP_FILENAME_REGEX = /^backup-[a-z0-9_-]{6,72}\.json$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const FEATURE_KEY_REGEX = /^[a-zA-Z][a-zA-Z0-9_-]{1,44}$/;
const SEMVER_REGEX = /^v?\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/;
const VALID_ROLES: ReadonlySet<AdminRole> = new Set([
  'super_admin',
  'admin',
  'editor',
  'viewer',
]);
const VALID_STAGES: ReadonlySet<FeatureStage> = new Set([
  'stable',
  'beta',
  'planned',
  'deprecated',
]);
const VALID_CATEGORIES: ReadonlySet<FeatureCategory> = new Set([
  'core',
  'studio',
  'guest',
  'upcoming',
]);
const VALID_RELEASE_TYPES: ReadonlySet<ReleaseType> = new Set([
  'major',
  'minor',
  'patch',
  'hotfix',
  'config',
]);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

interface StoredAdminUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  active: boolean;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
  lastLoginAt: string | null;
}

interface AdminAuthStore {
  schemaVersion: number;
  users: StoredAdminUser[];
}

interface PlatformStore {
  schemaVersion: number;
  currentVersion: string;
  settings: WebsiteSettings;
  features: FeatureFlagItem[];
  maintenance: MaintenanceConfig;
  versions: VersionRelease[];
  auditLogs: AdminAuditEntry[];
}

interface ActiveSession {
  id: string;
  userId: string;
  email: string;
  name: string;
  role: AdminRole;
  isEnvControlled: boolean;
  createdAt: number;
  expiresAt: number;
}

interface LoginAttemptRecord {
  count: number;
  resetAt: number;
}

interface BackupPayload {
  backupId: string;
  label: string;
  createdAt: string;
  createdBy: string;
  appVersion: string;
  schemaVersion: number;
  projectsCount: number;
  rsvpCount: number;
  projects: WeddingProject[];
  platform: {
    schemaVersion: number;
    currentVersion: string;
    settings: WebsiteSettings;
    features: FeatureFlagItem[];
    maintenance: MaintenanceConfig;
    versions: VersionRelease[];
  };
}

interface AuthenticatedRequest extends Request {
  adminSession?: ActiveSession;
}

export interface AdminModuleOptions {
  dataDir: string;
  ensureProjects: () => WeddingProject[];
  saveProjects: (projects: WeddingProject[]) => void;
}

const SESSION_SIGNING_SECRET =
  process.env.ADMIN_SESSION_SECRET?.trim() ||
  crypto.randomBytes(32).toString('hex');

const activeSessions = new Map<string, ActiveSession>();
const loginAttempts = new Map<string, LoginAttemptRecord>();

function cleanText(value: unknown, maxLen = 200): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[<>]/g, '').trim().slice(0, maxLen);
}

function cleanEmail(value: unknown): string {
  return cleanText(value, 120).toLowerCase();
}

function cleanPhoneDigits(value: unknown, allowPlus = false): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, '').slice(0, 15);
  if (!digits) return '';
  return allowPlus && trimmed.startsWith('+') ? `+${digits}` : digits;
}

function stripDangerousKeys<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => stripDangerousKeys(item)) as unknown as T;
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

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPasswordHash(password: string, salt: string, expectedHex: string): boolean {
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function signSessionToken(sessionId: string): string {
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(sessionId, 'utf8')
    .digest('base64url');
  return `${sessionId}.${sig}`;
}

function verifySessionToken(rawToken: string): ActiveSession | null {
  const parts = rawToken.trim().split('.');
  if (parts.length !== 2) return null;
  const [sessionId, providedSig] = parts;
  if (!sessionId || !providedSig || sessionId.length > 96) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(sessionId, 'utf8')
    .digest('base64url');

  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  const session = activeSessions.get(sessionId);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    activeSessions.delete(sessionId);
    return null;
  }
  return session;
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return '';
  if (!header.toLowerCase().startsWith('bearer ')) return '';
  return header.slice(7).trim();
}

function getEnvAdminCredentials(): { email: string; password: string } | null {
  const password = process.env.ADMIN_PASSWORD?.trim() || '';
  if (!password) return null;
  const email =
    cleanEmail(process.env.ADMIN_EMAIL) || 'admin@rkstudio.local';
  return { email, password };
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function createInitialFeatures(nowIso: string): FeatureFlagItem[] {
  return [
    {
      key: 'familySection',
      name: 'परिवारजन कस्टम सेक्शन',
      description: '1 से 15 कस्टम परिवार भाग (वर पक्ष, कन्या पक्ष, ननिहाल, विनीत आदि) व इनलाइन एडिटर।',
      category: 'core',
      stage: 'stable',
      enabled: true,
      version: '1.5.0',
      isSystem: true,
      rolloutNotes: 'सभी प्रोजेक्ट्स के लिए पूर्णतः सक्रिय।',
      updatedAt: nowIso,
      updatedBy: 'system',
    },
    {
      key: 'eventsSection',
      name: 'मांगलिक कार्यक्रम एवं मैप',
      description: 'हल्दी, मेहंदी, सगाई, विवाह व रिसेप्शन विवरण और Google Maps लोकेशन।',
      category: 'core',
      stage: 'stable',
      enabled: true,
      version: '1.0.0',
      isSystem: true,
      rolloutNotes: 'इंटरैक्टिव सेरेमनी स्विचर सहित सक्रिय।',
      updatedAt: nowIso,
      updatedBy: 'system',
    },
    {
      key: 'photoGallery',
      name: 'फ़ोटो गैलरी एवं प्री-वेडिंग रील्स',
      description: 'बेंटो गैलरी ग्रिड, लाइटबॉक्स, सिनेमैटिक रील प्लेयर और पर-कार्ड इमेज रिप्लेस/क्रॉप।',
      category: 'core',
      stage: 'stable',
      enabled: true,
      version: '2.0.0',
      isSystem: true,
      rolloutNotes: 'प्रत्येक कार्ड के लिए क्रॉप व रिसाइज़ अपलोड उपलब्ध।',
      updatedAt: nowIso,
      updatedBy: 'system',
    },
    {
      key: 'rsvpForm',
      name: 'अतिथि RSVP एवं उपस्थिति पुष्टि',
      description: 'मेहमानों की उपस्थिति, संख्या और शुभकामना संदेश सेव करने वाला सेक्शन।',
      category: 'core',
      stage: 'stable',
      enabled: true,
      version: '1.0.0',
      isSystem: true,
      rolloutNotes: 'लाइव अतिथि गणना के साथ सक्रिय।',
      updatedAt: nowIso,
      updatedBy: 'system',
    },
    {
      key: 'customerSupport',
      name: 'ग्राहक सहायता (Customer Support)',
      description: 'बिना लॉगिन के डायरेक्ट कॉल (tel:), WhatsApp चैट और Gmail संपर्क सेक्शन।',
      category: 'core',
      stage: 'stable',
      enabled: true,
      version: '2.1.0',
      isSystem: true,
      rolloutNotes: 'मोबाइल और डेस्कटॉप दोनों पर डायरेक्ट लिंक सक्रिय।',
      updatedAt: nowIso,
      updatedBy: 'system',
    },
    {
      key: 'aiCardScanner',
      name: 'AI विवाह कार्ड स्कैनर',
      description: 'शादी कार्ड की फोटो से नाम, तारीख़, स्थान व कार्यक्रम स्वतः निकालने की सुविधा।',
      category: 'studio',
      stage: 'stable',
      enabled: true,
      version: '1.2.0',
      isSystem: true,
      rolloutNotes: 'सर्वर-साइड Gemini API के माध्यम से सुरक्षित।',
      updatedAt: nowIso,
      updatedBy: 'system',
    },
    {
      key: 'songTrimmer',
      name: 'वेडिंग गीत अपलोड व ट्रिमर',
      description: 'बैकग्राउंड शहनाई/शादी गीत अपलोड करने और मनपसंद हिस्सा ट्रिम करने का टूल।',
      category: 'studio',
      stage: 'stable',
      enabled: true,
      version: '1.4.0',
      isSystem: true,
      rolloutNotes: 'MP3, WAV, M4A, AAC और OGG समर्थित।',
      updatedAt: nowIso,
      updatedBy: 'system',
    },
    {
      key: 'patrikaDownload',
      name: 'डिजिटल पत्रिका PNG डाउनलोड',
      description: 'फ्लोरल व शुभ हाथ वाले बैकग्राउंड और फ्रंट कपल फोटो के साथ हाई-रेज़ पत्रिका डाउनलोड।',
      category: 'guest',
      stage: 'stable',
      enabled: true,
      version: '2.0.0',
      isSystem: true,
      rolloutNotes: 'कैनवास आधारित उच्च-गुणवत्ता PNG निर्यात।',
      updatedAt: nowIso,
      updatedBy: 'system',
    },
    {
      key: 'newWeddingCreation',
      name: 'नया विवाह प्रोजेक्ट निर्माण',
      description: 'हेडर व स्टूडियो पैनल से नए विवाह आमंत्रण वेबसाइट बनाने का विकल्प।',
      category: 'studio',
      stage: 'stable',
      enabled: true,
      version: '1.0.0',
      isSystem: true,
      rolloutNotes: 'प्राइवेट एडिट लिंक ऑटो-जनरेट होता है।',
      updatedAt: nowIso,
      updatedBy: 'system',
    },
  ];
}

function createInitialPlatformStore(): PlatformStore {
  const nowIso = new Date().toISOString();
  const settings: WebsiteSettings = {
    siteTitle: 'RK Studio — शुभ विवाह डिजिटल आमंत्रण प्लेटफ़ॉर्म',
    studioName: 'RK Studio',
    studioTagline: 'शुभ विवाह आमंत्रण प्लेटफ़ॉर्म',
    seoDescription:
      'शाही हिंदी विवाह पत्रिका, AI कार्ड स्कैनर, परिवारजन एडिटर, लाइव काउंटडाउन, गैलरी और RSVP।',
    defaultWeddingSlug: 'rajaram-pooja',
    announcementEnabled: false,
    announcementText: '',
    allowPublicProjectCreation: true,
    support: { ...DEFAULT_SUPPORT_CONFIG },
    updatedAt: nowIso,
    updatedBy: 'system',
  };

  const features = createInitialFeatures(nowIso);

  const maintenance: MaintenanceConfig = {
    enabled: false,
    headline: 'वेबसाइट अपडेट चल रहा है',
    message:
      'हम आपके लिए नए फ़ीचर्स और बेहतर अनुभव तैयार कर रहे हैं। कृपया कुछ समय बाद पुनः पधारें। किसी भी ज़रूरी सहायता के लिए नीचे दिए संपर्क विकल्प उपयोग करें।',
    estimatedReturn: 'लगभग 30 मिनट में उपलब्ध',
    showSupportLinks: true,
    updatedAt: nowIso,
    updatedBy: 'system',
  };

  const baseSnapshot: ConfigSnapshot = structuredClone({
    settings,
    features,
    maintenance,
  });

  const versions: VersionRelease[] = [
    {
      id: 'rel-2-1-0',
      version: '2.1.0',
      title: 'Professional Admin Dashboard, Future Update System & Customer Support',
      releaseType: 'minor',
      notes: [
        'सुरक्षित सर्वर-साइड Admin Login व Role-Based Access Control जोड़ा गया।',
        'Website Settings, Feature Management, Maintenance Mode, Version History और Backup Management जोड़े गए।',
        'डायरेक्ट Call, WhatsApp और Gmail के साथ नया Customer Support सेक्शन जोड़ा गया।',
      ],
      createdAt: nowIso,
      createdBy: 'system',
      snapshot: structuredClone(baseSnapshot),
    },
    {
      id: 'rel-2-0-0',
      version: '2.0.0',
      title: 'Floral Patrika PNG Export & Per-Card Gallery Replacement',
      releaseType: 'major',
      notes: [
        'फ्लोरल व शुभ हाथ वाली पत्रिका बैकग्राउंड के साथ PNG डाउनलोड जोड़ा गया।',
        'गैलरी की हर इमेज को सीधे बदलने, क्रॉप और रिसाइज़ करने की सुविधा जोड़ी गई।',
      ],
      createdAt: '2026-12-04T08:20:00.000Z',
      createdBy: 'system',
      snapshot: structuredClone(baseSnapshot),
    },
    {
      id: 'rel-1-5-0',
      version: '1.5.0',
      title: 'Customizable 1–15 Family Sections & Royal Hero Stationery UI',
      releaseType: 'minor',
      notes: [
        'परिवारजन सेक्शन को 1 से 15 कस्टम भागों व हिंदी प्रीसेट्स के साथ अपग्रेड किया गया।',
        'फ्रंट कपल फोटो के लिए इंटरैक्टिव क्रॉप व रिसाइज़ मोडल जोड़ा गया।',
      ],
      createdAt: '2026-12-04T06:00:00.000Z',
      createdBy: 'system',
      snapshot: structuredClone(baseSnapshot),
    },
    {
      id: 'rel-1-0-0',
      version: '1.0.0',
      title: 'Initial RK Studio Wedding Platform Release',
      releaseType: 'major',
      notes: [
        'मुख्य शुभ विवाह पत्रिका, AI कार्ड स्कैनर, कार्यक्रम, गैलरी, गीत ट्रिमर और RSVP लॉन्च।',
      ],
      createdAt: '2026-12-01T00:00:00.000Z',
      createdBy: 'system',
      snapshot: structuredClone(baseSnapshot),
    },
  ];

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    currentVersion: '2.1.0',
    settings,
    features,
    maintenance,
    versions,
    auditLogs: [
      {
        id: 'aud-init',
        timestamp: nowIso,
        actorEmail: 'system',
        actorRole: 'super_admin',
        action: 'SYSTEM_INIT',
        target: 'platform-store',
        summary: 'Admin Dashboard व Future Update System v2.1.0 प्रारंभ हुआ (पुराना डेटा सुरक्षित)।',
      },
    ],
  };
}

export function createAdminModule(options: AdminModuleOptions) {
  const authFile = path.join(options.dataDir, 'admin-auth.json');
  const platformFile = path.join(options.dataDir, 'platform-store.json');
  const backupsDir = path.resolve(options.dataDir, 'backups');

  function ensureAuthStore(): AdminAuthStore {
    if (!fs.existsSync(authFile)) {
      const initial: AdminAuthStore = {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        users: [],
      };
      writeJsonAtomic(authFile, initial);
      return initial;
    }
    try {
      const raw = fs.readFileSync(authFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AdminAuthStore>;
      if (parsed && Array.isArray(parsed.users)) {
        return {
          schemaVersion: Number(parsed.schemaVersion) || CURRENT_SCHEMA_VERSION,
          users: parsed.users,
        };
      }
    } catch {
      // Fall through safely without crashing server
    }
    return { schemaVersion: CURRENT_SCHEMA_VERSION, users: [] };
  }

  function saveAuthStore(store: AdminAuthStore): void {
    writeJsonAtomic(authFile, store);
  }

  function ensurePlatformStore(): PlatformStore {
    if (!fs.existsSync(platformFile)) {
      const initial = createInitialPlatformStore();
      writeJsonAtomic(platformFile, initial);
      return initial;
    }
    try {
      const raw = fs.readFileSync(platformFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PlatformStore>;
      if (parsed && parsed.settings && Array.isArray(parsed.features)) {
        const defaults = createInitialPlatformStore();
        return {
          schemaVersion: Number(parsed.schemaVersion) || CURRENT_SCHEMA_VERSION,
          currentVersion: cleanText(parsed.currentVersion, 32) || defaults.currentVersion,
          settings: {
            ...defaults.settings,
            ...parsed.settings,
            support: {
              ...DEFAULT_SUPPORT_CONFIG,
              ...(parsed.settings.support || {}),
            },
          },
          features: parsed.features,
          maintenance: {
            ...defaults.maintenance,
            ...(parsed.maintenance || {}),
          },
          versions: Array.isArray(parsed.versions) ? parsed.versions : defaults.versions,
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        };
      }
    } catch {
      // Recreate defaults only if file is unreadable
    }
    const fallback = createInitialPlatformStore();
    writeJsonAtomic(platformFile, fallback);
    return fallback;
  }

  function savePlatformStore(store: PlatformStore): void {
    writeJsonAtomic(platformFile, store);
  }

  function recordAudit(
    store: PlatformStore,
    session: Pick<ActiveSession, 'email' | 'role'>,
    action: string,
    target: string,
    summary: string
  ): void {
    const entry: AdminAuditEntry = {
      id: `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      timestamp: new Date().toISOString(),
      actorEmail: session.email,
      actorRole: session.role,
      action: cleanText(action, 48),
      target: cleanText(target, 80),
      summary: cleanText(summary, 240),
    };
    store.auditLogs.unshift(entry);
    if (store.auditLogs.length > 150) {
      store.auditLogs = store.auditLogs.slice(0, 150);
    }
  }

  function resolveBackupPath(fileName: string): string | null {
    const cleaned = fileName.trim();
    if (!BACKUP_FILENAME_REGEX.test(cleaned)) return null;
    const resolved = path.resolve(backupsDir, cleaned);
    if (!resolved.startsWith(backupsDir + path.sep)) return null;
    return resolved;
  }

  function createBackupSnapshot(
    label: string,
    actorEmail: string,
    projects: WeddingProject[],
    store: PlatformStore
  ): BackupMetadata {
    if (!fs.existsSync(backupsDir)) {
      fs.mkdirSync(backupsDir, { recursive: true });
    }
    const now = new Date();
    const stamp = now
      .toISOString()
      .replace(/[-:T]/g, '')
      .slice(0, 14);
    const idHex = crypto.randomBytes(3).toString('hex');
    const safeTag = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24);
    const fileName = `backup-${stamp}-${safeTag || 'snap'}-${idHex}.json`;
    const resolved = resolveBackupPath(fileName);
    if (!resolved) {
      throw new Error('Could not generate a valid backup filename.');
    }

    const rsvpCount = projects.reduce((sum, p) => sum + (p.rsvps?.length || 0), 0);
    const payload: BackupPayload = {
      backupId: `bkp-${stamp}-${idHex}`,
      label: cleanText(label, 80) || 'Manual Backup',
      createdAt: now.toISOString(),
      createdBy: actorEmail,
      appVersion: store.currentVersion,
      schemaVersion: store.schemaVersion,
      projectsCount: projects.length,
      rsvpCount,
      projects: structuredClone(projects),
      platform: {
        schemaVersion: store.schemaVersion,
        currentVersion: store.currentVersion,
        settings: structuredClone(store.settings),
        features: structuredClone(store.features),
        maintenance: structuredClone(store.maintenance),
        versions: structuredClone(store.versions.slice(0, 30)),
      },
    };

    const jsonText = JSON.stringify(payload, null, 2);
    fs.writeFileSync(resolved, jsonText, 'utf8');
    const stat = fs.statSync(resolved);

    return {
      fileName,
      backupId: payload.backupId,
      label: payload.label,
      createdAt: payload.createdAt,
      createdBy: payload.createdBy,
      appVersion: payload.appVersion,
      schemaVersion: payload.schemaVersion,
      projectsCount: payload.projectsCount,
      rsvpCount: payload.rsvpCount,
      sizeBytes: stat.size,
    };
  }

  function listBackups(): BackupMetadata[] {
    if (!fs.existsSync(backupsDir)) return [];
    const entries = fs.readdirSync(backupsDir);
    const list: BackupMetadata[] = [];
    for (const name of entries) {
      const resolved = resolveBackupPath(name);
      if (!resolved) continue;
      try {
        const stat = fs.statSync(resolved);
        if (!stat.isFile()) continue;
        const raw = fs.readFileSync(resolved, 'utf8');
        const parsed = JSON.parse(raw) as Partial<BackupPayload>;
        list.push({
          fileName: name,
          backupId: cleanText(parsed.backupId, 60) || name,
          label: cleanText(parsed.label, 80) || 'Saved Backup',
          createdAt: cleanText(parsed.createdAt, 40) || stat.mtime.toISOString(),
          createdBy: cleanText(parsed.createdBy, 120) || 'admin',
          appVersion: cleanText(parsed.appVersion, 32) || '2.1.0',
          schemaVersion: Number(parsed.schemaVersion) || 1,
          projectsCount: Array.isArray(parsed.projects)
            ? parsed.projects.length
            : Number(parsed.projectsCount) || 0,
          rsvpCount: Number(parsed.rsvpCount) || 0,
          sizeBytes: stat.size,
        });
      } catch {
        // Ignore corrupted stray file
      }
    }
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  function toPublicUser(user: StoredAdminUser): AdminUserPublic {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      active: user.active,
      isEnvControlled: false,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
    };
  }

  function buildPublicSiteConfig(store: PlatformStore): PublicSiteConfig {
    const featureMap: Record<string, boolean> = {};
    for (const feat of store.features) {
      featureMap[feat.key] = Boolean(feat.enabled);
    }
    return {
      currentVersion: store.currentVersion,
      settings: store.settings,
      featureMap,
      maintenance: store.maintenance,
    };
  }

  function getVerifiedAdminSession(req: Request): ActiveSession | null {
    const token = extractBearerToken(req);
    if (!token) return null;
    const session = verifySessionToken(token);
    if (!session) return null;
    if (!session.isEnvControlled) {
      const authStore = ensureAuthStore();
      const user = authStore.users.find((u) => u.id === session.userId);
      if (!user || !user.active) {
        activeSessions.delete(session.id);
        return null;
      }
      session.role = user.role;
      session.name = user.name;
      session.email = user.email;
    }
    return session;
  }

  function requireAdmin(allowedRoles?: AdminRole[]) {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      const session = getVerifiedAdminSession(req);
      if (!session) {
        res.status(401).json({
          error: 'कृपया पहले सुरक्षित Admin खाते से लॉगिन करें।',
        });
        return;
      }
      if (allowedRoles && !allowedRoles.includes(session.role)) {
        res.status(403).json({
          error: 'इस कार्य के लिए पर्याप्त Admin अनुमति (Permission) नहीं है।',
        });
        return;
      }
      req.adminSession = session;
      next();
    };
  }

  function checkLoginRateLimit(ip: string): { allowed: boolean; retryMin: number } {
    const now = Date.now();
    const rec = loginAttempts.get(ip);
    if (!rec || now > rec.resetAt) {
      return { allowed: true, retryMin: 0 };
    }
    if (rec.count >= LOGIN_MAX_ATTEMPTS) {
      const retryMin = Math.max(1, Math.ceil((rec.resetAt - now) / 60000));
      return { allowed: false, retryMin };
    }
    return { allowed: true, retryMin: 0 };
  }

  function recordFailedLogin(ip: string): void {
    const now = Date.now();
    const rec = loginAttempts.get(ip);
    if (!rec || now > rec.resetAt) {
      loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
      return;
    }
    rec.count += 1;
  }

  function clearFailedLogins(ip: string): void {
    loginAttempts.delete(ip);
  }

  function issueSession(user: {
    id: string;
    email: string;
    name: string;
    role: AdminRole;
    isEnvControlled: boolean;
  }): { token: string; expiresAt: string; publicUser: AdminUserPublic } {
    const sessionId = crypto.randomBytes(24).toString('base64url');
    const now = Date.now();
    const session: ActiveSession = {
      id: sessionId,
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      isEnvControlled: user.isEnvControlled,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };
    activeSessions.set(sessionId, session);
    const token = signSessionToken(sessionId);
    return {
      token,
      expiresAt: new Date(session.expiresAt).toISOString(),
      publicUser: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        active: true,
        isEnvControlled: user.isEnvControlled,
        createdAt: new Date(now).toISOString(),
        lastLoginAt: new Date(now).toISOString(),
      },
    };
  }

  function revokeUserSessions(userId: string): void {
    for (const [id, sess] of activeSessions.entries()) {
      if (sess.userId === userId) {
        activeSessions.delete(id);
      }
    }
  }

  function validateBackupProjects(raw: unknown): WeddingProject[] | null {
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > 200) return null;
    const cleaned = stripDangerousKeys(raw) as WeddingProject[];
    for (const proj of cleaned) {
      if (
        !proj ||
        typeof proj !== 'object' ||
        typeof proj.slug !== 'string' ||
        !proj.slug.trim() ||
        typeof proj.groomName !== 'string' ||
        typeof proj.brideName !== 'string'
      ) {
        return null;
      }
    }
    return cleaned;
  }

  function applyRestorePayload(
    payload: Partial<BackupPayload>,
    scope: 'all' | 'config_only' | 'projects_only',
    session: ActiveSession
  ): { restoredProjects: boolean; restoredConfig: boolean; safetyBackup: BackupMetadata } {
    const currentProjects = options.ensureProjects();
    const currentStore = ensurePlatformStore();

    // Always create an automatic pre-restore safety snapshot first!
    const safetyBackup = createBackupSnapshot(
      'auto-pre-restore',
      session.email,
      currentProjects,
      currentStore
    );

    let restoredProjects = false;
    let restoredConfig = false;

    if (scope === 'all' || scope === 'projects_only') {
      const validProjects = validateBackupProjects(payload.projects);
      if (!validProjects) {
        throw new Error('बैकअप में वैध विवाह प्रोजेक्ट डेटा नहीं मिला।');
      }
      options.saveProjects(validProjects);
      restoredProjects = true;
    }

    if (scope === 'all' || scope === 'config_only') {
      const rawPlatform = payload.platform ? stripDangerousKeys(payload.platform) : null;
      if (!rawPlatform || !rawPlatform.settings || !Array.isArray(rawPlatform.features)) {
        throw new Error('बैकअप में वैध वेबसाइट सेटिंग्स डेटा नहीं मिला।');
      }
      const nextStore = ensurePlatformStore();
      nextStore.currentVersion =
        cleanText(rawPlatform.currentVersion, 32) || nextStore.currentVersion;
      nextStore.settings = {
        ...nextStore.settings,
        ...rawPlatform.settings,
        support: {
          ...DEFAULT_SUPPORT_CONFIG,
          ...(rawPlatform.settings.support || {}),
        },
        updatedAt: new Date().toISOString(),
        updatedBy: session.email,
      };
      nextStore.features = rawPlatform.features.slice(0, 60).map((f) => ({
        key: cleanText(f.key, 48),
        name: cleanText(f.name, 80) || cleanText(f.key, 48),
        description: cleanText(f.description, 260),
        category: VALID_CATEGORIES.has(f.category) ? f.category : 'upcoming',
        stage: VALID_STAGES.has(f.stage) ? f.stage : 'planned',
        enabled: Boolean(f.enabled),
        version: cleanText(f.version, 24) || '1.0.0',
        isSystem: Boolean(f.isSystem),
        rolloutNotes: cleanText(f.rolloutNotes, 220),
        updatedAt: cleanText(f.updatedAt, 40) || new Date().toISOString(),
        updatedBy: cleanText(f.updatedBy, 120) || session.email,
      })).filter((f) => FEATURE_KEY_REGEX.test(f.key));

      if (rawPlatform.maintenance) {
        nextStore.maintenance = {
          ...nextStore.maintenance,
          ...rawPlatform.maintenance,
          enabled: Boolean(rawPlatform.maintenance.enabled),
          updatedAt: new Date().toISOString(),
          updatedBy: session.email,
        };
      }
      recordAudit(
        nextStore,
        session,
        'BACKUP_RESTORED',
        cleanText(payload.backupId, 60) || 'imported',
        `बैकअप रीस्टोर (${scope}) — सुरक्षा बैकअप: ${safetyBackup.fileName}`
      );
      savePlatformStore(nextStore);
      restoredConfig = true;
    } else if (restoredProjects) {
      const nextStore = ensurePlatformStore();
      recordAudit(
        nextStore,
        session,
        'BACKUP_RESTORED',
        cleanText(payload.backupId, 60) || 'imported',
        `प्रोजेक्ट डेटा रीस्टोर किया गया — सुरक्षा बैकअप: ${safetyBackup.fileName}`
      );
      savePlatformStore(nextStore);
    }

    return { restoredProjects, restoredConfig, safetyBackup };
  }

  function mountRoutes(app: Express): void {
    // Public non-sensitive site configuration endpoint
    app.get('/api/site-config', (_req: Request, res: Response) => {
      const store = ensurePlatformStore();
      res.json({ config: buildPublicSiteConfig(store) });
    });

    // Check auth initialization & current bearer session status
    app.get('/api/admin/auth/status', (req: Request, res: Response) => {
      const envCreds = getEnvAdminCredentials();
      const authStore = ensureAuthStore();
      const session = getVerifiedAdminSession(req);
      const status: AdminAuthStatus = {
        initialized: Boolean(envCreds) || authStore.users.length > 0,
        envControlled: Boolean(envCreds),
        authenticated: Boolean(session),
        user: session
          ? {
              id: session.userId,
              name: session.name,
              email: session.email,
              role: session.role,
              active: true,
              isEnvControlled: session.isEnvControlled,
              createdAt: new Date(session.createdAt).toISOString(),
              lastLoginAt: new Date(session.createdAt).toISOString(),
            }
          : null,
      };
      res.json(status);
    });

    // One-time atomic first-run admin setup (locks permanently once claimed OR if ADMIN_PASSWORD env is set)
    app.post('/api/admin/auth/setup', (req: Request, res: Response) => {
      const envCreds = getEnvAdminCredentials();
      if (envCreds) {
        res.status(403).json({
          error: 'Admin पासवर्ड पहले से सर्वर Secrets (ADMIN_PASSWORD) द्वारा नियंत्रित है। कृपया सीधे लॉगिन करें।',
        });
        return;
      }

      const authStore = ensureAuthStore();
      if (authStore.users.length > 0) {
        res.status(403).json({
          error: 'Admin खाता पहले ही सेटअप किया जा चुका है। कृपया अपने ईमेल व पासवर्ड से लॉगिन करें।',
        });
        return;
      }

      const body = (req.body || {}) as {
        name?: string;
        email?: string;
        password?: string;
      };
      const name = cleanText(body.name, 60) || 'Super Admin';
      const email = cleanEmail(body.email);
      const password = typeof body.password === 'string' ? body.password : '';

      if (!EMAIL_REGEX.test(email)) {
        res.status(400).json({ error: 'कृपया एक सही ईमेल पता दर्ज करें।' });
        return;
      }
      if (password.length < 8 || password.length > 128) {
        res.status(400).json({
          error: 'पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।',
        });
        return;
      }

      const { salt, hash } = hashPassword(password);
      const nowIso = new Date().toISOString();
      const newAdmin: StoredAdminUser = {
        id: `usr-${crypto.randomBytes(6).toString('hex')}`,
        name,
        email,
        role: 'super_admin',
        active: true,
        passwordSalt: salt,
        passwordHash: hash,
        createdAt: nowIso,
        lastLoginAt: nowIso,
      };

      authStore.users.push(newAdmin);
      saveAuthStore(authStore);

      const issued = issueSession({
        id: newAdmin.id,
        email: newAdmin.email,
        name: newAdmin.name,
        role: newAdmin.role,
        isEnvControlled: false,
      });

      const store = ensurePlatformStore();
      recordAudit(
        store,
        { email: newAdmin.email, role: newAdmin.role },
        'ADMIN_SETUP',
        newAdmin.email,
        'प्रथम-बार Super Admin खाता सुरक्षित रूप से सेटअप व लॉक किया गया।'
      );
      savePlatformStore(store);

      res.status(201).json({
        token: issued.token,
        expiresAt: issued.expiresAt,
        user: toPublicUser(newAdmin),
      });
    });

    // Secure Admin Login (env ADMIN_PASSWORD always overrides any fallback hash)
    app.post('/api/admin/auth/login', (req: Request, res: Response) => {
      const clientIp =
        (typeof req.headers['x-forwarded-for'] === 'string'
          ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
          : '') ||
        req.socket.remoteAddress ||
        'unknown';

      const rate = checkLoginRateLimit(clientIp);
      if (!rate.allowed) {
        res.status(429).json({
          error: `बहुत अधिक असफल लॉगिन प्रयास। कृपया ${rate.retryMin} मिनट बाद प्रयास करें।`,
        });
        return;
      }

      const body = (req.body || {}) as { email?: string; password?: string };
      const email = cleanEmail(body.email);
      const password = typeof body.password === 'string' ? body.password : '';

      if (!email || !password) {
        res.status(400).json({ error: 'कृपया ईमेल और पासवर्ड दोनों दर्ज करें।' });
        return;
      }

      const envCreds = getEnvAdminCredentials();
      const authStore = ensureAuthStore();

      // 1. Check env-configured super admin first (overrides any fallback hash)
      if (envCreds && timingSafeStringEqual(email, envCreds.email)) {
        if (timingSafeStringEqual(password, envCreds.password)) {
          clearFailedLogins(clientIp);
          const issued = issueSession({
            id: 'env-super-admin',
            email: envCreds.email,
            name: 'Primary Super Admin',
            role: 'super_admin',
            isEnvControlled: true,
          });
          const store = ensurePlatformStore();
          recordAudit(
            store,
            { email: envCreds.email, role: 'super_admin' },
            'ADMIN_LOGIN',
            envCreds.email,
            'सर्वर Secrets द्वारा सत्यापित Admin लॉगिन।'
          );
          savePlatformStore(store);
          res.json({
            token: issued.token,
            expiresAt: issued.expiresAt,
            user: issued.publicUser,
          });
          return;
        }
        recordFailedLogin(clientIp);
        res.status(401).json({ error: 'अमान्य ईमेल या पासवर्ड।' });
        return;
      }

      // 2. Check hashed stored users (skipping first-run super admin email if overridden by env above)
      const user = authStore.users.find((u) => u.email === email);
      if (!user || !user.active) {
        recordFailedLogin(clientIp);
        res.status(401).json({ error: 'अमान्य ईमेल या पासवर्ड।' });
        return;
      }

      if (!verifyPasswordHash(password, user.passwordSalt, user.passwordHash)) {
        recordFailedLogin(clientIp);
        res.status(401).json({ error: 'अमान्य ईमेल या पासवर्ड।' });
        return;
      }

      clearFailedLogins(clientIp);
      user.lastLoginAt = new Date().toISOString();
      saveAuthStore(authStore);

      const issued = issueSession({
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        isEnvControlled: false,
      });

      const store = ensurePlatformStore();
      recordAudit(
        store,
        { email: user.email, role: user.role },
        'ADMIN_LOGIN',
        user.email,
        `${user.name} (${user.role}) ने डैशबोर्ड में लॉगिन किया।`
      );
      savePlatformStore(store);

      res.json({
        token: issued.token,
        expiresAt: issued.expiresAt,
        user: toPublicUser(user),
      });
    });

    // Logout & invalidate current token
    app.post('/api/admin/auth/logout', requireAdmin(), (req: AuthenticatedRequest, res: Response) => {
      const session = req.adminSession!;
      activeSessions.delete(session.id);
      const store = ensurePlatformStore();
      recordAudit(store, session, 'ADMIN_LOGOUT', session.email, 'सत्र सुरक्षित रूप से समाप्त किया गया।');
      savePlatformStore(store);
      res.json({ ok: true });
    });

    // Change own password
    app.post(
      '/api/admin/auth/change-password',
      requireAdmin(),
      (req: AuthenticatedRequest, res: Response) => {
        const session = req.adminSession!;
        if (session.isEnvControlled) {
          res.status(400).json({
            error: 'यह खाता सर्वर Secrets (ADMIN_PASSWORD) से नियंत्रित है। पासवर्ड बदलने के लिए Settings → Secrets में ADMIN_PASSWORD अपडेट करें।',
          });
          return;
        }
        const body = (req.body || {}) as {
          currentPassword?: string;
          newPassword?: string;
        };
        const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
        const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
        if (newPassword.length < 8 || newPassword.length > 128) {
          res.status(400).json({ error: 'नया पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।' });
          return;
        }

        const authStore = ensureAuthStore();
        const user = authStore.users.find((u) => u.id === session.userId);
        if (!user || !verifyPasswordHash(currentPassword, user.passwordSalt, user.passwordHash)) {
          res.status(401).json({ error: 'वर्तमान पासवर्ड सही नहीं है।' });
          return;
        }

        const { salt, hash } = hashPassword(newPassword);
        user.passwordSalt = salt;
        user.passwordHash = hash;
        saveAuthStore(authStore);

        const store = ensurePlatformStore();
        recordAudit(
          store,
          session,
          'PASSWORD_CHANGED',
          user.email,
          'Admin पासवर्ड सफलतापूर्वक अपडेट किया गया।'
        );
        savePlatformStore(store);

        res.json({ ok: true });
      }
    );

    // Dashboard full overview & state bootstrap
    app.get('/api/admin/dashboard', requireAdmin(), (_req: AuthenticatedRequest, res: Response) => {
      const store = ensurePlatformStore();
      const authStore = ensureAuthStore();
      const projects = options.ensureProjects();
      const backups = listBackups();
      const envCreds = getEnvAdminCredentials();

      const totalRsvps = projects.reduce((sum, p) => sum + (p.rsvps?.length || 0), 0);
      const totalGuests = projects.reduce(
        (sum, p) =>
          sum + (p.rsvps || []).reduce((acc, r) => acc + (Number(r.guestCount) || 1), 0),
        0
      );

      const usersList: AdminUserPublic[] = authStore.users.map(toPublicUser);
      if (envCreds && !usersList.some((u) => u.email === envCreds.email)) {
        usersList.unshift({
          id: 'env-super-admin',
          name: 'Primary Super Admin (Secrets)',
          email: envCreds.email,
          role: 'super_admin',
          active: true,
          isEnvControlled: true,
          createdAt: store.versions[store.versions.length - 1]?.createdAt || new Date().toISOString(),
          lastLoginAt: null,
        });
      }

      const projectOverviews: AdminProjectOverview[] = projects.map((p) => ({
        slug: p.slug,
        studioName: p.studioName,
        groomName: p.groomName,
        brideName: p.brideName,
        weddingDateDisplay: p.weddingDateDisplay,
        venueName: p.venueName,
        venueCity: p.venueCity,
        planTier: p.planTier,
        rsvpCount: p.rsvps?.length || 0,
        totalGuests: (p.rsvps || []).reduce(
          (acc, r) => acc + (Number(r.guestCount) || 1),
          0
        ),
        hasCreatorKey: Boolean(p.creatorKey),
        createdAt: p.createdAt,
      }));

      const stats: AdminOverviewStats = {
        currentVersion: store.currentVersion,
        schemaVersion: store.schemaVersion,
        totalProjects: projects.length,
        totalRsvps,
        totalGuests,
        activeFeatures: store.features.filter((f) => f.enabled).length,
        totalFeatures: store.features.length,
        plannedFeatures: store.features.filter((f) => f.stage === 'planned' || f.stage === 'beta').length,
        totalUsers: usersList.length,
        activeUsers: usersList.filter((u) => u.active).length,
        totalBackups: backups.length,
        totalVersions: store.versions.length,
        maintenanceEnabled: store.maintenance.enabled,
        aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
        lastBackupAt: backups[0]?.createdAt || null,
      };

      res.json({
        stats,
        settings: store.settings,
        features: store.features,
        maintenance: store.maintenance,
        versions: store.versions,
        backups,
        users: usersList,
        projects: projectOverviews,
        auditLogs: store.auditLogs.slice(0, 80),
        publicConfig: buildPublicSiteConfig(store),
      });
    });

    // Update Website Settings (super_admin, admin)
    app.patch(
      '/api/admin/settings',
      requireAdmin(['super_admin', 'admin']),
      (req: AuthenticatedRequest, res: Response) => {
        const session = req.adminSession!;
        const body = stripDangerousKeys(req.body || {}) as Partial<WebsiteSettings>;
        const store = ensurePlatformStore();
        const projects = options.ensureProjects();

        const nextSupport = body.support || store.settings.support;
        const emailCandidate = cleanEmail(nextSupport.email) || store.settings.support.email;
        if (!EMAIL_REGEX.test(emailCandidate)) {
          res.status(400).json({ error: 'कृपया सही Customer Support Gmail / ईमेल पता दर्ज करें।' });
          return;
        }

        const mobileDigits =
          cleanPhoneDigits(nextSupport.mobileDisplay, false) ||
          store.settings.support.mobileDisplay;
        const callDigits =
          cleanPhoneDigits(nextSupport.callNumber, true) ||
          (mobileDigits.length === 10 ? `+91${mobileDigits}` : `+${mobileDigits}`);
        const waDigits =
          cleanPhoneDigits(nextSupport.whatsappNumber, false) ||
          (mobileDigits.length === 10 ? `91${mobileDigits}` : mobileDigits);

        const defaultSlugCandidate = cleanText(body.defaultWeddingSlug, 80).toLowerCase();
        const validDefaultSlug =
          defaultSlugCandidate && projects.some((p) => p.slug === defaultSlugCandidate)
            ? defaultSlugCandidate
            : store.settings.defaultWeddingSlug;

        store.settings = {
          siteTitle: cleanText(body.siteTitle, 120) || store.settings.siteTitle,
          studioName: cleanText(body.studioName, 60) || store.settings.studioName,
          studioTagline: cleanText(body.studioTagline, 120) || store.settings.studioTagline,
          seoDescription: cleanText(body.seoDescription, 260) || store.settings.seoDescription,
          defaultWeddingSlug: validDefaultSlug,
          announcementEnabled:
            typeof body.announcementEnabled === 'boolean'
              ? body.announcementEnabled
              : store.settings.announcementEnabled,
          announcementText:
            typeof body.announcementText === 'string'
              ? cleanText(body.announcementText, 220)
              : store.settings.announcementText,
          allowPublicProjectCreation:
            typeof body.allowPublicProjectCreation === 'boolean'
              ? body.allowPublicProjectCreation
              : store.settings.allowPublicProjectCreation,
          support: {
            mobileDisplay: mobileDigits,
            callNumber: callDigits.startsWith('+') ? callDigits : `+${callDigits}`,
            whatsappNumber: waDigits,
            email: emailCandidate,
            supportHours:
              cleanText(nextSupport.supportHours, 100) || store.settings.support.supportHours,
            headline:
              cleanText(nextSupport.headline, 120) || store.settings.support.headline,
            subtext:
              cleanText(nextSupport.subtext, 280) || store.settings.support.subtext,
          },
          updatedAt: new Date().toISOString(),
          updatedBy: session.email,
        };

        recordAudit(
          store,
          session,
          'SETTINGS_UPDATED',
          'website-settings',
          `वेबसाइट सेटिंग्स व सहायता संपर्क (${store.settings.studioName}) अपडेट किए गए।`
        );
        savePlatformStore(store);

        res.json({
          settings: store.settings,
          publicConfig: buildPublicSiteConfig(store),
        });
      }
    );

    // Feature Management: Add new future feature flag
    app.post(
      '/api/admin/features',
      requireAdmin(['super_admin', 'admin', 'editor']),
      (req: AuthenticatedRequest, res: Response) => {
        const session = req.adminSession!;
        const body = stripDangerousKeys(req.body || {}) as Partial<FeatureFlagItem>;
        const key = cleanText(body.key, 45);
        if (!FEATURE_KEY_REGEX.test(key)) {
          res.status(400).json({
            error: 'फ़ीचर Key अंग्रेज़ी अक्षर से शुरू होनी चाहिए (केवल अक्षर, अंक, _ या -, जैसे: liveStreaming)।',
          });
          return;
        }
        const name = cleanText(body.name, 80);
        if (!name) {
          res.status(400).json({ error: 'कृपया फ़ीचर का नाम दर्ज करें।' });
          return;
        }

        const store = ensurePlatformStore();
        if (store.features.some((f) => f.key.toLowerCase() === key.toLowerCase())) {
          res.status(409).json({ error: 'इस Key का फ़ीचर पहले से मौजूद है।' });
          return;
        }
        if (store.features.length >= 60) {
          res.status(400).json({ error: 'अधिकतम 60 फ़ीचर्स की सीमा पूरी हो चुकी है।' });
          return;
        }

        const version = cleanText(body.version, 24) || store.currentVersion;
        const newFeature: FeatureFlagItem = {
          key,
          name,
          description: cleanText(body.description, 260) || 'भविष्य के अपडेट हेतु पंजीकृत मॉड्यूल।',
          category: body.category && VALID_CATEGORIES.has(body.category) ? body.category : 'upcoming',
          stage: body.stage && VALID_STAGES.has(body.stage) ? body.stage : 'planned',
          enabled: Boolean(body.enabled),
          version,
          isSystem: false,
          rolloutNotes: cleanText(body.rolloutNotes, 220),
          updatedAt: new Date().toISOString(),
          updatedBy: session.email,
        };

        store.features.push(newFeature);
        recordAudit(
          store,
          session,
          'FEATURE_ADDED',
          newFeature.key,
          `नया फ़ीचर "${newFeature.name}" (${newFeature.stage}, v${newFeature.version}) जोड़ा गया।`
        );
        savePlatformStore(store);

        res.status(201).json({
          feature: newFeature,
          features: store.features,
          publicConfig: buildPublicSiteConfig(store),
        });
      }
    );

    // Feature Management: Update/toggle existing feature flag
    app.patch(
      '/api/admin/features/:key',
      requireAdmin(['super_admin', 'admin', 'editor']),
      (req: AuthenticatedRequest, res: Response) => {
        const session = req.adminSession!;
        const key = cleanText(req.params.key, 48);
        const body = stripDangerousKeys(req.body || {}) as Partial<FeatureFlagItem>;
        const store = ensurePlatformStore();
        const idx = store.features.findIndex((f) => f.key === key);
        if (idx === -1) {
          res.status(404).json({ error: 'फ़ीचर नहीं मिला।' });
          return;
        }

        const existing = store.features[idx];
        const updated: FeatureFlagItem = {
          ...existing,
          name: typeof body.name === 'string' && cleanText(body.name, 80) ? cleanText(body.name, 80) : existing.name,
          description:
            typeof body.description === 'string'
              ? cleanText(body.description, 260)
              : existing.description,
          category:
            body.category && VALID_CATEGORIES.has(body.category)
              ? body.category
              : existing.category,
          stage:
            body.stage && VALID_STAGES.has(body.stage) ? body.stage : existing.stage,
          enabled:
            typeof body.enabled === 'boolean' ? body.enabled : existing.enabled,
          version:
            typeof body.version === 'string' && cleanText(body.version, 24)
              ? cleanText(body.version, 24)
              : existing.version,
          rolloutNotes:
            typeof body.rolloutNotes === 'string'
              ? cleanText(body.rolloutNotes, 220)
              : existing.rolloutNotes,
          updatedAt: new Date().toISOString(),
          updatedBy: session.email,
        };

        store.features[idx] = updated;
        recordAudit(
          store,
          session,
          'FEATURE_UPDATED',
          updated.key,
          `फ़ीचर "${updated.name}" -> ${updated.enabled ? 'सक्रिय' : 'बंद'} (${updated.stage}, v${updated.version})`
        );
        savePlatformStore(store);

        res.json({
          feature: updated,
          features: store.features,
          publicConfig: buildPublicSiteConfig(store),
        });
      }
    );

    // Feature Management: Delete custom (non-system) feature flag
    app.delete(
      '/api/admin/features/:key',
      requireAdmin(['super_admin', 'admin']),
      (req: AuthenticatedRequest, res: Response) => {
        const session = req.adminSession!;
        const key = cleanText(req.params.key, 48);
        const store = ensurePlatformStore();
        const existing = store.features.find((f) => f.key === key);
        if (!existing) {
          res.status(404).json({ error: 'फ़ीचर नहीं मिला।' });
          return;
        }
        if (existing.isSystem) {
          res.status(400).json({
            error: 'कोर सिस्टम फ़ीचर हटाया नहीं जा सकता; आप इसे सुरक्षित रूप से बंद (Disable) कर सकते हैं।',
          });
          return;
        }
        store.features = store.features.filter((f) => f.key !== key);
        recordAudit(
          store,
          session,
          'FEATURE_REMOVED',
          key,
          `कस्टम फ़ीचर "${existing.name}" हटाया गया।`
        );
        savePlatformStore(store);

        res.json({
          features: store.features,
          publicConfig: buildPublicSiteConfig(store),
        });
      }
    );

    // Maintenance Mode Update
    app.patch(
      '/api/admin/maintenance',
      requireAdmin(['super_admin', 'admin']),
      (req: AuthenticatedRequest, res: Response) => {
        const session = req.adminSession!;
        const body = stripDangerousKeys(req.body || {}) as Partial<MaintenanceConfig>;
        const store = ensurePlatformStore();

        store.maintenance = {
          enabled:
            typeof body.enabled === 'boolean' ? body.enabled : store.maintenance.enabled,
          headline: cleanText(body.headline, 120) || store.maintenance.headline,
          message: cleanText(body.message, 360) || store.maintenance.message,
          estimatedReturn:
            typeof body.estimatedReturn === 'string'
              ? cleanText(body.estimatedReturn, 100)
              : store.maintenance.estimatedReturn,
          showSupportLinks:
            typeof body.showSupportLinks === 'boolean'
              ? body.showSupportLinks
              : store.maintenance.showSupportLinks,
          updatedAt: new Date().toISOString(),
          updatedBy: session.email,
        };

        recordAudit(
          store,
          session,
          'MAINTENANCE_TOGGLED',
          'maintenance-mode',
          `Maintenance Mode ${store.maintenance.enabled ? 'चालू (ON)' : 'बंद (OFF)'} किया गया।`
        );
        savePlatformStore(store);

        res.json({
          maintenance: store.maintenance,
          publicConfig: buildPublicSiteConfig(store),
        });
      }
    );

    // User Management: Create new team/admin user
    app.post(
      '/api/admin/users',
      requireAdmin(['super_admin', 'admin']),
      (req: AuthenticatedRequest, res: Response) => {
        const session = req.adminSession!;
        const body = stripDangerousKeys(req.body || {}) as {
          name?: string;
          email?: string;
          password?: string;
          role?: AdminRole;
        };
        const name = cleanText(body.name, 60);
        const email = cleanEmail(body.email);
        const password = typeof body.password === 'string' ? body.password : '';
        const role: AdminRole =
          body.role && VALID_ROLES.has(body.role) ? body.role : 'editor';

        if (!name) {
          res.status(400).json({ error: 'कृपया उपयोगकर्ता का नाम लिखें।' });
          return;
        }
        if (!EMAIL_REGEX.test(email)) {
          res.status(400).json({ error: 'कृपया सही ईमेल पता लिखें।' });
          return;
        }
        if (password.length < 8 || password.length > 128) {
          res.status(400).json({ error: 'पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।' });
          return;
        }
        if (role === 'super_admin' && session.role !== 'super_admin') {
          res.status(403).json({
            error: 'केवल Super Admin ही नया Super Admin बना सकता है।',
          });
          return;
        }

        const envCreds = getEnvAdminCredentials();
        if (envCreds && envCreds.email === email) {
          res.status(409).json({ error: 'यह ईमेल पहले से प्राथमिक Admin के रूप में आरक्षित है।' });
          return;
        }

        const authStore = ensureAuthStore();
        if (authStore.users.some((u) => u.email === email)) {
          res.status(409).json({ error: 'इस ईमेल से खाता पहले से मौजूद है।' });
          return;
        }
        if (authStore.users.length >= 40) {
          res.status(400).json({ error: 'अधिकतम 40 Admin/टीम खातों की सीमा पूरी है।' });
          return;
        }

        const { salt, hash } = hashPassword(password);
        const newUser: StoredAdminUser = {
          id: `usr-${crypto.randomBytes(6).toString('hex')}`,
          name,
          email,
          role,
          active: true,
          passwordSalt: salt,
          passwordHash: hash,
          createdAt: new Date().toISOString(),
          lastLoginAt: null,
        };
        authStore.users.push(newUser);
        saveAuthStore(authStore);

        const store = ensurePlatformStore();
        recordAudit(
          store,
          session,
          'USER_CREATED',
          newUser.email,
          `नया खाता "${newUser.name}" (${newUser.role}) बनाया गया।`
        );
        savePlatformStore(store);

        res.status(201).json({ user: toPublicUser(newUser) });
      }
    );

    // User Management: Update role / active status / reset password
    app.patch(
      '/api/admin/users/:id',
      requireAdmin(['super_admin', 'admin']),
      (req: AuthenticatedRequest, res: Response) => {
        const session = req.adminSession!;
        const targetId = cleanText(req.params.id, 60);
        if (targetId === 'env-super-admin') {
          res.status(400).json({
            error: 'Secrets द्वारा नियंत्रित प्राथमिक Admin खाते को यहाँ से बदला नहीं जा सकता।',
          });
          return;
        }

        const authStore = ensureAuthStore();
        const idx = authStore.users.findIndex((u) => u.id === targetId);
        if (idx === -1) {
          res.status(404).json({ error: 'उपयोगकर्ता नहीं मिला।' });
          return;
        }
        const target = authStore.users[idx];

        if (target.role === 'super_admin' && session.role !== 'super_admin') {
          res.status(403).json({ error: 'Super Admin खाते में केवल Super Admin बदलाव कर सकता है।' });
          return;
        }

        const body = stripDangerousKeys(req.body || {}) as {
          name?: string;
          role?: AdminRole;
          active?: boolean;
          resetPassword?: string;
        };

        if (target.id === session.userId && body.active === false) {
          res.status(400).json({ error: 'आप अपना स्वयं का सक्रिय खाता निष्क्रिय नहीं कर सकते।' });
          return;
        }

        if (body.role && VALID_ROLES.has(body.role)) {
          if (body.role === 'super_admin' && session.role !== 'super_admin') {
            res.status(403).json({ error: 'केवल Super Admin ही यह भूमिका दे सकता है।' });
            return;
          }
          if (
            target.role === 'super_admin' &&
            body.role !== 'super_admin' &&
            !getEnvAdminCredentials() &&
            authStore.users.filter((u) => u.role === 'super_admin' && u.active).length <= 1
          ) {
            res.status(400).json({ error: 'कम से कम एक सक्रिय Super Admin रहना अनिवार्य है।' });
            return;
          }
          target.role = body.role;
        }

        if (typeof body.name === 'string' && cleanText(body.name, 60)) {
          target.name = cleanText(body.name, 60);
        }

        if (typeof body.active === 'boolean') {
          if (
            !body.active &&
            target.role === 'super_admin' &&
            !getEnvAdminCredentials() &&
            authStore.users.filter((u) => u.role === 'super_admin' && u.active).length <= 1
          ) {
            res.status(400).json({ error: 'कम से कम एक सक्रिय Super Admin रहना अनिवार्य है।' });
            return;
          }
          target.active = body.active;
          if (!body.active) {
            revokeUserSessions(target.id);
          }
        }

        if (typeof body.resetPassword === 'string' && body.resetPassword.length > 0) {
          if (body.resetPassword.length < 8 || body.resetPassword.length > 128) {
            res.status(400).json({ error: 'नया पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।' });
            return;
          }
          const { salt, hash } = hashPassword(body.resetPassword);
          target.passwordSalt = salt;
          target.passwordHash = hash;
          revokeUserSessions(target.id);
        }

        saveAuthStore(authStore);

        const store = ensurePlatformStore();
        recordAudit(
          store,
          session,
          'USER_UPDATED',
          target.email,
          `खाता "${target.name}" (${target.role}, ${target.active ? 'सक्रिय' : 'निष्क्रिय'}) अपडेट हुआ।`
        );
        savePlatformStore(store);

        res.json({ user: toPublicUser(target) });
      }
    );

    // User Management: Delete non-self user
    app.delete(
      '/api/admin/users/:id',
      requireAdmin(['super_admin']),
      (req: AuthenticatedRequest, res: Response) => {
        const session = req.adminSession!;
        const targetId = cleanText(req.params.id, 60);
        if (targetId === session.userId || targetId === 'env-super-admin') {
          res.status(400).json({ error: 'यह खाता हटाया नहीं जा सकता।' });
          return;
        }
        const authStore = ensureAuthStore();
        const target = authStore.users.find((u) => u.id === targetId);
        if (!target) {
          res.status(404).json({ error: 'उपयोगकर्ता नहीं मिला।' });
          return;
        }
        authStore.users = authStore.users.filter((u) => u.id !== targetId);
        revokeUserSessions(target.id);
        saveAuthStore(authStore);

        const store = ensurePlatformStore();
        recordAudit(
          store,
          session,
          'USER_DELETED',
          target.email,
          `खाता "${target.name}" हटाया गया।`
        );
        savePlatformStore(store);

        res.json({ ok: true });
      }
    );

    // Rotate/generate private edit key for an existing wedding project (preserves all project data!)
    app.post(
      '/api/admin/projects/:slug/rotate-key',
      requireAdmin(['super_admin', 'admin']),
      (req: AuthenticatedRequest, res: Response) => {
        const session = req.adminSession!;
        const slug = cleanText(req.params.slug, 80).toLowerCase();
        const projects = options.ensureProjects();
        const project = projects.find((p) => p.slug === slug);
        if (!project) {
          res.status(404).json({ error: 'विवाह प्रोजेक्ट नहीं मिला।' });
          return;
        }
        const newKey = crypto.randomBytes(18).toString('hex');
        project.creatorKey = newKey;
        options.saveProjects(projects);

        const store = ensurePlatformStore();
        recordAudit(
          store,
          session,
          'PROJECT_KEY_ROTATED',
          slug,
          `प्रोजेक्ट "${project.groomName} & ${project.brideName}" का नया प्राइवेट एडिट लिंक जारी हुआ।`
        );
        savePlatformStore(store);

        res.json({ slug, creatorKey: newKey });
      }
    );

    // Version History: Publish new release with config snapshot
    app.post(
      '/api/admin/versions',
      requireAdmin(['super_admin', 'admin']),
      (req: AuthenticatedRequest, res: Response) => {
        const session = req.adminSession!;
        const body = stripDangerousKeys(req.body || {}) as {
          version?: string;
          title?: string;
          releaseType?: ReleaseType;
          notes?: string[] | string;
          autoBackup?: boolean;
        };
        const rawVersion = cleanText(body.version, 32).replace(/^v/i, '');
        if (!SEMVER_REGEX.test(rawVersion)) {
          res.status(400).json({
            error: 'कृपया सही वर्ज़न फ़ॉर्मैट लिखें (जैसे: 2.2.0 या 2.1.1)।',
          });
          return;
        }
        const title = cleanText(body.title, 120);
        if (!title) {
          res.status(400).json({ error: 'कृपया अपडेट का शीर्षक लिखें।' });
          return;
        }

        const store = ensurePlatformStore();
        if (store.versions.some((v) => v.version === rawVersion)) {
          res.status(409).json({ error: `वर्ज़न v${rawVersion} पहले से रिकॉर्ड में है।` });
          return;
        }

        const notesArray = Array.isArray(body.notes)
          ? body.notes.map((n) => cleanText(n, 220)).filter(Boolean).slice(0, 12)
          : typeof body.notes === 'string'
            ? body.notes
                .split('\n')
                .map((n) => cleanText(n.replace(/^[-•*]\s*/, ''), 220))
                .filter(Boolean)
                .slice(0, 12)
            : [];

        const release: VersionRelease = {
          id: `rel-${rawVersion.replace(/[^a-z0-9]+/gi, '-')}-${crypto.randomBytes(2).toString('hex')}`,
          version: rawVersion,
          title,
          releaseType:
            body.releaseType && VALID_RELEASE_TYPES.has(body.releaseType)
              ? body.releaseType
              : 'minor',
          notes: notesArray.length > 0 ? notesArray : ['सिस्टम सेटिंग्स व फ़ीचर्स स्नैपशॉट सेव किया गया।'],
          createdAt: new Date().toISOString(),
          createdBy: session.email,
          snapshot: structuredClone({
            settings: store.settings,
            features: store.features,
            maintenance: store.maintenance,
          }),
        };

        store.currentVersion = rawVersion;
        store.versions.unshift(release);
        if (store.versions.length > 50) {
          store.versions = store.versions.slice(0, 50);
        }

        let createdBackup: BackupMetadata | null = null;
        if (body.autoBackup !== false) {
          createdBackup = createBackupSnapshot(
            `release-v${rawVersion}`,
            session.email,
            options.ensureProjects(),
            store
          );
        }

        recordAudit(
          store,
          session,
          'VERSION_PUBLISHED',
          `v${rawVersion}`,
          `नया वर्ज़न v${rawVersion} ("${title}") प्रकाशित हुआ।`
        );
        savePlatformStore(store);

        res.status(201).json({
          release,
          currentVersion: store.currentVersion,
          versions: store.versions,
          backup: createdBackup,
          publicConfig: buildPublicSiteConfig(store),
        });
      }
    );

    // Version History: Safe Config Rollback (never deletes wedding projects!)
    app.post(
      '/api/admin/versions/:id/rollback',
      requireAdmin(['super_admin', 'admin']),
      (req: AuthenticatedRequest, res: Response) => {
        const session = req.adminSession!;
        const releaseId = cleanText(req.params.id, 64);
        const store = ensurePlatformStore();
        const target = store.versions.find((v) => v.id === releaseId);
        if (!target || !target.snapshot) {
          res.status(404).json({ error: 'यह वर्ज़न स्नैपशॉट नहीं मिला।' });
          return;
        }

        // Auto safety backup before rollback
        const safetyBackup = createBackupSnapshot(
          `pre-rollback-v${target.version}`,
          session.email,
          options.ensureProjects(),
          store
        );

        const nowIso = new Date().toISOString();
        store.settings = {
          ...structuredClone(target.snapshot.settings),
          updatedAt: nowIso,
          updatedBy: session.email,
        };
        store.features = structuredClone(target.snapshot.features);
        store.maintenance = {
          ...structuredClone(target.snapshot.maintenance),
          updatedAt: nowIso,
          updatedBy: session.email,
        };
        store.currentVersion = target.version;

        recordAudit(
          store,
          session,
          'VERSION_ROLLBACK',
          `v${target.version}`,
          `सेटिंग्स व फ़ीचर्स को v${target.version} पर सुरक्षित रोलबैक किया गया (यूज़र प्रोजेक्ट डेटा सुरक्षित)।`
        );
        savePlatformStore(store);

        res.json({
          currentVersion: store.currentVersion,
          settings: store.settings,
          features: store.features,
          maintenance: store.maintenance,
          safetyBackup,
          publicConfig: buildPublicSiteConfig(store),
        });
      }
    );

    // Backup Management: Create instant backup
    app.post(
      '/api/admin/backups',
      requireAdmin(['super_admin', 'admin']),
      (req: AuthenticatedRequest, res: Response) => {
        const session = req.adminSession!;
        const body = (req.body || {}) as { label?: string };
        const label = cleanText(body.label, 80) || 'Manual Full Backup';
        const store = ensurePlatformStore();
        const projects = options.ensureProjects();

        const meta = createBackupSnapshot(label, session.email, projects, store);
        recordAudit(
          store,
          session,
          'BACKUP_CREATED',
          meta.fileName,
          `बैकअप "${meta.label}" बनाया गया (${meta.projectsCount} प्रोजेक्ट्स, ${meta.rsvpCount} RSVP)।`
        );
        savePlatformStore(store);

        res.status(201).json({ backup: meta, backups: listBackups() });
      }
    );

    // Backup Management: Download backup JSON (strict path confinement; no password hashes inside!)
    app.get(
      '/api/admin/backups/:fileName/download',
      requireAdmin(['super_admin', 'admin']),
      (req: AuthenticatedRequest, res: Response) => {
        const fileName = String(req.params.fileName || '');
        const resolved = resolveBackupPath(fileName);
        if (!resolved || !fs.existsSync(resolved)) {
          res.status(404).json({ error: 'बैकअप फ़ाइल नहीं मिली।' });
          return;
        }
        const safeDownloadName = path.basename(resolved);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${safeDownloadName}"`
        );
        res.sendFile(resolved);
      }
    );

    // Backup Management: Restore from server-side backup file
    app.post(
      '/api/admin/backups/:fileName/restore',
      requireAdmin(['super_admin', 'admin']),
      (req: AuthenticatedRequest, res: Response) => {
        const session = req.adminSession!;
        const fileName = String(req.params.fileName || '');
        const resolved = resolveBackupPath(fileName);
        if (!resolved || !fs.existsSync(resolved)) {
          res.status(404).json({ error: 'बैकअप फ़ाइल नहीं मिली।' });
          return;
        }

        const body = (req.body || {}) as {
          scope?: 'all' | 'config_only' | 'projects_only';
        };
        const scope =
          body.scope === 'config_only' || body.scope === 'projects_only'
            ? body.scope
            : 'all';

        try {
          const raw = fs.readFileSync(resolved, 'utf8');
          const parsed = JSON.parse(raw) as Partial<BackupPayload>;
          const result = applyRestorePayload(parsed, scope, session);
          const freshStore = ensurePlatformStore();
          res.json({
            ok: true,
            ...result,
            backups: listBackups(),
            publicConfig: buildPublicSiteConfig(freshStore),
          });
        } catch (err) {
          res.status(400).json({
            error:
              err instanceof Error
                ? err.message
                : 'बैकअप रीस्टोर करने में समस्या आई।',
          });
        }
      }
    );

    // Backup Management: Import & restore from uploaded JSON backup payload
    app.post(
      '/api/admin/backups/import',
      requireAdmin(['super_admin', 'admin']),
      (req: AuthenticatedRequest, res: Response) => {
        const session = req.adminSession!;
        const body = (req.body || {}) as {
          payload?: Partial<BackupPayload>;
          scope?: 'all' | 'config_only' | 'projects_only';
        };
        if (!body.payload || typeof body.payload !== 'object') {
          res.status(400).json({ error: 'कृपया एक वैध बैकअप JSON फ़ाइल अपलोड करें।' });
          return;
        }
        const scope =
          body.scope === 'config_only' || body.scope === 'projects_only'
            ? body.scope
            : 'all';

        try {
          const result = applyRestorePayload(body.payload, scope, session);
          const freshStore = ensurePlatformStore();
          res.json({
            ok: true,
            ...result,
            backups: listBackups(),
            publicConfig: buildPublicSiteConfig(freshStore),
          });
        } catch (err) {
          res.status(400).json({
            error:
              err instanceof Error
                ? err.message
                : 'अपलोड किया गया बैकअप अमान्य है।',
          });
        }
      }
    );

    // Backup Management: Delete backup file (strict path confinement)
    app.delete(
      '/api/admin/backups/:fileName',
      requireAdmin(['super_admin', 'admin']),
      (req: AuthenticatedRequest, res: Response) => {
        const session = req.adminSession!;
        const fileName = String(req.params.fileName || '');
        const resolved = resolveBackupPath(fileName);
        if (!resolved || !fs.existsSync(resolved)) {
          res.status(404).json({ error: 'बैकअप फ़ाइल नहीं मिली।' });
          return;
        }
        fs.unlinkSync(resolved);
        const store = ensurePlatformStore();
        recordAudit(
          store,
          session,
          'BACKUP_DELETED',
          path.basename(resolved),
          `बैकअप फ़ाइल "${path.basename(resolved)}" हटाई गई।`
        );
        savePlatformStore(store);

        res.json({ ok: true, backups: listBackups() });
      }
    );
  }

  return {
    mountRoutes,
    getVerifiedAdminSession,
    ensurePlatformStore,
    isPublicProjectCreationAllowed: (): boolean => {
      const store = ensurePlatformStore();
      const flag = store.features.find((f) => f.key === 'newWeddingCreation');
      return store.settings.allowPublicProjectCreation && (flag ? flag.enabled : true);
    },
    isAiScannerAllowed: (): boolean => {
      const store = ensurePlatformStore();
      const flag = store.features.find((f) => f.key === 'aiCardScanner');
      return flag ? flag.enabled : true;
    },
  };
}
