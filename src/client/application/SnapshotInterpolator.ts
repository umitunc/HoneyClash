import { dist, wrapAngle } from '../../shared/domain/math.js';
import type {
  MatchSnapshot,
  PlayerInput,
  PlayerState,
  TeamSide,
} from '../../shared/domain/types.js';
import { FlightPhysics } from '../../shared/simulation/FlightPhysics.js';

/**
 * Produces a silky 60/120/144 FPS visual snapshot between 20 Hz server updates:
 * - Local bee: runs shared FlightPhysics every frame + gentle server reconciliation.
 * - Remote bee, raiders & stingers: velocity extrapolation + exponential smoothing.
 */
export class SnapshotInterpolator {
  private readonly flight = new FlightPhysics();
  private serverSnap: MatchSnapshot | null = null;
  private visualSnap: MatchSnapshot | null = null;
  private sinceServerSnap = 0;

  reset(): void {
    this.serverSnap = null;
    this.visualSnap = null;
    this.sinceServerSnap = 0;
  }

  onServerSnapshot(snap: MatchSnapshot, localSide: TeamSide): void {
    this.serverSnap = snap;
    this.sinceServerSnap = 0;
    if (!this.visualSnap || snap.phase === 'countdown') {
      this.visualSnap = cloneSnapshot(snap);
      return;
    }

    const vis = this.visualSnap;
    vis.tick = snap.tick;
    vis.phase = snap.phase;
    vis.countdownRemaining = snap.countdownRemaining;
    vis.timeRemaining = snap.timeRemaining;
    vis.durationSec = snap.durationSec;
    vis.hives = [{ ...snap.hives[0] }, { ...snap.hives[1] }];
    vis.flowers = snap.flowers.map((f) => ({ ...f, pos: { ...f.pos } }));
    vis.nectarDrops = snap.nectarDrops.map((d) => ({ ...d, pos: { ...d.pos } }));
    vis.boostRings = snap.boostRings.map((r) => ({ ...r, pos: { ...r.pos } }));
    vis.isFrenzy = snap.isFrenzy;
    vis.summary = snap.summary;

    // Sync discrete non-positional state for both players without hard-snapping pos
    const localIdx = localSide === 'left' ? 0 : 1;
    const remoteIdx = localIdx === 0 ? 1 : 0;

    copyGameplayFields(vis.players[localIdx], snap.players[localIdx]);
    copyGameplayFields(vis.players[remoteIdx], snap.players[remoteIdx]);

    // If local player drifted too far (e.g. stun knockback), snap cleanly
    if (dist(vis.players[localIdx].pos, snap.players[localIdx].pos) > 3.5) {
      copyKinematics(vis.players[localIdx], snap.players[localIdx]);
    }

    // Sync stingers list cleanly (keep smooth pos for existing stingers)
    const prevStingers = new Map(vis.stingers.map((s) => [s.id, s]));
    vis.stingers = snap.stingers.map((s) => {
      const existing = prevStingers.get(s.id);
      if (existing && dist(existing.pos, s.pos) < 3.0) {
        return {
          ...s,
          pos: {
            x: existing.pos.x + (s.pos.x - existing.pos.x) * 0.4,
            y: existing.pos.y + (s.pos.y - existing.pos.y) * 0.4,
            z: existing.pos.z + (s.pos.z - existing.pos.z) * 0.4,
          },
          vel: { ...s.vel },
        };
      }
      return { ...s, pos: { ...s.pos }, vel: { ...s.vel } };
    });

    // Sync raiders list cleanly (blend existing raiders)
    const prevRaiders = new Map(vis.raiders.map((r) => [r.id, r]));
    vis.raiders = snap.raiders.map((r) => {
      const existing = prevRaiders.get(r.id);
      if (existing) {
        return {
          ...r,
          pos: { ...existing.pos },
          handPos: { ...existing.handPos },
        };
      }
      return { ...r, pos: { ...r.pos }, handPos: { ...r.handPos } };
    });
  }

  advance(
    dt: number,
    localSide: TeamSide,
    liveLocalInput: PlayerInput,
  ): MatchSnapshot | null {
    const vis = this.visualSnap;
    const srv = this.serverSnap;
    if (!vis || !srv) return null;
    if (vis.phase !== 'playing') return vis;

    const localIdx = localSide === 'left' ? 0 : 1;
    const remoteIdx = localIdx === 0 ? 1 : 0;
    this.sinceServerSnap = Math.min(0.14, this.sinceServerSnap + dt);

    // 1. Predict local player at full render framerate + drift-free extrapolated reconciliation
    const localVis = vis.players[localIdx];
    const localSrv = srv.players[localIdx];
    this.flight.updatePlayer(localVis, liveLocalInput, vis.flowers, dt);

    const expX = localSrv.pos.x + localSrv.vel.x * this.sinceServerSnap;
    const expY = localSrv.pos.y + localSrv.vel.y * this.sinceServerSnap;
    const expZ = localSrv.pos.z + localSrv.vel.z * this.sinceServerSnap;
    const errSq =
      (expX - localVis.pos.x) ** 2 +
      (expY - localVis.pos.y) ** 2 +
      (expZ - localVis.pos.z) ** 2;
    if (errSq > 0.04) {
      const reconcile = 1 - Math.exp(-6.0 * dt);
      localVis.pos.x += (expX - localVis.pos.x) * reconcile;
      localVis.pos.y += (expY - localVis.pos.y) * reconcile;
      localVis.pos.z += (expZ - localVis.pos.z) * reconcile;
    }

    // 2. Extrapolate & smoothly blend remote player toward current estimated server position
    const remVis = vis.players[remoteIdx];
    const remSrv = srv.players[remoteIdx];
    const remTargetX = remSrv.pos.x + remSrv.vel.x * this.sinceServerSnap;
    const remTargetY = remSrv.pos.y + remSrv.vel.y * this.sinceServerSnap;
    const remTargetZ = remSrv.pos.z + remSrv.vel.z * this.sinceServerSnap;
    const remBlend = 1 - Math.exp(-12 * dt);
    remVis.pos.x += (remTargetX - remVis.pos.x) * remBlend;
    remVis.pos.y += (remTargetY - remVis.pos.y) * remBlend;
    remVis.pos.z += (remTargetZ - remVis.pos.z) * remBlend;
    remVis.vel = { ...remSrv.vel };
    remVis.yaw += wrapAngle(remSrv.yaw - remVis.yaw) * remBlend;
    remVis.pitch += (remSrv.pitch - remVis.pitch) * remBlend;
    remVis.roll += (remSrv.roll - remVis.roll) * remBlend;

    // 3. Smoothly advance stinger darts at full render framerate
    for (const s of vis.stingers) {
      s.pos.x += s.vel.x * dt;
      s.pos.y += s.vel.y * dt;
      s.pos.z += s.vel.z * dt;
    }

    // 4. Smoothly blend raiders toward server positions
    const rBlend = 1 - Math.exp(-15 * dt);
    for (const rVis of vis.raiders) {
      const rSrv = srv.raiders.find((r) => r.id === rVis.id);
      if (!rSrv) continue;
      rVis.pos.x += (rSrv.pos.x - rVis.pos.x) * rBlend;
      rVis.pos.y += (rSrv.pos.y - rVis.pos.y) * rBlend;
      rVis.pos.z += (rSrv.pos.z - rVis.pos.z) * rBlend;
      rVis.handPos.x += (rSrv.handPos.x - rVis.handPos.x) * rBlend;
      rVis.handPos.y += (rSrv.handPos.y - rVis.handPos.y) * rBlend;
      rVis.handPos.z += (rSrv.handPos.z - rVis.handPos.z) * rBlend;
    }

    return vis;
  }
}

function copyGameplayFields(dst: PlayerState, src: PlayerState): void {
  dst.carriedPollen = src.carriedPollen;
  dst.carriedValue = src.carriedValue;
  dst.honeyScore = src.honeyScore;
  dst.flowersHarvested = src.flowersHarvested;
  dst.handsStung = src.handsStung;
  dst.kills = src.kills;
  dst.hp = src.hp;
  dst.maxHp = src.maxHp;
  dst.respawnTimer = src.respawnTimer;
  dst.isLanding = src.isLanding;
  dst.isLanded = src.isLanded;
  dst.isReturningHome = src.isReturningHome;
  dst.homeBoostCharge = src.homeBoostCharge;
  dst.targetFlowerId = src.targetFlowerId;
  dst.stunTimer = src.stunTimer;
  dst.stingCooldown = src.stingCooldown;
  dst.stingAnimTimer = src.stingAnimTimer;
  dst.comboCount = src.comboCount;
  dst.comboMultiplier = src.comboMultiplier;
  dst.comboTimer = src.comboTimer;
  dst.speedBuffTimer = src.speedBuffTimer;
  dst.magnetBuffTimer = src.magnetBuffTimer;
  dst.shieldTimer = src.shieldTimer;
  dst.slowDebuffTimer = src.slowDebuffTimer;
  dst.ringBoostTimer = src.ringBoostTimer;
}

function copyKinematics(dst: PlayerState, src: PlayerState): void {
  dst.pos = { ...src.pos };
  dst.vel = { ...src.vel };
  dst.yaw = src.yaw;
  dst.pitch = src.pitch;
  dst.roll = src.roll;
}

function cloneSnapshot(snap: MatchSnapshot): MatchSnapshot {
  return {
    ...snap,
    players: [
      { ...snap.players[0], pos: { ...snap.players[0].pos }, vel: { ...snap.players[0].vel } },
      { ...snap.players[1], pos: { ...snap.players[1].pos }, vel: { ...snap.players[1].vel } },
    ],
    hives: [{ ...snap.hives[0] }, { ...snap.hives[1] }],
    flowers: snap.flowers.map((f) => ({ ...f, pos: { ...f.pos } })),
    raiders: snap.raiders.map((r) => ({ ...r, pos: { ...r.pos }, handPos: { ...r.handPos } })),
    stingers: snap.stingers.map((s) => ({ ...s, pos: { ...s.pos }, vel: { ...s.vel } })),
    nectarDrops: snap.nectarDrops.map((d) => ({ ...d, pos: { ...d.pos } })),
    boostRings: snap.boostRings.map((r) => ({ ...r, pos: { ...r.pos } })),
    isFrenzy: snap.isFrenzy,
  };
}
