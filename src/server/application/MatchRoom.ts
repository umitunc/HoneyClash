import { GAMEPLAY_CONSTANTS } from '../../shared/config/gameConfig.js';
import type { IPlayerController } from '../../shared/domain/interfaces.js';
import { MatchEngine } from '../../shared/simulation/MatchEngine.js';

export class MatchRoom {
  private readonly engine: MatchEngine;
  private timer: NodeJS.Timeout | null = null;
  private snapshotAccum = 0;
  private closed = false;

  constructor(
    readonly id: string,
    readonly left: IPlayerController,
    readonly right: IPlayerController,
    durationSec: number | undefined,
    private readonly onClosed: (roomId: string) => void,
  ) {
    left.side = 'left';
    right.side = 'right';
    this.engine = new MatchEngine(
      { id: left.id, name: left.name, side: 'left', isBot: left.isBot },
      { id: right.id, name: right.name, side: 'right', isBot: right.isBot },
      durationSec,
    );
  }

  get durationSec(): number {
    return this.engine.config.durationSec;
  }

  start(): void {
    const tickDt = 1 / GAMEPLAY_CONSTANTS.tickRate;
    const snapshotInterval = 1 / GAMEPLAY_CONSTANTS.snapshotRate;
    const intervalMs = Math.round(tickDt * 1000);

    // Send initial snapshot immediately so clients place scene objects right away
    this.broadcastSnapshot();

    this.timer = setInterval(() => {
      if (this.closed) return;
      const snap = this.engine.getSnapshot();
      const leftInput = this.left.getInput(snap, tickDt);
      const rightInput = this.right.getInput(snap, tickDt);

      const events = this.engine.step([leftInput, rightInput], tickDt);
      for (const evt of events) {
        this.left.sendEvent?.(evt);
        this.right.sendEvent?.(evt);
      }

      this.snapshotAccum += tickDt;
      if (this.snapshotAccum >= snapshotInterval || events.length > 0) {
        this.snapshotAccum = 0;
        this.broadcastSnapshot();
      }

      if (this.engine.getPhase() === 'finished') {
        this.stop();
      }
    }, intervalMs);
  }

  containsPlayer(playerId: string): boolean {
    return this.left.id === playerId || this.right.id === playerId;
  }

  handleDisconnect(playerId: string): void {
    if (this.closed) return;
    this.stop();
    const remaining = this.left.id === playerId ? this.right : this.left;
    if (!remaining.isBot) {
      remaining.sendEvent?.({
        type: 'match_end',
        summary: {
          winner: remaining.side,
          durationSec: this.engine.config.durationSec,
          left: {
            name: this.left.name,
            honeyScore: this.engine.getSnapshot().players[0].honeyScore,
            flowersHarvested: this.engine.getSnapshot().players[0].flowersHarvested,
            handsStung: this.engine.getSnapshot().players[0].handsStung,
          },
          right: {
            name: this.right.name,
            honeyScore: this.engine.getSnapshot().players[1].honeyScore,
            flowersHarvested: this.engine.getSnapshot().players[1].flowersHarvested,
            handsStung: this.engine.getSnapshot().players[1].handsStung,
          },
        },
      });
    }
  }

  stop(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.left.onMatchFinished?.();
    this.right.onMatchFinished?.();
    this.onClosed(this.id);
  }

  private broadcastSnapshot(): void {
    const snap = this.engine.getSnapshot();
    this.left.sendSnapshot?.(snap);
    this.right.sendSnapshot?.(snap);
  }
}
