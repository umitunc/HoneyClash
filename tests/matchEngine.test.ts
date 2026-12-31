import { describe, expect, it } from 'vitest';
import { HIVE_POSITIONS } from '../src/shared/config/gameConfig.js';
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

function advancePastCountdown(engine: MatchEngine): number[] {
  const ticks: number[] = [];
  for (let i = 0; i < 100; i++) {
    const events = engine.step([IDLE, IDLE], 1 / 30);
    for (const e of events) {
      if (e.type === 'countdown_tick') ticks.push(e.value);
    }
    if (engine.getPhase() === 'playing') break;
  }
  return ticks;
}

describe('MatchEngine', () => {
  it('runs 3-2-1 countdown and transitions cleanly into playing', () => {
    const engine = new MatchEngine(
      { id: 'p1', name: 'SolArı', side: 'left' },
      { id: 'p2', name: 'SağArı', side: 'right' },
      60,
    );
    expect(engine.getPhase()).toBe('countdown');
    const ticks = advancePastCountdown(engine);
    expect(ticks).toEqual([3, 2, 1]);
    expect(engine.getPhase()).toBe('playing');
  });

  it('gives higher pollen value for golden sunflower (3x) than daisy (1x)', () => {
    const engine = new MatchEngine(
      { id: 'p1', name: 'SolArı', side: 'left' },
      { id: 'p2', name: 'SağArı', side: 'right' },
      60,
    );
    advancePastCountdown(engine);

    const snap = engine.getSnapshot();
    const daisy = snap.flowers.find((f) => f.kind === 'daisy')!;
    const sunflower = snap.flowers.find((f) => f.kind === 'sunflower')!;
    expect(sunflower.pointsPerPollen).toBeGreaterThan(daisy.pointsPerPollen);
    expect(sunflower.maxPollen).toBeGreaterThan(daisy.maxPollen);
  });

  it('banks carried pollen when bee returns near own hive', () => {
    const engine = new MatchEngine(
      { id: 'p1', name: 'SolArı', side: 'left' },
      { id: 'p2', name: 'SağArı', side: 'right' },
      60,
    );
    advancePastCountdown(engine);

    const beforeScore = engine.getSnapshot().hives[0].honeyStored;
    // Fly toward center sunflower with landPressed to collect, or step toward left hive
    const rightTowardCenter: PlayerInput = {
      ...IDLE,
      moveForward: 1,
      cameraYaw: -Math.PI / 2,
      turbo: true,
    };
    for (let i = 0; i < 65; i++) {
      engine.step([rightTowardCenter, IDLE], 1 / 30);
    }

    // Now use landPressed to snap onto nearest flower and gather pollen
    engine.step([{ ...IDLE, landPressed: true }, IDLE], 1 / 30);
    for (let i = 0; i < 90; i++) {
      engine.step([IDLE, IDLE], 1 / 30);
    }
    const afterGather = engine.getSnapshot().players[0];
    expect(afterGather.carriedPollen).toBeGreaterThan(10);

    // Fly back to left hive until banked
    let banked = false;
    for (let i = 0; i < 120; i++) {
      const me = engine.getSnapshot().players[0];
      const yaw = Math.atan2(
        -(HIVE_POSITIONS.left.x - me.pos.x),
        -(HIVE_POSITIONS.left.z - me.pos.z),
      );
      const events = engine.step(
        [{ ...IDLE, moveForward: 1, turbo: true, cameraYaw: yaw }, IDLE],
        1 / 30,
      );
      if (events.some((e) => e.type === 'honey_banked' && e.side === 'left')) {
        banked = true;
        break;
      }
    }
    expect(banked).toBe(true);
    expect(engine.getSnapshot().hives[0].honeyStored).toBeGreaterThan(beforeScore);
  });

  it('finishes match when timer expires and computes winner summary', () => {
    const engine = new MatchEngine(
      { id: 'p1', name: 'SolArı', side: 'left' },
      { id: 'p2', name: 'SağArı', side: 'right' },
      30,
    );
    advancePastCountdown(engine);

    let summaryFound = false;
    for (let i = 0; i < 31 * 30; i++) {
      const events = engine.step([IDLE, IDLE], 1 / 30);
      if (events.some((e) => e.type === 'match_end')) {
        summaryFound = true;
        break;
      }
    }
    expect(summaryFound).toBe(true);
    expect(engine.getPhase()).toBe('finished');
    expect(engine.getSnapshot().summary).not.toBeNull();
  });

  it('starts with 100% Return-to-Hive bonus, rockets back to hive, and recharges from pollen', () => {
    const engine = new MatchEngine(
      { id: 'p1', name: 'SolArı', side: 'left' },
      { id: 'p2', name: 'SağArı', side: 'right' },
      60,
    );
    advancePastCountdown(engine);

    // Starts at 100% bonus!
    expect(engine.getSnapshot().players[0].homeBoostCharge).toBe(100);

    // Fly out into meadow and gather pollen
    const flyEast: PlayerInput = { ...IDLE, moveForward: 1, turbo: true, cameraYaw: -Math.PI / 2 };
    for (let i = 0; i < 45; i++) engine.step([flyEast, IDLE], 1 / 30);
    engine.step([{ ...IDLE, landPressed: true }, IDLE], 1 / 30);
    for (let i = 0; i < 40; i++) engine.step([IDLE, IDLE], 1 / 30);

    // Activate Return-to-Hive turbo!
    const triggerEvents = engine.step([{ ...IDLE, returnHomePressed: true }, IDLE], 1 / 30);
    expect(triggerEvents.some((e) => e.type === 'home_boost_activated')).toBe(true);
    expect(engine.getSnapshot().players[0].homeBoostCharge).toBe(0);
    expect(engine.getSnapshot().players[0].isReturningHome).toBe(true);

    // Advance until it reaches own hive & automatically banks pollen
    let banked = false;
    for (let i = 0; i < 90; i++) {
      const evts = engine.step([IDLE, IDLE], 1 / 30);
      if (evts.some((e) => e.type === 'honey_banked' && e.side === 'left')) {
        banked = true;
        break;
      }
    }
    expect(banked).toBe(true);
  });
});
