import { assetUrl } from '../infrastructure/assetUrl.js';
import {
  AUDIO_VERSION,
  FALLBACK_WAV_KEYS,
  MUSIC_URL,
  SFX_SPRITE_MAP,
  SFX_SPRITE_URL,
  type SfxKey,
} from './sfxCatalog';

export type { SfxKey } from './sfxCatalog';

const SFX_MUTE_KEY = 'honeyclash_sfx_muted';
const MUSIC_MUTE_KEY = 'honeyclash_music_muted';
const MUSIC_VOL_LOBBY = 0.42;
const MUSIC_VOL_GAME = 0.16;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private spriteBuffer: AudioBuffer | null = null;
  private readonly buffers = new Map<SfxKey, AudioBuffer>();
  private loadingStarted = false;
  private muted = false;
  private musicMuted = false;
  private musicAudio: HTMLAudioElement | null = null;
  private musicTargetVolume = MUSIC_VOL_LOBBY;
  private musicFadeTimer: number | null = null;
  private pendingIntroOnUnlock = false;
  private lastPollenChimeMs = 0;

  constructor() {
    try {
      this.muted = localStorage.getItem(SFX_MUTE_KEY) === '1';
      this.musicMuted = localStorage.getItem(MUSIC_MUTE_KEY) === '1';
    } catch {
      this.muted = false;
      this.musicMuted = false;
    }
  }

  isMuted(): boolean { return this.muted; }
  isMusicMuted(): boolean { return this.musicMuted; }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try { localStorage.setItem(SFX_MUTE_KEY, this.muted ? '1' : '0'); } catch {}
    return this.muted;
  }

  toggleMusic(): boolean {
    this.musicMuted = !this.musicMuted;
    try { localStorage.setItem(MUSIC_MUTE_KEY, this.musicMuted ? '1' : '0'); } catch {}
    if (this.musicMuted) this.musicAudio?.pause();
    else this.ensureMusicPlaying();
    return this.musicMuted;
  }

  /** Suspends audio when tab/iframe loses visibility (required by HTML5 game portals). */
  setSuspended(paused: boolean): void {
    if (paused) {
      this.musicAudio?.pause();
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else {
      if (!this.musicMuted) this.ensureMusicPlaying();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    }
  }

  /** Switches music level smoothly between full lobby volume and quieter in-game ducking. */
  setMusicMode(mode: 'lobby' | 'game'): void {
    this.musicTargetVolume = mode === 'game' ? MUSIC_VOL_GAME : MUSIC_VOL_LOBBY;
    if (!this.musicAudio) return;
    if (this.musicFadeTimer !== null) {
      window.clearInterval(this.musicFadeTimer);
      this.musicFadeTimer = null;
    }
    const audio = this.musicAudio;
    this.musicFadeTimer = window.setInterval(() => {
      const diff = this.musicTargetVolume - audio.volume;
      if (Math.abs(diff) < 0.015) {
        audio.volume = this.musicTargetVolume;
        if (this.musicFadeTimer !== null) {
          window.clearInterval(this.musicFadeTimer);
          this.musicFadeTimer = null;
        }
        return;
      }
      audio.volume = Math.max(0, Math.min(1, audio.volume + diff * 0.22));
    }, 40);
  }

  ensureMusicPlaying(): void {
    if (this.musicMuted || typeof Audio === 'undefined') return;
    if (!this.musicAudio) {
      const audio = new Audio(MUSIC_URL);
      audio.loop = true;
      audio.preload = 'auto';
      audio.volume = this.musicTargetVolume;
      this.musicAudio = audio;
    }
    if (this.musicAudio.paused) {
      this.musicAudio.volume = this.musicTargetVolume;
      this.musicAudio.play().catch(() => {
        // Autoplay blocked until first user gesture; unlock() will retry
      });
    }
  }

  unlock(): void {
    if (!this.ctx && typeof window !== 'undefined') {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (!this.ctx) return;

    if (!this.loadingStarted) {
      this.loadingStarted = true;
      void this.preloadAll();
    }

    this.ensureMusicPlaying();

    if (this.ctx.state === 'suspended') {
      this.ctx
        .resume()
        .then(() => {
          this.ensureMusicPlaying();
          if (this.pendingIntroOnUnlock) {
            this.pendingIntroOnUnlock = false;
            this.playBuffer('logo_sparkle', 0.45, 1.05);
          }
        })
        .catch(() => {});
    }
  }

  /** Plays timed SFX synchronized with the 5-layer HoneyClash logo intro animation. */
  playLogoIntro(): void {
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') {
      this.pendingIntroOnUnlock = true;
      const onGesture = () => {
        this.unlock();
        window.removeEventListener('pointerdown', onGesture);
        window.removeEventListener('keydown', onGesture);
      };
      window.addEventListener('pointerdown', onGesture, { once: true });
      window.addEventListener('keydown', onGesture, { once: true });
      return;
    }
    this.scheduleIntroSfx();
  }

  playUiClick(): void {
    this.unlock();
    this.playBuffer('ui_click', 0.55, 0.96 + Math.random() * 0.08);
  }

  playCountdown(value: number): void {
    this.playBuffer('countdown', 0.65, value === 1 ? 1.24 : 1.0);
  }
  playStart(): void { this.playBuffer('match_start', 0.72, 1.0); }

  /** Sparkling coin/nectar chime with pitch climbing as pollen basket fills. */
  playPollenSparkle(fillRatio: number): void {
    const now = performance.now();
    if (now - this.lastPollenChimeMs < 240) return;
    this.lastPollenChimeMs = now;
    const pitch = 0.94 + Math.min(1, Math.max(0, fillRatio)) * 0.42;
    this.playBuffer('pollen_sparkle', 0.34, pitch);
  }

  /** Crisp confirmation chime when the bee's pollen basket reaches 100%. */
  playPollenFull(): void {
    this.playBuffer('logo_online', 0.58, 1.08);
  }

  /** Warm double cue when the Return-to-Hive ("Kovan") button reaches 100%. */
  playHiveReady(): void {
    this.playBuffer('honey_drip', 0.55, 1.05);
    this.playBuffer('logo_sparkle', 0.45, 1.24, 0.08);
  }

  playHoneyBank(): void {
    this.playBuffer('honey_bank', 0.68, 1.0);
    this.playBuffer('pollen_sparkle', 0.42, 1.22, 0.09);
  }

  playTurboBoost(): void { this.playBuffer('turbo_boost', 0.62, 1.25); }
  playStingFire(): void { this.playBuffer('sting_fire', 0.56, 1.14 + Math.random() * 0.14); }
  playRaiderAlarm(): void {
    this.playBuffer('raider_alarm', 0.55, 1.0);
    this.playBuffer('raider_alarm', 0.45, 0.92, 0.22);
  }
  playRaiderStung(): void {
    this.playBuffer('sting_hit', 0.65, 0.96);
    this.playBuffer('logo_sparkle', 0.48, 1.15, 0.08);
  }
  playBeeStung(byMe: boolean): void { this.playBuffer('sting_hit', 0.6, byMe ? 1.08 : 0.88); }
  playBeeKilled(byMe: boolean): void {
    this.playBuffer('sting_hit', 0.7, 0.82);
    this.playBuffer('bee_kill', 0.55, byMe ? 1.12 : 0.78, 0.05);
  }
  playVictory(won: boolean): void {
    if (won) this.playBuffer('victory', 0.75, 1.0);
    else this.playBuffer('defeat', 0.6, 0.95);
  }

  private scheduleIntroSfx(): void {
    window.setTimeout(() => this.playBuffer('logo_whoosh', 0.5, 1.0), 90);
    window.setTimeout(() => this.playBuffer('logo_clash', 0.62, 0.86), 350);
    window.setTimeout(() => this.playBuffer('logo_sparkle', 0.55, 1.06), 630);
    window.setTimeout(() => this.playBuffer('logo_online', 0.45, 1.2), 930);
  }

  private async preloadAll(): Promise<void> {
    if (!this.ctx) return;
    await Promise.all([this.loadSprite(), this.loadFallbacks()]);
  }

  private async loadSprite(): Promise<void> {
    if (!this.ctx) return;
    try {
      const res = await fetch(SFX_SPRITE_URL);
      if (!res.ok) return;
      const arr = await res.arrayBuffer();
      this.spriteBuffer = await this.ctx.decodeAudioData(arr);
    } catch {
      // Graceful fallback if sprite fails to decode
    }
  }

  private async loadFallbacks(): Promise<void> {
    if (!this.ctx) return;
    await Promise.all(
      FALLBACK_WAV_KEYS.map(async (key) => {
        try {
          const res = await fetch(assetUrl(`/assets/sfx/${key}.wav?v=${AUDIO_VERSION}`));
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          const decoded = await this.ctx!.decodeAudioData(arr);
          this.buffers.set(key, decoded);
        } catch {
          // Graceful fallback if decoding fails
        }
      }),
    );
  }

  private playBuffer(
    key: SfxKey,
    volume = 0.55,
    playbackRate = 1.0,
    delaySec = 0,
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const when = this.ctx.currentTime + delaySec;

    const slice = SFX_SPRITE_MAP[key];
    if (slice && this.spriteBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.spriteBuffer;
      src.playbackRate.setValueAtTime(playbackRate, when);
      const gain = this.ctx.createGain();
      const targetVol = Math.min(1, volume * (slice.gainScale ?? 1));
      const realDuration = slice.durationSec / playbackRate;
      gain.gain.setValueAtTime(targetVol, when);
      if (slice.fadeOutSec && slice.fadeOutSec > 0) {
        const fadeStart = when + Math.max(0.01, realDuration - slice.fadeOutSec / playbackRate);
        gain.gain.setValueAtTime(targetVol, fadeStart);
        gain.gain.linearRampToValueAtTime(0.001, when + realDuration);
      }
      src.connect(gain).connect(this.ctx.destination);
      src.start(when, slice.offsetSec, slice.durationSec);
      return;
    }

    const buf = this.buffers.get(key);
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.setValueAtTime(playbackRate, when);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(volume, when);
      src.connect(gain).connect(this.ctx.destination);
      src.start(when);
      return;
    }

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520 * playbackRate, when);
    gain.gain.setValueAtTime(volume * 0.25, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.14);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(when);
    osc.stop(when + 0.15);
  }
}
