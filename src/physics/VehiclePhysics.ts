import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { DriverAssists, NetworkVehicleState, TransmissionMode, VehicleSpec, VehicleTelemetry } from '../types/game';

export interface WheelRuntimeState {
  compression: number;
  prevCompression: number;
  grounded: boolean;
  steerAngle: number;
  spinAngle: number;
  angularVelocity: number; // rad/s
  slipRatio: number;
  slipAngle: number;
  normalLoad: number;
  worldPos: THREE.Vector3;
  contactPoint: THREE.Vector3;
  skidIntensity: number;
}

export interface VehicleInputState {
  throttle: number; // 0..1
  brake: number;    // 0..1
  steer: number;    // -1 (right) to +1 (left)
  handbrake: boolean;
}

export class VehiclePhysics {
  public body!: RAPIER.RigidBody;
  public collider!: RAPIER.Collider;
  public wheelStates: WheelRuntimeState[] = [];
  public telemetry: VehicleTelemetry;

  private currentSteer = 0;
  private currentGear = 1;
  private gearShiftCooldown = 0;
  private currentLean = 0;
  private prevSpeedMs = 0;
  private fuel = 100;
  private damage = 0;
  private tyreTemp = 45;
  private tyreLife = 100;
  private spawnGraceTimer = 0.5;

  public assists: DriverAssists = { abs: true, tc: true, esc: true, steeringAssist: true };
  public transmissionMode: TransmissionMode = 'auto';

  public readonly prevPos = new THREE.Vector3();
  public readonly prevQuat = new THREE.Quaternion();
  public readonly currPos = new THREE.Vector3();
  public readonly currQuat = new THREE.Quaternion();

  // Reusable math objects (zero GC in hot loop)
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly tmpVel = new THREE.Vector3();
  private readonly tmpAngVel = new THREE.Vector3();
  private readonly tmpWheelLocal = new THREE.Vector3();
  private readonly tmpWheelWorld = new THREE.Vector3();
  private readonly tmpRayDir = new THREE.Vector3();
  private readonly tmpWheelForward = new THREE.Vector3();
  private readonly tmpWheelRight = new THREE.Vector3();
  private readonly tmpForce = new THREE.Vector3();

  constructor(
    private readonly world: RAPIER.World,
    public readonly spec: VehicleSpec,
    spawnPos: THREE.Vector3,
    spawnQuat: THREE.Quaternion
  ) {
    this.telemetry = {
      speedKmh: 0,
      rpm: spec.idleRpm,
      maxRpm: spec.maxRpm,
      gear: 1,
      throttle: 0,
      brake: 0,
      steer: 0,
      fuel: 100,
      damage: 0,
      groundedWheels: spec.wheels.length,
      leanAngle: 0,
      isDrifting: false,
      absActive: false,
      tcActive: false,
      escActive: false,
      transmissionMode: 'auto',
      tyreTemp: 45,
      tyreLife: 100
    };

    this.createBody(spawnPos, spawnQuat);
    this.syncCurrentTransform();
    this.prevPos.copy(this.currPos);
    this.prevQuat.copy(this.currQuat);
  }

  public capturePrevTransform(): void {
    this.prevPos.copy(this.currPos);
    this.prevQuat.copy(this.currQuat);
  }

  public syncCurrentTransform(): void {
    const t = this.body.translation();
    const r = this.body.rotation();
    this.currPos.set(t.x, t.y, t.z);
    this.currQuat.set(r.x, r.y, r.z, r.w);
  }

  public getInterpolatedTransform(alpha: number, outPos: THREE.Vector3, outQuat: THREE.Quaternion): void {
    outPos.lerpVectors(this.prevPos, this.currPos, alpha);
    outQuat.slerpQuaternions(this.prevQuat, this.currQuat, alpha);
  }

  public shiftUp(): void {
    if (this.transmissionMode !== 'manual') return;
    if (this.currentGear < this.spec.gears) {
      this.currentGear++;
    }
  }

  public shiftDown(): void {
    if (this.transmissionMode !== 'manual') return;
    if (this.currentGear > -1) {
      this.currentGear--;
    }
  }

  private createBody(spawnPos: THREE.Vector3, spawnQuat: THREE.Quaternion): void {
    const safeClearance = this.getSafeSpawnClearance();
    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(spawnPos.x, spawnPos.y + safeClearance, spawnPos.z)
      .setRotation({ x: spawnQuat.x, y: spawnQuat.y, z: spawnQuat.z, w: spawnQuat.w })
      .setLinearDamping(0.06)
      .setAngularDamping(this.spec.twoWheeler ? 3.5 : 0.55)
      .setCanSleep(false);

    this.body = this.world.createRigidBody(rbDesc);

    const { x, y, z } = this.spec.chassisSize;
    const colDesc = RAPIER.ColliderDesc.cuboid(x * 0.5, y * 0.5, z * 0.5)
      .setTranslation(0, this.spec.chassisOffsetY, 0)
      .setMass(this.spec.mass)
      .setFriction(0.04)
      .setRestitution(0.05);

    this.collider = this.world.createCollider(colDesc, this.body);

    this.wheelStates = this.spec.wheels.map((w) => ({
      compression: 0,
      prevCompression: 0,
      grounded: false,
      steerAngle: 0,
      spinAngle: 0,
      angularVelocity: 0,
      slipRatio: 0,
      slipAngle: 0,
      normalLoad: 0,
      worldPos: new THREE.Vector3(w.offsetX, w.offsetY, w.offsetZ),
      contactPoint: new THREE.Vector3(),
      skidIntensity: 0
    }));
  }

  private getSafeSpawnClearance(): number {
    // Spawn right at suspension rest height so wheels touch gently with zero drop bounce
    return 0.08;
  }

  public reset(pos: THREE.Vector3, quat: THREE.Quaternion): void {
    const safeClearance = this.getSafeSpawnClearance();
    this.body.resetForces(true);
    this.body.resetTorques(true);
    this.body.setTranslation({ x: pos.x, y: pos.y + safeClearance, z: pos.z }, true);
    this.body.setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.currentSteer = 0;
    this.currentGear = 1;
    this.gearShiftCooldown = 0;
    this.currentLean = 0;
    this.prevSpeedMs = 0;
    this.fuel = 100;
    this.damage = 0;
    this.tyreTemp = 45;
    this.tyreLife = 100;
    this.spawnGraceTimer = 0.5;
    this.syncCurrentTransform();
    this.prevPos.copy(this.currPos);
    this.prevQuat.copy(this.currQuat);
    for (const w of this.wheelStates) {
      w.compression = 0;
      w.prevCompression = 0;
      w.grounded = false;
      w.steerAngle = 0;
      w.spinAngle = 0;
      w.angularVelocity = 0;
      w.slipRatio = 0;
      w.slipAngle = 0;
      w.normalLoad = 0;
      w.skidIntensity = 0;
    }
    this.telemetry.speedKmh = 0;
    this.telemetry.rpm = this.spec.idleRpm;
    this.telemetry.gear = 0;
    this.telemetry.throttle = 0;
    this.telemetry.brake = 0;
  }

  public dispose(): void {
    if (this.world.getRigidBody(this.body.handle)) {
      this.world.removeRigidBody(this.body);
    }
  }

  public update(dt: number, rawInput: VehicleInputState): void {
    const safeDt = Math.min(Math.max(dt, 1 / 120), 0.05);
    if (safeDt <= 0) return;

    // Rapier 0.14+ persists user forces/torques across steps until explicitly reset!
    this.body.resetForces(true);
    this.body.resetTorques(true);

    // During 0.5s spawn grace settle, ignore inputs so suspension settles without clipping/launch
    let input = rawInput;
    if (this.spawnGraceTimer > 0) {
      this.spawnGraceTimer = Math.max(0, this.spawnGraceTimer - safeDt);
      input = { throttle: 0, brake: 0, steer: 0, handbrake: false };
    }

    const t = this.body.translation();
    const r = this.body.rotation();
    this.tmpPos.set(t.x, t.y, t.z);
    this.tmpQuat.set(r.x, r.y, r.z, r.w);

    const lv = this.body.linvel();
    const av = this.body.angvel();
    this.tmpVel.set(lv.x, lv.y, lv.z);
    this.tmpAngVel.set(av.x, av.y, av.z);

    // Local axes in world space (Three.js vehicle convention: -Z is forward, +X is right, +Y is up)
    this.tmpForward.set(0, 0, -1).applyQuaternion(this.tmpQuat).normalize();
    this.tmpRight.set(1, 0, 0).applyQuaternion(this.tmpQuat).normalize();
    this.tmpUp.set(0, 1, 0).applyQuaternion(this.tmpQuat).normalize();

    const forwardSpeed = this.tmpVel.dot(this.tmpForward);
    const speedMs = this.tmpVel.length();
    const speedKmh = speedMs * 3.6;

    // Impact damage detection from sudden deceleration
    const deltaV = Math.abs(speedMs - this.prevSpeedMs);
    if (deltaV > 6.5) {
      this.damage = Math.min(100, this.damage + (deltaV - 6.0) * 2.2);
    }
    this.prevSpeedMs = speedMs;

    // Smooth exponential speed-sensitive steering (eliminates blocky digital A/D snap)
    const speedFactor = this.assists.steeringAssist ? THREE.MathUtils.clamp(speedKmh / 150, 0, 0.62) : 0.12;
    const targetSteer = input.steer * this.spec.maxSteerAngle * this.spec.steerSensitivity * (1 - speedFactor * 0.52);
    const steerLerpRate = input.steer === 0 ? this.spec.steerSpeed * 2.2 : this.spec.steerSpeed * 1.45;
    this.currentSteer = THREE.MathUtils.lerp(this.currentSteer, targetSteer, 1 - Math.exp(-steerLerpRate * safeDt));

    // Two-wheeler upright stabilization + dynamic corner lean
    if (this.spec.twoWheeler) {
      const worldUp = new THREE.Vector3(0, 1, 0);
      const correctionAxis = new THREE.Vector3().crossVectors(this.tmpUp, worldUp);
      // Strong self-righting torque so bike/bicycle stays balanced
      this.body.applyTorqueImpulse(
        {
          x: (correctionAxis.x * 18 - this.tmpAngVel.x * 4.5) * this.spec.mass * safeDt,
          y: 0,
          z: (correctionAxis.z * 18 - this.tmpAngVel.z * 4.5) * this.spec.mass * safeDt
        },
        true
      );

      const leanSpeedScale = THREE.MathUtils.clamp(speedKmh / 35, 0, 1);
      const targetLean = input.steer * this.spec.leanAngleMax * leanSpeedScale;
      this.currentLean = THREE.MathUtils.lerp(this.currentLean, targetLean, Math.min(1, safeDt * 7.5));
    } else {
      this.currentLean = 0;
    }

    // Fuel consumption
    if (input.throttle > 0.05 && this.spec.engineType !== 'bicycle' && this.fuel > 0) {
      this.fuel = Math.max(0, this.fuel - input.throttle * 0.035 * safeDt);
    }

    // Transmission (Automatic or Manual) & RPM calculation
    this.gearShiftCooldown = Math.max(0, this.gearShiftCooldown - safeDt);
    const maxSpeedMs = this.spec.maxSpeedKmh / 3.6;
    const speedRatio = THREE.MathUtils.clamp(Math.abs(forwardSpeed) / maxSpeedMs, 0, 1.05);

    if (this.transmissionMode === 'auto') {
      if (forwardSpeed < -0.8 && input.brake > 0.1) {
        this.currentGear = -1; // Reverse
      } else if (this.currentGear <= 0 && forwardSpeed >= -0.4) {
        this.currentGear = 1;
      }

      if (this.currentGear > 0 && this.gearShiftCooldown <= 0) {
        const targetGear = Math.min(this.spec.gears, Math.max(1, Math.ceil(speedRatio * this.spec.gears)));
        if (targetGear !== this.currentGear) {
          this.currentGear = targetGear;
          this.gearShiftCooldown = 0.22;
        }
      }
    }

    const gearSpan = 1 / this.spec.gears;
    const gearMinRatio = Math.max(0, (this.currentGear - 1) * gearSpan * 0.85);
    const gearLocalRatio = THREE.MathUtils.clamp((speedRatio - gearMinRatio) / (gearSpan * 1.15), 0, 1);
    const targetRpm =
      this.spec.engineType === 'bicycle'
        ? input.throttle * this.spec.maxRpm * THREE.MathUtils.clamp(0.4 + speedRatio * 0.6, 0, 1)
        : this.spec.idleRpm + (this.spec.maxRpm - this.spec.idleRpm) * Math.max(gearLocalRatio, input.throttle * 0.25);

    // Raycast suspension + tire forces per wheel
    let groundedCount = 0;
    let totalSkid = 0;
    const drivenCount = this.spec.wheels.filter((w) => w.isDriven).length || 1;
    const damageFactor = 1 - (this.damage / 100) * 0.35; // Slight power loss if heavily damaged
    const hasFuel = this.fuel > 0 || this.spec.engineType === 'bicycle';

    for (let i = 0; i < this.spec.wheels.length; i++) {
      const wSpec = this.spec.wheels[i];
      const wState = this.wheelStates[i];

      this.tmpWheelLocal.set(wSpec.offsetX, wSpec.offsetY + this.spec.suspensionRestLength * 0.5, wSpec.offsetZ);
      this.tmpWheelWorld.copy(this.tmpWheelLocal).applyQuaternion(this.tmpQuat).add(this.tmpPos);
      this.tmpRayDir.copy(this.tmpUp).negate();

      const maxRayLen = this.spec.suspensionRestLength + wSpec.radius;
      const ray = new RAPIER.Ray(
        { x: this.tmpWheelWorld.x, y: this.tmpWheelWorld.y, z: this.tmpWheelWorld.z },
        { x: this.tmpRayDir.x, y: this.tmpRayDir.y, z: this.tmpRayDir.z }
      );

      const hit = this.world.castRay(ray, maxRayLen, true, undefined, undefined, undefined, this.body);

      if (hit) {
        groundedCount++;
        wState.grounded = true;
        const hitDist = hit.timeOfImpact;
        const compression = THREE.MathUtils.clamp(
          (maxRayLen - hitDist) / this.spec.suspensionRestLength,
          0,
          1.25
        );
        wState.prevCompression = compression;
        wState.compression = compression;

        const contactPt = this.tmpWheelWorld.clone().addScaledVector(this.tmpRayDir, hitDist);
        wState.contactPoint.copy(contactPt);
        wState.worldPos.copy(this.tmpWheelWorld).addScaledVector(this.tmpRayDir, hitDist - wSpec.radius);

        // Point velocity at contact point: v_point = v_cm + omega x r
        const relX = contactPt.x - this.tmpPos.x;
        const relY = contactPt.y - this.tmpPos.y;
        const relZ = contactPt.z - this.tmpPos.z;
        const vx = this.tmpVel.x + (this.tmpAngVel.y * relZ - this.tmpAngVel.z * relY);
        const vy = this.tmpVel.y + (this.tmpAngVel.z * relX - this.tmpAngVel.x * relZ);
        const vz = this.tmpVel.z + (this.tmpAngVel.x * relY - this.tmpAngVel.y * relX);

        // Critically damped spring-damper using exact vertical point velocity (eliminates bouncing/dancing)
        const suspVel = vx * this.tmpUp.x + vy * this.tmpUp.y + vz * this.tmpUp.z;
        const mWheel = this.spec.mass / this.spec.wheels.length;
        const wheelLoad = mWheel * 9.81;
        const kSpring = (2.0 * wheelLoad) / Math.max(0.1, this.spec.suspensionRestLength);
        const cCrit = 2.0 * Math.sqrt(kSpring * mWheel);
        const springForce = compression * 2.0 * wheelLoad;
        const damperForce = suspVel * cCrit * 0.92;
        const suspForceMag = THREE.MathUtils.clamp(springForce - damperForce, 0, wheelLoad * 2.5);
        wState.normalLoad = suspForceMag;

        // Apply upward suspension force at wheel contact point
        this.tmpForce.copy(this.tmpUp).multiplyScalar(suspForceMag);
        this.body.addForceAtPoint(
          { x: this.tmpForce.x, y: this.tmpForce.y, z: this.tmpForce.z },
          { x: contactPt.x, y: contactPt.y, z: contactPt.z },
          true
        );

        // Wheel orientation (steered if front steerable wheel)
        const steerAngle = wSpec.isSteerable ? this.currentSteer : 0;
        wState.steerAngle = steerAngle;
        this.tmpWheelForward.copy(this.tmpForward).applyAxisAngle(this.tmpUp, steerAngle).normalize();
        this.tmpWheelRight.copy(this.tmpRight).applyAxisAngle(this.tmpUp, steerAngle).normalize();

        const latSpeed = vx * this.tmpWheelRight.x + vy * this.tmpWheelRight.y + vz * this.tmpWheelRight.z;
        const longSpeed = vx * this.tmpWheelForward.x + vy * this.tmpWheelForward.y + vz * this.tmpWheelForward.z;

        // Slip angle & Pacejka-style non-linear lateral tire model
        const slipAngle = Math.atan2(latSpeed, Math.max(Math.abs(longSpeed), 1.2));
        wState.slipAngle = slipAngle;

        let grip = this.spec.lateralGrip;
        if (input.handbrake && !wSpec.isFront) {
          grip *= 0.36; // Smooth controllable rear slide on handbrake
        } else if (!wSpec.isFront && Math.abs(slipAngle) > 0.24) {
          // Progressive drift breakaway on rear tyres above peak slip angle
          grip *= THREE.MathUtils.clamp(1.0 - (Math.abs(slipAngle) - 0.24) * 0.55, 0.55, 1.0);
        }
        const downforceBoost = 1 + (this.spec.downforceCoeff * speedMs * speedMs) / (this.spec.mass * 9.81 * 2.5);
        const normSlip = THREE.MathUtils.clamp(slipAngle / 0.28, -3.5, 3.5);
        // Smooth Pacejka-inspired curve: progressive turn-in and controllable drift plateau
        const pacejkaLat = Math.sin(1.38 * Math.atan(1.15 * normSlip));
        const maxGripForce = Math.max(wheelLoad, suspForceMag) * grip * downforceBoost * 1.38;
        const rawLatForce = -pacejkaLat * maxGripForce;
        const maxZeroOvershoot = (mWheel * Math.abs(latSpeed)) / safeDt;
        let latForceMag = THREE.MathUtils.clamp(rawLatForce, -maxZeroOvershoot, maxZeroOvershoot);

        // Engine torque curve (RPM-dependent) + longitudinal drive / brake force
        const rpmNorm = THREE.MathUtils.clamp(
          (this.telemetry.rpm - this.spec.idleRpm) / Math.max(1, this.spec.maxRpm - this.spec.idleRpm),
          0,
          1
        );
        const torqueCurve = 0.78 + 0.34 * Math.sin(rpmNorm * Math.PI * 0.85);

        let longForceMag = 0;
        let tcIntervened = false;
        let absIntervened = false;

        if (wSpec.isDriven && input.throttle > 0 && hasFuel && this.currentGear !== 0) {
          if (this.currentGear === -1 && forwardSpeed > -12) {
            longForceMag -= (this.spec.reverseForce / drivenCount) * input.throttle;
          } else if (this.currentGear > 0 && forwardSpeed < maxSpeedMs) {
            const gearMaxRatio = this.transmissionMode === 'manual' ? this.currentGear / this.spec.gears : 1.0;
            const effectiveMaxMs = maxSpeedMs * Math.min(1.05, gearMaxRatio + 0.12);
            if (forwardSpeed < effectiveMaxMs) {
              const speedTapering = 1 - Math.pow(THREE.MathUtils.clamp(forwardSpeed / effectiveMaxMs, 0, 1), 2.2);
              let tcCut = 1.0;
              if (this.assists.tc && Math.abs(wState.slipRatio) > 0.24) {
                tcCut = 0.45;
                tcIntervened = true;
              }
              longForceMag += (this.spec.engineForce / drivenCount) * input.throttle * torqueCurve * speedTapering * damageFactor * tcCut;
            }
          }
        } else if (wSpec.isDriven && input.throttle === 0 && Math.abs(longSpeed) > 1.5 && this.currentGear !== 0) {
          // Subtle engine braking on lift-off
          longForceMag -= Math.sign(longSpeed) * (this.spec.mass * 0.45);
        }

        // Braking or reversing
        if (input.brake > 0) {
          if (forwardSpeed > 1.2) {
            const brakeSplit = wSpec.isFront ? 0.62 : 0.38;
            let absScale = 1.0;
            if (this.assists.abs && wState.slipRatio < -0.22) {
              absScale = 0.68; // Pulsed modulation prevents wheel lockup
              absIntervened = true;
            }
            longForceMag -= this.spec.brakeForce * brakeSplit * input.brake * 0.5 * absScale;
          } else if (wSpec.isDriven && forwardSpeed > -12 && this.transmissionMode === 'auto') {
            longForceMag -= (this.spec.reverseForce / drivenCount) * input.brake;
          }
        }

        // Handbrake
        if (input.handbrake && !wSpec.isFront) {
          longForceMag -= Math.sign(longSpeed) * Math.min(Math.abs(longSpeed) * 400, this.spec.brakeForce * 0.45);
        }

        // Rolling resistance
        longForceMag -= longSpeed * this.spec.rollingResistance * this.spec.mass;

        // Traction circle (combined longitudinal + lateral grip limit)
        const combinedLimit = maxGripForce * 1.15;
        const totalPlanar = Math.hypot(longForceMag, latForceMag);
        if (totalPlanar > combinedLimit && totalPlanar > 1) {
          const scale = combinedLimit / totalPlanar;
          longForceMag *= scale;
          latForceMag *= scale;
        }

        // Combine & apply tire forces
        const fx = this.tmpWheelForward.x * longForceMag + this.tmpWheelRight.x * latForceMag;
        const fy = this.tmpWheelForward.y * longForceMag + this.tmpWheelRight.y * latForceMag;
        const fz = this.tmpWheelForward.z * longForceMag + this.tmpWheelRight.z * latForceMag;

        this.body.addForceAtPoint(
          { x: fx, y: fy, z: fz },
          { x: contactPt.x, y: contactPt.y, z: contactPt.z },
          true
        );

        // Wheel angular velocity & longitudinal slip ratio
        const targetOmega =
          input.handbrake && !wSpec.isFront
            ? 0
            : (longSpeed / wSpec.radius) + (wSpec.isDriven && input.throttle > 0 ? input.throttle * 4.5 : 0);
        wState.angularVelocity = THREE.MathUtils.lerp(wState.angularVelocity, targetOmega, Math.min(1, safeDt * 18));
        wState.slipRatio = (wState.angularVelocity * wSpec.radius - longSpeed) / Math.max(Math.abs(longSpeed), 2.0);
        wState.spinAngle += wState.angularVelocity * safeDt;

        const slip = Math.abs(latSpeed);
        wState.skidIntensity = THREE.MathUtils.clamp((slip - 4.0) / 9 + Math.max(0, Math.abs(wState.slipRatio) - 0.35), 0, 1);
        totalSkid += wState.skidIntensity;
      } else {
        wState.grounded = false;
        wState.prevCompression = 0;
        wState.compression = 0;
        wState.normalLoad = 0;
        wState.slipAngle = 0;
        wState.slipRatio = 0;
        wState.angularVelocity *= 0.98;
        wState.spinAngle += wState.angularVelocity * safeDt;
        wState.skidIntensity = 0;
        wState.worldPos.copy(this.tmpWheelWorld).addScaledVector(this.tmpRayDir, this.spec.suspensionRestLength);
      }
    }

    // Anti-Roll Bar (ARB) for 4-wheeled vehicles (reduces body roll in fast corners)
    if (!this.spec.twoWheeler && this.wheelStates.length === 4) {
      const arbStiffness = this.spec.mass * 1.35;
      for (const [lIdx, rIdx] of [[0, 1], [2, 3]]) {
        const wL = this.wheelStates[lIdx];
        const wR = this.wheelStates[rIdx];
        if (wL.grounded && wR.grounded) {
          const antiRoll = (wL.compression - wR.compression) * arbStiffness;
          this.body.addForceAtPoint(
            { x: -this.tmpUp.x * antiRoll, y: -this.tmpUp.y * antiRoll, z: -this.tmpUp.z * antiRoll },
            wL.contactPoint,
            true
          );
          this.body.addForceAtPoint(
            { x: this.tmpUp.x * antiRoll, y: this.tmpUp.y * antiRoll, z: this.tmpUp.z * antiRoll },
            wR.contactPoint,
            true
          );
        }
      }
    }

    // Aerodynamic downforce & drag
    if (groundedCount > 0 && speedMs > 1) {
      const aeroDownforce = this.spec.downforceCoeff * speedMs * speedMs;
      const aeroDrag = this.spec.dragCoeff * speedMs * speedMs;
      const dragDir = this.tmpVel.clone().normalize().negate();

      this.body.addForce(
        {
          x: dragDir.x * aeroDrag - this.tmpUp.x * aeroDownforce,
          y: dragDir.y * aeroDrag - this.tmpUp.y * aeroDownforce,
          z: dragDir.z * aeroDrag - this.tmpUp.z * aeroDownforce
        },
        true
      );
    }

    // Stability Control (ESC): counters excessive yaw spin when drifting at speed
    let escIntervened = false;
    const avgSkid = totalSkid / this.spec.wheels.length;
    if (this.assists.esc && groundedCount >= 2 && speedMs > 8 && avgSkid > 0.28) {
      escIntervened = true;
      const yawDamp = -this.tmpAngVel.y * this.spec.mass * 0.85 * safeDt;
      this.body.applyTorqueImpulse({ x: 0, y: yawDamp, z: 0 }, true);
    }

    // Tyre temperature & wear dynamics
    const targetTyreTemp = 34 + Math.min(48, speedKmh * 0.14 + avgSkid * 35);
    this.tyreTemp = THREE.MathUtils.lerp(this.tyreTemp, targetTyreTemp, Math.min(1, safeDt * 0.6));
    if (avgSkid > 0.25 && speedMs > 4) {
      this.tyreLife = Math.max(0, this.tyreLife - avgSkid * 0.08 * safeDt);
    }

    // Update telemetry
    this.telemetry.speedKmh = Math.round(speedKmh);
    this.telemetry.rpm = THREE.MathUtils.lerp(this.telemetry.rpm, targetRpm, Math.min(1, safeDt * 12));
    this.telemetry.gear =
      this.transmissionMode === 'auto' && Math.abs(forwardSpeed) < 0.4 && input.throttle === 0 && input.brake === 0
        ? 0
        : this.currentGear;
    this.telemetry.throttle = input.throttle;
    this.telemetry.brake = input.brake;
    this.telemetry.steer = this.currentSteer / this.spec.maxSteerAngle;
    this.telemetry.fuel = this.fuel;
    this.telemetry.damage = this.damage;
    this.telemetry.groundedWheels = groundedCount;
    this.telemetry.leanAngle = this.currentLean;
    this.telemetry.isDrifting = avgSkid > 0.32;
    this.telemetry.absActive = this.assists.abs && input.brake > 0.5 && speedKmh > 25;
    this.telemetry.tcActive = this.assists.tc && input.throttle > 0.6 && this.telemetry.isDrifting;
    this.telemetry.escActive = escIntervened;
    this.telemetry.transmissionMode = this.transmissionMode;
    this.telemetry.tyreTemp = Math.round(this.tyreTemp);
    this.telemetry.tyreLife = Math.round(this.tyreLife);
  }

  public enforceSafetyClamps(fallbackPos: THREE.Vector3, fallbackQuat: THREE.Quaternion): void {
    const t = this.body.translation();
    const r = this.body.rotation();
    const lv = this.body.linvel();
    const av = this.body.angvel();

    const allFinite =
      Number.isFinite(t.x) &&
      Number.isFinite(t.y) &&
      Number.isFinite(t.z) &&
      Number.isFinite(r.x) &&
      Number.isFinite(r.y) &&
      Number.isFinite(r.z) &&
      Number.isFinite(r.w) &&
      Number.isFinite(lv.x) &&
      Number.isFinite(lv.y) &&
      Number.isFinite(lv.z) &&
      Number.isFinite(av.x) &&
      Number.isFinite(av.y) &&
      Number.isFinite(av.z);

    if (!allFinite || t.y < -25 || t.y > 250) {
      this.reset(fallbackPos, fallbackQuat);
      return;
    }

    // Hard realistic speed clamp (never allow 7000 km/h launch spikes)
    const maxAllowedMs = Math.max((this.spec.maxSpeedKmh / 3.6) * 1.15, 18);
    const horizSpeed = Math.hypot(lv.x, lv.z);
    let vx = lv.x;
    let vz = lv.z;
    if (horizSpeed > maxAllowedMs) {
      const scale = maxAllowedMs / horizSpeed;
      vx *= scale;
      vz *= scale;
    }
    const vy = THREE.MathUtils.clamp(lv.y, -28, 16);
    if (vx !== lv.x || vy !== lv.y || vz !== lv.z) {
      this.body.setLinvel({ x: vx, y: vy, z: vz }, true);
    }

    // Angular velocity clamp
    const angMag = Math.hypot(av.x, av.y, av.z);
    if (angMag > 10) {
      const s = 10 / angMag;
      this.body.setAngvel({ x: av.x * s, y: av.y * s, z: av.z * s }, true);
    }

    // Update displayed speed after clamp
    this.telemetry.speedKmh = Math.min(Math.round(Math.hypot(vx, vy, vz) * 3.6), Math.round(this.spec.maxSpeedKmh * 1.15));
  }

  public getNetworkState(playerId: string): NetworkVehicleState {
    const t = this.body.translation();
    const r = this.body.rotation();
    const lv = this.body.linvel();
    const av = this.body.angvel();
    return {
      id: playerId,
      vehicleId: this.spec.id,
      pos: [Number(t.x.toFixed(3)), Number(t.y.toFixed(3)), Number(t.z.toFixed(3))],
      quat: [Number(r.x.toFixed(4)), Number(r.y.toFixed(4)), Number(r.z.toFixed(4)), Number(r.w.toFixed(4))],
      linvel: [Number(lv.x.toFixed(2)), Number(lv.y.toFixed(2)), Number(lv.z.toFixed(2))],
      angvel: [Number(av.x.toFixed(2)), Number(av.y.toFixed(2)), Number(av.z.toFixed(2))],
      steer: Number(this.currentSteer.toFixed(3)),
      wheelSpin: Number((this.wheelStates[0]?.spinAngle ?? 0).toFixed(2))
    };
  }
}
