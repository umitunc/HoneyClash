import { describe, expect, it } from 'vitest';
import { GAMEPLAY_CONSTANTS } from '../src/shared/config/gameConfig.js';
import type { PlayerInput } from '../src/shared/domain/types.js';
import { ArenaBonusSystem, incrementCombo } from '../src/shared/simulation/ArenaBonusSystem.js';
import { CombatSystem } from '../src/shared/simulation/CombatSystem.js';
import { FlowerSystem } from '../src/shared/simulation/FlowerSystem.js';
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

function makePlayingEngine(durationSec = 45): MatchEngine {
  const engine = new MatchEngine(
    { id: 'l', name: 'GoldBee', side: 'left' },
    { id: 'r', name: 'BlueBee', side: 'right' },
    durationSec,
  );
  // Advance past 3s countdown
  for (let i = 0; i < 95; i++) engine.step([IDLE, IDLE], 1 / 30);
  expect(engine.getPhase()).toBe('playing');
  return engine;
}

describe('Bonus flowers & addictive gameplay systems', () => {
  it('spawns all 4 new special flower kinds symmetrically', () => {
    const flowers = new FlowerSystem().createInitialFlowers();
    const count = (k: string) => flowers.filter((f) => f.kind === k).length;
    expect(count('rainbow')).toBe(2);
    expect(count('magnet')).toBe(2);
    expect(count('shield')).toBe(2);
    expect(count('carnivore')).toBe(2);
  });

  it('activates rainbow speed, magnet, and shield buffs when special flowers deplete', () => {
    const fs = new FlowerSystem();
    const flowers = fs.createInitialFlowers();
    const engine = makePlayingEngine();
    const snap = engine.getSnapshot();
    const left = snap.players[0];
    const events: string[] = [];

    for (const kind of ['rainbow', 'magnet', 'shield'] as const) {
      const f = flowers.find((fl) => fl.kind === kind)!;
      f.pollen = 0.5;
      left.carriedPollen = 0;
      left.pos = { ...f.pos };
      fs.update(flowers, [left, snap.players[1]], 0.1, {
        isFrenzy: false,
        emit: (e) => events.push(e.type),
        onCarnivoreDrop: () => {},
      });
    }

    expect(left.speedBuffTimer).toBeGreaterThan(0);
    expect(left.magnetBuffTimer).toBeGreaterThan(0);
    expect(left.shieldTimer).toBeGreaterThan(0);
    expect(events.filter((e) => e === 'buff_activated').length).toBe(3);
  });

  it('handles carnivore warning -> snap -> slow & drop or shield block', () => {
    const fs = new FlowerSystem();
    const flowers = fs.createInitialFlowers();
    const car = flowers.find((f) => f.kind === 'carnivore')!;
    const engine = makePlayingEngine();
    const snap = engine.getSnapshot();
    const p = snap.players[0];
    p.pos = { ...car.pos };
    p.carriedPollen = 30;
    p.carriedValue = 45;
    let dropped = 0;
    const events: string[] = [];

    // Advance open -> warning -> snap
    fs.update(flowers, [p, snap.players[1]], GAMEPLAY_CONSTANTS.carnivoreOpenSec + 0.1, {
      isFrenzy: false,
      emit: (e) => events.push(e.type),
      onCarnivoreDrop: (_pos, pol) => { dropped += pol; },
    });
    expect(car.trapPhase).toBe('warning');

    fs.update(flowers, [p, snap.players[1]], GAMEPLAY_CONSTANTS.carnivoreWarningSec + 0.1, {
      isFrenzy: false,
      emit: (e) => events.push(e.type),
      onCarnivoreDrop: (_pos, pol) => { dropped += pol; },
    });
    expect(car.trapPhase).toBe('snap');
    expect(p.slowDebuffTimer).toBeGreaterThan(0);
    expect(dropped).toBe(GAMEPLAY_CONSTANTS.carnivoreDropPollen);
    expect(events).toContain('carnivore_snapped');
  });

  it('blocks incoming sting with Royal Shield and spawns collectible nectar orbs without shield', () => {
    const engine = makePlayingEngine();
    const snap = engine.getSnapshot();
    const [left, right] = snap.players;
    left.pos = { x: 0, y: 5, z: 0 };
    right.pos = { x: 2.5, y: 5, z: 0 };
    right.carriedPollen = 30;
    right.carriedValue = 30;
    right.shieldTimer = 5;

    const combat = new CombatSystem();
    const events: string[] = [];
    const drops: Array<{ pollen: number }> = [];
    combat.tryFireStinger(
      left,
      { ...IDLE, stingPressed: true },
      [],
      (e) => events.push(e.type),
      [],
      right,
      (_p, pol) => drops.push({ pollen: pol }),
    );
    expect(events).toContain('shield_blocked');
    expect(right.hp).toBe(GAMEPLAY_CONSTANTS.beeMaxHp);
    expect(right.shieldTimer).toBe(0);

    // Second close sting breaks through and drops a nectar orb
    left.stingCooldown = 0;
    combat.tryFireStinger(
      left,
      { ...IDLE, stingPressed: true },
      [],
      (e) => events.push(e.type),
      [],
      right,
      (_p, pol) => drops.push({ pollen: pol }),
    );
    expect(events).toContain('bee_stung');
    expect(drops.length).toBe(1);
    expect(drops[0].pollen).toBe(GAMEPLAY_CONSTANTS.beeStingDropPollen);
  });

  it('increments combo multiplier, picks up nectar orbs, and triggers boost rings', () => {
    const bonus = new ArenaBonusSystem();
    const engine = makePlayingEngine();
    const snap = engine.getSnapshot();
    const [left, right] = snap.players;
    const rings = bonus.createInitialRings();
    const drops: ReturnType<typeof engine.getSnapshot>['nectarDrops'] = [];
    const events: string[] = [];

    incrementCombo(left);
    incrementCombo(left);
    expect(left.comboMultiplier).toBe(1.4);

    // Pass through ring-l1
    left.pos = { ...rings[0].pos };
    bonus.updateRings(rings, [left, right], 0.05, (e) => events.push(e.type));
    expect(left.ringBoostTimer).toBeGreaterThan(0);
    expect(events).toContain('boost_ring_passed');
    expect(left.comboMultiplier).toBe(1.65);

    // Spawn & pick up nectar orb
    bonus.spawnNectarDrops(drops, left.pos, 20, 40, 1);
    bonus.updateDrops(drops, [left, right], 0.05, (e) => events.push(e.type));
    expect(drops.length).toBe(0);
    expect(left.carriedPollen).toBeCloseTo(20, 1);
    expect(events).toContain('nectar_orb_picked');
  });

  it('activates Golden Honey Frenzy when timeRemaining <= 15s', () => {
    const engine = makePlayingEngine(30);
    let sawFrenzy = false;
    for (let i = 0; i < 16 * 30; i++) {
      const evts = engine.step([IDLE, IDLE], 1 / 30);
      if (evts.some((e) => e.type === 'frenzy_started')) sawFrenzy = true;
    }
    expect(sawFrenzy).toBe(true);
    expect(engine.getSnapshot().isFrenzy).toBe(true);
  });
});
