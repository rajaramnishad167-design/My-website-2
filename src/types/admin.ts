export type AdminRole = 'super_admin' | 'admin' | 'editor' | 'viewer';

export type FeatureStage = 'stable' | 'beta' | 'planned' | 'deprecated';

export type FeatureCategory = 'core' | 'studio' | 'guest' | 'upcoming';

export interface CustomerSupportConfig {
  mobileDisplay: string;
  callNumber: string;
  whatsappNumber: string;
  email: string;
  supportHours: string;
  headline: string;
  subtext: string;
}

export interface WebsiteSettings {
  siteTitle: string;
  studioName: string;
  studioTagline: string;
  seoDescription: string;
  defaultWeddingSlug: string;
  announcementEnabled: boolean;
  announcementText: string;
  allowPublicProjectCreation: boolean;
  support: CustomerSupportConfig;
  updatedAt: string;
  updatedBy: string;
}

export interface FeatureFlagItem {
  key: string;
  name: string;
  description: string;
  category: FeatureCategory;
  stage: FeatureStage;
  enabled: boolean;
  version: string;
  isSystem: boolean;
  rolloutNotes: string;
  updatedAt: string;
  updatedBy: string;
}

export interface MaintenanceConfig {
  enabled: boolean;
  headline: string;
  message: string;
  estimatedReturn: string;
  showSupportLinks: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface ConfigSnapshot {
  settings: WebsiteSettings;
  features: FeatureFlagItem[];
  maintenance: MaintenanceConfig;
}

export type ReleaseType = 'major' | 'minor' | 'patch' | 'hotfix' | 'config';

export interface VersionRelease {
  id: string;
  version: string;
  title: string;
  releaseType: ReleaseType;
  notes: string[];
  createdAt: string;
  createdBy: string;
  snapshot: ConfigSnapshot;
}

export interface AdminUserPublic {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  active: boolean;
  isEnvControlled?: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AdminAuditEntry {
  id: string;
  timestamp: string;
  actorEmail: string;
  actorRole: AdminRole;
  action: string;
  target: string;
  summary: string;
}

export interface BackupMetadata {
  fileName: string;
  backupId: string;
  label: string;
  createdAt: string;
  createdBy: string;
  appVersion: string;
  schemaVersion: number;
  projectsCount: number;
  rsvpCount: number;
  sizeBytes: number;
}

export interface AdminProjectOverview {
  slug: string;
  studioName: string;
  groomName: string;
  brideName: string;
  weddingDateDisplay: string;
  venueName: string;
  venueCity: string;
  planTier: string;
  rsvpCount: number;
  totalGuests: number;
  hasCreatorKey: boolean;
  createdAt: string;
}

export interface PublicSiteConfig {
  currentVersion: string;
  settings: WebsiteSettings;
  featureMap: Record<string, boolean>;
  maintenance: MaintenanceConfig;
}

export interface AdminAuthStatus {
  initialized: boolean;
  envControlled: boolean;
  authenticated: boolean;
  user: AdminUserPublic | null;
}

export interface AdminOverviewStats {
  currentVersion: string;
  schemaVersion: number;
  totalProjects: number;
  totalRsvps: number;
  totalGuests: number;
  activeFeatures: number;
  totalFeatures: number;
  plannedFeatures: number;
  totalUsers: number;
  activeUsers: number;
  totalBackups: number;
  totalVersions: number;
  maintenanceEnabled: boolean;
  aiConfigured: boolean;
  lastBackupAt: string | null;
}

export const DEFAULT_SUPPORT_CONFIG: CustomerSupportConfig = {
  mobileDisplay: '6265730692',
  callNumber: '+916265730692',
  whatsappNumber: '916265730692',
  email: 'rajaramnishad167@gmail.com',
  supportHours: 'प्रतिदिन · सुबह 9:00 से रात 9:00 बजे तक',
  headline: 'ग्राहक सहायता एवं संपर्क (Customer Support)',
  subtext:
    'शादी की डिजिटल वेबसाइट, कार्ड एडिटिंग या किसी भी सहायता के लिए सीधे कॉल, WhatsApp या ईमेल द्वारा संपर्क करें — बिना किसी लॉगिन के।',
};

export const DEFAULT_PUBLIC_SITE_CONFIG: PublicSiteConfig = {
  currentVersion: '2.1.0',
  settings: {
    siteTitle: 'RK Studio — शुभ विवाह डिजिटल आमंत्रण प्लेटफ़ॉर्म',
    studioName: 'RK Studio',
    studioTagline: 'शुभ विवाह आमंत्रण प्लेटफ़ॉर्म',
    seoDescription:
      'शाही हिंदी विवाह पत्रिका, AI कार्ड स्कैनर, परिवारजन एडिटर, लाइव काउंटडाउन, गैलरी और RSVP।',
    defaultWeddingSlug: 'rajaram-pooja',
    announcementEnabled: false,
    announcementText: '',
    allowPublicProjectCreation: true,
    support: DEFAULT_SUPPORT_CONFIG,
    updatedAt: '2026-12-06T00:00:00.000Z',
    updatedBy: 'system',
  },
  featureMap: {
    familySection: true,
    eventsSection: true,
    photoGallery: true,
    rsvpForm: true,
    customerSupport: true,
    aiCardScanner: true,
    songTrimmer: true,
    patrikaDownload: true,
    newWeddingCreation: true,
  },
  maintenance: {
    enabled: false,
    headline: 'वेबसाइट अपडेट चल रहा है',
    message:
      'हम आपके लिए नए फ़ीचर्स और बेहतर अनुभव तैयार कर रहे हैं। कृपया कुछ समय बाद पुनः पधारें। तब तक आप नीचे दिए सहायता विकल्पों से संपर्क कर सकते हैं।',
    estimatedReturn: 'लगभग 30 मिनट में उपलब्ध',
    showSupportLinks: true,
    updatedAt: '2026-12-06T00:00:00.000Z',
    updatedBy: 'system',
  },
};
