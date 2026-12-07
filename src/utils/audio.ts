import type { WeddingSong } from '../types/wedding.ts';

type Listener = (playing: boolean) => void;

class WeddingAudioEngine {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private intervalId: number | null = null;
  private htmlAudio: HTMLAudioElement | null = null;
  private currentSong: WeddingSong | null = null;
  private isPlaying = false;
  private listeners = new Set<Listener>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.isPlaying);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const cb of this.listeners) {
      cb(this.isPlaying);
    }
  }

  getPlaying(): boolean {
    return this.isPlaying;
  }

  setSongConfig(song?: WeddingSong): void {
    const nextUrl = song?.url ?? '';
    const prevUrl = this.currentSong?.url ?? '';
    this.currentSong = song ?? null;

    if (this.htmlAudio && nextUrl !== prevUrl) {
      this.stopHtmlAudio();
    }
    if (this.htmlAudio && song) {
      if (
        this.htmlAudio.currentTime < song.startSec ||
        this.htmlAudio.currentTime >= song.endSec
      ) {
        this.htmlAudio.currentTime = song.startSec;
      }
    }
  }

  async playProjectSong(song?: WeddingSong): Promise<'playing' | 'blocked'> {
    this.setSongConfig(song);
    this.stopAmbient();

    if (song?.url) {
      return this.startHtmlAudio(song);
    }
    return this.startAmbient();
  }

  async toggle(song?: WeddingSong): Promise<boolean> {
    this.setSongConfig(song);
    if (this.isPlaying) {
      this.stop();
      return false;
    }
    const result = await this.playProjectSong(song);
    return result === 'playing';
  }

  private async startHtmlAudio(song: WeddingSong): Promise<'playing' | 'blocked'> {
    try {
      if (!this.htmlAudio || this.htmlAudio.dataset.src !== song.url) {
        this.stopHtmlAudio();
        const audio = new Audio(song.url);
        audio.dataset.src = song.url;
        audio.preload = 'auto';
        audio.volume = 0.85;
        audio.addEventListener('timeupdate', () => {
          const active = this.currentSong;
          if (!active) return;
          if (audio.currentTime >= active.endSec) {
            audio.currentTime = active.startSec;
          }
        });
        audio.addEventListener('ended', () => {
          const active = this.currentSong;
          audio.currentTime = active?.startSec ?? 0;
          audio.play().catch(() => {});
        });
        this.htmlAudio = audio;
      }

      if (
        this.htmlAudio.currentTime < song.startSec ||
        this.htmlAudio.currentTime >= song.endSec
      ) {
        this.htmlAudio.currentTime = song.startSec;
      }

      await this.htmlAudio.play();
      this.isPlaying = true;
      this.notify();
      return 'playing';
    } catch {
      this.isPlaying = false;
      this.notify();
      return 'blocked';
    }
  }

  private stopHtmlAudio(): void {
    if (this.htmlAudio) {
      this.htmlAudio.pause();
      this.htmlAudio.src = '';
      this.htmlAudio = null;
    }
  }

  private async startAmbient(): Promise<'playing' | 'blocked'> {
    if (this.isPlaying && this.ctx) return 'playing';
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return 'blocked';

    try {
      this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      if (this.ctx.state !== 'running') {
        this.stopAmbient();
        this.isPlaying = false;
        this.notify();
        return 'blocked';
      }

      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.setValueAtTime(0.001, this.ctx.currentTime);
      this.gainNode.gain.exponentialRampToValueAtTime(0.06, this.ctx.currentTime + 1.2);
      this.gainNode.connect(this.ctx.destination);

      const notes = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25];
      let step = 0;

      const playChime = () => {
        if (!this.ctx || !this.gainNode) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const noteGain = this.ctx.createGain();

        const freq = notes[(step * 2 + (step % 3)) % notes.length];
        step += 1;

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);

        noteGain.gain.setValueAtTime(0.0001, now);
        noteGain.gain.exponentialRampToValueAtTime(0.35, now + 0.4);
        noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);

        osc.connect(noteGain);
        noteGain.connect(this.gainNode);

        osc.start(now);
        osc.stop(now + 3.3);
      };

      playChime();
      this.intervalId = window.setInterval(playChime, 2100);
      this.isPlaying = true;
      this.notify();
      return 'playing';
    } catch {
      this.stopAmbient();
      this.isPlaying = false;
      this.notify();
      return 'blocked';
    }
  }

  private stopAmbient(): void {
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.gainNode = null;
  }

  stop(): void {
    this.isPlaying = false;
    this.stopHtmlAudio();
    this.stopAmbient();
    this.notify();
  }
}

export const ambientAudio = new WeddingAudioEngine();
