import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ContactRound,
  Copy,
  Crown,
  Download,
  FileArchive,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  QrCode,
  Share2,
  SlidersHorizontal,
  UserPlus,
} from 'lucide-react';
import type { WeddingProject } from '../types/wedding.ts';
import type { CustomerSupportConfig } from '../types/admin.ts';
import type { ProjectDownloadAccess } from '../types/studio.ts';
import { downloadDigitalInvite } from '../utils/inviteDownload.ts';
import { buildSafeSupportLinks } from '../utils/supportLinks.ts';
import {
  buildWeddingShareUrl,
  downloadQrShareCard,
  generateQrDataUrl,
} from '../utils/qrCode.ts';
import {
  collectWeddingPhotos,
  downloadAllPhotosZip,
  downloadContactCardPng,
  downloadContactVCard,
  downloadFullAlbumPdf,
  downloadSocialMediaPack,
  type SocialFormatOptions,
} from '../utils/weddingDownloads.ts';

interface DownloadsSectionProps {
  project: WeddingProject;
  support?: CustomerSupportConfig;
  studioName?: string;
  showPatrikaDownload?: boolean;
  adminToken?: string | null;
  studioToken?: string | null;
  onOpenUpgrade?: () => void;
}

type ActiveTaskKey =
  | 'pdf'
  | 'zip'
  | 'social'
  | 'contactPng'
  | 'patrika'
  | 'qr'
  | null;

type DownloadTrackType =
  | 'pdf'
  | 'zip'
  | 'social'
  | 'patrika'
  | 'contact_png'
  | 'vcard'
  | 'qr';

export const DownloadsSection: React.FC<DownloadsSectionProps> = ({
  project,
  support,
  studioName,
  showPatrikaDownload = true,
  adminToken,
  studioToken,
  onOpenUpgrade,
}) => {
  const photos = useMemo(() => collectWeddingPhotos(project), [project]);
  const safeSupport = useMemo(() => buildSafeSupportLinks(support), [support]);
  const resolvedStudio = studioName || project.studioName || 'RK Studio';
  const connector = project.coupleConnector || 'संग';
  const whatsappDisplay = `+${safeSupport.whatsappDisplay}`;
  const shareUrl = useMemo(
    () => buildWeddingShareUrl(project.slug),
    [project.slug]
  );

  const [access, setAccess] = useState<ProjectDownloadAccess | null>(null);
  const [qrPreviewUrl, setQrPreviewUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [formats, setFormats] = useState<SocialFormatOptions>({
    square: true,
    story: true,
    landscape: true,
    includeWatermark: true,
  });

  const [activeTask, setActiveTask] = useState<ActiveTaskKey>(null);
  const [progress, setProgress] = useState<{ percent: number; label: string }>({
    percent: 0,
    label: '',
  });
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Fetch server-authoritative download access policy (keeps unowned demos free, gates studio projects on subscription)
  useEffect(() => {
    let cancelled = false;
    const headers: Record<string, string> = {};
    const token = adminToken || studioToken;
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    fetch(`/api/projects/${encodeURIComponent(project.slug)}/download-access`, {
      headers,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.access) {
          setAccess(data.access as ProjectDownloadAccess);
        } else if (!cancelled && data?.slug && data?.allowed) {
          setAccess(data as ProjectDownloadAccess);
        }
      })
      .catch(() => {
        // Keep permissive default only for unowned demo offline fallback
      });

    return () => {
      cancelled = true;
    };
  }, [project.slug, adminToken, studioToken]);

  // Generate crisp live QR code preview for this wedding's shareable URL
  useEffect(() => {
    let cancelled = false;
    generateQrDataUrl(shareUrl, {
      dark: '#070E1D',
      light: '#FFFFFF',
      width: 260,
    })
      .then((url) => {
        if (!cancelled) setQrPreviewUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrPreviewUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [shareUrl]);

  // Sync default selected photos (first 4 featured images) whenever project photos change
  useEffect(() => {
    setSelectedIds((prev) => {
      const validIds = new Set(photos.map((p) => p.id));
      const kept = prev.filter((id) => validIds.has(id));
      if (kept.length > 0) return kept;
      return photos.slice(0, Math.min(4, photos.length)).map((p) => p.id);
    });
  }, [photos]);

  const trackDownload = useCallback(
    async (type: DownloadTrackType) => {
      try {
        await fetch(
          `/api/projects/${encodeURIComponent(project.slug)}/track-download`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type }),
          }
        );
      } catch {
        // Non-blocking analytics counter
      }
    },
    [project.slug]
  );

  const selectedPhotos = useMemo(
    () => photos.filter((p) => selectedIds.includes(p.id)),
    [photos, selectedIds]
  );

  const activeFormatCount =
    (formats.square ? 1 : 0) +
    (formats.story ? 1 : 0) +
    (formats.landscape ? 1 : 0);

  const estimatedSocialFiles =
    selectedPhotos.length * Math.max(activeFormatCount, 1);

  const pdfLocked = Boolean(access?.premiumLocked?.pdf);
  const zipLocked = Boolean(access?.premiumLocked?.zip);
  const socialLocked = Boolean(access?.premiumLocked?.social);
  const patrikaLocked = Boolean(access?.premiumLocked?.patrika);
  const qrCardLocked = Boolean(access?.premiumLocked?.advancedQr);
  const anyPremiumLocked =
    pdfLocked || zipLocked || socialLocked || patrikaLocked || qrCardLocked;

  const promptUpgrade = (featureLabel: string) => {
    setStatusMessage({
      type: 'error',
      text: `${featureLabel} के लिए सक्रिय प्रीमियम सब्सक्रिप्शन (₹700 / 7 दिन या ₹1,500 / 30 दिन) आवश्यक है। आपका पूरा डेटा सुरक्षित है।`,
    });
    if (onOpenUpgrade) {
      onOpenUpgrade();
    }
  };

  const togglePhotoSelection = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    setSelectedIds(photos.map((p) => p.id));
  };

  const handleClearSelection = () => {
    setSelectedIds([]);
  };

  const runTask = async (
    key: Exclude<ActiveTaskKey, null>,
    fn: () => Promise<string>
  ) => {
    if (activeTask) return;
    setActiveTask(key);
    setStatusMessage(null);
    setProgress({ percent: 4, label: 'तैयारी चल रही है...' });
    try {
      const msg = await fn();
      setStatusMessage({ type: 'success', text: msg });
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'डाउनलोड तैयार करने में समस्या आई। कृपया पुनः प्रयास करें।',
      });
    } finally {
      window.setTimeout(() => {
        setActiveTask(null);
        setProgress({ percent: 0, label: '' });
      }, 450);
    }
  };

  const handleDownloadPdf = () => {
    if (pdfLocked) {
      promptUpgrade('Full Album PDF');
      return;
    }
    void runTask('pdf', async () => {
      await downloadFullAlbumPdf(project, support, (percent, label) => {
        setProgress({ percent, label });
      });
      void trackDownload('pdf');
      return `संपूर्ण वेडिंग एल्बम PDF (${photos.length + 2} पेज) डाउनलोड हो गया।`;
    });
  };

  const handleDownloadZip = () => {
    if (zipLocked) {
      promptUpgrade('High-Resolution ZIP');
      return;
    }
    void runTask('zip', async () => {
      const res = await downloadAllPhotosZip(
        project,
        support,
        (percent, label) => {
          setProgress({ percent, label });
        }
      );
      void trackDownload('zip');
      return `${res.count} हाई-रेज़ोल्यूशन फ़ोटो वाली ZIP फ़ाइल डाउनलोड हो गई।`;
    });
  };

  const handleDownloadSocialPack = () => {
    if (socialLocked) {
      promptUpgrade('सोशल मीडिया पैक');
      return;
    }
    if (selectedPhotos.length === 0) {
      setSelectorOpen(true);
      setStatusMessage({
        type: 'error',
        text: 'सोशल मीडिया पैक के लिए कृपया कम से कम 1 फ़ोटो चुनें।',
      });
      return;
    }
    void runTask('social', async () => {
      const res = await downloadSocialMediaPack(
        project,
        selectedPhotos,
        formats,
        (percent, label) => {
          setProgress({ percent, label });
        }
      );
      void trackDownload('social');
      return `सोशल मीडिया पैक (${res.filesCount} रीसाइज़्ड इमेज) डाउनलोड हो गया।`;
    });
  };

  const handleDownloadContactPng = () =>
    void runTask('contactPng', async () => {
      setProgress({ percent: 45, label: 'कॉन्टैक्ट कार्ड इमेज बन रही है...' });
      await downloadContactCardPng(project, support);
      setProgress({ percent: 100, label: 'पूर्ण हुआ!' });
      void trackDownload('contact_png');
      return 'कॉन्टैक्ट कार्ड (PNG) डाउनलोड हो गया।';
    });

  const handleDownloadVCard = () => {
    downloadContactVCard(project, support);
    void trackDownload('vcard');
    setStatusMessage({
      type: 'success',
      text: 'कॉन्टैक्ट फ़ाइल (.vcf) डाउनलोड हो गई — फ़ोन कॉन्टैक्ट्स में सेव करें।',
    });
  };

  const handleDownloadPatrika = () => {
    if (patrikaLocked) {
      promptUpgrade('डिजिटल पत्रिका (HD PNG)');
      return;
    }
    void runTask('patrika', async () => {
      setProgress({
        percent: 45,
        label: 'डिजिटल शुभ विवाह पत्रिका तैयार हो रही है...',
      });
      await downloadDigitalInvite(project);
      setProgress({ percent: 100, label: 'पूर्ण हुआ!' });
      void trackDownload('patrika');
      return 'शुभ विवाह डिजिटल पत्रिका (HD PNG) डाउनलोड हो गई।';
    });
  };

  const handleDownloadQrCard = () => {
    if (qrCardLocked) {
      promptUpgrade('रॉयल QR शेयर कार्ड (PNG)');
      return;
    }
    void runTask('qr', async () => {
      setProgress({ percent: 45, label: 'रॉयल QR शेयर कार्ड बन रहा है...' });
      await downloadQrShareCard(project, support);
      setProgress({ percent: 100, label: 'पूर्ण हुआ!' });
      void trackDownload('qr');
      return 'रॉयल वेडिंग QR शेयर कार्ड (PNG) डाउनलोड हो गया।';
    });
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setStatusMessage({
        type: 'success',
        text: 'वेडिंग वेबसाइट लिंक कॉपी हो गया — WhatsApp पर शेयर करें।',
      });
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'लिंक कॉपी नहीं हो सका, कृपया ऊपर से चुनकर कॉपी करें।',
      });
    }
  };

  const busy = activeTask !== null;

  return (
    <section
      id="downloads"
      className="border-t border-[#D6B26C]/20 bg-[#0B152B] py-20"
    >
      <div className="mx-auto max-w-[1380px] px-6 space-y-10">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <motion.p
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.45 }}
              className="text-xs font-medium tracking-wide text-[#D6B26C]"
            >
              04. डाउनलोड सेंटर · Wedding Downloads, Contact Card &amp; QR Share
            </motion.p>
            <motion.h2
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{
                duration: 0.55,
                delay: 0.08,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-[#FBE6B2] animate-headline-glow"
              style={{ textWrap: 'balance' }}
            >
              एल्बम, फ़ोटो, QR और पत्रिका डाउनलोड करें
            </motion.h2>
            <p className="text-sm sm:text-base leading-relaxed text-[#DCE2EE]/85">
              पूर्ण PDF वेडिंग एल्बम, हाई-रेज़ोल्यूशन ZIP फ़ोटो संग्रह, सोशल मीडिया पैक, QR कोड कार्ड, डिजिटल पत्रिका और कॉन्टैक्ट कार्ड एक क्लिक में सेव करें।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[#DCE2EE] border border-[#D6B26C]/25 bg-[#101E3A] rounded-xl px-4 py-3 self-start md:self-auto shrink-0">
            <div className="flex items-center gap-2">
              <ImageIcon className="h-4 w-4 text-[#D6B26C]" />
              <span className="tabular-nums font-semibold text-[#FBE6B2]">
                {photos.length} फ़ोटो उपलब्ध
              </span>
            </div>
            <span
              className="h-3.5 w-px bg-[#D6B26C]/30"
              aria-hidden="true"
            />
            {anyPremiumLocked ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
                <Crown className="h-3.5 w-3.5" />
                प्रीमियम प्लान आवश्यक
              </span>
            ) : (
              <span className="text-[#9EB0CE]">
                {access?.isOwnedByStudio
                  ? 'प्रीमियम सक्रिय · सभी डाउनलोड खुले'
                  : 'मुफ़्त · बिना लॉगिन'}
              </span>
            )}
          </div>
        </div>

        {/* Subscription Gate Banner (only for studio-owned projects without active premium) */}
        {anyPremiumLocked && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-[#D6B26C]/45 bg-[#101E3A] px-6 py-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#D6B26C]/40 bg-[#16274B] text-[#D6B26C]">
                <Lock className="h-4 w-4" />
              </div>
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-[#FBE6B2]">
                  प्रीमियम डाउनलोड अस्थायी रूप से लॉक हैं — आपका सभी डेटा 100% सुरक्षित है
                </p>
                <p className="text-xs text-[#9EB0CE]">
                  {access?.ownerStudioName ? `${access.ownerStudioName} का ` : ''}
                  {access?.subscriptionStatus === 'expired'
                    ? 'सब्सक्रिप्शन समाप्त हो गया है।'
                    : 'वर्तमान में फ्री प्लान सक्रिय है।'}{' '}
                  PDF एल्बम, हाई-रेज़ ZIP, सोशल पैक और QR कार्ड अनलॉक करने के लिए ₹700 (7 दिन) या ₹1,500 (30 दिन) प्लान चुनें। कॉन्टैक्ट कार्ड हमेशा मुफ़्त है।
                </p>
              </div>
            </div>
            {onOpenUpgrade && (
              <button
                type="button"
                onClick={onOpenUpgrade}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#D6B26C] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#070E1D] hover:bg-[#E5C787] transition-colors whitespace-nowrap shrink-0"
              >
                <Crown className="h-4 w-4" />
                <span>Upgrade (₹700 / 7 दिन)</span>
              </button>
            )}
          </div>
        )}

        {/* Live Status / Feedback Notice */}
        {statusMessage && (
          <div
            role="status"
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs sm:text-sm ${
              statusMessage.type === 'success'
                ? 'border-emerald-500/40 bg-emerald-950/45 text-emerald-200'
                : 'border-amber-500/45 bg-amber-950/45 text-amber-200'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {statusMessage.type === 'success' ? (
                <Check className="h-4 w-4 shrink-0" />
              ) : (
                <Lock className="h-4 w-4 shrink-0" />
              )}
              {statusMessage.text}
            </span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="text-xs underline underline-offset-4 opacity-80 hover:opacity-100 shrink-0"
            >
              बंद करें
            </button>
          </div>
        )}

        {/* Primary 3 Download Option Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {/* Option 1: Full Album as PDF */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#D6B26C]/30 bg-[#101E3A] p-7 space-y-6 hover:border-[#D6B26C]/65 transition-colors">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D6B26C]/45 bg-[#16274B] text-[#D6B26C]">
                  <BookOpen className="h-5 w-5" />
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[#D6B26C] tabular-nums">
                  {pdfLocked && <Lock className="h-3.5 w-3.5 text-amber-300" />}
                  A4 PDF · {photos.length + 2} पेज
                </span>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#D6B26C]">
                  Full Album as PDF
                </p>
                <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#FBE6B2]">
                  संपूर्ण वेडिंग एल्बम
                </h3>
                <p className="text-sm leading-relaxed text-[#9EB0CE]">
                  प्रिंट-रेडी लैंडस्केप फ़ोटोबुक PDF — रॉयल कवर पेज, माता-पिता के नाम, सभी चयनित फ़ोटो स्प्रेड्स और स्टूडियो संपर्क पेज के साथ।
                </p>
              </div>

              <ul className="space-y-1.5 pt-1 text-xs text-[#DCE2EE]/85 border-t border-[#D6B26C]/15">
                <li className="flex items-center gap-2 pt-3">
                  <Check className="h-3.5 w-3.5 text-[#D6B26C] shrink-0" />
                  <span>कवर + {photos.length} फ़ोटो पेज + धन्यवाद पेज</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-[#D6B26C] shrink-0" />
                  <span>स्पष्ट हिंदी देवनागरी और हाई-क्वालिटी फ़्रेम</span>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              {activeTask === 'pdf' && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#DCE2EE]">
                    <span className="truncate">{progress.label}</span>
                    <span className="tabular-nums">{progress.percent}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#070E1D]">
                    <div
                      className="h-full bg-[#D6B26C] transition-all duration-200"
                      style={{ width: `${progress.percent}%` }}
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={handleDownloadPdf}
                className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D6B26C] ${
                  pdfLocked
                    ? 'border border-[#D6B26C]/55 bg-[#16274B] text-[#FBE6B2] hover:bg-[#1B3466]'
                    : 'bg-[#D6B26C] text-[#070E1D] hover:bg-[#E5C787]'
                }`}
              >
                {activeTask === 'pdf' ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    <span>PDF तैयार हो रहा है...</span>
                  </>
                ) : pdfLocked ? (
                  <>
                    <Crown className="h-4 w-4 text-[#D6B26C] shrink-0" />
                    <span>Upgrade to Premium (₹700 / 7 दिन)</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4 shrink-0" />
                    <span>Full Album PDF डाउनलोड</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Option 2: All Photos as High-Resolution ZIP */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#D6B26C]/30 bg-[#101E3A] p-7 space-y-6 hover:border-[#D6B26C]/65 transition-colors">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D6B26C]/45 bg-[#16274B] text-[#D6B26C]">
                  <FileArchive className="h-5 w-5" />
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[#D6B26C] tabular-nums">
                  {zipLocked && <Lock className="h-3.5 w-3.5 text-amber-300" />}
                  HD ZIP · {photos.length} फ़ोटो
                </span>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#D6B26C]">
                  High-Resolution ZIP File
                </p>
                <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#FBE6B2]">
                  सभी फ़ोटो (HD ZIP)
                </h3>
                <p className="text-sm leading-relaxed text-[#9EB0CE]">
                  सभी मुख्य, गैलरी और कार्यक्रम की मूल हाई-रेज़ोल्यूशन तस्वीरें एक सुरक्षित, क्रमबद्ध ZIP फ़ाइल में डाउनलोड करें।
                </p>
              </div>

              <ul className="space-y-1.5 pt-1 text-xs text-[#DCE2EE]/85 border-t border-[#D6B26C]/15">
                <li className="flex items-center gap-2 pt-3">
                  <Check className="h-3.5 w-3.5 text-[#D6B26C] shrink-0" />
                  <span>बिना क्वालिटी कम किए ओरिजिनल रेज़ोल्यूशन</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-[#D6B26C] shrink-0" />
                  <span>Wedding-Details.txt जानकारी फ़ाइल सहित</span>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              {activeTask === 'zip' && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#DCE2EE]">
                    <span className="truncate">{progress.label}</span>
                    <span className="tabular-nums">{progress.percent}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#070E1D]">
                    <div
                      className="h-full bg-[#D6B26C] transition-all duration-200"
                      style={{ width: `${progress.percent}%` }}
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={busy || photos.length === 0}
                onClick={handleDownloadZip}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#D6B26C] bg-[#1B3466] px-5 py-3 text-sm font-semibold text-[#FBE6B2] hover:bg-[#22407A] disabled:opacity-60 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D6B26C]"
              >
                {activeTask === 'zip' ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#D6B26C] shrink-0" />
                    <span>ZIP पैक हो रहा है...</span>
                  </>
                ) : zipLocked ? (
                  <>
                    <Crown className="h-4 w-4 text-[#D6B26C] shrink-0" />
                    <span>Upgrade to Premium (₹700 / 7 दिन)</span>
                  </>
                ) : (
                  <>
                    <FileArchive className="h-4 w-4 text-[#D6B26C] shrink-0" />
                    <span>सभी फ़ोटो ZIP डाउनलोड</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Option 3: Social Media Pack (Resized Selected Images) */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#D6B26C]/30 bg-[#101E3A] p-7 space-y-6 hover:border-[#D6B26C]/65 transition-colors">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D6B26C]/45 bg-[#16274B] text-[#D6B26C]">
                  <Share2 className="h-5 w-5" />
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[#D6B26C] tabular-nums">
                  {socialLocked && (
                    <Lock className="h-3.5 w-3.5 text-amber-300" />
                  )}
                  {selectedPhotos.length} चयनित · {estimatedSocialFiles} फ़ाइल
                </span>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#D6B26C]">
                  Social Media Pack (Resized)
                </p>
                <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#FBE6B2]">
                  सोशल मीडिया पैक
                </h3>
                <p className="text-sm leading-relaxed text-[#9EB0CE]">
                  अपनी पसंदीदा तस्वीरें चुनें — Instagram Post (1:1), Story / WhatsApp Status (9:16) और Share (16:9) के लिए ऑटो-रीसाइज़्ड ZIP पाएं।
                </p>
              </div>

              <ul className="space-y-1.5 pt-1 text-xs text-[#DCE2EE]/85 border-t border-[#D6B26C]/15">
                <li className="flex items-center gap-2 pt-3">
                  <Check className="h-3.5 w-3.5 text-[#D6B26C] shrink-0" />
                  <span>1080×1080 · 1080×1920 · 1200×630</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-[#D6B26C] shrink-0" />
                  <span>पसंदीदा फ़ोटो व वॉटरमार्क चुनने का विकल्प</span>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              {activeTask === 'social' && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#DCE2EE]">
                    <span className="truncate">{progress.label}</span>
                    <span className="tabular-nums">{progress.percent}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#070E1D]">
                    <div
                      className="h-full bg-[#D6B26C] transition-all duration-200"
                      style={{ width: `${progress.percent}%` }}
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setSelectorOpen((o) => !o)}
                className="inline-flex w-full items-center justify-between gap-2 rounded-lg border border-[#D6B26C]/35 bg-[#0B152B] px-4 py-2 text-xs font-medium text-[#DCE2EE] hover:border-[#D6B26C] hover:text-[#FBE6B2] transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#D6B26C]" />
                  <span>
                    फ़ोटो और साइज़ चुनें ({selectedPhotos.length}/{photos.length})
                  </span>
                </span>
                {selectorOpen ? (
                  <ChevronUp className="h-3.5 w-3.5 text-[#D6B26C]" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-[#D6B26C]" />
                )}
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleDownloadSocialPack}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#D6B26C]/65 bg-[#0B152B] px-5 py-3 text-sm font-semibold text-[#FBE6B2] hover:border-[#D6B26C] hover:bg-[#16274B] disabled:opacity-60 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D6B26C]"
              >
                {activeTask === 'social' ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#D6B26C] shrink-0" />
                    <span>इमेज रीसाइज़ हो रही हैं...</span>
                  </>
                ) : socialLocked ? (
                  <>
                    <Crown className="h-4 w-4 text-[#D6B26C] shrink-0" />
                    <span>Upgrade to Premium (₹700 / 7 दिन)</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4 text-[#D6B26C] shrink-0" />
                    <span>सोशल मीडिया पैक डाउनलोड</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Collapsible Social Media Pack Selector Panel */}
        {selectorOpen && (
          <div className="rounded-2xl border border-[#D6B26C]/40 bg-[#101E3A] p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#D6B26C]/20 pb-4">
              <div>
                <h3 className="font-display text-2xl font-semibold text-[#FBE6B2]">
                  सोशल मीडिया पैक कस्टमाइज़ करें
                </h3>
                <p className="text-xs text-[#9EB0CE] mt-0.5">
                  जिन फ़ोटो को रीसाइज़ करना है उन पर क्लिक करें और मनचाहे फ़ॉर्मेट चुनें।
                </p>
              </div>
              <div className="flex items-center gap-2.5 text-xs">
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="rounded-lg border border-[#D6B26C]/40 bg-[#0B152B] px-3 py-1.5 font-medium text-[#FBE6B2] hover:border-[#D6B26C]"
                >
                  सभी चुनें ({photos.length})
                </button>
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="rounded-lg border border-[#D6B26C]/25 px-3 py-1.5 text-[#9EB0CE] hover:text-[#FBE6B2]"
                >
                  साफ़ करें
                </button>
              </div>
            </div>

            {/* Resize format options */}
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-2 rounded-lg border border-[#D6B26C]/30 bg-[#0B152B] px-3 py-2 cursor-pointer text-[#DCE2EE] hover:border-[#D6B26C]">
                <input
                  type="checkbox"
                  checked={formats.square}
                  onChange={(e) =>
                    setFormats((f) => ({ ...f, square: e.target.checked }))
                  }
                  className="accent-[#D6B26C]"
                />
                <span>Instagram Post (1080×1080)</span>
              </label>

              <label className="inline-flex items-center gap-2 rounded-lg border border-[#D6B26C]/30 bg-[#0B152B] px-3 py-2 cursor-pointer text-[#DCE2EE] hover:border-[#D6B26C]">
                <input
                  type="checkbox"
                  checked={formats.story}
                  onChange={(e) =>
                    setFormats((f) => ({ ...f, story: e.target.checked }))
                  }
                  className="accent-[#D6B26C]"
                />
                <span>Story / WhatsApp Status (1080×1920)</span>
              </label>

              <label className="inline-flex items-center gap-2 rounded-lg border border-[#D6B26C]/30 bg-[#0B152B] px-3 py-2 cursor-pointer text-[#DCE2EE] hover:border-[#D6B26C]">
                <input
                  type="checkbox"
                  checked={formats.landscape}
                  onChange={(e) =>
                    setFormats((f) => ({ ...f, landscape: e.target.checked }))
                  }
                  className="accent-[#D6B26C]"
                />
                <span>Share Landscape (1200×630)</span>
              </label>

              <label className="inline-flex items-center gap-2 rounded-lg border border-[#D6B26C]/30 bg-[#0B152B] px-3 py-2 cursor-pointer text-[#FBE6B2] hover:border-[#D6B26C]">
                <input
                  type="checkbox"
                  checked={formats.includeWatermark}
                  onChange={(e) =>
                    setFormats((f) => ({
                      ...f,
                      includeWatermark: e.target.checked,
                    }))
                  }
                  className="accent-[#D6B26C]"
                />
                <span>नाम व तारीख़ फ़्रेम जोड़ें</span>
              </label>
            </div>

            {/* Thumbnail Selection Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {photos.map((photo) => {
                const isSelected = selectedIds.includes(photo.id);
                return (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => togglePhotoSelection(photo.id)}
                    className={`group relative overflow-hidden rounded-xl border text-left transition-all ${
                      isSelected
                        ? 'border-[#D6B26C] ring-2 ring-[#D6B26C]/50'
                        : 'border-[#D6B26C]/20 opacity-75 hover:opacity-100 hover:border-[#D6B26C]/50'
                    }`}
                  >
                    <div className="aspect-square bg-[#070E1D] overflow-hidden">
                      <img
                        src={photo.imageUrl}
                        alt={photo.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    </div>
                    <span
                      className={`absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full border text-xs transition-colors ${
                        isSelected
                          ? 'border-[#D6B26C] bg-[#D6B26C] text-[#070E1D]'
                          : 'border-white/50 bg-black/45 text-transparent'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    <div className="bg-[#070E1D]/95 px-2.5 py-1.5">
                      <p className="truncate text-[11px] font-medium text-[#FBE6B2]">
                        {photo.title}
                      </p>
                      <p className="truncate text-[10px] text-[#9EB0CE]">
                        {photo.category}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#D6B26C]/15">
              <p className="text-xs text-[#DCE2EE] tabular-nums">
                चयनित:{' '}
                <strong className="text-[#FBE6B2]">
                  {selectedPhotos.length} फ़ोटो
                </strong>{' '}
                ×{' '}
                <strong className="text-[#FBE6B2]">
                  {Math.max(activeFormatCount, 1)} साइज़
                </strong>{' '}
                ={' '}
                <strong className="text-[#D6B26C]">
                  {estimatedSocialFiles} रीसाइज़्ड इमेज
                </strong>
              </p>
              <button
                type="button"
                disabled={busy || selectedPhotos.length === 0}
                onClick={handleDownloadSocialPack}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#D6B26C] px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#070E1D] hover:bg-[#E5C787] disabled:opacity-50 transition-colors"
              >
                {socialLocked ? (
                  <>
                    <Crown className="h-4 w-4" />
                    <span>Upgrade to Premium</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    <span>चयनित पैक डाउनलोड करें ({estimatedSocialFiles})</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Secondary Row: Contact Card (Free Always) + Preserved Digital Patrika Downloader */}
        <div
          className={`grid grid-cols-1 gap-6 items-stretch ${
            showPatrikaDownload ? 'xl:grid-cols-12' : ''
          }`}
        >
          {/* Modern Clean Contact Card (Couple Name, Date & Studio WhatsApp) */}
          <div
            className={`${
              showPatrikaDownload ? 'xl:col-span-7' : ''
            } flex flex-col justify-between rounded-2xl border border-[#D6B26C]/35 bg-[#101E3A] p-6 sm:p-7 space-y-5`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <ContactRound className="h-5 w-5 text-[#D6B26C]" />
                <div>
                  <p className="text-xs font-medium text-[#D6B26C]">
                    Wedding Contact Card · संपर्क कार्ड
                  </p>
                  <h3 className="font-display text-2xl font-semibold text-[#FBE6B2]">
                    क्लीन मॉडर्न कॉन्टैक्ट कार्ड डाउनलोड
                  </h3>
                </div>
              </div>
              <span className="text-xs text-[#9EB0CE]">
                PNG + .VCF (मुफ़्त · Phone Save)
              </span>
            </div>

            {/* Live Clean Modern Ivory & Royal Dark Blue Contact Card Preview */}
            <div className="overflow-hidden rounded-2xl border border-[#D6B26C]/60 bg-[#FBF6EE] text-[#0B152B] shadow-lg">
              <div className="grid grid-cols-1 sm:grid-cols-12">
                {/* Left dark accent strip */}
                <div className="sm:col-span-4 bg-gradient-to-b from-[#16274B] to-[#070E1D] p-5 flex flex-col items-center justify-center text-center gap-3 text-[#FBE6B2]">
                  <div className="h-16 w-16 overflow-hidden rounded-full border-2 border-[#D6B26C] bg-[#0B152B] shrink-0">
                    <img
                      src={project.heroImageUrl}
                      alt={`${project.groomName} ${connector} ${project.brideName}`}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <p className="font-display text-xl font-bold leading-tight text-[#FBE6B2]">
                      {resolvedStudio}
                    </p>
                    <p className="text-[10px] tracking-widest uppercase text-[#D6B26C]">
                      Contact Card
                    </p>
                  </div>
                </div>

                {/* Right clean modern details */}
                <div className="sm:col-span-8 p-5 sm:p-6 space-y-3.5">
                  <div className="border-b border-[#C89232]/30 pb-2.5">
                    <p className="text-[10px] font-bold tracking-widest uppercase text-[#1B3466]">
                      शुभ विवाह · Save The Date
                    </p>
                    <h4 className="font-display text-2xl sm:text-3xl font-bold text-[#0B152B] leading-tight mt-0.5">
                      {project.groomName}{' '}
                      <span className="text-[#8B6A2B] italic font-semibold">
                        {connector}
                      </span>{' '}
                      {project.brideName}
                    </h4>
                  </div>

                  <div className="space-y-2 text-xs sm:text-sm">
                    <div className="flex items-center gap-2.5 text-[#0B152B]">
                      <Calendar className="h-4 w-4 text-[#1B3466] shrink-0" />
                      <span className="font-semibold">
                        {project.weddingDateDisplay}
                        {project.weddingDay ? ` (${project.weddingDay})` : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 text-[#2C3E5E]">
                      <MapPin className="h-4 w-4 text-[#1B3466] shrink-0" />
                      <span className="truncate">
                        {project.venueName}
                        {project.venueCity ? `, ${project.venueCity}` : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 text-[#0B152B]">
                      <MessageCircle className="h-4 w-4 text-[#1B3466] shrink-0" />
                      <span className="text-xs text-[#4A5B78]">
                        Studio WhatsApp:
                      </span>
                      <a
                        href={safeSupport.whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold text-[#101E3A] hover:underline tabular-nums"
                      >
                        {whatsappDisplay}
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={handleDownloadContactPng}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#D6B26C] px-4 py-2.5 text-sm font-semibold text-[#070E1D] hover:bg-[#E5C787] disabled:opacity-60 transition-colors"
              >
                {activeTask === 'contactPng' ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    <span>कार्ड बन रहा है...</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4 shrink-0" />
                    <span>Contact Card (PNG)</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadVCard}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#D6B26C]/55 bg-[#0B152B] px-4 py-2.5 text-sm font-semibold text-[#FBE6B2] hover:border-[#D6B26C] hover:bg-[#16274B] transition-colors"
              >
                <UserPlus className="h-4 w-4 text-[#D6B26C] shrink-0" />
                <span>फ़ोन में सेव करें (.VCF)</span>
              </button>
            </div>
          </div>

          {/* Existing Preserved Downloader: Digital Wedding Invitation Patrika (HD PNG) */}
          {showPatrikaDownload && (
            <div className="xl:col-span-5 flex flex-col justify-between rounded-2xl border border-[#D6B26C]/35 bg-[#101E3A] p-6 sm:p-7 space-y-5">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D6B26C]/45 bg-[#16274B] text-[#D6B26C]">
                    <FileText className="h-5 w-5" />
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[#D6B26C]">
                    {patrikaLocked && (
                      <Lock className="h-3.5 w-3.5 text-amber-300" />
                    )}
                    HD PNG · 1200×1800
                  </span>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-[#D6B26C]">
                    Original Patrika Downloader
                  </p>
                  <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#FBE6B2]">
                    शुभ विवाह डिजिटल पत्रिका
                  </h3>
                  <p className="text-sm leading-relaxed text-[#9EB0CE]">
                    आपका मौजूदा फ़्लोरल निमंत्रण पत्रिका डाउनलोडर — ऊपर युगल फ़ोटो, वर-वधू व माता-पिता (पिता ऊपर, माता नीचे) के नाम, तारीख़, स्थान और कार्यक्रम सूची सहित।
                  </p>
                </div>

                <div className="rounded-xl border border-[#D6B26C]/20 bg-[#0B152B] p-4 space-y-2 text-xs text-[#DCE2EE]/85">
                  <div className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#D6B26C] shrink-0" />
                    <span>WhatsApp व प्रिंट के लिए तैयार HD निमंत्रण कार्ड</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#D6B26C] shrink-0" />
                    <span>फ्रंट पेज वाला आर्च युगल फ़ोटो स्वतः जुड़ा हुआ</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#D6B26C] shrink-0" />
                    <span>RSVP सेक्शन में भी पुराना डाउनलोड बटन सुरक्षित है</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleDownloadPatrika}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#D6B26C] bg-[#1B3466] px-5 py-3 text-sm font-semibold text-[#FBE6B2] hover:bg-[#22407A] disabled:opacity-60 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D6B26C]"
              >
                {activeTask === 'patrika' ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#D6B26C] shrink-0" />
                    <span>पत्रिका तैयार हो रही है...</span>
                  </>
                ) : patrikaLocked ? (
                  <>
                    <Crown className="h-4 w-4 text-[#D6B26C] shrink-0" />
                    <span>Upgrade to Premium</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4 text-[#D6B26C] shrink-0" />
                    <span>पत्रिका डाउनलोड करें (HD PNG)</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Live QR Code Sharing Card */}
        <div className="rounded-2xl border border-[#D6B26C]/35 bg-[#101E3A] p-6 sm:p-7">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
              <div className="flex h-32 w-32 shrink-0 items-center justify-center rounded-2xl border-2 border-[#D6B26C] bg-white p-2 shadow-md">
                {qrPreviewUrl ? (
                  <img
                    src={qrPreviewUrl}
                    alt={`${project.groomName} ${connector} ${project.brideName} QR Code`}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <QrCode className="h-12 w-12 text-[#0B152B]" />
                )}
              </div>

              <div className="space-y-2 max-w-xl">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#D6B26C]">
                  <QrCode className="h-3.5 w-3.5" />
                  LIVE QR CODE SHARING · निमंत्रण व एल्बम प्रिंट के लिए
                </p>
                <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#FBE6B2]">
                  वेबसाइट लिंक और रॉयल QR कोड कार्ड
                </h3>
                <p className="text-xs sm:text-sm leading-relaxed text-[#9EB0CE]">
                  फ़ोन कैमरे से स्कैन करके कोई भी मेहमान सीधे यह डिजिटल विवाह एल्बम खोल सकता है। शादी कार्ड, एल्बम कवर या रिसेप्शन स्टैंडी पर प्रिंट करें।
                </p>
                <p className="truncate rounded-lg border border-[#D6B26C]/20 bg-[#070E1D] px-3 py-1.5 font-mono text-[11px] text-[#DCE2EE] max-w-md mx-auto sm:mx-0">
                  {shareUrl}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row md:flex-col gap-2.5 w-full md:w-64 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyShareLink()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#D6B26C]/50 bg-[#0B152B] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#FBE6B2] hover:border-[#D6B26C] hover:bg-[#16274B] transition-colors"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                    <span>लिंक कॉपी हुआ!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-[#D6B26C] shrink-0" />
                    <span>वेबसाइट लिंक कॉपी करें</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleDownloadQrCard}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#D6B26C] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#070E1D] hover:bg-[#E5C787] disabled:opacity-60 transition-colors"
              >
                {activeTask === 'qr' ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    <span>QR कार्ड बन रहा है...</span>
                  </>
                ) : qrCardLocked ? (
                  <>
                    <Crown className="h-4 w-4 shrink-0" />
                    <span>Upgrade QR कार्ड (₹700)</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4 shrink-0" />
                    <span>Royal QR कार्ड (PNG)</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
