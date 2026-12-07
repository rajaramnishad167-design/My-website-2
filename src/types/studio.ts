export type StudioAccountStatus = 'active' | 'blocked';

export interface StudioPermissions {
  canCreateProjects: boolean;
  canUploadPhotos: boolean;
  canUploadVideos: boolean;
  canDownloadPdf: boolean;
  canDownloadZip: boolean;
  canGenerateQr: boolean;
}

export const DEFAULT_STUDIO_PERMISSIONS: StudioPermissions = {
  canCreateProjects: true,
  canUploadPhotos: true,
  canUploadVideos: true,
  canDownloadPdf: true,
  canDownloadZip: true,
  canGenerateQr: true,
};

export interface SubscriptionPlan {
  id: string;
  name: string;
  tagline: string;
  priceInr: number;
  /** Back-compat alias kept in sync with priceInr */
  priceMonthlyInr: number;
  durationDays: number;
  badge?: string;
  /** 0 or null means UNLIMITED wedding projects */
  maxProjects: number;
  maxStorageMb: number;
  allowVideos: boolean;
  allowPdf: boolean;
  allowZip: boolean;
  allowSocialPack: boolean;
  allowPremiumTemplates: boolean;
  allowQr: boolean;
  allowCustomBranding: boolean;
  highlights: string[];
  active: boolean;
  isDefault?: boolean;
  updatedAt: string;
}

export type SubscriptionLifecycleStatus =
  | 'free'
  | 'active'
  | 'expiring_soon'
  | 'expired'
  | 'suspended';

export interface StudioSubscriptionRecord {
  id: string;
  userId: string;
  planId: string;
  planName: string;
  priceInr: number;
  durationDays: number;
  status: 'active' | 'expired' | 'suspended';
  startDate: string;
  expiryDate: string;
  activatedBy: string;
  paymentId: string | null;
  note: string;
  updatedAt: string;
}

export interface SubscriptionSummary {
  status: SubscriptionLifecycleStatus;
  isPremiumActive: boolean;
  planId: string | null;
  planName: string;
  priceInr: number;
  durationDays: number;
  startDate: string | null;
  expiryDate: string | null;
  remainingDays: number;
  remainingHours: number;
  expiryWarning: string | null;
  recordId: string | null;
  note: string;
}

export type PaymentMethodType = 'upi' | 'qr' | 'razorpay' | 'admin_manual';

export type PaymentStatus =
  | 'initiated'
  | 'pending_verification'
  | 'verified'
  | 'rejected';

export interface PaymentRecord {
  id: string;
  orderId: string;
  receiptNumber: string | null;
  userId: string;
  studioName: string;
  ownerName: string;
  userEmail: string;
  userMobile: string;
  planId: string;
  planName: string;
  amountInr: number;
  durationDays: number;
  method: PaymentMethodType;
  status: PaymentStatus;
  utrNumber: string;
  payerUpiId: string;
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  adminNote: string;
  createdAt: string;
  submittedAt: string | null;
  verifiedAt: string | null;
  verifiedBy: string | null;
  subscriptionStartDate: string | null;
  subscriptionExpiryDate: string | null;
}

export interface PaymentGatewaySettings {
  upiId: string;
  upiDisplayName: string;
  paymentInstructions: string;
  supportWhatsapp: string;
  razorpayConfigured: boolean;
  razorpayEnabled: boolean;
  razorpayReady: boolean;
  razorpayKeyIdPresent: boolean;
  razorpayKeySecretPresent: boolean;
  razorpayKeyIdMasked: string;
  razorpayMode: 'live' | 'test' | 'unconfigured';
  razorpayAutoFallbackToUpi: boolean;
  razorpayKeyId: string;
  updatedAt: string;
}

export interface StudioUserPublic {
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
  planName?: string;
  subscription: SubscriptionSummary;
  permissions: StudioPermissions;
  storageUsedBytes: number;
  projectsCount: number;
  customersCount: number;
  totalDownloads: number;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface StudioCustomerRecord {
  id: string;
  ownerId: string;
  coupleTitle: string;
  contactName: string;
  mobile: string;
  whatsapp: string;
  email: string;
  city: string;
  weddingDate: string;
  linkedProjectSlug: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface WeddingVideoItem {
  id: string;
  title: string;
  caption: string;
  category: string;
  videoUrl: string;
  thumbnailUrl?: string;
  sizeBytes?: number;
  mimeType?: string;
  createdAt: string;
}

export type DownloadEventType =
  | 'pdf'
  | 'zip'
  | 'social'
  | 'patrika'
  | 'contact_png'
  | 'vcard'
  | 'qr';

export interface ProjectDownloadStats {
  total: number;
  pdf: number;
  zip: number;
  social: number;
  patrika: number;
  contact_png: number;
  vcard: number;
  qr: number;
  lastDownloadAt: string | null;
}

export interface ProjectDownloadAccess {
  slug: string;
  isOwnedByStudio: boolean;
  ownerStudioName: string | null;
  subscriptionStatus: SubscriptionLifecycleStatus;
  isPremiumActive: boolean;
  expiryDate: string | null;
  remainingDays: number;
  allowed: {
    pdf: boolean;
    zip: boolean;
    social: boolean;
    patrika: boolean;
    contactCard: boolean;
    advancedQr: boolean;
  };
  premiumLocked: {
    pdf: boolean;
    zip: boolean;
    social: boolean;
    patrika: boolean;
    advancedQr: boolean;
  };
}

export interface StudioDashboardPayload {
  user: StudioUserPublic;
  plan: SubscriptionPlan;
  allPlans: SubscriptionPlan[];
  subscription: SubscriptionSummary;
  payments: PaymentRecord[];
  paymentConfig: PaymentGatewaySettings;
  stats: {
    projectsCount: number;
    photosCount: number;
    videosCount: number;
    customersCount: number;
    rsvpsCount: number;
    totalGuests: number;
    storageUsedBytes: number;
    storageLimitBytes: number;
    totalDownloads: number;
    pdfDownloads: number;
    zipDownloads: number;
  };
  projects: Array<{
    slug: string;
    studioName: string;
    studioLogoUrl?: string;
    groomName: string;
    brideName: string;
    coupleConnector?: string;
    weddingDateDisplay: string;
    weddingDateISO: string;
    weddingDay: string;
    weddingTimeDisplay?: string;
    venueName: string;
    venueCity: string;
    heroImageUrl: string;
    photosCount: number;
    videosCount: number;
    rsvpCount: number;
    totalGuests: number;
    storageBytes: number;
    downloads: ProjectDownloadStats;
    createdAt: string;
  }>;
  customers: StudioCustomerRecord[];
}

export interface PasswordResetRequestPublic {
  id: string;
  userId: string;
  email: string;
  studioName: string;
  ownerName: string;
  mobile: string;
  status: 'pending' | 'issued' | 'completed' | 'expired';
  requestedAt: string;
  expiresAt: string | null;
}

// ------------------------------------------------------------------
// Future Feature Management & Modular Update System Types
// ------------------------------------------------------------------
export type ModuleCategory =
  | 'core'
  | 'media'
  | 'downloads'
  | 'ai_future'
  | 'business'
  | 'customization';

export type ModuleTier = 'free' | 'premium';

export type ModuleRole = 'guest' | 'studio_free' | 'studio_premium' | 'admin';

export type ModuleIconName =
  | 'sparkles'
  | 'book'
  | 'image'
  | 'video'
  | 'download'
  | 'qr'
  | 'palette'
  | 'calendar'
  | 'smartphone'
  | 'wand'
  | 'scissors'
  | 'shield'
  | 'users'
  | 'heart'
  | 'file'
  | 'phone';

export interface FeatureModuleItem {
  key: string;
  name: string;
  description: string;
  icon: ModuleIconName;
  category: ModuleCategory;
  tier: ModuleTier;
  requiresSubscription: boolean;
  /** True only for modules with real implemented code. False = roadmap/future slot requiring tested code deployment before activation. */
  implemented: boolean;
  enabled: boolean;
  isNew: boolean;
  isSystem: boolean;
  version: string;
  status: 'active' | 'disabled' | 'staged' | 'planned';
  allowedRoles: ModuleRole[];
  /** Optional specific studio user IDs allowed (empty = all users matching role/tier) */
  allowedStudioIds: string[];
  /** Strictly primitive key/value settings (no executable code) */
  settings: Record<string, string | number | boolean>;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
}

export interface FeatureHistoryEntry {
  id: string;
  timestamp: string;
  actorEmail: string;
  moduleKey: string;
  moduleName: string;
  action: 'created' | 'toggled' | 'updated' | 'tier_changed' | 'deleted' | 'verified';
  summary: string;
}

export interface SystemHealthReport {
  status: 'healthy' | 'attention';
  uptimeSeconds: number;
  nodeVersion: string;
  currentVersion: string;
  aiConfigured: boolean;
  razorpayConfigured: boolean;
  upiConfigured: boolean;
  stores: Array<{
    name: string;
    exists: boolean;
    sizeBytes: number;
  }>;
  uploadsFilesCount: number;
  uploadsTotalBytes: number;
  backupsCount: number;
  checkedAt: string;
}

export interface FeatureRegistryPayload {
  modules: FeatureModuleItem[];
  history: FeatureHistoryEntry[];
  counts: {
    total: number;
    active: number;
    disabled: number;
    premium: number;
    free: number;
    newlyAdded: number;
    implemented: number;
    plannedFuture: number;
  };
  health: SystemHealthReport;
}

export interface AdminStudioOverviewPayload {
  summary: {
    totalRegisteredUsers: number;
    activeUsers: number;
    blockedUsers: number;
    totalWeddingProjects: number;
    totalPhotos: number;
    totalVideos: number;
    totalStorageBytes: number;
    totalUploadsBytes: number;
    totalDownloads: number;
    downloadsByType: {
      pdf: number;
      zip: number;
      social: number;
      patrika: number;
      contact_png: number;
      vcard: number;
      qr: number;
    };
    pendingResetRequests: number;
    // Subscription & Revenue KPIs
    activeSubscriptions: number;
    expiringSoonSubscriptions: number;
    expiredSubscriptions: number;
    suspendedSubscriptions: number;
    pendingPayments: number;
    verifiedPaymentsCount: number;
    totalRevenueInr: number;
  };
  users: StudioUserPublic[];
  plans: SubscriptionPlan[];
  subscriptions: Array<
    StudioSubscriptionRecord & {
      studioName: string;
      ownerName: string;
      userEmail: string;
      remainingDays: number;
      lifecycleStatus: SubscriptionLifecycleStatus;
    }
  >;
  payments: PaymentRecord[];
  paymentConfig: PaymentGatewaySettings;
  projects: Array<{
    slug: string;
    studioName: string;
    ownerId: string | null;
    ownerEmail: string | null;
    ownerName: string | null;
    groomName: string;
    brideName: string;
    weddingDateDisplay: string;
    venueName: string;
    venueCity: string;
    planTier: string;
    photosCount: number;
    videosCount: number;
    rsvpCount: number;
    totalGuests: number;
    storageBytes: number;
    downloads: ProjectDownloadStats;
    hasCreatorKey: boolean;
    createdAt: string;
  }>;
  resetRequests: PasswordResetRequestPublic[];
}
