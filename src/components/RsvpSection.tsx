import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, Download, MessageCircle, Phone } from 'lucide-react';
import type { RsvpEntry, WeddingProject } from '../types/wedding.ts';
import { downloadDigitalInvite } from '../utils/inviteDownload.ts';

interface RsvpSectionProps {
  project: WeddingProject;
  onRsvpSubmitted: (entry: RsvpEntry) => void;
}

export const RsvpSection: React.FC<RsvpSectionProps> = ({
  project,
  onRsvpSubmitted,
}) => {
  const [guestName, setGuestName] = useState('');
  const [guestCount, setGuestCount] = useState(2);
  const [selectedEvents, setSelectedEvents] = useState<string[]>(() =>
    (project.events ?? []).map((e) => e.name)
  );
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedEntry, setSubmittedEntry] = useState<RsvpEntry | null>(null);
  const [downloadingInvite, setDownloadingInvite] = useState(false);

  const handleDownloadPatrika = async () => {
    if (downloadingInvite) return;
    setDownloadingInvite(true);
    try {
      await downloadDigitalInvite(project);
    } finally {
      setDownloadingInvite(false);
    }
  };

  useEffect(() => {
    setSelectedEvents((project.events ?? []).map((e) => e.name));
    setSubmittedEntry(null);
    setError('');
  }, [project.slug, project.events]);

  const toggleEvent = (name: string) => {
    setSelectedEvents((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!guestName.trim()) {
      setError('कृपया अपना पूरा नाम लिखें।');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(project.slug)}/rsvp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestName: guestName.trim(),
          guestCount,
          attendingEvents:
            selectedEvents.length > 0 ? selectedEvents : [project.events[0]?.name ?? 'Wedding'],
          message: message.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not save your RSVP.');
      }
      setSubmittedEntry(data.rsvp);
      onRsvpSubmitted(data.rsvp);
      setGuestName('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit RSVP.');
    } finally {
      setSubmitting(false);
    }
  };

  const whatsappText = encodeURIComponent(
    `${project.groomName} और ${project.brideName} को शुभ विवाह की हार्दिक शुभकामनाएं! (${project.weddingDateDisplay}, ${project.venueName})`
  );
  const whatsappUrl = `https://wa.me/${project.whatsappNumber}?text=${whatsappText}`;

  return (
    <section id="rsvp" className="bg-[#070E1D] py-20">
      <div className="mx-auto max-w-[1380px] px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Left Column: Family Hospitality & Instant Actions */}
          <div className="lg:col-span-5 space-y-6">
            <motion.p
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.45 }}
              className="text-xs font-medium tracking-wide text-[#D6B26C]"
            >
              05. स्नेह आमंत्रण एवं RSVP
            </motion.p>

            <motion.h2
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.55, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-[#FBE6B2] animate-headline-glow"
              style={{ textWrap: 'balance' }}
            >
              अपनी उपस्थिति दर्ज करें
            </motion.h2>

            <p className="text-sm sm:text-base leading-relaxed text-[#DCE2EE]/85">
              आपकी उपस्थिति और आशीर्वाद हमारे परिवार के लिए अनमोल हैं। कृपया{' '}
              <span className="text-[#FBE6B2] font-medium">{project.venueName}</span> में
              अपनी उपस्थिति की पुष्टि करें।
            </p>

            <div className="grid grid-cols-2 gap-4 border-y border-[#D6B26C]/20 py-5">
              <div>
                <div className="font-display text-3xl font-semibold text-[#FBE6B2] tabular-nums">
                  {(project.rsvps ?? []).length}
                </div>
                <div className="text-xs text-[#9EB0CE]">परिवारों की पुष्टि</div>
              </div>
              <div>
                <div className="font-display text-3xl font-semibold text-[#D6B26C] tabular-nums">
                  {(project.rsvps ?? []).reduce((sum, r) => sum + (Number(r.guestCount) || 1), 0)}
                </div>
                <div className="text-xs text-[#9EB0CE]">कुल अतिथि</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled={downloadingInvite}
                onClick={() => void handleDownloadPatrika()}
                className="inline-flex items-center gap-2 rounded-lg border border-[#D6B26C]/40 bg-[#101E3A] px-4 py-2.5 text-sm font-medium text-[#FBE6B2] hover:border-[#D6B26C] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4 text-[#D6B26C]" />
                <span>{downloadingInvite ? 'पत्रिका तैयार हो रही है...' : 'पत्रिका डाउनलोड करें'}</span>
              </button>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-[#D6B26C]/25 bg-[#101E3A] px-4 py-2.5 text-sm font-medium text-[#DCE2EE] hover:border-[#D6B26C] transition-colors whitespace-nowrap shrink-0"
              >
                <MessageCircle className="h-4 w-4 text-[#D6B26C]" />
                <span>WhatsApp शुभकामनाएं</span>
              </a>

              <a
                href={`tel:${project.contactPhone.replace(/\s+/g, '')}`}
                className="inline-flex items-center gap-2 rounded-lg border border-[#D6B26C]/25 bg-[#101E3A] px-4 py-2.5 text-sm font-medium text-[#DCE2EE] hover:border-[#D6B26C] transition-colors whitespace-nowrap shrink-0"
              >
                <Phone className="h-4 w-4 text-[#D6B26C]" />
                <span>{project.contactPhone}</span>
              </a>
            </div>
          </div>

          {/* Right Column: RSVP Form Card */}
          <div className="lg:col-span-7 rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A] p-7 sm:p-10">
            {submittedEntry ? (
              <div className="space-y-5 py-6">
                <div className="flex items-center gap-3 text-[#D6B26C]">
                  <CheckCircle2 className="h-7 w-7 shrink-0" />
                  <h3 className="font-display text-3xl font-semibold text-[#FBE6B2]">
                    धन्यवाद, {submittedEntry.guestName}
                  </h3>
                </div>
                <p className="text-sm text-[#DCE2EE]/85">
                  <span className="font-semibold text-[#FBE6B2] tabular-nums">
                    {submittedEntry.guestCount} अतिथि
                  </span>{' '}
                  के लिए आपकी उपस्थिति{' '}
                  <span className="text-[#D6B26C]">
                    {submittedEntry.attendingEvents.join(', ')}
                  </span>{' '}
                  हेतु दर्ज कर ली गई है।
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setSubmittedEntry(null)}
                    className="rounded-lg bg-[#D6B26C] px-5 py-2.5 text-sm font-semibold text-[#101E3A] hover:bg-[#E5C787] transition-colors"
                  >
                    एक और उपस्थिति दर्ज करें
                  </button>
                  <button
                    type="button"
                    disabled={downloadingInvite}
                    onClick={() => void handleDownloadPatrika()}
                    className="rounded-lg border border-[#D6B26C]/35 px-4 py-2.5 text-sm font-medium text-[#FBE6B2] hover:border-[#D6B26C] disabled:opacity-60"
                  >
                    {downloadingInvite ? 'पत्रिका तैयार हो रही है...' : 'आमंत्रण पत्रिका सेव करें'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2 space-y-2">
                    <label
                      htmlFor="rsvp-name"
                      className="block text-xs font-medium text-[#DCE2EE]"
                    >
                      आपका शुभ नाम (Your Name)
                    </label>
                    <input
                      id="rsvp-name"
                      type="text"
                      required
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="जैसे: राजेश शर्मा सपरिवार"
                      className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-4 py-3 text-sm text-[#FBE6B2] placeholder:text-[#8EA3C4] focus:border-[#D6B26C] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <label
                      htmlFor="rsvp-guests"
                      className="block text-xs font-medium text-[#DCE2EE]"
                    >
                      अतिथियों की संख्या
                    </label>
                    <select
                      id="rsvp-guests"
                      value={guestCount}
                      onChange={(e) => setGuestCount(Number(e.target.value))}
                      className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-4 py-3 text-sm text-[#FBE6B2] tabular-nums focus:border-[#D6B26C] focus:outline-none"
                    >
                      {[1, 2, 3, 4, 5, 6, 8, 10].map((num) => (
                        <option key={num} value={num}>
                          {num} अतिथि
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Ceremonies Selection */}
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-[#DCE2EE]">
                    किन कार्यक्रमों में पधारेंगे?
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {project.events.map((ev) => {
                      const active = selectedEvents.includes(ev.name);
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => toggleEvent(ev.name)}
                          className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'border-[#D6B26C] bg-[#D6B26C] text-[#101E3A]'
                              : 'border-[#D6B26C]/25 bg-[#070E1D] text-[#DCE2EE] hover:border-[#D6B26C]/60'
                          }`}
                        >
                          {ev.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="rsvp-message"
                    className="block text-xs font-medium text-[#DCE2EE]"
                  >
                    शुभकामना संदेश (ऐच्छिक)
                  </label>
                  <textarea
                    id="rsvp-message"
                    rows={3}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="वर-वधू के लिए अपना आशीर्वाद या संदेश लिखें..."
                    className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-4 py-3 text-sm text-[#FBE6B2] placeholder:text-[#8EA3C4] focus:border-[#D6B26C] focus:outline-none"
                  />
                </div>

                {error && (
                  <p className="text-xs text-red-400" role="alert">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-[#D6B26C] px-6 py-3.5 text-sm font-semibold text-[#101E3A] hover:bg-[#E5C787] disabled:opacity-60 transition-colors"
                >
                  {submitting ? 'पुष्टि हो रही है...' : 'उपस्थिति की पुष्टि करें'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
