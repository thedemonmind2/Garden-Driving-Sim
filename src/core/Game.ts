import * as THREE from 'three';
import { VEHICLE_SPECS } from '../config/vehicles';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { VehiclePhysics } from '../physics/VehiclePhysics';
import { TrackSpline } from '../track/TrackSpline';
import { TrackEnvironment } from '../track/TrackEnvironment';
import { VehicleFactory, BuiltVehicleVisual } from '../vehicles/VehicleFactory';
import { InputManager } from '../input/InputManager';
import { CameraController } from '../camera/CameraController';
import { AudioEngine } from '../audio/AudioEngine';
import { ParticleSystem } from '../effects/ParticleSystem';
import { PostProcessingPipeline } from '../effects/PostProcessing';
import { AIRacerManager } from '../race/AIRacerManager';
import { HUD } from '../ui/HUD';
import { Menus } from '../ui/Menus';
import { GameMode, GameSettings, GraphicsQuality, LapState, VehicleId } from '../types/game';

export class Game {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly spline: TrackSpline;
  public readonly environment: TrackEnvironment;
  public readonly physicsWorld: PhysicsWorld;
  public readonly input: InputManager;
  public readonly cameraController: CameraController;
  public readonly audio: AudioEngine;
  public readonly particles: ParticleSystem;
  public readonly aiRacers: AIRacerManager;
  public readonly hud: HUD;
  public readonly menus: Menus;

  private readonly isMobileDevice =
    'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth <= 900;

  public currentVehicleId: VehicleId = 'f1';
  public currentMode: GameMode = 'free_drive';
  public settings: GameSettings = {
    graphics: this.isMobileDevice ? 'low' : 'high',
    weather: 'golden_hour',
    transmission: 'auto',
    assists: { abs: true, tc: true, esc: true, steeringAssist: true },
    bloom: !this.isMobileDevice,
    muted: false,
    masterVolume: 0.7,
    showTouchControls: this.isMobileDevice,
    rearViewMirror: false
  };

  private readonly mirrorCamera = new THREE.PerspectiveCamera(58, 180 / 56, 0.3, 600);
  private postProcessing: PostProcessingPipeline | null = null;
  private raceCountdownTimer = 0;
  private lastCountdownStep = 4;

  public vehiclePhysics: VehiclePhysics | null = null;
  public vehicleVisual: BuiltVehicleVisual | null = null;

  private lapState: LapState;
  private lastSampleIndex = 0;
  private isPlaying = false;
  private isPaused = false;
  private lastTime = performance.now();
  private physicsAccumulator = 0;
  private readonly fixedPhysicsDt = 1 / 60;
  private rafId = 0;
  private menuOrbitAngle = 0;

  constructor(private readonly canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isMobileDevice,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobileDevice ? 1.15 : 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isMobileDevice;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.2, 2200);

    this.spline = new TrackSpline();
    this.environment = new TrackEnvironment(this.spline, this.scene);
    this.physicsWorld = new PhysicsWorld();
    this.input = new InputManager();
    this.cameraController = new CameraController();
    this.audio = new AudioEngine();
    this.particles = new ParticleSystem(this.scene);
    this.aiRacers = new AIRacerManager(this.spline, this.scene);

    this.lapState = this.createInitialLapState();

    this.hud = new HUD(this.spline);
    this.menus = new Menus(this.settings);
    uiRoot.appendChild(this.hud.container);
    uiRoot.appendChild(this.menus.container);

    this.wireCallbacks();
    this.setupEnvironmentReflections();
    this.setupPostProcessing();
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private setupPostProcessing(): void {
    this.postProcessing = new PostProcessingPipeline(this.renderer, this.scene, this.camera);
  }

  private setupEnvironmentReflections(): void {
    // Lightweight procedural sky/ground PMREM env map for realistic car paint & mirror reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();

    const skyGeo = new THREE.SphereGeometry(20, 16, 12);
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 4;
    skyCanvas.height = 128;
    const ctx = skyCanvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0.0, '#1e4e8c');
    grad.addColorStop(0.45, '#8ec5f0');
    grad.addColorStop(0.52, '#e2eef8');
    grad.addColorStop(0.55, '#3b4536');
    grad.addColorStop(1.0, '#1e242b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 4, 128);

    const envTex = new THREE.CanvasTexture(skyCanvas);
    envTex.colorSpace = THREE.SRGBColorSpace;
    envScene.add(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ map: envTex, side: THREE.BackSide })));

    const rt = pmrem.fromScene(envScene, 0.03);
    this.scene.environment = rt.texture;
    envTex.dispose();
    skyGeo.dispose();
    pmrem.dispose();
  }

  private handleVisibilityChange = (): void => {
    if (!document.hidden) {
      this.lastTime = performance.now();
    }
  };

  private createInitialLapState(): LapState {
    return {
      lapNumber: 1,
      currentLapMs: 0,
      bestLapMs: null,
      lastLapMs: null,
      lapValid: true,
      sectorIndex: 0,
      totalCheckpoints: this.spline.checkpoints.length,
      passedCheckpoints: 0
    };
  }

  private wireCallbacks(): void {
    this.input.onCameraToggle = () => {
      if (!this.isPlaying || this.isPaused) return;
      const mode = this.cameraController.cycleMode();
      this.hud.setCameraMode(mode);
    };
    this.input.onResetVehicle = () => {
      if (!this.isPlaying || this.isPaused) return;
      this.resetVehicle();
    };
    this.input.onPauseToggle = () => {
      if (!this.isPlaying) return;
      this.togglePause();
    };
    this.input.onShiftUp = () => this.vehiclePhysics?.shiftUp();
    this.input.onShiftDown = () => this.vehiclePhysics?.shiftDown();

    // HUD buttons
    this.hud.onCameraClick = () => this.hud.setCameraMode(this.cameraController.cycleMode());
    this.hud.onResetClick = () => this.resetVehicle();
    this.hud.onPauseClick = () => this.togglePause();
    this.hud.onMuteClick = () => {
      this.settings.muted = !this.settings.muted;
      this.audio.setMuted(this.settings.muted);
      this.hud.setMuted(this.settings.muted);
      this.menus.syncSettingsUI();
    };
    this.hud.onQuickVehicleSelect = (id) => {
      this.audio.unlock();
      this.spawnVehicle(id);
    };
    this.hud.onTouchInput = (field, val) => {
      this.audio.unlock();
      if (field === 'handbrake') {
        this.input.touchState.handbrake = Boolean(val);
      } else {
        this.input.touchState[field] = Number(val);
      }
    };
    this.hud.onGfxCycleClick = () => {
      const order: GraphicsQuality[] = ['low', 'medium', 'high'];
      const next = order[(order.indexOf(this.settings.graphics) + 1) % order.length];
      this.settings.graphics = next;
      this.menus.syncSettingsUI();
      this.applySettings();
    };

    // Menus
    this.menus.onPlay = (vehicleId, mode) => {
      this.audio.unlock();
      this.startGame(vehicleId, mode);
    };
    this.menus.onVehicleSelected = (vehicleId) => {
      this.currentVehicleId = vehicleId;
      if (this.isPlaying) {
        this.spawnVehicle(vehicleId);
      }
    };
    this.menus.onModeSelected = (mode) => {
      this.currentMode = mode;
      this.hud.setMode(mode);
    };
    this.menus.onSettingsChanged = (s) => {
      this.settings = { ...s };
      this.applySettings();
    };
    this.menus.onResume = () => this.togglePause(false);
    this.menus.onRestart = () => this.resetVehicle();
  }

  private applySettings(): void {
    this.environment.setGraphicsQuality(this.settings.graphics, this.camera);
    this.environment.setWeather(this.settings.weather);
    const maxPr = this.isMobileDevice ? 1.15 : 2;
    const pr = this.settings.graphics === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, maxPr);
    this.renderer.setPixelRatio(pr);
    this.postProcessing?.setSize(window.innerWidth, window.innerHeight, pr);
    this.renderer.shadowMap.enabled = this.settings.graphics !== 'low';
    this.audio.setMuted(this.settings.muted);
    this.audio.setVolume(this.settings.masterVolume);
    this.hud.setMuted(this.settings.muted);
    this.hud.setGraphicsLabel(this.settings.graphics);
    this.hud.setTouchControlsVisible(this.settings.showTouchControls);
    if (this.vehiclePhysics) {
      this.vehiclePhysics.assists = { ...this.settings.assists };
      this.vehiclePhysics.transmissionMode = this.settings.transmission;
    }
  }

  public async init(): Promise<void> {
    this.menus.showScreen('loading');
    await this.physicsWorld.init();
    this.physicsWorld.createTrackColliders(
      this.environment.trackPhysicsVertices,
      this.environment.trackPhysicsIndices,
      this.environment.barrierSegments
    );

    this.spawnVehicle(this.currentVehicleId);
    this.applySettings();
    this.menus.showScreen('main');

    this.lastTime = performance.now();
    this.loop();
  }

  public startGame(vehicleId: VehicleId, mode: GameMode): void {
    this.currentMode = mode;
    this.isPlaying = true;
    this.isPaused = false;
    this.lapState = this.createInitialLapState();
    this.lastSampleIndex = 0;

    this.spawnVehicle(vehicleId);
    this.aiRacers.dispose();
    if (mode === 'race') {
      this.aiRacers.spawnGrid();
      this.raceCountdownTimer = 3.6;
      this.lastCountdownStep = 4;
      this.hud.setCountdown('3', 2);
    } else {
      this.raceCountdownTimer = 0;
      this.hud.setCountdown(null);
    }

    this.menus.showScreen('none');
    this.hud.setVisible(true);
    this.hud.setMode(mode);
    this.hud.setGraphicsLabel(this.settings.graphics);
    this.hud.setCameraMode(this.cameraController.mode);
    this.hud.setTouchControlsVisible(this.settings.showTouchControls);
  }

  public togglePause(forceState?: boolean): void {
    this.isPaused = forceState !== undefined ? forceState : !this.isPaused;
    if (this.isPaused) {
      this.menus.showScreen('pause');
      this.hud.setVisible(false);
    } else {
      this.menus.showScreen('none');
      this.hud.setVisible(true);
    }
  }

  public spawnVehicle(id: VehicleId): void {
    this.currentVehicleId = id;
    if (this.vehiclePhysics) {
      this.vehiclePhysics.dispose();
      this.vehiclePhysics = null;
    }
    if (this.vehicleVisual) {
      this.scene.remove(this.vehicleVisual.root);
      this.disposeObject3D(this.vehicleVisual.root);
      this.vehicleVisual = null;
    }

    const spec = VEHICLE_SPECS[id];
    const start = this.spline.getStartTransform();
    start.position.y = this.physicsWorld.getSurfaceHeightAt(start.position.x, start.position.z, start.position.y);
    this.vehiclePhysics = new VehiclePhysics(this.physicsWorld.world, spec, start.position, start.quaternion);
    this.vehiclePhysics.assists = { ...this.settings.assists };
    this.vehiclePhysics.transmissionMode = this.settings.transmission;
    this.vehicleVisual = VehicleFactory.createVehicleVisual(spec);
    this.scene.add(this.vehicleVisual.root);
    // Non-blocking optional Blender .glb override (/public/models/<id>.glb)
    VehicleFactory.tryLoadBlenderModel(spec, this.vehicleVisual.bodyGroup).catch(() => {});

    this.cameraController.snapTo(start.position, start.quaternion, spec);
    this.physicsAccumulator = 0;
  }

  public resetVehicle(): void {
    if (!this.vehiclePhysics) return;
    const t = this.vehiclePhysics.body.translation();
    const closest = this.spline.getClosestSample(new THREE.Vector3(t.x, t.y, t.z));
    const s = closest.sample;
    const surfaceY = this.physicsWorld.getSurfaceHeightAt(s.position.x, s.position.z, s.position.y);
    const pos = new THREE.Vector3(s.position.x, surfaceY, s.position.z);
    const mat = new THREE.Matrix4().lookAt(pos, pos.clone().add(s.tangent), new THREE.Vector3(0, 1, 0));
    const quat = new THREE.Quaternion().setFromRotationMatrix(mat);
    this.vehiclePhysics.reset(pos, quat);
    this.cameraController.snapTo(pos, quat, this.vehiclePhysics.spec);
    this.physicsAccumulator = 0;
  }

  private updateLapTiming(pos: THREE.Vector3, dt: number): void {
    if (this.currentMode === 'free_drive') return;

    this.lapState.currentLapMs += dt * 1000;
    const closest = this.spline.getClosestSample(pos);

    // Off-track validity check (asphalt half-width + kerb = 8.4m)
    if (closest.lateralDist > this.spline.trackWidth * 0.5 + 1.4) {
      this.lapState.lapValid = false;
    }

    // Track progress along spline samples (480 samples)
    const total = this.spline.samples.length;
    const prevIdx = this.lastSampleIndex;
    const currIdx = closest.index;

    // Checkpoint sector tracking
    const sector = Math.floor((currIdx / total) * this.lapState.totalCheckpoints);
    if (sector === (this.lapState.sectorIndex + 1) % this.lapState.totalCheckpoints) {
      this.lapState.sectorIndex = sector;
      this.lapState.passedCheckpoints++;
    }

    // Detect crossing start/finish line forward (from high index > 440 to low index < 40)
    if (prevIdx > total - 40 && currIdx < 40 && this.lapState.passedCheckpoints >= this.lapState.totalCheckpoints - 2) {
      if (this.lapState.lapValid && this.lapState.currentLapMs > 5000) {
        this.lapState.lastLapMs = this.lapState.currentLapMs;
        if (this.lapState.bestLapMs === null || this.lapState.currentLapMs < this.lapState.bestLapMs) {
          this.lapState.bestLapMs = this.lapState.currentLapMs;
        }
      } else {
        this.lapState.lastLapMs = this.lapState.currentLapMs;
      }
      this.lapState.lapNumber++;
      this.lapState.currentLapMs = 0;
      this.lapState.lapValid = true;
      this.lapState.passedCheckpoints = 0;
      this.lapState.sectorIndex = 0;
    }

    this.lastSampleIndex = currIdx;
  }

  private handleResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    const maxPr = this.isMobileDevice ? 1.15 : 2;
    const pr = this.settings.graphics === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, maxPr);
    this.postProcessing?.setSize(window.innerWidth, window.innerHeight, pr);
  };

  private loop = (): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    if (this.isPlaying && !this.isPaused && this.vehiclePhysics && this.vehicleVisual) {
      let inputState = this.input.getVehicleInput();

      // F1 Start Countdown lock in AI Race mode
      if (this.currentMode === 'race' && this.raceCountdownTimer > 0) {
        this.raceCountdownTimer -= dt;
        if (this.raceCountdownTimer > 0.6) {
          inputState = { throttle: 0, brake: 1, steer: 0, handbrake: false };
          const step = Math.ceil(this.raceCountdownTimer - 0.6); // 3, 2, 1
          if (step !== this.lastCountdownStep && step >= 1 && step <= 3) {
            this.lastCountdownStep = step;
            this.hud.setCountdown(String(step), 6 - step * 2 + 1);
            this.audio.playCountdownBeep(false);
          }
        } else {
          if (this.lastCountdownStep !== 0) {
            this.lastCountdownStep = 0;
            this.hud.setCountdown('GO!', 0);
            this.audio.playCountdownBeep(true);
          }
        }
        if (this.raceCountdownTimer <= 0) {
          this.hud.setCountdown(null);
        }
      }

      const startFallback = this.spline.getStartTransform();

      // Fixed-timestep physics accumulator (deterministic across 30/60/120Hz displays)
      this.physicsAccumulator = Math.min(this.physicsAccumulator + dt, this.fixedPhysicsDt * 4);
      while (this.physicsAccumulator >= this.fixedPhysicsDt) {
        this.vehiclePhysics.capturePrevTransform();
        this.vehiclePhysics.update(this.fixedPhysicsDt, inputState);
        this.physicsWorld.step(this.fixedPhysicsDt);
        this.vehiclePhysics.enforceSafetyClamps(startFallback.position, startFallback.quaternion);
        this.vehiclePhysics.syncCurrentTransform();
        this.physicsAccumulator -= this.fixedPhysicsDt;
      }

      const alpha = this.physicsAccumulator / this.fixedPhysicsDt;
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      this.vehiclePhysics.getInterpolatedTransform(alpha, pos, quat);

      this.vehicleVisual.root.position.copy(pos);
      this.vehicleVisual.root.quaternion.copy(quat);
      this.vehicleVisual.bodyGroup.rotation.z = this.vehiclePhysics.telemetry.leanAngle;

      for (let i = 0; i < this.vehicleVisual.wheels.length; i++) {
        const wVis = this.vehicleVisual.wheels[i];
        const wPhys = this.vehiclePhysics.wheelStates[i];
        const wSpec = this.vehiclePhysics.spec.wheels[i];
        wVis.steerPivot.rotation.y = wPhys.steerAngle;
        wVis.steerPivot.position.y = wSpec.offsetY + wPhys.compression * 0.12;
        wVis.spinGroup.rotation.x = -wPhys.spinAngle;
      }

      this.updateLapTiming(pos, dt);

      // Pooled Particles (tire smoke/dust on skid or off-track)
      if (!this.isMobileDevice || this.settings.graphics !== 'low') {
        const isOff = !this.lapState.lapValid;
        for (const ws of this.vehiclePhysics.wheelStates) {
          if (ws.grounded && (ws.skidIntensity > 0.28 || (isOff && this.vehiclePhysics.telemetry.speedKmh > 18))) {
            if (Math.random() < 0.45) {
              this.particles.emitTireSmoke(ws.contactPoint, isOff);
            }
          }
        }
        this.particles.update(dt);
      }

      // Multi-Car AI Race update & live position
      if (this.currentMode === 'race') {
        const playerProgress = (this.lapState.lapNumber - 1) * this.spline.samples.length + this.lastSampleIndex;
        this.aiRacers.update(dt, this.raceCountdownTimer <= 0.6, pos, playerProgress);
        const { rank, total } = this.aiRacers.getPlayerRank(playerProgress);
        this.hud.setRacePosition(rank, total);
      }
      const lv = this.vehiclePhysics.body.linvel();
      this.cameraController.update(
        this.camera,
        pos,
        quat,
        this.vehiclePhysics.telemetry.speedKmh,
        this.vehiclePhysics.spec,
        dt,
        new THREE.Vector3(lv.x, lv.y, lv.z)
      );
      this.environment.updateSunTarget(pos);
      if (!this.isMobileDevice || this.settings.graphics !== 'low') {
        this.environment.updateAnimations(now / 1000);
      }
      this.hud.update(this.vehiclePhysics.spec, this.vehiclePhysics.telemetry, this.lapState, pos);
      this.audio.update(this.vehiclePhysics.spec, this.vehiclePhysics.telemetry, true);
    } else {
      // Gentle scenic orbit camera behind starting grid while in main menu
      this.audio.update(VEHICLE_SPECS[this.currentVehicleId], this.vehiclePhysics?.telemetry ?? ({} as never), false);
      if (!this.isPlaying && this.vehicleVisual) {
        this.menuOrbitAngle += dt * 0.22;
        const p = this.vehicleVisual.root.position;
        this.camera.position.set(
          p.x + Math.sin(this.menuOrbitAngle) * 7.5,
          p.y + 2.8,
          p.z + Math.cos(this.menuOrbitAngle) * 7.5
        );
        this.camera.lookAt(p.x, p.y + 0.8, p.z);
      }
    }

    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
    if (!this.isMobileDevice && this.settings.graphics !== 'low' && this.postProcessing) {
      const speedKmh = this.isPlaying && this.vehiclePhysics ? this.vehiclePhysics.telemetry.speedKmh : 0;
      const bloomOn = this.settings.bloom && this.settings.graphics === 'high';
      this.postProcessing.setSpeed(speedKmh, bloomOn);
      this.postProcessing.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Optional low-res rear-view mirror pass (off by default on mobile/low-end)
    if (this.settings.rearViewMirror && this.isPlaying && !this.isPaused && this.vehicleVisual) {
      const mw = 180;
      const mh = 56;
      const mx = Math.floor((window.innerWidth - mw) / 2);
      const my = window.innerHeight - mh - 74;

      const vPos = this.vehicleVisual.root.position;
      const vQuat = this.vehicleVisual.root.quaternion;
      const backward = new THREE.Vector3(0, 0, 1).applyQuaternion(vQuat).normalize();
      this.mirrorCamera.position.copy(vPos).add(new THREE.Vector3(0, 1.55, 0)).addScaledVector(backward, 0.4);
      this.mirrorCamera.lookAt(this.mirrorCamera.position.clone().addScaledVector(backward, 30));

      const prevShadows = this.renderer.shadowMap.enabled;
      this.renderer.shadowMap.enabled = false;
      this.renderer.setScissorTest(true);
      this.renderer.setViewport(mx, my, mw, mh);
      this.renderer.setScissor(mx, my, mw, mh);
      this.renderer.clearDepth();
      this.renderer.render(this.scene, this.mirrorCamera);
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
      this.renderer.shadowMap.enabled = prevShadows;
    }
  };

  private disposeObject3D(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else {
          child.material.dispose();
        }
      }
    });
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.input.dispose();
    this.renderer.dispose();
  }
}
