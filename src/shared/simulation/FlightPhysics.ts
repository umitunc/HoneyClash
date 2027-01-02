import {
  ARENA_BOUNDS,
  GAMEPLAY_CONSTANTS,
  HIVE_POSITIONS,
  TREE_POSITIONS,
} from '../config/gameConfig.js';
import { clamp, dist, wrapAngle } from '../domain/math.js';
import type {
  FlowerState,
  GameEvent,
  PlayerInput,
  PlayerState,
} from '../domain/types.js';

export class FlightPhysics {
  updatePlayer(
    player: PlayerState,
    input: PlayerInput,
    flowers: FlowerState[],
    dt: number,
    emit?: (event: GameEvent) => void,
  ): void {
    if (player.stingCooldown > 0) {
      player.stingCooldown = Math.max(0, player.stingCooldown - dt);
    }
    if (player.stingAnimTimer > 0) {
      player.stingAnimTimer = Math.max(0, player.stingAnimTimer - dt);
    }

    // Dizzy / knocked out in place: pause movement for a few seconds, then resume right where it stopped
    if (player.respawnTimer > 0) {
      player.respawnTimer = Math.max(0, player.respawnTimer - dt);
      const decay = Math.exp(-5.5 * dt);
      player.vel.x *= decay;
      player.vel.y *= decay;
      player.vel.z *= decay;
      this.integrateAndClamp(player, dt);
      player.roll = Math.sin(player.respawnTimer * 10) * 0.28;
      player.pitch = Math.cos(player.respawnTimer * 8) * 0.14;
      player.isLanding = false;
      player.isLanded = false;
      player.isReturningHome = false;
      player.targetFlowerId = null;
      if (player.respawnTimer <= 0) {
        player.vel = { x: 0, y: 0, z: 0 };
        player.pitch = 0;
        player.roll = 0;
        player.hp = player.maxHp;
      }
      return;
    }

    if (player.stunTimer > 0) {
      player.stunTimer = Math.max(0, player.stunTimer - dt);
      const decay = Math.exp(-3.5 * dt);
      player.vel.x *= decay;
      player.vel.y *= decay;
      player.vel.z *= decay;
      this.integrateAndClamp(player, dt);
      player.roll = Math.sin(player.stunTimer * 28) * 0.5;
      player.isLanding = false;
      player.isLanded = false;
      player.isReturningHome = false;
      player.targetFlowerId = null;
      return;
    }

    const hasMoveInput =
      Math.abs(input.moveForward) > 0.04 ||
      Math.abs(input.moveRight) > 0.04 ||
      Math.abs(input.moveUp) > 0.04;

    // Activate Return-to-Hive turbo reward when charge is full (100%)
    if (
      input.returnHomePressed &&
      !player.isReturningHome &&
      player.homeBoostCharge >= GAMEPLAY_CONSTANTS.homeBoostMax
    ) {
      player.homeBoostCharge = 0;
      player.isReturningHome = true;
      player.isLanding = false;
      player.isLanded = false;
      player.targetFlowerId = null;
      emit?.({
        type: 'home_boost_activated',
        side: player.side,
        pos: { ...player.pos },
      });
    }

    if (hasMoveInput) {
      player.isLanding = false;
      player.isLanded = false;
      player.isReturningHome = false;
      player.targetFlowerId = null;
    }

    if (player.isReturningHome) {
      this.flyHomeTurbo(player, dt);
      this.integrateAndClamp(player, dt);
      return;
    }

    if (input.landPressed && !hasMoveInput) {
      const nearest = this.findNearestAvailableFlower(player, flowers);
      if (nearest) {
        player.targetFlowerId = nearest.id;
        player.isLanding = true;
        player.isLanded = false;
      }
    }

    if (player.isLanding && player.targetFlowerId) {
      const flower = flowers.find((f) => f.id === player.targetFlowerId);
      if (!flower || flower.pollen <= 0.1 || player.carriedPollen >= player.maxCarry) {
        player.isLanding = false;
        player.isLanded = false;
        player.targetFlowerId = null;
      } else {
        this.glideToFlower(player, flower, dt);
        this.integrateAndClamp(player, dt);
        return;
      }
    }

    this.applyFreeFlight(player, input, hasMoveInput, dt);
    this.integrateAndClamp(player, dt);
  }

  private flyHomeTurbo(player: PlayerState, dt: number): void {
    const hive = HIVE_POSITIONS[player.side];
    const dirOffset = player.side === 'left' ? 1.8 : -1.8;
    const tx = hive.x + dirOffset;
    const ty = hive.y;
    const tz = hive.z;
    const dx = tx - player.pos.x;
    const dy = ty - player.pos.y;
    const dz = tz - player.pos.z;
    const d = Math.hypot(dx, dy, dz);

    if (d < 1.25) {
      player.isReturningHome = false;
      player.vel.x *= 0.25;
      player.vel.y *= 0.25;
      player.vel.z *= 0.25;
      return;
    }

    const speed = GAMEPLAY_CONSTANTS.homeBoostSpeed;
    const k = 1 - Math.exp(-12 * dt);
    player.vel.x += ((dx / d) * speed - player.vel.x) * k;
    player.vel.y += ((dy / d) * speed - player.vel.y) * k;
    player.vel.z += ((dz / d) * speed - player.vel.z) * k;

    const horiz = Math.hypot(dx, dz);
    if (horiz > 0.1) {
      const targetYaw = Math.atan2(-dx, -dz);
      const dyaw = wrapAngle(targetYaw - player.yaw);
      player.yaw += dyaw * Math.min(1, dt * 12);
      player.roll += (clamp(-dyaw * 0.65, -0.55, 0.55) - player.roll) * Math.min(1, dt * 9);
    }
    player.pitch += (-0.34 - player.pitch) * Math.min(1, dt * 8);
  }

  private findNearestAvailableFlower(
    player: PlayerState,
    flowers: FlowerState[],
  ): FlowerState | null {
    let best: FlowerState | null = null;
    let bestDist = Infinity;
    for (const f of flowers) {
      if (f.pollen <= 0.5) continue;
      const d = dist(player.pos, f.pos);
      if (d < bestDist) {
        bestDist = d;
        best = f;
      }
    }
    return best;
  }

  private glideToFlower(
    player: PlayerState,
    flower: FlowerState,
    dt: number,
  ): void {
    const tx = flower.pos.x;
    const ty = flower.pos.y + 0.55 * flower.scale;
    const tz = flower.pos.z;
    const dx = tx - player.pos.x;
    const dy = ty - player.pos.y;
    const dz = tz - player.pos.z;
    const d = Math.hypot(dx, dy, dz);

    if (d < 0.25) {
      player.pos.x = tx;
      player.pos.y = ty;
      player.pos.z = tz;
      player.vel.x = 0;
      player.vel.y = 0;
      player.vel.z = 0;
      player.isLanded = true;
      player.pitch += (-0.12 - player.pitch) * Math.min(1, dt * 6);
      player.roll += (0 - player.roll) * Math.min(1, dt * 8);
      return;
    }

    player.isLanded = false;
    const targetSpeed = clamp(d * 2.8, 1.2, 11.5);
    const k = 1 - Math.exp(-8.5 * dt);
    player.vel.x += ((dx / d) * targetSpeed - player.vel.x) * k;
    player.vel.y += ((dy / d) * targetSpeed - player.vel.y) * k;
    player.vel.z += ((dz / d) * targetSpeed - player.vel.z) * k;

    const horiz = Math.hypot(dx, dz);
    if (horiz > 0.15) {
      const targetYaw = Math.atan2(-dx, -dz);
      const dyaw = wrapAngle(targetYaw - player.yaw);
      player.yaw += dyaw * Math.min(1, dt * 8.5);
      player.roll += (clamp(-dyaw * 0.55, -0.45, 0.45) - player.roll) * Math.min(1, dt * 7);
    }
    const targetPitch = clamp(player.vel.y / 8, -0.3, 0.25);
    player.pitch += (targetPitch - player.pitch) * Math.min(1, dt * 6);
  }

  private applyFreeFlight(
    player: PlayerState,
    input: PlayerInput,
    hasMoveInput: boolean,
    dt: number,
  ): void {
    const sy = Math.sin(input.cameraYaw);
    const cy = Math.cos(input.cameraYaw);
    const fwdX = -sy;
    const fwdZ = -cy;
    const rightX = cy;
    const rightZ = -sy;

    let mx = fwdX * input.moveForward + rightX * input.moveRight;
    let my = input.moveUp;
    let mz = fwdZ * input.moveForward + rightZ * input.moveRight;
    const ml = Math.hypot(mx, my, mz);
    if (ml > 1) {
      mx /= ml;
      my /= ml;
      mz /= ml;
    }

    const buffMul =
      (player.speedBuffTimer > 0 ? GAMEPLAY_CONSTANTS.speedBuffMul : 1.0) *
      (player.ringBoostTimer > 0 ? GAMEPLAY_CONSTANTS.ringBoostMul : 1.0) *
      (player.slowDebuffTimer > 0 ? GAMEPLAY_CONSTANTS.carnivoreSlowMul : 1.0);
    const maxSpeed =
      (input.turbo ? GAMEPLAY_CONSTANTS.turboSpeed : GAMEPLAY_CONSTANTS.baseSpeed) * buffMul;
    const maxVert =
      (input.turbo ? GAMEPLAY_CONSTANTS.turboVertSpeed : GAMEPLAY_CONSTANTS.baseVertSpeed) *
      buffMul;
    const accel = hasMoveInput
      ? input.turbo
        ? GAMEPLAY_CONSTANTS.accelTurbo
        : GAMEPLAY_CONSTANTS.accelNormal
      : GAMEPLAY_CONSTANTS.dragIdle;

    const k = 1 - Math.exp(-accel * dt);
    player.vel.x += (mx * maxSpeed - player.vel.x) * k;
    player.vel.y += (my * maxVert - player.vel.y) * k;
    player.vel.z += (mz * maxSpeed - player.vel.z) * k;

    const horizInput = Math.hypot(mx, mz);
    let dyaw = 0;
    if (horizInput > 0.05) {
      const targetYaw = Math.atan2(-mx, -mz);
      dyaw = wrapAngle(targetYaw - player.yaw);
      player.yaw += dyaw * Math.min(1, dt * 9.5);
    }

    const horizSpeed = Math.hypot(player.vel.x, player.vel.z);
    const targetPitch =
      -0.28 * clamp(horizSpeed / maxSpeed, 0, 1) +
      clamp(player.vel.y / 8, -0.32, 0.32);
    const targetRoll = clamp(-dyaw * 0.65, -0.55, 0.55);
    player.pitch += (targetPitch - player.pitch) * Math.min(1, dt * 7.5);
    player.roll += (targetRoll - player.roll) * Math.min(1, dt * 8.5);
  }

  private integrateAndClamp(player: PlayerState, dt: number): void {
    player.pos.x = clamp(
      player.pos.x + player.vel.x * dt,
      ARENA_BOUNDS.minX,
      ARENA_BOUNDS.maxX,
    );
    player.pos.y = clamp(
      player.pos.y + player.vel.y * dt,
      ARENA_BOUNDS.minY,
      ARENA_BOUNDS.maxY,
    );
    player.pos.z = clamp(
      player.pos.z + player.vel.z * dt,
      ARENA_BOUNDS.minZ,
      ARENA_BOUNDS.maxZ,
    );

    // Prevent bee from ever flying inside either oak tree trunk
    const trunkRadius = 2.35;
    for (const side of ['left', 'right'] as const) {
      const tree = TREE_POSITIONS[side];
      if (player.pos.y > 13.5) continue;
      const dx = player.pos.x - tree.x;
      const dz = player.pos.z - tree.z;
      const d = Math.hypot(dx, dz);
      if (d < trunkRadius) {
        const nx = d > 0.001 ? dx / d : side === 'left' ? 1 : -1;
        const nz = d > 0.001 ? dz / d : 0;
        player.pos.x = tree.x + nx * trunkRadius;
        player.pos.z = tree.z + nz * trunkRadius;
        const inward = player.vel.x * nx + player.vel.z * nz;
        if (inward < 0) {
          player.vel.x -= nx * inward;
          player.vel.z -= nz * inward;
        }
      }
    }
  }
}
