import type { GameEvent, MatchSnapshot, PlayerInput, TeamSide } from './types.js';

export interface IClock {
  nowMs(): number;
}

export interface IRandom {
  next(): number; // 0..1
}

export interface IInputSource {
  sample(): PlayerInput;
  consumeOneShots(): void;
  dispose(): void;
}

export interface IPlayerController {
  readonly id: string;
  readonly name: string;
  readonly isBot: boolean;
  side: TeamSide;
  getInput(snapshot: MatchSnapshot, dt: number): PlayerInput;
  sendSnapshot?(snapshot: MatchSnapshot): void;
  sendEvent?(event: GameEvent): void;
  onMatchFinished?(): void;
}

export interface IDisposable {
  dispose(): void;
}
