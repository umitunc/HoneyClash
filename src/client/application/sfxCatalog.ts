import { assetUrl } from '../infrastructure/assetUrl.js';

export type SfxKey =
  | 'logo_whoosh'
  | 'logo_clash'
  | 'logo_sparkle'
  | 'logo_online'
  | 'pollen_sparkle'
  | 'honey_bank'
  | 'honey_drip'
  | 'friction_squeak'
  | 'kon_wing_tap'
  | 'turbo_boost'
  | 'sting_fire'
  | 'sting_hit'
  | 'bee_kill'
  | 'raider_alarm'
  | 'countdown'
  | 'match_start'
  | 'ui_click'
  | 'victory'
  | 'defeat';

export interface SpriteSlice {
  /** Start offset in seconds inside honeyclash_sfx.mp3. */
  readonly offsetSec: number;
  /** Playback duration in seconds. */
  readonly durationSec: number;
  /** Optional fade-out duration in seconds to prevent slicing clicks. */
  readonly fadeOutSec?: number;
  /** Gain multiplier to balance loudness across sprite segments. */
  readonly gainScale?: number;
}

export const AUDIO_VERSION = '20270101c';
export const MUSIC_URL = assetUrl(`/assets/audio/theme-music.mp3?v=${AUDIO_VERSION}`);
export const SFX_SPRITE_URL = assetUrl(`/assets/audio/honeyclash_sfx.mp3?v=${AUDIO_VERSION}`);

/**
 * Exact silence-verified sprite map for honeyclash_sfx.mp3 (22.99s).
 * Events inside the MP3:
 *  - 0.66s–1.16s  ui_pop       (peak -13.0 dB)
 *  - 1.36s–3.22s  whoosh       (peak -13.2 dB)
 *  - 4.60s–5.25s  sok_sting    (peak  -9.1 dB)
 *  - 8.38s–11.77s pollen_chime (peak -14.0 dB)
 *  - 12.10s–14.0s clock_ticks  (peak -15.2 dB)
 *  - 14.10s–20.5s match_start  (peak  -1.5 dB)
 */
export const SFX_SPRITE_MAP: Partial<Record<SfxKey, SpriteSlice>> = {
  ui_click: { offsetSec: 0.66, durationSec: 0.5, fadeOutSec: 0.05, gainScale: 1.35 },
  logo_whoosh: { offsetSec: 1.36, durationSec: 1.85, fadeOutSec: 0.14, gainScale: 1.15 },
  sting_hit: { offsetSec: 4.6, durationSec: 0.65, fadeOutSec: 0.08, gainScale: 0.95 },
  logo_sparkle: { offsetSec: 8.38, durationSec: 2.2, fadeOutSec: 0.35, gainScale: 1.2 },
  pollen_sparkle: { offsetSec: 8.38, durationSec: 1.15, fadeOutSec: 0.32, gainScale: 1.05 },
  countdown: { offsetSec: 12.1, durationSec: 0.16, fadeOutSec: 0.03, gainScale: 1.4 },
  match_start: { offsetSec: 14.1, durationSec: 2.6, fadeOutSec: 0.65, gainScale: 0.55 },
  victory: { offsetSec: 14.1, durationSec: 6.4, fadeOutSec: 0.35, gainScale: 0.58 },
};

/**
 * Standalone custom WAV assets extracted from the user-supplied SFX packs:
 *  - Pack 4 (favorite): bee_kill, raider_alarm, honey_drip, sting_fire, friction_squeak, turbo_boost
 *  - Pack 2: honey_bank, defeat, logo_online, kon_wing_tap
 *  - Pack 3: logo_clash
 */
export const FALLBACK_WAV_KEYS: readonly SfxKey[] = [
  'honey_bank',
  'bee_kill',
  'raider_alarm',
  'defeat',
  'honey_drip',
  'friction_squeak',
  'kon_wing_tap',
  'sting_fire',
  'turbo_boost',
  'logo_clash',
  'logo_online',
];
