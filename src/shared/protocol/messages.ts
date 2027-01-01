import type {
  GameEvent,
  MatchSnapshot,
  PlayerInput,
  TeamSide,
} from '../domain/types.js';

export type BotDifficulty = 'easy' | 'normal' | 'hard';

function parsePreferredSide(raw: unknown): TeamSide | undefined {
  return raw === 'left' || raw === 'right' ? raw : undefined;
}

export type ClientMessage =
  | { type: 'join_queue'; name: string; durationSec?: number; preferredSide?: TeamSide }
  | { type: 'create_room'; name: string; durationSec?: number; preferredSide?: TeamSide }
  | { type: 'join_room'; name: string; code: string }
  | {
      type: 'start_bot_match';
      name: string;
      durationSec?: number;
      difficulty?: BotDifficulty;
      preferredSide?: TeamSide;
    }
  | { type: 'cancel_queue' }
  | { type: 'player_input'; input: PlayerInput }
  | { type: 'ping'; ts: number };

export type ServerMessage =
  | { type: 'welcome'; playerId: string }
  | { type: 'queue_status'; position: number }
  | { type: 'room_created'; code: string; durationSec: number }
  | {
      type: 'match_found';
      roomId: string;
      side: TeamSide;
      opponentName: string;
      durationSec: number;
    }
  | { type: 'snapshot'; data: MatchSnapshot }
  | { type: 'event'; event: GameEvent }
  | { type: 'error'; message: string }
  | { type: 'pong'; ts: number };

export function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Arı';
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 16);
  return cleaned.length > 0 ? cleaned : 'Arı';
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function parseInput(raw: unknown): PlayerInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (
    !isFiniteNum(o.moveForward) ||
    !isFiniteNum(o.moveRight) ||
    !isFiniteNum(o.moveUp) ||
    !isFiniteNum(o.cameraYaw) ||
    !isFiniteNum(o.aimPitch)
  ) {
    return null;
  }
  return {
    moveForward: Math.max(-1, Math.min(1, o.moveForward)),
    moveRight: Math.max(-1, Math.min(1, o.moveRight)),
    moveUp: Math.max(-1, Math.min(1, o.moveUp)),
    turbo: Boolean(o.turbo),
    landPressed: Boolean(o.landPressed),
    stingPressed: Boolean(o.stingPressed),
    returnHomePressed: Boolean(o.returnHomePressed),
    cameraYaw: o.cameraYaw,
    aimPitch: Math.max(-1.2, Math.min(1.2, o.aimPitch)),
  };
}

export function parseClientMessage(raw: string): ClientMessage | null {
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!o || typeof o !== 'object' || typeof o.type !== 'string') return null;
    switch (o.type) {
      case 'join_queue':
        return {
          type: 'join_queue',
          name: sanitizeName(o.name),
          durationSec: isFiniteNum(o.durationSec) ? o.durationSec : undefined,
          preferredSide: parsePreferredSide(o.preferredSide),
        };
      case 'create_room':
        return {
          type: 'create_room',
          name: sanitizeName(o.name),
          durationSec: isFiniteNum(o.durationSec) ? o.durationSec : undefined,
          preferredSide: parsePreferredSide(o.preferredSide),
        };
      case 'join_room':
        if (typeof o.code !== 'string' || o.code.trim().length < 2) return null;
        return {
          type: 'join_room',
          name: sanitizeName(o.name),
          code: o.code.trim().toUpperCase().slice(0, 6),
        };
      case 'start_bot_match': {
        const diff =
          o.difficulty === 'easy' || o.difficulty === 'normal' || o.difficulty === 'hard'
            ? o.difficulty
            : 'normal';
        return {
          type: 'start_bot_match',
          name: sanitizeName(o.name),
          durationSec: isFiniteNum(o.durationSec) ? o.durationSec : undefined,
          difficulty: diff,
          preferredSide: parsePreferredSide(o.preferredSide),
        };
      }
      case 'cancel_queue':
        return { type: 'cancel_queue' };
      case 'player_input': {
        const input = parseInput(o.input);
        return input ? { type: 'player_input', input } : null;
      }
      case 'ping':
        return isFiniteNum(o.ts) ? { type: 'ping', ts: o.ts } : null;
      default:
        return null;
    }
  } catch {
    return null;
  }
}

export function parseServerMessage(raw: string): ServerMessage | null {
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!o || typeof o !== 'object' || typeof o.type !== 'string') return null;
    return o as unknown as ServerMessage;
  } catch {
    return null;
  }
}
