import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { DEFAULT_WEDDING_IMAGES } from '../data/defaultWeddings.ts';
import type { ExtractedCardDraft, WeddingProject } from '../types/wedding.ts';
import {
  getCreatorKey,
  isProjectEditable,
  saveCreatorKey,
} from '../utils/creatorStorage.ts';
import { PhotoCropResizeModal } from './PhotoCropResizeModal.tsx';
import type { EditorTab } from './ProjectEditorModal.tsx';

export interface ProjectSummary {
  slug: string;
  studioName: string;
  groomName: string;
  brideName: string;
  weddingDateDisplay: string;
  venueName: string;
  venueCity: string;
  planTier: 'Studio Starter' | 'Cinematic Pro';
  rsvpCount: number;
  totalGuests: number;
  heroImageUrl: string;
  createdAt: string;
}

interface StudioPlatformModalProps {
  open: boolean;
  initialTab: 'scanner' | 'projects' | 'guests';
  activeProject: WeddingProject;
  projects: ProjectSummary[];
  authToken?: string | null;
  onClose: () => void;
  onSelectProject: (slug: string) => void;
  onProjectCreated: (project: WeddingProject) => void;
  onProjectUpdated: (project: WeddingProject) => void;
  onOpenSongTrimmer: () => void;
  onOpenEditor: (tab?: EditorTab) => void;
}

export const StudioPlatformModal: React.FC<StudioPlatformModalProps> = ({
  open,
  initialTab,
  activeProject,
  projects,
  authToken,
  onClose,
  onSelectProject,
  onProjectCreated,
  onProjectUpdated,
  onOpenSongTrimmer,
  onOpenEditor,
}) => {
  const [tab, setTab] = useState<'scanner' | 'projects' | 'guests'>(initialTab);
  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');
  const [uploadedMime, setUploadedMime] = useState<string>('image/png');
  const [usedSampleCard, setUsedSampleCard] = useState(false);
  const [draftHeroPhotoUrl, setDraftHeroPhotoUrl] = useState<string>('');
  const [draftHeroPhotoMime, setDraftHeroPhotoMime] = useState<string>('image/jpeg');
  const [draftBridePhotoUrl, setDraftBridePhotoUrl] = useState<string>('');
  const [draftBridePhotoMime, setDraftBridePhotoMime] = useState<string>('image/jpeg');
  const [cropDraftTarget, setCropDraftTarget] = useState<{
    target: 'hero' | 'bride';
    src: string;
  } | null>(null);
  const [uploadingActiveBride, setUploadingActiveBride] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [scanError, setScanError] = useState('');
  const [draft, setDraft] = useState<ExtractedCardDraft | null>(null);
  const [planTier, setPlanTier] = useState<'Studio Starter' | 'Cinematic Pro'>('Cinematic Pro');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [checkoutDone, setCheckoutDone] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const draftHeroInputRef = useRef<HTMLInputElement | null>(null);
  const draftBrideInputRef = useRef<HTMLInputElement | null>(null);
  const activeBrideInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setScanError('');
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleFileSelected = (file: File) => {
    setScanError('');
    setDraft(null);
    setUsedSampleCard(false);
    setUploadedMime(file.type || 'image/jpeg');

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPreviewDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyzeCard = async (useSample: boolean) => {
    setScanError('');
    setAnalyzing(true);
    try {
      const payload = useSample
        ? { useSampleCard: true }
        : { imageBase64: previewDataUrl, mimeType: uploadedMime };

      const res = await fetch('/api/analyze-card', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not extract details from the card.');
      }
      if (useSample) {
        setPreviewDataUrl(DEFAULT_WEDDING_IMAGES.sampleCard);
        setUsedSampleCard(true);
      }
      const rawDraft = (data.draft ?? {}) as Partial<ExtractedCardDraft>;
      setDraft({
        studioName: rawDraft.studioName || 'RK Studio',
        invocationTop: rawDraft.invocationTop || '|| श्री गणेशाय नमः ||',
        groomName: rawDraft.groomName || '',
        brideName: rawDraft.brideName || '',
        groomParentsText: rawDraft.groomParentsText || '',
        brideParentsText: rawDraft.brideParentsText || '',
        groomFamilyText: rawDraft.groomFamilyText || '',
        brideFamilyText: rawDraft.brideFamilyText || '',
        invitationLead: rawDraft.invitationLead || '',
        tagline: rawDraft.tagline || '',
        weddingDateISO: rawDraft.weddingDateISO || '2026-12-02T19:00:00',
        weddingDateDisplay: rawDraft.weddingDateDisplay || '',
        weddingDay: rawDraft.weddingDay || '',
        weddingTimeDisplay: rawDraft.weddingTimeDisplay || '',
        venueName: rawDraft.venueName || '',
        venueCity: rawDraft.venueCity || '',
        venueAddress: rawDraft.venueAddress || '',
        storyHeadline: rawDraft.storyHeadline || '',
        storyExcerpt: rawDraft.storyExcerpt || '',
        storyFull: rawDraft.storyFull || '',
        varPaksh: Array.isArray(rawDraft.varPaksh) ? rawDraft.varPaksh : [],
        kanyaPaksh: Array.isArray(rawDraft.kanyaPaksh) ? rawDraft.kanyaPaksh : [],
        snehiPaksh: Array.isArray(rawDraft.snehiPaksh) ? rawDraft.snehiPaksh : [],
        familySections: Array.isArray(rawDraft.familySections)
          ? rawDraft.familySections
          : undefined,
        familySignOff: rawDraft.familySignOff || '',
        contactPhone: rawDraft.contactPhone || '',
        events: Array.isArray(rawDraft.events) ? rawDraft.events : [],
      });
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Failed to analyze wedding card.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleStartManualDraft = () => {
    setScanError('');
    setUsedSampleCard(false);
    setDraft({
      studioName: 'RK Studio',
      invocationTop: '|| श्री गणेशाय नमः ||',
      patrikaTitle: 'शुभ विवाह',
      groomLabel: 'वर (हमारे सुपुत्र)',
      brideLabel: 'कन्या (सुपुत्री)',
      coupleConnector: 'संग',
      groomName: 'वर का नाम',
      brideName: 'कन्या का नाम',
      groomParentsText: 'सुपुत्र : श्री पिता जी\nएवं श्रीमती माता जी',
      brideParentsText: 'सुपुत्री : श्री पिता जी\nएवं श्रीमती माता जी',
      groomFamilyText: 'समस्त वर परिवार',
      brideFamilyText: 'समस्त वधू परिवार',
      invitationLead:
        'परमपिता परमेश्वर की असीम कृपा से हम आपको हमारे सुपुत्र के विवाह समारोह में सादर आमंत्रित करते हैं।',
      tagline: 'दो दिल, एक सफ़र, जन्मों का साथ',
      weddingDateISO: '2026-12-02T19:00:00',
      weddingDateDisplay: '02 दिसम्बर 2026',
      weddingDay: 'बुधवार',
      weddingTimeDisplay: 'शाम 07:00 बजे से',
      venueName: 'शुभ विवाह पैलेस',
      venueCity: 'रायपुर (छ.ग.)',
      venueAddress: 'मुख्य मार्ग, रायपुर, छत्तीसगढ़',
      storyHeadline: 'दोस्ती से जन्मों के साथ तक',
      storyExcerpt: 'अपनों के स्नेह और आशीर्वाद के साथ हमारे नए जीवन की मंगल शुरुआत।',
      storyFull:
        'अपनों के स्नेह और आशीर्वाद के साथ पावन विवाह बंधन में बंधने जा रहे हैं। कृपया इस मंगल अवसर पर पधारकर हमें अनुगृहीत करें।',
      varPaksh: [
        { relation: 'पिता जी', name: 'श्री पिता जी का नाम' },
        { relation: 'माता जी', name: 'श्रीमती माता जी का नाम' },
      ],
      kanyaPaksh: [
        { relation: 'पिता जी', name: 'श्री पिता जी का नाम' },
        { relation: 'माता जी', name: 'श्रीमती माता जी का नाम' },
      ],
      snehiPaksh: [
        { relation: 'स्वागताकांक्षी', name: 'समस्त परिवारजन' },
        { relation: 'बाल आग्रह', name: 'शादी में जलूल-जलूल आना' },
      ],
      familySections: [
        {
          id: 'var-paksh',
          title: 'वर पक्ष',
          subtitle: 'वर पक्ष के आत्मीयजन एवं परिजन',
          members: [
            { relation: 'पिता जी', name: 'श्री पिता जी का नाम' },
            { relation: 'माता जी', name: 'श्रीमती माता जी का नाम' },
          ],
        },
        {
          id: 'kanya-paksh',
          title: 'कन्या पक्ष',
          subtitle: 'कन्या पक्ष के आत्मीयजन एवं परिजन',
          members: [
            { relation: 'पिता जी', name: 'श्री पिता जी का नाम' },
            { relation: 'माता जी', name: 'श्रीमती माता जी का नाम' },
          ],
        },
        {
          id: 'nanihal-paksh',
          title: 'ननिहाल पक्ष',
          subtitle: 'नाना-नानी, मामा-मामी एवं ननिहाल परिवार',
          members: [
            { relation: 'नाना जी', name: 'श्री नाना जी का नाम' },
            { relation: 'मामा जी', name: 'श्री मामा जी का नाम' },
          ],
        },
        {
          id: 'vineet-swagat',
          title: 'विनीत एवं स्वागत उत्सव',
          subtitle: 'स्वागताकांक्षी, मित्रगण एवं बाल आग्रह',
          members: [
            { relation: 'विनीत', name: 'समस्त परिवारजन' },
            { relation: 'स्वागत उत्सव', name: 'समस्त स्नेहीजन' },
            { relation: 'बाल आग्रह', name: 'शादी में जलूल-जलूल आना' },
          ],
        },
      ],
      familySignOff: 'शुभेच्छु — समस्त परिवार',
      contactPhone: '+91 98261 44012',
      events: [
        {
          name: 'हल्दी एवं मेहंदी',
          dateLabel: '01 दिसम्बर 2026',
          timeLabel: 'प्रातः 10:00 बजे',
          venue: 'शुभ विवाह पैलेस',
          description: 'मांगलिक हल्दी, मेहंदी और संगीत संध्या।',
        },
        {
          name: 'शुभ विवाह समारोह',
          dateLabel: '02 दिसम्बर 2026',
          timeLabel: 'शाम 07:00 बजे',
          venue: 'शुभ विवाह पैलेस',
          description: 'पाणिग्रहण संस्कार एवं आशीर्वाद समारोह।',
        },
      ],
    });
  };

  const handlePublishWebsite = async () => {
    if (!draft) return;
    setScanError('');
    setPublishing(true);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...draft,
          planTier,
          cardPreviewUrl: usedSampleCard ? DEFAULT_WEDDING_IMAGES.sampleCard : undefined,
          heroImageBase64: draftHeroPhotoUrl || undefined,
          heroImageMimeType: draftHeroPhotoUrl ? draftHeroPhotoMime : undefined,
          bridePhotoBase64: draftBridePhotoUrl || undefined,
          bridePhotoMimeType: draftBridePhotoUrl ? draftBridePhotoMime : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to publish wedding project.');
      }
      if (data.project?.slug && data.creatorKey) {
        saveCreatorKey(data.project.slug, data.creatorKey);
      }
      onProjectCreated(data.project);
      setDraft(null);
      setPreviewDataUrl('');
      setDraftHeroPhotoUrl('');
      setDraftBridePhotoUrl('');
      onClose();
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Could not publish wedding website.');
    } finally {
      setPublishing(false);
    }
  };

  const handleDraftHeroPhotoSelected = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCropDraftTarget({ target: 'hero', src: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDraftBridePhotoSelected = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCropDraftTarget({ target: 'bride', src: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleActiveBridePhotoSelected = (file: File) => {
    setScanError('');
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return;
      setUploadingActiveBride(true);
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        const creatorKey = getCreatorKey(activeProject.slug);
        if (creatorKey) {
          headers['x-creator-key'] = creatorKey;
        }
        if (authToken) {
          headers.Authorization = `Bearer ${authToken}`;
        }
        const res = await fetch(
          `/api/projects/${encodeURIComponent(activeProject.slug)}/bride-photo`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              imageBase64: reader.result,
              mimeType: file.type || 'image/jpeg',
            }),
          }
        );
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to upload bride photo.');
        }
        onProjectUpdated(data.project);
      } catch (err) {
        setScanError(err instanceof Error ? err.message : 'Unable to upload bride photo.');
      } finally {
        setUploadingActiveBride(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCopyLink = async (slug: string) => {
    const url = `${window.location.origin}/?wedding=${encodeURIComponent(slug)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSlug(slug);
      window.setTimeout(() => setCopiedSlug(null), 2200);
    } catch {
      setCopiedSlug(null);
    }
  };

  const handleDownloadGuestsCsv = () => {
    const rows = [
      ['Guest Name', 'Guests', 'Ceremonies', 'Message', 'Submitted At'],
      ...(activeProject.rsvps ?? []).map((r) => [
        `"${(r.guestName ?? '').replace(/"/g, '""')}"`,
        String(r.guestCount ?? 1),
        `"${(r.attendingEvents ?? []).join(', ').replace(/"/g, '""')}"`,
        `"${(r.message ?? '').replace(/"/g, '""')}"`,
        r.createdAt ?? '',
      ]),
    ];
    const csv = rows.map((row) => row.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${activeProject.slug}-rsvps.csv`;
    link.click();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="RK Studio Wedding Platform Builder"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#D6B26C]/30 bg-[#0B152B]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D6B26C]/15 px-6 py-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F1EA]">
              Wedding Studio &amp; AI Card Builder
            </h2>
            <p className="text-xs text-[#9EB0CE]">
              Upload any wedding card to generate a live website with its own shareable link.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close studio builder"
            className="rounded-lg p-2 text-[#9EB0CE] hover:bg-[#101E3A] hover:text-[#F4F1EA] transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Workspace Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#D6B26C]/15 bg-[#070E1D] px-6 py-3">
          {[
            { id: 'scanner', label: 'AI Card Scanner' },
            { id: 'projects', label: `All Projects (${(projects ?? []).length})` },
            { id: 'guests', label: `Guests & Plan (${(activeProject.rsvps ?? []).length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as 'scanner' | 'projects' | 'guests')}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'bg-[#D6B26C] text-[#0B152B]'
                  : 'text-[#9EB0CE] hover:bg-[#101E3A] hover:text-[#F4F1EA]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {tab === 'scanner' && (
            <div className="space-y-6">
              {!draft ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Upload / Sample Card Picker */}
                  <div className="lg:col-span-6 space-y-4">
                    <div
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const file = e.dataTransfer.files?.[0];
                        if (file) handleFileSelected(file);
                      }}
                      className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#D6B26C]/40 bg-[#070E1D] p-8 text-center space-y-4"
                    >
                      <ImagePlus className="h-10 w-10 text-[#D6B26C]" />
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-[#F4F1EA]">
                          Upload your wedding invitation card image
                        </p>
                        <p className="text-xs text-[#9EB0CE]">
                          PNG, JPG, or WEBP up to 10 MB — English, Hindi, or Hinglish cards supported.
                        </p>
                      </div>

                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleFileSelected(file);
                        }}
                      />

                      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="rounded-lg bg-[#D6B26C] px-4 py-2 text-xs font-semibold text-[#0B152B] hover:bg-[#E5C787]"
                        >
                          Choose Card Image
                        </button>
                        <button
                          type="button"
                          disabled={analyzing}
                          onClick={() => handleAnalyzeCard(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/35 bg-[#0B152B] px-4 py-2 text-xs font-medium text-[#F4F1EA] hover:border-[#D6B26C]"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-[#D6B26C]" />
                          <span>Test with Uploaded Sample Card</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleStartManualDraft}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/45 bg-[#0B152B] px-4 py-2 text-xs font-semibold text-[#FBE6B2] hover:border-[#D6B26C]"
                        >
                          <Pencil className="h-3.5 w-3.5 text-[#D6B26C]" />
                          <span>मैन्युअल नया विवाह बनाएं</span>
                        </button>
                      </div>
                    </div>

                    {scanError && (
                      <div className="rounded-lg border border-red-500/40 bg-red-950/30 px-4 py-3 text-xs text-red-200">
                        {scanError}
                      </div>
                    )}
                  </div>

                  {/* Card Preview & Extract Action */}
                  <div className="lg:col-span-6 rounded-xl border border-[#D6B26C]/20 bg-[#070E1D] p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[#D6B26C]">
                        Card Preview
                      </span>
                      <span className="text-xs text-[#9EB0CE]">
                        AI will read names, dates, venue &amp; events
                      </span>
                    </div>

                    <div className="aspect-[16/10] w-full overflow-hidden rounded-lg border border-[#D6B26C]/15 bg-[#0B152B]">
                      <img
                        src={previewDataUrl || DEFAULT_WEDDING_IMAGES.sampleCard}
                        alt="Wedding card preview"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-contain"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={analyzing}
                      onClick={() => handleAnalyzeCard(!previewDataUrl)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#D6B26C] px-5 py-3 text-sm font-semibold text-[#0B152B] hover:bg-[#E5C787] disabled:opacity-60"
                    >
                      {analyzing ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Reading Wedding Card with AI...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-4 w-4" />
                          <span>
                            {previewDataUrl
                              ? 'Extract Details & Preview Website'
                              : 'Scan Sample Card with AI'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                /* Editable Extracted Preview before Publishing */
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D6B26C]/15 pb-4">
                    <div>
                      <h3 className="font-display text-2xl font-semibold text-[#F4F1EA]">
                        Review Extracted Wedding Details
                      </h3>
                      <p className="text-xs text-[#9EB0CE]">
                        Verify or refine any field before generating your live shareable website.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDraft(null)}
                      className="rounded-lg border border-[#D6B26C]/30 px-3.5 py-2 text-xs font-medium text-[#DCE2EE] hover:border-[#D6B26C]"
                    >
                      Scan Another Card
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs text-[#9EB0CE]">वर का नाम (Groom Name)</label>
                      <input
                        type="text"
                        value={draft.groomName ?? ''}
                        onChange={(e) => setDraft({ ...draft, groomName: e.target.value })}
                        className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-sm text-[#F4F1EA]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs text-[#9EB0CE]">कन्या का नाम (Bride Name)</label>
                      <input
                        type="text"
                        value={draft.brideName ?? ''}
                        onChange={(e) => setDraft({ ...draft, brideName: e.target.value })}
                        className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-sm text-[#F4F1EA]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs text-[#9EB0CE]">
                        वर के माता-पिता (ऊपर पिता, नीचे माता)
                      </label>
                      <textarea
                        rows={2}
                        placeholder={'सुपुत्र : श्री पिता जी\nएवं श्रीमती माता जी'}
                        value={draft.groomParentsText ?? ''}
                        onChange={(e) =>
                          setDraft({ ...draft, groomParentsText: e.target.value })
                        }
                        className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-sm text-[#F4F1EA] resize-none leading-relaxed"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs text-[#9EB0CE]">
                        वधू के माता-पिता (ऊपर पिता, नीचे माता)
                      </label>
                      <textarea
                        rows={2}
                        placeholder={'सुपुत्री : श्री पिता जी\nएवं श्रीमती माता जी'}
                        value={draft.brideParentsText ?? ''}
                        onChange={(e) =>
                          setDraft({ ...draft, brideParentsText: e.target.value })
                        }
                        className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-sm text-[#F4F1EA] resize-none leading-relaxed"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs text-[#9EB0CE]">वर का समस्त परिवार</label>
                      <input
                        type="text"
                        placeholder="समस्त निषाद परिवार"
                        value={draft.groomFamilyText ?? ''}
                        onChange={(e) =>
                          setDraft({ ...draft, groomFamilyText: e.target.value })
                        }
                        className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-sm text-[#F4F1EA]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs text-[#9EB0CE]">वधू का समस्त परिवार</label>
                      <input
                        type="text"
                        placeholder="समस्त साहू परिवार"
                        value={draft.brideFamilyText ?? ''}
                        onChange={(e) =>
                          setDraft({ ...draft, brideFamilyText: e.target.value })
                        }
                        className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-sm text-[#F4F1EA]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs text-[#9EB0CE]">स्टूडियो / ब्रांड नाम</label>
                      <input
                        type="text"
                        value={draft.studioName ?? ''}
                        onChange={(e) => setDraft({ ...draft, studioName: e.target.value })}
                        className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-sm text-[#F4F1EA]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs text-[#9EB0CE]">शीर्ष मंत्र (Invocation)</label>
                      <input
                        type="text"
                        value={draft.invocationTop ?? '|| श्री गणेशाय नमः ||'}
                        onChange={(e) => setDraft({ ...draft, invocationTop: e.target.value })}
                        className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-sm text-[#F4F1EA]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs text-[#9EB0CE]">मुख्य रिबन शीर्षक</label>
                      <input
                        type="text"
                        value={draft.patrikaTitle ?? 'शुभ विवाह'}
                        onChange={(e) => setDraft({ ...draft, patrikaTitle: e.target.value })}
                        className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-sm text-[#F4F1EA]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs text-[#9EB0CE]">टैगलाइन (Tagline)</label>
                      <input
                        type="text"
                        value={draft.tagline ?? ''}
                        onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
                        className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-sm text-[#F4F1EA]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs text-[#9EB0CE]">विवाह दिनांक</label>
                      <input
                        type="text"
                        value={draft.weddingDateDisplay ?? ''}
                        onChange={(e) =>
                          setDraft({ ...draft, weddingDateDisplay: e.target.value })
                        }
                        className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-sm text-[#F4F1EA]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs text-[#9EB0CE]">दिन व समय</label>
                      <input
                        type="text"
                        value={draft.weddingTimeDisplay ?? ''}
                        onChange={(e) =>
                          setDraft({ ...draft, weddingTimeDisplay: e.target.value })
                        }
                        placeholder="शाम 07:00 बजे से"
                        className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-sm text-[#F4F1EA]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs text-[#9EB0CE]">विवाह स्थल व शहर</label>
                      <input
                        type="text"
                        value={draft.venueName ?? ''}
                        onChange={(e) => setDraft({ ...draft, venueName: e.target.value })}
                        className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-sm text-[#F4F1EA]"
                      />
                    </div>
                    <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
                      <label className="block text-xs text-[#9EB0CE]">आमंत्रण वाक्य (Invitation Lead)</label>
                      <input
                        type="text"
                        value={draft.invitationLead ?? ''}
                        onChange={(e) => setDraft({ ...draft, invitationLead: e.target.value })}
                        className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-2 text-sm text-[#F4F1EA]"
                      />
                    </div>
                  </div>

                  {/* Couple Front Photo + Dulhan Photo Uploads for New Wedding */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Front Couple Photo */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-[#D6B26C]/30 bg-[#070E1D] p-4">
                      <div className="flex items-center gap-3.5">
                        <div className="h-16 w-16 overflow-hidden rounded-lg border border-[#D6B26C]/35 bg-[#0B152B] shrink-0">
                          {draftHeroPhotoUrl ? (
                            <img
                              src={draftHeroPhotoUrl}
                              alt="Uploaded couple front portrait"
                              className="h-full w-full object-cover object-top"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[#D6B26C]">
                              <Camera className="h-6 w-6" />
                            </div>
                          )}
                        </div>
                        <div>
                          <div className="text-sm font-medium text-[#F4F1EA]">
                            मुख्य फ्रंट फोटो (लड़का-लड़की)
                          </div>
                          <p className="text-xs text-[#9EB0CE]">
                            यह फोटो सबसे ऊपर फ्रंट कार्ड में दिखाई देगी।
                          </p>
                        </div>
                      </div>

                      <input
                        ref={draftHeroInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleDraftHeroPhotoSelected(file);
                          e.target.value = '';
                        }}
                      />

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {draftHeroPhotoUrl && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setCropDraftTarget({ target: 'hero', src: draftHeroPhotoUrl })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D6B26C]/40 bg-[#0B152B] px-2.5 py-2 text-xs text-[#FBE6B2] hover:border-[#D6B26C]"
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5 text-[#D6B26C]" />
                              <span>क्रॉप</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDraftHeroPhotoUrl('')}
                              className="rounded-lg border border-[#D6B26C]/25 px-2.5 py-2 text-xs text-[#9EB0CE] hover:text-[#F4F1EA]"
                            >
                              Remove
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => draftHeroInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#D6B26C] px-3.5 py-2 text-xs font-semibold text-[#0B152B] hover:bg-[#E5C787]"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          <span>{draftHeroPhotoUrl ? 'बदलें' : 'फ्रंट फोटो चुनें'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Dulhan Portrait */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-[#D6B26C]/20 bg-[#070E1D] p-4">
                      <div className="flex items-center gap-3.5">
                        <div className="h-16 w-16 overflow-hidden rounded-lg border border-[#D6B26C]/25 bg-[#0B152B] shrink-0">
                          {draftBridePhotoUrl ? (
                            <img
                              src={draftBridePhotoUrl}
                              alt="Uploaded bride portrait"
                              className="h-full w-full object-cover object-top"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[#D6B26C]">
                              <Camera className="h-6 w-6" />
                            </div>
                          )}
                        </div>
                        <div>
                          <div className="text-sm font-medium text-[#F4F1EA]">
                            दुल्हन फोटो (Story &amp; Gallery)
                          </div>
                          <p className="text-xs text-[#9EB0CE]">
                            {draft.brideName || 'दुल्हन'} की अलग पोर्ट्रेट फोटो जोड़ें।
                          </p>
                        </div>
                      </div>

                      <input
                        ref={draftBrideInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleDraftBridePhotoSelected(file);
                          e.target.value = '';
                        }}
                      />

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {draftBridePhotoUrl && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setCropDraftTarget({ target: 'bride', src: draftBridePhotoUrl })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D6B26C]/40 bg-[#0B152B] px-2.5 py-2 text-xs text-[#FBE6B2] hover:border-[#D6B26C]"
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5 text-[#D6B26C]" />
                              <span>क्रॉप</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDraftBridePhotoUrl('')}
                              className="rounded-lg border border-[#D6B26C]/25 px-2.5 py-2 text-xs text-[#9EB0CE] hover:text-[#F4F1EA]"
                            >
                              Remove
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => draftBrideInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/40 bg-[#0B152B] px-3.5 py-2 text-xs font-semibold text-[#D6B26C] hover:border-[#D6B26C]"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          <span>{draftBridePhotoUrl ? 'बदलें' : 'दुल्हन फोटो'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Extracted Ceremonies */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[#D6B26C]">
                        Extracted Ceremonies ({(draft.events ?? []).length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            events: [
                              ...(draft.events ?? []),
                              {
                                name: 'Sangeet',
                                dateLabel: draft.weddingDateDisplay ?? '',
                                timeLabel: '07:30 PM',
                                venue: draft.venueName ?? '',
                                description: 'Music, dance, and family celebration evening.',
                              },
                            ],
                          })
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#D6B26C] hover:underline"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add Ceremony</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {(draft.events ?? []).map((ev, index) => (
                        <div
                          key={`${ev.name}-${index}`}
                          className="rounded-xl border border-[#D6B26C]/20 bg-[#070E1D] p-4 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <input
                              type="text"
                              value={ev.name ?? ''}
                              onChange={(e) => {
                                const next = [...(draft.events ?? [])];
                                next[index] = { ...ev, name: e.target.value };
                                setDraft({ ...draft, events: next });
                              }}
                              className="w-full bg-transparent font-display text-xl font-semibold text-[#F4F1EA] focus:outline-none"
                            />
                            {(draft.events ?? []).length > 1 && (
                              <button
                                type="button"
                                aria-label="Remove ceremony"
                                onClick={() =>
                                  setDraft({
                                    ...draft,
                                    events: (draft.events ?? []).filter((_, i) => i !== index),
                                  })
                                }
                                className="text-[#9EB0CE] hover:text-red-300"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={ev.dateLabel ?? ''}
                              onChange={(e) => {
                                const next = [...(draft.events ?? [])];
                                next[index] = { ...ev, dateLabel: e.target.value };
                                setDraft({ ...draft, events: next });
                              }}
                              className="rounded border border-[#D6B26C]/20 bg-[#0B152B] px-2.5 py-1.5 text-xs text-[#DCE2EE]"
                            />
                            <input
                              type="text"
                              value={ev.timeLabel ?? ''}
                              onChange={(e) => {
                                const next = [...(draft.events ?? [])];
                                next[index] = { ...ev, timeLabel: e.target.value };
                                setDraft({ ...draft, events: next });
                              }}
                              className="rounded border border-[#D6B26C]/20 bg-[#0B152B] px-2.5 py-1.5 text-xs text-[#DCE2EE]"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Plan Tier & Confirm */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-[#D6B26C]/15 pt-5">
                    <div className="flex items-center gap-2">
                      {(['Studio Starter', 'Cinematic Pro'] as const).map((tier) => (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => setPlanTier(tier)}
                          className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                            planTier === tier
                              ? 'border-[#D6B26C] bg-[#D6B26C]/15 text-[#F4F1EA]'
                              : 'border-[#D6B26C]/20 text-[#9EB0CE]'
                          }`}
                        >
                          {tier}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={publishing}
                      onClick={handlePublishWebsite}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#D6B26C] px-6 py-3 text-sm font-semibold text-[#0B152B] hover:bg-[#E5C787] disabled:opacity-60"
                    >
                      {publishing ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Publishing Website...</span>
                        </>
                      ) : (
                        <span>Confirm &amp; Publish Website</span>
                      )}
                    </button>
                  </div>

                  {scanError && (
                    <p className="text-xs text-red-300">{scanError}</p>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'projects' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p className="text-sm text-[#9EB0CE]">
                  Every wedding project has its own unique shareable link and live RSVP ledger.
                </p>
                <button
                  type="button"
                  onClick={() => setTab('scanner')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#D6B26C] px-4 py-2 text-xs font-semibold text-[#0B152B] hover:bg-[#E5C787]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>New Wedding from Card</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(projects ?? []).map((item) => {
                  const isCurrent = item.slug === activeProject.slug;
                  return (
                    <div
                      key={item.slug}
                      className={`rounded-xl border p-5 space-y-4 ${
                        isCurrent
                          ? 'border-[#D6B26C] bg-[#101E3A]'
                          : 'border-[#D6B26C]/20 bg-[#070E1D]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-xs text-[#D6B26C]">
                            {item.studioName} · {item.planTier}
                          </div>
                          <h3 className="font-display text-2xl font-semibold text-[#F4F1EA]">
                            {item.groomName} &amp; {item.brideName}
                          </h3>
                          <p className="text-xs text-[#9EB0CE] mt-0.5">
                            {item.weddingDateDisplay} · {item.venueName}, {item.venueCity}
                          </p>
                        </div>

                        <div className="text-right tabular-nums">
                          <div className="font-display text-2xl font-semibold text-[#F4F1EA]">
                            {item.totalGuests}
                          </div>
                          <div className="text-xs text-[#9EB0CE]">Guests</div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#D6B26C]/15 pt-3">
                        <span className="text-xs text-[#9EB0CE] truncate max-w-[200px]">
                          /?wedding={item.slug}
                        </span>

                        <div className="flex flex-wrap items-center gap-2">
                          {isProjectEditable(item.slug) && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectProject(item.slug);
                                onClose();
                                onOpenEditor('patrika');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D6B26C]/45 bg-[#0B152B] px-3 py-1.5 text-xs font-medium text-[#FBE6B2] hover:border-[#D6B26C]"
                            >
                              <Pencil className="h-3 w-3 text-[#D6B26C]" />
                              <span>एडिट</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleCopyLink(item.slug)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/25 px-3 py-1.5 text-xs font-medium text-[#DCE2EE] hover:border-[#D6B26C]"
                          >
                            {copiedSlug === item.slug ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-[#D6B26C]" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Copy Link</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              onSelectProject(item.slug);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#D6B26C] px-3 py-1.5 text-xs font-semibold text-[#0B152B] hover:bg-[#E5C787]"
                          >
                            <span>{isCurrent ? 'Viewing' : 'Open Site'}</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'guests' && (
            <div className="space-y-6">
              {/* Active Project Dulhan Photo Upload */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-[#D6B26C]/20 bg-[#070E1D] p-5">
                <div className="flex items-center gap-4">
                  <div className="h-16 w-16 overflow-hidden rounded-lg border border-[#D6B26C]/25 bg-[#0B152B] shrink-0">
                    <img
                      src={activeProject.bridePhotoUrl || activeProject.storyImageUrl}
                      alt={`${activeProject.brideName} portrait`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div>
                    <h3 className="font-display text-2xl font-semibold text-[#F4F1EA]">
                      Dulhan Photo — {activeProject.brideName}
                    </h3>
                    <p className="text-xs text-[#9EB0CE]">
                      Upload or replace the bride&apos;s portrait for the active wedding website.
                    </p>
                  </div>
                </div>

                <input
                  ref={activeBrideInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleActiveBridePhotoSelected(file);
                    e.target.value = '';
                  }}
                />

                <button
                  type="button"
                  disabled={uploadingActiveBride}
                  onClick={() => activeBrideInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#D6B26C] px-4 py-2.5 text-xs font-semibold text-[#0B152B] hover:bg-[#E5C787] disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {uploadingActiveBride ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>अपलोड हो रहा है...</span>
                    </>
                  ) : (
                    <>
                      <Camera className="h-3.5 w-3.5" />
                      <span>दुल्हन की फोटो अपलोड करें</span>
                    </>
                  )}
                </button>
              </div>

              {/* Active Project Custom Song Upload & Trimmer */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-[#D6B26C]/20 bg-[#070E1D] p-5">
                <div>
                  <h3 className="font-display text-2xl font-semibold text-[#F4F1EA]">
                    वेडिंग थीम गीत (Auto-Play on Open)
                  </h3>
                  <p className="text-xs text-[#9EB0CE]">
                    {activeProject.weddingSong
                      ? `${activeProject.weddingSong.title} · ${activeProject.weddingSong.startSec}s – ${activeProject.weddingSong.endSec}s`
                      : 'अपना मनपसंद गीत अपलोड व ट्रिम करें ताकि वेबसाइट खुलते ही बजना शुरू हो।'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSongTrimmer();
                  }}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#D6B26C]/45 bg-[#0B152B] px-4 py-2.5 text-xs font-semibold text-[#D6B26C] hover:border-[#D6B26C] whitespace-nowrap shrink-0"
                >
                  <Scissors className="h-3.5 w-3.5" />
                  <span>{activeProject.weddingSong ? 'गीत बदलें / ट्रिम करें' : 'गीत जोड़ें / ट्रिम करें'}</span>
                </button>
              </div>

              {scanError && (
                <p className="text-xs text-red-300" role="alert">
                  {scanError}
                </p>
              )}

              {/* Confirmed RSVP Table */}
              <div className="rounded-xl border border-[#D6B26C]/20 bg-[#070E1D] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-[#D6B26C]" />
                    <h3 className="font-display text-2xl font-semibold text-[#F4F1EA]">
                      Guest RSVPs — {activeProject.groomName} &amp; {activeProject.brideName}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={handleDownloadGuestsCsv}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/30 px-3.5 py-2 text-xs font-medium text-[#F4F1EA] hover:border-[#D6B26C]"
                  >
                    <Download className="h-3.5 w-3.5 text-[#D6B26C]" />
                    <span>Export CSV</span>
                  </button>
                </div>

                {(activeProject.rsvps ?? []).length === 0 ? (
                  <p className="py-6 text-center text-sm text-[#9EB0CE]">
                    No guest confirmations recorded for this project yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#D6B26C]/15 text-[#9EB0CE]">
                        <tr>
                          <th className="pb-2.5 pr-4 font-medium">Guest / Family</th>
                          <th className="pb-2.5 pr-4 font-medium">Headcount</th>
                          <th className="pb-2.5 pr-4 font-medium">Ceremonies</th>
                          <th className="pb-2.5 font-medium">Message</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D6B26C]/10 text-[#DCE2EE]">
                        {(activeProject.rsvps ?? []).map((r) => (
                          <tr key={r.id}>
                            <td className="py-3 pr-4 font-medium text-[#F4F1EA]">
                              {r.guestName}
                            </td>
                            <td className="py-3 pr-4 tabular-nums">{r.guestCount}</td>
                            <td className="py-3 pr-4 text-[#D6B26C]">
                              {(r.attendingEvents ?? []).join(', ')}
                            </td>
                            <td className="py-3 text-[#9EB0CE]">{r.message || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Studio Publishing & Razorpay Plan Preview */}
              <div className="rounded-xl border border-[#D6B26C]/20 bg-[#070E1D] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h4 className="font-display text-2xl font-semibold text-[#F4F1EA]">
                      Studio Publishing &amp; Razorpay Checkout
                    </h4>
                    <p className="text-xs text-[#9EB0CE]">
                      Upgrade a wedding project for custom domain mapping, unlimited HD video reels, and cloud media delivery.
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <div className="font-display text-2xl font-semibold text-[#D6B26C] tabular-nums">
                      ₹1,999
                    </div>
                    <div className="text-xs text-[#9EB0CE]">One-time per wedding project</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#D6B26C]/15 pt-4">
                  <div className="text-xs text-[#9EB0CE]">
                    Current Plan:{' '}
                    <span className="font-semibold text-[#F4F1EA]">
                      {checkoutDone ? 'Cinematic Pro (Active)' : activeProject.planTier}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setCheckoutDone(true)}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#D6B26C] px-4 py-2.5 text-xs font-semibold text-[#0B152B] hover:bg-[#E5C787]"
                  >
                    <CreditCard className="h-4 w-4" />
                    <span>
                      {checkoutDone
                        ? 'Cinematic Pro Unlocked'
                        : 'Preview Razorpay Checkout'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <PhotoCropResizeModal
        open={Boolean(cropDraftTarget)}
        imageSrc={cropDraftTarget?.src || ''}
        title={
          cropDraftTarget?.target === 'bride'
            ? 'दुल्हन फोटो क्रॉप व रिसाइज़ करें'
            : 'फ्रंट फोटो क्रॉप व रिसाइज़ करें'
        }
        defaultAspect="4:3"
        showArchMask={cropDraftTarget?.target === 'hero'}
        confirmLabel="फोटो सेट करें"
        onCancel={() => setCropDraftTarget(null)}
        onConfirm={(dataUrl, mime) => {
          if (cropDraftTarget?.target === 'hero') {
            setDraftHeroPhotoUrl(dataUrl);
            setDraftHeroPhotoMime(mime);
          } else if (cropDraftTarget?.target === 'bride') {
            setDraftBridePhotoUrl(dataUrl);
            setDraftBridePhotoMime(mime);
          }
          setCropDraftTarget(null);
        }}
      />
    </div>
  );
};
