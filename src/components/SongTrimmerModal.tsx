import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Music, Pause, Play, Scissors, Trash2, Upload, X } from 'lucide-react';
import type { WeddingProject } from '../types/wedding.ts';
import { getCreatorKey } from '../utils/creatorStorage.ts';

interface SongTrimmerModalProps {
  open: boolean;
  project: WeddingProject;
  authToken?: string | null;
  onClose: () => void;
  onSongSaved: (updatedProject: WeddingProject) => void;
}

function formatSeconds(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const DEFAULT_BARS = Array.from({ length: 56 }, (_, i) =>
  0.22 + 0.55 * Math.abs(Math.sin(i * 0.42) * Math.cos(i * 0.17))
);

export const SongTrimmerModal: React.FC<SongTrimmerModalProps> = ({
  open,
  project,
  authToken,
  onClose,
  onSongSaved,
}) => {
  const [title, setTitle] = useState(project.weddingSong?.title ?? '');
  const [audioDataUrl, setAudioDataUrl] = useState<string>('');
  const [audioMime, setAudioMime] = useState<string>('audio/mpeg');
  const [previewSrc, setPreviewSrc] = useState<string>(project.weddingSong?.url ?? '');
  const [durationSec, setDurationSec] = useState<number>(
    project.weddingSong?.durationSec ?? 60
  );
  const [startSec, setStartSec] = useState<number>(project.weddingSong?.startSec ?? 0);
  const [endSec, setEndSec] = useState<number>(project.weddingSong?.endSec ?? 30);
  const [waveformBars, setWaveformBars] = useState<number[]>(DEFAULT_BARS);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [currentPlaySec, setCurrentPlaySec] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (open) {
      setTitle(project.weddingSong?.title ?? '');
      setPreviewSrc(project.weddingSong?.url ?? '');
      setAudioDataUrl('');
      setDurationSec(project.weddingSong?.durationSec ?? 60);
      setStartSec(project.weddingSong?.startSec ?? 0);
      setEndSec(project.weddingSong?.endSec ?? 30);
      setCurrentPlaySec(project.weddingSong?.startSec ?? 0);
      setError('');
      setPreviewPlaying(false);
    } else if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      setPreviewPlaying(false);
    }
  }, [open, project.slug, project.weddingSong]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    const audio = previewAudioRef.current;
    if (!audio) return;
    const onTimeUpdate = () => {
      setCurrentPlaySec(audio.currentTime);
      if (audio.currentTime >= endSec) {
        audio.currentTime = startSec;
      }
    };
    audio.addEventListener('timeupdate', onTimeUpdate);
    return () => audio.removeEventListener('timeupdate', onTimeUpdate);
  }, [startSec, endSec, previewSrc]);

  if (!open) return null;

  const computeWaveformFromFile = async (file: File) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const buffer = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(buffer);
      const rawData = decoded.getChannelData(0);
      const samples = 56;
      const blockSize = Math.max(1, Math.floor(rawData.length / samples));
      const bars: number[] = [];
      for (let i = 0; i < samples; i++) {
        let sum = 0;
        const start = i * blockSize;
        for (let j = 0; j < blockSize; j++) {
          sum += Math.abs(rawData[start + j] || 0);
        }
        bars.push(sum / blockSize);
      }
      const maxVal = Math.max(...bars, 0.01);
      setWaveformBars(bars.map((v) => Math.max(0.14, v / maxVal)));
      const dur = Math.max(2, Number(decoded.duration.toFixed(1)));
      setDurationSec(dur);
      setStartSec(0);
      setEndSec(Math.min(dur, 35));
      await ctx.close().catch(() => {});
    } catch {
      // Fallback: metadata from <audio> element will populate duration
    }
  };

  const handleAudioFileSelected = (file: File) => {
    setError('');
    if (file.size > 15 * 1024 * 1024) {
      setError('कृपया 15 MB से कम आकार का ऑडियो चुनें (Please pick audio under 15 MB).');
      return;
    }

    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      setPreviewPlaying(false);
    }

    const baseName = file.name.replace(/\.[^/.]+$/, '').slice(0, 60);
    setTitle(baseName || 'Wedding Song');
    setAudioMime(file.type || 'audio/mpeg');

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAudioDataUrl(reader.result);
        setPreviewSrc(reader.result);
      }
    };
    reader.readAsDataURL(file);
    void computeWaveformFromFile(file);
  };

  const handleTogglePreview = async () => {
    const audio = previewAudioRef.current;
    if (!audio || !previewSrc) return;
    if (previewPlaying) {
      audio.pause();
      setPreviewPlaying(false);
    } else {
      if (audio.currentTime < startSec || audio.currentTime >= endSec) {
        audio.currentTime = startSec;
      }
      try {
        await audio.play();
        setPreviewPlaying(true);
      } catch {
        setError('Preview playback was blocked by browser.');
      }
    }
  };

  const applyPresetLength = (seconds: number) => {
    const targetEnd = Math.min(durationSec, startSec + seconds);
    setEndSec(Number(Math.max(startSec + 1, targetEnd).toFixed(1)));
  };

  const handleSaveSong = async () => {
    if (!previewSrc) {
      setError('पहले अपना पसंदीदा गीत चुनें (Please select an audio file first).');
      return;
    }
    setError('');
    setSaving(true);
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
        `/api/projects/${encodeURIComponent(project.slug)}/song`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            audioBase64: audioDataUrl || undefined,
            mimeType: audioDataUrl ? audioMime : undefined,
            title: title.trim() || 'Wedding Theme Song',
            startSec,
            endSec,
            durationSec,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not save wedding song.');
      }
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        setPreviewPlaying(false);
      }
      onSongSaved(data.project);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save song.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveSong = async () => {
    setSaving(true);
    try {
      const headers: Record<string, string> = {};
      const creatorKey = getCreatorKey(project.slug);
      if (creatorKey) {
        headers['x-creator-key'] = creatorKey;
      }
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch(
        `/api/projects/${encodeURIComponent(project.slug)}/song`,
        { method: 'DELETE', headers }
      );
      const data = await res.json();
      if (res.ok && data.project) {
        onSongSaved(data.project);
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const clipLength = Math.max(1, endSec - startSec);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Upload and trim wedding song"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[#D6B26C]/30 bg-[#0B152B]">
        <div className="flex items-center justify-between border-b border-[#D6B26C]/15 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Scissors className="h-5 w-5 text-[#D6B26C]" />
            <div>
              <h3 className="font-display text-2xl font-semibold text-[#F4F1EA]">
                अपना मनपसंद गीत जोड़ें व ट्रिम करें
              </h3>
              <p className="text-xs text-[#9EB0CE]">
                वेबसाइट खुलते ही यही ट्रिम किया गया गीत अपने-आप बजने लगेगा।
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close song trimmer"
            className="rounded-lg p-2 text-[#9EB0CE] hover:bg-[#101E3A] hover:text-[#F4F1EA]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* File Upload Zone */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-dashed border-[#D6B26C]/35 bg-[#070E1D] p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#101E3A] text-[#D6B26C] shrink-0">
                <Music className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-medium text-[#F4F1EA]">
                  {title || 'MP3, WAV, M4A या OGG ऑडियो अपलोड करें'}
                </p>
                <p className="text-xs text-[#9EB0CE]">
                  कुल अवधि: <span className="tabular-nums">{formatSeconds(durationSec)}</span> · अधिकतम 15 MB
                </p>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleAudioFileSelected(file);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D6B26C] px-4 py-2 text-xs font-semibold text-[#0B152B] hover:bg-[#E5C787] whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{previewSrc ? 'दूसरा गीत चुनें' : 'गीत अपलोड करें'}</span>
            </button>
          </div>

          {previewSrc && (
            <>
              <audio
                ref={previewAudioRef}
                src={previewSrc}
                onLoadedMetadata={(e) => {
                  const dur = e.currentTarget.duration;
                  if (Number.isFinite(dur) && dur > 1) {
                    setDurationSec(Number(dur.toFixed(1)));
                    if (!project.weddingSong || audioDataUrl) {
                      setEndSec((prev) => Math.min(Number(dur.toFixed(1)), Math.max(prev, 30)));
                    }
                  }
                }}
              />

              {/* Song Title */}
              <div className="space-y-1.5">
                <label className="block text-xs text-[#9EB0CE]">
                  गीत का नाम (Song Title)
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="जैसे: शहनाई या विवाह गीत"
                  className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#070E1D] px-3.5 py-2.5 text-sm text-[#F4F1EA]"
                />
              </div>

              {/* Waveform & Trim Range */}
              <div className="rounded-xl border border-[#D6B26C]/20 bg-[#070E1D] p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#D6B26C] font-medium">
                    चयनित हिस्सा: {formatSeconds(startSec)} – {formatSeconds(endSec)} ({formatSeconds(clipLength)})
                  </span>
                  <div className="flex items-center gap-1.5">
                    {[15, 30, 45].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => applyPresetLength(sec)}
                        className="rounded border border-[#D6B26C]/25 px-2 py-1 text-[11px] text-[#DCE2EE] hover:border-[#D6B26C]"
                      >
                        {sec}s
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setStartSec(0);
                        setEndSec(durationSec);
                      }}
                      className="rounded border border-[#D6B26C]/25 px-2 py-1 text-[11px] text-[#DCE2EE] hover:border-[#D6B26C]"
                    >
                      पूरा गीत
                    </button>
                  </div>
                </div>

                {/* Waveform Bars */}
                <div className="relative flex h-16 items-end gap-[3px] px-1">
                  {waveformBars.map((height, idx) => {
                    const barTime = (idx / waveformBars.length) * durationSec;
                    const inSelection = barTime >= startSec && barTime <= endSec;
                    const isPlayhead =
                      previewPlaying &&
                      Math.abs(barTime - currentPlaySec) < durationSec / waveformBars.length;
                    return (
                      <div
                        key={idx}
                        style={{ height: `${Math.round(height * 100)}%` }}
                        className={`flex-1 rounded-full transition-colors ${
                          isPlayhead
                            ? 'bg-[#F4F1EA]'
                            : inSelection
                            ? 'bg-[#D6B26C]'
                            : 'bg-[#D6B26C]/20'
                        }`}
                      />
                    );
                  })}
                </div>

                {/* Start & End Sliders */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-[#9EB0CE] tabular-nums">
                      <span>शुरुआत (Start)</span>
                      <span className="text-[#F4F1EA]">{formatSeconds(startSec)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0, durationSec - 1)}
                      step={0.5}
                      value={startSec}
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        setStartSec(next);
                        if (next >= endSec) {
                          setEndSec(Math.min(durationSec, next + 1));
                        }
                      }}
                      className="w-full accent-[#D6B26C]"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-[#9EB0CE] tabular-nums">
                      <span>समाप्ति (End)</span>
                      <span className="text-[#F4F1EA]">{formatSeconds(endSec)}</span>
                    </div>
                    <input
                      type="range"
                      min={Math.min(durationSec, startSec + 1)}
                      max={durationSec}
                      step={0.5}
                      value={endSec}
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        setEndSec(Math.max(startSec + 1, next));
                      }}
                      className="w-full accent-[#D6B26C]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={handleTogglePreview}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#D6B26C]/40 bg-[#0B152B] px-4 py-2 text-xs font-semibold text-[#D6B26C] hover:border-[#D6B26C]"
                  >
                    {previewPlaying ? (
                      <>
                        <Pause className="h-3.5 w-3.5" />
                        <span>प्रीव्यू रोकें</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        <span>ट्रिम किया हिस्सा सुनें</span>
                      </>
                    )}
                  </button>

                  {project.weddingSong && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleRemoveSong}
                      className="inline-flex items-center gap-1.5 text-xs text-[#9EB0CE] hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>गीत हटाएं</span>
                    </button>
                  )}
                </div>
              </div>
            </>
          )}

          {error && (
            <p className="text-xs text-red-300" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-[#D6B26C]/15 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#D6B26C]/25 px-4 py-2.5 text-xs font-medium text-[#DCE2EE] hover:border-[#D6B26C]"
            >
              रद्द करें
            </button>

            <button
              type="button"
              disabled={saving || !previewSrc}
              onClick={handleSaveSong}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D6B26C] px-5 py-2.5 text-xs font-semibold text-[#0B152B] hover:bg-[#E5C787] disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>सेव हो रहा है...</span>
                </>
              ) : (
                <span>गीत सेव करें (Auto-Play on Open)</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
