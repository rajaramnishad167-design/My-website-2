export interface WeddingEvent {
  id: string;
  name: string;
  dateLabel: string;
  timeLabel: string;
  venue: string;
  dressCode?: string;
  description: string;
  imageUrl: string;
}

export interface GalleryItem {
  id: string;
  type: 'photo' | 'reel';
  title: string;
  caption: string;
  category: string;
  imageUrl: string;
  aspect?: 'wide' | 'square' | 'tall';
}

export interface RsvpEntry {
  id: string;
  guestName: string;
  guestCount: number;
  attendingEvents: string[];
  message: string;
  createdAt: string;
}

export interface WeddingSong {
  url: string;
  title: string;
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface FamilyMember {
  relation: string;
  name: string;
}

export interface FamilySectionGroup {
  id: string;
  title: string;
  subtitle?: string;
  members: FamilyMember[];
}

export interface WeddingProject {
  slug: string;
  studioName: string;
  invocationTop?: string;
  patrikaTitle?: string;
  groomLabel?: string;
  brideLabel?: string;
  groomParentsText?: string;
  brideParentsText?: string;
  groomFamilyText?: string;
  brideFamilyText?: string;
  coupleConnector?: string;
  patrikaBlessingNote?: string;
  welcomeLeftNote?: string;
  welcomeRightNote?: string;
  closingSignText?: string;
  varPakshTitle?: string;
  varPakshSubtitle?: string;
  kanyaPakshTitle?: string;
  kanyaPakshSubtitle?: string;
  snehiPakshTitle?: string;
  snehiPakshSubtitle?: string;
  groomName: string;
  brideName: string;
  tagline: string;
  invitationLead: string;
  weddingDateISO: string;
  weddingDateDisplay: string;
  weddingDay: string;
  weddingTimeDisplay?: string;
  venueName: string;
  venueCity: string;
  venueAddress: string;
  heroImageUrl: string;
  storyHeadline: string;
  storyExcerpt: string;
  storyFull: string;
  storyImageUrl: string;
  bridePhotoUrl?: string;
  weddingSong?: WeddingSong;
  varPaksh?: FamilyMember[];
  kanyaPaksh?: FamilyMember[];
  snehiPaksh?: FamilyMember[];
  familySections?: FamilySectionGroup[];
  familySignOff: string;
  contactPhone: string;
  whatsappNumber: string;
  planTier: 'Studio Starter' | 'Cinematic Pro';
  cardPreviewUrl?: string;
  events: WeddingEvent[];
  gallery: GalleryItem[];
  videos?: import('./studio.ts').WeddingVideoItem[];
  rsvps: RsvpEntry[];
  createdAt: string;
  /** Multi-user studio owner id (omitted on shared public demo project) */
  ownerId?: string;
  ownerStudioName?: string;
  studioLogoUrl?: string;
  /** Server-only edit key; omitted from public GET payloads */
  creatorKey?: string;
}

export interface ExtractedCardDraft {
  studioName: string;
  invocationTop?: string;
  patrikaTitle?: string;
  groomLabel?: string;
  brideLabel?: string;
  groomParentsText?: string;
  brideParentsText?: string;
  groomFamilyText?: string;
  brideFamilyText?: string;
  coupleConnector?: string;
  patrikaBlessingNote?: string;
  welcomeLeftNote?: string;
  welcomeRightNote?: string;
  closingSignText?: string;
  varPakshTitle?: string;
  varPakshSubtitle?: string;
  kanyaPakshTitle?: string;
  kanyaPakshSubtitle?: string;
  snehiPakshTitle?: string;
  snehiPakshSubtitle?: string;
  groomName: string;
  brideName: string;
  tagline: string;
  invitationLead: string;
  weddingDateISO: string;
  weddingDateDisplay: string;
  weddingDay: string;
  weddingTimeDisplay?: string;
  venueName: string;
  venueCity: string;
  venueAddress: string;
  storyHeadline: string;
  storyExcerpt: string;
  storyFull: string;
  varPaksh?: FamilyMember[];
  kanyaPaksh?: FamilyMember[];
  snehiPaksh?: FamilyMember[];
  familySections?: FamilySectionGroup[];
  familySignOff: string;
  contactPhone: string;
  events: Array<{
    name: string;
    dateLabel: string;
    timeLabel: string;
    venue: string;
    dressCode?: string;
    description: string;
  }>;
}
