import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { VehicleSpec, VehicleTelemetry } from '../types/game';

export interface WheelRuntimeState {
  compression: number;
  prevCompression: number;
  grounded: boolean;
  steerAngle: number;
  spinAngle: number;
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
  private spawnGraceTimer = 0.5;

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
      tcActive: false
    };

    this.createBody(spawnPos, spawnQuat);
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
    this.spawnGraceTimer = 0.5;
    for (const w of this.wheelStates) {
      w.compression = 0;
      w.prevCompression = 0;
      w.grounded = false;
      w.steerAngle = 0;
      w.spinAngle = 0;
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

    // Speed-sensitive steering (more stable at high speeds)
    const speedFactor = THREE.MathUtils.clamp(speedKmh / 140, 0, 0.65);
    const targetSteer = input.steer * this.spec.maxSteerAngle * this.spec.steerSensitivity * (1 - speedFactor * 0.55);
    const steerDelta = this.spec.steerSpeed * safeDt;
    if (this.currentSteer < targetSteer) {
      this.currentSteer = Math.min(targetSteer, this.currentSteer + steerDelta);
    } else {
      this.currentSteer = Math.max(targetSteer, this.currentSteer - steerDelta);
    }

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

    // Automatic transmission & RPM calculation
    this.gearShiftCooldown = Math.max(0, this.gearShiftCooldown - safeDt);
    const maxSpeedMs = this.spec.maxSpeedKmh / 3.6;
    const speedRatio = THREE.MathUtils.clamp(Math.abs(forwardSpeed) / maxSpeedMs, 0, 1.05);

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

        // Lateral grip force (reduced on rear when handbrake is active)
        let grip = this.spec.lateralGrip;
        if (input.handbrake && !wSpec.isFront) {
          grip *= 0.28;
        }
        // Downforce boosts grip at high speed; clamp lateral force to prevent single-step Euler overshoot
        const downforceBoost = 1 + (this.spec.downforceCoeff * speedMs * speedMs) / (this.spec.mass * 9.81 * 2.5);
        const rawLatForce = -latSpeed * grip * downforceBoost * (this.spec.mass / this.spec.wheels.length) * 5.2;
        const maxLatForce = ((this.spec.mass / this.spec.wheels.length) * Math.abs(latSpeed)) / safeDt;
        const latForceMag = THREE.MathUtils.clamp(rawLatForce, -maxLatForce, maxLatForce);

        // Longitudinal drive / brake force
        let longForceMag = 0;
        if (wSpec.isDriven && input.throttle > 0 && hasFuel) {
          if (forwardSpeed < maxSpeedMs) {
            const speedTapering = 1 - Math.pow(THREE.MathUtils.clamp(forwardSpeed / maxSpeedMs, 0, 1), 2.2);
            longForceMag += (this.spec.engineForce / drivenCount) * input.throttle * speedTapering * damageFactor;
          }
        }

        // Braking or reversing
        if (input.brake > 0) {
          if (forwardSpeed > 1.2) {
            const brakeSplit = wSpec.isFront ? 0.62 : 0.38;
            longForceMag -= this.spec.brakeForce * brakeSplit * input.brake * (this.spec.wheels.length === 2 ? 0.5 : 0.5);
          } else if (wSpec.isDriven && forwardSpeed > -12) {
            longForceMag -= (this.spec.reverseForce / drivenCount) * input.brake;
          }
        }

        // Handbrake
        if (input.handbrake && !wSpec.isFront) {
          longForceMag -= Math.sign(longSpeed) * Math.min(Math.abs(longSpeed) * 400, this.spec.brakeForce * 0.45);
        }

        // Rolling resistance
        longForceMag -= longSpeed * this.spec.rollingResistance * this.spec.mass;

        // Combine & apply tire forces
        const fx = this.tmpWheelForward.x * longForceMag + this.tmpWheelRight.x * latForceMag;
        const fy = this.tmpWheelForward.y * longForceMag + this.tmpWheelRight.y * latForceMag;
        const fz = this.tmpWheelForward.z * longForceMag + this.tmpWheelRight.z * latForceMag;

        this.body.addForceAtPoint(
          { x: fx, y: fy, z: fz },
          { x: contactPt.x, y: contactPt.y, z: contactPt.z },
          true
        );

        wState.spinAngle += (longSpeed / wSpec.radius) * safeDt;
        const slip = Math.abs(latSpeed);
        wState.skidIntensity = THREE.MathUtils.clamp((slip - 4.5) / 10, 0, 1);
        totalSkid += wState.skidIntensity;
      } else {
        wState.grounded = false;
        wState.prevCompression = 0;
        wState.compression = 0;
        wState.skidIntensity = 0;
        wState.worldPos.copy(this.tmpWheelWorld).addScaledVector(this.tmpRayDir, this.spec.suspensionRestLength);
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

    // Update telemetry
    this.telemetry.speedKmh = Math.round(speedKmh);
    this.telemetry.rpm = THREE.MathUtils.lerp(this.telemetry.rpm, targetRpm, Math.min(1, safeDt * 12));
    this.telemetry.gear = Math.abs(forwardSpeed) < 0.4 && input.throttle === 0 && input.brake === 0 ? 0 : this.currentGear;
    this.telemetry.throttle = input.throttle;
    this.telemetry.brake = input.brake;
    this.telemetry.steer = this.currentSteer / this.spec.maxSteerAngle;
    this.telemetry.fuel = this.fuel;
    this.telemetry.damage = this.damage;
    this.telemetry.groundedWheels = groundedCount;
    this.telemetry.leanAngle = this.currentLean;
    this.telemetry.isDrifting = totalSkid / this.spec.wheels.length > 0.35;
    this.telemetry.absActive = input.brake > 0.7 && speedKmh > 30;
    this.telemetry.tcActive = input.throttle > 0.8 && this.telemetry.isDrifting;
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
}
