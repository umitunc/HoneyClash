import type { WebSocket } from 'ws';
import type { IPlayerController } from '../../shared/domain/interfaces.js';
import type {
  GameEvent,
  MatchSnapshot,
  PlayerInput,
  TeamSide,
} from '../../shared/domain/types.js';
import type { ServerMessage } from '../../shared/protocol/messages.js';

const DEFAULT_INPUT: PlayerInput = {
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

export class WsClientSession implements IPlayerController {
  readonly isBot = false;
  side: TeamSide = 'left';
  name = 'Arı';
  private latestInput: PlayerInput = { ...DEFAULT_INPUT };
  private pendingLand = false;
  private pendingSting = false;
  private pendingReturnHome = false;

  constructor(
    readonly id: string,
    private readonly socket: WebSocket,
  ) {}

  setInput(input: PlayerInput): void {
    this.latestInput = input;
    if (input.landPressed) this.pendingLand = true;
    if (input.stingPressed) this.pendingSting = true;
    if (input.returnHomePressed) this.pendingReturnHome = true;
  }

  resetInput(): void {
    this.latestInput = { ...DEFAULT_INPUT };
    this.pendingLand = false;
    this.pendingSting = false;
    this.pendingReturnHome = false;
  }

  getInput(): PlayerInput {
    const out: PlayerInput = {
      ...this.latestInput,
      landPressed: this.pendingLand,
      stingPressed: this.pendingSting,
      returnHomePressed: this.pendingReturnHome,
    };
    this.pendingLand = false;
    this.pendingSting = false;
    this.pendingReturnHome = false;
    return out;
  }

  sendMessage(msg: ServerMessage): void {
    if (this.socket.readyState === 1) {
      this.socket.send(JSON.stringify(msg));
    }
  }

  sendSnapshot(snapshot: MatchSnapshot): void {
    this.sendMessage({ type: 'snapshot', data: snapshot });
  }

  sendEvent(event: GameEvent): void {
    this.sendMessage({ type: 'event', event });
  }

  onMatchFinished(): void {
    this.resetInput();
  }
}
