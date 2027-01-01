import type { BotDifficulty } from '../../shared/protocol/messages.js';

export type GameMode = 'online' | 'solo';
export type MatchDurationSec = 60 | 90 | 120;

export interface LobbyPreferences {
  nickname: string;
  durationSec: MatchDurationSec;
  difficulty: BotDifficulty;
  mode: GameMode;
}

const STORAGE_KEY = 'honeyclash_lobby_prefs';

const DEFAULT_PREFS: LobbyPreferences = {
  nickname: '',
  durationSec: 60,
  difficulty: 'normal',
  mode: 'solo',
};

function isValidDuration(value: unknown): value is MatchDurationSec {
  return value === 60 || value === 90 || value === 120;
}

function isValidDifficulty(value: unknown): value is BotDifficulty {
  return value === 'easy' || value === 'normal' || value === 'hard';
}

function isValidMode(value: unknown): value is GameMode {
  return value === 'online' || value === 'solo';
}

export function loadLobbyPreferences(): LobbyPreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<Record<keyof LobbyPreferences, unknown>>;
    return {
      nickname: typeof parsed.nickname === 'string' ? parsed.nickname.slice(0, 16) : '',
      durationSec: isValidDuration(parsed.durationSec) ? parsed.durationSec : DEFAULT_PREFS.durationSec,
      difficulty: isValidDifficulty(parsed.difficulty) ? parsed.difficulty : DEFAULT_PREFS.difficulty,
      mode: isValidMode(parsed.mode) ? parsed.mode : DEFAULT_PREFS.mode,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveLobbyPreferences(patch: Partial<LobbyPreferences>): LobbyPreferences {
  const current = loadLobbyPreferences();
  const next: LobbyPreferences = {
    nickname: typeof patch.nickname === 'string' ? patch.nickname.trim().slice(0, 16) : current.nickname,
    durationSec: isValidDuration(patch.durationSec) ? patch.durationSec : current.durationSec,
    difficulty: isValidDifficulty(patch.difficulty) ? patch.difficulty : current.difficulty,
    mode: isValidMode(patch.mode) ? patch.mode : current.mode,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage access errors (e.g., private browsing).
  }
  return next;
}
