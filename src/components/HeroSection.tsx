import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Calendar,
  Camera,
  Check,
  Clock,
  FolderKanban,
  Loader2,
  MapPin,
  Pencil,
  Scissors,
  Share2,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { FamilyMember, WeddingProject } from '../types/wedding.ts';
import { getCreatorKey } from '../utils/creatorStorage.ts';
import { formatParentsLines } from '../utils/parentsDisplay.ts';
import { PhotoCropResizeModal } from './PhotoCropResizeModal.tsx';
import type { EditorTab } from './ProjectEditorModal.tsx';
import {
  ArchFloralWreath,
  CoupleRoseCluster,
  FloralDivider,
  GaneshaEmblem,
  KalashMotif,
  PatrikaBannerRibbon,
} from './PatrikaOrnaments.tsx';

const USER_PATRIKA_UI_URL =
  '/assets/aistudio/69a736ac1c86e35c386a8f29450442d9_f45c881e.jpg';

const FLOATING_PETALS = [
  { left: '4%', delay: '0s', duration: '15s', color: '#E8A89A', size: 12 },
  { left: '9%', delay: '4.5s', duration: '18s', color: '#D97B8C', size: 10 },
  { left: '14%', delay: '8s', duration: '16s', color: '#F2C5B8', size: 11 },
  { left: '86%', delay: '2s', duration: '17s', color: '#F2C5B8', size: 11 },
  { left: '91%', delay: '6.5s', duration: '15s', color: '#D97B8C', size: 10 },
  { left: '95%', delay: '10.5s', duration: '19s', color: '#E8A89A', size: 12 },
];

interface HeroSectionProps {
  project: WeddingProject;
  projectCount: number;
  canEdit: boolean;
  authToken?: string | null;
  musicPlaying: boolean;
  onToggleMusic: () => void;
  onOpenSongTrimmer: () => void;
  onOpenProjects: () => void;
  onOpenScanner: () => void;
  onOpenEditor: (tab?: EditorTab) => void;
  onProjectUpdated: (updated: WeddingProject) => void;
}

interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isAnniversaryMode: boolean;
}

function computeCountdown(isoString: string): CountdownParts {
  const now = Date.now();
  const parsed = new Date(isoString);
  const validTarget = Number.isNaN(parsed.getTime())
    ? new Date('2026-04-29T19:00:00')
    : parsed;

  let diff = validTarget.getTime() - now;
  let isAnniversaryMode = false;

  if (diff <= 0) {
    isAnniversaryMode = true;
    const nextAnniversary = new Date(validTarget);
    while (nextAnniversary.getTime() <= now) {
      nextAnniversary.setFullYear(nextAnniversary.getFullYear() + 1);
    }
    diff = nextAnniversary.getTime() - now;
  }

  const totalSeconds = Math.max(0, Math.floor(diff / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return { days, hours, minutes, seconds, isAnniversaryMode };
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  project,
  projectCount,
  canEdit,
  authToken,
  musicPlaying,
  onToggleMusic,
  onOpenSongTrimmer,
  onOpenProjects,
  onOpenScanner,
  onOpenEditor,
  onProjectUpdated,
}) => {
  const [countdown, setCountdown] = useState<CountdownParts>(() =>
    computeCountdown(project.weddingDateISO)
  );
  const [copied, setCopied] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [uiBgError, setUiBgError] = useState(false);
  const [uploadingHero, setUploadingHero] = useState(false);
  const [heroUploadError, setHeroUploadError] = useState('');
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const heroPhotoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setImgError(false);
    setHeroUploadError('');
    setCountdown(computeCountdown(project.weddingDateISO));
    const timer = window.setInterval(() => {
      setCountdown(computeCountdown(project.weddingDateISO));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [project.weddingDateISO, project.slug, project.heroImageUrl]);

  const handleCopyShareLink = async () => {
    const url = `${window.location.origin}/?wedding=${encodeURIComponent(project.slug)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  };

  const uploadCroppedHeroPhoto = async (dataUrl: string, mimeType: string) => {
    setHeroUploadError('');
    setUploadingHero(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const creatorKey = getCreatorKey(project.slug);
      if (creatorKey) {
        headers['x-creator-key'] = creatorKey;
      }
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch(
        `/api/projects/${encodeURIComponent(project.slug)}/hero-photo`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            imageBase64: dataUrl,
            mimeType: mimeType || 'image/jpeg',
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'फोटो अपलोड नहीं हो सकी।');
      }
      setImgError(false);
      setCropSrc(null);
      onProjectUpdated(data.project);
    } catch (err) {
      setHeroUploadError(
        err instanceof Error ? err.message : 'फोटो अपलोड करने में समस्या आई।'
      );
      throw err;
    } finally {
      setUploadingHero(false);
    }
  };

  const handleFrontCouplePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setHeroUploadError('');

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCropSrc(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const varPaksh =
    project.varPaksh && project.varPaksh.length > 0
      ? project.varPaksh
      : [{ relation: 'सुपुत्र', name: project.groomName }];
  const kanyaPaksh =
    project.kanyaPaksh && project.kanyaPaksh.length > 0
      ? project.kanyaPaksh
      : [{ relation: 'सुपुत्री', name: project.brideName }];

  const deriveSamastParivar = (members: FamilyMember[]): string => {
    return (
      members.find(
        (m) =>
          m.relation.includes('समस्त') ||
          m.name.includes('समस्त') ||
          m.relation.includes('दर्शनाभिलाषी')
      )?.name || ''
    );
  };

  const groomParentsLines = formatParentsLines(
    project.groomParentsText,
    varPaksh,
    'सुपुत्र'
  );
  const brideParentsLines = formatParentsLines(
    project.brideParentsText,
    kanyaPaksh,
    'सुपुत्री'
  );
  const groomFamilyLine =
    project.groomFamilyText?.trim() || deriveSamastParivar(varPaksh);
  const brideFamilyLine =
    project.brideFamilyText?.trim() || deriveSamastParivar(kanyaPaksh);

  return (
    <section
      id="home"
      className="relative overflow-hidden border-b border-[#D6B26C]/25 bg-gradient-to-b from-[#101E3A] via-[#0B152B] to-[#070E1D]"
    >
      {/* Matching Soft Botanical Backdrop Behind Patrika Card */}
      {!uiBgError && (
        <img
          src={USER_PATRIKA_UI_URL}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setUiBgError(true)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-25 blur-[2px]"
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#101E3A]/82 via-[#0B152B]/72 to-[#070E1D]/95"
      />

      {/* Subtle Floating Floral Petals on Outer Margins */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {FLOATING_PETALS.map((petal, idx) => (
          <svg
            key={idx}
            viewBox="0 0 20 20"
            style={{
              left: petal.left,
              width: petal.size,
              height: petal.size,
              animationDelay: petal.delay,
              animationDuration: petal.duration,
            }}
            className="absolute -top-6 animate-petal-drift opacity-0"
          >
            <path
              d="M10 1 C15 4, 18 11, 10 19 C2 11, 5 4, 10 1 Z"
              fill={petal.color}
            />
          </svg>
        ))}
      </div>

      {/* Studio Workspace Ribbon */}
      <div className="relative z-10 border-b border-[#D6B26C]/15 bg-[#0B152B]/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-4 px-6 py-2.5 text-xs text-[#E5D5BE]">
          <div className="flex flex-wrap items-center gap-2">
            <span>सक्रिय विवाह: {project.groomName} {project.coupleConnector || 'संग'} {project.brideName}</span>
            <span aria-hidden="true">·</span>
            <span>शेयर लिंक: /?wedding={project.slug}</span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onToggleMusic}
              className="inline-flex items-center gap-1.5 text-[#FBE6B2] hover:text-[#D6B26C] transition-colors whitespace-nowrap shrink-0"
            >
              {musicPlaying ? (
                <Volume2 className="h-3.5 w-3.5 text-[#D6B26C]" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span>
                {musicPlaying
                  ? project.weddingSong?.title
                    ? `बज रहा है: ${project.weddingSong.title}`
                    : 'संगीत चालू'
                  : 'संगीत बंद'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenSongTrimmer}
              className="inline-flex items-center gap-1.5 text-[#D6B26C] hover:text-[#FBE6B2] font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Scissors className="h-3.5 w-3.5" />
              <span>{project.weddingSong ? 'गीत बदलें / ट्रिम करें' : 'गीत जोड़ें / ट्रिम करें'}</span>
            </button>

            {canEdit && (
              <button
                type="button"
                onClick={() => onOpenEditor('patrika')}
                className="inline-flex items-center gap-1.5 rounded bg-[#D6B26C]/15 border border-[#D6B26C]/45 px-2.5 py-1 text-[#FBE6B2] hover:border-[#D6B26C] font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <Pencil className="h-3 w-3 text-[#D6B26C]" />
                <span>टेक्स्ट व फोटो एडिट करें</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex items-center gap-1.5 text-[#E5D5BE] hover:text-[#D6B26C] transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#D6B26C]" /> : <Share2 className="h-3.5 w-3.5" />}
              <span>{copied ? 'लिंक कॉपी हुआ' : 'शेयर लिंक'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenProjects}
              className="inline-flex items-center gap-1.5 text-[#D6B26C] hover:text-[#FBE6B2] font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <FolderKanban className="h-3.5 w-3.5" />
              <span>सभी प्रोजेक्ट्स ({projectCount})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Royal Shubh Vivah Patrika Card Canvas (User Floral & Peacock Stationery UI) */}
      <div className="relative z-10 mx-auto max-w-[1160px] px-3 sm:px-6 py-8 sm:py-12">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="relative overflow-hidden rounded-3xl border-2 border-[#B98A52] bg-gradient-to-b from-[#F8EBE1] via-[#EED6C6] to-[#E5CABE] text-[#3B0A10] shadow-2xl"
        >
          {/* 1. Top Canopy Band: Botanical Blossoms, Foliage & Gold Crest */}
          {!uiBgError && (
            <div className="pointer-events-none absolute top-0 inset-x-0 h-[310px] sm:h-[420px] lg:h-[520px] overflow-hidden">
              <img
                src={USER_PATRIKA_UI_URL}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                onError={() => setUiBgError(true)}
                className="h-full w-full object-cover object-top"
              />
              <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-b from-transparent to-[#F2DED0]" />
            </div>
          )}

          {/* 2. Middle Repeating Left & Right Botanical Rose/Leaf Side Strips */}
          {!uiBgError && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-[210px] sm:top-[280px] bottom-[210px] sm:bottom-[300px] left-0 w-16 sm:w-28 lg:w-36 overflow-hidden"
              >
                <img
                  src={USER_PATRIKA_UI_URL}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-left"
                />
                <div className="absolute inset-y-0 right-0 w-6 sm:w-10 bg-gradient-to-r from-transparent to-[#EED6C6]" />
                <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-[#F2DED0] to-transparent" />
                <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#EAD0C1] to-transparent" />
              </div>

              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-[210px] sm:top-[280px] bottom-[210px] sm:bottom-[300px] right-0 w-16 sm:w-28 lg:w-36 overflow-hidden"
              >
                <img
                  src={USER_PATRIKA_UI_URL}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-right"
                />
                <div className="absolute inset-y-0 left-0 w-6 sm:w-10 bg-gradient-to-l from-transparent to-[#EED6C6]" />
                <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-[#F2DED0] to-transparent" />
                <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#EAD0C1] to-transparent" />
              </div>
            </>
          )}

          {/* 3. Bottom Band: Royal Facing Peacocks, Gold Palace & Floral Garden */}
          {!uiBgError && (
            <div className="pointer-events-none absolute bottom-0 inset-x-0 h-[310px] sm:h-[430px] lg:h-[520px] overflow-hidden">
              <img
                src={USER_PATRIKA_UI_URL}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                onError={() => setUiBgError(true)}
                className="h-full w-full object-cover object-bottom"
              />
              <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-t from-transparent to-[#EAD0C1]" />
            </div>
          )}

          {/* Twin Hairline Gold Stationery Borders */}
          <div className="pointer-events-none absolute inset-3 sm:inset-5 z-10 rounded-2xl border border-[#B98A52]/65" />
          <div className="pointer-events-none absolute inset-4 sm:inset-6 z-10 rounded-xl border border-[#B98A52]/35" />

          {/* Main Patrika Body (Cleared nicely from top canopy, side roses, and bottom peacocks) */}
          <div className="relative z-20 px-9 sm:px-20 lg:px-28 pt-24 sm:pt-32 lg:pt-36 pb-48 sm:pb-64 lg:pb-72 space-y-8">
            {/* Ganesha Invocation nestled cleanly beneath top floral canopy & gold crest */}
            <div className="text-center space-y-2">
              <motion.p
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.1 }}
                className="font-display text-base sm:text-xl font-bold tracking-wider text-[#6E0F19]"
              >
                {project.invocationTop || '|| श्री गणेशाय नमः ||'}
              </motion.p>
              <div className="flex justify-center">
                <GaneshaEmblem className="h-12 w-12 sm:h-14 sm:w-14" />
              </div>
            </div>
            {/* Formal Hindi Lead + Shubh Vivah Ribbon */}
            <div className="text-center space-y-5 max-w-2xl mx-auto">
              <motion.p
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.15 }}
                className="text-sm sm:text-base font-medium leading-relaxed text-[#4E1018]"
              >
                {project.invitationLead}
              </motion.p>

              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.55, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="animate-headline-glow"
              >
                <PatrikaBannerRibbon title={project.patrikaTitle || 'शुभ विवाह'} />
              </motion.div>
            </div>

            {/* Centered Arched Couple Portrait + Floral Crown Wreath + Direct Crop/Upload */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, delay: 0.25 }}
              className="mx-auto max-w-lg space-y-3 pt-4"
            >
              <div className="relative mx-auto">
                <ArchFloralWreath />
                <div className="mx-auto overflow-hidden rounded-t-[160px] rounded-b-2xl border-4 border-[#C89232] bg-[#16274B] p-1.5 shadow-xl">
                <div className="relative aspect-[4/3] overflow-hidden rounded-t-[150px] rounded-b-xl bg-[#091326]">
                  {!imgError ? (
                    <img
                      src={project.heroImageUrl}
                      alt={`${project.groomName} और ${project.brideName} विवाह चित्र`}
                      referrerPolicy="no-referrer"
                      onError={() => setImgError(true)}
                      className="h-full w-full object-cover object-top animate-ken-burns"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center p-6 text-center">
                      <span className="font-display text-3xl text-[#FBE6B2]">
                        {project.groomName} {project.coupleConnector || 'संग'} {project.brideName}
                      </span>
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#101E3A]/65 via-transparent to-transparent" />

                  {canEdit && (
                    <>
                      <input
                        ref={heroPhotoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={handleFrontCouplePhotoChange}
                      />
                      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={uploadingHero}
                          onClick={() => heroPhotoInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/70 bg-[#101E3A]/90 px-3 py-1.5 text-xs font-medium text-[#FBE6B2] backdrop-blur-sm hover:bg-[#6E0F19] disabled:opacity-60 whitespace-nowrap"
                        >
                          {uploadingHero ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D6B26C]" />
                              <span>अपलोड हो रहा है...</span>
                            </>
                          ) : (
                            <>
                              <Camera className="h-3.5 w-3.5 text-[#D6B26C]" />
                              <span>फ्रंट फोटो बदलें</span>
                            </>
                          )}
                        </button>

                        {!imgError && project.heroImageUrl && (
                          <button
                            type="button"
                            disabled={uploadingHero}
                            onClick={() => setCropSrc(project.heroImageUrl)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#D6B26C]/70 bg-[#101E3A]/90 px-3 py-1.5 text-xs font-medium text-[#FBE6B2] backdrop-blur-sm hover:bg-[#6E0F19] disabled:opacity-60 whitespace-nowrap"
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5 text-[#D6B26C]" />
                            <span>क्रॉप / रीसाइज़</span>
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
                </div>
              </div>
              {heroUploadError && (
                <p className="text-center text-xs font-medium text-[#7B111E]" role="alert">
                  {heroUploadError}
                </p>
              )}
            </motion.div>

            {/* Couple Callout Directly Underneath Couple DP: वर/कन्या नाम -> माता-पिता -> समस्त परिवार */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.35 }}
              className="text-center space-y-5 pt-2"
            >
              <FloralDivider />

              <div className="flex flex-col md:flex-row items-center justify-center gap-6 md:gap-10">
                <div className="space-y-1.5 max-w-sm">
                  <div className="inline-block rounded-full bg-[#6E0F19] px-4 py-0.5 text-xs font-semibold text-[#FBE6B2]">
                    {project.groomLabel || 'वर (हमारे सुपुत्र)'}
                  </div>
                  <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#6E0F19] animate-headline-glow">
                    {project.groomName}
                  </h1>
                  {groomParentsLines.length > 0 && (
                    <div className="mx-auto space-y-0.5 text-xs sm:text-sm font-semibold leading-snug text-[#4E1018]">
                      {groomParentsLines.map((line, idx) => (
                        <p key={`gp-${idx}`}>{line}</p>
                      ))}
                    </div>
                  )}
                  {groomFamilyLine && (
                    <p className="mx-auto pt-0.5 text-xs sm:text-sm font-bold text-[#7B111E]">
                      {groomFamilyLine}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-center gap-3 shrink-0">
                  <CoupleRoseCluster />
                  <div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#C89232] bg-[#FCF5E3] font-display text-xl font-bold text-[#7B111E] shrink-0 shadow-sm">
                    {project.coupleConnector || 'संग'}
                  </div>
                  <CoupleRoseCluster flip />
                </div>

                <div className="space-y-1.5 max-w-sm">
                  <div className="inline-block rounded-full bg-[#6E0F19] px-4 py-0.5 text-xs font-semibold text-[#FBE6B2]">
                    {project.brideLabel || 'कन्या (सुपुत्री)'}
                  </div>
                  <div className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#6E0F19] animate-headline-glow">
                    {project.brideName}
                  </div>
                  {brideParentsLines.length > 0 && (
                    <div className="mx-auto space-y-0.5 text-xs sm:text-sm font-semibold leading-snug text-[#4E1018]">
                      {brideParentsLines.map((line, idx) => (
                        <p key={`bp-${idx}`}>{line}</p>
                      ))}
                    </div>
                  )}
                  {brideFamilyLine && (
                    <p className="mx-auto pt-0.5 text-xs sm:text-sm font-bold text-[#7B111E]">
                      {brideFamilyLine}
                    </p>
                  )}
                </div>
              </div>

              <p className="mx-auto max-w-2xl text-sm sm:text-base leading-relaxed text-[#4E1018] border-t border-[#C89232]/30 pt-4">
                {project.patrikaBlessingNote ||
                  'के साथ पावन बंधन में बंधने जा रहे हैं, जिसमें आपकी उपस्थिति और आशीर्वाद हमारे लिए अमूल्य होगा। कृपया इस मंगल अवसर पर पधारकर हमें अनुगृहीत करें।'}
              </p>

              <p className="font-display text-xl italic font-semibold text-[#7B111E]">
                {project.tagline}
              </p>
            </motion.div>

            {/* Bottom Vivah Samaroh Strip + Live Countdown */}
            <FloralDivider className="pt-2" />
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center pt-1">
              {/* Left Welcome Blessing */}
              <div className="lg:col-span-3 flex items-center justify-center lg:justify-start gap-3 text-center lg:text-left">
                <KalashMotif className="h-14 w-14 shrink-0" />
                <p className="text-xs sm:text-sm font-medium leading-relaxed text-[#4E1018]">
                  {project.welcomeLeftNote ||
                    'शुभ विवाह के इस पावन अवसर पर आप सभी का हार्दिक स्वागत एवं अभिनंदन है।'}
                </p>
              </div>

              {/* Center Vivah Samaroh Box */}
              <div className="lg:col-span-6 rounded-2xl border-2 border-[#C89232] bg-[#FFF8E9] p-5 text-center space-y-4">
                <div className="inline-block rounded-full bg-[#6E0F19] px-6 py-1 text-sm font-bold text-[#FBE6B2]">
                  विवाह समारोह
                </div>

                <div className="space-y-2 text-sm text-[#3B0A10]">
                  <div className="flex items-center justify-center gap-2 font-semibold">
                    <Calendar className="h-4 w-4 text-[#7B111E] shrink-0" />
                    <span>
                      दिनांक : {project.weddingDateDisplay}
                      {project.weddingDay ? ` (${project.weddingDay})` : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-center gap-2 font-medium">
                    <Clock className="h-4 w-4 text-[#7B111E] shrink-0" />
                    <span>समय : {project.weddingTimeDisplay || 'शाम 07:00 बजे से'}</span>
                  </div>
                  <div className="flex items-center justify-center gap-2 font-medium">
                    <MapPin className="h-4 w-4 text-[#7B111E] shrink-0" />
                    <span>
                      स्थान : {project.venueName}
                      {project.venueCity ? `, ${project.venueCity}` : ''}
                    </span>
                  </div>
                </div>

                {/* Live Hindi Countdown */}
                <div className="border-t border-[#C89232]/30 pt-3">
                  <p className="text-xs font-semibold text-[#7B111E] mb-2">
                    {countdown.isAnniversaryMode
                      ? 'प्रथम वर्षगांठ काउंटडाउन'
                      : 'शुभ विवाह में शेष समय'}
                  </p>
                  <div className="grid grid-cols-4 gap-2 max-w-sm mx-auto">
                    {[
                      { label: 'दिन', value: countdown.days },
                      { label: 'घंटे', value: countdown.hours },
                      { label: 'मिनट', value: countdown.minutes },
                      { label: 'सेकंड', value: countdown.seconds },
                    ].map((unit) => (
                      <div
                        key={unit.label}
                        className="rounded-lg border border-[#C89232]/45 bg-[#6E0F19] px-2 py-2 text-center"
                      >
                        <div className="font-display text-xl sm:text-2xl font-bold text-[#FBE6B2] tabular-nums">
                          {String(unit.value).padStart(2, '0')}
                        </div>
                        <div className="text-[11px] text-[#E5D5BE]">{unit.label}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right Closing Blessing */}
              <div className="lg:col-span-3 flex items-center justify-center lg:justify-end gap-3 text-center lg:text-right">
                <p className="text-xs sm:text-sm font-medium leading-relaxed text-[#4E1018]">
                  {project.welcomeRightNote || 'आपका आगमन ही हमारे लिए शुभ होगा।'}
                </p>
                <KalashMotif className="h-14 w-14 shrink-0" />
              </div>
            </div>

            {/* Bottom Sadar Amantran + Action Buttons */}
            <div className="flex flex-col items-center gap-5 pt-2 text-center">
              <div className="rounded-full border border-[#C89232] bg-[#6E0F19] px-7 py-1.5">
                <span className="font-display text-base sm:text-lg font-bold tracking-wider text-[#FBE6B2]">
                  {project.closingSignText || '|| सादर आमंत्रण ||'}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <a
                  href="#rsvp"
                  className="rounded-lg bg-[#6E0F19] px-6 py-3 text-sm font-semibold text-[#FBE6B2] hover:bg-[#881421] transition-colors whitespace-nowrap shrink-0"
                >
                  उपस्थिति दर्ज करें (RSVP)
                </a>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => onOpenEditor('patrika')}
                    className="inline-flex items-center gap-2 rounded-lg border-2 border-[#6E0F19] bg-[#FFF8E9] px-5 py-2.5 text-sm font-semibold text-[#6E0F19] hover:bg-[#F5E7C6] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Pencil className="h-4 w-4 text-[#7B111E]" />
                    <span>हर टेक्स्ट व फोटो एडिट करें</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenScanner}
                  className="rounded-lg border-2 border-[#6E0F19]/40 bg-[#FFF8E9] px-5 py-2.5 text-sm font-semibold text-[#6E0F19] hover:border-[#6E0F19] transition-colors whitespace-nowrap shrink-0"
                >
                  AI से कार्ड स्कैन करें
                </button>
                <button
                  type="button"
                  onClick={onOpenSongTrimmer}
                  className="inline-flex items-center gap-2 rounded-lg border-2 border-[#C89232] bg-[#FFF8E9] px-5 py-2.5 text-sm font-semibold text-[#6E0F19] hover:bg-[#F5E7C6] transition-colors whitespace-nowrap shrink-0"
                >
                  <Scissors className="h-4 w-4 text-[#7B111E]" />
                  <span>मनपसंद गीत जोड़ें / ट्रिम करें</span>
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </div>

      <PhotoCropResizeModal
        open={Boolean(cropSrc)}
        imageSrc={cropSrc || ''}
        title="फ्रंट फोटो क्रॉप व रिसाइज़ करें"
        subtitle="लड़का-लड़की की फोटो को खींचकर, ज़ूम और रिसाइज़ करके मेहराब फ्रेम में सही सेट करें।"
        defaultAspect="4:3"
        showArchMask={true}
        confirmLabel="क्रॉप व सेव करें"
        onCancel={() => setCropSrc(null)}
        onConfirm={uploadCroppedHeroPhoto}
      />
    </section>
  );
};

