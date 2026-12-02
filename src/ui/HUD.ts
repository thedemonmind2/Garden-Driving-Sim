import * as THREE from 'three';
import { TrackSpline } from '../track/TrackSpline';
import { CameraMode, GameMode, LapState, VehicleId, VehicleSpec, VehicleTelemetry } from '../types/game';
import { VEHICLE_LIST } from '../config/vehicles';

export class HUD {
  public readonly container: HTMLDivElement;

  private speedEl!: HTMLElement;
  private gearEl!: HTMLElement;
  private rpmBarEl!: HTMLElement;
  private rpmTextEl!: HTMLElement;
  private throttleBarEl!: HTMLElement;
  private brakeBarEl!: HTMLElement;
  private fuelBarEl!: HTMLElement;
  private damageBarEl!: HTMLElement;
  private vehicleNameEl!: HTMLElement;
  private modeBadgeEl!: HTMLElement;
  private camBadgeEl!: HTMLElement;
  private lapNumEl!: HTMLElement;
  private curLapEl!: HTMLElement;
  private bestLapEl!: HTMLElement;
  private lastLapEl!: HTMLElement;
  private validityEl!: HTMLElement;
  private absBadgeEl!: HTMLElement;
  private tcBadgeEl!: HTMLElement;
  private driftBadgeEl!: HTMLElement;
  private minimapCtx!: CanvasRenderingContext2D;
  private minimapBounds = { minX: 0, maxX: 1, minZ: 0, maxZ: 1 };
  private touchControlsEl!: HTMLElement;
  private testingSwitcherEl!: HTMLElement;

  public onCameraClick?: () => void;
  public onMuteClick?: () => void;
  public onPauseClick?: () => void;
  public onResetClick?: () => void;
  public onQuickVehicleSelect?: (id: VehicleId) => void;
  public onTouchInput?: (field: 'throttle' | 'brake' | 'steer' | 'handbrake', val: number | boolean) => void;

  constructor(private readonly spline: TrackSpline) {
    this.container = document.createElement('div');
    this.container.className = 'hud-root hidden';
    this.computeMinimapBounds();
    this.render();
  }

  private computeMinimapBounds(): void {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of this.spline.minimapPoints) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const pad = 28;
    this.minimapBounds = { minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
  }

  private render(): void {
    this.container.innerHTML = `
      <div class="hud-top-bar">
        <div class="hud-top-left">
          <div class="hud-pill mode-pill" id="hud-mode-badge">FREE DRIVE</div>
          <button class="hud-btn" id="hud-cam-btn" title="Change Camera (C)">CAM: <span id="hud-cam-mode">CHASE</span></button>
          <button class="hud-btn" id="hud-reset-btn" title="Reset Vehicle (R)">RESET</button>
          <button class="hud-btn" id="hud-mute-btn" title="Mute / Unmute">AUDIO</button>
          <button class="hud-btn danger" id="hud-pause-btn" title="Pause (ESC)">PAUSE</button>
        </div>

        <div class="hud-lap-panel">
          <div class="lap-col">
            <span class="lap-label">LAP</span>
            <span class="lap-val" id="hud-lap-num">1</span>
          </div>
          <div class="lap-col">
            <span class="lap-label">CURRENT</span>
            <span class="lap-val mono" id="hud-cur-lap">00:00.00</span>
          </div>
          <div class="lap-col">
            <span class="lap-label">BEST</span>
            <span class="lap-val mono cyan" id="hud-best-lap">--:--.--</span>
          </div>
          <div class="lap-col">
            <span class="lap-label">LAST</span>
            <span class="lap-val mono" id="hud-last-lap">--:--.--</span>
          </div>
          <div class="lap-validity valid" id="hud-validity">VALID LAP</div>
        </div>

        <div class="hud-minimap-wrap">
          <canvas id="hud-minimap" width="164" height="140"></canvas>
        </div>
      </div>

      <div class="hud-testing-switcher hidden" id="hud-testing-switcher">
        <span class="testing-label">QUICK TEST VEHICLE:</span>
        ${VEHICLE_LIST.map(
          (v) => `<button class="testing-btn" data-veh="${v.id}">${v.name.split(' ')[0]}</button>`
        ).join('')}
      </div>

      <div class="hud-bottom-row">
        <div class="hud-status-card">
          <div class="veh-title" id="hud-veh-name">Apex F1-26</div>
          <div class="status-meter">
            <span>FUEL</span>
            <div class="meter-track"><div class="meter-fill cyan" id="hud-fuel-bar" style="width:100%"></div></div>
          </div>
          <div class="status-meter">
            <span>DAMAGE</span>
            <div class="meter-track"><div class="meter-fill red" id="hud-damage-bar" style="width:0%"></div></div>
          </div>
          <div class="status-badges">
            <span class="s-badge" id="hud-abs">ABS</span>
            <span class="s-badge" id="hud-tc">TC</span>
            <span class="s-badge warn" id="hud-drift">DRIFT</span>
          </div>
        </div>

        <div class="hud-tacho-card">
          <div class="pedal-bars">
            <div class="pedal-col">
              <div class="pedal-track"><div class="pedal-fill brake" id="hud-brake-bar"></div></div>
              <span>BRK</span>
            </div>
            <div class="pedal-col">
              <div class="pedal-track"><div class="pedal-fill throttle" id="hud-throttle-bar"></div></div>
              <span>THR</span>
            </div>
          </div>

          <div class="speed-gear-wrap">
            <div class="speed-block">
              <div class="speed-digits" id="hud-speed">0</div>
              <div class="speed-unit">KM/H</div>
            </div>
            <div class="gear-box" id="hud-gear">N</div>
          </div>

          <div class="rpm-section">
            <div class="rpm-bar-bg"><div class="rpm-bar-fill" id="hud-rpm-bar"></div></div>
            <div class="rpm-label" id="hud-rpm-text">0 RPM</div>
          </div>
        </div>
      </div>

      <div class="touch-controls hidden" id="touch-controls">
        <div class="touch-left">
          <button class="touch-btn" id="tc-left">◀</button>
          <button class="touch-btn" id="tc-right">▶</button>
        </div>
        <div class="touch-right">
          <button class="touch-btn handbrake" id="tc-hb">HB</button>
          <button class="touch-btn brake" id="tc-brake">BRAKE</button>
          <button class="touch-btn gas" id="tc-gas">GAS</button>
        </div>
      </div>
    `;

    this.speedEl = this.container.querySelector('#hud-speed')!;
    this.gearEl = this.container.querySelector('#hud-gear')!;
    this.rpmBarEl = this.container.querySelector('#hud-rpm-bar')!;
    this.rpmTextEl = this.container.querySelector('#hud-rpm-text')!;
    this.throttleBarEl = this.container.querySelector('#hud-throttle-bar')!;
    this.brakeBarEl = this.container.querySelector('#hud-brake-bar')!;
    this.fuelBarEl = this.container.querySelector('#hud-fuel-bar')!;
    this.damageBarEl = this.container.querySelector('#hud-damage-bar')!;
    this.vehicleNameEl = this.container.querySelector('#hud-veh-name')!;
    this.modeBadgeEl = this.container.querySelector('#hud-mode-badge')!;
    this.camBadgeEl = this.container.querySelector('#hud-cam-mode')!;
    this.lapNumEl = this.container.querySelector('#hud-lap-num')!;
    this.curLapEl = this.container.querySelector('#hud-cur-lap')!;
    this.bestLapEl = this.container.querySelector('#hud-best-lap')!;
    this.lastLapEl = this.container.querySelector('#hud-last-lap')!;
    this.validityEl = this.container.querySelector('#hud-validity')!;
    this.absBadgeEl = this.container.querySelector('#hud-abs')!;
    this.tcBadgeEl = this.container.querySelector('#hud-tc')!;
    this.driftBadgeEl = this.container.querySelector('#hud-drift')!;
    this.touchControlsEl = this.container.querySelector('#touch-controls')!;
    this.testingSwitcherEl = this.container.querySelector('#hud-testing-switcher')!;

    const mapCanvas = this.container.querySelector('#hud-minimap') as HTMLCanvasElement;
    this.minimapCtx = mapCanvas.getContext('2d')!;

    this.container.querySelector('#hud-cam-btn')!.addEventListener('click', () => this.onCameraClick?.());
    this.container.querySelector('#hud-mute-btn')!.addEventListener('click', () => this.onMuteClick?.());
    this.container.querySelector('#hud-pause-btn')!.addEventListener('click', () => this.onPauseClick?.());
    this.container.querySelector('#hud-reset-btn')!.addEventListener('click', () => this.onResetClick?.());

    this.container.querySelectorAll('.testing-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.veh as VehicleId;
        this.onQuickVehicleSelect?.(id);
      });
    });

    this.bindTouchButtons();
  }

  private bindTouchButtons(): void {
    const bindHold = (sel: string, onDown: () => void, onUp: () => void) => {
      const el = this.container.querySelector(sel) as HTMLElement;
      const release = () => {
        el.classList.remove('pressed');
        onUp();
      };
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        el.setPointerCapture?.(e.pointerId);
        el.classList.add('pressed');
        onDown();
      });
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('lostpointercapture', release);
    };

    bindHold('#tc-gas', () => this.onTouchInput?.('throttle', 1), () => this.onTouchInput?.('throttle', 0));
    bindHold('#tc-brake', () => this.onTouchInput?.('brake', 1), () => this.onTouchInput?.('brake', 0));
    bindHold('#tc-left', () => this.onTouchInput?.('steer', 1), () => this.onTouchInput?.('steer', 0));
    bindHold('#tc-right', () => this.onTouchInput?.('steer', -1), () => this.onTouchInput?.('steer', 0));
    bindHold('#tc-hb', () => this.onTouchInput?.('handbrake', true), () => this.onTouchInput?.('handbrake', false));
  }

  public setVisible(visible: boolean): void {
    this.container.classList.toggle('hidden', !visible);
  }

  public setTouchControlsVisible(visible: boolean): void {
    this.touchControlsEl.classList.toggle('hidden', !visible);
  }

  public setMode(mode: GameMode): void {
    const labels: Record<GameMode, string> = {
      free_drive: 'FREE DRIVE',
      practice: 'PRACTICE',
      time_trial: 'TIME TRIAL',
      vehicle_testing: 'VEHICLE TESTING'
    };
    this.modeBadgeEl.textContent = labels[mode];
    this.testingSwitcherEl.classList.toggle('hidden', mode !== 'vehicle_testing');
  }

  public setCameraMode(mode: CameraMode): void {
    this.camBadgeEl.textContent = mode.toUpperCase();
  }

  public setMuted(muted: boolean): void {
    const btn = this.container.querySelector('#hud-mute-btn')!;
    btn.textContent = muted ? 'MUTED' : 'AUDIO';
    btn.classList.toggle('danger', muted);
  }

  public update(spec: VehicleSpec, telemetry: VehicleTelemetry, lap: LapState, playerPos: THREE.Vector3): void {
    this.vehicleNameEl.textContent = spec.name;
    this.speedEl.textContent = String(telemetry.speedKmh);
    this.gearEl.textContent = telemetry.gear === 0 ? 'N' : telemetry.gear === -1 ? 'R' : String(telemetry.gear);

    const rpmPct = Math.min(100, (telemetry.rpm / Math.max(1, telemetry.maxRpm)) * 100);
    this.rpmBarEl.style.width = `${rpmPct}%`;
    this.rpmBarEl.classList.toggle('redline', rpmPct > 86);
    this.rpmTextEl.textContent = `${Math.round(telemetry.rpm)} ${spec.engineType === 'bicycle' ? 'CADENCE' : 'RPM'}`;

    this.throttleBarEl.style.height = `${Math.round(telemetry.throttle * 100)}%`;
    this.brakeBarEl.style.height = `${Math.round(telemetry.brake * 100)}%`;
    this.fuelBarEl.style.width = `${Math.round(telemetry.fuel)}%`;
    this.damageBarEl.style.width = `${Math.round(telemetry.damage)}%`;

    this.absBadgeEl.classList.toggle('active', telemetry.absActive);
    this.tcBadgeEl.classList.toggle('active', telemetry.tcActive);
    this.driftBadgeEl.classList.toggle('active', telemetry.isDrifting);

    this.lapNumEl.textContent = String(lap.lapNumber);
    this.curLapEl.textContent = this.formatTime(lap.currentLapMs);
    this.bestLapEl.textContent = lap.bestLapMs !== null ? this.formatTime(lap.bestLapMs) : '--:--.--';
    this.lastLapEl.textContent = lap.lastLapMs !== null ? this.formatTime(lap.lastLapMs) : '--:--.--';

    this.validityEl.textContent = lap.lapValid ? 'VALID LAP' : 'OFF TRACK - INVALID';
    this.validityEl.classList.toggle('valid', lap.lapValid);
    this.validityEl.classList.toggle('invalid', !lap.lapValid);

    this.drawMinimap(playerPos);
  }

  private drawMinimap(playerPos: THREE.Vector3): void {
    const ctx = this.minimapCtx;
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    ctx.clearRect(0, 0, w, h);

    const { minX, maxX, minZ, maxZ } = this.minimapBounds;
    const scale = Math.min((w - 16) / (maxX - minX), (h - 16) / (maxZ - minZ));
    const offsetX = (w - (maxX - minX) * scale) / 2;
    const offsetY = (h - (maxZ - minZ) * scale) / 2;

    const toX = (x: number) => offsetX + (x - minX) * scale;
    const toY = (z: number) => offsetY + (z - minZ) * scale;

    // Circuit path
    ctx.beginPath();
    this.spline.minimapPoints.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(toX(p.x), toY(p.z));
      else ctx.lineTo(toX(p.x), toY(p.z));
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.55)';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Start/Finish marker
    const s0 = this.spline.samples[0].position;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(toX(s0.x) - 3, toY(s0.z) - 3, 6, 6);

    // Player dot
    ctx.beginPath();
    ctx.arc(toX(playerPos.x), toY(playerPos.z), 4.8, 0, Math.PI * 2);
    ctx.fillStyle = '#ff2a4b';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  }

  private formatTime(ms: number): string {
    const totalSec = ms / 1000;
    const mins = Math.floor(totalSec / 60);
    const secs = Math.floor(totalSec % 60);
    const centis = Math.floor((ms % 1000) / 10);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
  }
}
