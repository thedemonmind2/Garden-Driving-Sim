import * as THREE from 'three';
import { TrackSpline } from '../track/TrackSpline';
import { CameraMode, GameMode, GraphicsQuality, LapState, VehicleId, VehicleSpec, VehicleTelemetry } from '../types/game';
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
  private bestLapBottomEl!: HTMLElement;
  private lastLapEl!: HTMLElement;
  private validityEl!: HTMLElement;
  private timerValidityEl!: HTMLElement;
  private offTrackBannerEl!: HTMLElement;
  private absBadgeEl!: HTMLElement;
  private tcBadgeEl!: HTMLElement;
  private escBadgeEl!: HTMLElement;
  private driftBadgeEl!: HTMLElement;
  private tyreInfoEl!: HTMLElement;
  private transBadgeEl!: HTMLElement;
  private minimapCtx!: CanvasRenderingContext2D;
  private traceCtx!: CanvasRenderingContext2D;
  private minimapBounds = { minX: 0, maxX: 1, minZ: 0, maxZ: 1 };
  private touchControlsEl!: HTMLElement;
  private testingSwitcherEl!: HTMLElement;
  private gfxBtnEl!: HTMLElement;
  private racePosEl!: HTMLElement;
  private countdownEl!: HTMLElement;
  private countdownTextEl!: HTMLElement;

  // Rolling telemetry trace buffers
  private readonly traceLen = 80;
  private thrHistory = new Float32Array(80);
  private brkHistory = new Float32Array(80);
  private strHistory = new Float32Array(80);

  public onCameraClick?: () => void;
  public onMuteClick?: () => void;
  public onPauseClick?: () => void;
  public onResetClick?: () => void;
  public onGfxCycleClick?: () => void;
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
        <!-- TOP LEFT: Session Pill + White-Outlined Minimap -->
        <div class="hud-left-cluster">
          <div class="lc-session-box">
            <div class="lc-session-top">
              <span class="lc-mode" id="hud-mode-badge">FREE DRIVE</span>
              <span class="lc-lap">LAP <strong id="hud-lap-num">1</strong></span>
              <span class="lc-pos hidden" id="hud-race-pos">POS 6/6</span>
              <span class="lap-validity valid" id="hud-validity">VALID</span>
            </div>
            <div class="lc-session-sub">DRY &nbsp; AIR 27° &nbsp; TRACK 41°</div>
          </div>
          <div class="hud-minimap-clean">
            <canvas id="hud-minimap" width="168" height="128"></canvas>
          </div>
        </div>

        <!-- TOP CENTER: Controls + Off-Track Warning -->
        <div class="hud-center-cluster">
          <div class="hud-quick-actions">
            <button class="hud-btn" id="hud-cam-btn" title="Change Camera (C)">CAM: <span id="hud-cam-mode">CHASE</span></button>
            <button class="hud-btn" id="hud-gfx-btn" title="Cycle Graphics Quality">GFX: LOW</button>
            <button class="hud-btn" id="hud-reset-btn" title="Reset Vehicle (R)">RESET</button>
            <button class="hud-btn" id="hud-mute-btn" title="Mute / Unmute">AUDIO</button>
            <button class="hud-btn danger" id="hud-pause-btn" title="Pause (ESC)">PAUSE</button>
          </div>
          <div class="lc-countdown hidden" id="hud-countdown">
            <div class="cd-lights" id="hud-cd-lights">
              <span class="cd-dot"></span><span class="cd-dot"></span><span class="cd-dot"></span><span class="cd-dot"></span><span class="cd-dot"></span>
            </div>
            <div class="cd-text" id="hud-cd-text">3</div>
          </div>
          <div class="lc-offtrack-banner hidden" id="hud-offtrack-banner">
            <span class="ot-tag">TRACK LIMITS</span>
            <span>OFF THE TRACK · LAP INVALID</span>
          </div>
        </div>

        <!-- TOP RIGHT: LibreCorsa Timing Box -->
        <div class="lc-timer-box">
          <div class="lc-timer-header">
            <span class="lc-timer-big" id="hud-cur-lap">0:00.000</span>
            <div class="lc-timer-meta">
              <span>LAP TIME</span>
              <span class="lc-timer-val" id="hud-timer-valid">VALID</span>
            </div>
          </div>
          <div class="lc-timer-splits">
            <div><span>LAST</span><strong id="hud-last-lap">--:--.--</strong></div>
            <div><span>BEST</span><strong class="cyan" id="hud-best-lap">--:--.--</strong></div>
          </div>
        </div>
      </div>

      <div class="hud-testing-switcher hidden" id="hud-testing-switcher">
        <span class="testing-label">QUICK TEST VEHICLE:</span>
        ${VEHICLE_LIST.map(
          (v) => `<button class="testing-btn" data-veh="${v.id}">${v.name.split(' ')[0]}</button>`
        ).join('')}
      </div>

      <div class="hud-bottom-broadcast">
        <!-- BOTTOM LEFT: Live Telemetry Trace -->
        <div class="lc-trace-card">
          <div class="lc-trace-header">
            <span class="t-thr">THR</span>
            <span class="t-brk">BRK</span>
            <span class="t-str">STR</span>
          </div>
          <div class="lc-trace-body">
            <canvas id="hud-trace" width="160" height="58"></canvas>
            <div class="lc-mini-pedals">
              <div class="pedal-track"><div class="pedal-fill brake" id="hud-brake-bar"></div></div>
              <div class="pedal-track"><div class="pedal-fill throttle" id="hud-throttle-bar"></div></div>
            </div>
          </div>
        </div>

        <!-- BOTTOM CENTER: LibreCorsa Broadcast Dash -->
        <div class="lc-dash-bar">
          <div class="lc-dash-wing left">
            <div class="veh-title" id="hud-veh-name">Apex F1-26</div>
            <div class="lc-meters">
              <div class="status-meter">
                <span>FUEL</span>
                <div class="meter-track"><div class="meter-fill cyan" id="hud-fuel-bar" style="width:100%"></div></div>
              </div>
              <div class="status-meter">
                <span>DMG</span>
                <div class="meter-track"><div class="meter-fill red" id="hud-damage-bar" style="width:0%"></div></div>
              </div>
            </div>
          </div>

          <div class="lc-speed-center">
            <div class="speed-block">
              <div class="speed-digits" id="hud-speed">0</div>
              <div class="speed-unit">KM/H</div>
            </div>
            <div class="lc-gear-tilted" id="hud-gear">N</div>
          </div>

          <div class="lc-dash-wing right">
            <div class="lc-best-mini">BEST <strong id="hud-best-bottom">--:--.--</strong></div>
            <div class="rpm-bar-bg"><div class="rpm-bar-fill" id="hud-rpm-bar"></div></div>
            <div class="lc-wing-bottom">
              <div class="status-badges">
                <span class="s-badge" id="hud-abs">ABS</span>
                <span class="s-badge" id="hud-tc">TC</span>
                <span class="s-badge" id="hud-esc">ESC</span>
                <span class="s-badge warn" id="hud-drift">DRIFT</span>
              </div>
              <span class="rpm-label" id="hud-rpm-text">0 RPM</span>
            </div>
            <div class="lc-best-mini">
              <span id="hud-tyre-info">TYRE 45°C · 100%</span>
              <strong id="hud-trans-mode">AUTO</strong>
            </div>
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
    this.bestLapBottomEl = this.container.querySelector('#hud-best-bottom')!;
    this.lastLapEl = this.container.querySelector('#hud-last-lap')!;
    this.validityEl = this.container.querySelector('#hud-validity')!;
    this.timerValidityEl = this.container.querySelector('#hud-timer-valid')!;
    this.offTrackBannerEl = this.container.querySelector('#hud-offtrack-banner')!;
    this.absBadgeEl = this.container.querySelector('#hud-abs')!;
    this.tcBadgeEl = this.container.querySelector('#hud-tc')!;
    this.escBadgeEl = this.container.querySelector('#hud-esc')!;
    this.driftBadgeEl = this.container.querySelector('#hud-drift')!;
    this.tyreInfoEl = this.container.querySelector('#hud-tyre-info')!;
    this.transBadgeEl = this.container.querySelector('#hud-trans-mode')!;
    this.touchControlsEl = this.container.querySelector('#touch-controls')!;
    this.testingSwitcherEl = this.container.querySelector('#hud-testing-switcher')!;
    this.gfxBtnEl = this.container.querySelector('#hud-gfx-btn')!;
    this.racePosEl = this.container.querySelector('#hud-race-pos')!;
    this.countdownEl = this.container.querySelector('#hud-countdown')!;
    this.countdownTextEl = this.container.querySelector('#hud-cd-text')!;

    this.minimapCtx = (this.container.querySelector('#hud-minimap') as HTMLCanvasElement).getContext('2d')!;
    this.traceCtx = (this.container.querySelector('#hud-trace') as HTMLCanvasElement).getContext('2d')!;

    this.container.querySelector('#hud-cam-btn')!.addEventListener('click', () => this.onCameraClick?.());
    this.gfxBtnEl.addEventListener('click', () => this.onGfxCycleClick?.());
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
      vehicle_testing: 'VEHICLE TESTING',
      race: 'AI RACE'
    };
    this.modeBadgeEl.textContent = labels[mode];
    this.testingSwitcherEl.classList.toggle('hidden', mode !== 'vehicle_testing');
    this.racePosEl.classList.toggle('hidden', mode !== 'race');
  }

  public setGraphicsLabel(q: GraphicsQuality): void {
    this.gfxBtnEl.textContent = `GFX: ${q === 'medium' ? 'MED' : q.toUpperCase()}`;
  }

  public setRacePosition(rank: number, total: number): void {
    this.racePosEl.textContent = `POS ${rank}/${total}`;
  }

  public setCountdown(text: string | null, litCount = 0): void {
    if (!text) {
      this.countdownEl.classList.add('hidden');
      return;
    }
    this.countdownEl.classList.remove('hidden');
    this.countdownTextEl.textContent = text;
    this.countdownTextEl.classList.toggle('go', text === 'GO!');
    const dots = this.container.querySelectorAll('#hud-cd-lights .cd-dot');
    dots.forEach((d, idx) => d.classList.toggle('lit', idx < litCount));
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
    this.rpmTextEl.textContent = `${Math.round(telemetry.rpm)} ${spec.engineType === 'bicycle' ? 'CAD' : 'RPM'}`;

    this.throttleBarEl.style.height = `${Math.round(telemetry.throttle * 100)}%`;
    this.brakeBarEl.style.height = `${Math.round(telemetry.brake * 100)}%`;
    this.fuelBarEl.style.width = `${Math.round(telemetry.fuel)}%`;
    this.damageBarEl.style.width = `${Math.round(telemetry.damage)}%`;

    this.absBadgeEl.classList.toggle('active', telemetry.absActive);
    this.tcBadgeEl.classList.toggle('active', telemetry.tcActive);
    this.escBadgeEl.classList.toggle('active', telemetry.escActive);
    this.driftBadgeEl.classList.toggle('active', telemetry.isDrifting);
    this.tyreInfoEl.textContent = `TYRE ${telemetry.tyreTemp}°C · ${telemetry.tyreLife}%`;
    this.transBadgeEl.textContent = telemetry.transmissionMode === 'manual' ? 'MAN' : 'AUTO';

    this.lapNumEl.textContent = String(lap.lapNumber);
    this.curLapEl.textContent = this.formatTime(lap.currentLapMs);
    const bestText = lap.bestLapMs !== null ? this.formatTime(lap.bestLapMs) : '--:--.--';
    this.bestLapEl.textContent = bestText;
    this.bestLapBottomEl.textContent = bestText;
    this.lastLapEl.textContent = lap.lastLapMs !== null ? this.formatTime(lap.lastLapMs) : '--:--.--';

    this.validityEl.textContent = lap.lapValid ? 'VALID' : 'INVALID';
    this.validityEl.classList.toggle('valid', lap.lapValid);
    this.validityEl.classList.toggle('invalid', !lap.lapValid);
    this.timerValidityEl.textContent = lap.lapValid ? 'VALID' : 'INVALID';
    this.timerValidityEl.classList.toggle('invalid', !lap.lapValid);
    this.offTrackBannerEl.classList.toggle('hidden', lap.lapValid);

    this.drawMinimap(playerPos);
    if (window.innerWidth > 920) {
      this.drawTrace(telemetry);
    }
  }

  private drawTrace(t: VehicleTelemetry): void {
    this.thrHistory.copyWithin(0, 1);
    this.brkHistory.copyWithin(0, 1);
    this.strHistory.copyWithin(0, 1);
    const last = this.traceLen - 1;
    this.thrHistory[last] = t.throttle;
    this.brkHistory[last] = t.brake;
    this.strHistory[last] = 0.5 + t.steer * 0.45;

    const ctx = this.traceCtx;
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    ctx.clearRect(0, 0, w, h);

    const plot = (arr: Float32Array, color: string) => {
      ctx.beginPath();
      for (let i = 0; i < this.traceLen; i++) {
        const x = (i / (this.traceLen - 1)) * w;
        const y = h - 4 - arr[i] * (h - 8);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    };

    plot(this.strHistory, '#38bdf8');
    plot(this.brkHistory, '#ff2a4b');
    plot(this.thrHistory, '#00e676');
  }

  private drawMinimap(playerPos: THREE.Vector3): void {
    const ctx = this.minimapCtx;
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    ctx.clearRect(0, 0, w, h);

    const { minX, maxX, minZ, maxZ } = this.minimapBounds;
    const scale = Math.min((w - 20) / (maxX - minX), (h - 20) / (maxZ - minZ));
    const offsetX = (w - (maxX - minX) * scale) / 2;
    const offsetY = (h - (maxZ - minZ) * scale) / 2;

    const toX = (x: number) => offsetX + (x - minX) * scale;
    const toY = (z: number) => offsetY + (z - minZ) * scale;

    // White-outlined black track silhouette (LibreCorsa style)
    ctx.beginPath();
    this.spline.minimapPoints.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(toX(p.x), toY(p.z));
      else ctx.lineTo(toX(p.x), toY(p.z));
    });
    ctx.closePath();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6.5;
    ctx.stroke();
    ctx.strokeStyle = '#0b101b';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Start/Finish tick
    const s0 = this.spline.samples[0].position;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(toX(s0.x) - 3, toY(s0.z) - 3, 6, 6);

    // Acid-lime player dot
    ctx.beginPath();
    ctx.arc(toX(playerPos.x), toY(playerPos.z), 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#d9ff00';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#090d16';
    ctx.stroke();
  }

  private formatTime(ms: number): string {
    const totalSec = ms / 1000;
    const mins = Math.floor(totalSec / 60);
    const secs = Math.floor(totalSec % 60);
    const centis = Math.floor((ms % 1000) / 10);
    return `${mins}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
  }
}
