import * as THREE from 'three';
import { VEHICLE_LIST, VEHICLE_SPECS } from '../config/vehicles';
import { GameMode, GameSettings, GraphicsQuality, TransmissionMode, VehicleId, WeatherPreset } from '../types/game';
import { VehicleFactory } from '../vehicles/VehicleFactory';

export type MenuScreen = 'loading' | 'main' | 'garage' | 'modes' | 'multiplayer' | 'settings' | 'about' | 'pause' | 'none';

export class Menus {
  public readonly container: HTMLDivElement;
  private currentScreen: MenuScreen = 'loading';
  private selectedVehicleId: VehicleId = 'f1';
  private selectedMode: GameMode = 'free_drive';

  // Dedicated 3D garage preview renderer
  private garageRenderer: THREE.WebGLRenderer | null = null;
  private garageScene: THREE.Scene | null = null;
  private garageCamera: THREE.PerspectiveCamera | null = null;
  private garageVehicleGroup: THREE.Group | null = null;
  private garageYaw = 0.65;
  private garageDragging = false;
  private garageLastX = 0;
  private garageRaf = 0;

  public onPlay?: (vehicleId: VehicleId, mode: GameMode) => void;
  public onVehicleSelected?: (vehicleId: VehicleId) => void;
  public onModeSelected?: (mode: GameMode) => void;
  public onSettingsChanged?: (settings: GameSettings) => void;
  public onResume?: () => void;
  public onRestart?: () => void;

  constructor(private settings: GameSettings) {
    this.container = document.createElement('div');
    this.container.className = 'menus-root';
    this.render();
  }

  private render(): void {
    this.container.innerHTML = `
      <!-- LOADING SCREEN -->
      <div class="screen loading-screen" id="scr-loading">
        <div class="brand-logo">GARDEN <span>DRIVING</span> SIM</div>
        <div class="loading-sub">INITIALIZING PHYSICS &amp; RACING CIRCUIT...</div>
        <div class="loading-bar"><div class="loading-fill"></div></div>
      </div>

      <!-- MAIN MENU -->
      <div class="screen main-menu hidden" id="scr-main">
        <div class="menu-glass">
          <div class="brand-logo">GARDEN <span>DRIVING</span> SIM</div>
          <p class="brand-tagline">OPEN-WORLD MULTI-VEHICLE DRIVING SIMULATOR</p>
          <div class="active-selection-pill">
            <span>VEHICLE: <strong id="mm-veh-name">Apex F1-26</strong></span>
            <span>MODE: <strong id="mm-mode-name">FREE DRIVE</strong></span>
          </div>
          <nav class="main-nav">
            <button class="menu-btn primary" id="btn-play">PLAY</button>
            <button class="menu-btn" id="btn-garage">VEHICLE SELECTION</button>
            <button class="menu-btn" id="btn-modes">GAME MODES</button>
            <button class="menu-btn" id="btn-mp">MULTIPLAYER LOBBY</button>
            <button class="menu-btn" id="btn-settings">SETTINGS</button>
            <button class="menu-btn" id="btn-about">ABOUT</button>
          </nav>
        </div>
      </div>

      <!-- VEHICLE SELECTION GARAGE -->
      <div class="screen garage-screen hidden" id="scr-garage">
        <div class="garage-layout">
          <div class="garage-header">
            <h2>VEHICLE SELECTION GARAGE</h2>
            <button class="menu-btn small" id="btn-garage-back">BACK</button>
          </div>
          <div class="garage-body">
            <div class="garage-list" id="garage-list"></div>
            <div class="garage-preview-wrap">
              <canvas id="garage-canvas"></canvas>
              <div class="garage-drag-hint">DRAG TO ROTATE 3D PREVIEW</div>
            </div>
            <div class="garage-specs-panel">
              <div class="spec-cat" id="g-cat">FORMULA 1</div>
              <h3 id="g-name">Apex F1-26</h3>
              <p class="spec-desc" id="g-desc"></p>
              <div class="stat-bars">
                <div class="stat-row"><span>TOP SPEED</span><div class="stat-track"><div class="stat-fill" id="g-stat-speed"></div></div></div>
                <div class="stat-row"><span>ACCELERATION</span><div class="stat-track"><div class="stat-fill" id="g-stat-accel"></div></div></div>
                <div class="stat-row"><span>HANDLING</span><div class="stat-track"><div class="stat-fill" id="g-stat-handle"></div></div></div>
                <div class="stat-row"><span>BRAKING</span><div class="stat-track"><div class="stat-fill" id="g-stat-brake"></div></div></div>
              </div>
              <div class="garage-actions">
                <button class="menu-btn primary" id="btn-select-vehicle">SELECT VEHICLE</button>
                <button class="menu-btn accent" id="btn-drive-now">DRIVE NOW</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- GAME MODES -->
      <div class="screen modal-screen hidden" id="scr-modes">
        <div class="modal-card">
          <div class="modal-header">
            <h2>GAME MODES</h2>
            <button class="menu-btn small" id="btn-modes-back">BACK</button>
          </div>
          <div class="modes-grid">
            <button class="mode-card" data-mode="race">
              <h3>AI RACE (6 CARS)</h3>
              <p>Staggered F1 grid start with countdown lights against 5 AI racers.</p>
            </button>
            <button class="mode-card" data-mode="free_drive">
              <h3>FREE DRIVE</h3>
              <p>Explore the circuit at your own pace with no lap pressure or timer.</p>
            </button>
            <button class="mode-card" data-mode="practice">
              <h3>PRACTICE</h3>
              <p>Dial in your racing lines, braking points, and lap consistency.</p>
            </button>
            <button class="mode-card" data-mode="time_trial">
              <h3>TIME TRIAL</h3>
              <p>Push for the fastest valid lap and beat your personal best record.</p>
            </button>
            <button class="mode-card" data-mode="vehicle_testing">
              <h3>VEHICLE TESTING</h3>
              <p>Test and hot-swap all 6 vehicles directly on track with one click.</p>
            </button>
          </div>
        </div>
      </div>

      <!-- SETTINGS -->
      <div class="screen modal-screen hidden" id="scr-settings">
        <div class="modal-card">
          <div class="modal-header">
            <h2>SETTINGS</h2>
            <button class="menu-btn small" id="btn-settings-back">BACK</button>
          </div>
          <div class="settings-list">
            <div class="setting-row">
              <label>GRAPHICS QUALITY</label>
              <div class="seg-group" id="set-gfx">
                <button data-q="low">LOW</button>
                <button data-q="medium">MEDIUM</button>
                <button data-q="high" class="active">HIGH</button>
              </div>
            </div>
            <div class="setting-row">
              <label>AUDIO MUTE</label>
              <button class="menu-btn small" id="set-mute">UNMUTED</button>
            </div>
            <div class="setting-row">
              <label>MASTER VOLUME</label>
              <input type="range" id="set-vol" min="0" max="100" value="70" />
            </div>
            <div class="setting-row">
              <label>ON-SCREEN TOUCH CONTROLS</label>
              <button class="menu-btn small" id="set-touch">OFF</button>
            </div>
            <div class="setting-row">
              <label>WEATHER &amp; TIME</label>
              <div class="seg-group" id="set-weather">
                <button data-w="sunny">SUNNY</button>
                <button data-w="golden_hour" class="active">SUNSET</button>
                <button data-w="cloudy">CLOUDY</button>
                <button data-w="overcast">OVERCAST</button>
                <button data-w="night">NIGHT</button>
              </div>
            </div>
            <div class="setting-row">
              <label>TRANSMISSION</label>
              <div class="seg-group" id="set-trans">
                <button data-t="auto" class="active">AUTO</button>
                <button data-t="manual">MANUAL (E/Q)</button>
              </div>
            </div>
            <div class="setting-row">
              <label>DRIVER ASSISTS</label>
              <div class="seg-group" id="set-assists">
                <button data-a="abs" class="active">ABS</button>
                <button data-a="tc" class="active">TC</button>
                <button data-a="esc" class="active">ESC</button>
                <button data-a="steeringAssist" class="active">STEER</button>
              </div>
            </div>
            <div class="setting-row">
              <label>BLOOM EFFECT (HIGH ONLY)</label>
              <button class="menu-btn small" id="set-bloom">ON</button>
            </div>
            <div class="setting-row">
              <label>REAR-VIEW MIRROR (LOW-RES)</label>
              <button class="menu-btn small" id="set-mirror">OFF</button>
            </div>
          </div>
        </div>
      </div>

      <!-- MULTIPLAYER LOBBY -->
      <div class="screen modal-screen hidden" id="scr-mp">
        <div class="modal-card">
          <div class="modal-header">
            <h2>MULTIPLAYER LOBBY</h2>
            <button class="menu-btn small" id="btn-mp-back">BACK</button>
          </div>
          <div class="settings-list">
            <div class="setting-row">
              <label>CONNECTION STATUS</label>
              <span class="lap-validity valid" id="mp-status">LOCAL · STATIC READY</span>
            </div>
            <div class="setting-row">
              <label>ROOM CODE</label>
              <input type="text" id="mp-room-input" value="APEX-01" maxlength="10" style="padding:7px 10px;border-radius:6px;border:1px solid var(--border-cyan);background:rgba(0,0,0,0.35);color:#fff;font-family:Orbitron,sans-serif;width:140px;" />
            </div>
            <div class="setting-row">
              <button class="menu-btn primary small" id="btn-mp-create">CREATE ROOM</button>
              <button class="menu-btn small" id="btn-mp-join">JOIN ROOM</button>
              <button class="menu-btn accent small" id="btn-mp-launch">ENTER TRACK</button>
            </div>
            <div class="setting-row" style="flex-direction:column;align-items:flex-start;gap:6px;">
              <label>CONNECTED DRIVERS (MAX 8)</label>
              <div id="mp-player-list" style="width:100%;padding:10px;border-radius:8px;background:rgba(255,255,255,0.04);font-size:0.85rem;color:var(--text-main);">
                • You (Host) — Ready
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ABOUT -->
      <div class="screen modal-screen hidden" id="scr-about">
        <div class="modal-card">
          <div class="modal-header">
            <h2>ABOUT &amp; CONTROLS</h2>
            <button class="menu-btn small" id="btn-about-back">BACK</button>
          </div>
          <div class="about-content">
            <p><strong>Garden Driving Sim</strong> is a browser-based 3D driving &amp; racing simulator powered by <strong>Three.js</strong>, <strong>Rapier.js</strong> physics, and <strong>Web Audio</strong> synthesis.</p>
            <div class="controls-grid">
              <div><kbd>W</kbd> / <kbd>↑</kbd> Accelerate</div>
              <div><kbd>S</kbd> / <kbd>↓</kbd> Brake / Reverse</div>
              <div><kbd>A</kbd> / <kbd>←</kbd> Steer Left</div>
              <div><kbd>D</kbd> / <kbd>→</kbd> Steer Right</div>
              <div><kbd>SPACE</kbd> Handbrake</div>
              <div><kbd>C</kbd> Cycle Camera</div>
              <div><kbd>R</kbd> Reset to Track</div>
              <div><kbd>ESC</kbd> Pause Menu</div>
            </div>
          </div>
        </div>
      </div>

      <!-- PAUSE MENU -->
      <div class="screen modal-screen hidden" id="scr-pause">
        <div class="modal-card compact">
          <h2>RACE PAUSED</h2>
          <div class="pause-nav">
            <button class="menu-btn primary" id="btn-resume">RESUME</button>
            <button class="menu-btn" id="btn-restart">RESET VEHICLE</button>
            <button class="menu-btn" id="btn-pause-garage">CHANGE VEHICLE</button>
            <button class="menu-btn" id="btn-pause-settings">SETTINGS</button>
            <button class="menu-btn danger" id="btn-pause-main">MAIN MENU</button>
          </div>
        </div>
      </div>
    `;

    this.bindEvents();
    this.populateGarageList();
    this.updateGarageSpecs(this.selectedVehicleId);
    this.syncSettingsUI();
  }

  private bindEvents(): void {
    this.container.querySelector('#btn-play')!.addEventListener('click', () => {
      this.onPlay?.(this.selectedVehicleId, this.selectedMode);
    });
    this.container.querySelector('#btn-garage')!.addEventListener('click', () => this.showScreen('garage'));
    this.container.querySelector('#btn-modes')!.addEventListener('click', () => this.showScreen('modes'));
    this.container.querySelector('#btn-mp')!.addEventListener('click', () => this.showScreen('multiplayer'));
    this.container.querySelector('#btn-settings')!.addEventListener('click', () => this.showScreen('settings'));
    this.container.querySelector('#btn-about')!.addEventListener('click', () => this.showScreen('about'));

    this.container.querySelector('#btn-garage-back')!.addEventListener('click', () => this.showScreen('main'));
    this.container.querySelector('#btn-modes-back')!.addEventListener('click', () => this.showScreen('main'));
    this.container.querySelector('#btn-mp-back')!.addEventListener('click', () => this.showScreen('main'));
    this.container.querySelector('#btn-settings-back')!.addEventListener('click', () => this.showScreen('main'));

    this.container.querySelector('#btn-mp-create')!.addEventListener('click', () => {
      const code = `APEX-${Math.floor(10 + Math.random() * 89)}`;
      (this.container.querySelector('#mp-room-input') as HTMLInputElement).value = code;
      this.container.querySelector('#mp-status')!.textContent = `ROOM ${code} CREATED`;
    });
    this.container.querySelector('#btn-mp-join')!.addEventListener('click', () => {
      const code = (this.container.querySelector('#mp-room-input') as HTMLInputElement).value.trim() || 'APEX-01';
      this.container.querySelector('#mp-status')!.textContent = `SYNCED TO ${code}`;
    });
    this.container.querySelector('#btn-mp-launch')!.addEventListener('click', () => {
      this.onPlay?.(this.selectedVehicleId, this.selectedMode);
    });
    this.container.querySelector('#btn-about-back')!.addEventListener('click', () => this.showScreen('main'));

    this.container.querySelector('#btn-select-vehicle')!.addEventListener('click', () => {
      this.onVehicleSelected?.(this.selectedVehicleId);
      this.showScreen('main');
    });
    this.container.querySelector('#btn-drive-now')!.addEventListener('click', () => {
      this.onPlay?.(this.selectedVehicleId, this.selectedMode);
    });

    this.container.querySelectorAll('.mode-card').forEach((card) => {
      card.addEventListener('click', () => {
        this.selectedMode = (card as HTMLElement).dataset.mode as GameMode;
        this.onModeSelected?.(this.selectedMode);
        this.updateMainMenuPills();
        this.showScreen('main');
      });
    });

    // Settings
    this.container.querySelectorAll('#set-gfx button').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.settings.graphics = (btn as HTMLElement).dataset.q as GraphicsQuality;
        this.syncSettingsUI();
        this.onSettingsChanged?.(this.settings);
      });
    });

    this.container.querySelector('#set-mute')!.addEventListener('click', () => {
      this.settings.muted = !this.settings.muted;
      this.syncSettingsUI();
      this.onSettingsChanged?.(this.settings);
    });

    this.container.querySelector('#set-vol')!.addEventListener('input', (e) => {
      this.settings.masterVolume = Number((e.target as HTMLInputElement).value) / 100;
      this.onSettingsChanged?.(this.settings);
    });

    this.container.querySelector('#set-touch')!.addEventListener('click', () => {
      this.settings.showTouchControls = !this.settings.showTouchControls;
      this.syncSettingsUI();
      this.onSettingsChanged?.(this.settings);
    });

    this.container.querySelector('#set-bloom')!.addEventListener('click', () => {
      this.settings.bloom = !this.settings.bloom;
      this.syncSettingsUI();
      this.onSettingsChanged?.(this.settings);
    });

    this.container.querySelector('#set-mirror')!.addEventListener('click', () => {
      this.settings.rearViewMirror = !this.settings.rearViewMirror;
      this.syncSettingsUI();
      this.onSettingsChanged?.(this.settings);
    });

    this.container.querySelectorAll('#set-weather button').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.settings.weather = (btn as HTMLElement).dataset.w as WeatherPreset;
        this.syncSettingsUI();
        this.onSettingsChanged?.(this.settings);
      });
    });

    this.container.querySelectorAll('#set-trans button').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.settings.transmission = (btn as HTMLElement).dataset.t as TransmissionMode;
        this.syncSettingsUI();
        this.onSettingsChanged?.(this.settings);
      });
    });

    this.container.querySelectorAll('#set-assists button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = (btn as HTMLElement).dataset.a as keyof GameSettings['assists'];
        this.settings.assists[key] = !this.settings.assists[key];
        this.syncSettingsUI();
        this.onSettingsChanged?.(this.settings);
      });
    });

    // Pause
    this.container.querySelector('#btn-resume')!.addEventListener('click', () => this.onResume?.());
    this.container.querySelector('#btn-restart')!.addEventListener('click', () => {
      this.onRestart?.();
      this.onResume?.();
    });
    this.container.querySelector('#btn-pause-garage')!.addEventListener('click', () => this.showScreen('garage'));
    this.container.querySelector('#btn-pause-settings')!.addEventListener('click', () => this.showScreen('settings'));
    this.container.querySelector('#btn-pause-main')!.addEventListener('click', () => this.showScreen('main'));
  }

  private populateGarageList(): void {
    const list = this.container.querySelector('#garage-list')!;
    list.innerHTML = VEHICLE_LIST.map(
      (v) => `
      <button class="garage-item ${v.id === this.selectedVehicleId ? 'active' : ''}" data-id="${v.id}">
        <span class="gi-cat">${v.category}</span>
        <span class="gi-name">${v.name}</span>
      </button>
    `
    ).join('');

    list.querySelectorAll('.garage-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.id as VehicleId;
        this.selectedVehicleId = id;
        list.querySelectorAll('.garage-item').forEach((b) => b.classList.toggle('active', b === btn));
        this.updateGarageSpecs(id);
        this.updateGarageModel(id);
        this.updateMainMenuPills();
      });
    });
  }

  private updateGarageSpecs(id: VehicleId): void {
    const spec = VEHICLE_SPECS[id];
    this.container.querySelector('#g-cat')!.textContent = spec.category.toUpperCase();
    this.container.querySelector('#g-name')!.textContent = spec.name;
    this.container.querySelector('#g-desc')!.textContent = spec.description;
    (this.container.querySelector('#g-stat-speed') as HTMLElement).style.width = `${spec.stats.topSpeed}%`;
    (this.container.querySelector('#g-stat-accel') as HTMLElement).style.width = `${spec.stats.acceleration}%`;
    (this.container.querySelector('#g-stat-handle') as HTMLElement).style.width = `${spec.stats.handling}%`;
    (this.container.querySelector('#g-stat-brake') as HTMLElement).style.width = `${spec.stats.braking}%`;
  }

  private updateMainMenuPills(): void {
    const spec = VEHICLE_SPECS[this.selectedVehicleId];
    this.container.querySelector('#mm-veh-name')!.textContent = spec.name;
    this.container.querySelector('#mm-mode-name')!.textContent = this.selectedMode.replace('_', ' ').toUpperCase();
  }

  public syncSettingsUI(): void {
    this.container.querySelectorAll('#set-gfx button').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.q === this.settings.graphics);
    });
    this.container.querySelector('#set-mute')!.textContent = this.settings.muted ? 'MUTED' : 'UNMUTED';
    this.container.querySelector('#set-touch')!.textContent = this.settings.showTouchControls ? 'ON' : 'OFF';
    this.container.querySelector('#set-bloom')!.textContent = this.settings.bloom ? 'ON' : 'OFF';
    this.container.querySelector('#set-mirror')!.textContent = this.settings.rearViewMirror ? 'ON' : 'OFF';
    this.container.querySelectorAll('#set-weather button').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.w === this.settings.weather);
    });
    this.container.querySelectorAll('#set-trans button').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.t === this.settings.transmission);
    });
    this.container.querySelectorAll('#set-assists button').forEach((b) => {
      const k = (b as HTMLElement).dataset.a as keyof GameSettings['assists'];
      b.classList.toggle('active', this.settings.assists[k]);
    });
    (this.container.querySelector('#set-vol') as HTMLInputElement).value = String(Math.round(this.settings.masterVolume * 100));
  }

  public showScreen(screen: MenuScreen): void {
    this.currentScreen = screen;
    const map: Record<Exclude<MenuScreen, 'none'>, string> = {
      loading: '#scr-loading',
      main: '#scr-main',
      garage: '#scr-garage',
      modes: '#scr-modes',
      multiplayer: '#scr-mp',
      settings: '#scr-settings',
      about: '#scr-about',
      pause: '#scr-pause'
    };

    Object.values(map).forEach((sel) => {
      this.container.querySelector(sel)?.classList.add('hidden');
    });

    if (screen !== 'none') {
      this.container.querySelector(map[screen])?.classList.remove('hidden');
    }

    if (screen === 'garage') {
      this.initGaragePreview();
    } else {
      this.stopGaragePreview();
    }
  }

  private initGaragePreview(): void {
    const canvas = this.container.querySelector('#garage-canvas') as HTMLCanvasElement;
    if (!this.garageRenderer) {
      this.garageRenderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      this.garageRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

      this.garageScene = new THREE.Scene();
      this.garageCamera = new THREE.PerspectiveCamera(42, 1.5, 0.1, 50);
      this.garageCamera.position.set(0, 1.8, 5.8);
      this.garageCamera.lookAt(0, 0.65, 0);

      const hemi = new THREE.HemisphereLight(0xcbe8ff, 0x1e293b, 1.2);
      const key = new THREE.DirectionalLight(0xffffff, 2.2);
      key.position.set(4, 6, 5);
      const rim = new THREE.DirectionalLight(0x00e5ff, 1.2);
      rim.position.set(-5, 3, -4);
      this.garageScene.add(hemi, key, rim);

      const platform = new THREE.Mesh(
        new THREE.CylinderGeometry(3.1, 3.3, 0.14, 48),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.7 })
      );
      platform.position.y = -0.07;
      this.garageScene.add(platform);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(3.12, 0.03, 8, 48),
        new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x00e5ff, emissiveIntensity: 0.9 })
      );
      ring.rotation.x = Math.PI / 2;
      this.garageScene.add(ring);

      canvas.addEventListener('pointerdown', (e) => {
        this.garageDragging = true;
        this.garageLastX = e.clientX;
      });
      window.addEventListener('pointermove', (e) => {
        if (!this.garageDragging) return;
        const dx = e.clientX - this.garageLastX;
        this.garageLastX = e.clientX;
        this.garageYaw += dx * 0.012;
      });
      window.addEventListener('pointerup', () => {
        this.garageDragging = false;
      });
      window.addEventListener('resize', () => {
        if (this.currentScreen === 'garage' && this.garageRenderer && this.garageCamera) {
          const r = canvas.parentElement?.getBoundingClientRect();
          if (r && r.width > 0 && r.height > 0) {
            this.garageRenderer.setSize(r.width, r.height, false);
            this.garageCamera.aspect = r.width / r.height;
            this.garageCamera.updateProjectionMatrix();
          }
        }
      });
    }

    const rect = canvas.parentElement!.getBoundingClientRect();
    const w = Math.max(320, rect.width);
    const h = Math.max(240, rect.height);
    this.garageRenderer.setSize(w, h, false);
    if (this.garageCamera) {
      this.garageCamera.aspect = w / h;
      this.garageCamera.updateProjectionMatrix();
    }

    this.updateGarageModel(this.selectedVehicleId);
    this.animateGarage();
  }

  private updateGarageModel(id: VehicleId): void {
    if (!this.garageScene) return;
    if (this.garageVehicleGroup) {
      this.garageScene.remove(this.garageVehicleGroup);
    }
    const built = VehicleFactory.createVehicleVisual(VEHICLE_SPECS[id]);
    this.garageVehicleGroup = built.root;
    this.garageScene.add(this.garageVehicleGroup);
  }

  private animateGarage = (): void => {
    if (this.currentScreen !== 'garage') return;
    this.garageRaf = requestAnimationFrame(this.animateGarage);
    if (this.garageVehicleGroup) {
      if (!this.garageDragging) {
        this.garageYaw += 0.006;
      }
      this.garageVehicleGroup.rotation.y = this.garageYaw;
    }
    if (this.garageRenderer && this.garageScene && this.garageCamera) {
      this.garageRenderer.render(this.garageScene, this.garageCamera);
    }
  };

  private stopGaragePreview(): void {
    cancelAnimationFrame(this.garageRaf);
  }
}
