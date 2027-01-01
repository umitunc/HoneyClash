import { describe, expect, it } from 'vitest';
import { GAMEPLAY_CONSTANTS } from '../src/shared/config/gameConfig.js';
import type { PlayerInput } from '../src/shared/domain/types.js';
import { MatchEngine } from '../src/shared/simulation/MatchEngine.js';

const IDLE: PlayerInput = {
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

function startMatch(engine: MatchEngine): void {
  for (let i = 0; i < 100; i++) {
    engine.step([IDLE, IDLE], 1 / 30);
    if (engine.getPhase() === 'playing') break;
  }
}

describe('RaiderSystem & Hand Stinging', () => {
  it('raider climbs tree, steals honey from hive, and stops when stung on hand', () => {
    const engine = new MatchEngine(
      { id: 'p1', name: 'SolArı', side: 'left' },
      { id: 'p2', name: 'SağArı', side: 'right' },
      60,
    );
    startMatch(engine);

    const startHoney = engine.getSnapshot().hives[0].honeyStored;
    engine.spawnRaiderNow('left');

    // Advance until raider approaches (4.5s), climbs (3.2s), reaches (0.75s), and steals honey
    for (let i = 0; i < 290; i++) {
      engine.step([IDLE, IDLE], 1 / 30);
    }

    const stealingSnap = engine.getSnapshot();
    const raider = stealingSnap.raiders[0];
    expect(raider).toBeDefined();
    expect(raider.phase).toBe('stealing');
    expect(stealingSnap.hives[0].underAttack).toBe(true);
    expect(stealingSnap.hives[0].honeyStored).toBeLessThan(startHoney);

    const honeyBeforeSting = stealingSnap.hives[0].honeyStored;

    // Player 1 aims directly at raider's handPos and fires stinger!
    const me = stealingSnap.players[0];
    const dx = raider.handPos.x - me.pos.x;
    const dy = raider.handPos.y - me.pos.y;
    const dz = raider.handPos.z - me.pos.z;
    const aimYaw = Math.atan2(-dx, -dz);
    const aimPitch = Math.atan2(dy, Math.max(0.1, Math.hypot(dx, dz)));

    let raiderStung = false;
    for (let i = 0; i < 35; i++) {
      const events = engine.step(
        [
          {
            ...IDLE,
            stingPressed: i === 0,
            cameraYaw: aimYaw,
            aimPitch,
          },
          IDLE,
        ],
        1 / 30,
      );
      if (events.some((e) => e.type === 'raider_stung' && e.side === 'left')) {
        raiderStung = true;
        break;
      }
    }

    expect(raiderStung).toBe(true);
    const after = engine.getSnapshot();
    expect(after.players[0].handsStung).toBe(1);
    expect(after.hives[0].honeyStored).toBeGreaterThanOrEqual(
      honeyBeforeSting + GAMEPLAY_CONSTANTS.raiderDefenseBonus - 3.5,
    );
  });

  it('launches stinger from bee tail, kills opponent bee on hit, and reduces shooter HP', () => {
    const engine = new MatchEngine(
      { id: 'p1', name: 'SolArı', side: 'left' },
      { id: 'p2', name: 'SağArı', side: 'right' },
      60,
    );
    startMatch(engine);

    const before = engine.getSnapshot();
    const p1 = before.players[0];
    const p2 = before.players[1];
    expect(p1.hp).toBe(100);
    expect(p2.hp).toBe(100);

    // Aim directly at opponent bee and fire stinger
    const dx = p2.pos.x - p1.pos.x;
    const dy = p2.pos.y - p1.pos.y;
    const dz = p2.pos.z - p1.pos.z;
    const aimYaw = Math.atan2(-dx, -dz);
    const aimPitch = Math.atan2(dy, Math.max(0.1, Math.hypot(dx, dz)));

    let killedEvent = false;
    let tailSpawnedBehind = false;
    for (let i = 0; i < 45; i++) {
      const events = engine.step(
        [{ ...IDLE, stingPressed: i === 0, cameraYaw: aimYaw, aimPitch }, IDLE],
        1 / 30,
      );
      for (const e of events) {
        if (e.type === 'sting_fired') {
          // Tail launch: spawns behind p1 along -forward
          tailSpawnedBehind = Math.hypot(e.pos.x - p1.pos.x, e.pos.z - p1.pos.z) > 1.0;
        }
        if (e.type === 'bee_killed' && e.victimSide === 'right') {
          killedEvent = true;
        }
      }
      if (killedEvent) break;
    }

    expect(tailSpawnedBehind).toBe(true);
    expect(killedEvent).toBe(true);
    const after = engine.getSnapshot();
    expect(after.players[1].hp).toBe(0);
    expect(after.players[1].respawnTimer).toBeGreaterThan(0);
    expect(after.players[0].hp).toBe(100 - GAMEPLAY_CONSTANTS.stingOpponentSelfHpCost);
    expect(after.players[0].kills).toBe(1);
  });
});
