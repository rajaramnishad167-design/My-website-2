import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ExternalLink, MapPin, Navigation, Pencil, X } from 'lucide-react';
import type { WeddingProject } from '../types/wedding.ts';
import type { EditorTab } from './ProjectEditorModal.tsx';

interface EventsSectionProps {
  project: WeddingProject;
  canEdit: boolean;
  onOpenEditor: (tab?: EditorTab) => void;
}

export const EventsSection: React.FC<EventsSectionProps> = ({
  project,
  canEdit,
  onOpenEditor,
}) => {
  const [selectedId, setSelectedId] = useState<string>(project.events[0]?.id ?? '');
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setSelectedId(project.events[0]?.id ?? '');
    setFailedImages({});
  }, [project.slug, project.events]);

  useEffect(() => {
    if (!mapModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMapModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mapModalOpen]);

  const activeEvent =
    project.events.find((ev) => ev.id === selectedId) ?? project.events[0];

  const mapsQuery = encodeURIComponent(`${project.venueName}, ${project.venueCity}`);
  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${mapsQuery}`;

  return (
    <section id="events" className="border-b border-[#D6B26C]/20 bg-[#070E1D] py-20">
      <div className="mx-auto max-w-[1380px] px-6 space-y-10">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2">
            <motion.p
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.45 }}
              className="text-xs font-medium tracking-wide text-[#D6B26C]"
            >
              02. मांगलिक कार्यक्रम एवं शुभ मुहूर्त
            </motion.p>
            <motion.h2
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.55, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-[#FBE6B2] animate-headline-glow"
              style={{ textWrap: 'balance' }}
            >
              विवाह उत्सव और कार्यक्रम विवरण
            </motion.h2>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <p className="text-sm text-[#DCE2EE]/85 max-w-md">
              हल्दी, मेहंदी, सगाई, विवाह और रिसेप्शन के समय व स्थान की जानकारी{' '}
              <span className="text-[#FBE6B2] font-medium">{project.venueName}</span> पर देखें।
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={() => onOpenEditor('events')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/45 bg-[#101E3A] px-3.5 py-2 text-xs font-semibold text-[#D6B26C] hover:border-[#D6B26C] whitespace-nowrap shrink-0"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>कार्यक्रम एडिट करें</span>
              </button>
            )}
          </div>
        </div>

        {/* Interactive Ceremony Selector Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {project.events.map((ev) => {
            const isActive = ev.id === activeEvent?.id;
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => setSelectedId(ev.id)}
                className={`group text-left rounded-xl border p-4 transition-colors ${
                  isActive
                    ? 'border-[#D6B26C] bg-[#16274B]'
                    : 'border-[#D6B26C]/20 bg-[#101E3A] hover:border-[#D6B26C]/50'
                }`}
              >
                <div className="font-display text-2xl font-semibold text-[#FBE6B2] group-hover:text-[#D6B26C] transition-colors">
                  {ev.name}
                </div>
                <div className="mt-2 flex flex-col gap-0.5 text-xs text-[#9EB0CE] tabular-nums">
                  <span>{ev.dateLabel}</span>
                  <span className={isActive ? 'text-[#D6B26C] font-medium' : ''}>
                    {ev.timeLabel}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Ceremony Spotlight + Venue Map */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Selected Ceremony Card */}
          {activeEvent && (
            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-12 overflow-hidden rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A]">
              <div className="sm:col-span-5 relative min-h-[240px] bg-[#0B152B]">
                {!failedImages[activeEvent.id] ? (
                  <img
                    src={activeEvent.imageUrl}
                    alt={`${activeEvent.name} ceremony`}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, [activeEvent.id]: true }))
                    }
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center p-6 text-center">
                    <span className="font-display text-3xl text-[#D6B26C]">
                      {activeEvent.name}
                    </span>
                  </div>
                )}
              </div>

              <div className="sm:col-span-7 flex flex-col justify-between p-6 sm:p-8 space-y-5">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#D6B26C] tabular-nums">
                    <span>{activeEvent.dateLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeEvent.timeLabel}</span>
                  </div>

                  <h3 className="font-display text-3xl font-semibold text-[#FBE6B2]">
                    {activeEvent.name} Ceremony
                  </h3>

                  <p className="text-sm leading-relaxed text-[#DCE2EE]/85">
                    {activeEvent.description}
                  </p>
                </div>

                <div className="space-y-2 border-t border-[#D6B26C]/20 pt-4 text-xs text-[#9EB0CE]">
                  <div>
                    <span className="text-[#FBE6B2] font-medium">Venue: </span>
                    <span>{activeEvent.venue}</span>
                  </div>
                  {activeEvent.dressCode && (
                    <div>
                      <span className="text-[#FBE6B2] font-medium">Attire: </span>
                      <span>{activeEvent.dressCode}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Venue Map Card */}
          <div className="lg:col-span-5 flex flex-col justify-between overflow-hidden rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A]">
            {/* Custom Atmospheric Architectural Venue Map Graphic */}
            <div className="relative h-56 overflow-hidden border-b border-[#D6B26C]/25 bg-[#0B152B]">
              <svg
                viewBox="0 0 600 320"
                className="h-full w-full"
                aria-label={`Map preview for ${project.venueName}`}
              >
                <rect width="600" height="320" fill="#0B152B" />
                {/* Subtle road grid */}
                <g stroke="rgba(214, 178, 108, 0.14)" strokeWidth="1.5" fill="none">
                  <path d="M0 90 Q 180 70, 360 110 T 600 85" />
                  <path d="M0 190 Q 240 210, 420 175 T 600 205" />
                  <path d="M130 0 L 165 320" />
                  <path d="M310 0 L 295 320" />
                  <path d="M475 0 L 440 320" />
                </g>
                {/* Arterial highlight */}
                <path
                  d="M40 260 C 160 220, 260 175, 300 155 C 360 125, 470 95, 560 75"
                  stroke="rgba(214, 178, 108, 0.45)"
                  strokeWidth="3"
                  strokeDasharray="6 6"
                  fill="none"
                />
                {/* Landmark labels */}
                <text x="58" y="250" fill="#8EA3C4" fontSize="11" fontFamily="Plus Jakarta Sans">
                  City Center (9 km)
                </text>
                <text x="415" y="70" fill="#8EA3C4" fontSize="11" fontFamily="Plus Jakarta Sans">
                  Airport Road (12 km)
                </text>
                {/* Venue Pin */}
                <circle cx="300" cy="155" r="28" fill="rgba(214, 178, 108, 0.14)" />
                <circle cx="300" cy="155" r="10" fill="#D6B26C" />
                <circle cx="300" cy="155" r="4" fill="#0B152B" />
              </svg>

              <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-[#DCE2EE]">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <MapPin className="h-3.5 w-3.5 text-[#D6B26C]" />
                  {project.venueName}
                </span>
                <span className="text-[#9EB0CE]">{project.venueCity}</span>
              </div>
            </div>

            <div className="flex-1 flex flex-col justify-between p-6 space-y-4">
              <div className="space-y-1">
                <h3 className="font-display text-2xl font-semibold text-[#FBE6B2]">
                  {project.venueName}
                </h3>
                <p className="text-sm text-[#DCE2EE]/80">{project.venueAddress}</p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setMapModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#D6B26C] px-4 py-2.5 text-sm font-semibold text-[#101E3A] hover:bg-[#E5C787] transition-colors whitespace-nowrap shrink-0"
                >
                  <Navigation className="h-4 w-4" />
                  <span>View Map</span>
                </button>

                <a
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/35 bg-[#0B152B] px-4 py-2.5 text-sm font-medium text-[#FBE6B2] hover:border-[#D6B26C] transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Directions</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Venue Map Modal */}
      {mapModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Venue location map"
        >
          <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-[#D6B26C]/35 bg-[#101E3A]">
            <div className="flex items-center justify-between border-b border-[#D6B26C]/20 px-6 py-4">
              <div>
                <h4 className="font-display text-2xl font-semibold text-[#FBE6B2]">
                  {project.venueName}
                </h4>
                <p className="text-xs text-[#9EB0CE]">{project.venueAddress}</p>
              </div>
              <button
                type="button"
                onClick={() => setMapModalOpen(false)}
                aria-label="Close map modal"
                className="rounded-lg p-2 text-[#9EB0CE] hover:bg-[#101E3A] hover:text-[#F4F1EA] transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="aspect-video w-full overflow-hidden rounded-xl border border-[#D6B26C]/20 bg-[#070E1D]">
                <iframe
                  title={`Map for ${project.venueName}`}
                  src={`https://maps.google.com/maps?q=${mapsQuery}&t=&z=14&ie=UTF8&iwloc=&output=embed`}
                  className="h-full w-full border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-[#9EB0CE]">
                <span>Valet parking and guest hospitality desk available at Main Porch.</span>
                <a
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-[#D6B26C] hover:underline"
                >
                  <span>Open in Google Maps</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
