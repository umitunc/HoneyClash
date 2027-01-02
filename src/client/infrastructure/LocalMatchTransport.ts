import { BotPlayerController } from '../../server/application/BotPlayerController.js';
import { GAMEPLAY_CONSTANTS } from '../../shared/config/gameConfig.js';
import type { PlayerInput, TeamSide } from '../../shared/domain/types.js';
import type { BotDifficulty, ClientMessage, ServerMessage } from '../../shared/protocol/messages.js';
import { MatchEngine } from '../../shared/simulation/MatchEngine.js';

const IDLE_INPUT: PlayerInput = {
  moveForward: 0,
  moveRight: 0,
  moveUp: 0,
  turbo: false,
  landPressed: false,
  stingPressed: false,
  returnHomePressed: false,
  cameraYaw: 0,
  aimPitch: 0,
};

/**
 * In-browser authoritative fallback engine so Single Player vs Bot works 100% offline
 * in PWAs, iOS/Android apps, Windows/Mac apps, and sandboxed HTML5 game portals!
 */
export class LocalMatchTransport {
  private engine: MatchEngine | null = null;
  private bot: BotPlayerController | null = null;
  private humanSide: TeamSide = 'left';
  private humanInput: PlayerInput = { ...IDLE_INPUT };
  private timer: number | null = null;
  private tickCount = 0;

  constructor(private readonly onMessage: (msg: ServerMessage) => void) {}

  isActive(): boolean {
    return this.engine !== null;
  }

  handleMessage(msg: ClientMessage): boolean {
    if (msg.type === 'start_bot_match') {
      this.startBotMatch(
        msg.name,
        msg.durationSec ?? GAMEPLAY_CONSTANTS.defaultDurationSec,
        msg.difficulty ?? 'normal',
        msg.preferredSide ?? 'left',
      );
      return true;
    }
    if (msg.type === 'player_input' && this.engine) {
      this.humanInput = { ...msg.input };
      return true;
    }
    if (msg.type === 'cancel_queue' && this.engine) {
      this.stop();
      return true;
    }
    return false;
  }

  startBotMatch(
    playerName: string,
    durationSec: number,
    difficulty: BotDifficulty,
    preferredSide: TeamSide,
  ): void {
    this.stop();
    this.humanSide = preferredSide;
    const botSide: TeamSide = preferredSide === 'left' ? 'right' : 'left';
    const botName =
      difficulty === 'easy' ? 'Sunny Bot' : difficulty === 'hard' ? 'Royal Bot' : 'Honey Bot';

    const leftSeed =
      preferredSide === 'left'
        ? { id: 'local-human', name: playerName, side: 'left' as const }
        : { id: 'local-bot', name: botName, side: 'left' as const, isBot: true };
    const rightSeed =
      preferredSide === 'right'
        ? { id: 'local-human', name: playerName, side: 'right' as const }
        : { id: 'local-bot', name: botName, side: 'right' as const, isBot: true };

    this.engine = new MatchEngine(leftSeed, rightSeed, durationSec);
    this.bot = new BotPlayerController('local-bot', botName, botSide, difficulty);
    this.humanInput = { ...IDLE_INPUT };
    this.tickCount = 0;

    this.onMessage({
      type: 'match_found',
      roomId: 'local-offline',
      side: preferredSide,
      opponentName: botName,
      durationSec: this.engine.config.durationSec,
    });
    this.onMessage({ type: 'snapshot', data: this.engine.getSnapshot() });

    const dt = 1 / GAMEPLAY_CONSTANTS.tickRate;
    const snapInterval = Math.max(1, Math.round(GAMEPLAY_CONSTANTS.tickRate / GAMEPLAY_CONSTANTS.snapshotRate));

    this.timer = window.setInterval(() => {
      if (!this.engine || !this.bot) return;
      const snap = this.engine.getSnapshot();
      const botInput = this.bot.getInput(snap, dt);
      const inputs: [PlayerInput, PlayerInput] =
        this.humanSide === 'left' ? [this.humanInput, botInput] : [botInput, this.humanInput];
      const events = this.engine.step(inputs, dt);
      this.tickCount += 1;

      for (const event of events) {
        this.onMessage({ type: 'event', event });
      }
      if (this.tickCount % snapInterval === 0 || this.engine.getPhase() === 'finished') {
        this.onMessage({ type: 'snapshot', data: this.engine.getSnapshot() });
      }
      if (this.engine.getPhase() === 'finished') {
        this.stop();
      }
    }, Math.round(1000 / GAMEPLAY_CONSTANTS.tickRate));
  }

  stop(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.engine = null;
    this.bot = null;
  }
}
