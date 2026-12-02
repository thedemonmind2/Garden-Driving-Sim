import * as THREE from 'three';

export interface TrackSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  distance: number;
  t: number;
}

export class TrackSpline {
  public readonly curve: THREE.CatmullRomCurve3;
  public readonly samples: TrackSample[] = [];
  public readonly totalLength: number;
  public readonly trackWidth = 14.5;
  public readonly kerbWidth = 1.1;
  public readonly barrierOffset = 13.5; // from center line
  public readonly checkpoints: THREE.Vector3[] = [];
  public readonly minimapPoints: { x: number; z: number }[] = [];

  constructor() {
    // Closed professional racing circuit (~1.65 km) with elevation changes, fast straights, chicanes, and hairpins
    const controlPoints = [
      new THREE.Vector3(0, 0.0, 0),        // Start/Finish straight start
      new THREE.Vector3(0, 0.0, -140),     // Main straight end / braking zone
      new THREE.Vector3(35, 1.2, -235),    // Turn 1 fast right sweeper
      new THREE.Vector3(120, 3.8, -280),   // Turn 2 uphill climb
      new THREE.Vector3(215, 7.5, -260),   // Crest entry
      new THREE.Vector3(270, 9.2, -195),   // Technical chicane entry
      new THREE.Vector3(235, 8.0, -125),   // Chicane exit
      new THREE.Vector3(295, 5.2, -45),    // Downhill sweeper
      new THREE.Vector3(330, 2.0, 65),     // Fast back curve
      new THREE.Vector3(260, 0.5, 165),    // Hairpin approach
      new THREE.Vector3(175, 0.2, 200),    // Hairpin apex
      new THREE.Vector3(105, 1.5, 145),    // Exit acceleration
      new THREE.Vector3(45, 2.2, 185),     // Final stadium S-bend
      new THREE.Vector3(-25, 0.8, 145),    // Final corner entry
      new THREE.Vector3(-15, 0.0, 75)      // Onto main straight
    ];

    this.curve = new THREE.CatmullRomCurve3(controlPoints, true, 'catmullrom', 0.45);
    this.totalLength = this.curve.getLength();

    const numSamples = 480;
    const worldUp = new THREE.Vector3(0, 1, 0);

    for (let i = 0; i < numSamples; i++) {
      const t = i / numSamples;
      const position = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const right = new THREE.Vector3().crossVectors(tangent, worldUp).normalize();
      const up = new THREE.Vector3().crossVectors(right, tangent).normalize();

      this.samples.push({
        position,
        tangent,
        right,
        up,
        distance: t * this.totalLength,
        t
      });

      if (i % 3 === 0) {
        this.minimapPoints.push({ x: position.x, z: position.z });
      }
    }

    // 8 evenly spaced checkpoints around the lap
    const numCheckpoints = 8;
    for (let i = 0; i < numCheckpoints; i++) {
      const t = i / numCheckpoints;
      this.checkpoints.push(this.curve.getPointAt(t));
    }
  }

  public getStartTransform(): { position: THREE.Vector3; quaternion: THREE.Quaternion } {
    const sample = this.samples[0];
    const pos = sample.position.clone().add(new THREE.Vector3(0, 0.4, 0));
    const lookTarget = pos.clone().add(sample.tangent);
    const mat = new THREE.Matrix4().lookAt(pos, lookTarget, new THREE.Vector3(0, 1, 0));
    // lookAt aligns -Z with forward; Three.js Object3D forward in our vehicle is -Z
    const quaternion = new THREE.Quaternion().setFromRotationMatrix(mat);
    return { position: pos, quaternion };
  }

  public getClosestSample(pos: THREE.Vector3): { sample: TrackSample; lateralDist: number; index: number } {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    for (let i = 0; i < this.samples.length; i++) {
      const s = this.samples[i].position;
      const dx = pos.x - s.x;
      const dz = pos.z - s.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }

    const sample = this.samples[bestIdx];
    return {
      sample,
      lateralDist: Math.sqrt(bestDistSq),
      index: bestIdx
    };
  }
}
