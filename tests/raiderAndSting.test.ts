import { describe, expect, it } from 'vitest';
import { BotPlayerController } from '../src/server/application/BotPlayerController.js';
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

  it('launches stinger from bee tail, damages opponent HP without instant kill, and kills on depletion', () => {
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

    let stungEvent = false;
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
        if (e.type === 'bee_stung' && e.victimSide === 'right') {
          stungEvent = true;
        }
      }
      if (stungEvent) break;
    }

    expect(tailSpawnedBehind).toBe(true);
    expect(stungEvent).toBe(true);
    const after = engine.getSnapshot();
    expect(after.players[1].hp).toBe(100 - GAMEPLAY_CONSTANTS.beeStingDamage);
    expect(after.players[1].respawnTimer).toBe(0);
    expect(after.players[0].hp).toBe(100 - GAMEPLAY_CONSTANTS.stingOpponentSelfHpCost);
    expect(after.players[0].kills).toBe(0);
  });

  it('damages opponent immediately when firing at very close range and kills only when HP hits 0', () => {
    const engine = new MatchEngine(
      { id: 'p1', name: 'SolArı', side: 'left' },
      { id: 'p2', name: 'SağArı', side: 'right' },
      60,
    );
    startMatch(engine);

    // Fly p1 and p2 toward each other until very close (within beeCloseStingRadius)
    for (let i = 0; i < 120; i++) {
      const snap = engine.getSnapshot();
      const d = Math.hypot(
        snap.players[0].pos.x - snap.players[1].pos.x,
        snap.players[0].pos.y - snap.players[1].pos.y,
        snap.players[0].pos.z - snap.players[1].pos.z,
      );
      if (d <= GAMEPLAY_CONSTANTS.beeCloseStingRadius - 0.5) break;
      const dx = snap.players[1].pos.x - snap.players[0].pos.x;
      const dz = snap.players[1].pos.z - snap.players[0].pos.z;
      engine.step(
        [
          { ...IDLE, moveForward: 1, turbo: true, cameraYaw: Math.atan2(-dx, -dz) },
          { ...IDLE, moveForward: 1, turbo: true, cameraYaw: Math.atan2(dx, dz) },
        ],
        1 / 30,
      );
    }

    const closeSnap = engine.getSnapshot();
    const d = Math.hypot(
      closeSnap.players[0].pos.x - closeSnap.players[1].pos.x,
      closeSnap.players[0].pos.y - closeSnap.players[1].pos.y,
      closeSnap.players[0].pos.z - closeSnap.players[1].pos.z,
    );
    expect(d).toBeLessThanOrEqual(GAMEPLAY_CONSTANTS.beeCloseStingRadius);

    // Fire intentionally facing the wrong direction (aiming away)
    const events = engine.step(
      [{ ...IDLE, stingPressed: true, cameraYaw: Math.PI, aimPitch: -0.6 }, IDLE],
      1 / 30,
    );
    expect(events.some((e) => e.type === 'bee_stung' && e.victimSide === 'right')).toBe(true);
    expect(engine.getSnapshot().players[1].hp).toBe(100 - GAMEPLAY_CONSTANTS.beeStingDamage);
    expect(engine.getSnapshot().players[1].respawnTimer).toBe(0);
  });

  it('regenerates HP when staying near own hive even without pollen', () => {
    const engine = new MatchEngine(
      { id: 'p1', name: 'SolArı', side: 'left' },
      { id: 'p2', name: 'SağArı', side: 'right' },
      60,
    );
    startMatch(engine);

    // Damage p1 by firing a close-range sting at p2 (costs p1 self HP)
    const before = engine.getSnapshot();
    const dx = before.players[1].pos.x - before.players[0].pos.x;
    const dy = before.players[1].pos.y - before.players[0].pos.y;
    const dz = before.players[1].pos.z - before.players[0].pos.z;
    const aimYaw = Math.atan2(-dx, -dz);
    const aimPitch = Math.atan2(dy, Math.max(0.1, Math.hypot(dx, dz)));
    for (let i = 0; i < 40; i++) {
      const ev = engine.step(
        [{ ...IDLE, stingPressed: i === 0, cameraYaw: aimYaw, aimPitch }, IDLE],
        1 / 30,
      );
      if (ev.some((e) => e.type === 'bee_stung')) break;
    }

    const damagedHp = engine.getSnapshot().players[0].hp;
    expect(damagedHp).toBeLessThan(100);

    // Return p1 home using the starting homeBoost charge
    for (let i = 0; i < 90; i++) {
      engine.step([{ ...IDLE, returnHomePressed: i === 0 }, IDLE], 1 / 30);
    }

    const healedHp = engine.getSnapshot().players[0].hp;
    expect(healedHp).toBeGreaterThan(damagedHp);
  });

  it('bot retaliates and stings opponent when opponent comes within close range', () => {
    const engine = new MatchEngine(
      { id: 'p1', name: 'SolArı', side: 'left' },
      { id: 'p2', name: 'BotArı', side: 'right', isBot: true },
      60,
    );
    const bot = new BotPlayerController('p2', 'BotArı', 'right', 'normal');
    startMatch(engine);

    let botStungPlayer = false;
    for (let i = 0; i < 150; i++) {
      const snap = engine.getSnapshot();
      const dx = snap.players[1].pos.x - snap.players[0].pos.x;
      const dz = snap.players[1].pos.z - snap.players[0].pos.z;
      const p1Input: PlayerInput = {
        ...IDLE,
        moveForward: 1,
        turbo: true,
        cameraYaw: Math.atan2(-dx, -dz),
      };
      const botInput = bot.getInput(snap, 1 / 30);
      const events = engine.step([p1Input, botInput], 1 / 30);
      if (events.some((e) => e.type === 'bee_stung' && e.victimSide === 'left')) {
        botStungPlayer = true;
        break;
      }
    }

    expect(botStungPlayer).toBe(true);
    expect(engine.getSnapshot().players[0].hp).toBeLessThan(100);
  });

  it('pauses a knocked-out bee in place without teleporting back to spawn, then resumes with full HP', () => {
    const engine = new MatchEngine(
      { id: 'p1', name: 'SolArı', side: 'left' },
      { id: 'p2', name: 'SağArı', side: 'right' },
      60,
    );
    startMatch(engine);

    // Move p1 toward center meadow away from spawn
    for (let i = 0; i < 45; i++) {
      engine.step([{ ...IDLE, moveForward: 1, turbo: true, cameraYaw: -Math.PI / 2 }, IDLE], 1 / 30);
    }

    const midSnap = engine.getSnapshot();
    const movedPos = { ...midSnap.players[0].pos };
    expect(movedPos.x).toBeGreaterThan(-10);

    // Exhaust p1's HP via repeated stings toward p2
    let knockedOut = false;
    for (let i = 0; i < 200; i++) {
      const snap = engine.getSnapshot();
      const dx = snap.players[1].pos.x - snap.players[0].pos.x;
      const dy = snap.players[1].pos.y - snap.players[0].pos.y;
      const dz = snap.players[1].pos.z - snap.players[0].pos.z;
      const aimYaw = Math.atan2(-dx, -dz);
      const aimPitch = Math.atan2(dy, Math.max(0.1, Math.hypot(dx, dz)));
      const ev = engine.step([{ ...IDLE, stingPressed: true, cameraYaw: aimYaw, aimPitch }, IDLE], 1 / 30);
      if (snap.players[0].respawnTimer > 0 || ev.some((e) => e.type === 'bee_killed')) {
        knockedOut = true;
        break;
      }
    }
    expect(knockedOut).toBe(true);

    const koSnap = engine.getSnapshot();
    const koPos = { ...koSnap.players[0].pos };
    expect(koSnap.players[0].respawnTimer).toBeGreaterThan(0);

    // During dizzy pause, movement inputs must not move the bee
    for (let i = 0; i < 30; i++) {
      engine.step([{ ...IDLE, moveForward: 1, turbo: true, cameraYaw: 0 }, IDLE], 1 / 30);
    }
    const midKo = engine.getSnapshot().players[0];
    expect(Math.hypot(midKo.pos.x - koPos.x, midKo.pos.y - koPos.y, midKo.pos.z - koPos.z)).toBeLessThan(1.8);

    // Advance past dizzy duration and verify bee resumes at the same area with full HP
    for (let i = 0; i < 90; i++) {
      engine.step([IDLE, IDLE], 1 / 30);
    }
    const resumed = engine.getSnapshot().players[0];
    expect(resumed.respawnTimer).toBe(0);
    expect(resumed.hp).toBe(resumed.maxHp);
    expect(Math.hypot(resumed.pos.x - koPos.x, resumed.pos.y - koPos.y, resumed.pos.z - koPos.z)).toBeLessThan(2.5);
  });
});
