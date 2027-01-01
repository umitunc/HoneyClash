import * as THREE from 'three';
import { HIVE_POSITIONS, TREE_POSITIONS } from '../../../shared/config/gameConfig.js';
import type { RaiderState } from '../../../shared/domain/types.js';

export interface BadgerJoints {
  root: THREE.Object3D;
  pelvis: THREE.Object3D;
  spine: THREE.Object3D;
  neck: THREE.Object3D;
  jaw: THREE.Object3D;
  earL: THREE.Object3D;
  earR: THREE.Object3D;
  tailBase: THREE.Object3D;
  tailTip: THREE.Object3D;
  shoulderL: THREE.Object3D;
  elbowL: THREE.Object3D;
  wristL: THREE.Object3D;
  shoulderR: THREE.Object3D;
  elbowR: THREE.Object3D;
  wristR: THREE.Object3D;
  hipL: THREE.Object3D;
  kneeL: THREE.Object3D;
  ankleL: THREE.Object3D;
  hipR: THREE.Object3D;
  kneeR: THREE.Object3D;
  ankleR: THREE.Object3D;
}

export interface BadgerAnimState {
  gaitPhase: number;
  quadBlend: number;
  reachBlend: number;
  stungTimer: number;
  escapeTimer: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  hasPrev: boolean;
  lastPhase: RaiderState['phase'] | null;
  stungAnchorX: number;
  stungAnchorYaw: number;
  stungWasApproaching: boolean;
}

const JOINT_NAMES: ReadonlyArray<keyof BadgerJoints> = [
  'root', 'pelvis', 'spine', 'neck', 'jaw', 'earL', 'earR', 'tailBase', 'tailTip',
  'shoulderL', 'elbowL', 'wristL', 'shoulderR', 'elbowR', 'wristR',
  'hipL', 'kneeL', 'ankleL', 'hipR', 'kneeR', 'ankleR',
];

const GLB_NAME_MAP: Record<keyof BadgerJoints, string> = {
  root: 'Badger_Root',
  pelvis: 'Badger_Pelvis',
  spine: 'Badger_Spine',
  neck: 'Badger_Neck',
  jaw: 'Badger_Jaw',
  earL: 'Badger_Ear_L',
  earR: 'Badger_Ear_R',
  tailBase: 'Badger_Tail_Base',
  tailTip: 'Badger_Tail_Tip',
  shoulderL: 'Badger_Shoulder_L',
  elbowL: 'Badger_Elbow_L',
  wristL: 'Badger_Wrist_L',
  shoulderR: 'Badger_Shoulder_R',
  elbowR: 'Badger_Elbow_R',
  wristR: 'Badger_Wrist_R',
  hipL: 'Badger_Hip_L',
  kneeL: 'Badger_Knee_L',
  ankleL: 'Badger_Ankle_L',
  hipR: 'Badger_Hip_R',
  kneeR: 'Badger_Knee_R',
  ankleR: 'Badger_Ankle_R',
};

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/** Smoothly maps a tree height y to trunk surface radius matching TreeAndHiveBuilder. */
function estimateTrunkRadius(y: number): number {
  const t = clamp(y / 12.2, 0, 1);
  return 1.55 * Math.pow(1 - t * 0.56, 1.1) + (t < 0.16 ? (0.16 - t) * 4.0 : 0);
}

export class BadgerKinematics {
  private readonly joints: BadgerJoints;
  private readonly state: BadgerAnimState;
  private readonly upperArmLenL: number;
  private readonly foreArmLenL: number;
  private readonly upperArmLenR: number;
  private readonly foreArmLenR: number;
  private readonly basePelvisY: number;

  // Scratch math objects (zero GC per frame)
  private readonly _vA = new THREE.Vector3();
  private readonly _vB = new THREE.Vector3();
  private readonly _vC = new THREE.Vector3();
  private readonly _vD = new THREE.Vector3();
  private readonly _qParent = new THREE.Quaternion();
  private readonly _qInv = new THREE.Quaternion();
  private readonly _qTarget = new THREE.Quaternion();
  private readonly _down = new THREE.Vector3(0, -1, 0);
  private readonly _zAxis = new THREE.Vector3(0, 0, 1);

  private constructor(joints: BadgerJoints) {
    this.joints = joints;
    this.upperArmLenL = Math.max(0.2, joints.elbowL.position.length());
    this.foreArmLenL = Math.max(0.2, joints.wristL.position.length());
    this.upperArmLenR = Math.max(0.2, joints.elbowR.position.length());
    this.foreArmLenR = Math.max(0.2, joints.wristR.position.length());
    this.basePelvisY = joints.pelvis.position.y;
    this.state = {
      gaitPhase: 0,
      quadBlend: 1,
      reachBlend: 0,
      stungTimer: 0,
      escapeTimer: 0,
      prevX: 0,
      prevY: 0,
      prevZ: 0,
      hasPrev: false,
      lastPhase: null,
      stungAnchorX: 0,
      stungAnchorYaw: 0,
      stungWasApproaching: false,
    };
  }

  static tryCreate(model: THREE.Object3D): BadgerKinematics | null {
    const found = {} as Partial<BadgerJoints>;
    for (const key of JOINT_NAMES) {
      const node = model.getObjectByName(GLB_NAME_MAP[key]);
      if (!node) return null;
      found[key] = node;
    }
    return new BadgerKinematics(found as BadgerJoints);
  }

  update(
    body: THREE.Group,
    r: RaiderState,
    time: number,
    dt: number,
  ): void {
    const s = this.state;
    const j = this.joints;
    const dir = r.targetSide === 'left' ? 1 : -1;
    const treePos = TREE_POSITIONS[r.targetSide];
    const hivePos = HIVE_POSITIONS[r.targetSide];

    // Real velocity for stride-coupled locomotion (eliminates foot sliding!)
    let speed = 0;
    if (s.hasPrev && dt > 1e-4) {
      speed = Math.hypot(r.pos.x - s.prevX, r.pos.y - s.prevY, r.pos.z - s.prevZ) / dt;
    }
    s.prevX = r.pos.x;
    s.prevY = r.pos.y;
    s.prevZ = r.pos.z;
    s.hasPrev = true;

    const isApproaching = r.phase === 'approaching';
    const isClimbing = r.phase === 'climbing';
    const isReaching = r.phase === 'reaching';
    const isStealing = r.phase === 'stealing';
    const isStung = r.phase === 'stung';
    const isEscaped = r.phase === 'escaped';

    // Advance phase clocks
    if (isStung) s.stungTimer += dt;
    else s.stungTimer = 0;

    if (isEscaped) s.escapeTimer += dt;
    else s.escapeTimer = 0;

    const climbYaw = -dir * (Math.PI / 2);
    const approachTargetX = treePos.x + dir * (estimateTrunkRadius(0.2) + 0.45);
    const crawlYaw = Math.atan2(approachTargetX - r.pos.x, 0.2 - r.pos.z);

    // Push slightly outside the actual trunk surface so belly/claws hug the bark cleanly.
    const trunkSurfaceX = treePos.x + dir * (estimateTrunkRadius(r.pos.y) + 0.46);

    // Lock world anchor on the exact frame the badger transitions to 'stung'
    // so approaching/climbing hits never teleport to the tree trunk or hive height.
    if (isStung && s.lastPhase !== 'stung') {
      s.stungWasApproaching = s.lastPhase === 'approaching';
      s.stungAnchorX = s.stungWasApproaching ? r.pos.x : trunkSurfaceX;
      s.stungAnchorYaw = s.stungWasApproaching ? crawlYaw : climbYaw;
    }

    const targetQuad = isApproaching || (isStung && s.stungWasApproaching) ? 1 : 0;
    const targetReach = isReaching || isStealing ? 1 : 0;
    s.quadBlend = damp(s.quadBlend, targetQuad, 8.5, dt);
    s.reachBlend = damp(s.reachBlend, targetReach, 10.0, dt);

    // Advance velocity-coupled gait phase (keeps a subtle alive rhythm when nearly still)
    const strideFreq = isApproaching
      ? clamp(speed * 2.1, 6.0, 14.0)
      : isClimbing
        ? clamp(speed * 4.2, 7.0, 13.5)
        : isEscaped
          ? 15.0
          : 4.5;
    s.gaitPhase += strideFreq * dt;
    const ph = s.gaitPhase;

    // --- 1. WORLD PLACEMENT & BODY ORIENTATION ---
    // Facing trunk while climbing: left tree (dir=+1) has trunk at -X so yaw = -PI/2.
    const desiredYaw = isApproaching
      ? crawlYaw
      : isStung
        ? s.stungAnchorYaw
        : climbYaw;
    const posX = isApproaching ? r.pos.x : isStung ? s.stungAnchorX : trunkSurfaceX;
    s.lastPhase = r.phase;
    const bounceQuad = Math.abs(Math.sin(ph)) * 0.16;
    const posY = r.pos.y + s.quadBlend * (0.64 + bounceQuad) + (1 - s.quadBlend) * 0.08;

    body.position.set(posX, posY, r.pos.z);
    body.rotation.order = 'YXZ';

    let bodyPitch = s.quadBlend * (Math.PI * 0.46 + Math.sin(ph * 2) * 0.05);
    let bodyRoll = s.quadBlend * (Math.sin(ph) * 0.08);
    let bodyYaw = lerpAngle(climbYaw, desiredYaw, s.quadBlend);

    // Reach torso twist slightly toward the hive side
    if (isReaching || isStealing) {
      const twistDir = dir > 0 ? 1 : -1;
      bodyYaw += twistDir * 0.34 * s.reachBlend;
      bodyPitch -= 0.08 * s.reachBlend;
    }

    // Stung recoil shock -> spinning tumble fall
    if (isStung) {
      if (s.stungTimer < 0.24) {
        const jolt = Math.sin(s.stungTimer * 75);
        bodyPitch -= 0.55 + jolt * 0.25;
        bodyRoll += jolt * 0.35;
      } else {
        const fallT = s.stungTimer - 0.24;
        bodyPitch -= 0.55 + fallT * 5.2;
        bodyRoll += Math.sin(fallT * 11) * 0.65;
        bodyYaw += fallT * 2.4 * dir;
      }
    } else if (isEscaped) {
      bodyPitch += 0.32 + Math.sin(ph * 1.4) * 0.12;
      bodyRoll += Math.sin(ph) * 0.14;
    }

    body.rotation.set(bodyPitch, bodyYaw, bodyRoll);

    // --- 2. PELVIS & SPINE UNDULATION ---
    const qb = s.quadBlend;
    j.pelvis.position.set(
      0,
      this.basePelvisY + (isClimbing ? Math.sin(ph) * 0.03 : 0),
      0,
    );

    if (isStung) {
      j.pelvis.rotation.set(-0.35, Math.sin(time * 38) * 0.18, 0);
      j.spine.rotation.set(-0.42, Math.sin(time * 42) * 0.2, 0);
    } else if (isApproaching) {
      // Lively quadruped trot undulation + hip counter-sway
      j.pelvis.rotation.set(Math.sin(ph * 2) * 0.08, Math.sin(ph) * 0.16, Math.cos(ph) * 0.08);
      j.spine.rotation.set(-Math.sin(ph * 2) * 0.10, -Math.sin(ph) * 0.20, -Math.cos(ph) * 0.06);
    } else if (isClimbing) {
      // Trunk-hugging rhythmic climbing heave
      j.pelvis.rotation.set(Math.sin(ph) * 0.06, Math.cos(ph) * 0.12, Math.sin(ph) * 0.08);
      j.spine.rotation.set(0.08 + Math.sin(ph) * 0.07, -Math.cos(ph) * 0.14, -Math.sin(ph) * 0.07);
    } else if (isStealing) {
      // Aggressive tugging/pulling motion on the hive
      const pull = Math.sin(time * 10);
      j.pelvis.rotation.set(0.06, pull * 0.10, pull * 0.06);
      j.spine.rotation.set(-0.10 + pull * 0.12, pull * 0.22, -pull * 0.08);
    } else if (isEscaped) {
      j.pelvis.rotation.set(0.12, Math.sin(ph) * 0.2, 0);
      j.spine.rotation.set(0.14, -Math.sin(ph) * 0.22, 0);
    } else {
      j.pelvis.rotation.set(0, 0, 0);
      j.spine.rotation.set(0, 0, 0);
    }

    // --- 3. NECK / HEAD / JAW / EARS ---
    const neckBaseX = qb * -1.08 + (1 - qb) * -0.32; // look forward while crawling, up toward hive while climbing
    if (isStung) {
      j.neck.rotation.set(-0.75 + Math.sin(time * 40) * 0.15, Math.sin(time * 32) * 0.25, 0);
      j.jaw.rotation.set(0.72, 0, 0);
      j.earL.rotation.set(-0.35, 0, -0.35);
      j.earR.rotation.set(-0.35, 0, 0.35);
    } else if (isStealing) {
      const chomp = Math.max(0, Math.sin(time * 14));
      j.neck.rotation.set(neckBaseX - 0.18 + Math.sin(time * 10) * 0.12, -dir * 0.38, 0);
      j.jaw.rotation.set(0.18 + chomp * 0.42, 0, 0);
      j.earL.rotation.set(-0.25, 0, Math.sin(time * 18) * 0.12);
      j.earR.rotation.set(-0.25, 0, -Math.sin(time * 18) * 0.12);
    } else if (isReaching) {
      j.neck.rotation.set(neckBaseX - 0.22, -dir * 0.42, 0);
      j.jaw.rotation.set(0.24 + Math.sin(time * 7) * 0.08, 0, 0);
      j.earL.rotation.set(-0.15, 0, 0);
      j.earR.rotation.set(-0.15, 0, 0);
    } else {
      j.neck.rotation.set(neckBaseX + Math.sin(ph * 2) * 0.07, Math.sin(ph) * 0.09, 0);
      j.jaw.rotation.set(0.08 + Math.abs(Math.sin(ph * 0.7)) * 0.12, 0, 0);
      j.earL.rotation.set(Math.sin(ph) * 0.12, 0, Math.cos(ph * 2) * 0.08);
      j.earR.rotation.set(-Math.sin(ph) * 0.12, 0, -Math.cos(ph * 2) * 0.08);
    }

    // --- 4. 2-SEGMENT BUSHY TAIL (with secondary phase lag) ---
    const tailWagSpeed = isStealing ? 1.8 : isStung ? 2.8 : 1.0;
    const tailLift = qb * 0.35 + (isStung ? -0.45 : isStealing ? 0.25 : 0);
    j.tailBase.rotation.set(tailLift + Math.sin(ph * 0.5) * 0.1, Math.sin(ph * tailWagSpeed) * 0.42, 0);
    j.tailTip.rotation.set(0.18 + Math.sin(ph * tailWagSpeed - 0.9) * 0.12, Math.sin(ph * tailWagSpeed - 0.9) * 0.52, 0);

    // --- 5. LIMBS: FULL 4-LIMB GAIT + HIND LEGS + TRUNK GRIP ---
    // Diagonal trot phase pairing: FL + HR in phase (ph), FR + HL opposite (ph + PI).
    this.poseHindLeg(j.hipL, j.kneeL, j.ankleL, ph + Math.PI, qb, isClimbing, isStung, isEscaped, 1);
    this.poseHindLeg(j.hipR, j.kneeR, j.ankleR, ph, qb, isClimbing, isStung, isEscaped, -1);

    // On left tree (dir=+1) badger faces -X, so its LEFT (+X in local = -Z? No: facing -X, badger's RIGHT is -Z? Wait:
    //   local +Z = world -X, local +Y = world +Y, so local +X = up x fwd = (0,1,0)x(-1,0,0) = world +Z (toward camera)!
    //   No wait: right-hand rule: X = Y x Z = (0,1,0) x (-1,0,0) = (0,0,+1) = +Z (toward camera)!
    //   So badger's RIGHT (-X local) faces world -Z, and the hive is directly at (+X, +Y, 0).
    //   Use RIGHT arm for left tree (closest to camera-facing side? Wait: either arm works cleanly with 2-bone IK!).
    //   Actually pick the arm on the +Z (camera-facing) side so the player clearly sees the reaching hand!
    const useLeftArmForReach = dir > 0;
    const reachShoulder = useLeftArmForReach ? j.shoulderL : j.shoulderR;
    const reachElbow = useLeftArmForReach ? j.elbowL : j.elbowR;
    const reachWrist = useLeftArmForReach ? j.wristL : j.wristR;
    const reachUpperLen = useLeftArmForReach ? this.upperArmLenL : this.upperArmLenR;
    const reachForeLen = useLeftArmForReach ? this.foreArmLenL : this.foreArmLenR;

    const gripShoulder = useLeftArmForReach ? j.shoulderR : j.shoulderL;
    const gripElbow = useLeftArmForReach ? j.elbowR : j.elbowL;
    const gripWrist = useLeftArmForReach ? j.wristR : j.wristL;
    const gripSide = useLeftArmForReach ? -1 : 1;
    const reachSide = -gripSide;

    // Default procedural gait for both front arms
    this.poseFrontArm(gripShoulder, gripElbow, gripWrist, ph + (gripSide > 0 ? 0 : Math.PI), qb, isClimbing, isStung, isEscaped, gripSide, isReaching || isStealing);
    this.poseFrontArm(reachShoulder, reachElbow, reachWrist, ph + (reachSide > 0 ? 0 : Math.PI), qb, isClimbing, isStung, isEscaped, reachSide, false);

    // Reset arm scales cleanly before solving IK (prevent lingering stretch)
    reachShoulder.scale.set(1, 1, 1);
    reachElbow.scale.set(1, 1, 1);
    reachWrist.scale.set(1, 1, 1);
    gripShoulder.scale.set(1, 1, 1);
    gripElbow.scale.set(1, 1, 1);
    gripWrist.scale.set(1, 1, 1);

    // Update world matrices once before solving real 2-bone IK for the reaching arm!
    body.updateMatrixWorld(true);
    if (s.reachBlend > 0.01 && (isReaching || isStealing)) {
      this._vA.set(r.handPos.x, r.handPos.y, r.handPos.z);
      if (isStealing) {
        // Subtle snatching oscillation into hive
        this._vA.y += Math.sin(time * 10) * 0.16;
        this._vA.x += dir * Math.cos(time * 10) * 0.08;
      }
      this.solveTwoBoneArmIK(
        reachShoulder,
        reachElbow,
        reachWrist,
        reachUpperLen,
        reachForeLen,
        this._vA,
        s.reachBlend,
        hivePos.z + 1.0,
      );
      body.updateMatrixWorld(true);
    }
  }

  /** Returns the current live world position of the grabbing clawed paw (for reticle sync). */
  getGrabHandWorldPos(dir: number, out: THREE.Vector3): THREE.Vector3 {
    const wrist = dir > 0 ? this.joints.wristL : this.joints.wristR;
    return wrist.getWorldPosition(out);
  }

  private poseFrontArm(
    shoulder: THREE.Object3D,
    elbow: THREE.Object3D,
    wrist: THREE.Object3D,
    phase: number,
    quadBlend: number,
    isClimbing: boolean,
    isStung: boolean,
    isEscaped: boolean,
    sideSign: number,
    anchorToTrunk: boolean,
  ): void {
    elbow.scale.set(1, 1, 1);
    if (isStung) {
      shoulder.rotation.set(-1.35 + Math.sin(phase * 3) * 0.25, 0, sideSign * 0.85);
      elbow.rotation.set(-0.35, 0, 0);
      wrist.rotation.set(0.35, 0, 0);
      return;
    }
    if (anchorToTrunk) {
      // Firmly braced against bark while the opposite arm steals honey!
      shoulder.rotation.set(-1.95, sideSign * -0.18, sideSign * 0.22);
      elbow.rotation.set(-0.68, 0, 0);
      wrist.rotation.set(0.45, 0, 0);
      return;
    }
    const swing = Math.sin(phase);
    const lift = Math.max(0, Math.cos(phase));
    if (isClimbing || isEscaped) {
      // Reaches UP overhead along bark and pulls down strongly
      const reachAngle = -1.75 - swing * 0.68;
      shoulder.rotation.set(reachAngle, 0, sideSign * 0.28);
      elbow.rotation.set(-0.55 - lift * 0.55, 0, 0);
      wrist.rotation.set(0.35 + lift * 0.25, 0, 0);
      return;
    }
    // Quadruped trot blended with upright pose: counter-rotate -PI/2 so limbs point down to ground!
    const quadShoulderX = -Math.PI * 0.48 - swing * 0.52;
    const quadElbowX = -0.22 - lift * 0.68;
    const quadWristX = 0.25 + lift * 0.35;
    shoulder.rotation.set(
      quadShoulderX * quadBlend + -0.9 * (1 - quadBlend),
      0,
      sideSign * 0.14,
    );
    elbow.rotation.set(quadElbowX * quadBlend + -0.45 * (1 - quadBlend), 0, 0);
    wrist.rotation.set(quadWristX * quadBlend + 0.2 * (1 - quadBlend), 0, 0);
  }

  private poseHindLeg(
    hip: THREE.Object3D,
    knee: THREE.Object3D,
    ankle: THREE.Object3D,
    phase: number,
    quadBlend: number,
    isClimbing: boolean,
    isStung: boolean,
    isEscaped: boolean,
    sideSign: number,
  ): void {
    if (isStung) {
      hip.rotation.set(-0.45 + Math.cos(phase * 3) * 0.22, 0, sideSign * 0.65);
      knee.rotation.set(0.65, 0, 0);
      ankle.rotation.set(0.25, 0, 0);
      return;
    }
    const swing = Math.sin(phase);
    const lift = Math.max(0, Math.cos(phase));
    if (isClimbing || isEscaped) {
      hip.rotation.set(-0.55 - swing * 0.58, 0, sideSign * 0.20);
      knee.rotation.set(0.55 + lift * 0.52, 0, 0);
      ankle.rotation.set(-0.35 - lift * 0.2, 0, 0);
      return;
    }
    // Quadruped hind drive: counter-rotate -PI/2 so legs point straight down to ground
    const quadHipX = -Math.PI * 0.46 - swing * 0.48;
    const quadKneeX = 0.32 + lift * 0.62;
    const quadAnkleX = -0.25 - lift * 0.25;
    hip.rotation.set(quadHipX * quadBlend + -0.35 * (1 - quadBlend), 0, sideSign * 0.12);
    knee.rotation.set(quadKneeX * quadBlend + 0.35 * (1 - quadBlend), 0, 0);
    ankle.rotation.set(quadAnkleX * quadBlend, 0, 0);
  }

  /**
   * Analytical 2-bone arm IK aiming shoulder -> elbow -> wrist directly at targetWorldPos.
   * Gently stretches the forearm segment only if the beehive sits beyond neutral limb length,
   * keeping the honey badger's sculpted low-poly arm permanently attached to its shoulder!
   */
  private solveTwoBoneArmIK(
    shoulder: THREE.Object3D,
    elbow: THREE.Object3D,
    wrist: THREE.Object3D,
    len1: number,
    len2: number,
    targetWorldPos: THREE.Vector3,
    blend: number,
    poleZ: number,
  ): void {
    const parent = shoulder.parent;
    if (!parent) return;

    shoulder.getWorldPosition(this._vB); // shoulder world pos
    this._vC.subVectors(targetWorldPos, this._vB); // vector to target
    const rawDist = this._vC.length();
    if (rawDist < 1e-4) return;

    const dirToTarget = this._vC.divideScalar(rawDist);
    // Allow subtle elastic cartoon stretch only when reaching far out to the hanging hive
    const maxNatural = len1 + len2;
    const targetDist = Math.max(0.25, rawDist);
    const stretchRatio = targetDist > maxNatural * 0.96 ? clamp(targetDist / (maxNatural * 0.96), 1.0, 4.2) : 1.0;

    // Aim upper arm toward target with a subtle outward elbow bend (law of cosines)
    const effLen1 = len1 * (1 + (stretchRatio - 1) * 0.45);
    const effLen2 = len2 * (1 + (stretchRatio - 1) * 0.55);
    const clampedD = clamp(targetDist, Math.abs(effLen1 - effLen2) + 0.05, effLen1 + effLen2 - 0.02);
    const cosShoulder = clamp(
      (effLen1 * effLen1 + clampedD * clampedD - effLen2 * effLen2) / (2 * effLen1 * clampedD),
      -1,
      1,
    );
    const shoulderBend = Math.acos(cosShoulder) * 0.55;

    // Build target world quaternion pointing local -Y along dirToTarget
    parent.getWorldQuaternion(this._qParent);
    this._qInv.copy(this._qParent).invert();

    // Gentle pole offset toward camera (+Z) so elbow bends naturally in front of view
    this._vD.copy(dirToTarget).addScaledVector(this._zAxis, Math.sin(shoulderBend) * Math.sign(poleZ || 1) * 0.35).normalize();
    this._qTarget.setFromUnitVectors(this._down, this._vD);
    this._qTarget.premultiply(this._qInv);
    shoulder.quaternion.slerp(this._qTarget, blend);

    // Uniform Y stretch on shoulder only (so elbow/wrist inherit smoothly without double-scaling),
    // counter-scaling wrist so the clawed paw stays crisp & chunky!
    const armStretch = 1 + (stretchRatio - 1) * blend;
    shoulder.scale.set(1, armStretch, 1);
    wrist.scale.set(1, 1 / armStretch, 1);

    // Flex elbow slightly toward target
    const cosElbow = clamp(
      (effLen1 * effLen1 + effLen2 * effLen2 - clampedD * clampedD) / (2 * effLen1 * effLen2),
      -1,
      1,
    );
    const elbowFlex = (Math.PI - Math.acos(cosElbow)) * 0.45;
    elbow.rotation.set(-elbowFlex * blend, 0, 0);
    wrist.rotation.set(0.28 * blend, 0, 0);
  }
}
