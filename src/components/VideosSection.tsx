import React from 'react';
import { Film, PlayCircle } from 'lucide-react';
import type { WeddingVideoItem } from '../types/studio.ts';

interface VideosSectionProps {
  videos: WeddingVideoItem[];
  coupleTitle: string;
}

function formatSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export const VideosSection: React.FC<VideosSectionProps> = ({ videos, coupleTitle }) => {
  if (!videos || videos.length === 0) return null;

  return (
    <section
      id="videos"
      className="relative bg-[#070E1D] py-16 sm:py-24 px-4 sm:px-6 border-t border-[#D6B26C]/15"
    >
      <div className="mx-auto max-w-6xl">
        <div className="mb-10 sm:mb-14 text-center">
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.26em] text-[#D6B26C]">
            <Film className="h-3.5 w-3.5" />
            WEDDING CINEMA · विवाह चलचित्र
          </p>
          <h2 className="mt-3 font-display text-3xl sm:text-5xl font-semibold text-[#FBE6B2]">
            हाइलाइट वीडियो गैलरी
          </h2>
          <p className="mt-2.5 text-sm sm:text-base text-[#9EB0CE]">
            {coupleTitle} के यादगार प्री-वेडिंग टीज़र और विवाह चलचित्र
          </p>
        </div>

        <div
          className={`grid gap-6 ${
            videos.length === 1
              ? 'grid-cols-1 max-w-4xl mx-auto'
              : 'grid-cols-1 lg:grid-cols-2'
          }`}
        >
          {videos.map((video) => (
            <article
              key={video.id}
              className="overflow-hidden rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A]"
            >
              <div className="relative aspect-video bg-[#040914]">
                <video
                  controls
                  playsInline
                  preload="metadata"
                  poster={video.thumbnailUrl || undefined}
                  className="h-full w-full object-contain"
                >
                  <source
                    src={video.videoUrl}
                    type={video.mimeType || 'video/mp4'}
                  />
                  आपका ब्राउज़र वीडियो प्लेबैक का समर्थन नहीं करता।
                </video>
              </div>
              <div className="flex items-start justify-between gap-4 p-5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#D6B26C]">
                    <PlayCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{video.category || 'हाइलाइट फ़िल्म'}</span>
                  </div>
                  <h3 className="mt-1 text-lg font-semibold text-[#F4F1EA] truncate">
                    {video.title}
                  </h3>
                  {video.caption && (
                    <p className="mt-1 text-xs leading-relaxed text-[#9EB0CE]">
                      {video.caption}
                    </p>
                  )}
                </div>
                {video.sizeBytes ? (
                  <span className="shrink-0 text-xs font-medium text-[#9EB0CE] tabular-nums">
                    {formatSize(video.sizeBytes)}
                  </span>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};
