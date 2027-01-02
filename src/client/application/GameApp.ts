import { GAMEPLAY_CONSTANTS, SPAWN_CONFIG } from '../../shared/config/gameConfig.js';
import type { GameEvent, MatchSnapshot, PlayerInput, TeamSide } from '../../shared/domain/types.js';
import type { BotDifficulty, ServerMessage } from '../../shared/protocol/messages.js';
import { AssetRegistry } from '../infrastructure/AssetRegistry.js';
import { dismissBootCurtain, runBootPreloader } from '../infrastructure/BootPreloader.js';
import { i18n } from '../infrastructure/i18n.js';
import { KeyboardMouseInput } from '../infrastructure/KeyboardMouseInput.js';
import { TouchInputAdapter } from '../infrastructure/TouchInputAdapter.js';
import { WsGameClient } from '../infrastructure/WsGameClient.js';
import { SceneManager } from '../presentation/SceneManager.js';
import { DevPanel } from '../presentation/DevPanel.js';
import { UiController } from '../presentation/UiController.js';
import { AudioEngine } from './AudioEngine.js';
import { SnapshotInterpolator } from './SnapshotInterpolator.js';

export class GameApp {
  private readonly assets = new AssetRegistry();
  private readonly audio = new AudioEngine();
  private readonly interpolator = new SnapshotInterpolator();
  private readonly sceneManager: SceneManager;
  private readonly devPanel: DevPanel;
  private readonly kbInput: KeyboardMouseInput;
  private readonly touchInput: TouchInputAdapter;
  private readonly ws: WsGameClient;
  private readonly ui: UiController;

  private snapshot: MatchSnapshot | null = null;
  private localSide: TeamSide = 'left';
  private lastCarriedPollen = 0;
  private wasPollenFull = false;
  private wasHomeBoostReady = false;
  private inMatch = false;
  private lastMode: 'queue' | 'bot' = 'queue';
  private lastName = 'BalArısı';
  private lastDuration: number = GAMEPLAY_CONSTANTS.defaultDurationSec;
  private lastDifficulty: BotDifficulty = 'normal';
  private lastPreferredSide: TeamSide = 'left';
  private inputAccum = 0;
  private lastFrameMs = 0;
  private simTime = 0;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private rafId = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.sceneManager = new SceneManager(canvas);
    this.devPanel = new DevPanel(this.sceneManager);
    this.ui = new UiController({
      onQuickMatch: (name, durationSec, preferredSide) => {
        this.audio.unlock();
        this.lastMode = 'queue';
        this.lastName = name;
        this.lastDuration = durationSec;
        this.lastPreferredSide = preferredSide;
        this.ws.send({ type: 'join_queue', name, durationSec, preferredSide });
      },
      onCreateRoom: (name, durationSec, preferredSide) => {
        this.audio.unlock();
        this.lastMode = 'queue';
        this.lastName = name;
        this.lastDuration = durationSec;
        this.lastPreferredSide = preferredSide;
        this.ws.send({ type: 'create_room', name, durationSec, preferredSide });
      },
      onJoinRoom: (name, code) => {
        this.audio.unlock();
        this.lastMode = 'queue';
        this.lastName = name;
        this.ws.send({ type: 'join_room', name, code });
      },
      onBotMatch: (name, durationSec, difficulty, preferredSide) => {
        this.audio.unlock();
        this.lastMode = 'bot';
        this.lastName = name;
        this.lastDuration = durationSec;
        this.lastDifficulty = difficulty;
        this.lastPreferredSide = preferredSide;
        this.ws.send({ type: 'start_bot_match', name, durationSec, difficulty, preferredSide });
      },
      onCancelWait: () => {
        this.ws.send({ type: 'cancel_queue' });
        this.ui.showLobby();
      },
      onRematch: () => {
        this.audio.unlock();
        if (this.lastMode === 'bot') {
          this.ws.send({
            type: 'start_bot_match',
            name: this.lastName,
            durationSec: this.lastDuration,
            difficulty: this.lastDifficulty,
            preferredSide: this.lastPreferredSide,
          });
        } else {
          this.ws.send({
            type: 'join_queue',
            name: this.lastName,
            durationSec: this.lastDuration,
            preferredSide: this.lastPreferredSide,
          });
        }
      },
      onBackToLobby: () => {
        this.audio.setMusicMode('lobby');
        this.inMatch = false;
        this.snapshot = null;
        this.interpolator.reset();
        this.ws.send({ type: 'cancel_queue' });
        this.ui.showLobby();
      },
      onToggleMute: () => this.audio.toggleMute(),
      onToggleMusic: () => this.audio.toggleMusic(),
      onUiClick: () => this.audio.playUiClick(),
      onHudReturnHome: () => {
        this.audio.unlock();
        this.kbInput.triggerReturnHome();
      },
      onHudLand: () => {
        this.audio.unlock();
        this.kbInput.triggerLand();
      },
      onHudSting: () => {
        this.audio.unlock();
        this.kbInput.triggerSting();
      },
      onToggleCamera: () => {
        this.audio.unlock();
        this.sceneManager.toggleCameraMode();
      },
    });
    this.sceneManager.setCameraModeListener((mode) => this.ui.setCameraMode(mode));

    this.kbInput = new KeyboardMouseInput(canvas, () => this.ui.toggleControlsHelp());
    this.touchInput = new TouchInputAdapter(() => this.kbInput.cameraYaw);
    this.ws = new WsGameClient({
      onStatus: (connected, pingMs) => this.ui.setConnectionStatus(connected, pingMs),
      onMessage: (msg) => this.handleServerMessage(msg),
    });

    // Pause/resume audio gracefully when tab or portal iframe loses focus
    document.addEventListener('visibilitychange', () => {
      this.audio.setSuspended(document.hidden);
    });
  }

  async start(): Promise<void> {
    this.ws.connect();
    this.ui.setAudioStates(this.audio.isMuted(), this.audio.isMusicMuted());
    await runBootPreloader(this.assets, this.sceneManager);
    this.ui.showLobby();
    dismissBootCurtain();
    this.audio.setMusicMode('lobby');
    this.audio.playLogoIntro();
    this.lastFrameMs = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) / 1000));
      this.lastFrameMs = now;
      this.tick(dt);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.ws.dispose();
    this.kbInput.dispose();
    this.touchInput.dispose();
    this.sceneManager.dispose();
    this.devPanel.dispose();
    this.assets.dispose();
  }

  private tick(dt: number): void {
    this.simTime += dt;
    this.kbInput.updateCamera(dt);
    this.fpsFrames += 1;
    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.5) {
      this.ui.setFps(Math.round(this.fpsFrames / this.fpsAccum));
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }

    const merged = this.mergeInputs(this.kbInput.sample(), this.touchInput.sample());
    if (this.sceneManager.getCameraMode() !== 'follow') {
      merged.cameraYaw = 0;
    }
    if (this.inMatch && this.snapshot?.phase === 'playing') {
      this.inputAccum += dt;
      if (this.inputAccum >= 1 / GAMEPLAY_CONSTANTS.tickRate) {
        this.inputAccum = 0;
        this.ws.send({ type: 'player_input', input: merged });
        this.kbInput.consumeOneShots();
        this.touchInput.consumeOneShots();
      }
    }

    const visualSnap = this.interpolator.advance(dt, this.localSide, merged);
    this.sceneManager.renderFrame(
      visualSnap,
      this.localSide,
      this.kbInput.cameraYaw,
      this.kbInput.cameraPitch,
      this.kbInput.cameraDist,
      dt,
      this.simTime,
    );
  }

  private mergeInputs(kb: PlayerInput, touch: PlayerInput): PlayerInput {
    return {
      moveForward: Math.abs(touch.moveForward) > 0.05 ? touch.moveForward : kb.moveForward,
      moveRight: Math.abs(touch.moveRight) > 0.05 ? touch.moveRight : kb.moveRight,
      moveUp: touch.moveUp !== 0 ? touch.moveUp : kb.moveUp,
      turbo: kb.turbo || touch.turbo,
      landPressed: kb.landPressed || touch.landPressed,
      stingPressed: kb.stingPressed || touch.stingPressed,
      returnHomePressed: kb.returnHomePressed || touch.returnHomePressed,
      cameraYaw: kb.cameraYaw,
      aimPitch: kb.aimPitch,
    };
  }

  private handleServerMessage(msg: ServerMessage): void {
    switch (msg.type) {
      case 'queue_status':
        this.ui.showQueueWaiting();
        break;
      case 'room_created':
        this.ui.showRoomWaiting(msg.code);
        break;
      case 'match_found':
        this.localSide = msg.side;
        this.inMatch = true;
        this.lastCarriedPollen = 0;
        this.wasPollenFull = false;
        this.wasHomeBoostReady = false;
        this.audio.setMusicMode('game');
        this.interpolator.reset();
        this.kbInput.setInitialYaw(SPAWN_CONFIG[msg.side].yaw);
        this.ui.showMatchFound(msg.side, this.lastName, msg.opponentName);
        break;
      case 'snapshot':
        this.snapshot = msg.data;
        this.interpolator.onServerSnapshot(msg.data, this.localSide);
        if (this.inMatch) {
          this.ui.updateHud(msg.data, this.localSide);
          const me = msg.data.players[this.localSide === 'left' ? 0 : 1];
          const isPollenFull = me.carriedPollen >= me.maxCarry;
          const isBoostReady = me.homeBoostCharge >= GAMEPLAY_CONSTANTS.homeBoostMax;
          if (isPollenFull && !this.wasPollenFull) {
            this.audio.playPollenFull();
          } else if (me.carriedPollen > this.lastCarriedPollen + 0.5) {
            this.audio.playPollenSparkle(me.carriedPollen / me.maxCarry);
          }
          if (isBoostReady && !this.wasHomeBoostReady) {
            this.audio.playHiveReady();
          }
          this.lastCarriedPollen = me.carriedPollen;
          this.wasPollenFull = isPollenFull;
          this.wasHomeBoostReady = isBoostReady;
        }
        break;
      case 'event':
        this.handleGameEvent(msg.event);
        break;
      case 'error':
        this.ui.showLobby(msg.message);
        break;
    }
  }

  private handleGameEvent(evt: GameEvent): void {
    this.sceneManager.handleEvent(evt);
    switch (evt.type) {
      case 'countdown_tick':
        this.audio.playCountdown(evt.value);
        this.ui.setCountdown(String(evt.value));
        break;
      case 'match_start':
        this.audio.playStart();
        this.ui.setCountdown(i18n.t('countdown.go'));
        window.setTimeout(() => this.ui.hideCountdown(), 650);
        break;
      case 'honey_banked':
        if (evt.side === this.localSide) {
          this.audio.playHoneyBank();
          this.ui.pushToast(i18n.t('toast.honeyBanked', { amount: evt.amount }), {
            variant: 'gold',
            icon: 'hive',
          });
        }
        break;
      case 'sting_fired':
        if (evt.side === this.localSide) this.audio.playStingFire();
        break;
      case 'raider_spawn':
        if (evt.targetSide === this.localSide) {
          this.audio.playRaiderAlarm();
          this.ui.pushToast(i18n.t('toast.raiderSpawn'), {
            variant: 'danger',
            icon: 'warning',
          });
        }
        break;
      case 'raider_stung':
        if (evt.side === this.localSide) {
          this.audio.playRaiderStung();
          this.ui.pushToast(i18n.t('toast.raiderStung', { bonus: evt.bonus }), {
            variant: 'gold',
            icon: 'workspace_premium',
          });
        }
        break;
      case 'bee_stung':
        if (evt.attackerSide === this.localSide) {
          this.audio.playBeeStung(true);
          this.ui.pushToast(
            i18n.t('toast.beeStungByMe', { damage: evt.damage, hp: evt.victimHp }),
            { variant: 'gold', icon: 'gps_fixed' },
          );
        } else if (evt.victimSide === this.localSide) {
          this.audio.playBeeStung(false);
          this.ui.pushToast(
            i18n.t('toast.beeStungMe', { damage: evt.damage }),
            { variant: 'danger', icon: 'dangerous' },
          );
        }
        break;
      case 'bee_killed':
        if (evt.killerSide === this.localSide) {
          this.audio.playBeeKilled(true);
          this.ui.pushToast(i18n.t('toast.beeKilledByMe', { hp: evt.killerHpLoss }), {
            variant: 'gold',
            icon: 'military_tech',
          });
        } else if (evt.victimSide === this.localSide) {
          this.audio.playBeeKilled(false);
          this.ui.pushToast(i18n.t('toast.beeKilledMe'), {
            variant: 'danger',
            icon: 'heart_broken',
          });
        }
        break;
      case 'home_boost_activated':
        if (evt.side === this.localSide) {
          this.audio.playTurboBoost();
          this.ui.pushToast(i18n.t('toast.homeBoost'), {
            variant: 'blue',
            icon: 'bolt',
          });
        }
        break;
      case 'buff_activated':
        if (evt.side === this.localSide) {
          this.audio.playPollenFull();
          const key =
            evt.buff === 'speed'
              ? 'toast.buffSpeed'
              : evt.buff === 'magnet'
                ? 'toast.buffMagnet'
                : 'toast.buffShield';
          this.ui.pushToast(i18n.t(key), { variant: 'gold', icon: 'auto_awesome' });
        }
        break;
      case 'carnivore_snapped':
        if (evt.side === this.localSide) {
          this.audio.playBeeStung(false);
          this.ui.pushToast(
            i18n.t(evt.blocked ? 'toast.shieldBlocked' : 'toast.carnivoreSnapped'),
            { variant: evt.blocked ? 'blue' : 'danger', icon: evt.blocked ? 'shield' : 'warning' },
          );
        }
        break;
      case 'shield_blocked':
        if (evt.side === this.localSide) {
          this.audio.playPollenFull();
          this.ui.pushToast(i18n.t('toast.shieldBlocked'), { variant: 'blue', icon: 'shield' });
        }
        break;
      case 'boost_ring_passed':
        if (evt.side === this.localSide) {
          this.audio.playTurboBoost();
          this.ui.pushToast(i18n.t('toast.ringBoost'), { variant: 'blue', icon: 'air' });
        }
        break;
      case 'nectar_orb_picked':
        if (evt.side === this.localSide) {
          this.audio.playPollenSparkle(0.95);
        }
        break;
      case 'frenzy_started':
        this.audio.playStart();
        this.ui.pushToast(i18n.t('toast.frenzyStarted'), { variant: 'gold', icon: 'local_fire_department' });
        break;
      case 'match_end':
        this.inMatch = false;
        this.audio.setMusicMode('lobby');
        this.audio.playVictory(evt.summary.winner === this.localSide);
        this.ui.showResult(evt.summary, this.localSide);
        break;
    }
  }
}
