import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { DEFAULT_PROJECTS, DEFAULT_WEDDING_IMAGES } from './src/data/defaultWeddings.ts';
import type {
  ExtractedCardDraft,
  FamilySectionGroup,
  RsvpEntry,
  WeddingEvent,
  WeddingProject,
} from './src/types/wedding.ts';
import { createAdminModule } from './server/adminModule.ts';
import { createFeatureRegistryModule } from './server/featureRegistryModule.ts';
import { createSubscriptionService } from './server/subscriptionService.ts';
import { createStudioModule } from './server/studioModule.ts';

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DATA_FILE = path.join(DATA_DIR, 'weddings.json');
const SAMPLE_CARD_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/file_0000000012b88208a218d1065d3308f2_ee3a8a34.png'
);

const ALLOWED_IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const MAX_IMAGE_BASE64_BYTES = 14 * 1024 * 1024;
const ALLOWED_AUDIO_MIME = new Map<string, string>([
  ['audio/mpeg', 'mp3'],
  ['audio/mp3', 'mp3'],
  ['audio/wav', 'wav'],
  ['audio/x-wav', 'wav'],
  ['audio/ogg', 'ogg'],
  ['audio/mp4', 'm4a'],
  ['audio/x-m4a', 'm4a'],
  ['audio/aac', 'aac'],
  ['audio/webm', 'webm'],
]);
const MAX_AUDIO_BASE64_BYTES = 22 * 1024 * 1024;

function saveUploadedImage(slug: string, label: string, base64Input: string, mimeInput?: string): string {
  const cleanedMime = (mimeInput || 'image/jpeg').toLowerCase().trim();
  if (!ALLOWED_IMAGE_MIME.has(cleanedMime)) {
    throw new Error('Unsupported image format. Please upload PNG, JPG, or WEBP.');
  }
  const ext = cleanedMime === 'image/png' ? 'png' : cleanedMime === 'image/webp' ? 'webp' : 'jpg';
  const stripped = base64Input.includes(',') ? base64Input.split(',')[1] || '' : base64Input;
  if (!stripped || Buffer.byteLength(stripped, 'utf8') > MAX_IMAGE_BASE64_BYTES) {
    throw new Error('Image size must be under 10 MB.');
  }
  const buffer = Buffer.from(stripped, 'base64');
  if (buffer.length === 0) {
    throw new Error('Invalid image file.');
  }

  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  const safeSlug = slug.replace(/[^a-z0-9-]/gi, '').slice(0, 60) || 'wedding';
  const safeLabel = label.replace(/[^a-z0-9-]/gi, '').slice(0, 20) || 'photo';
  const fileName = `${safeSlug}-${safeLabel}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const resolved = path.resolve(UPLOADS_DIR, fileName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload path.');
  }
  fs.writeFileSync(resolved, buffer);
  return `/uploads/${fileName}`;
}

function saveUploadedAudio(slug: string, base64Input: string, mimeInput?: string): string {
  const cleanedMime = (mimeInput || 'audio/mpeg').toLowerCase().trim().split(';')[0];
  const ext = ALLOWED_AUDIO_MIME.get(cleanedMime);
  if (!ext) {
    throw new Error('Unsupported audio format. Please upload MP3, WAV, M4A, AAC, or OGG.');
  }
  const stripped = base64Input.includes(',') ? base64Input.split(',')[1] || '' : base64Input;
  if (!stripped || Buffer.byteLength(stripped, 'utf8') > MAX_AUDIO_BASE64_BYTES) {
    throw new Error('Audio file must be under 15 MB.');
  }
  const buffer = Buffer.from(stripped, 'base64');
  if (buffer.length === 0) {
    throw new Error('Invalid audio file.');
  }

  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  const safeSlug = slug.replace(/[^a-z0-9-]/gi, '').slice(0, 60) || 'wedding';
  const fileName = `${safeSlug}-song-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const resolved = path.resolve(UPLOADS_DIR, fileName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload path.');
  }
  fs.writeFileSync(resolved, buffer);
  return `/uploads/${fileName}`;
}

function ensureStore(): WeddingProject[] {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(DEFAULT_PROJECTS, null, 2), 'utf8');
    return structuredClone(DEFAULT_PROJECTS);
  }
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const list = parsed as WeddingProject[];
      const demo = list.find((p) => p.slug === 'rajaram-pooja');
      if (demo && (!demo.varPaksh || demo.storyHeadline === 'From friendship to forever')) {
        demo.invocationTop = DEFAULT_PROJECTS[0].invocationTop;
        demo.invitationLead = DEFAULT_PROJECTS[0].invitationLead;
        demo.tagline = DEFAULT_PROJECTS[0].tagline;
        demo.weddingDateDisplay = DEFAULT_PROJECTS[0].weddingDateDisplay;
        demo.weddingDay = DEFAULT_PROJECTS[0].weddingDay;
        demo.weddingTimeDisplay = DEFAULT_PROJECTS[0].weddingTimeDisplay;
        demo.venueName = DEFAULT_PROJECTS[0].venueName;
        demo.venueCity = DEFAULT_PROJECTS[0].venueCity;
        demo.venueAddress = DEFAULT_PROJECTS[0].venueAddress;
        demo.storyHeadline = DEFAULT_PROJECTS[0].storyHeadline;
        demo.storyExcerpt = DEFAULT_PROJECTS[0].storyExcerpt;
        demo.storyFull = DEFAULT_PROJECTS[0].storyFull;
        demo.varPaksh = DEFAULT_PROJECTS[0].varPaksh;
        demo.kanyaPaksh = DEFAULT_PROJECTS[0].kanyaPaksh;
        demo.groomParentsText = DEFAULT_PROJECTS[0].groomParentsText;
        demo.brideParentsText = DEFAULT_PROJECTS[0].brideParentsText;
        demo.familySignOff = DEFAULT_PROJECTS[0].familySignOff;
        fs.writeFileSync(DATA_FILE, JSON.stringify(list, null, 2), 'utf8');
      } else if (
        demo &&
        (!demo.groomParentsText ||
          !demo.brideParentsText ||
          !demo.groomFamilyText ||
          !demo.brideFamilyText ||
          !demo.snehiPaksh)
      ) {
        demo.groomParentsText =
          demo.groomParentsText || DEFAULT_PROJECTS[0].groomParentsText;
        demo.brideParentsText =
          demo.brideParentsText || DEFAULT_PROJECTS[0].brideParentsText;
        demo.groomFamilyText =
          demo.groomFamilyText || DEFAULT_PROJECTS[0].groomFamilyText;
        demo.brideFamilyText =
          demo.brideFamilyText || DEFAULT_PROJECTS[0].brideFamilyText;
        demo.varPakshTitle =
          demo.varPakshTitle || DEFAULT_PROJECTS[0].varPakshTitle;
        demo.varPakshSubtitle =
          demo.varPakshSubtitle || DEFAULT_PROJECTS[0].varPakshSubtitle;
        demo.kanyaPakshTitle =
          demo.kanyaPakshTitle || DEFAULT_PROJECTS[0].kanyaPakshTitle;
        demo.kanyaPakshSubtitle =
          demo.kanyaPakshSubtitle || DEFAULT_PROJECTS[0].kanyaPakshSubtitle;
        demo.snehiPakshTitle =
          demo.snehiPakshTitle || DEFAULT_PROJECTS[0].snehiPakshTitle;
        demo.snehiPakshSubtitle =
          demo.snehiPakshSubtitle || DEFAULT_PROJECTS[0].snehiPakshSubtitle;
        demo.snehiPaksh = demo.snehiPaksh || DEFAULT_PROJECTS[0].snehiPaksh;
        demo.familySections =
          demo.familySections || DEFAULT_PROJECTS[0].familySections;
        fs.writeFileSync(DATA_FILE, JSON.stringify(list, null, 2), 'utf8');
      } else if (demo && !demo.familySections) {
        demo.familySections = DEFAULT_PROJECTS[0].familySections;
        fs.writeFileSync(DATA_FILE, JSON.stringify(list, null, 2), 'utf8');
      }
      return list;
    }
  } catch {
    // Re-seed if corrupted
  }
  fs.writeFileSync(DATA_FILE, JSON.stringify(DEFAULT_PROJECTS, null, 2), 'utf8');
  return structuredClone(DEFAULT_PROJECTS);
}

function saveStore(projects: WeddingProject[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DATA_FILE, JSON.stringify(projects, null, 2), 'utf8');
}

function sanitizePublicProject(project: WeddingProject): WeddingProject {
  const copy = { ...project };
  delete copy.creatorKey;
  return copy;
}

const adminModule = createAdminModule({
  dataDir: DATA_DIR,
  ensureProjects: ensureStore,
  saveProjects: saveStore,
});

let subscriptionServiceRef: ReturnType<typeof createSubscriptionService> | null = null;

const featureRegistryModule = createFeatureRegistryModule({
  dataDir: DATA_DIR,
  uploadsDir: UPLOADS_DIR,
  getCurrentVersion: () => adminModule.ensurePlatformStore().currentVersion || '3.0.0',
  getVerifiedAdminSession: adminModule.getVerifiedAdminSession,
  getUpiConfigured: () => Boolean(subscriptionServiceRef?.getPaymentGatewaySettings().upiId),
});

const subscriptionService = createSubscriptionService(
  DATA_DIR,
  featureRegistryModule.getModulePolicy
);
subscriptionServiceRef = subscriptionService;

const studioModule = createStudioModule({
  dataDir: DATA_DIR,
  uploadsDir: UPLOADS_DIR,
  ensureProjects: ensureStore,
  saveProjects: saveStore,
  getVerifiedAdminSession: adminModule.getVerifiedAdminSession,
  sanitizePublicProject,
  subscriptionService,
});

function verifyCreatorAccess(req: Request, project: WeddingProject): boolean {
  const adminSession = adminModule.getVerifiedAdminSession(req);
  if (adminSession && (adminSession.role === 'super_admin' || adminSession.role === 'admin')) {
    return true;
  }
  if (project.ownerId) {
    const studioUser = studioModule.getVerifiedStudioUser(req);
    if (studioUser && studioUser.id === project.ownerId) {
      return true;
    }
    return false;
  }
  if (!project.creatorKey) return true;
  const headerVal = req.headers['x-creator-key'];
  const provided = typeof headerVal === 'string' ? headerVal.trim() : '';
  if (!provided) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(project.creatorKey, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sanitizeText(value: unknown, maxLen = 200): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[<>]/g, '').trim().slice(0, maxLen);
}

function slugifyCouple(groom: string, bride: string, existingSlugs: Set<string>): string {
  const base = `${groom}-${bride}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'celebration';
  if (!existingSlugs.has(base)) return base;
  let counter = 2;
  while (existingSlugs.has(`${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

function pickEventImage(eventName: string): string {
  const lower = eventName.toLowerCase();
  if (lower.includes('haldi') || lower.includes('turmeric') || lower.includes('mayra')) {
    return DEFAULT_WEDDING_IMAGES.haldi;
  }
  if (lower.includes('mehndi') || lower.includes('mehendi') || lower.includes('henna') || lower.includes('sangeet')) {
    return DEFAULT_WEDDING_IMAGES.mehndi;
  }
  if (lower.includes('reception') || lower.includes('cocktail') || lower.includes('dinner')) {
    return DEFAULT_WEDDING_IMAGES.reception;
  }
  if (lower.includes('engagement') || lower.includes('ring') || lower.includes('tilak') || lower.includes('roka')) {
    return DEFAULT_WEDDING_IMAGES.hero;
  }
  return DEFAULT_WEDDING_IMAGES.mandap;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '24mb' }));
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  app.use('/uploads', express.static(UPLOADS_DIR));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()) });
  });

  adminModule.mountRoutes(app);
  featureRegistryModule.mountRoutes(app);
  studioModule.mountRoutes(app);

  app.get('/api/projects', (req: Request, res: Response) => {
    const projects = ensureStore();
    const adminSession = adminModule.getVerifiedAdminSession(req);
    const studioUser = studioModule.getVerifiedStudioUser(req);

    // Tenant isolation: Admin sees all; Studio user sees unowned demos + their own projects;
    // unauthenticated visitors only list unowned public demo projects (unique /?wedding=slug still resolves directly).
    const visible = adminSession
      ? projects
      : studioUser
        ? projects.filter((p) => !p.ownerId || p.ownerId === studioUser.id)
        : projects.filter((p) => !p.ownerId);

    const summaries = visible.map((p) => ({
      slug: p.slug,
      studioName: p.studioName,
      studioLogoUrl: p.studioLogoUrl,
      ownerId: p.ownerId,
      groomName: p.groomName,
      brideName: p.brideName,
      weddingDateDisplay: p.weddingDateDisplay,
      venueName: p.venueName,
      venueCity: p.venueCity,
      planTier: p.planTier,
      rsvpCount: p.rsvps.length,
      totalGuests: p.rsvps.reduce((sum, r) => sum + (Number(r.guestCount) || 1), 0),
      heroImageUrl: p.heroImageUrl,
      createdAt: p.createdAt,
    }));
    res.json({ projects: summaries });
  });

  app.get('/api/projects/:slug', (req: Request, res: Response) => {
    const slug = sanitizeText(req.params.slug, 80).toLowerCase();
    const projects = ensureStore();
    const project = projects.find((p) => p.slug === slug);
    if (!project) {
      res.status(404).json({ error: 'Wedding project not found.' });
      return;
    }
    res.json({ project: sanitizePublicProject(project) });
  });

  app.post('/api/projects', (req: Request, res: Response) => {
    const adminSession = adminModule.getVerifiedAdminSession(req);
    if (!adminSession && !adminModule.isPublicProjectCreationAllowed()) {
      res.status(403).json({
        error: 'नया विवाह प्रोजेक्ट बनाना फिलहाल Admin द्वारा बंद किया गया है। कृपया सहायता के लिए संपर्क करें।',
      });
      return;
    }

    const body = req.body as Partial<ExtractedCardDraft> & {
      planTier?: 'Studio Starter' | 'Cinematic Pro';
      cardPreviewUrl?: string;
      heroImageBase64?: string;
      heroImageMimeType?: string;
      bridePhotoBase64?: string;
      bridePhotoMimeType?: string;
    };

    const groomName = sanitizeText(body.groomName, 60);
    const brideName = sanitizeText(body.brideName, 60);
    if (!groomName || !brideName) {
      res.status(400).json({ error: 'Both groom and bride names are required.' });
      return;
    }

    const projects = ensureStore();
    const existingSlugs = new Set(projects.map((p) => p.slug));
    const slug = slugifyCouple(groomName, brideName, existingSlugs);

    const venueName = sanitizeText(body.venueName, 120) || 'Royal Heritage Palace';
    const venueCity = sanitizeText(body.venueCity, 80) || 'India';
    const weddingDateDisplay = sanitizeText(body.weddingDateDisplay, 60) || '15 November 2026';
    const weddingDay = sanitizeText(body.weddingDay, 30) || 'Sunday';
    const weddingDateISO = sanitizeText(body.weddingDateISO, 40) || '2026-11-15T19:00:00';

    const rawEvents = Array.isArray(body.events) && body.events.length > 0 ? body.events : [
      {
        name: 'Haldi',
        dateLabel: weddingDateDisplay,
        timeLabel: '10:00 AM',
        venue: venueName,
        description: 'Morning turmeric ceremony and blessings with marigold blossoms.',
      },
      {
        name: 'Mehndi',
        dateLabel: weddingDateDisplay,
        timeLabel: '04:30 PM',
        venue: venueName,
        description: 'Traditional henna artistry, acoustic music, and evening festivities.',
      },
      {
        name: 'Wedding',
        dateLabel: weddingDateDisplay,
        timeLabel: '07:00 PM',
        venue: venueName,
        description: 'Sacred vows and pheras under the starlit mandap.',
      },
      {
        name: 'Reception',
        dateLabel: weddingDateDisplay,
        timeLabel: '08:30 PM',
        venue: venueName,
        description: 'Celebratory banquet dinner and blessings for the couple.',
      },
    ];

    const events: WeddingEvent[] = rawEvents.slice(0, 8).map((ev, idx) => {
      const name = sanitizeText(ev.name, 50) || `Ceremony ${idx + 1}`;
      return {
        id: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${idx}`,
        name,
        dateLabel: sanitizeText(ev.dateLabel, 40) || weddingDateDisplay,
        timeLabel: sanitizeText(ev.timeLabel, 30) || '07:00 PM',
        venue: sanitizeText(ev.venue, 120) || `${venueName}, ${venueCity}`,
        dressCode: sanitizeText(ev.dressCode, 60) || 'Festive Traditional',
        description:
          sanitizeText(ev.description, 260) ||
          `Join us for the ${name} celebration at ${venueName}.`,
        imageUrl: pickEventImage(name),
      };
    });

    let heroImageUrl = DEFAULT_WEDDING_IMAGES.hero;
    if (typeof body.heroImageBase64 === 'string' && body.heroImageBase64.trim()) {
      try {
        heroImageUrl = saveUploadedImage(slug, 'couple', body.heroImageBase64, body.heroImageMimeType);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid couple front photo.' });
        return;
      }
    }

    let bridePhotoUrl: string | undefined;
    if (typeof body.bridePhotoBase64 === 'string' && body.bridePhotoBase64.trim()) {
      try {
        bridePhotoUrl = saveUploadedImage(slug, 'bride', body.bridePhotoBase64, body.bridePhotoMimeType);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid bride photo.' });
        return;
      }
    }

    const sanitizeFamily = (items: unknown) =>
      Array.isArray(items)
        ? items
            .slice(0, 20)
            .map((m) => {
              const obj = m as { relation?: unknown; name?: unknown };
              return {
                relation: sanitizeText(obj?.relation, 40),
                name: sanitizeText(obj?.name, 100),
              };
            })
            .filter((m) => m.relation || m.name)
        : undefined;

    const sanitizeFamilySections = (items: unknown): FamilySectionGroup[] | undefined =>
      Array.isArray(items)
        ? items
            .slice(0, 15)
            .map((sec, idx) => {
              const obj = sec as {
                id?: unknown;
                title?: unknown;
                subtitle?: unknown;
                members?: unknown;
              };
              return {
                id: sanitizeText(obj?.id, 50) || `fam-${idx + 1}-${crypto.randomBytes(2).toString('hex')}`,
                title: sanitizeText(obj?.title, 60) || `परिवार भाग ${idx + 1}`,
                subtitle: sanitizeText(obj?.subtitle, 120),
                members: sanitizeFamily(obj?.members) ?? [],
              };
            })
        : undefined;

    const creatorKey = crypto.randomBytes(16).toString('hex');
    const cleanVarPaksh = sanitizeFamily(body.varPaksh);
    const cleanKanyaPaksh = sanitizeFamily(body.kanyaPaksh);
    const cleanSnehiPaksh =
      sanitizeFamily(body.snehiPaksh) || [
        { relation: 'स्वागताकांक्षी', name: `समस्त ${groomName} एवं ${brideName} परिवार` },
        { relation: 'बाल आग्रह', name: 'शादी में जलूल-जलूल आना' },
      ];
    const cleanFamilySections = sanitizeFamilySections(body.familySections) || [
      {
        id: 'var-paksh',
        title: sanitizeText(body.varPakshTitle, 40) || 'वर पक्ष',
        subtitle: sanitizeText(body.varPakshSubtitle, 100) || `${groomName} पक्ष के आत्मीयजन`,
        members: cleanVarPaksh || [],
      },
      {
        id: 'kanya-paksh',
        title: sanitizeText(body.kanyaPakshTitle, 40) || 'कन्या पक्ष',
        subtitle: sanitizeText(body.kanyaPakshSubtitle, 100) || `${brideName} पक्ष के आत्मीयजन`,
        members: cleanKanyaPaksh || [],
      },
      {
        id: 'snehi-paksh',
        title: sanitizeText(body.snehiPakshTitle, 50) || 'दर्शनाभिलाषी एवं बाल आग्रह',
        subtitle: sanitizeText(body.snehiPakshSubtitle, 100) || 'स्वागताकांक्षी, मित्रगण एवं नन्हे मुन्ने',
        members: cleanSnehiPaksh,
      },
    ];

    const newProject: WeddingProject = {
      slug,
      creatorKey,
      studioName: sanitizeText(body.studioName, 60) || 'RK Studio',
      invocationTop: sanitizeText(body.invocationTop, 60) || '|| श्री गणेशाय नमः ||',
      patrikaTitle: sanitizeText(body.patrikaTitle, 60) || 'शुभ विवाह',
      groomLabel: sanitizeText(body.groomLabel, 50) || 'वर (हमारे सुपुत्र)',
      brideLabel: sanitizeText(body.brideLabel, 50) || 'कन्या (सुपुत्री)',
      coupleConnector: sanitizeText(body.coupleConnector, 20) || 'संग',
      patrikaBlessingNote:
        sanitizeText(body.patrikaBlessingNote, 320) ||
        'के साथ पावन बंधन में बंधने जा रहे हैं, जिसमें आपकी उपस्थिति और आशीर्वाद हमारे लिए अमूल्य होगा। कृपया इस मंगल अवसर पर पधारकर हमें अनुगृहीत करें।',
      welcomeLeftNote:
        sanitizeText(body.welcomeLeftNote, 180) ||
        'शुभ विवाह के इस पावन अवसर पर आप सभी का हार्दिक स्वागत एवं अभिनंदन है।',
      welcomeRightNote:
        sanitizeText(body.welcomeRightNote, 180) || 'आपका आगमन ही हमारे लिए शुभ होगा।',
      closingSignText: sanitizeText(body.closingSignText, 60) || '|| सादर आमंत्रण ||',
      varPakshTitle: sanitizeText(body.varPakshTitle, 40) || 'वर पक्ष',
      varPakshSubtitle: sanitizeText(body.varPakshSubtitle, 100) || 'वर पक्ष के आत्मीयजन',
      kanyaPakshTitle: sanitizeText(body.kanyaPakshTitle, 40) || 'कन्या पक्ष',
      kanyaPakshSubtitle: sanitizeText(body.kanyaPakshSubtitle, 100) || 'कन्या पक्ष के आत्मीयजन',
      snehiPakshTitle:
        sanitizeText(body.snehiPakshTitle, 50) || 'दर्शनाभिलाषी एवं बाल आग्रह',
      snehiPakshSubtitle:
        sanitizeText(body.snehiPakshSubtitle, 100) || 'स्वागताकांक्षी, मित्रगण एवं नन्हे मुन्ने',
      groomName,
      brideName,
      groomParentsText: sanitizeText(body.groomParentsText, 160),
      brideParentsText: sanitizeText(body.brideParentsText, 160),
      groomFamilyText: sanitizeText(body.groomFamilyText, 120),
      brideFamilyText: sanitizeText(body.brideFamilyText, 120),
      invitationLead:
        sanitizeText(body.invitationLead, 220) ||
        'परमपिता परमेश्वर की असीम कृपा से हम आपको हमारे सुपुत्र के विवाह समारोह में सादर आमंत्रित करते हैं।',
      tagline: sanitizeText(body.tagline, 140) || 'दो दिल, एक सफ़र, जन्मों का साथ',
      weddingDateISO,
      weddingDateDisplay,
      weddingDay,
      weddingTimeDisplay: sanitizeText(body.weddingTimeDisplay, 50) || 'शाम 07:00 बजे से',
      venueName,
      venueCity,
      venueAddress: sanitizeText(body.venueAddress, 180) || `${venueName}, ${venueCity}`,
      heroImageUrl,
      storyHeadline: sanitizeText(body.storyHeadline, 100) || 'दोस्ती से जन्मों के साथ तक',
      storyExcerpt:
        sanitizeText(body.storyExcerpt, 280) ||
        `${groomName} और ${brideName} के पावन विवाह समारोह में आपका हार्दिक स्वागत एवं अभिनंदन है।`,
      storyFull:
        sanitizeText(body.storyFull, 800) ||
        `अपनों के स्नेह और आशीर्वाद के साथ ${groomName} और ${brideName} ${venueName}, ${venueCity} में पावन बंधन में बंधने जा रहे हैं।`,
      storyImageUrl: bridePhotoUrl || heroImageUrl,
      bridePhotoUrl,
      varPaksh: cleanVarPaksh,
      kanyaPaksh: cleanKanyaPaksh,
      snehiPaksh: cleanSnehiPaksh,
      familySections: cleanFamilySections,
      familySignOff:
        sanitizeText(body.familySignOff, 120) || `शुभेच्छु — ${groomName} एवं ${brideName} परिवार`,
      contactPhone: sanitizeText(body.contactPhone, 30) || '+91 98261 44012',
      whatsappNumber: '919826144012',
      planTier: body.planTier === 'Studio Starter' ? 'Studio Starter' : 'Cinematic Pro',
      cardPreviewUrl:
        typeof body.cardPreviewUrl === 'string' && body.cardPreviewUrl.startsWith('/assets/')
          ? body.cardPreviewUrl
          : undefined,
      events,
      gallery: [
        ...(bridePhotoUrl
          ? [
              {
                id: 'g-bride',
                type: 'photo' as const,
                title: `${brideName} — Dulhan Portrait`,
                caption: 'Bridal portrait uploaded for celebration showcase',
                category: 'Bride',
                imageUrl: bridePhotoUrl,
                aspect: 'square' as const,
              },
            ]
          : []),
        {
          id: 'g-1',
          type: 'reel',
          title: `${groomName} & ${brideName} Cinematic Teaser`,
          caption: 'Golden hour palace portrait & motion film preview',
          category: 'Cinematic Reel',
          imageUrl: heroImageUrl,
          aspect: 'wide',
        },
        {
          id: 'g-2',
          type: 'photo',
          title: 'Mandap & Sacred Fire',
          caption: `Ceremonial pavilion at ${venueName}`,
          category: 'Wedding',
          imageUrl: DEFAULT_WEDDING_IMAGES.mandap,
          aspect: 'square',
        },
        {
          id: 'g-3',
          type: 'photo',
          title: 'Mehndi Artistry',
          caption: 'Traditional henna and candlelit rituals',
          category: 'Mehndi',
          imageUrl: DEFAULT_WEDDING_IMAGES.mehndi,
          aspect: 'square',
        },
        {
          id: 'g-4',
          type: 'photo',
          title: 'Haldi Morning Glow',
          caption: 'Turmeric, marigold petals & blessings',
          category: 'Haldi',
          imageUrl: DEFAULT_WEDDING_IMAGES.haldi,
          aspect: 'square',
        },
        {
          id: 'g-5',
          type: 'reel',
          title: 'Evening Reception Toast',
          caption: 'Candlelit banquet celebration preview',
          category: 'Reception',
          imageUrl: DEFAULT_WEDDING_IMAGES.reception,
          aspect: 'wide',
        },
      ],
      rsvps: [],
      createdAt: new Date().toISOString(),
    };

    projects.unshift(newProject);
    saveStore(projects);
    res.status(201).json({ project: sanitizePublicProject(newProject), creatorKey });
  });

  app.post('/api/projects/:slug/hero-photo', (req: Request, res: Response) => {
    const slug = sanitizeText(req.params.slug, 80).toLowerCase();
    const projects = ensureStore();
    const idx = projects.findIndex((p) => p.slug === slug);
    if (idx === -1) {
      res.status(404).json({ error: 'Wedding project not found.' });
      return;
    }

    const target = projects[idx];
    if (!verifyCreatorAccess(req, target)) {
      res.status(403).json({ error: 'केवल इस प्रोजेक्ट को बनाने वाले उपयोगकर्ता ही बदलाव कर सकते हैं।' });
      return;
    }

    const body = req.body as { imageBase64?: string; mimeType?: string };
    if (typeof body.imageBase64 !== 'string' || !body.imageBase64.trim()) {
      res.status(400).json({ error: 'Please select a couple photo to upload.' });
      return;
    }

    try {
      const uploadedUrl = saveUploadedImage(slug, 'couple', body.imageBase64, body.mimeType);
      target.heroImageUrl = uploadedUrl;
      if (!target.bridePhotoUrl) {
        target.storyImageUrl = uploadedUrl;
      }

      const leadGalleryIdx = target.gallery.findIndex((g) => g.id === 'g-1');
      if (leadGalleryIdx >= 0) {
        target.gallery[leadGalleryIdx] = {
          ...target.gallery[leadGalleryIdx],
          imageUrl: uploadedUrl,
        };
      }

      saveStore(projects);
      res.json({ project: sanitizePublicProject(target), heroImageUrl: uploadedUrl });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to upload couple photo.' });
    }
  });

  app.post('/api/projects/:slug/bride-photo', (req: Request, res: Response) => {
    const slug = sanitizeText(req.params.slug, 80).toLowerCase();
    const projects = ensureStore();
    const idx = projects.findIndex((p) => p.slug === slug);
    if (idx === -1) {
      res.status(404).json({ error: 'Wedding project not found.' });
      return;
    }

    const target = projects[idx];
    if (!verifyCreatorAccess(req, target)) {
      res.status(403).json({ error: 'केवल इस प्रोजेक्ट को बनाने वाले उपयोगकर्ता ही बदलाव कर सकते हैं।' });
      return;
    }

    const body = req.body as { imageBase64?: string; mimeType?: string };
    if (typeof body.imageBase64 !== 'string' || !body.imageBase64.trim()) {
      res.status(400).json({ error: 'Please select a photo of the bride.' });
      return;
    }

    try {
      const uploadedUrl = saveUploadedImage(slug, 'bride', body.imageBase64, body.mimeType);
      target.bridePhotoUrl = uploadedUrl;
      target.storyImageUrl = uploadedUrl;

      const brideGalleryItem = {
        id: 'g-bride',
        type: 'photo' as const,
        title: `${target.brideName} — Dulhan Portrait`,
        caption: 'Bridal portrait',
        category: 'Bride',
        imageUrl: uploadedUrl,
        aspect: 'square' as const,
      };
      const existingIdx = target.gallery.findIndex((g) => g.id === 'g-bride');
      if (existingIdx >= 0) {
        target.gallery[existingIdx] = brideGalleryItem;
      } else {
        target.gallery.unshift(brideGalleryItem);
      }

      saveStore(projects);
      res.json({ project: sanitizePublicProject(target), bridePhotoUrl: uploadedUrl });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to upload bride photo.' });
    }
  });

  app.post('/api/projects/:slug/gallery-photo', (req: Request, res: Response) => {
    const slug = sanitizeText(req.params.slug, 80).toLowerCase();
    const projects = ensureStore();
    const idx = projects.findIndex((p) => p.slug === slug);
    if (idx === -1) {
      res.status(404).json({ error: 'Wedding project not found.' });
      return;
    }

    const target = projects[idx];
    if (!verifyCreatorAccess(req, target)) {
      res.status(403).json({ error: 'केवल इस प्रोजेक्ट को बनाने वाले उपयोगकर्ता ही बदलाव कर सकते हैं।' });
      return;
    }

    const body = req.body as {
      itemId?: string;
      imageBase64?: string;
      mimeType?: string;
    };
    const itemId = sanitizeText(body.itemId, 60);
    if (!itemId) {
      res.status(400).json({ error: 'Gallery item ID is required.' });
      return;
    }
    if (typeof body.imageBase64 !== 'string' || !body.imageBase64.trim()) {
      res.status(400).json({ error: 'Please select a gallery photo to upload.' });
      return;
    }

    const itemIdx = target.gallery.findIndex((g) => g.id === itemId);
    if (itemIdx === -1) {
      res.status(404).json({ error: 'Gallery item not found.' });
      return;
    }

    try {
      const uploadedUrl = saveUploadedImage(
        slug,
        'gallery',
        body.imageBase64,
        body.mimeType
      );
      target.gallery[itemIdx] = {
        ...target.gallery[itemIdx],
        imageUrl: uploadedUrl,
      };
      saveStore(projects);
      res.json({
        project: sanitizePublicProject(target),
        imageUrl: uploadedUrl,
        itemId,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to upload gallery photo.',
      });
    }
  });

  app.patch('/api/projects/:slug', (req: Request, res: Response) => {
    const slug = sanitizeText(req.params.slug, 80).toLowerCase();
    const projects = ensureStore();
    const idx = projects.findIndex((p) => p.slug === slug);
    if (idx === -1) {
      res.status(404).json({ error: 'Wedding project not found.' });
      return;
    }

    const target = projects[idx];
    if (!verifyCreatorAccess(req, target)) {
      res.status(403).json({ error: 'केवल इस प्रोजेक्ट को बनाने वाले उपयोगकर्ता ही बदलाव कर सकते हैं।' });
      return;
    }

    const body = req.body as Partial<WeddingProject> & {
      heroImageBase64?: string;
      heroImageMimeType?: string;
      bridePhotoBase64?: string;
      bridePhotoMimeType?: string;
      newGalleryPhotoBase64?: string;
      newGalleryPhotoMimeType?: string;
      newGalleryTitle?: string;
      newGalleryCaption?: string;
      newGalleryCategory?: string;
    };

    try {
      if (typeof body.heroImageBase64 === 'string' && body.heroImageBase64.trim()) {
        const uploadedHero = saveUploadedImage(slug, 'couple', body.heroImageBase64, body.heroImageMimeType);
        target.heroImageUrl = uploadedHero;
        const g1Idx = target.gallery.findIndex((g) => g.id === 'g-1');
        if (g1Idx >= 0) {
          target.gallery[g1Idx] = { ...target.gallery[g1Idx], imageUrl: uploadedHero };
        }
      }

      if (typeof body.bridePhotoBase64 === 'string' && body.bridePhotoBase64.trim()) {
        const uploadedBride = saveUploadedImage(slug, 'bride', body.bridePhotoBase64, body.bridePhotoMimeType);
        target.bridePhotoUrl = uploadedBride;
        target.storyImageUrl = uploadedBride;
      }

      const textFields: Array<[keyof WeddingProject, number]> = [
        ['studioName', 60],
        ['invocationTop', 60],
        ['patrikaTitle', 60],
        ['groomLabel', 50],
        ['brideLabel', 50],
        ['coupleConnector', 20],
        ['patrikaBlessingNote', 320],
        ['welcomeLeftNote', 180],
        ['welcomeRightNote', 180],
        ['closingSignText', 60],
        ['varPakshTitle', 40],
        ['varPakshSubtitle', 100],
        ['kanyaPakshTitle', 40],
        ['kanyaPakshSubtitle', 100],
        ['snehiPakshTitle', 50],
        ['snehiPakshSubtitle', 100],
        ['groomName', 60],
        ['brideName', 60],
        ['groomParentsText', 160],
        ['brideParentsText', 160],
        ['groomFamilyText', 120],
        ['brideFamilyText', 120],
        ['tagline', 140],
        ['invitationLead', 220],
        ['weddingDateISO', 40],
        ['weddingDateDisplay', 60],
        ['weddingDay', 30],
        ['weddingTimeDisplay', 50],
        ['venueName', 120],
        ['venueCity', 80],
        ['venueAddress', 180],
        ['storyHeadline', 100],
        ['storyExcerpt', 280],
        ['storyFull', 800],
        ['familySignOff', 120],
        ['contactPhone', 30],
        ['whatsappNumber', 30],
      ];

      for (const [field, maxLen] of textFields) {
        if (typeof body[field] === 'string') {
          const cleaned = sanitizeText(body[field], maxLen);
          if (cleaned || (field !== 'groomName' && field !== 'brideName')) {
            (target as unknown as Record<string, unknown>)[field] = cleaned;
          }
        }
      }

      if (Array.isArray(body.varPaksh)) {
        target.varPaksh = body.varPaksh
          .slice(0, 12)
          .map((m) => ({
            relation: sanitizeText(m?.relation, 40),
            name: sanitizeText(m?.name, 80),
          }))
          .filter((m) => m.relation || m.name);
      }

      if (Array.isArray(body.kanyaPaksh)) {
        target.kanyaPaksh = body.kanyaPaksh
          .slice(0, 12)
          .map((m) => ({
            relation: sanitizeText(m?.relation, 40),
            name: sanitizeText(m?.name, 80),
          }))
          .filter((m) => m.relation || m.name);
      }

      if (Array.isArray(body.snehiPaksh)) {
        target.snehiPaksh = body.snehiPaksh
          .slice(0, 20)
          .map((m) => ({
            relation: sanitizeText(m?.relation, 40),
            name: sanitizeText(m?.name, 100),
          }))
          .filter((m) => m.relation || m.name);
      }

      if (Array.isArray(body.familySections)) {
        const cleanedSections: FamilySectionGroup[] = body.familySections
          .slice(0, 15)
          .map((sec, sIdx) => ({
            id: sanitizeText(sec?.id, 50) || `fam-${sIdx + 1}-${crypto.randomBytes(2).toString('hex')}`,
            title: sanitizeText(sec?.title, 60) || `परिवार भाग ${sIdx + 1}`,
            subtitle: sanitizeText(sec?.subtitle, 120),
            members: Array.isArray(sec?.members)
              ? sec.members
                  .slice(0, 20)
                  .map((m) => ({
                    relation: sanitizeText(m?.relation, 40),
                    name: sanitizeText(m?.name, 100),
                  }))
                  .filter((m) => m.relation || m.name)
              : [],
          }));
        if (cleanedSections.length > 0) {
          target.familySections = cleanedSections;
        }
      }

      if (Array.isArray(body.events)) {
        const sanitizedEvents = body.events
          .slice(0, 10)
          .map((ev, i) => {
            const name = sanitizeText(ev?.name, 60) || `समारोह ${i + 1}`;
            const safeImg =
              typeof ev?.imageUrl === 'string' &&
              (ev.imageUrl.startsWith('/src/') || ev.imageUrl.startsWith('/uploads/') || ev.imageUrl.startsWith('/assets/'))
                ? ev.imageUrl
                : pickEventImage(name);
            return {
              id: sanitizeText(ev?.id, 50) || `ev-${i}-${crypto.randomBytes(2).toString('hex')}`,
              name,
              dateLabel: sanitizeText(ev?.dateLabel, 50) || target.weddingDateDisplay,
              timeLabel: sanitizeText(ev?.timeLabel, 40) || '07:00 PM',
              venue: sanitizeText(ev?.venue, 120) || target.venueName,
              dressCode: sanitizeText(ev?.dressCode, 60),
              description: sanitizeText(ev?.description, 300),
              imageUrl: safeImg,
            };
          });
        if (sanitizedEvents.length > 0) {
          target.events = sanitizedEvents;
        }
      }

      if (Array.isArray(body.gallery)) {
        const existingById = new Map(target.gallery.map((g) => [g.id, g]));
        target.gallery = body.gallery.slice(0, 20).map((g, i) => {
          const item = g as typeof g & {
            imageBase64?: string;
            imageMimeType?: string;
          };
          const prev = existingById.get(item.id);
          let resolvedImageUrl =
            (typeof item.imageUrl === 'string' &&
            (item.imageUrl.startsWith('/src/') ||
              item.imageUrl.startsWith('/uploads/') ||
              item.imageUrl.startsWith('/assets/'))
              ? item.imageUrl
              : '') ||
            prev?.imageUrl ||
            DEFAULT_WEDDING_IMAGES.hero;

          if (typeof item.imageBase64 === 'string' && item.imageBase64.trim()) {
            resolvedImageUrl = saveUploadedImage(
              slug,
              'gallery',
              item.imageBase64,
              item.imageMimeType
            );
          }

          return {
            id: sanitizeText(item.id, 40) || `g-${i}`,
            type: item.type === 'reel' ? 'reel' : 'photo',
            title: sanitizeText(item.title, 80) || 'Wedding Memory',
            caption: sanitizeText(item.caption, 180),
            category: sanitizeText(item.category, 40) || 'Celebration',
            imageUrl: resolvedImageUrl,
            aspect: item.aspect === 'wide' ? 'wide' : 'square',
          };
        });
      }

      if (typeof body.newGalleryPhotoBase64 === 'string' && body.newGalleryPhotoBase64.trim()) {
        const galleryUrl = saveUploadedImage(slug, 'gallery', body.newGalleryPhotoBase64, body.newGalleryPhotoMimeType);
        target.gallery.unshift({
          id: `g-${crypto.randomBytes(4).toString('hex')}`,
          type: 'photo',
          title: sanitizeText(body.newGalleryTitle, 80) || `${target.groomName} & ${target.brideName}`,
          caption: sanitizeText(body.newGalleryCaption, 180) || 'विवाह स्मृति',
          category: sanitizeText(body.newGalleryCategory, 40) || 'Wedding',
          imageUrl: galleryUrl,
          aspect: 'square',
        });
      }

      saveStore(projects);
      res.json({ project: sanitizePublicProject(target) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save edits.' });
    }
  });

  app.post('/api/projects/:slug/song', (req: Request, res: Response) => {
    const slug = sanitizeText(req.params.slug, 80).toLowerCase();
    const projects = ensureStore();
    const idx = projects.findIndex((p) => p.slug === slug);
    if (idx === -1) {
      res.status(404).json({ error: 'Wedding project not found.' });
      return;
    }

    const target = projects[idx];
    if (!verifyCreatorAccess(req, target)) {
      res.status(403).json({ error: 'केवल इस प्रोजेक्ट को बनाने वाले उपयोगकर्ता ही बदलाव कर सकते हैं।' });
      return;
    }

    const body = req.body as {
      audioBase64?: string;
      mimeType?: string;
      title?: string;
      startSec?: number;
      endSec?: number;
      durationSec?: number;
    };

    let songUrl = target.weddingSong?.url ?? '';

    try {
      if (typeof body.audioBase64 === 'string' && body.audioBase64.trim()) {
        songUrl = saveUploadedAudio(slug, body.audioBase64, body.mimeType);
      } else if (!songUrl) {
        res.status(400).json({ error: 'Please select an audio file to upload.' });
        return;
      }

      const rawDuration = Number(body.durationSec ?? target.weddingSong?.durationSec ?? 30);
      const durationSec = Number.isFinite(rawDuration) && rawDuration > 0 ? Math.min(rawDuration, 3600) : 30;
      const rawStart = Number(body.startSec ?? 0);
      const startSec = Number.isFinite(rawStart) ? Math.max(0, Math.min(rawStart, Math.max(0, durationSec - 1))) : 0;
      const rawEnd = Number(body.endSec ?? durationSec);
      const endSec = Number.isFinite(rawEnd) ? Math.max(startSec + 1, Math.min(rawEnd, durationSec)) : durationSec;

      target.weddingSong = {
        url: songUrl,
        title: sanitizeText(body.title, 80) || target.weddingSong?.title || 'Wedding Theme Song',
        startSec: Number(startSec.toFixed(2)),
        endSec: Number(endSec.toFixed(2)),
        durationSec: Number(durationSec.toFixed(2)),
      };

      saveStore(projects);
      res.json({ project: sanitizePublicProject(target), weddingSong: target.weddingSong });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save wedding song.' });
    }
  });

  app.delete('/api/projects/:slug/song', (req: Request, res: Response) => {
    const slug = sanitizeText(req.params.slug, 80).toLowerCase();
    const projects = ensureStore();
    const idx = projects.findIndex((p) => p.slug === slug);
    if (idx === -1) {
      res.status(404).json({ error: 'Wedding project not found.' });
      return;
    }
    if (!verifyCreatorAccess(req, projects[idx])) {
      res.status(403).json({ error: 'केवल इस प्रोजेक्ट को बनाने वाले उपयोगकर्ता ही बदलाव कर सकते हैं।' });
      return;
    }
    delete projects[idx].weddingSong;
    saveStore(projects);
    res.json({ project: sanitizePublicProject(projects[idx]) });
  });

  app.post('/api/projects/:slug/rsvp', (req: Request, res: Response) => {
    const slug = sanitizeText(req.params.slug, 80).toLowerCase();
    const projects = ensureStore();
    const idx = projects.findIndex((p) => p.slug === slug);
    if (idx === -1) {
      res.status(404).json({ error: 'Wedding project not found.' });
      return;
    }

    const body = req.body as {
      guestName?: string;
      guestCount?: number;
      attendingEvents?: string[];
      message?: string;
    };

    const guestName = sanitizeText(body.guestName, 80);
    if (!guestName) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }

    const guestCountRaw = Number(body.guestCount);
    const guestCount = Number.isFinite(guestCountRaw)
      ? Math.min(Math.max(Math.round(guestCountRaw), 1), 15)
      : 1;

    const validEventNames = new Set(projects[idx].events.map((e) => e.name));
    const attendingEvents = Array.isArray(body.attendingEvents)
      ? body.attendingEvents
          .map((e) => sanitizeText(e, 50))
          .filter((e) => e && validEventNames.has(e))
      : [];

    const entry: RsvpEntry = {
      id: `rsvp-${crypto.randomBytes(5).toString('hex')}`,
      guestName,
      guestCount,
      attendingEvents: attendingEvents.length > 0 ? attendingEvents : [projects[idx].events[0]?.name || 'Wedding'],
      message: sanitizeText(body.message, 300),
      createdAt: new Date().toISOString(),
    };

    projects[idx].rsvps.unshift(entry);
    saveStore(projects);
    res.status(201).json({ rsvp: entry, totalRsvps: projects[idx].rsvps.length });
  });

  app.post('/api/analyze-card', async (req: Request, res: Response) => {
    const adminSession = adminModule.getVerifiedAdminSession(req);
    if (!adminSession && !adminModule.isAiScannerAllowed()) {
      res.status(403).json({
        error: 'AI कार्ड स्कैनर फिलहाल Admin द्वारा बंद किया गया है।',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(500).json({
        error: 'Gemini API key is not configured on the server. Please add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    try {
      const body = req.body as {
        useSampleCard?: boolean;
        imageBase64?: string;
        mimeType?: string;
      };

      let base64Data = '';
      let mimeType = 'image/png';

      if (body.useSampleCard) {
        if (!fs.existsSync(SAMPLE_CARD_PATH)) {
          res.status(404).json({ error: 'Sample wedding card image not found on server.' });
          return;
        }
        base64Data = fs.readFileSync(SAMPLE_CARD_PATH).toString('base64');
        mimeType = 'image/png';
      } else {
        if (typeof body.imageBase64 !== 'string' || !body.imageBase64.trim()) {
          res.status(400).json({ error: 'Please upload a wedding card image.' });
          return;
        }
        const cleanedMime = (body.mimeType || 'image/jpeg').toLowerCase().trim();
        if (!ALLOWED_IMAGE_MIME.has(cleanedMime)) {
          res.status(400).json({ error: 'Unsupported image format. Please upload PNG, JPG, or WEBP.' });
          return;
        }
        mimeType = cleanedMime === 'image/jpg' ? 'image/jpeg' : cleanedMime;

        const stripped = body.imageBase64.includes(',')
          ? body.imageBase64.split(',')[1] || ''
          : body.imageBase64;
        if (Buffer.byteLength(stripped, 'utf8') > MAX_IMAGE_BASE64_BYTES) {
          res.status(413).json({ error: 'Uploaded image is too large. Please keep it under 10 MB.' });
          return;
        }
        base64Data = stripped;
      }

      const requestPayload = {
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            {
              text: [
                'Analyze this wedding invitation card image carefully.',
                'Extract all visible wedding details accurately. Preserve Hindi Devanagari text cleanly if the card is in Hindi (or English if the card is in English).',
                'Extract Var Paksh (groom family members with relation and name) and Kanya Paksh (bride family members with relation and name) if present on the card.',
                'For groomParentsText and brideParentsText, always list father name first on line 1 and mother name second on line 2 separated by a newline (e.g. "सुपुत्र : श्री पिता का नाम\\nएवं श्रीमती माता का नाम" and "सुपुत्री : श्री पिता का नाम\\nएवं श्रीमती माता का नाम").',
                'Return structured JSON matching the schema.',
                'For weddingDateISO, return an ISO 8601 local datetime string like YYYY-MM-DDTHH:mm:ss using the main wedding ceremony date and time (or 19:00:00 if time is unspecified).',
                'If the card lists a single main ceremony (like Vivah Samaroh), include it plus tasteful ceremony entries if shown.',
              ].join(' '),
            },
          ],
        },
        config: {
          systemInstruction:
            'You are an expert Indian and international wedding invitation parser. Extract structured ceremony and family details accurately in their original script without fabricating conflicting dates or venues.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              studioName: { type: Type.STRING },
              invocationTop: { type: Type.STRING },
              groomName: { type: Type.STRING },
              brideName: { type: Type.STRING },
              groomParentsText: { type: Type.STRING },
              brideParentsText: { type: Type.STRING },
              groomFamilyText: { type: Type.STRING },
              brideFamilyText: { type: Type.STRING },
              invitationLead: { type: Type.STRING },
              tagline: { type: Type.STRING },
              weddingDateISO: { type: Type.STRING },
              weddingDateDisplay: { type: Type.STRING },
              weddingDay: { type: Type.STRING },
              weddingTimeDisplay: { type: Type.STRING },
              venueName: { type: Type.STRING },
              venueCity: { type: Type.STRING },
              venueAddress: { type: Type.STRING },
              storyHeadline: { type: Type.STRING },
              storyExcerpt: { type: Type.STRING },
              storyFull: { type: Type.STRING },
              varPaksh: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    relation: { type: Type.STRING },
                    name: { type: Type.STRING },
                  },
                },
              },
              kanyaPaksh: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    relation: { type: Type.STRING },
                    name: { type: Type.STRING },
                  },
                },
              },
              snehiPaksh: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    relation: { type: Type.STRING },
                    name: { type: Type.STRING },
                  },
                },
              },
              familySections: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    subtitle: { type: Type.STRING },
                    members: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          relation: { type: Type.STRING },
                          name: { type: Type.STRING },
                        },
                      },
                    },
                  },
                },
              },
              familySignOff: { type: Type.STRING },
              contactPhone: { type: Type.STRING },
              events: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    dateLabel: { type: Type.STRING },
                    timeLabel: { type: Type.STRING },
                    venue: { type: Type.STRING },
                    dressCode: { type: Type.STRING },
                    description: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      };

      let response;
      try {
        response = await ai.models.generateContent(requestPayload);
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : '';
        if (msg.includes('503') || msg.includes('UNAVAILABLE')) {
          await new Promise((resolve) => setTimeout(resolve, 1200));
          response = await ai.models.generateContent(requestPayload);
        } else {
          throw firstErr;
        }
      }

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'AI returned an empty response while reading the card.' });
        return;
      }

      const rawParsed = JSON.parse(rawText) as Partial<ExtractedCardDraft>;
      const fallbackVenue = sanitizeText(rawParsed.venueName, 120) || 'विवाह स्थल';
      const fallbackDate = sanitizeText(rawParsed.weddingDateDisplay, 60) || 'शुभ विवाह तिथि';
      const fallbackTime = sanitizeText(rawParsed.weddingTimeDisplay, 50) || 'शाम 07:00 बजे से';
      const fallbackGroom = sanitizeText(rawParsed.groomName, 60) || 'वर';
      const fallbackBride = sanitizeText(rawParsed.brideName, 60) || 'कन्या';

      const rawEventsList = Array.isArray(rawParsed.events) ? rawParsed.events : [];
      const normalizedEvents =
        rawEventsList.length > 0
          ? rawEventsList.map((ev, idx) => ({
              name: sanitizeText(ev?.name, 50) || `समारोह ${idx + 1}`,
              dateLabel: sanitizeText(ev?.dateLabel, 40) || fallbackDate,
              timeLabel: sanitizeText(ev?.timeLabel, 30) || fallbackTime,
              venue: sanitizeText(ev?.venue, 120) || fallbackVenue,
              dressCode: sanitizeText(ev?.dressCode, 60) || 'पारंपरिक परिधान',
              description:
                sanitizeText(ev?.description, 260) ||
                `${fallbackGroom} एवं ${fallbackBride} के पावन ${sanitizeText(ev?.name, 50) || 'विवाह'} समारोह में सादर आमंत्रण।`,
            }))
          : [
              {
                name: 'हल्दी एवं मेहंदी',
                dateLabel: fallbackDate,
                timeLabel: 'प्रातः 10:00 बजे',
                venue: fallbackVenue,
                dressCode: 'पीला एवं हरा पारंपरिक परिधान',
                description: 'मांगलिक हल्दी, मेहंदी और लोकगीतों का पावन उत्सव।',
              },
              {
                name: 'शुभ विवाह समारोह',
                dateLabel: fallbackDate,
                timeLabel: fallbackTime,
                venue: fallbackVenue,
                dressCode: 'पारंपरिक परिधान',
                description: `${fallbackGroom} संग ${fallbackBride} का पावन पाणिग्रहण संस्कार एवं आशीर्वाद समारोह।`,
              },
              {
                name: 'स्वागत समारोह (Reception)',
                dateLabel: fallbackDate,
                timeLabel: 'रात्रि 08:00 बजे',
                venue: fallbackVenue,
                dressCode: 'उत्सव परिधान',
                description: 'नवदंपति को आशीर्वाद एवं स्नेहभोज।',
              },
            ];

      const normalizeFamily = (arr: unknown) =>
        Array.isArray(arr)
          ? arr
              .map((m) => ({
                relation: sanitizeText((m as { relation?: unknown })?.relation, 40),
                name: sanitizeText((m as { name?: unknown })?.name, 80),
              }))
              .filter((m) => m.relation || m.name)
          : [];

      const draft: ExtractedCardDraft = {
        studioName: sanitizeText(rawParsed.studioName, 60) || 'RK Studio',
        invocationTop: sanitizeText(rawParsed.invocationTop, 60) || '|| श्री गणेशाय नमः ||',
        groomName: fallbackGroom,
        brideName: fallbackBride,
        groomParentsText: sanitizeText(rawParsed.groomParentsText, 160),
        brideParentsText: sanitizeText(rawParsed.brideParentsText, 160),
        groomFamilyText: sanitizeText(rawParsed.groomFamilyText, 120),
        brideFamilyText: sanitizeText(rawParsed.brideFamilyText, 120),
        invitationLead:
          sanitizeText(rawParsed.invitationLead, 160) ||
          'परमपिता परमेश्वर की असीम कृपा से हम आपको विवाह समारोह में सादर आमंत्रित करते हैं।',
        tagline: sanitizeText(rawParsed.tagline, 140) || 'दो दिल, एक सफ़र, जन्मों का साथ',
        weddingDateISO: sanitizeText(rawParsed.weddingDateISO, 40) || '2026-12-02T19:00:00',
        weddingDateDisplay: fallbackDate,
        weddingDay: sanitizeText(rawParsed.weddingDay, 30) || '',
        weddingTimeDisplay: fallbackTime,
        venueName: fallbackVenue,
        venueCity: sanitizeText(rawParsed.venueCity, 80) || '',
        venueAddress: sanitizeText(rawParsed.venueAddress, 180) || fallbackVenue,
        storyHeadline: sanitizeText(rawParsed.storyHeadline, 100) || 'दोस्ती से जन्मों के साथ तक',
        storyExcerpt:
          sanitizeText(rawParsed.storyExcerpt, 240) ||
          `${fallbackGroom} और ${fallbackBride} के शुभ विवाह में आपकी उपस्थिति हमारे लिए अमूल्य होगी।`,
        storyFull:
          sanitizeText(rawParsed.storyFull, 600) ||
          `परमपिता परमेश्वर की असीम कृपा से ${fallbackGroom} और ${fallbackBride} पावन बंधन में बंधने जा रहे हैं। कृपया इस मंगल अवसर पर पधारकर हमें अनुगृहीत करें।`,
        varPaksh: normalizeFamily(rawParsed.varPaksh),
        kanyaPaksh: normalizeFamily(rawParsed.kanyaPaksh),
        snehiPaksh: normalizeFamily(rawParsed.snehiPaksh),
        familySections: Array.isArray(rawParsed.familySections)
          ? rawParsed.familySections
              .slice(0, 12)
              .map((sec, idx) => ({
                id: `fam-${idx + 1}`,
                title: sanitizeText(sec?.title, 60) || `परिवार भाग ${idx + 1}`,
                subtitle: sanitizeText(sec?.subtitle, 120),
                members: normalizeFamily(sec?.members),
              }))
              .filter((sec) => sec.title || sec.members.length > 0)
          : undefined,
        familySignOff:
          sanitizeText(rawParsed.familySignOff, 120) ||
          `शुभेच्छु — ${fallbackGroom} एवं ${fallbackBride} परिवार`,
        contactPhone: sanitizeText(rawParsed.contactPhone, 30) || '+91 98261 44012',
        events: normalizedEvents,
      };

      res.json({ draft });
    } catch (err) {
      console.error('Error analyzing wedding card:', err);
      const message = err instanceof Error ? err.message : 'Unable to analyze wedding card.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RK Studio Wedding Platform running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
