import { describe, expect, it } from 'vitest';
import { Matchmaker } from '../src/server/application/Matchmaker.js';
import type { WsClientSession } from '../src/server/infrastructure/WsClientSession.js';
import type { ServerMessage } from '../src/shared/protocol/messages.js';

function createFakeSession(id: string): {
  session: WsClientSession;
  messages: ServerMessage[];
} {
  const messages: ServerMessage[] = [];
  const fake = {
    id,
    name: 'Test',
    isBot: false,
    side: 'left' as const,
    resetInput: () => {},
    getInput: () => ({
      moveForward: 0,
      moveRight: 0,
      moveUp: 0,
      turbo: false,
      landPressed: false,
      stingPressed: false,
      returnHomePressed: false,
      cameraYaw: 0,
      aimPitch: 0,
    }),
    sendMessage: (msg: ServerMessage) => messages.push(msg),
    sendSnapshot: () => {},
    sendEvent: () => {},
    onMatchFinished: () => {},
  };
  return { session: fake as unknown as WsClientSession, messages };
}

describe('Matchmaker', () => {
  it('pairs two queued players into Left and Right sides of one match room', () => {
    const mm = new Matchmaker({ next: () => 0.42 });
    const a = createFakeSession('p1');
    const b = createFakeSession('p2');

    mm.joinQueue(a.session, 'Ali', 60);
    expect(mm.getQueueSize()).toBe(1);
    expect(a.messages[0].type).toBe('queue_status');

    mm.joinQueue(b.session, 'Veli', 90);
    expect(mm.getQueueSize()).toBe(0);
    expect(mm.getActiveRoomCount()).toBe(1);

    const aMatch = a.messages.find((m) => m.type === 'match_found');
    const bMatch = b.messages.find((m) => m.type === 'match_found');
    expect(aMatch && aMatch.type === 'match_found' && aMatch.side).toBe('left');
    expect(bMatch && bMatch.type === 'match_found' && bMatch.side).toBe('right');

    mm.handleDisconnect('p1');
  });

  it('supports private room creation and joining by room code', () => {
    const mm = new Matchmaker({ next: () => 0.15 });
    const host = createFakeSession('host');
    const guest = createFakeSession('guest');

    const code = mm.createPrivateRoom(host.session, 'EvSahibi', 60);
    expect(code).toHaveLength(4);
    expect(mm.joinPrivateRoom(guest.session, 'Misafir', code)).toBe(true);
    expect(mm.getActiveRoomCount()).toBe(1);

    mm.handleDisconnect('host');
  });

  it('starts instant bot practice match', () => {
    const mm = new Matchmaker({ next: () => 0.5 });
    const p = createFakeSession('solo');
    const room = mm.startBotMatch(p.session, 'SoloArı', 60);

    expect(room.right.isBot).toBe(true);
    expect(mm.getActiveRoomCount()).toBe(1);

    mm.handleDisconnect('solo');
  });
});
