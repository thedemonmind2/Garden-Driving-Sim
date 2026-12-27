import * as THREE from 'three';
import { TrackSpline } from '../track/TrackSpline';
import { VEHICLE_SPECS } from '../config/vehicles';
import { VehicleFactory, BuiltVehicleVisual } from '../vehicles/VehicleFactory';

interface AIRacer {
  name: string;
  visual: BuiltVehicleVisual;
  sampleFloat: number;
  lap: number;
  laneOffset: number;
  targetLaneOffset: number;
  speedMs: number;
  basePace: number;
  wheelSpin: number;
}

const AI_LIVERIES = [
  { name: 'Scuderia #16', color: 0xef233c },
  { name: 'Silver Arrow #44', color: 0xcbd5e1 },
  { name: 'Papaya #4', color: 0xff8c1a },
  { name: 'Emerald #14', color: 0x10b981 },
  { name: 'Alpine #10', color: 0x2563eb }
];

export class AIRacerManager {
  private racers: AIRacer[] = [];
  private readonly totalSamples: number;

  constructor(private readonly spline: TrackSpline, private readonly scene: THREE.Scene) {
    this.totalSamples = spline.samples.length;
  }

  public spawnGrid(): void {
    this.dispose();
    const spec = VEHICLE_SPECS.f1;

    for (let i = 0; i < AI_LIVERIES.length; i++) {
      const livery = AI_LIVERIES[i];
      const visual = VehicleFactory.createVehicleVisual(spec);

      // Tint primary chassis paint for distinct opponent liveries
      visual.bodyGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
          if (obj.material.color.getHex() === 0xbbe814) {
            const mat = obj.material.clone();
            mat.color.setHex(livery.color);
            obj.material = mat;
          }
        }
      });

      // Staggered F1 starting grid ahead of player (slots 0..4, player starts in slot 5)
      const row = Math.floor(i / 2);
      const laneOffset = i % 2 === 0 ? -2.8 : 2.8;
      // Place slightly ahead/behind start line cleanly
      const startSample = (this.totalSamples - 4 - row * 3) % this.totalSamples;

      const racer: AIRacer = {
        name: livery.name,
        visual,
        sampleFloat: startSample,
        lap: 1,
        laneOffset,
        targetLaneOffset: laneOffset,
        speedMs: 0,
        basePace: 0.72 + (4 - i) * 0.045,
        wheelSpin: 0
      };

      this.syncVisual(racer, 0);
      this.scene.add(visual.root);
      this.racers.push(racer);
    }
  }

  public update(dt: number, raceStarted: boolean, playerPos: THREE.Vector3, playerProgress: number): void {
    if (!raceStarted) return;

    const maxF1Ms = VEHICLE_SPECS.f1.maxSpeedKmh / 3.6;

    for (let i = 0; i < this.racers.length; i++) {
      const r = this.racers[i];
      const idx = Math.floor(r.sampleFloat) % this.totalSamples;
      const aheadIdx = (idx + 14) % this.totalSamples;

      const sCurr = this.spline.samples[idx];
      const sAhead = this.spline.samples[aheadIdx];

      // Measure corner sharpness ahead to brake naturally before hairpins/chicanes
      const dot = THREE.MathUtils.clamp(sCurr.tangent.dot(sAhead.tangent), -1, 1);
      const cornerFactor = THREE.MathUtils.clamp(1 - Math.acos(dot) * 1.15, 0.28, 1.0);

      // Subtle rubber-banding relative to player progress
      const aiProgress = (r.lap - 1) * this.totalSamples + r.sampleFloat;
      const gap = playerProgress - aiProgress;
      const rubberBand = THREE.MathUtils.clamp(1 + gap * 0.0025, 0.88, 1.12);

      const targetSpeed = maxF1Ms * r.basePace * cornerFactor * rubberBand;
      const accelRate = targetSpeed > r.speedMs ? 18.0 : 28.0;
      r.speedMs = THREE.MathUtils.lerp(r.speedMs, targetSpeed, Math.min(1, dt * (accelRate / 35)));

      // Obstacle / player avoidance steering
      const rPos = r.visual.root.position;
      const distToPlayerSq = rPos.distanceToSquared(playerPos);
      if (distToPlayerSq < 36) {
        const toPlayer = new THREE.Vector3().subVectors(playerPos, rPos);
        const sideDot = toPlayer.dot(sCurr.right);
        r.targetLaneOffset = sideDot > 0 ? -3.4 : 3.4;
      } else if (Math.random() < 0.01) {
        r.targetLaneOffset = (Math.random() - 0.5) * 5.0;
      }
      r.laneOffset = THREE.MathUtils.lerp(r.laneOffset, r.targetLaneOffset, Math.min(1, dt * 1.8));

      // Advance along spline
      const metersPerSample = this.spline.totalLength / this.totalSamples;
      const prevIdx = r.sampleFloat;
      r.sampleFloat += (r.speedMs * dt) / metersPerSample;
      if (r.sampleFloat >= this.totalSamples) {
        r.sampleFloat -= this.totalSamples;
        if (prevIdx > this.totalSamples * 0.8) {
          r.lap++;
        }
      }

      r.wheelSpin += (r.speedMs / 0.34) * dt;
      this.syncVisual(r, dt);
    }
  }

  private syncVisual(r: AIRacer, _dt: number): void {
    const idx0 = Math.floor(r.sampleFloat) % this.totalSamples;
    const idx1 = (idx0 + 1) % this.totalSamples;
    const frac = r.sampleFloat - Math.floor(r.sampleFloat);

    const s0 = this.spline.samples[idx0];
    const s1 = this.spline.samples[idx1];

    const pos = new THREE.Vector3().lerpVectors(s0.position, s1.position, frac);
    const tangent = new THREE.Vector3().lerpVectors(s0.tangent, s1.tangent, frac).normalize();
    const right = new THREE.Vector3().lerpVectors(s0.right, s1.right, frac).normalize();

    pos.addScaledVector(right, r.laneOffset);
    pos.y += 0.04;

    const lookTarget = pos.clone().add(tangent);
    const mat = new THREE.Matrix4().lookAt(pos, lookTarget, new THREE.Vector3(0, 1, 0));
    r.visual.root.position.copy(pos);
    r.visual.root.quaternion.setFromRotationMatrix(mat);

    for (const w of r.visual.wheels) {
      w.spinGroup.rotation.x = -r.wheelSpin;
    }
  }

  public getPlayerRank(playerProgress: number): { rank: number; total: number } {
    let ahead = 0;
    for (const r of this.racers) {
      const aiProgress = (r.lap - 1) * this.totalSamples + r.sampleFloat;
      if (aiProgress > playerProgress) ahead++;
    }
    return { rank: ahead + 1, total: this.racers.length + 1 };
  }

  public dispose(): void {
    for (const r of this.racers) {
      this.scene.remove(r.visual.root);
      r.visual.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }
    this.racers = [];
  }
}
