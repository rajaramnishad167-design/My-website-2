import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  DEFAULT_STUDIO_PERMISSIONS,
  type AdminStudioOverviewPayload,
  type DownloadEventType,
  type PasswordResetRequestPublic,
  type ProjectDownloadStats,
  type StudioAccountStatus,
  type StudioCustomerRecord,
  type StudioDashboardPayload,
  type StudioPermissions,
  type StudioUserPublic,
  type SubscriptionPlan,
  type WeddingVideoItem,
} from '../src/types/studio.ts';
import type { GalleryItem, WeddingProject } from '../src/types/wedding.ts';
import { DEFAULT_WEDDING_IMAGES } from '../src/data/defaultWeddings.ts';
import {
  DEFAULT_SUBSCRIPTION_PLANS,
  type SubscriptionService,
} from './subscriptionService.ts';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MOBILE_REGEX = /^[0-9+\-\s()]{8,20}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const STUDIO_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const RESET_CODE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const RATE_WINDOW_MS = 15 * 60 * 1000;

const VALID_DOWNLOAD_TYPES: ReadonlySet<DownloadEventType> = new Set([
  'pdf',
  'zip',
  'social',
  'patrika',
  'contact_png',
  'vcard',
  'qr',
]);

const ALLOWED_IMAGE_MIMES = new Map<string, string>([
  ['image/jpeg', 'jpg'],
  ['image/jpg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

const ALLOWED_VIDEO_MIMES = new Map<string, string>([
  ['video/mp4', 'mp4'],
  ['video/webm', 'webm'],
  ['video/quicktime', 'mov'],
  ['video/x-m4v', 'mp4'],
]);

const MAX_LOGO_BYTES = 3 * 1024 * 1024; // 3 MB
const MAX_PHOTO_BYTES = 12 * 1024 * 1024; // 12 MB per photo
const MAX_VIDEO_BYTES = 60 * 1024 * 1024; // 60 MB per video

interface StoredStudioUser {
  id: string;
  studioName: string;
  ownerName: string;
  email: string;
  mobile: string;
  whatsapp: string;
  city: string;
  address: string;
  bio: string;
  logoUrl: string;
  status: StudioAccountStatus;
  planId: string;
  permissions: StudioPermissions;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

interface StudioUsersStore {
  schemaVersion: number;
  users: StoredStudioUser[];
}

interface StudioCustomersStore {
  schemaVersion: number;
  customers: StudioCustomerRecord[];
}

interface SubscriptionPlansStore {
  schemaVersion: number;
  plans: SubscriptionPlan[];
}

interface DownloadStatsStore {
  schemaVersion: number;
  byProject: Record<string, ProjectDownloadStats>;
}

interface StoredResetRequest {
  id: string;
  userId: string;
  email: string;
  studioName: string;
  ownerName: string;
  mobile: string;
  status: 'pending' | 'issued' | 'completed' | 'expired';
  codeHash: string | null;
  requestedAt: string;
  expiresAt: string | null;
  completedAt: string | null;
}

interface PasswordResetsStore {
  schemaVersion: number;
  requests: StoredResetRequest[];
}

interface ActiveStudioSession {
  token: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

interface AdminSessionLike {
  userId: string;
  email: string;
  name: string;
  role: 'super_admin' | 'admin' | 'editor' | 'viewer';
}

export interface StudioAuthenticatedRequest extends Request {
  studioUser?: StoredStudioUser;
  studioToken?: string;
}

interface StudioModuleDeps {
  dataDir: string;
  uploadsDir: string;
  ensureProjects: () => WeddingProject[];
  saveProjects: (list: WeddingProject[]) => void;
  getVerifiedAdminSession: (req: Request) => AdminSessionLike | null;
  sanitizePublicProject: (project: WeddingProject) => WeddingProject;
  subscriptionService: SubscriptionService;
}

function cleanStr(value: unknown, maxLen = 160): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[<>]/g, '').trim().slice(0, maxLen);
}

function cleanEmail(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().toLowerCase().slice(0, 120);
}

function cleanDigits(value: unknown, maxLen = 16): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\D/g, '').slice(0, maxLen);
}

function stripDangerousKeys<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => stripDangerousKeys(item)) as unknown as T;
  }
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      out[key] = stripDangerousKeys(val);
    }
    return out as T;
  }
  return input;
}

function atomicWriteJson(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return { salt, hash: derived.toString('hex') };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  try {
    const ba = Buffer.from(a, 'hex');
    const bb = Buffer.from(b, 'hex');
    if (ba.length !== bb.length || ba.length === 0) return false;
    return crypto.timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

function hasValidImageMagicBytes(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }
  // WEBP: RIFF....WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function emptyDownloadStats(): ProjectDownloadStats {
  return {
    total: 0,
    pdf: 0,
    zip: 0,
    social: 0,
    patrika: 0,
    contact_png: 0,
    vcard: 0,
    qr: 0,
    lastDownloadAt: null,
  };
}

function slugifyCouple(groom: string, bride: string, existing: Set<string>): string {
  const base =
    `${groom}-${bride}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'wedding';
  if (!existing.has(base)) return base;
  let counter = 2;
  while (existing.has(`${base}-${counter}`)) counter += 1;
  return `${base}-${counter}`;
}

function extractBearerToken(req: Request): string | null {
  const auth = req.header('authorization') || '';
  const match = auth.match(/^Bearer\s+([a-zA-Z0-9._-]{24,256})$/);
  return match ? match[1] : null;
}

function getClientIp(req: Request): string {
  const forwarded = req.header('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function createStudioModule(deps: StudioModuleDeps) {
  const usersFile = path.join(deps.dataDir, 'studio-users.json');
  const customersFile = path.join(deps.dataDir, 'studio-customers.json');
  const downloadsFile = path.join(deps.dataDir, 'download-stats.json');
  const resetsFile = path.join(deps.dataDir, 'password-resets.json');
  const subSvc = deps.subscriptionService;

  const sessions = new Map<string, ActiveStudioSession>();
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();

  function checkRateLimit(bucket: string, ip: string, max: number): boolean {
    const now = Date.now();
    const key = `${bucket}:${ip}`;
    const current = rateBuckets.get(key);
    if (!current || now > current.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
      return true;
    }
    if (current.count >= max) return false;
    current.count += 1;
    return true;
  }

  function ensureUploadsDir(): void {
    if (!fs.existsSync(deps.uploadsDir)) {
      fs.mkdirSync(deps.uploadsDir, { recursive: true });
    }
  }

  function resolveUploadPath(urlPath: string): string | null {
    if (!urlPath || !urlPath.startsWith('/uploads/')) return null;
    const baseName = path.basename(urlPath.slice('/uploads/'.length));
    if (!baseName || !/^[a-z0-9._-]{4,140}$/i.test(baseName)) return null;
    const resolved = path.resolve(deps.uploadsDir, baseName);
    if (!resolved.startsWith(deps.uploadsDir + path.sep)) return null;
    return resolved;
  }

  function getUploadFileSize(urlPath: string): number {
    const resolved = resolveUploadPath(urlPath);
    if (!resolved) return 0;
    try {
      return fs.statSync(resolved).size;
    } catch {
      return 0;
    }
  }

  function safeUnlinkIfUnused(urlPath: string, excludeSlug?: string): void {
    const resolved = resolveUploadPath(urlPath);
    if (!resolved || !fs.existsSync(resolved)) return;
    const projects = deps.ensureProjects();
    const users = ensureUsersStore().users;
    const stillUsedInProject = projects.some((p) => {
      if (excludeSlug && p.slug === excludeSlug) return false;
      if (p.heroImageUrl === urlPath || p.storyImageUrl === urlPath || p.bridePhotoUrl === urlPath) {
        return true;
      }
      if (p.studioLogoUrl === urlPath || p.weddingSong?.url === urlPath) return true;
      if ((p.gallery || []).some((g) => g.imageUrl === urlPath)) return true;
      if ((p.events || []).some((e) => e.imageUrl === urlPath)) return true;
      if ((p.videos || []).some((v) => v.videoUrl === urlPath || v.thumbnailUrl === urlPath)) {
        return true;
      }
      return false;
    });
    const stillUsedAsLogo = users.some((u) => u.logoUrl === urlPath);
    if (!stillUsedInProject && !stillUsedAsLogo) {
      try {
        fs.unlinkSync(resolved);
      } catch {
        // Ignore transient unlink errors
      }
    }
  }

  function ensureUsersStore(): StudioUsersStore {
    if (!fs.existsSync(usersFile)) {
      const init: StudioUsersStore = { schemaVersion: 1, users: [] };
      atomicWriteJson(usersFile, init);
      return init;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(usersFile, 'utf8')) as StudioUsersStore;
      if (parsed && Array.isArray(parsed.users)) return parsed;
    } catch {
      // fall through
    }
    return { schemaVersion: 1, users: [] };
  }

  function saveUsersStore(store: StudioUsersStore): void {
    atomicWriteJson(usersFile, store);
  }

  function ensureCustomersStore(): StudioCustomersStore {
    if (!fs.existsSync(customersFile)) {
      const init: StudioCustomersStore = { schemaVersion: 1, customers: [] };
      atomicWriteJson(customersFile, init);
      return init;
    }
    try {
      const parsed = JSON.parse(
        fs.readFileSync(customersFile, 'utf8')
      ) as StudioCustomersStore;
      if (parsed && Array.isArray(parsed.customers)) return parsed;
    } catch {
      // fall through
    }
    return { schemaVersion: 1, customers: [] };
  }

  function saveCustomersStore(store: StudioCustomersStore): void {
    atomicWriteJson(customersFile, store);
  }

  function ensurePlansStore(): SubscriptionPlansStore {
    return subSvc.ensurePlansStore();
  }

  function savePlansStore(store: SubscriptionPlansStore): void {
    subSvc.savePlansStore(store);
  }

  function ensureDownloadsStore(): DownloadStatsStore {
    if (!fs.existsSync(downloadsFile)) {
      const init: DownloadStatsStore = { schemaVersion: 1, byProject: {} };
      atomicWriteJson(downloadsFile, init);
      return init;
    }
    try {
      const parsed = JSON.parse(
        fs.readFileSync(downloadsFile, 'utf8')
      ) as DownloadStatsStore;
      if (parsed && parsed.byProject && typeof parsed.byProject === 'object') {
        return parsed;
      }
    } catch {
      // fall through
    }
    return { schemaVersion: 1, byProject: {} };
  }

  function saveDownloadsStore(store: DownloadStatsStore): void {
    atomicWriteJson(downloadsFile, store);
  }

  function ensureResetsStore(): PasswordResetsStore {
    if (!fs.existsSync(resetsFile)) {
      const init: PasswordResetsStore = { schemaVersion: 1, requests: [] };
      atomicWriteJson(resetsFile, init);
      return init;
    }
    try {
      const parsed = JSON.parse(
        fs.readFileSync(resetsFile, 'utf8')
      ) as PasswordResetsStore;
      if (parsed && Array.isArray(parsed.requests)) return parsed;
    } catch {
      // fall through
    }
    return { schemaVersion: 1, requests: [] };
  }

  function saveResetsStore(store: PasswordResetsStore): void {
    atomicWriteJson(resetsFile, store);
  }

  function calculateProjectStorageBytes(project: WeddingProject): number {
    const seen = new Set<string>();
    const urls = [
      project.heroImageUrl,
      project.storyImageUrl,
      project.bridePhotoUrl || '',
      project.weddingSong?.url || '',
      ...(project.gallery || []).map((g) => g.imageUrl),
      ...(project.events || []).map((e) => e.imageUrl),
      ...(project.videos || []).map((v) => v.videoUrl),
      ...(project.videos || []).map((v) => v.thumbnailUrl || ''),
    ];
    let total = 0;
    for (const u of urls) {
      if (!u || seen.has(u)) continue;
      seen.add(u);
      total += getUploadFileSize(u);
    }
    return total;
  }

  function calculateUserStorageBytes(
    user: StoredStudioUser,
    projects: WeddingProject[]
  ): number {
    let total = getUploadFileSize(user.logoUrl);
    for (const p of projects) {
      if (p.ownerId === user.id) {
        total += calculateProjectStorageBytes(p);
      }
    }
    return total;
  }

  function calculateTotalUploadsFolderBytes(): number {
    if (!fs.existsSync(deps.uploadsDir)) return 0;
    let total = 0;
    try {
      for (const entry of fs.readdirSync(deps.uploadsDir)) {
        const resolved = path.resolve(deps.uploadsDir, entry);
        if (!resolved.startsWith(deps.uploadsDir + path.sep)) continue;
        const st = fs.statSync(resolved);
        if (st.isFile()) total += st.size;
      }
    } catch {
      // ignore
    }
    return total;
  }

  function getUserPlan(user: StoredStudioUser, plans: SubscriptionPlan[]): SubscriptionPlan {
    const sub = subSvc.getUserSubscriptionSummary(user.id);
    if (sub.isPremiumActive && sub.planId) {
      const activePlan = plans.find((pl) => pl.id === sub.planId);
      if (activePlan) return activePlan;
    }
    return (
      plans.find((pl) => pl.id === user.planId) ||
      plans.find((pl) => pl.isDefault) ||
      plans[0] ||
      DEFAULT_SUBSCRIPTION_PLANS[0]
    );
  }

  function toPublicUser(
    user: StoredStudioUser,
    projects: WeddingProject[],
    customers: StudioCustomerRecord[],
    downloads: DownloadStatsStore,
    plans: SubscriptionPlan[]
  ): StudioUserPublic {
    const ownedProjects = projects.filter((p) => p.ownerId === user.id);
    const ownedCustomers = customers.filter((c) => c.ownerId === user.id);
    const subscription = subSvc.getUserSubscriptionSummary(user.id);
    const plan = getUserPlan(user, plans);
    const totalDownloads = ownedProjects.reduce(
      (sum, p) => sum + (downloads.byProject[p.slug]?.total || 0),
      0
    );

    return {
      id: user.id,
      studioName: user.studioName,
      ownerName: user.ownerName,
      email: user.email,
      mobile: user.mobile,
      whatsapp: user.whatsapp,
      city: user.city,
      address: user.address,
      bio: user.bio,
      logoUrl: user.logoUrl,
      status: user.status,
      planId: subscription.planId || plan.id,
      planName: subscription.isPremiumActive ? subscription.planName : 'Free Studio Account',
      subscription,
      permissions: { ...DEFAULT_STUDIO_PERMISSIONS, ...(user.permissions || {}) },
      storageUsedBytes: calculateUserStorageBytes(user, projects),
      projectsCount: ownedProjects.length,
      customersCount: ownedCustomers.length,
      totalDownloads,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      lastLoginAt: user.lastLoginAt,
    };
  }

  function revokeSessionsForUser(userId: string): void {
    for (const [token, sess] of sessions.entries()) {
      if (sess.userId === userId) sessions.delete(token);
    }
  }

  function getVerifiedStudioUser(req: Request): StoredStudioUser | null {
    const token = extractBearerToken(req);
    if (!token) return null;
    const sess = sessions.get(token);
    if (!sess) return null;
    if (Date.now() > sess.expiresAt) {
      sessions.delete(token);
      return null;
    }
    const store = ensureUsersStore();
    const user = store.users.find((u) => u.id === sess.userId);
    if (!user || user.status !== 'active') {
      sessions.delete(token);
      return null;
    }
    return user;
  }

  function requireStudioUser(
    req: StudioAuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'कृपया पहले अपने स्टूडियो अकाउंट में लॉगिन करें।' });
      return;
    }
    const sess = sessions.get(token);
    if (!sess || Date.now() > sess.expiresAt) {
      if (sess) sessions.delete(token);
      res.status(401).json({ error: 'आपका सेशन समाप्त हो गया है। कृपया पुनः लॉगिन करें।' });
      return;
    }
    const store = ensureUsersStore();
    const user = store.users.find((u) => u.id === sess.userId);
    if (!user) {
      sessions.delete(token);
      res.status(401).json({ error: 'स्टूडियो अकाउंट नहीं मिला।' });
      return;
    }
    if (user.status === 'blocked') {
      sessions.delete(token);
      res.status(403).json({
        error: 'आपका स्टूडियो अकाउंट Admin द्वारा ब्लॉक / निलंबित किया गया है। सहायता के लिए RK Studio से संपर्क करें।',
      });
      return;
    }
    req.studioUser = user;
    req.studioToken = token;
    next();
  }

  function requireAdminWrite(req: Request, res: Response, next: NextFunction): void {
    const admin = deps.getVerifiedAdminSession(req);
    if (!admin) {
      res.status(401).json({ error: 'Admin प्रमाणीकरण आवश्यक है।' });
      return;
    }
    if (admin.role !== 'super_admin' && admin.role !== 'admin') {
      res.status(403).json({ error: 'इस कार्य के लिए Admin अनुमति आवश्यक है।' });
      return;
    }
    next();
  }

  function requireAdminRead(req: Request, res: Response, next: NextFunction): void {
    const admin = deps.getVerifiedAdminSession(req);
    if (!admin) {
      res.status(401).json({ error: 'Admin प्रमाणीकरण आवश्यक है।' });
      return;
    }
    next();
  }

  function saveImageBuffer(
    prefix: string,
    buf: Buffer,
    maxBytes: number
  ): { url: string; sizeBytes: number } {
    if (buf.length === 0 || buf.length > maxBytes) {
      throw new Error(
        `इमेज का आकार ${Math.round(maxBytes / (1024 * 1024))} MB से कम होना चाहिए।`
      );
    }
    const detectedExt = hasValidImageMagicBytes(buf);
    if (!detectedExt) {
      throw new Error('केवल मान्य JPG, PNG या WEBP इमेज अपलोड करें।');
    }
    ensureUploadsDir();
    const safePrefix = prefix.replace(/[^a-z0-9-]/gi, '').slice(0, 48) || 'media';
    const fileName = `${safePrefix}-${crypto.randomBytes(8).toString('hex')}.${detectedExt}`;
    const resolved = path.resolve(deps.uploadsDir, fileName);
    if (!resolved.startsWith(deps.uploadsDir + path.sep)) {
      throw new Error('अमान्य फ़ाइल पथ।');
    }
    fs.writeFileSync(resolved, buf);
    return { url: `/uploads/${fileName}`, sizeBytes: buf.length };
  }

  function buildDashboardPayload(user: StoredStudioUser): StudioDashboardPayload {
    const projects = deps.ensureProjects();
    const customers = ensureCustomersStore().customers;
    const plans = ensurePlansStore().plans;
    const downloads = ensureDownloadsStore();
    const plan = getUserPlan(user, plans);

    const ownedProjects = projects.filter((p) => p.ownerId === user.id);
    const ownedCustomers = customers
      .filter((c) => c.ownerId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    let photosCount = 0;
    let videosCount = 0;
    let rsvpsCount = 0;
    let totalGuests = 0;
    let totalDownloads = 0;
    let pdfDownloads = 0;
    let zipDownloads = 0;

    const projectSummaries = ownedProjects
      .map((p) => {
        const dl = { ...emptyDownloadStats(), ...(downloads.byProject[p.slug] || {}) };
        const pPhotos = (p.gallery?.length || 0) + (p.heroImageUrl ? 1 : 0);
        const pVideos = p.videos?.length || 0;
        const pRsvps = p.rsvps?.length || 0;
        const pGuests = (p.rsvps || []).reduce(
          (sum, r) => sum + (Number(r.guestCount) || 1),
          0
        );
        const storageBytes = calculateProjectStorageBytes(p);

        photosCount += pPhotos;
        videosCount += pVideos;
        rsvpsCount += pRsvps;
        totalGuests += pGuests;
        totalDownloads += dl.total;
        pdfDownloads += dl.pdf;
        zipDownloads += dl.zip;

        return {
          slug: p.slug,
          studioName: p.studioName,
          studioLogoUrl: p.studioLogoUrl || user.logoUrl || '',
          groomName: p.groomName,
          brideName: p.brideName,
          coupleConnector: p.coupleConnector || 'संग',
          weddingDateDisplay: p.weddingDateDisplay,
          weddingDateISO: p.weddingDateISO,
          weddingDay: p.weddingDay,
          weddingTimeDisplay: p.weddingTimeDisplay || '',
          venueName: p.venueName,
          venueCity: p.venueCity,
          heroImageUrl: p.heroImageUrl,
          photosCount: pPhotos,
          videosCount: pVideos,
          rsvpCount: pRsvps,
          totalGuests: pGuests,
          storageBytes,
          downloads: dl,
          createdAt: p.createdAt,
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const storageUsedBytes = calculateUserStorageBytes(user, projects);
    const subscription = subSvc.getUserSubscriptionSummary(user.id);
    const storageLimitMb = subSvc.getUserStorageLimitMb(user.id);
    const payments = subSvc.getUserPayments(user.id);
    const paymentConfig = subSvc.getPaymentGatewaySettings();

    return {
      user: toPublicUser(user, projects, customers, downloads, plans),
      plan,
      allPlans: plans.filter((pl) => pl.active),
      subscription,
      payments,
      paymentConfig,
      stats: {
        projectsCount: ownedProjects.length,
        photosCount,
        videosCount,
        customersCount: ownedCustomers.length,
        rsvpsCount,
        totalGuests,
        storageUsedBytes,
        storageLimitBytes: storageLimitMb * 1024 * 1024,
        totalDownloads,
        pdfDownloads,
        zipDownloads,
      },
      projects: projectSummaries,
      customers: ownedCustomers,
    };
  }

  function buildAdminOverviewPayload(): AdminStudioOverviewPayload {
    const usersStore = ensureUsersStore();
    const customers = ensureCustomersStore().customers;
    const plans = ensurePlansStore().plans;
    const downloads = ensureDownloadsStore();
    const resetsStore = ensureResetsStore();
    const projects = deps.ensureProjects();

    const now = Date.now();
    let resetsDirty = false;
    for (const r of resetsStore.requests) {
      if (
        (r.status === 'issued' || r.status === 'pending') &&
        r.expiresAt &&
        new Date(r.expiresAt).getTime() < now
      ) {
        r.status = 'expired';
        r.codeHash = null;
        resetsDirty = true;
      }
    }
    if (resetsDirty) saveResetsStore(resetsStore);

    const userMap = new Map(usersStore.users.map((u) => [u.id, u]));
    const publicUsers = usersStore.users
      .map((u) => toPublicUser(u, projects, customers, downloads, plans))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    let totalPhotos = 0;
    let totalVideos = 0;
    let totalProjectStorage = 0;
    const downloadsByType = {
      pdf: 0,
      zip: 0,
      social: 0,
      patrika: 0,
      contact_png: 0,
      vcard: 0,
      qr: 0,
    };
    let totalDownloads = 0;

    const projectRows = projects.map((p) => {
      const owner = p.ownerId ? userMap.get(p.ownerId) : undefined;
      const dl = { ...emptyDownloadStats(), ...(downloads.byProject[p.slug] || {}) };
      const pPhotos = (p.gallery?.length || 0) + (p.heroImageUrl ? 1 : 0);
      const pVideos = p.videos?.length || 0;
      const sBytes = calculateProjectStorageBytes(p);

      totalPhotos += pPhotos;
      totalVideos += pVideos;
      totalProjectStorage += sBytes;
      totalDownloads += dl.total;
      downloadsByType.pdf += dl.pdf;
      downloadsByType.zip += dl.zip;
      downloadsByType.social += dl.social;
      downloadsByType.patrika += dl.patrika;
      downloadsByType.contact_png += dl.contact_png;
      downloadsByType.vcard += dl.vcard;
      downloadsByType.qr += dl.qr;

      return {
        slug: p.slug,
        studioName: p.studioName,
        ownerId: p.ownerId || null,
        ownerEmail: owner?.email || null,
        ownerName: owner?.ownerName || null,
        groomName: p.groomName,
        brideName: p.brideName,
        weddingDateDisplay: p.weddingDateDisplay,
        venueName: p.venueName,
        venueCity: p.venueCity,
        planTier: p.planTier,
        photosCount: pPhotos,
        videosCount: pVideos,
        rsvpCount: p.rsvps.length,
        totalGuests: p.rsvps.reduce((s, r) => s + (Number(r.guestCount) || 1), 0),
        storageBytes: sBytes,
        downloads: dl,
        hasCreatorKey: Boolean(p.creatorKey),
        createdAt: p.createdAt,
      };
    });

    const logoBytes = usersStore.users.reduce(
      (sum, u) => sum + getUploadFileSize(u.logoUrl),
      0
    );

    const resetRequests: PasswordResetRequestPublic[] = resetsStore.requests
      .slice(-40)
      .reverse()
      .map((r) => ({
        id: r.id,
        userId: r.userId,
        email: r.email,
        studioName: r.studioName,
        ownerName: r.ownerName,
        mobile: r.mobile,
        status: r.status,
        requestedAt: r.requestedAt,
        expiresAt: r.expiresAt,
      }));

    const subsStore = subSvc.sweepExpiredSubscriptions();
    const payments = subSvc.getAllPayments();
    const paymentConfig = subSvc.getPaymentGatewaySettings();

    const subscriptionRows = subsStore.records
      .map((rec) => {
        const owner = userMap.get(rec.userId);
        const summarized = subSvc.summarizeRecord(rec);
        return {
          ...rec,
          studioName: owner?.studioName || 'Deleted Studio',
          ownerName: owner?.ownerName || '—',
          userEmail: owner?.email || '—',
          remainingDays: summarized.remainingDays,
          lifecycleStatus: summarized.status,
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const verifiedPayments = payments.filter((p) => p.status === 'verified');
    const totalRevenueInr = verifiedPayments.reduce(
      (sum, p) => sum + (Number(p.amountInr) || 0),
      0
    );

    const activeSubscriptions = publicUsers.filter(
      (u) => u.subscription.isPremiumActive
    ).length;
    const expiringSoonSubscriptions = publicUsers.filter(
      (u) => u.subscription.status === 'expiring_soon'
    ).length;
    const expiredSubscriptions = publicUsers.filter(
      (u) => u.subscription.status === 'expired'
    ).length;
    const suspendedSubscriptions = publicUsers.filter(
      (u) => u.subscription.status === 'suspended'
    ).length;
    const pendingPayments = payments.filter(
      (p) => p.status === 'pending_verification'
    ).length;

    return {
      summary: {
        totalRegisteredUsers: publicUsers.length,
        activeUsers: publicUsers.filter((u) => u.status === 'active').length,
        blockedUsers: publicUsers.filter((u) => u.status === 'blocked').length,
        totalWeddingProjects: projects.length,
        totalPhotos,
        totalVideos,
        totalStorageBytes: totalProjectStorage + logoBytes,
        totalUploadsBytes: calculateTotalUploadsFolderBytes(),
        totalDownloads,
        downloadsByType,
        pendingResetRequests: resetRequests.filter(
          (r) => r.status === 'pending' || r.status === 'issued'
        ).length,
        activeSubscriptions,
        expiringSoonSubscriptions,
        expiredSubscriptions,
        suspendedSubscriptions,
        pendingPayments,
        verifiedPaymentsCount: verifiedPayments.length,
        totalRevenueInr,
      },
      users: publicUsers,
      plans,
      subscriptions: subscriptionRows,
      payments,
      paymentConfig,
      projects: projectRows,
      resetRequests,
    };
  }

  // Multer memory storage for batch photo uploads (magic-byte checked before writing to disk)
  const photoUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_PHOTO_BYTES, files: 16 },
    fileFilter: (_req, file, cb) => {
      const mime = (file.mimetype || '').toLowerCase();
      if (ALLOWED_IMAGE_MIMES.has(mime)) {
        cb(null, true);
      } else {
        cb(new Error('केवल JPG, PNG या WEBP फ़ोटो की अनुमति है।'));
      }
    },
  });

  // Multer disk storage for large wedding video uploads
  const videoUpload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => {
        ensureUploadsDir();
        cb(null, deps.uploadsDir);
      },
      filename: (req, file, cb) => {
        const mime = (file.mimetype || '').toLowerCase();
        const ext = ALLOWED_VIDEO_MIMES.get(mime) || 'mp4';
        const rawSlug = String(req.params.slug || 'wedding')
          .replace(/[^a-z0-9-]/gi, '')
          .slice(0, 40);
        cb(
          null,
          `${rawSlug || 'wedding'}-vid-${crypto.randomBytes(8).toString('hex')}.${ext}`
        );
      },
    }),
    limits: { fileSize: MAX_VIDEO_BYTES, files: 1 },
    fileFilter: (_req, file, cb) => {
      const mime = (file.mimetype || '').toLowerCase();
      const ext = path.extname(file.originalname || '').toLowerCase();
      const allowedExt = ext === '.mp4' || ext === '.webm' || ext === '.mov' || ext === '.m4v';
      if (ALLOWED_VIDEO_MIMES.has(mime) && allowedExt) {
        cb(null, true);
      } else {
        cb(new Error('केवल MP4, WebM या MOV वीडियो फ़ाइलें (अधिकतम 60 MB) समर्थित हैं।'));
      }
    },
  });

  function mountRoutes(app: Express): void {
    // ------------------------------------------------------------------
    // 1. PUBLIC DOWNLOAD ANALYTICS TRACKING & PUBLIC PLANS
    // ------------------------------------------------------------------
    app.get('/api/plans', (_req: Request, res: Response) => {
      res.json({
        plans: ensurePlansStore().plans.filter((p) => p.active),
        paymentConfig: subSvc.getPaymentGatewaySettings(),
      });
    });

    app.get('/api/projects/:slug/download-access', (req: Request, res: Response) => {
      const slug = cleanStr(req.params.slug, 80).toLowerCase();
      const projects = deps.ensureProjects();
      const project = projects.find((p) => p.slug === slug);
      if (!project) {
        res.status(404).json({ error: 'Wedding project not found.' });
        return;
      }
      const admin = deps.getVerifiedAdminSession(req);
      const isAdminPreview = Boolean(
        admin && (admin.role === 'super_admin' || admin.role === 'admin')
      );
      const owner = project.ownerId
        ? ensureUsersStore().users.find((u) => u.id === project.ownerId)
        : undefined;
      const access = subSvc.evaluateProjectDownloadAccess(project, {
        isAdminPreview,
        ownerPermissions: owner
          ? { ...DEFAULT_STUDIO_PERMISSIONS, ...(owner.permissions || {}) }
          : undefined,
      });
      res.json({ access });
    });

    app.post('/api/projects/:slug/track-download', (req: Request, res: Response) => {
      if (!checkRateLimit('track-dl', getClientIp(req), 120)) {
        res.status(429).json({ error: 'Too many requests' });
        return;
      }
      const slug = cleanStr(req.params.slug, 80).toLowerCase();
      const body = stripDangerousKeys((req.body || {}) as { type?: unknown });
      const rawType = typeof body.type === 'string' ? body.type.trim() : '';
      if (!VALID_DOWNLOAD_TYPES.has(rawType as DownloadEventType)) {
        res.status(400).json({ error: 'Invalid download type' });
        return;
      }
      const dlType = rawType as DownloadEventType;
      const projects = deps.ensureProjects();
      if (!projects.some((p) => p.slug === slug)) {
        res.status(404).json({ error: 'Project not found' });
        return;
      }

      const store = ensureDownloadsStore();
      const current = { ...emptyDownloadStats(), ...(store.byProject[slug] || {}) };
      current.total += 1;
      current[dlType] += 1;
      current.lastDownloadAt = new Date().toISOString();
      store.byProject[slug] = current;
      saveDownloadsStore(store);

      res.json({ ok: true, downloads: current });
    });

    // ------------------------------------------------------------------
    // 2. STUDIO USER AUTH (Register, Login, Logout, Me, Forgot/Reset)
    // ------------------------------------------------------------------
    app.post('/api/studio/auth/register', (req: Request, res: Response) => {
      if (!checkRateLimit('studio-register', getClientIp(req), 10)) {
        res.status(429).json({
          error: 'बहुत अधिक पंजीकरण प्रयास। कृपया कुछ मिनट बाद पुनः प्रयास करें।',
        });
        return;
      }
      const body = stripDangerousKeys(
        (req.body || {}) as Record<string, unknown>
      );

      const studioName = cleanStr(body.studioName, 90);
      const ownerName = cleanStr(body.ownerName, 80);
      const email = cleanEmail(body.email);
      const mobile = cleanStr(body.mobile, 24);
      const whatsappRaw = cleanDigits(body.whatsapp || body.mobile, 15);
      const city = cleanStr(body.city, 60);
      const password = typeof body.password === 'string' ? body.password : '';
      const confirmPassword =
        typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

      if (studioName.length < 2) {
        res.status(400).json({ error: 'कृपया सही स्टूडियो नाम दर्ज करें।' });
        return;
      }
      if (ownerName.length < 2) {
        res.status(400).json({ error: 'कृपया मालिक (Owner) का नाम दर्ज करें।' });
        return;
      }
      if (!EMAIL_REGEX.test(email)) {
        res.status(400).json({ error: 'कृपया मान्य ईमेल पता दर्ज करें।' });
        return;
      }
      if (!MOBILE_REGEX.test(mobile) || cleanDigits(mobile).length < 10) {
        res.status(400).json({ error: 'कृपया मान्य 10-अंकीय मोबाइल नंबर दर्ज करें।' });
        return;
      }
      if (password.length < 8 || password.length > 128) {
        res
          .status(400)
          .json({ error: 'पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।' });
        return;
      }
      if (password !== confirmPassword) {
        res.status(400).json({ error: 'पासवर्ड और कन्फर्म पासवर्ड मेल नहीं खाते।' });
        return;
      }

      const usersStore = ensureUsersStore();
      if (usersStore.users.some((u) => u.email === email)) {
        res
          .status(409)
          .json({ error: 'यह ईमेल पहले से पंजीकृत है। कृपया लॉगिन करें।' });
        return;
      }

      const plans = ensurePlansStore().plans;
      const defaultPlan =
        plans.find((p) => p.isDefault) || plans[0] || DEFAULT_SUBSCRIPTION_PLANS[0];
      const { salt, hash } = hashPassword(password);
      const now = new Date().toISOString();

      const mobileDigits = cleanDigits(mobile, 15);
      const normalizedWa =
        whatsappRaw.length === 10
          ? `91${whatsappRaw}`
          : whatsappRaw || (mobileDigits.length === 10 ? `91${mobileDigits}` : mobileDigits);

      const newUser: StoredStudioUser = {
        id: `stu_${crypto.randomBytes(8).toString('hex')}`,
        studioName,
        ownerName,
        email,
        mobile: mobileDigits.length === 10 ? mobileDigits : mobile,
        whatsapp: normalizedWa,
        city,
        address: '',
        bio: '',
        logoUrl: '',
        status: 'active',
        planId: defaultPlan.id,
        permissions: { ...DEFAULT_STUDIO_PERMISSIONS },
        passwordSalt: salt,
        passwordHash: hash,
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
      };

      usersStore.users.push(newUser);
      saveUsersStore(usersStore);

      const token = crypto.randomBytes(32).toString('hex');
      sessions.set(token, {
        token,
        userId: newUser.id,
        createdAt: Date.now(),
        expiresAt: Date.now() + STUDIO_SESSION_TTL_MS,
      });

      const projects = deps.ensureProjects();
      const customers = ensureCustomersStore().customers;
      const downloads = ensureDownloadsStore();

      res.status(201).json({
        ok: true,
        token,
        user: toPublicUser(newUser, projects, customers, downloads, plans),
      });
    });

    app.post('/api/studio/auth/login', (req: Request, res: Response) => {
      if (!checkRateLimit('studio-login', getClientIp(req), 15)) {
        res.status(429).json({
          error: 'बहुत अधिक लॉगिन प्रयास। कृपया 15 मिनट बाद प्रयास करें।',
        });
        return;
      }
      const body = stripDangerousKeys(
        (req.body || {}) as { email?: unknown; password?: unknown }
      );
      const email = cleanEmail(body.email);
      const password = typeof body.password === 'string' ? body.password : '';

      if (!EMAIL_REGEX.test(email) || !password) {
        res.status(400).json({ error: 'ईमेल और पासवर्ड दोनों आवश्यक हैं।' });
        return;
      }

      const usersStore = ensureUsersStore();
      const user = usersStore.users.find((u) => u.email === email);
      if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
        res.status(401).json({ error: 'ईमेल या पासवर्ड गलत है।' });
        return;
      }

      if (user.status === 'blocked') {
        res.status(403).json({
          error: 'आपका अकाउंट Admin द्वारा निलंबित (Blocked) है। कृपया RK Studio सपोर्ट से संपर्क करें।',
        });
        return;
      }

      user.lastLoginAt = new Date().toISOString();
      saveUsersStore(usersStore);

      const token = crypto.randomBytes(32).toString('hex');
      sessions.set(token, {
        token,
        userId: user.id,
        createdAt: Date.now(),
        expiresAt: Date.now() + STUDIO_SESSION_TTL_MS,
      });

      const projects = deps.ensureProjects();
      const customers = ensureCustomersStore().customers;
      const downloads = ensureDownloadsStore();
      const plans = ensurePlansStore().plans;

      res.json({
        ok: true,
        token,
        user: toPublicUser(user, projects, customers, downloads, plans),
      });
    });

    app.post('/api/studio/auth/logout', (req: Request, res: Response) => {
      const token = extractBearerToken(req);
      if (token) sessions.delete(token);
      res.json({ ok: true });
    });

    app.get(
      '/api/studio/auth/me',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        const user = req.studioUser!;
        const projects = deps.ensureProjects();
        const customers = ensureCustomersStore().customers;
        const downloads = ensureDownloadsStore();
        const plans = ensurePlansStore().plans;
        res.json({
          authenticated: true,
          user: toPublicUser(user, projects, customers, downloads, plans),
        });
      }
    );

    // Secure Forgot Password — records request for RK Studio Admin verification/issuance
    // NEVER exposes raw reset codes in unauthenticated responses!
    app.post('/api/studio/auth/forgot-password', (req: Request, res: Response) => {
      if (!checkRateLimit('studio-forgot', getClientIp(req), 8)) {
        res.status(429).json({
          error: 'बहुत अधिक अनुरोध। कृपया कुछ मिनट बाद पुनः प्रयास करें।',
        });
        return;
      }
      const body = stripDangerousKeys(
        (req.body || {}) as { email?: unknown; mobile?: unknown }
      );
      const email = cleanEmail(body.email);
      const mobileDigits = cleanDigits(body.mobile, 15);
      if (!EMAIL_REGEX.test(email)) {
        res.status(400).json({ error: 'कृपया मान्य ईमेल पता दर्ज करें।' });
        return;
      }

      const usersStore = ensureUsersStore();
      const user = usersStore.users.find((u) => u.email === email);
      if (user) {
        const resetsStore = ensureResetsStore();
        // Close any stale pending requests for the same user
        for (const r of resetsStore.requests) {
          if (r.userId === user.id && r.status === 'pending') {
            r.status = 'expired';
          }
        }
        const newReq: StoredResetRequest = {
          id: `rst_${crypto.randomBytes(6).toString('hex')}`,
          userId: user.id,
          email: user.email,
          studioName: user.studioName,
          ownerName: user.ownerName,
          mobile: mobileDigits || user.mobile,
          status: 'pending',
          codeHash: null,
          requestedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          completedAt: null,
        };
        resetsStore.requests.push(newReq);
        if (resetsStore.requests.length > 100) {
          resetsStore.requests = resetsStore.requests.slice(-100);
        }
        saveResetsStore(resetsStore);
      }

      // Generic non-enumerating response
      res.json({
        ok: true,
        message:
          'यदि यह ईमेल पंजीकृत है, तो पासवर्ड रीसेट अनुरोध सुरक्षित रूप से दर्ज कर दिया गया है। RK Studio Admin (WhatsApp +91 6265730692) द्वारा जारी वन-टाइम रीसेट कोड प्राप्त कर नीचे नया पासवर्ड सेट करें।',
      });
    });

    app.post('/api/studio/auth/reset-password', (req: Request, res: Response) => {
      if (!checkRateLimit('studio-reset', getClientIp(req), 10)) {
        res.status(429).json({
          error: 'बहुत अधिक प्रयास। कृपया कुछ मिनट बाद पुनः प्रयास करें।',
        });
        return;
      }
      const body = stripDangerousKeys(
        (req.body || {}) as {
          email?: unknown;
          resetCode?: unknown;
          newPassword?: unknown;
          confirmPassword?: unknown;
        }
      );

      const email = cleanEmail(body.email);
      const resetCode = cleanStr(body.resetCode, 64).toUpperCase();
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      const confirmPassword =
        typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

      if (!EMAIL_REGEX.test(email) || resetCode.length < 8) {
        res.status(400).json({ error: 'मान्य ईमेल और वन-टाइम रीसेट कोड आवश्यक है।' });
        return;
      }
      if (newPassword.length < 8 || newPassword.length > 128) {
        res
          .status(400)
          .json({ error: 'नया पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।' });
        return;
      }
      if (newPassword !== confirmPassword) {
        res
          .status(400)
          .json({ error: 'नया पासवर्ड और कन्फर्म पासवर्ड मेल नहीं खाते।' });
        return;
      }

      const resetsStore = ensureResetsStore();
      const incomingHash = sha256Hex(resetCode);
      const now = Date.now();
      const matched = resetsStore.requests.find(
        (r) =>
          r.email === email &&
          r.status === 'issued' &&
          r.codeHash !== null &&
          r.expiresAt !== null &&
          new Date(r.expiresAt).getTime() >= now &&
          timingSafeHexEqual(r.codeHash, incomingHash)
      );

      if (!matched) {
        res.status(400).json({
          error: 'रीसेट कोड अमान्य या समाप्त (expired) हो चुका है। कृपया नया कोड मांगें।',
        });
        return;
      }

      const usersStore = ensureUsersStore();
      const user = usersStore.users.find((u) => u.id === matched.userId);
      if (!user) {
        res.status(404).json({ error: 'अकाउंट नहीं मिला।' });
        return;
      }

      const { salt, hash } = hashPassword(newPassword);
      user.passwordSalt = salt;
      user.passwordHash = hash;
      user.updatedAt = new Date().toISOString();
      saveUsersStore(usersStore);

      matched.status = 'completed';
      matched.codeHash = null;
      matched.completedAt = new Date().toISOString();
      saveResetsStore(resetsStore);

      revokeSessionsForUser(user.id);

      res.json({
        ok: true,
        message: 'पासवर्ड सफलतापूर्वक बदल दिया गया है। अब नए पासवर्ड से लॉगिन करें।',
      });
    });

    app.post(
      '/api/studio/auth/change-password',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        const body = stripDangerousKeys(
          (req.body || {}) as {
            currentPassword?: unknown;
            newPassword?: unknown;
            confirmPassword?: unknown;
          }
        );
        const currentPassword =
          typeof body.currentPassword === 'string' ? body.currentPassword : '';
        const newPassword =
          typeof body.newPassword === 'string' ? body.newPassword : '';
        const confirmPassword =
          typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

        if (newPassword.length < 8 || newPassword.length > 128) {
          res
            .status(400)
            .json({ error: 'नया पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।' });
          return;
        }
        if (newPassword !== confirmPassword) {
          res
            .status(400)
            .json({ error: 'नया पासवर्ड और कन्फर्म पासवर्ड मेल नहीं खाते।' });
          return;
        }

        const usersStore = ensureUsersStore();
        const user = usersStore.users.find((u) => u.id === req.studioUser!.id);
        if (!user) {
          res.status(404).json({ error: 'अकाउंट नहीं मिला।' });
          return;
        }
        if (!verifyPassword(currentPassword, user.passwordSalt, user.passwordHash)) {
          res.status(400).json({ error: 'वर्तमान पासवर्ड गलत है।' });
          return;
        }

        const { salt, hash } = hashPassword(newPassword);
        user.passwordSalt = salt;
        user.passwordHash = hash;
        user.updatedAt = new Date().toISOString();
        saveUsersStore(usersStore);

        res.json({ ok: true, message: 'पासवर्ड सफलतापूर्वक अपडेट हो गया।' });
      }
    );

    // ------------------------------------------------------------------
    // 3. STUDIO DASHBOARD & PROFILE / LOGO
    // ------------------------------------------------------------------
    app.get(
      '/api/studio/dashboard',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        res.json(buildDashboardPayload(req.studioUser!));
      }
    );

    app.patch(
      '/api/studio/profile',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        const body = stripDangerousKeys(
          (req.body || {}) as Record<string, unknown>
        );
        const usersStore = ensureUsersStore();
        const user = usersStore.users.find((u) => u.id === req.studioUser!.id);
        if (!user) {
          res.status(404).json({ error: 'अकाउंट नहीं मिला।' });
          return;
        }

        const studioName = cleanStr(body.studioName, 90);
        const ownerName = cleanStr(body.ownerName, 80);
        const mobile = cleanStr(body.mobile, 24);
        const whatsapp = cleanDigits(body.whatsapp, 15);
        const city = cleanStr(body.city, 60);
        const address = cleanStr(body.address, 200);
        const bio = cleanStr(body.bio, 400);

        if (studioName && studioName.length >= 2) user.studioName = studioName;
        if (ownerName && ownerName.length >= 2) user.ownerName = ownerName;
        if (mobile && MOBILE_REGEX.test(mobile)) user.mobile = mobile;
        if (whatsapp) {
          user.whatsapp = whatsapp.length === 10 ? `91${whatsapp}` : whatsapp;
        }
        if (typeof body.city === 'string') user.city = city;
        if (typeof body.address === 'string') user.address = address;
        if (typeof body.bio === 'string') user.bio = bio;
        user.updatedAt = new Date().toISOString();
        saveUsersStore(usersStore);

        // Sync studioName / WhatsApp across caller's own wedding projects if requested
        if (body.syncToProjects === true) {
          const projects = deps.ensureProjects();
          let changed = false;
          for (const p of projects) {
            if (p.ownerId === user.id) {
              p.studioName = user.studioName;
              p.ownerStudioName = user.studioName;
              p.studioLogoUrl = user.logoUrl;
              p.contactPhone = user.mobile;
              p.whatsappNumber = user.whatsapp;
              changed = true;
            }
          }
          if (changed) deps.saveProjects(projects);
        }

        res.json({ ok: true, dashboard: buildDashboardPayload(user) });
      }
    );

    app.post(
      '/api/studio/profile/logo',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        try {
          const body = stripDangerousKeys(
            (req.body || {}) as { imageBase64?: unknown }
          );
          const raw = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
          const stripped = raw.includes(',') ? raw.split(',')[1] || '' : raw;
          if (!stripped) {
            res.status(400).json({ error: 'लोगो इमेज डेटा आवश्यक है।' });
            return;
          }
          const buf = Buffer.from(stripped, 'base64');
          const usersStore = ensureUsersStore();
          const user = usersStore.users.find((u) => u.id === req.studioUser!.id);
          if (!user) {
            res.status(404).json({ error: 'अकाउंट नहीं मिला।' });
            return;
          }

          const saved = saveImageBuffer(`logo-${user.id}`, buf, MAX_LOGO_BYTES);
          const oldLogo = user.logoUrl;
          user.logoUrl = saved.url;
          user.updatedAt = new Date().toISOString();
          saveUsersStore(usersStore);

          // Update logo on user's own wedding websites
          const projects = deps.ensureProjects();
          let changed = false;
          for (const p of projects) {
            if (p.ownerId === user.id) {
              p.studioLogoUrl = saved.url;
              changed = true;
            }
          }
          if (changed) deps.saveProjects(projects);
          if (oldLogo && oldLogo !== saved.url) safeUnlinkIfUnused(oldLogo);

          res.json({ ok: true, logoUrl: saved.url, dashboard: buildDashboardPayload(user) });
        } catch (err) {
          res.status(400).json({
            error: err instanceof Error ? err.message : 'लोगो अपलोड असफल रहा।',
          });
        }
      }
    );

    // ------------------------------------------------------------------
    // 4. STUDIO WEDDING PROJECTS CRUD (Strictly Tenant-Scoped!)
    // ------------------------------------------------------------------
    app.post(
      '/api/studio/projects',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        const user = req.studioUser!;
        if (!user.permissions.canCreateProjects) {
          res.status(403).json({
            error: 'नया वेडिंग प्रोजेक्ट बनाने की अनुमति आपके अकाउंट पर बंद है।',
          });
          return;
        }

        const plans = ensurePlansStore().plans;
        const plan = getUserPlan(user, plans);
        const projects = deps.ensureProjects();
        const ownedCount = projects.filter((p) => p.ownerId === user.id).length;
        // Free & Premium users get UNLIMITED wedding projects when maxProjects is 0
        if (plan.maxProjects > 0 && ownedCount >= plan.maxProjects) {
          res.status(403).json({
            error: `आपके "${plan.name}" प्लान की सीमा (${plan.maxProjects} वेबसाइट) पूरी हो गई है। अपग्रेड के लिए RK Studio से संपर्क करें।`,
          });
          return;
        }

        const body = stripDangerousKeys(
          (req.body || {}) as Record<string, unknown>
        );
        const groomName = cleanStr(body.groomName, 60);
        const brideName = cleanStr(body.brideName, 60);
        if (!groomName || !brideName) {
          res.status(400).json({ error: 'वर और वधू दोनों के नाम आवश्यक हैं।' });
          return;
        }

        const weddingDateISO =
          cleanStr(body.weddingDateISO, 40) || '2026-11-25T19:00:00';
        const weddingDateDisplay =
          cleanStr(body.weddingDateDisplay, 60) || '25 नवम्बर 2026';
        const weddingDay = cleanStr(body.weddingDay, 30) || 'बुधवार';
        const weddingTimeDisplay =
          cleanStr(body.weddingTimeDisplay, 60) || 'शाम 07:00 बजे से';
        const venueName = cleanStr(body.venueName, 120) || 'रॉयल पैलेस गार्डन';
        const venueCity = cleanStr(body.venueCity, 80) || user.city || 'भारत';
        const venueAddress =
          cleanStr(body.venueAddress, 220) || `${venueName}, ${venueCity}`;
        const tagline =
          cleanStr(body.tagline, 120) || 'दो दिल, एक सफ़र, जन्मों का साथ';
        const groomFather = cleanStr(body.groomFather, 70);
        const groomMother = cleanStr(body.groomMother, 70);
        const brideFather = cleanStr(body.brideFather, 70);
        const brideMother = cleanStr(body.brideMother, 70);

        const groomParentsText =
          cleanStr(body.groomParentsText, 180) ||
          (groomFather || groomMother
            ? [
                groomFather ? `सुपुत्र : ${groomFather}` : '',
                groomMother
                  ? `${groomFather ? 'एवं ' : 'सुपुत्र : '}${groomMother}`
                  : '',
              ]
                .filter(Boolean)
                .join('\n')
            : 'सुपुत्र : श्री पिता जी\nएवं श्रीमती माता जी');

        const brideParentsText =
          cleanStr(body.brideParentsText, 180) ||
          (brideFather || brideMother
            ? [
                brideFather ? `सुपुत्री : ${brideFather}` : '',
                brideMother
                  ? `${brideFather ? 'एवं ' : 'सुपुत्री : '}${brideMother}`
                  : '',
              ]
                .filter(Boolean)
                .join('\n')
            : 'सुपुत्री : श्री पिता जी\nएवं श्रीमती माता जी');

        const groomFamilyText =
          cleanStr(body.groomFamilyText, 100) || `समस्त ${groomName} परिवार`;
        const brideFamilyText =
          cleanStr(body.brideFamilyText, 100) || `समस्त ${brideName} परिवार`;

        const existingSlugs = new Set(projects.map((p) => p.slug));
        const slug = slugifyCouple(groomName, brideName, existingSlugs);

        let heroImageUrl = DEFAULT_WEDDING_IMAGES.hero;
        if (typeof body.heroImageBase64 === 'string' && body.heroImageBase64.trim()) {
          const stripped = body.heroImageBase64.includes(',')
            ? body.heroImageBase64.split(',')[1] || ''
            : body.heroImageBase64;
          const buf = Buffer.from(stripped, 'base64');
          const used = calculateUserStorageBytes(user, projects);
          const limitMb = subSvc.getUserStorageLimitMb(user.id);
          if (used + buf.length > limitMb * 1024 * 1024) {
            res.status(403).json({
              error: `आपका स्टोरेज कोटा (${limitMb} MB) पूरा हो चुका है। अधिक स्टोरेज के लिए प्रीमियम प्लान सक्रिय करें।`,
            });
            return;
          }
          heroImageUrl = saveImageBuffer(`${slug}-hero`, buf, MAX_PHOTO_BYTES).url;
        }

        const now = new Date().toISOString();
        const newProject: WeddingProject = {
          slug,
          ownerId: user.id,
          ownerStudioName: user.studioName,
          studioLogoUrl: user.logoUrl || '',
          studioName: user.studioName,
          invocationTop: '|| श्री गणेशाय नमः ||',
          patrikaTitle: 'शुभ विवाह',
          groomLabel: 'वर (हमारे सुपुत्र)',
          brideLabel: 'कन्या (सुपुत्री)',
          coupleConnector: cleanStr(body.coupleConnector, 20) || 'संग',
          groomName,
          brideName,
          groomParentsText,
          brideParentsText,
          groomFamilyText,
          brideFamilyText,
          tagline,
          invitationLead:
            'परमपिता परमेश्वर की असीम कृपा से हम आपको हमारे सुपुत्र के शुभ विवाह समारोह में सादर आमंत्रित करते हैं।',
          weddingDateISO,
          weddingDateDisplay,
          weddingDay,
          weddingTimeDisplay,
          venueName,
          venueCity,
          venueAddress,
          heroImageUrl,
          storyHeadline: 'दोस्ती से जन्मों के साथ तक',
          storyExcerpt:
            'अपनों के स्नेह और आशीर्वाद के साथ हमारे नए जीवन की मंगल शुरुआत।',
          storyFull:
            'आपकी स्नेहिल उपस्थिति और आशीर्वाद हमारे इस मंगल अवसर को और भी यादगार बनाएंगे।',
          storyImageUrl: heroImageUrl,
          varPakshTitle: 'वर पक्ष',
          varPakshSubtitle: 'माता-पिता एवं परिवारजन',
          varPaksh: [
            { relation: 'पिता जी', name: groomFather || 'श्री पिता जी' },
            { relation: 'माता जी', name: groomMother || 'श्रीमती माता जी' },
          ],
          kanyaPakshTitle: 'कन्या पक्ष',
          kanyaPakshSubtitle: 'माता-पिता एवं परिवारजन',
          kanyaPaksh: [
            { relation: 'पिता जी', name: brideFather || 'श्री पिता जी' },
            { relation: 'माता जी', name: brideMother || 'श्रीमती माता जी' },
          ],
          familySignOff: `${groomName} एवं ${brideName} परिवार`,
          contactPhone: cleanStr(body.contactPhone, 24) || user.mobile,
          whatsappNumber: cleanDigits(body.whatsappNumber, 15) || user.whatsapp,
          planTier: plan.priceMonthlyInr > 0 ? 'Cinematic Pro' : 'Studio Starter',
          events: [
            {
              id: 'ev-haldi',
              name: 'हल्दी एवं मंगल स्नान',
              dateLabel: weddingDateDisplay,
              timeLabel: 'सुबह 10:00 बजे',
              venue: venueName,
              dressCode: 'पीला पारंपरिक परिधान',
              description: 'मंगल गीतों और हल्दी की रस्म के साथ शुभ शुरुआत।',
              imageUrl: DEFAULT_WEDDING_IMAGES.haldi,
            },
            {
              id: 'ev-vivah',
              name: 'शुभ विवाह एवं पाणिग्रहण',
              dateLabel: weddingDateDisplay,
              timeLabel: weddingTimeDisplay,
              venue: venueName,
              dressCode: 'शाही पारंपरिक परिधान',
              description: 'वरमाला, सात फेरे एवं स्नेह भोज।',
              imageUrl: DEFAULT_WEDDING_IMAGES.mandap,
            },
          ],
          gallery: [
            {
              id: 'gal-1',
              type: 'photo',
              title: `${groomName} & ${brideName} Portrait`,
              caption: tagline,
              category: 'प्री-वेडिंग',
              imageUrl: heroImageUrl,
              aspect: 'wide',
            },
            {
              id: 'gal-2',
              type: 'photo',
              title: 'Sacred Mandap & Rituals',
              caption: venueName,
              category: 'विवाह',
              imageUrl: DEFAULT_WEDDING_IMAGES.mandap,
              aspect: 'square',
            },
          ],
          videos: [],
          rsvps: [],
          creatorKey: crypto.randomBytes(16).toString('hex'),
          createdAt: now,
        };

        projects.unshift(newProject);
        deps.saveProjects(projects);

        res.status(201).json({
          ok: true,
          project: deps.sanitizePublicProject(newProject),
          dashboard: buildDashboardPayload(user),
        });
      }
    );

    app.get(
      '/api/studio/projects/:slug',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        const slug = cleanStr(req.params.slug, 80).toLowerCase();
        const projects = deps.ensureProjects();
        const project = projects.find((p) => p.slug === slug);
        if (!project || project.ownerId !== req.studioUser!.id) {
          res.status(404).json({ error: 'प्रोजेक्ट नहीं मिला या आपके खाते से संबंधित नहीं है।' });
          return;
        }
        res.json({ project: deps.sanitizePublicProject(project) });
      }
    );

    app.patch(
      '/api/studio/projects/:slug',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        const slug = cleanStr(req.params.slug, 80).toLowerCase();
        const projects = deps.ensureProjects();
        const project = projects.find((p) => p.slug === slug);
        if (!project || project.ownerId !== req.studioUser!.id) {
          res.status(404).json({ error: 'प्रोजेक्ट नहीं मिला या अनुमति नहीं है।' });
          return;
        }
        const body = stripDangerousKeys(
          (req.body || {}) as Record<string, unknown>
        );
        const updatable: Array<[keyof WeddingProject, number]> = [
          ['groomName', 60],
          ['brideName', 60],
          ['coupleConnector', 20],
          ['weddingDateDisplay', 60],
          ['weddingDateISO', 40],
          ['weddingDay', 30],
          ['weddingTimeDisplay', 60],
          ['venueName', 120],
          ['venueCity', 80],
          ['venueAddress', 220],
          ['tagline', 140],
          ['groomParentsText', 180],
          ['brideParentsText', 180],
          ['groomFamilyText', 120],
          ['brideFamilyText', 120],
          ['familySignOff', 120],
          ['contactPhone', 24],
        ];
        for (const [key, maxLen] of updatable) {
          if (typeof body[key] === 'string') {
            (project as unknown as Record<string, unknown>)[key] = cleanStr(
              body[key],
              maxLen
            );
          }
        }
        if (typeof body.whatsappNumber === 'string') {
          project.whatsappNumber = cleanDigits(body.whatsappNumber, 15);
        }

        deps.saveProjects(projects);
        res.json({
          ok: true,
          project: deps.sanitizePublicProject(project),
          dashboard: buildDashboardPayload(req.studioUser!),
        });
      }
    );

    app.delete(
      '/api/studio/projects/:slug',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        const slug = cleanStr(req.params.slug, 80).toLowerCase();
        const projects = deps.ensureProjects();
        const idx = projects.findIndex((p) => p.slug === slug);
        if (idx === -1 || projects[idx].ownerId !== req.studioUser!.id) {
          res.status(404).json({ error: 'प्रोजेक्ट नहीं मिला या अनुमति नहीं है।' });
          return;
        }
        const removed = projects[idx];
        projects.splice(idx, 1);
        deps.saveProjects(projects);

        // Unlink orphan uploaded files belonging exclusively to this project
        const mediaUrls = [
          removed.heroImageUrl,
          removed.storyImageUrl,
          removed.bridePhotoUrl || '',
          removed.weddingSong?.url || '',
          ...(removed.gallery || []).map((g) => g.imageUrl),
          ...(removed.videos || []).map((v) => v.videoUrl),
        ];
        for (const u of mediaUrls) {
          if (u) safeUnlinkIfUnused(u, removed.slug);
        }

        res.json({ ok: true, dashboard: buildDashboardPayload(req.studioUser!) });
      }
    );

    // Multi-Photo Upload (multipart/form-data field "photos")
    app.post(
      '/api/studio/projects/:slug/photos',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        const user = req.studioUser!;
        if (!user.permissions.canUploadPhotos) {
          res.status(403).json({ error: 'फ़ोटो अपलोड की अनुमति आपके अकाउंट पर बंद है।' });
          return;
        }

        photoUpload.array('photos', 16)(req, res, (uploadErr) => {
          if (uploadErr) {
            res.status(400).json({
              error:
                uploadErr instanceof Error
                  ? uploadErr.message
                  : 'फ़ोटो अपलोड असफल रहा।',
            });
            return;
          }

          const slug = cleanStr(req.params.slug, 80).toLowerCase();
          const projects = deps.ensureProjects();
          const project = projects.find((p) => p.slug === slug);
          if (!project || project.ownerId !== user.id) {
            res.status(404).json({ error: 'प्रोजेक्ट नहीं मिला या अनुमति नहीं है।' });
            return;
          }

          const files = (req.files as Express.Multer.File[]) || [];
          if (files.length === 0) {
            res.status(400).json({ error: 'कृपया कम से कम 1 फ़ोटो चुनें।' });
            return;
          }

          const limitMb = subSvc.getUserStorageLimitMb(user.id);
          const currentUsed = calculateUserStorageBytes(user, projects);
          const incomingBytes = files.reduce((s, f) => s + f.size, 0);
          if (currentUsed + incomingBytes > limitMb * 1024 * 1024) {
            res.status(403).json({
              error: `स्टोरेज सीमा (${limitMb} MB) पूरी हो रही है। कृपया कम फ़ोटो चुनें या प्रीमियम प्लान सक्रिय करें।`,
            });
            return;
          }

          const category = cleanStr(req.body?.category, 40) || 'एल्बम';
          const caption = cleanStr(req.body?.caption, 140) || '';
          const setFirstAsHero = req.body?.setFirstAsHero === 'true';

          const added: GalleryItem[] = [];
          try {
            for (const f of files) {
              const saved = saveImageBuffer(`${slug}-gal`, f.buffer, MAX_PHOTO_BYTES);
              const baseTitle = cleanStr(
                path.basename(f.originalname || 'Wedding Photo', path.extname(f.originalname || '')),
                80
              );
              const item: GalleryItem = {
                id: `gal-${crypto.randomBytes(5).toString('hex')}`,
                type: 'photo',
                title: baseTitle.replace(/[_-]+/g, ' ') || 'Wedding Moment',
                caption: caption || `${project.groomName} & ${project.brideName}`,
                category,
                imageUrl: saved.url,
                aspect: 'square',
              };
              project.gallery.push(item);
              added.push(item);
            }
            if (setFirstAsHero && added[0]) {
              project.heroImageUrl = added[0].imageUrl;
            }
            deps.saveProjects(projects);
            res.status(201).json({
              ok: true,
              addedCount: added.length,
              project: deps.sanitizePublicProject(project),
              dashboard: buildDashboardPayload(user),
            });
          } catch (err) {
            for (const a of added) safeUnlinkIfUnused(a.imageUrl);
            res.status(400).json({
              error: err instanceof Error ? err.message : 'फ़ोटो सेव नहीं हो पाई।',
            });
          }
        });
      }
    );

    app.delete(
      '/api/studio/projects/:slug/photos/:photoId',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        const slug = cleanStr(req.params.slug, 80).toLowerCase();
        const photoId = cleanStr(req.params.photoId, 80);
        const projects = deps.ensureProjects();
        const project = projects.find((p) => p.slug === slug);
        if (!project || project.ownerId !== req.studioUser!.id) {
          res.status(404).json({ error: 'प्रोजेक्ट नहीं मिला या अनुमति नहीं है।' });
          return;
        }
        const idx = project.gallery.findIndex((g) => g.id === photoId);
        if (idx === -1) {
          res.status(404).json({ error: 'फ़ोटो नहीं मिली।' });
          return;
        }
        const [removed] = project.gallery.splice(idx, 1);
        deps.saveProjects(projects);
        safeUnlinkIfUnused(removed.imageUrl);

        res.json({
          ok: true,
          project: deps.sanitizePublicProject(project),
          dashboard: buildDashboardPayload(req.studioUser!),
        });
      }
    );

    // Wedding Video Upload (multipart/form-data field "video")
    app.post(
      '/api/studio/projects/:slug/videos',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        const user = req.studioUser!;
        const plans = ensurePlansStore().plans;
        const plan = getUserPlan(user, plans);

        if (!user.permissions.canUploadVideos || !plan.allowVideos) {
          res.status(403).json({
            error: 'वीडियो अपलोड की सुविधा आपके प्लान या अकाउंट अनुमति में बंद है।',
          });
          return;
        }

        videoUpload.single('video')(req, res, (uploadErr) => {
          const uploadedFile = req.file;
          const cleanupUploaded = () => {
            if (uploadedFile?.path && uploadedFile.path.startsWith(deps.uploadsDir + path.sep)) {
              try {
                fs.unlinkSync(uploadedFile.path);
              } catch {
                // ignore
              }
            }
          };

          if (uploadErr) {
            cleanupUploaded();
            res.status(400).json({
              error:
                uploadErr instanceof Error
                  ? uploadErr.message
                  : 'वीडियो अपलोड असफल रहा।',
            });
            return;
          }
          if (!uploadedFile) {
            res.status(400).json({ error: 'कृपया MP4, WebM या MOV वीडियो चुनें।' });
            return;
          }

          const slug = cleanStr(req.params.slug, 80).toLowerCase();
          const projects = deps.ensureProjects();
          const project = projects.find((p) => p.slug === slug);
          if (!project || project.ownerId !== user.id) {
            cleanupUploaded();
            res.status(404).json({ error: 'प्रोजेक्ट नहीं मिला या अनुमति नहीं है।' });
            return;
          }

          const limitMb = subSvc.getUserStorageLimitMb(user.id);
          const currentUsed = calculateUserStorageBytes(user, projects);
          if (currentUsed + uploadedFile.size > limitMb * 1024 * 1024) {
            cleanupUploaded();
            res.status(403).json({
              error: `स्टोरेज सीमा (${limitMb} MB) पूरी हो रही है। यह वीडियो अपलोड करने के लिए प्रीमियम प्लान सक्रिय करें।`,
            });
            return;
          }

          const title =
            cleanStr(req.body?.title, 90) ||
            cleanStr(
              path.basename(
                uploadedFile.originalname || 'Wedding Film',
                path.extname(uploadedFile.originalname || '')
              ),
              80
            ).replace(/[_-]+/g, ' ') ||
            'Wedding Highlight Film';
          const caption = cleanStr(req.body?.caption, 180) || '';
          const category = cleanStr(req.body?.category, 40) || 'हाइलाइट फ़िल्म';

          const videoItem: WeddingVideoItem = {
            id: `vid-${crypto.randomBytes(5).toString('hex')}`,
            title,
            caption,
            category,
            videoUrl: `/uploads/${path.basename(uploadedFile.path)}`,
            sizeBytes: uploadedFile.size,
            mimeType: uploadedFile.mimetype || 'video/mp4',
            createdAt: new Date().toISOString(),
          };

          project.videos = [...(project.videos || []), videoItem];
          deps.saveProjects(projects);

          res.status(201).json({
            ok: true,
            video: videoItem,
            project: deps.sanitizePublicProject(project),
            dashboard: buildDashboardPayload(user),
          });
        });
      }
    );

    app.delete(
      '/api/studio/projects/:slug/videos/:videoId',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        const slug = cleanStr(req.params.slug, 80).toLowerCase();
        const videoId = cleanStr(req.params.videoId, 80);
        const projects = deps.ensureProjects();
        const project = projects.find((p) => p.slug === slug);
        if (!project || project.ownerId !== req.studioUser!.id) {
          res.status(404).json({ error: 'प्रोजेक्ट नहीं मिला या अनुमति नहीं है।' });
          return;
        }
        const videos = project.videos || [];
        const idx = videos.findIndex((v) => v.id === videoId);
        if (idx === -1) {
          res.status(404).json({ error: 'वीडियो नहीं मिला।' });
          return;
        }
        const [removed] = videos.splice(idx, 1);
        project.videos = videos;
        deps.saveProjects(projects);
        safeUnlinkIfUnused(removed.videoUrl);

        res.json({
          ok: true,
          project: deps.sanitizePublicProject(project),
          dashboard: buildDashboardPayload(req.studioUser!),
        });
      }
    );

    // ------------------------------------------------------------------
    // 5. STUDIO CUSTOMER DIRECTORY (Tenant-Scoped!)
    // ------------------------------------------------------------------
    app.post(
      '/api/studio/customers',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        const user = req.studioUser!;
        const body = stripDangerousKeys(
          (req.body || {}) as Record<string, unknown>
        );
        const coupleTitle = cleanStr(body.coupleTitle, 100);
        const contactName = cleanStr(body.contactName, 80);
        if (!coupleTitle && !contactName) {
          res.status(400).json({ error: 'ग्राहक या कपल का नाम आवश्यक है।' });
          return;
        }
        const now = new Date().toISOString();
        const mobile = cleanStr(body.mobile, 24);
        const waRaw = cleanDigits(body.whatsapp || mobile, 15);
        const record: StudioCustomerRecord = {
          id: `cust_${crypto.randomBytes(6).toString('hex')}`,
          ownerId: user.id,
          coupleTitle: coupleTitle || contactName,
          contactName: contactName || coupleTitle,
          mobile,
          whatsapp: waRaw.length === 10 ? `91${waRaw}` : waRaw,
          email: cleanEmail(body.email),
          city: cleanStr(body.city, 60),
          weddingDate: cleanStr(body.weddingDate, 40),
          linkedProjectSlug: cleanStr(body.linkedProjectSlug, 80).toLowerCase(),
          notes: cleanStr(body.notes, 300),
          createdAt: now,
          updatedAt: now,
        };

        const store = ensureCustomersStore();
        store.customers.unshift(record);
        saveCustomersStore(store);

        res.status(201).json({
          ok: true,
          customer: record,
          dashboard: buildDashboardPayload(user),
        });
      }
    );

    app.patch(
      '/api/studio/customers/:id',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        const id = cleanStr(req.params.id, 60);
        const store = ensureCustomersStore();
        const record = store.customers.find(
          (c) => c.id === id && c.ownerId === req.studioUser!.id
        );
        if (!record) {
          res.status(404).json({ error: 'ग्राहक रिकॉर्ड नहीं मिला।' });
          return;
        }
        const body = stripDangerousKeys(
          (req.body || {}) as Record<string, unknown>
        );
        if (typeof body.coupleTitle === 'string') {
          record.coupleTitle = cleanStr(body.coupleTitle, 100) || record.coupleTitle;
        }
        if (typeof body.contactName === 'string') {
          record.contactName = cleanStr(body.contactName, 80);
        }
        if (typeof body.mobile === 'string') record.mobile = cleanStr(body.mobile, 24);
        if (typeof body.whatsapp === 'string') {
          const wa = cleanDigits(body.whatsapp, 15);
          record.whatsapp = wa.length === 10 ? `91${wa}` : wa;
        }
        if (typeof body.email === 'string') record.email = cleanEmail(body.email);
        if (typeof body.city === 'string') record.city = cleanStr(body.city, 60);
        if (typeof body.weddingDate === 'string') {
          record.weddingDate = cleanStr(body.weddingDate, 40);
        }
        if (typeof body.linkedProjectSlug === 'string') {
          record.linkedProjectSlug = cleanStr(body.linkedProjectSlug, 80).toLowerCase();
        }
        if (typeof body.notes === 'string') record.notes = cleanStr(body.notes, 300);
        record.updatedAt = new Date().toISOString();
        saveCustomersStore(store);

        res.json({ ok: true, customer: record, dashboard: buildDashboardPayload(req.studioUser!) });
      }
    );

    app.delete(
      '/api/studio/customers/:id',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        const id = cleanStr(req.params.id, 60);
        const store = ensureCustomersStore();
        const idx = store.customers.findIndex(
          (c) => c.id === id && c.ownerId === req.studioUser!.id
        );
        if (idx === -1) {
          res.status(404).json({ error: 'ग्राहक रिकॉर्ड नहीं मिला।' });
          return;
        }
        store.customers.splice(idx, 1);
        saveCustomersStore(store);

        res.json({ ok: true, dashboard: buildDashboardPayload(req.studioUser!) });
      }
    );

    // ------------------------------------------------------------------
    // 6. ADMIN MULTI-USER, PERMISSIONS, PLANS, STORAGE & DOWNLOADS ROUTES
    // ------------------------------------------------------------------
    app.get(
      '/api/admin/studio-overview',
      requireAdminRead,
      (_req: Request, res: Response) => {
        res.json(buildAdminOverviewPayload());
      }
    );

    app.patch(
      '/api/admin/studio-users/:id',
      requireAdminWrite,
      (req: Request, res: Response) => {
        const id = cleanStr(req.params.id, 60);
        const usersStore = ensureUsersStore();
        const user = usersStore.users.find((u) => u.id === id);
        if (!user) {
          res.status(404).json({ error: 'स्टूडियो यूज़र नहीं मिला।' });
          return;
        }

        const body = stripDangerousKeys(
          (req.body || {}) as Record<string, unknown>
        );
        if (typeof body.studioName === 'string' && body.studioName.trim().length >= 2) {
          user.studioName = cleanStr(body.studioName, 90);
        }
        if (typeof body.ownerName === 'string' && body.ownerName.trim().length >= 2) {
          user.ownerName = cleanStr(body.ownerName, 80);
        }
        if (typeof body.mobile === 'string' && body.mobile.trim()) {
          user.mobile = cleanStr(body.mobile, 24);
        }
        if (typeof body.whatsapp === 'string' && body.whatsapp.trim()) {
          const wa = cleanDigits(body.whatsapp, 15);
          user.whatsapp = wa.length === 10 ? `91${wa}` : wa;
        }
        if (typeof body.city === 'string') user.city = cleanStr(body.city, 60);
        if (typeof body.address === 'string') user.address = cleanStr(body.address, 200);
        if (typeof body.bio === 'string') user.bio = cleanStr(body.bio, 400);

        if (body.status === 'active' || body.status === 'blocked') {
          user.status = body.status;
          if (body.status === 'blocked') {
            revokeSessionsForUser(user.id);
          }
        }

        if (typeof body.planId === 'string') {
          const plans = ensurePlansStore().plans;
          if (plans.some((pl) => pl.id === body.planId)) {
            user.planId = body.planId;
          }
        }

        if (body.permissions && typeof body.permissions === 'object') {
          const pIn = body.permissions as Record<string, unknown>;
          user.permissions = {
            canCreateProjects:
              typeof pIn.canCreateProjects === 'boolean'
                ? pIn.canCreateProjects
                : user.permissions.canCreateProjects,
            canUploadPhotos:
              typeof pIn.canUploadPhotos === 'boolean'
                ? pIn.canUploadPhotos
                : user.permissions.canUploadPhotos,
            canUploadVideos:
              typeof pIn.canUploadVideos === 'boolean'
                ? pIn.canUploadVideos
                : user.permissions.canUploadVideos,
            canDownloadPdf:
              typeof pIn.canDownloadPdf === 'boolean'
                ? pIn.canDownloadPdf
                : user.permissions.canDownloadPdf,
            canDownloadZip:
              typeof pIn.canDownloadZip === 'boolean'
                ? pIn.canDownloadZip
                : user.permissions.canDownloadZip,
            canGenerateQr:
              typeof pIn.canGenerateQr === 'boolean'
                ? pIn.canGenerateQr
                : user.permissions.canGenerateQr,
          };
        }

        user.updatedAt = new Date().toISOString();
        saveUsersStore(usersStore);

        res.json({ ok: true, overview: buildAdminOverviewPayload() });
      }
    );

    app.delete(
      '/api/admin/studio-users/:id',
      requireAdminWrite,
      (req: Request, res: Response) => {
        const id = cleanStr(req.params.id, 60);
        const deleteProjects = req.query.deleteProjects === 'true';
        const usersStore = ensureUsersStore();
        const idx = usersStore.users.findIndex((u) => u.id === id);
        if (idx === -1) {
          res.status(404).json({ error: 'स्टूडियो यूज़र नहीं मिला।' });
          return;
        }
        const [removed] = usersStore.users.splice(idx, 1);
        saveUsersStore(usersStore);
        revokeSessionsForUser(removed.id);

        // Remove caller's private customer CRM rows
        const custStore = ensureCustomersStore();
        custStore.customers = custStore.customers.filter((c) => c.ownerId !== removed.id);
        saveCustomersStore(custStore);

        if (deleteProjects) {
          const projects = deps.ensureProjects();
          const kept = projects.filter((p) => p.ownerId !== removed.id);
          deps.saveProjects(kept);
        }

        if (removed.logoUrl) safeUnlinkIfUnused(removed.logoUrl);

        res.json({ ok: true, overview: buildAdminOverviewPayload() });
      }
    );

    // Admin issues a 1-time 15-minute password reset code (stored only as SHA-256 hash)
    app.post(
      '/api/admin/studio-users/:id/issue-reset-code',
      requireAdminWrite,
      (req: Request, res: Response) => {
        const id = cleanStr(req.params.id, 60);
        const user = ensureUsersStore().users.find((u) => u.id === id);
        if (!user) {
          res.status(404).json({ error: 'स्टूडियो यूज़र नहीं मिला।' });
          return;
        }

        const rawCode = `RK-${crypto.randomBytes(4).toString('hex').toUpperCase()}-${crypto
          .randomBytes(2)
          .toString('hex')
          .toUpperCase()}`;
        const expiresAt = new Date(Date.now() + RESET_CODE_TTL_MS).toISOString();

        const resetsStore = ensureResetsStore();
        for (const r of resetsStore.requests) {
          if (r.userId === user.id && (r.status === 'pending' || r.status === 'issued')) {
            r.status = 'expired';
            r.codeHash = null;
          }
        }
        resetsStore.requests.push({
          id: `rst_${crypto.randomBytes(6).toString('hex')}`,
          userId: user.id,
          email: user.email,
          studioName: user.studioName,
          ownerName: user.ownerName,
          mobile: user.mobile,
          status: 'issued',
          codeHash: sha256Hex(rawCode),
          requestedAt: new Date().toISOString(),
          expiresAt,
          completedAt: null,
        });
        saveResetsStore(resetsStore);

        res.json({
          ok: true,
          email: user.email,
          resetCode: rawCode,
          expiresAt,
          overview: buildAdminOverviewPayload(),
        });
      }
    );

    // ------------------------------------------------------------------
    // 6. STUDIO USER SUBSCRIPTION & SECURE PAYMENT ROUTES
    // ------------------------------------------------------------------
    app.get(
      '/api/studio/payments',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        const user = req.studioUser!;
        res.json({
          subscription: subSvc.getUserSubscriptionSummary(user.id),
          payments: subSvc.getUserPayments(user.id),
          plans: ensurePlansStore().plans.filter((p) => p.active),
          paymentConfig: subSvc.getPaymentGatewaySettings(),
        });
      }
    );

    app.post(
      '/api/studio/payments/create-order',
      requireStudioUser,
      async (req: StudioAuthenticatedRequest, res: Response) => {
        if (!checkRateLimit('pay-order', getClientIp(req), 25)) {
          res.status(429).json({ error: 'बहुत अधिक भुगतान प्रयास। कृपया कुछ देर बाद प्रयास करें।' });
          return;
        }
        const user = req.studioUser!;
        const body = stripDangerousKeys(
          (req.body || {}) as Record<string, unknown>
        );
        const planId = cleanStr(body.planId, 50);
        const rawMethod = cleanStr(body.method, 20);
        const method =
          rawMethod === 'qr' || rawMethod === 'razorpay' ? rawMethod : 'upi';

        try {
          const result = await subSvc.createPaymentOrder({
            userId: user.id,
            studioName: user.studioName,
            ownerName: user.ownerName,
            userEmail: user.email,
            userMobile: user.mobile,
            planId,
            method,
          });
          res.status(201).json({
            ok: true,
            payment: result.payment,
            upiDeepLink: result.upiDeepLink,
            gatewayConfig: result.gatewayConfig,
            dashboard: buildDashboardPayload(user),
          });
        } catch (err) {
          res.status(400).json({
            error: err instanceof Error ? err.message : 'ऑर्डर बनाने में समस्या आई।',
          });
        }
      }
    );

    app.post(
      '/api/studio/payments/submit-upi',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        if (!checkRateLimit('pay-submit', getClientIp(req), 20)) {
          res.status(429).json({ error: 'बहुत अधिक प्रयास। कृपया कुछ मिनट बाद पुनः प्रयास करें।' });
          return;
        }
        const user = req.studioUser!;
        const body = stripDangerousKeys(
          (req.body || {}) as Record<string, unknown>
        );
        const orderId = cleanStr(body.orderId, 50);
        const utrNumber = cleanStr(body.utrNumber, 40);
        const payerUpiId = cleanStr(body.payerUpiId, 80);
        const method = body.method === 'qr' ? 'qr' : 'upi';

        if (!orderId || !utrNumber) {
          res.status(400).json({ error: 'ऑर्डर ID और UTR / Transaction नंबर दोनों आवश्यक हैं।' });
          return;
        }

        try {
          const payment = subSvc.submitUpiPaymentProof({
            userId: user.id,
            orderId,
            utrNumber,
            payerUpiId,
            method,
          });
          res.json({
            ok: true,
            payment,
            message:
              'आपका UTR नंबर सुरक्षित रूप से दर्ज हो गया है (Pending Verification)। RK Studio Admin सत्यापन के तुरंत बाद प्रीमियम प्लान सक्रिय होगा।',
            dashboard: buildDashboardPayload(user),
          });
        } catch (err) {
          res.status(400).json({
            error: err instanceof Error ? err.message : 'UTR सबमिट नहीं हो सका।',
          });
        }
      }
    );

    app.post(
      '/api/studio/payments/verify-razorpay',
      requireStudioUser,
      (req: StudioAuthenticatedRequest, res: Response) => {
        const user = req.studioUser!;
        const body = stripDangerousKeys(
          (req.body || {}) as Record<string, unknown>
        );
        const razorpayOrderId = cleanStr(body.razorpay_order_id || body.razorpayOrderId, 80);
        const razorpayPaymentId = cleanStr(
          body.razorpay_payment_id || body.razorpayPaymentId,
          80
        );
        const razorpaySignature = cleanStr(
          body.razorpay_signature || body.razorpaySignature,
          160
        );

        if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
          res.status(400).json({ error: 'अपूर्ण गेटवे भुगतान विवरण।' });
          return;
        }

        try {
          const { payment, subscription } = subSvc.verifyRazorpayPayment({
            userId: user.id,
            razorpayOrderId,
            razorpayPaymentId,
            razorpaySignature,
          });
          const usersStore = ensureUsersStore();
          const u = usersStore.users.find((x) => x.id === user.id);
          if (u) {
            u.planId = payment.planId;
            u.updatedAt = new Date().toISOString();
            saveUsersStore(usersStore);
          }
          res.json({
            ok: true,
            payment,
            subscription,
            dashboard: buildDashboardPayload(u || user),
          });
        } catch (err) {
          res.status(400).json({
            error: err instanceof Error ? err.message : 'भुगतान सत्यापन असफल रहा।',
          });
        }
      }
    );

    // ------------------------------------------------------------------
    // 7. ADMIN SUBSCRIPTION, PAYMENT VERIFICATION & PLANS CRUD
    // ------------------------------------------------------------------
    app.patch(
      '/api/admin/payment-settings',
      requireAdminWrite,
      (req: Request, res: Response) => {
        const body = stripDangerousKeys(
          (req.body || {}) as Record<string, unknown>
        );
        try {
          const paymentConfig = subSvc.updatePaymentGatewaySettings({
            upiId: body.upiId,
            upiDisplayName: body.upiDisplayName,
            paymentInstructions: body.paymentInstructions,
            supportWhatsapp: body.supportWhatsapp,
            razorpayEnabled: body.razorpayEnabled,
            razorpayAutoFallbackToUpi: body.razorpayAutoFallbackToUpi,
          });
          res.json({ ok: true, paymentConfig, overview: buildAdminOverviewPayload() });
        } catch (err) {
          res.status(400).json({
            error: err instanceof Error ? err.message : 'पेमेंट सेटिंग्स अपडेट नहीं हो सकीं।',
          });
        }
      }
    );

    app.post(
      '/api/admin/payment-settings/test-razorpay',
      requireAdminWrite,
      async (req: Request, res: Response) => {
        if (!checkRateLimit('admin-rzp-test', getClientIp(req), 12)) {
          res.status(429).json({
            ok: false,
            error: 'बहुत अधिक जांच प्रयास। कृपया कुछ मिनट बाद पुनः प्रयास करें।',
          });
          return;
        }
        try {
          const result = await subSvc.testRazorpayConnection();
          res.status(result.ok ? 200 : 400).json({
            ...result,
            paymentConfig: subSvc.getPaymentGatewaySettings(),
            overview: buildAdminOverviewPayload(),
          });
        } catch {
          res.status(500).json({
            ok: false,
            error: 'Razorpay कनेक्शन जांच में त्रुटि हुई।',
          });
        }
      }
    );

    app.post(
      '/api/admin/payments/:id/verify',
      requireAdminWrite,
      (req: Request, res: Response) => {
        const admin = deps.getVerifiedAdminSession(req)!;
        const paymentId = cleanStr(req.params.id, 60);
        const body = stripDangerousKeys(
          (req.body || {}) as Record<string, unknown>
        );
        const decision = body.decision === 'reject' ? 'reject' : 'approve';
        const adminNote = cleanStr(body.adminNote, 220);

        try {
          const result = subSvc.adminReviewPayment({
            paymentId,
            decision,
            adminEmail: admin.email,
            adminNote,
          });
          if (decision === 'approve' && result.payment.userId) {
            const usersStore = ensureUsersStore();
            const u = usersStore.users.find((x) => x.id === result.payment.userId);
            if (u) {
              u.planId = result.payment.planId;
              u.updatedAt = new Date().toISOString();
              saveUsersStore(usersStore);
            }
          }
          res.json({
            ok: true,
            payment: result.payment,
            subscription: result.subscription,
            overview: buildAdminOverviewPayload(),
          });
        } catch (err) {
          res.status(400).json({
            error: err instanceof Error ? err.message : 'भुगतान समीक्षा असफल रही।',
          });
        }
      }
    );

    app.post(
      '/api/admin/studio-users/:id/subscription',
      requireAdminWrite,
      (req: Request, res: Response) => {
        const admin = deps.getVerifiedAdminSession(req)!;
        const userId = cleanStr(req.params.id, 60);
        const usersStore = ensureUsersStore();
        const user = usersStore.users.find((u) => u.id === userId);
        if (!user) {
          res.status(404).json({ error: 'स्टूडियो यूज़र नहीं मिला।' });
          return;
        }

        const body = stripDangerousKeys(
          (req.body || {}) as Record<string, unknown>
        );
        const action = cleanStr(body.action, 20);
        const note = cleanStr(body.note, 220);

        if (action === 'suspend') {
          const suspended = subSvc.suspendUserSubscription(user.id, admin.email, note);
          if (!suspended) {
            res.status(400).json({ error: 'इस यूज़र का कोई सक्रिय सब्सक्रिप्शन रिकॉर्ड नहीं है।' });
            return;
          }
          res.json({ ok: true, subscription: suspended, overview: buildAdminOverviewPayload() });
          return;
        }

        if (action !== 'activate' && action !== 'extend') {
          res.status(400).json({ error: 'अमान्य action (activate, extend या suspend चुनें)।' });
          return;
        }

        const plans = ensurePlansStore().plans;
        const requestedPlan =
          (typeof body.planId === 'string' && plans.find((p) => p.id === body.planId)) ||
          plans.find((p) => p.id === user.planId) ||
          plans[0] ||
          DEFAULT_SUBSCRIPTION_PLANS[0];

        const customDays = Number(body.durationDays);
        const durationDays =
          Number.isFinite(customDays) && customDays >= 1
            ? Math.min(3650, Math.round(customDays))
            : requestedPlan.durationDays;

        const customAmount = Number(body.amountInr);
        const amountInr =
          body.amountInr !== undefined && Number.isFinite(customAmount) && customAmount >= 0
            ? Math.round(customAmount)
            : action === 'extend'
              ? 0
              : requestedPlan.priceInr;

        const sub = subSvc.activateOrExtendSubscription({
          userId: user.id,
          planId: requestedPlan.id,
          planName: requestedPlan.name,
          priceInr: requestedPlan.priceInr,
          durationDays,
          activatedBy: admin.email,
          note:
            note ||
            (action === 'extend'
              ? `Admin द्वारा +${durationDays} दिन बढ़ाए गए`
              : `Admin द्वारा "${requestedPlan.name}" (${durationDays} दिन) सक्रिय किया गया`),
          mode: action,
        });

        user.planId = requestedPlan.id;
        user.updatedAt = new Date().toISOString();
        saveUsersStore(usersStore);

        if (amountInr > 0 || body.recordReceipt === true) {
          subSvc.recordAdminManualPayment({
            userId: user.id,
            studioName: user.studioName,
            ownerName: user.ownerName,
            userEmail: user.email,
            userMobile: user.mobile,
            plan: requestedPlan,
            durationDays,
            amountInr,
            adminEmail: admin.email,
            note: note || `Admin मैनुअल सब्सक्रिप्शन (${durationDays} दिन)`,
            sub,
          });
        }

        res.json({ ok: true, subscription: sub, overview: buildAdminOverviewPayload() });
      }
    );

    // Subscription Plans CRUD (Admin only)
    app.post('/api/admin/plans', requireAdminWrite, (req: Request, res: Response) => {
      const body = stripDangerousKeys(
        (req.body || {}) as Record<string, unknown>
      );
      const name = cleanStr(body.name, 60);
      if (name.length < 2) {
        res.status(400).json({ error: 'प्लान का नाम आवश्यक है।' });
        return;
      }
      const id =
        cleanStr(body.id, 40)
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-') ||
        name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') ||
        `plan-${crypto.randomBytes(3).toString('hex')}`;

      const store = ensurePlansStore();
      if (store.plans.some((p) => p.id === id)) {
        res.status(409).json({ error: 'इस ID का प्लान पहले से मौजूद है।' });
        return;
      }

      const priceInr = Math.max(
        0,
        Math.round(Number(body.priceInr ?? body.priceMonthlyInr ?? 700) || 0)
      );
      const durationDays = Math.max(
        1,
        Math.min(3650, Math.round(Number(body.durationDays) || 7))
      );
      const highlights = Array.isArray(body.highlights)
        ? body.highlights
            .map((h) => cleanStr(h, 120))
            .filter(Boolean)
            .slice(0, 8)
        : [
            `${durationDays} दिनों के लिए सभी प्रीमियम फ़ीचर्स सक्रिय`,
            'संपूर्ण वेडिंग एल्बम PDF एवं हाई-रेज़ ZIP डाउनलोड',
            'असीमित वेडिंग प्रोजेक्ट्स व ग्राहक प्रोफ़ाइल',
          ];

      const plan: SubscriptionPlan = {
        id,
        name,
        tagline: cleanStr(body.tagline, 120),
        priceInr,
        priceMonthlyInr: priceInr,
        durationDays,
        badge: cleanStr(body.badge, 32) || undefined,
        maxProjects: Math.max(0, Math.min(10000, Math.round(Number(body.maxProjects ?? 0) || 0))),
        maxStorageMb: Math.max(100, Math.min(500000, Math.round(Number(body.maxStorageMb) || 2048))),
        allowVideos: body.allowVideos !== false,
        allowPdf: body.allowPdf !== false,
        allowZip: body.allowZip !== false,
        allowSocialPack: body.allowSocialPack !== false,
        allowPremiumTemplates: body.allowPremiumTemplates !== false,
        allowQr: body.allowQr !== false,
        allowCustomBranding: body.allowCustomBranding !== false,
        highlights,
        active: body.active !== false,
        isDefault: body.isDefault === true,
        updatedAt: new Date().toISOString(),
      };
      if (plan.isDefault) {
        for (const p of store.plans) p.isDefault = false;
      }
      store.plans.push(plan);
      savePlansStore(store);

      res.status(201).json({ ok: true, plan, overview: buildAdminOverviewPayload() });
    });

    app.patch(
      '/api/admin/plans/:id',
      requireAdminWrite,
      (req: Request, res: Response) => {
        const id = cleanStr(req.params.id, 40);
        const store = ensurePlansStore();
        const plan = store.plans.find((p) => p.id === id);
        if (!plan) {
          res.status(404).json({ error: 'प्लान नहीं मिला।' });
          return;
        }
        const body = stripDangerousKeys(
          (req.body || {}) as Record<string, unknown>
        );
        if (typeof body.name === 'string' && body.name.trim().length >= 2) {
          plan.name = cleanStr(body.name, 60);
        }
        if (typeof body.tagline === 'string') plan.tagline = cleanStr(body.tagline, 120);
        if (typeof body.badge === 'string') plan.badge = cleanStr(body.badge, 32) || undefined;
        if (body.priceInr !== undefined || body.priceMonthlyInr !== undefined) {
          const nextPrice = Math.max(
            0,
            Math.round(Number(body.priceInr ?? body.priceMonthlyInr) || 0)
          );
          plan.priceInr = nextPrice;
          plan.priceMonthlyInr = nextPrice;
        }
        if (body.durationDays !== undefined) {
          plan.durationDays = Math.max(
            1,
            Math.min(3650, Math.round(Number(body.durationDays) || 7))
          );
        }
        if (body.maxProjects !== undefined) {
          plan.maxProjects = Math.max(
            0,
            Math.min(10000, Math.round(Number(body.maxProjects) || 0))
          );
        }
        if (body.maxStorageMb !== undefined) {
          plan.maxStorageMb = Math.max(
            100,
            Math.min(500000, Math.round(Number(body.maxStorageMb) || 1024))
          );
        }
        if (typeof body.allowVideos === 'boolean') plan.allowVideos = body.allowVideos;
        if (typeof body.allowPdf === 'boolean') plan.allowPdf = body.allowPdf;
        if (typeof body.allowZip === 'boolean') plan.allowZip = body.allowZip;
        if (typeof body.allowSocialPack === 'boolean') {
          plan.allowSocialPack = body.allowSocialPack;
        }
        if (typeof body.allowPremiumTemplates === 'boolean') {
          plan.allowPremiumTemplates = body.allowPremiumTemplates;
        }
        if (typeof body.allowQr === 'boolean') plan.allowQr = body.allowQr;
        if (typeof body.allowCustomBranding === 'boolean') {
          plan.allowCustomBranding = body.allowCustomBranding;
        }
        if (typeof body.active === 'boolean') plan.active = body.active;
        if (Array.isArray(body.highlights)) {
          plan.highlights = body.highlights
            .map((h) => cleanStr(h, 120))
            .filter(Boolean)
            .slice(0, 8);
        }
        if (body.isDefault === true) {
          for (const p of store.plans) p.isDefault = p.id === plan.id;
        }
        plan.updatedAt = new Date().toISOString();
        savePlansStore(store);

        res.json({ ok: true, plan, overview: buildAdminOverviewPayload() });
      }
    );

    app.delete(
      '/api/admin/plans/:id',
      requireAdminWrite,
      (req: Request, res: Response) => {
        const id = cleanStr(req.params.id, 40);
        const store = ensurePlansStore();
        if (store.plans.length <= 1) {
          res.status(400).json({ error: 'कम से कम 1 सब्सक्रिप्शन प्लान आवश्यक है।' });
          return;
        }
        const idx = store.plans.findIndex((p) => p.id === id);
        if (idx === -1) {
          res.status(404).json({ error: 'प्लान नहीं मिला।' });
          return;
        }
        const [removed] = store.plans.splice(idx, 1);
        if (removed.isDefault && store.plans[0]) {
          store.plans[0].isDefault = true;
        }
        savePlansStore(store);

        // Reassign any user on deleted plan to the default plan
        const fallbackId = (store.plans.find((p) => p.isDefault) || store.plans[0]).id;
        const usersStore = ensureUsersStore();
        let dirty = false;
        for (const u of usersStore.users) {
          if (u.planId === id) {
            u.planId = fallbackId;
            dirty = true;
          }
        }
        if (dirty) saveUsersStore(usersStore);

        res.json({ ok: true, overview: buildAdminOverviewPayload() });
      }
    );

    // Admin Delete Any Wedding Project
    app.delete(
      '/api/admin/projects/:slug',
      requireAdminWrite,
      (req: Request, res: Response) => {
        const slug = cleanStr(req.params.slug, 80).toLowerCase();
        if (slug === 'rajaram-pooja') {
          res.status(400).json({ error: 'डिफ़ॉल्ट डेमो प्रोजेक्ट को हटाया नहीं जा सकता।' });
          return;
        }
        const projects = deps.ensureProjects();
        const idx = projects.findIndex((p) => p.slug === slug);
        if (idx === -1) {
          res.status(404).json({ error: 'प्रोजेक्ट नहीं मिला।' });
          return;
        }
        const [removed] = projects.splice(idx, 1);
        deps.saveProjects(projects);

        const mediaUrls = [
          removed.heroImageUrl,
          removed.storyImageUrl,
          removed.bridePhotoUrl || '',
          removed.weddingSong?.url || '',
          ...(removed.gallery || []).map((g) => g.imageUrl),
          ...(removed.videos || []).map((v) => v.videoUrl),
        ];
        for (const u of mediaUrls) {
          if (u) safeUnlinkIfUnused(u, removed.slug);
        }

        res.json({ ok: true, overview: buildAdminOverviewPayload() });
      }
    );
  }

  return {
    mountRoutes,
    getVerifiedStudioUser,
  };
}
