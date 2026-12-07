import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Expand,
  Film,
  Loader2,
  Pause,
  Pencil,
  Play,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { GalleryItem, WeddingProject } from '../types/wedding.ts';
import { getCreatorKey } from '../utils/creatorStorage.ts';
import { PhotoCropResizeModal } from './PhotoCropResizeModal.tsx';
import type { EditorTab } from './ProjectEditorModal.tsx';

interface GallerySectionProps {
  project: WeddingProject;
  canEdit: boolean;
  authToken?: string | null;
  onOpenEditor: (tab?: EditorTab) => void;
  onProjectUpdated: (updated: WeddingProject) => void;
}

export const GallerySection: React.FC<GallerySectionProps> = ({
  project,
  canEdit,
  authToken,
  onOpenEditor,
  onProjectUpdated,
}) => {
  const [filter, setFilter] = useState<'all' | 'photo' | 'reel'>('all');
  const [activePhotoIndex, setActivePhotoIndex] = useState<number | null>(null);
  const [reelOpen, setReelOpen] = useState(false);
  const [reelSceneIdx, setReelSceneIdx] = useState(0);
  const [reelPlaying, setReelPlaying] = useState(true);
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});
  const [uploadingItemId, setUploadingItemId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [cropTarget, setCropTarget] = useState<{
    item: GalleryItem;
    src: string;
  } | null>(null);

  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const pendingReplaceItemRef = useRef<GalleryItem | null>(null);

  const items = project.gallery.filter((item) =>
    filter === 'all' ? true : item.type === filter
  );

  useEffect(() => {
    setActivePhotoIndex(null);
    setReelOpen(false);
    setFailedIds({});
    setUploadError('');
    setCropTarget(null);
  }, [project.slug]);

  const handleReplaceFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetItem = pendingReplaceItemRef.current;
    e.target.value = '';
    if (!file || !targetItem) return;

    setUploadError('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCropTarget({ item: targetItem, src: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const uploadGalleryReplacement = async (dataUrl: string, mimeType: string) => {
    if (!cropTarget) return;
    const itemId = cropTarget.item.id;
    setUploadError('');
    setUploadingItemId(itemId);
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
        `/api/projects/${encodeURIComponent(project.slug)}/gallery-photo`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            itemId,
            imageBase64: dataUrl,
            mimeType: mimeType || 'image/jpeg',
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'फोटो अपलोड नहीं हो सकी।');
      }
      setFailedIds((prev) => ({ ...prev, [itemId]: false }));
      setCropTarget(null);
      onProjectUpdated(data.project);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'गैलरी फोटो बदलने में समस्या आई।'
      );
      throw err;
    } finally {
      setUploadingItemId(null);
    }
  };

  useEffect(() => {
    if (!reelOpen || !reelPlaying) return;
    const interval = window.setInterval(() => {
      setReelSceneIdx((prev) => (prev + 1) % project.gallery.length);
    }, 3600);
    return () => window.clearInterval(interval);
  }, [reelOpen, reelPlaying, project.gallery.length]);

  useEffect(() => {
    if (activePhotoIndex === null && !reelOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActivePhotoIndex(null);
        setReelOpen(false);
      } else if (activePhotoIndex !== null && e.key === 'ArrowRight') {
        setActivePhotoIndex((prev) =>
          prev === null ? null : (prev + 1) % items.length
        );
      } else if (activePhotoIndex !== null && e.key === 'ArrowLeft') {
        setActivePhotoIndex((prev) =>
          prev === null ? null : (prev - 1 + items.length) % items.length
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePhotoIndex, reelOpen, items.length]);

  const handleItemClick = (item: GalleryItem, idx: number) => {
    if (item.type === 'reel') {
      const fullIdx = project.gallery.findIndex((g) => g.id === item.id);
      setReelSceneIdx(fullIdx >= 0 ? fullIdx : 0);
      setReelPlaying(true);
      setReelOpen(true);
    } else {
      setActivePhotoIndex(idx);
    }
  };

  const activeLightboxItem =
    activePhotoIndex !== null ? items[activePhotoIndex] ?? null : null;
  const activeReelItem = project.gallery[reelSceneIdx] ?? project.gallery[0];

  return (
    <section id="gallery" className="border-b border-[#D6B26C]/20 bg-[#0B152B] py-20">
      <div className="mx-auto max-w-[1380px] px-6 space-y-10">
        {/* Header + Filter Controls */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2">
            <motion.p
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.45 }}
              className="text-xs font-medium tracking-wide text-[#D6B26C]"
            >
              03. यादों की झलक और प्री-वेडिंग रील्स
            </motion.p>
            <motion.h2
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.55, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-[#FBE6B2] animate-headline-glow"
              style={{ textWrap: 'balance' }}
            >
              खूबसूरत पल और सिनेमैटिक झलकियां
            </motion.h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-1 rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] p-1">
              {[
                { key: 'all', label: 'सभी' },
                { key: 'photo', label: 'फ़ोटो' },
                { key: 'reel', label: 'सिनेमैटिक रील्स' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilter(tab.key as 'all' | 'photo' | 'reel')}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    filter === tab.key
                      ? 'bg-[#D6B26C] text-[#101E3A]'
                      : 'text-[#DCE2EE] hover:text-[#FBE6B2]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {canEdit && (
              <button
                type="button"
                onClick={() => onOpenEditor('gallery')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/45 bg-[#16274B] px-3.5 py-2 text-xs font-semibold text-[#D6B26C] hover:border-[#D6B26C] transition-colors whitespace-nowrap shrink-0"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>गैलरी एडिट करें</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setReelSceneIdx(0);
                setReelPlaying(true);
                setReelOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-[#D6B26C]/45 bg-[#16274B] px-4 py-2 text-xs font-semibold text-[#FBE6B2] hover:border-[#D6B26C] transition-colors whitespace-nowrap shrink-0"
            >
              <Film className="h-3.5 w-3.5 text-[#D6B26C]" />
              <span>वेडिंग फ़िल्म देखें</span>
            </button>
          </div>
        </div>

        {canEdit && (
          <input
            ref={replaceInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleReplaceFileSelect}
          />
        )}

        {uploadError && (
          <div
            className="rounded-lg border border-red-500/40 bg-red-950/35 px-4 py-2.5 text-xs text-red-200"
            role="alert"
          >
            {uploadError}
          </div>
        )}

        {/* Media-First Bento Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {items.map((item, idx) => {
            const isLead = item.aspect === 'wide' && idx === 0 && filter === 'all';
            const isBusy = uploadingItemId === item.id;
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => handleItemClick(item, idx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleItemClick(item, idx);
                  }
                }}
                className={`group relative cursor-pointer overflow-hidden rounded-2xl border border-[#D6B26C]/20 bg-[#0B152B] text-left focus-visible:outline-2 focus-visible:outline-[#D6B26C] ${
                  isLead ? 'md:col-span-2 md:row-span-2 min-h-[340px]' : 'aspect-[4/3]'
                }`}
              >
                {!failedIds[item.id] ? (
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    onError={() => setFailedIds((prev) => ({ ...prev, [item.id]: true }))}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center p-6 text-center">
                    <span className="font-display text-2xl text-[#D6B26C]">{item.title}</span>
                  </div>
                )}

                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070E1D]/90 via-[#070E1D]/25 to-transparent" />

                {canEdit && (
                  <div
                    className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1.5"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={Boolean(uploadingItemId)}
                      onClick={() => {
                        pendingReplaceItemRef.current = item;
                        replaceInputRef.current?.click();
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D6B26C]/65 bg-[#0B152B]/90 px-2.5 py-1.5 text-xs font-semibold text-[#FBE6B2] backdrop-blur-sm hover:border-[#D6B26C] hover:bg-[#1B3466] disabled:opacity-60 whitespace-nowrap"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D6B26C]" />
                      ) : (
                        <Camera className="h-3.5 w-3.5 text-[#D6B26C]" />
                      )}
                      <span>{isBusy ? 'अपलोड...' : 'इमेज बदलें'}</span>
                    </button>

                    {!failedIds[item.id] && (
                      <button
                        type="button"
                        disabled={Boolean(uploadingItemId)}
                        onClick={() => setCropTarget({ item, src: item.imageUrl })}
                        aria-label={`${item.title} क्रॉप करें`}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#D6B26C]/50 bg-[#0B152B]/90 px-2.5 py-1.5 text-xs font-medium text-[#DCE2EE] backdrop-blur-sm hover:border-[#D6B26C] hover:text-[#FBE6B2] disabled:opacity-60 whitespace-nowrap"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5 text-[#D6B26C]" />
                        <span>क्रॉप</span>
                      </button>
                    )}
                  </div>
                )}

                <div className="absolute top-4 right-4 rounded-lg bg-[#070E1D]/75 p-2 text-[#D6B26C] backdrop-blur-sm">
                  {item.type === 'reel' ? (
                    <Play className="h-4 w-4" />
                  ) : (
                    <Expand className="h-4 w-4" />
                  )}
                </div>

                <div className="absolute bottom-4 left-5 right-5 space-y-1">
                  <div className="flex items-center gap-2 text-xs text-[#D6B26C]">
                    <span>{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.type === 'reel' ? 'Motion Preview' : 'Still Frame'}</span>
                  </div>
                  <h3 className="font-display text-xl sm:text-2xl font-medium text-[#F4F1EA]">
                    {item.title}
                  </h3>
                  <p className="text-xs text-[#DCE2EE]/80 line-clamp-1">{item.caption}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Photo Lightbox Modal */}
      {activeLightboxItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={activeLightboxItem.title}
        >
          <div className="relative w-full max-w-5xl overflow-hidden rounded-2xl border border-[#D6B26C]/25 bg-[#0B152B]">
            <div className="flex items-center justify-between border-b border-[#D6B26C]/15 px-6 py-4">
              <div>
                <h4 className="font-display text-2xl text-[#F4F1EA]">
                  {activeLightboxItem.title}
                </h4>
                <p className="text-xs text-[#9EB0CE]">
                  {activeLightboxItem.category} · {activeLightboxItem.caption}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActivePhotoIndex(null)}
                aria-label="Close lightbox"
                className="rounded-lg p-2 text-[#9EB0CE] hover:bg-[#101E3A] hover:text-[#F4F1EA]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="relative aspect-[16/10] w-full bg-[#070E1D]">
              <img
                src={activeLightboxItem.imageUrl}
                alt={activeLightboxItem.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain"
              />

              {items.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous photo"
                    onClick={() =>
                      setActivePhotoIndex((prev) =>
                        prev === null ? 0 : (prev - 1 + items.length) % items.length
                      )
                    }
                    className="absolute left-4 top-1/2 -translate-y-1/2 rounded-lg border border-[#D6B26C]/30 bg-[#070E1D]/80 p-2.5 text-[#F4F1EA] hover:border-[#D6B26C]"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next photo"
                    onClick={() =>
                      setActivePhotoIndex((prev) =>
                        prev === null ? 0 : (prev + 1) % items.length
                      )
                    }
                    className="absolute right-4 top-1/2 -translate-y-1/2 rounded-lg border border-[#D6B26C]/30 bg-[#070E1D]/80 p-2.5 text-[#F4F1EA] hover:border-[#D6B26C]"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Cinematic Motion Reel Player Modal */}
      {reelOpen && activeReelItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/92 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label="Cinematic wedding motion preview"
        >
          <div className="w-full max-w-5xl overflow-hidden rounded-2xl border border-[#D6B26C]/30 bg-[#070E1D]">
            <div className="flex items-center justify-between border-b border-[#D6B26C]/15 px-6 py-4">
              <div className="flex items-center gap-3 text-sm text-[#D6B26C]">
                <Film className="h-4 w-4" />
                <span className="font-medium text-[#F4F1EA]">
                  {project.groomName} &amp; {project.brideName} — Cinematic Reel
                </span>
              </div>
              <button
                type="button"
                onClick={() => setReelOpen(false)}
                aria-label="Close reel player"
                className="rounded-lg p-2 text-[#9EB0CE] hover:bg-[#101E3A] hover:text-[#F4F1EA]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="relative aspect-video w-full overflow-hidden bg-[#070E1D]">
              <img
                key={activeReelItem.id}
                src={activeReelItem.imageUrl}
                alt={activeReelItem.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover animate-ken-burns transition-opacity duration-700"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070E1D] via-[#070E1D]/20 to-transparent" />

              <div className="absolute bottom-6 left-8 right-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-[#D6B26C]">
                    Scene {reelSceneIdx + 1} of {project.gallery.length} · {activeReelItem.category}
                  </p>
                  <h4 className="font-display text-3xl sm:text-4xl font-semibold text-[#F4F1EA]">
                    {activeReelItem.title}
                  </h4>
                  <p className="text-sm text-[#DCE2EE]/85">{activeReelItem.caption}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setReelPlaying((p) => !p)}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#D6B26C] px-4 py-2 text-xs font-semibold text-[#0B152B] hover:bg-[#E5C787]"
                  >
                    {reelPlaying ? (
                      <>
                        <Pause className="h-3.5 w-3.5" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        <span>Play</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setReelSceneIdx((prev) => (prev + 1) % project.gallery.length)
                    }
                    className="rounded-lg border border-[#D6B26C]/30 bg-[#0B152B] px-3 py-2 text-xs font-medium text-[#F4F1EA] hover:border-[#D6B26C]"
                  >
                    Next Scene
                  </button>
                </div>
              </div>
            </div>

            {/* Scene Progress Bar */}
            <div className="grid grid-cols-5 gap-1 bg-[#0B152B] p-2">
              {project.gallery.map((scene, i) => (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => setReelSceneIdx(i)}
                  className={`h-1.5 rounded-full transition-colors ${
                    i === reelSceneIdx ? 'bg-[#D6B26C]' : 'bg-[#D6B26C]/20 hover:bg-[#D6B26C]/45'
                  }`}
                  aria-label={`Jump to scene ${i + 1}`}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      <PhotoCropResizeModal
        open={Boolean(cropTarget)}
        imageSrc={cropTarget?.src || ''}
        title={
          cropTarget
            ? `${cropTarget.item.title} — इमेज क्रॉप व रिसाइज़`
            : 'गैलरी इमेज क्रॉप व रिसाइज़'
        }
        subtitle="गैलरी कार्ड में फिट होने के लिए फोटो को ज़ूम, मूव और क्रॉप करके सेव करें।"
        defaultAspect={cropTarget?.item.aspect === 'wide' ? '16:9' : '4:3'}
        showArchMask={false}
        confirmLabel="क्रॉप व सेव करें"
        onCancel={() => setCropTarget(null)}
        onConfirm={uploadGalleryReplacement}
      />
    </section>
  );
};
