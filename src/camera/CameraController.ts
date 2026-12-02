import * as THREE from 'three';
import { CameraMode, VehicleSpec } from '../types/game';

export class CameraController {
  public mode: CameraMode = 'chase';
  public distanceMultiplier = 1.0;

  private readonly currentPos = new THREE.Vector3();
  private readonly currentLookAt = new THREE.Vector3();
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLookAt = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private initialized = false;

  public cycleMode(): CameraMode {
    const order: CameraMode[] = ['chase', 'close', 'cockpit'];
    const nextIdx = (order.indexOf(this.mode) + 1) % order.length;
    this.mode = order[nextIdx];
    return this.mode;
  }

  public snapTo(vehiclePos: THREE.Vector3, vehicleQuat: THREE.Quaternion, spec: VehicleSpec): void {
    this.computeTargets(vehiclePos, vehicleQuat, spec, 0);
    this.currentPos.copy(this.desiredPos);
    this.currentLookAt.copy(this.desiredLookAt);
    this.initialized = true;
  }

  public update(
    camera: THREE.PerspectiveCamera,
    vehiclePos: THREE.Vector3,
    vehicleQuat: THREE.Quaternion,
    speedKmh: number,
    spec: VehicleSpec,
    dt: number,
    velocity?: THREE.Vector3
  ): void {
    if (!this.initialized) {
      this.snapTo(vehiclePos, vehicleQuat, spec);
    }

    this.computeTargets(vehiclePos, vehicleQuat, spec, speedKmh, velocity);

    if (this.mode === 'cockpit') {
      // Crisp cockpit tracking without lag
      this.currentPos.copy(this.desiredPos);
      this.currentLookAt.copy(this.desiredLookAt);
      camera.fov = THREE.MathUtils.lerp(camera.fov, 72 + Math.min(speedKmh / 28, 12), Math.min(1, dt * 8));
    } else {
      const posSmooth = 1 - Math.exp(-9.5 * dt);
      const lookSmooth = 1 - Math.exp(-13.0 * dt);
      this.currentPos.lerp(this.desiredPos, posSmooth);
      this.currentLookAt.lerp(this.desiredLookAt, lookSmooth);

      // Dynamic speed-sense FOV
      const targetFov = 60 + Math.min(speedKmh / 22, 16);
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 6));
    }

    // Ground & track collision avoidance: keep camera above terrain/road
    const minHeight = vehiclePos.y + (this.mode === 'cockpit' ? 0.5 : 0.85);
    if (this.currentPos.y < minHeight) {
      this.currentPos.y = minHeight;
    }

    camera.updateProjectionMatrix();
    camera.position.copy(this.currentPos);
    camera.lookAt(this.currentLookAt);
  }

  private computeTargets(
    vehiclePos: THREE.Vector3,
    vehicleQuat: THREE.Quaternion,
    spec: VehicleSpec,
    speedKmh: number,
    velocity?: THREE.Vector3
  ): void {
    this.forward.set(0, 0, -1).applyQuaternion(vehicleQuat).normalize();
    this.up.set(0, 1, 0).applyQuaternion(vehicleQuat).normalize();

    if (this.mode === 'cockpit') {
      const offset = new THREE.Vector3(spec.cockpitOffset.x, spec.cockpitOffset.y, spec.cockpitOffset.z).applyQuaternion(
        vehicleQuat
      );
      this.desiredPos.copy(vehiclePos).add(offset);
      this.desiredLookAt
        .copy(this.desiredPos)
        .addScaledVector(this.forward, 25)
        .addScaledVector(this.up, -1.6);
      return;
    }

    const distScale = this.mode === 'close' ? 0.68 : 1.0;
    const dist = spec.cameraDistance * distScale * this.distanceMultiplier + Math.min(speedKmh / 180, 1.1);
    const height = spec.cameraHeight * (this.mode === 'close' ? 0.82 : 1.0);

    // Blend heading with velocity vector when moving fast for silky-smooth drift camera tracking
    const flatForward = new THREE.Vector3(this.forward.x, this.forward.y * 0.35, this.forward.z).normalize();
    if (velocity && speedKmh > 25) {
      const flatVel = new THREE.Vector3(velocity.x, 0, velocity.z);
      if (flatVel.lengthSq() > 1 && flatVel.dot(flatForward) > 0) {
        flatVel.normalize();
        flatForward.lerp(flatVel, 0.32).normalize();
      }
    }

    this.desiredPos
      .copy(vehiclePos)
      .addScaledVector(flatForward, -dist)
      .add(new THREE.Vector3(0, height, 0));

    this.desiredLookAt
      .copy(vehiclePos)
      .addScaledVector(flatForward, 5.5)
      .add(new THREE.Vector3(0, spec.twoWheeler ? 0.95 : 0.75, 0));
  }
}
