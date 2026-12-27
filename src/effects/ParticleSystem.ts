import * as THREE from 'three';

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
}

export class ParticleSystem {
  public readonly points: THREE.Points;
  private readonly maxParticles = 320;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly slots: ParticleSlot[] = [];
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    this.positions = new Float32Array(this.maxParticles * 3);
    this.colors = new Float32Array(this.maxParticles * 3);

    for (let i = 0; i < this.maxParticles; i++) {
      this.slots.push({ active: false, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0 });
      this.positions[i * 3 + 1] = -999; // Hide inactive particles
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    const tex = this.createSoftParticleTexture();
    const mat = new THREE.PointsMaterial({
      size: 1.35,
      map: tex,
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      depthWrite: false
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  private createSoftParticleTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.5)');
    g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    maxLife = 0.65
  ): void {
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % this.maxParticles;

    const s = this.slots[idx];
    s.active = true;
    s.life = 0;
    s.maxLife = maxLife;
    s.vx = vx;
    s.vy = vy;
    s.vz = vz;

    const i3 = idx * 3;
    this.positions[i3] = x;
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = z;
    this.colors[i3] = r;
    this.colors[i3 + 1] = g;
    this.colors[i3 + 2] = b;
  }

  public emitTireSmoke(pos: THREE.Vector3, isOffTrack: boolean): void {
    const r = isOffTrack ? 0.72 : 0.85;
    const g = isOffTrack ? 0.64 : 0.87;
    const b = isOffTrack ? 0.48 : 0.9;
    this.emit(
      pos.x + (Math.random() - 0.5) * 0.25,
      pos.y + 0.12,
      pos.z + (Math.random() - 0.5) * 0.25,
      (Math.random() - 0.5) * 1.4,
      0.8 + Math.random() * 1.1,
      (Math.random() - 0.5) * 1.4,
      r,
      g,
      b,
      0.65
    );
  }

  public emitSparks(pos: THREE.Vector3): void {
    for (let k = 0; k < 3; k++) {
      this.emit(
        pos.x,
        pos.y + 0.25,
        pos.z,
        (Math.random() - 0.5) * 5.0,
        1.8 + Math.random() * 2.5,
        (Math.random() - 0.5) * 5.0,
        1.0,
        0.65,
        0.15,
        0.35
      );
    }
  }

  public update(dt: number): void {
    let dirty = false;
    for (let i = 0; i < this.maxParticles; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      dirty = true;
      s.life += dt;
      const i3 = i * 3;
      if (s.life >= s.maxLife) {
        s.active = false;
        this.positions[i3 + 1] = -999;
      } else {
        this.positions[i3] += s.vx * dt;
        this.positions[i3 + 1] += s.vy * dt;
        this.positions[i3 + 2] += s.vz * dt;
        s.vx *= 0.96;
        s.vz *= 0.96;
      }
    }
    if (dirty) {
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.geometry.attributes.color.needsUpdate = true;
    }
  }
}
