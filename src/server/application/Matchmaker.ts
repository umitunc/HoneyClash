import { createMatchConfig } from '../../shared/config/gameConfig.js';
import type { IRandom } from '../../shared/domain/interfaces.js';
import type { BotDifficulty } from '../../shared/protocol/messages.js';
import type { WsClientSession } from '../infrastructure/WsClientSession.js';
import { BotPlayerController } from './BotPlayerController.js';
import { MatchRoom } from './MatchRoom.js';

interface QueueEntry {
  session: WsClientSession;
  durationSec: number;
}

interface PendingPrivateRoom {
  code: string;
  host: WsClientSession;
  durationSec: number;
}

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class Matchmaker {
  private readonly queue: QueueEntry[] = [];
  private readonly privateRooms = new Map<string, PendingPrivateRoom>();
  private readonly activeRooms = new Map<string, MatchRoom>();
  private nextRoomSeq = 1;

  constructor(private readonly rng: IRandom) {}

  getActiveRoomCount(): number {
    return this.activeRooms.size;
  }

  getQueueSize(): number {
    return this.queue.length;
  }

  joinQueue(session: WsClientSession, name: string, requestedDuration?: number): void {
    this.leaveWaiting(session.id);
    this.removeExistingMatch(session.id);
    session.name = name;
    const durationSec = createMatchConfig(requestedDuration).durationSec;

    if (this.queue.length > 0) {
      const opponent = this.queue.shift()!;
      if (opponent.session.id === session.id) {
        this.queue.push({ session, durationSec });
        session.sendMessage({ type: 'queue_status', position: this.queue.length });
        return;
      }
      this.launchRoom(opponent.session, session, opponent.durationSec);
      return;
    }

    this.queue.push({ session, durationSec });
    session.sendMessage({ type: 'queue_status', position: this.queue.length });
  }

  createPrivateRoom(
    session: WsClientSession,
    name: string,
    requestedDuration?: number,
  ): string {
    this.leaveWaiting(session.id);
    this.removeExistingMatch(session.id);
    session.name = name;
    const durationSec = createMatchConfig(requestedDuration).durationSec;
    const code = this.generateRoomCode();
    this.privateRooms.set(code, { code, host: session, durationSec });
    session.sendMessage({ type: 'room_created', code, durationSec });
    return code;
  }

  joinPrivateRoom(session: WsClientSession, name: string, rawCode: string): boolean {
    const code = rawCode.trim().toUpperCase();
    const pending = this.privateRooms.get(code);
    if (!pending) {
      session.sendMessage({
        type: 'error',
        message: `Oda bulunamadı: ${code}`,
      });
      return false;
    }
    if (pending.host.id === session.id) {
      session.sendMessage({
        type: 'error',
        message: 'Kendi odana katılamazsın.',
      });
      return false;
    }

    this.leaveWaiting(session.id);
    this.removeExistingMatch(session.id);
    this.privateRooms.delete(code);
    session.name = name;
    this.launchRoom(pending.host, session, pending.durationSec);
    return true;
  }

  startBotMatch(
    session: WsClientSession,
    name: string,
    requestedDuration?: number,
    difficulty: BotDifficulty = 'normal',
  ): MatchRoom {
    this.leaveWaiting(session.id);
    this.removeExistingMatch(session.id);
    session.name = name;
    const durationSec = createMatchConfig(requestedDuration).durationSec;
    const labelMap: Record<BotDifficulty, string> = {
      easy: 'CPU (Easy)',
      normal: 'CPU (Normal)',
      hard: 'CPU (Hard)',
    };
    const bot = new BotPlayerController(
      `bot-${this.nextRoomSeq}`,
      labelMap[difficulty],
      'right',
      difficulty,
    );
    return this.launchRoom(session, bot, durationSec);
  }

  cancelWaiting(playerId: string): void {
    this.leaveWaiting(playerId);
  }

  handleDisconnect(playerId: string): void {
    this.leaveWaiting(playerId);
    for (const room of this.activeRooms.values()) {
      if (room.containsPlayer(playerId)) {
        room.handleDisconnect(playerId);
      }
    }
  }

  private launchRoom(
    left: WsClientSession,
    right: WsClientSession | BotPlayerController,
    durationSec: number,
  ): MatchRoom {
    const roomId = `room-${this.nextRoomSeq++}`;
    left.resetInput();
    if ('resetInput' in right) {
      right.resetInput();
    }

    left.sendMessage({
      type: 'match_found',
      roomId,
      side: 'left',
      opponentName: right.name,
      durationSec,
    });
    if ('sendMessage' in right) {
      right.sendMessage({
        type: 'match_found',
        roomId,
        side: 'right',
        opponentName: left.name,
        durationSec,
      });
    }

    const room = new MatchRoom(roomId, left, right, durationSec, (id) => {
      this.activeRooms.delete(id);
    });
    this.activeRooms.set(roomId, room);
    room.start();
    return room;
  }

  private leaveWaiting(playerId: string): void {
    const idx = this.queue.findIndex((q) => q.session.id === playerId);
    if (idx !== -1) this.queue.splice(idx, 1);
    for (const [code, r] of this.privateRooms.entries()) {
      if (r.host.id === playerId) this.privateRooms.delete(code);
    }
  }

  private removeExistingMatch(playerId: string): void {
    for (const room of this.activeRooms.values()) {
      if (room.containsPlayer(playerId)) {
        room.stop();
      }
    }
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += ROOM_ALPHABET[Math.floor(this.rng.next() * ROOM_ALPHABET.length)];
      }
      if (!this.privateRooms.has(code)) return code;
    }
    return String(Date.now()).slice(-4);
  }
}
