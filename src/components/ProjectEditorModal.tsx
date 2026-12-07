import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Camera,
  Check,
  Copy,
  ImagePlus,
  Loader2,
  MapPin,
  Plus,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  FamilyMember,
  FamilySectionGroup,
  GalleryItem,
  WeddingEvent,
  WeddingProject,
} from '../types/wedding.ts';
import { getCreatorKey } from '../utils/creatorStorage.ts';
import {
  PhotoCropResizeModal,
  type CropAspectPreset,
} from './PhotoCropResizeModal.tsx';
import {
  FAMILY_SECTION_PRESETS,
  RELATION_PRESETS,
  resolveFamilySections,
  type FamilySectionPreset,
} from '../utils/familySections.ts';

export type EditorTab =
  | 'photos'
  | 'patrika'
  | 'family'
  | 'venue'
  | 'events'
  | 'gallery';

interface ProjectEditorModalProps {
  open: boolean;
  initialTab?: EditorTab;
  project: WeddingProject;
  authToken?: string | null;
  onClose: () => void;
  onProjectSaved: (updated: WeddingProject) => void;
}

export const ProjectEditorModal: React.FC<ProjectEditorModalProps> = ({
  open,
  initialTab = 'photos',
  project,
  authToken,
  onClose,
  onProjectSaved,
}) => {
  const [tab, setTab] = useState<EditorTab>(initialTab);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedToast, setSavedToast] = useState(false);
  const [copiedEditLink, setCopiedEditLink] = useState(false);

  // Editable project state
  const [form, setForm] = useState<WeddingProject>(project);
  const [heroPhotoBase64, setHeroPhotoBase64] = useState<string>('');
  const [heroPhotoMime, setHeroPhotoMime] = useState<string>('image/jpeg');
  const [bridePhotoBase64, setBridePhotoBase64] = useState<string>('');
  const [bridePhotoMime, setBridePhotoMime] = useState<string>('image/jpeg');
  const [cropTarget, setCropTarget] = useState<{
    target: 'hero' | 'bride' | 'gallery-item';
    src: string;
    itemId?: string;
    defaultAspect?: CropAspectPreset;
  } | null>(null);

  // Per-item gallery photo replacements (keyed by item.id)
  const [galleryReplacements, setGalleryReplacements] = useState<
    Record<string, { base64: string; mime: string }>
  >({});

  // Optional new gallery photo upload
  const [newGalleryBase64, setNewGalleryBase64] = useState<string>('');
  const [newGalleryMime, setNewGalleryMime] = useState<string>('image/jpeg');
  const [newGalleryTitle, setNewGalleryTitle] = useState('');
  const [newGalleryCaption, setNewGalleryCaption] = useState('');
  const [newGalleryCategory, setNewGalleryCategory] = useState('Wedding');

  const heroInputRef = useRef<HTMLInputElement | null>(null);
  const brideInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const galleryReplaceInputRef = useRef<HTMLInputElement | null>(null);
  const pendingGalleryReplaceRef = useRef<GalleryItem | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setForm({
        ...project,
        varPaksh: project.varPaksh ? [...project.varPaksh] : [],
        kanyaPaksh: project.kanyaPaksh ? [...project.kanyaPaksh] : [],
        snehiPaksh: project.snehiPaksh ? [...project.snehiPaksh] : [],
        familySections: resolveFamilySections(project).map((sec) => ({
          ...sec,
          members: sec.members.map((m) => ({ ...m })),
        })),
        events: project.events ? project.events.map((e) => ({ ...e })) : [],
        gallery: project.gallery ? project.gallery.map((g) => ({ ...g })) : [],
      });
      setHeroPhotoBase64('');
      setBridePhotoBase64('');
      setCropTarget(null);
      setGalleryReplacements({});
      setNewGalleryBase64('');
      setNewGalleryTitle('');
      setNewGalleryCaption('');
      setError('');
      setSavedToast(false);
    }
  }, [open, initialTab, project]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const readImageFile = (
    file: File,
    onDone: (dataUrl: string, mime: string) => void
  ) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onDone(reader.result, file.type || 'image/jpeg');
      }
    };
    reader.readAsDataURL(file);
  };

  const creatorKey = getCreatorKey(project.slug);

  const handleCopyEditLink = async () => {
    const url = creatorKey
      ? `${window.location.origin}/?wedding=${encodeURIComponent(project.slug)}&edit=${encodeURIComponent(creatorKey)}`
      : `${window.location.origin}/?wedding=${encodeURIComponent(project.slug)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedEditLink(true);
      window.setTimeout(() => setCopiedEditLink(false), 2400);
    } catch {
      setCopiedEditLink(false);
    }
  };

  const handleSaveChanges = async () => {
    setError('');
    if (!form.groomName.trim() || !form.brideName.trim()) {
      setError('वर और कन्या का नाम आवश्यक है।');
      return;
    }

    setSaving(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (creatorKey) {
        headers['x-creator-key'] = creatorKey;
      }
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }

      const res = await fetch(`/api/projects/${encodeURIComponent(project.slug)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          studioName: form.studioName,
          invocationTop: form.invocationTop,
          patrikaTitle: form.patrikaTitle,
          groomLabel: form.groomLabel,
          brideLabel: form.brideLabel,
          coupleConnector: form.coupleConnector,
          patrikaBlessingNote: form.patrikaBlessingNote,
          welcomeLeftNote: form.welcomeLeftNote,
          welcomeRightNote: form.welcomeRightNote,
          closingSignText: form.closingSignText,
          varPakshTitle: form.varPakshTitle,
          varPakshSubtitle: form.varPakshSubtitle,
          kanyaPakshTitle: form.kanyaPakshTitle,
          kanyaPakshSubtitle: form.kanyaPakshSubtitle,
          snehiPakshTitle: form.snehiPakshTitle,
          snehiPakshSubtitle: form.snehiPakshSubtitle,
          groomName: form.groomName,
          brideName: form.brideName,
          groomParentsText: form.groomParentsText,
          brideParentsText: form.brideParentsText,
          groomFamilyText: form.groomFamilyText,
          brideFamilyText: form.brideFamilyText,
          invitationLead: form.invitationLead,
          tagline: form.tagline,
          weddingDateISO: form.weddingDateISO,
          weddingDateDisplay: form.weddingDateDisplay,
          weddingDay: form.weddingDay,
          weddingTimeDisplay: form.weddingTimeDisplay,
          venueName: form.venueName,
          venueCity: form.venueCity,
          venueAddress: form.venueAddress,
          familySignOff: form.familySignOff,
          contactPhone: form.contactPhone,
          whatsappNumber: form.whatsappNumber,
          varPaksh: form.varPaksh,
          kanyaPaksh: form.kanyaPaksh,
          snehiPaksh: form.snehiPaksh,
          familySections: form.familySections,
          events: form.events,
          gallery: (form.gallery ?? []).map((item) => {
            const replacement = galleryReplacements[item.id];
            return replacement
              ? {
                  ...item,
                  imageBase64: replacement.base64,
                  imageMimeType: replacement.mime,
                }
              : item;
          }),
          heroImageBase64: heroPhotoBase64 || undefined,
          heroImageMimeType: heroPhotoBase64 ? heroPhotoMime : undefined,
          bridePhotoBase64: bridePhotoBase64 || undefined,
          bridePhotoMimeType: bridePhotoBase64 ? bridePhotoMime : undefined,
          newGalleryPhotoBase64: newGalleryBase64 || undefined,
          newGalleryPhotoMimeType: newGalleryBase64 ? newGalleryMime : undefined,
          newGalleryTitle: newGalleryBase64 ? newGalleryTitle : undefined,
          newGalleryCaption: newGalleryBase64 ? newGalleryCaption : undefined,
          newGalleryCategory: newGalleryBase64 ? newGalleryCategory : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not save changes.');
      }
      onProjectSaved(data.project);
      setHeroPhotoBase64('');
      setBridePhotoBase64('');
      setGalleryReplacements({});
      setNewGalleryBase64('');
      setSavedToast(true);
      window.setTimeout(() => setSavedToast(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save edits.');
    } finally {
      setSaving(false);
    }
  };

  const familySectionsList = form.familySections ?? resolveFamilySections(form);

  const addFamilySection = (preset?: FamilySectionPreset) => {
    setForm((prev) => {
      const current = prev.familySections ?? resolveFamilySections(prev);
      if (current.length >= 15) return prev;
      const newSec: FamilySectionGroup = preset
        ? {
            id: `fam-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            title: preset.title,
            subtitle: preset.subtitle,
            members: preset.defaultMembers.map((m) => ({ ...m })),
          }
        : {
            id: `fam-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            title: `परिवार भाग ${current.length + 1}`,
            subtitle: 'आत्मीय परिवारजन एवं शुभचिंतक',
            members: [{ relation: 'विनीत', name: 'परिवार का नाम' }],
          };
      return { ...prev, familySections: [...current, newSec] };
    });
  };

  const removeFamilySection = (index: number) => {
    setForm((prev) => {
      const current = prev.familySections ?? resolveFamilySections(prev);
      if (current.length <= 1) return prev;
      return {
        ...prev,
        familySections: current.filter((_, i) => i !== index),
      };
    });
  };

  const moveFamilySection = (index: number, direction: -1 | 1) => {
    setForm((prev) => {
      const current = [...(prev.familySections ?? resolveFamilySections(prev))];
      const target = index + direction;
      if (target < 0 || target >= current.length) return prev;
      const [item] = current.splice(index, 1);
      current.splice(target, 0, item);
      return { ...prev, familySections: current };
    });
  };

  const updateFamilySection = (
    index: number,
    patch: Partial<FamilySectionGroup>
  ) => {
    setForm((prev) => {
      const current = [...(prev.familySections ?? resolveFamilySections(prev))];
      current[index] = { ...current[index], ...patch };
      return { ...prev, familySections: current };
    });
  };

  const updateFamilySectionMembers = (
    index: number,
    members: FamilyMember[]
  ) => {
    updateFamilySection(index, { members });
  };

  const updateEvent = (index: number, patch: Partial<WeddingEvent>) => {
    setForm((prev) => {
      const next = [...(prev.events ?? [])];
      next[index] = { ...next[index], ...patch };
      return { ...prev, events: next };
    });
  };

  const updateGalleryItem = (index: number, patch: Partial<GalleryItem>) => {
    setForm((prev) => {
      const next = [...(prev.gallery ?? [])];
      next[index] = { ...next[index], ...patch };
      return { ...prev, gallery: next };
    });
  };

  const tabs: Array<{ id: EditorTab; label: string; icon: React.ReactNode }> = [
    { id: 'photos', label: 'फ्रंट व दुल्हन फोटो', icon: <Camera className="h-3.5 w-3.5" /> },
    { id: 'patrika', label: 'पत्रिका, नाम व माता-पिता', icon: <Sparkles className="h-3.5 w-3.5" /> },
    { id: 'family', label: 'परिवारजन (कम/ज़्यादा भाग)', icon: <Users className="h-3.5 w-3.5" /> },
    { id: 'venue', label: 'तिथि, समय व स्थान', icon: <MapPin className="h-3.5 w-3.5" /> },
    { id: 'events', label: 'कार्यक्रम', icon: <Calendar className="h-3.5 w-3.5" /> },
    { id: 'gallery', label: 'गैलरी', icon: <ImagePlus className="h-3.5 w-3.5" /> },
  ];

  const inputCls =
    'w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3.5 py-2.5 text-sm text-[#FBE6B2] placeholder:text-[#7F93B5] focus:border-[#D6B26C] focus:outline-none';
  const labelCls = 'block text-xs font-medium text-[#DCE2EE]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="वेबसाइट और पत्रिका संपादक"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#D6B26C]/35 bg-[#101E3A] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D6B26C]/20 px-6 py-4 bg-[#0B152B]">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#FBE6B2]">
              वेबसाइट व पत्रिका संपादित करें — {form.groomName} संग {form.brideName}
            </h2>
            <p className="text-xs text-[#9EB0CE]">
              यहां से आप फ्रंट फोटो और वेबसाइट का हर एक टेक्स्ट, नाम, तिथि और कार्यक्रम मैन्युअल रूप से बदल सकते हैं।
            </p>
          </div>

          <div className="flex items-center gap-2">
            {creatorKey && (
              <button
                type="button"
                onClick={handleCopyEditLink}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/35 bg-[#101E3A] px-3 py-2 text-xs font-medium text-[#FBE6B2] hover:border-[#D6B26C]"
              >
                {copiedEditLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#D6B26C]" />
                    <span>Creator Edit Link कॉपी हुआ</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#D6B26C]" />
                    <span>Creator Edit Link</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="संपादक बंद करें"
              className="rounded-lg p-2 text-[#9EB0CE] hover:bg-[#16274B] hover:text-[#FBE6B2]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Section Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[#D6B26C]/20 bg-[#070E1D] px-6 py-3">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'bg-[#D6B26C] text-[#101E3A]'
                  : 'text-[#DCE2EE] hover:bg-[#16274B] hover:text-[#FBE6B2]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        {/* Scrollable Editor Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {tab === 'photos' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Front Couple Photo */}
              <div className="rounded-xl border border-[#D6B26C]/25 bg-[#0B152B] p-5 space-y-4">
                <div>
                  <h3 className="font-display text-2xl font-semibold text-[#FBE6B2]">
                    मुख्य फ्रंट फोटो (लड़का-लड़की / वर-वधू)
                  </h3>
                  <p className="text-xs text-[#9EB0CE]">
                    यह फोटो आपकी पत्रिका के सबसे ऊपर फ्रंट मेहराब फ्रेम में मुख्य रूप से दिखाई देगी।
                  </p>
                </div>

                <div className="aspect-[4/3] w-full overflow-hidden rounded-t-[90px] rounded-b-xl border-2 border-[#D6B26C]/50 bg-[#070E1D]">
                  <img
                    src={heroPhotoBase64 || form.heroImageUrl}
                    alt="वर-वधू फ्रंट फोटो"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover object-top"
                  />
                </div>

                <input
                  ref={heroInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      readImageFile(file, (dataUrl) => {
                        setCropTarget({ target: 'hero', src: dataUrl });
                      });
                    }
                    e.target.value = '';
                  }}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => heroInputRef.current?.click()}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#D6B26C] px-4 py-2.5 text-xs font-semibold text-[#101E3A] hover:bg-[#E5C787]"
                  >
                    <Camera className="h-4 w-4" />
                    <span>
                      {heroPhotoBase64 ? 'नई फोटो चुनें' : 'लड़का-लड़की फोटो अपलोड करें'}
                    </span>
                  </button>

                  {(heroPhotoBase64 || form.heroImageUrl) && (
                    <button
                      type="button"
                      onClick={() =>
                        setCropTarget({
                          target: 'hero',
                          src: heroPhotoBase64 || form.heroImageUrl,
                        })
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#D6B26C]/50 bg-[#101E3A] px-3.5 py-2.5 text-xs font-semibold text-[#FBE6B2] hover:border-[#D6B26C]"
                    >
                      <SlidersHorizontal className="h-4 w-4 text-[#D6B26C]" />
                      <span>क्रॉप व रीसाइज़</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Dulhan / Story Photo */}
              <div className="rounded-xl border border-[#D6B26C]/25 bg-[#0B152B] p-5 space-y-4">
                <div>
                  <h3 className="font-display text-2xl font-semibold text-[#FBE6B2]">
                    दुल्हन पोर्ट्रेट / कहानी फोटो
                  </h3>
                  <p className="text-xs text-[#9EB0CE]">
                    यह फोटो &ldquo;हमारी कहानी&rdquo; सेक्शन और गैलरी में दिखाई देती है।
                  </p>
                </div>

                <div className="aspect-[4/3] w-full overflow-hidden rounded-xl border border-[#D6B26C]/35 bg-[#070E1D]">
                  <img
                    src={bridePhotoBase64 || form.bridePhotoUrl || form.storyImageUrl}
                    alt="दुल्हन पोर्ट्रेट"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover object-top"
                  />
                </div>

                <input
                  ref={brideInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      readImageFile(file, (dataUrl) => {
                        setCropTarget({ target: 'bride', src: dataUrl });
                      });
                    }
                    e.target.value = '';
                  }}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => brideInputRef.current?.click()}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-[#D6B26C]/50 bg-[#101E3A] px-4 py-2.5 text-xs font-semibold text-[#FBE6B2] hover:border-[#D6B26C]"
                  >
                    <Camera className="h-4 w-4 text-[#D6B26C]" />
                    <span>
                      {bridePhotoBase64 ? 'नई दुल्हन फोटो चुनें' : 'दुल्हन की फोटो अपलोड करें'}
                    </span>
                  </button>

                  {(bridePhotoBase64 || form.bridePhotoUrl || form.storyImageUrl) && (
                    <button
                      type="button"
                      onClick={() =>
                        setCropTarget({
                          target: 'bride',
                          src:
                            bridePhotoBase64 ||
                            form.bridePhotoUrl ||
                            form.storyImageUrl,
                        })
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#D6B26C]/45 bg-[#070E1D] px-3.5 py-2.5 text-xs font-semibold text-[#D6B26C] hover:border-[#D6B26C]"
                    >
                      <SlidersHorizontal className="h-4 w-4" />
                      <span>क्रॉप</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'patrika' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className={labelCls}>स्टूडियो / ब्रांड नाम</label>
                <input
                  type="text"
                  value={form.studioName}
                  onChange={(e) => setForm({ ...form, studioName: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>शीर्ष मंगलाचरण (Top Mantra)</label>
                <input
                  type="text"
                  value={form.invocationTop ?? '|| श्री गणेशाय नमः ||'}
                  onChange={(e) => setForm({ ...form, invocationTop: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>मुख्य रिबन शीर्षक (Patrika Title)</label>
                <input
                  type="text"
                  value={form.patrikaTitle ?? 'शुभ विवाह'}
                  onChange={(e) => setForm({ ...form, patrikaTitle: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
                <label className={labelCls}>ऊपरी आमंत्रण वाक्य (Invitation Lead)</label>
                <textarea
                  rows={2}
                  value={form.invitationLead}
                  onChange={(e) => setForm({ ...form, invitationLead: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div className="space-y-1.5">
                <label className={labelCls}>वर लेबल (Groom Label)</label>
                <input
                  type="text"
                  value={form.groomLabel ?? 'वर (हमारे सुपुत्र)'}
                  onChange={(e) => setForm({ ...form, groomLabel: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>वर का नाम (Groom Name)</label>
                <input
                  type="text"
                  value={form.groomName}
                  onChange={(e) => setForm({ ...form, groomName: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>मध्य शब्द (संग / का / Weds)</label>
                <input
                  type="text"
                  value={form.coupleConnector ?? 'संग'}
                  onChange={(e) => setForm({ ...form, coupleConnector: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div className="space-y-1.5">
                <label className={labelCls}>कन्या लेबल (Bride Label)</label>
                <input
                  type="text"
                  value={form.brideLabel ?? 'कन्या (सुपुत्री)'}
                  onChange={(e) => setForm({ ...form, brideLabel: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>कन्या का नाम (Bride Name)</label>
                <input
                  type="text"
                  value={form.brideName}
                  onChange={(e) => setForm({ ...form, brideName: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>टैगलाइन (Tagline)</label>
                <input
                  type="text"
                  value={form.tagline}
                  onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className={labelCls}>
                    वर के माता-पिता का नाम (ऊपर पिता, नीचे माता)
                  </label>
                  <textarea
                    rows={2}
                    placeholder={'सुपुत्र : श्री पिता जी\nएवं श्रीमती माता जी'}
                    value={form.groomParentsText ?? ''}
                    onChange={(e) =>
                      setForm({ ...form, groomParentsText: e.target.value })
                    }
                    className={`${inputCls} resize-none leading-relaxed`}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className={labelCls}>
                    वधू के माता-पिता का नाम (ऊपर पिता, नीचे माता)
                  </label>
                  <textarea
                    rows={2}
                    placeholder={'सुपुत्री : श्री पिता जी\nएवं श्रीमती माता जी'}
                    value={form.brideParentsText ?? ''}
                    onChange={(e) =>
                      setForm({ ...form, brideParentsText: e.target.value })
                    }
                    className={`${inputCls} resize-none leading-relaxed`}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className={labelCls}>वर का समस्त परिवार (माता-पिता के नीचे)</label>
                  <input
                    type="text"
                    placeholder="समस्त निषाद परिवार"
                    value={form.groomFamilyText ?? ''}
                    onChange={(e) =>
                      setForm({ ...form, groomFamilyText: e.target.value })
                    }
                    className={inputCls}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className={labelCls}>वधू का समस्त परिवार (माता-पिता के नीचे)</label>
                  <input
                    type="text"
                    placeholder="समस्त साहू परिवार"
                    value={form.brideFamilyText ?? ''}
                    onChange={(e) =>
                      setForm({ ...form, brideFamilyText: e.target.value })
                    }
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
                <label className={labelCls}>शुभेच्छु / परिवार हस्ताक्षर (Footer Sign-Off)</label>
                <input
                  type="text"
                  value={form.familySignOff}
                  onChange={(e) => setForm({ ...form, familySignOff: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
                <label className={labelCls}>आशीर्वाद व निमंत्रण संदेश (Blessing Paragraph)</label>
                <textarea
                  rows={2}
                  value={
                    form.patrikaBlessingNote ??
                    'के साथ पावन बंधन में बंधने जा रहे हैं, जिसमें आपकी उपस्थिति और आशीर्वाद हमारे लिए अमूल्य होगा। कृपया इस मंगल अवसर पर पधारकर हमें अनुगृहीत करें।'
                  }
                  onChange={(e) =>
                    setForm({ ...form, patrikaBlessingNote: e.target.value })
                  }
                  className={inputCls}
                />
              </div>

              <div className="space-y-1.5">
                <label className={labelCls}>बायां कलश संदेश (Left Welcome)</label>
                <input
                  type="text"
                  value={
                    form.welcomeLeftNote ??
                    'शुभ विवाह के इस पावन अवसर पर आप सभी का हार्दिक स्वागत एवं अभिनंदन है।'
                  }
                  onChange={(e) => setForm({ ...form, welcomeLeftNote: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>दायां कलश संदेश (Right Welcome)</label>
                <input
                  type="text"
                  value={
                    form.welcomeRightNote ?? 'आपका आगमन ही हमारे लिए शुभ होगा।'
                  }
                  onChange={(e) => setForm({ ...form, welcomeRightNote: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>निचला आमंत्रण बैज (Closing Banner)</label>
                <input
                  type="text"
                  value={form.closingSignText ?? '|| सादर आमंत्रण ||'}
                  onChange={(e) => setForm({ ...form, closingSignText: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {tab === 'family' && (
            <div className="space-y-5">
              {/* Dynamic Section Counter & Quick-Add Presets */}
              <div className="rounded-xl border border-[#D6B26C]/30 bg-[#0B152B] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#FBE6B2]">
                      परिवारजन भाग ({familySectionsList.length} / 15 भाग)
                    </p>
                    <p className="text-xs text-[#9EB0CE]">
                      अपनी सुविधानुसार भाग कम या ज़्यादा (2, 3, 5, 6, 10 या 15 तक) करें — विनीत, स्वागत उत्सव, ननिहाल पक्ष आदि।
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={familySectionsList.length >= 15}
                    onClick={() => addFamilySection()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#D6B26C] px-3.5 py-2 text-xs font-semibold text-[#101E3A] hover:bg-[#E5C787] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>कस्टम भाग जोड़ें</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {FAMILY_SECTION_PRESETS.map((preset) => (
                    <button
                      key={preset.title}
                      type="button"
                      disabled={familySectionsList.length >= 15}
                      onClick={() => addFamilySection(preset)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D6B26C]/35 bg-[#070E1D] px-2.5 py-1.5 text-xs font-medium text-[#FBE6B2] hover:border-[#D6B26C] hover:bg-[#101E3A] disabled:opacity-50"
                    >
                      <Plus className="h-3 w-3 text-[#D6B26C]" />
                      <span>{preset.title}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {familySectionsList.map((sec, sIdx) => {
                  const list = sec.members ?? [];
                  return (
                    <div
                      key={sec.id || sIdx}
                      className="rounded-xl border border-[#D6B26C]/25 bg-[#0B152B] p-4 space-y-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#D6B26C]">
                            भाग {String(sIdx + 1).padStart(2, '0')}
                          </span>
                          <div className="flex items-center gap-1">
                            {familySectionsList.length > 1 && (
                              <>
                                <button
                                  type="button"
                                  disabled={sIdx === 0}
                                  onClick={() => moveFamilySection(sIdx, -1)}
                                  aria-label="भाग ऊपर ले जाएं"
                                  className="rounded border border-[#D6B26C]/25 p-1 text-[#9EB0CE] hover:text-[#FBE6B2] disabled:opacity-35"
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={sIdx === familySectionsList.length - 1}
                                  onClick={() => moveFamilySection(sIdx, 1)}
                                  aria-label="भाग नीचे ले जाएं"
                                  className="rounded border border-[#D6B26C]/25 p-1 text-[#9EB0CE] hover:text-[#FBE6B2] disabled:opacity-35"
                                >
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                updateFamilySectionMembers(sIdx, [
                                  ...list,
                                  { relation: 'चाचा जी', name: '' },
                                ])
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-[#D6B26C] px-2.5 py-1 text-xs font-semibold text-[#101E3A]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>सदस्य</span>
                            </button>
                            {familySectionsList.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeFamilySection(sIdx)}
                                aria-label="पूरा भाग हटाएं"
                                title="पूरा भाग हटाएं"
                                className="rounded border border-[#D6B26C]/25 p-1 text-[#9EB0CE] hover:border-red-400/50 hover:text-red-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <input
                          type="text"
                          value={sec.title}
                          onChange={(e) =>
                            updateFamilySection(sIdx, { title: e.target.value })
                          }
                          placeholder="भाग का शीर्षक (जैसे: विनीत, स्वागत उत्सव)"
                          className="w-full rounded-lg border border-[#D6B26C]/30 bg-[#070E1D] px-3 py-1.5 font-display text-lg font-semibold text-[#FBE6B2]"
                        />
                        <input
                          type="text"
                          value={sec.subtitle ?? ''}
                          onChange={(e) =>
                            updateFamilySection(sIdx, { subtitle: e.target.value })
                          }
                          placeholder="संक्षिप्त विवरण"
                          className="w-full rounded-lg border border-[#D6B26C]/20 bg-[#070E1D] px-3 py-1.5 text-xs text-[#9EB0CE]"
                        />
                      </div>

                      <div className="space-y-2.5">
                        {list.map((member, idx) => {
                          const isPreset = RELATION_PRESETS.includes(member.relation);
                          return (
                            <div
                              key={idx}
                              className="rounded-lg border border-[#D6B26C]/15 bg-[#070E1D] p-2.5 space-y-2"
                            >
                              <div className="flex items-center gap-1.5">
                                <select
                                  value={isPreset ? member.relation : '__custom__'}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const next = [...list];
                                    next[idx] = {
                                      ...member,
                                      relation: val === '__custom__' ? '' : val,
                                    };
                                    updateFamilySectionMembers(sIdx, next);
                                  }}
                                  aria-label="रिश्ता चुनें"
                                  className="flex-1 rounded border border-[#D6B26C]/25 bg-[#0B152B] px-2 py-1 text-xs text-[#D6B26C]"
                                >
                                  {RELATION_PRESETS.map((rel) => (
                                    <option key={rel} value={rel}>
                                      {rel}
                                    </option>
                                  ))}
                                  <option value="__custom__">अन्य (कस्टम)</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateFamilySectionMembers(
                                      sIdx,
                                      list.filter((_, i) => i !== idx)
                                    )
                                  }
                                  aria-label="हटाएं"
                                  className="p-1 text-[#9EB0CE] hover:text-red-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              {!isPreset && (
                                <input
                                  type="text"
                                  placeholder="संबंध (जैसे: मौसा जी)"
                                  value={member.relation}
                                  onChange={(e) => {
                                    const next = [...list];
                                    next[idx] = { ...member, relation: e.target.value };
                                    updateFamilySectionMembers(sIdx, next);
                                  }}
                                  className="w-full rounded border border-[#D6B26C]/20 bg-[#0B152B] px-2.5 py-1 text-xs text-[#D6B26C]"
                                />
                              )}

                              <input
                                type="text"
                                placeholder="पूरा नाम"
                                value={member.name}
                                onChange={(e) => {
                                  const next = [...list];
                                  next[idx] = { ...member, name: e.target.value };
                                  updateFamilySectionMembers(sIdx, next);
                                }}
                                className="w-full rounded border border-[#D6B26C]/20 bg-[#0B152B] px-2.5 py-1.5 text-xs text-[#FBE6B2]"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'venue' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className={labelCls}>विवाह दिनांक (Display Date)</label>
                <input
                  type="text"
                  value={form.weddingDateDisplay}
                  onChange={(e) => setForm({ ...form, weddingDateDisplay: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>दिन (Day)</label>
                <input
                  type="text"
                  value={form.weddingDay}
                  onChange={(e) => setForm({ ...form, weddingDay: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>समय (Time Display)</label>
                <input
                  type="text"
                  value={form.weddingTimeDisplay ?? ''}
                  onChange={(e) => setForm({ ...form, weddingTimeDisplay: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>काउंटडाउन दिनांक-समय (YYYY-MM-DDTHH:mm:ss)</label>
                <input
                  type="text"
                  value={form.weddingDateISO}
                  onChange={(e) => setForm({ ...form, weddingDateISO: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>विवाह स्थल का नाम (Venue Name)</label>
                <input
                  type="text"
                  value={form.venueName}
                  onChange={(e) => setForm({ ...form, venueName: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>शहर / जिला (City)</label>
                <input
                  type="text"
                  value={form.venueCity}
                  onChange={(e) => setForm({ ...form, venueCity: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
                <label className={labelCls}>पूरा पता (Full Venue Address)</label>
                <input
                  type="text"
                  value={form.venueAddress}
                  onChange={(e) => setForm({ ...form, venueAddress: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>संपर्क फ़ोन नंबर</label>
                <input
                  type="text"
                  value={form.contactPhone}
                  onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>WhatsApp नंबर (देश कोड सहित, जैसे 91...)</label>
                <input
                  type="text"
                  value={form.whatsappNumber}
                  onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {tab === 'events' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#D6B26C]">
                  सभी मांगलिक कार्यक्रम ({(form.events ?? []).length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      events: [
                        ...(prev.events ?? []),
                        {
                          id: `ev-${Date.now()}`,
                          name: 'नया कार्यक्रम',
                          dateLabel: prev.weddingDateDisplay,
                          timeLabel: 'शाम 07:00 बजे',
                          venue: prev.venueName,
                          dressCode: 'पारंपरिक परिधान',
                          description: 'परिवार और मित्रों के साथ पावन उत्सव।',
                          imageUrl: prev.heroImageUrl,
                        },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#D6B26C] px-3.5 py-2 text-xs font-semibold text-[#101E3A]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>नया कार्यक्रम जोड़ें</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(form.events ?? []).map((ev, index) => (
                  <div
                    key={ev.id || index}
                    className="rounded-xl border border-[#D6B26C]/25 bg-[#0B152B] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={ev.name}
                        onChange={(e) => updateEvent(index, { name: e.target.value })}
                        placeholder="कार्यक्रम का नाम"
                        className="w-full rounded border border-[#D6B26C]/25 bg-[#070E1D] px-3 py-1.5 font-display text-lg font-semibold text-[#FBE6B2]"
                      />
                      {(form.events ?? []).length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              events: (prev.events ?? []).filter((_, i) => i !== index),
                            }))
                          }
                          aria-label="कार्यक्रम हटाएं"
                          className="p-1.5 text-[#9EB0CE] hover:text-red-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={ev.dateLabel}
                        onChange={(e) => updateEvent(index, { dateLabel: e.target.value })}
                        placeholder="तिथि"
                        className="rounded border border-[#D6B26C]/20 bg-[#070E1D] px-2.5 py-1.5 text-xs text-[#DCE2EE]"
                      />
                      <input
                        type="text"
                        value={ev.timeLabel}
                        onChange={(e) => updateEvent(index, { timeLabel: e.target.value })}
                        placeholder="समय"
                        className="rounded border border-[#D6B26C]/20 bg-[#070E1D] px-2.5 py-1.5 text-xs text-[#DCE2EE]"
                      />
                      <input
                        type="text"
                        value={ev.venue}
                        onChange={(e) => updateEvent(index, { venue: e.target.value })}
                        placeholder="स्थान"
                        className="rounded border border-[#D6B26C]/20 bg-[#070E1D] px-2.5 py-1.5 text-xs text-[#DCE2EE]"
                      />
                      <input
                        type="text"
                        value={ev.dressCode ?? ''}
                        onChange={(e) => updateEvent(index, { dressCode: e.target.value })}
                        placeholder="परिधान (Dress Code)"
                        className="rounded border border-[#D6B26C]/20 bg-[#070E1D] px-2.5 py-1.5 text-xs text-[#DCE2EE]"
                      />
                    </div>

                    <textarea
                      rows={2}
                      value={ev.description}
                      onChange={(e) => updateEvent(index, { description: e.target.value })}
                      placeholder="कार्यक्रम का विवरण..."
                      className="w-full rounded border border-[#D6B26C]/20 bg-[#070E1D] px-2.5 py-1.5 text-xs text-[#DCE2EE]"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'gallery' && (
            <div className="space-y-6">
              {/* Upload New Photo to Gallery */}
              <div className="rounded-xl border border-[#D6B26C]/25 bg-[#0B152B] p-5 space-y-4">
                <h3 className="font-display text-xl font-semibold text-[#FBE6B2]">
                  गैलरी में नई फोटो जोड़ें
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    placeholder="फोटो शीर्षक"
                    value={newGalleryTitle}
                    onChange={(e) => setNewGalleryTitle(e.target.value)}
                    className={inputCls}
                  />
                  <input
                    type="text"
                    placeholder="कैप्शन"
                    value={newGalleryCaption}
                    onChange={(e) => setNewGalleryCaption(e.target.value)}
                    className={inputCls}
                  />
                  <input
                    type="text"
                    placeholder="श्रेणी (जैसे: Haldi, Couple)"
                    value={newGalleryCategory}
                    onChange={(e) => setNewGalleryCategory(e.target.value)}
                    className={inputCls}
                  />
                </div>

                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      readImageFile(file, (dataUrl, mime) => {
                        setNewGalleryBase64(dataUrl);
                        setNewGalleryMime(mime);
                      });
                    }
                    e.target.value = '';
                  }}
                />

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#D6B26C]/45 bg-[#101E3A] px-4 py-2 text-xs font-semibold text-[#FBE6B2] hover:border-[#D6B26C]"
                  >
                    <ImagePlus className="h-4 w-4 text-[#D6B26C]" />
                    <span>{newGalleryBase64 ? 'फोटो चुनी गई (बदलें)' : 'नई फोटो चुनें'}</span>
                  </button>
                  {newGalleryBase64 && (
                    <span className="text-xs text-[#D6B26C]">
                      सेव बटन दबाने पर यह फोटो गैलरी में जुड़ जाएगी।
                    </span>
                  )}
                </div>
              </div>

              {/* Replace or Edit Existing Gallery Photos & Captions */}
              <input
                ref={galleryReplaceInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  const targetItem = pendingGalleryReplaceRef.current;
                  e.target.value = '';
                  if (file && targetItem) {
                    readImageFile(file, (dataUrl) => {
                      setCropTarget({
                        target: 'gallery-item',
                        src: dataUrl,
                        itemId: targetItem.id,
                        defaultAspect: targetItem.aspect === 'wide' ? '16:9' : '4:3',
                      });
                    });
                  }
                }}
              />

              <div className="space-y-2">
                <h3 className="font-display text-lg font-semibold text-[#FBE6B2]">
                  मौजूदा गैलरी इमेज बदलें व एडिट करें
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(form.gallery ?? []).map((item, idx) => {
                    const replaced = galleryReplacements[item.id];
                    const previewSrc = replaced?.base64 || item.imageUrl;
                    return (
                      <div
                        key={item.id}
                        className="flex gap-3 rounded-xl border border-[#D6B26C]/25 bg-[#0B152B] p-3.5"
                      >
                        <div className="shrink-0 space-y-1.5">
                          <img
                            src={previewSrc}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="h-24 w-24 rounded-lg border border-[#D6B26C]/30 object-cover object-top"
                          />
                          {replaced && (
                            <div className="rounded bg-emerald-950/70 px-1.5 py-0.5 text-center text-[10px] font-medium text-emerald-300 border border-emerald-500/35">
                              नई इमेज तैयार
                            </div>
                          )}
                        </div>

                        <div className="flex-1 min-w-0 space-y-2">
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) => updateGalleryItem(idx, { title: e.target.value })}
                            placeholder="शीर्षक"
                            className="w-full rounded border border-[#D6B26C]/20 bg-[#070E1D] px-2.5 py-1 text-xs font-medium text-[#FBE6B2]"
                          />
                          <input
                            type="text"
                            value={item.caption}
                            onChange={(e) => updateGalleryItem(idx, { caption: e.target.value })}
                            placeholder="कैप्शन"
                            className="w-full rounded border border-[#D6B26C]/20 bg-[#070E1D] px-2.5 py-1 text-xs text-[#9EB0CE]"
                          />
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                pendingGalleryReplaceRef.current = item;
                                galleryReplaceInputRef.current?.click();
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D6B26C]/45 bg-[#101E3A] px-2.5 py-1 text-xs font-semibold text-[#FBE6B2] hover:border-[#D6B26C]"
                            >
                              <Camera className="h-3 w-3 text-[#D6B26C]" />
                              <span>इमेज बदलें</span>
                            </button>

                            {previewSrc && (
                              <button
                                type="button"
                                onClick={() =>
                                  setCropTarget({
                                    target: 'gallery-item',
                                    src: previewSrc,
                                    itemId: item.id,
                                    defaultAspect: item.aspect === 'wide' ? '16:9' : '4:3',
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-[#D6B26C]/30 bg-[#070E1D] px-2.5 py-1 text-xs font-medium text-[#DCE2EE] hover:border-[#D6B26C]"
                              >
                                <SlidersHorizontal className="h-3 w-3 text-[#D6B26C]" />
                                <span>क्रॉप / रीसाइज़</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/35 px-4 py-3 text-xs text-red-200" role="alert">
              {error}
            </div>
          )}

          {savedToast && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/35 px-4 py-3 text-xs text-emerald-200">
              सभी बदलाव सफलतापूर्वक सेव हो गए हैं और लाइव वेबसाइट पर अपडेट हो चुके हैं।
            </div>
          )}
        </div>

        {/* Sticky Footer Save Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#D6B26C]/20 bg-[#0B152B] px-6 py-4">
          <span className="text-xs text-[#9EB0CE]">
            लिंक: <span className="text-[#FBE6B2]">/?wedding={project.slug}</span>
          </span>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#D6B26C]/30 px-4 py-2.5 text-xs font-medium text-[#DCE2EE] hover:border-[#D6B26C]"
            >
              बंद करें
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={handleSaveChanges}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D6B26C] px-6 py-2.5 text-xs font-semibold text-[#101E3A] hover:bg-[#E5C787] disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>सेव हो रहा है...</span>
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  <span>सभी बदलाव सेव करें</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <PhotoCropResizeModal
        open={Boolean(cropTarget)}
        imageSrc={cropTarget?.src || ''}
        title={
          cropTarget?.target === 'bride'
            ? 'दुल्हन फोटो क्रॉप व रिसाइज़ करें'
            : cropTarget?.target === 'gallery-item'
              ? 'गैलरी फोटो क्रॉप व रिसाइज़ करें'
              : 'फ्रंट फोटो क्रॉप व रिसाइज़ करें'
        }
        defaultAspect={cropTarget?.defaultAspect || '4:3'}
        showArchMask={cropTarget?.target === 'hero'}
        confirmLabel="फोटो सेट करें"
        onCancel={() => setCropTarget(null)}
        onConfirm={(dataUrl, mime) => {
          if (cropTarget?.target === 'hero') {
            setHeroPhotoBase64(dataUrl);
            setHeroPhotoMime(mime);
          } else if (cropTarget?.target === 'bride') {
            setBridePhotoBase64(dataUrl);
            setBridePhotoMime(mime);
          } else if (cropTarget?.target === 'gallery-item' && cropTarget.itemId) {
            const targetId = cropTarget.itemId;
            setGalleryReplacements((prev) => ({
              ...prev,
              [targetId]: { base64: dataUrl, mime },
            }));
          }
          setCropTarget(null);
        }}
      />
    </div>
  );
};
