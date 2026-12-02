import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export class PhysicsWorld {
  public world!: RAPIER.World;
  private initialized = false;

  public async init(): Promise<void> {
    if (this.initialized) return;
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0.0, y: -9.81, z: 0.0 });
    this.initialized = true;
  }

  public createTrackColliders(
    vertices: Float32Array,
    indices: Uint32Array,
    barriers: { start: THREE.Vector3; end: THREE.Vector3; height: number }[]
  ): void {
    // Base flat terrain collider
    const groundBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.85, 0));
    const groundCollider = RAPIER.ColliderDesc.cuboid(1000, 0.5, 1000).setFriction(0.85).setRestitution(0.05);
    this.world.createCollider(groundCollider, groundBody);

    // Track elevation trimesh collider
    const trackBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const trackCollider = RAPIER.ColliderDesc.trimesh(vertices, indices).setFriction(1.0).setRestitution(0.0);
    this.world.createCollider(trackCollider, trackBody);

    // Trackside barrier colliders
    const barrierBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const mid = new THREE.Vector3();
    const dir = new THREE.Vector3();

    for (const seg of barriers) {
      mid.addVectors(seg.start, seg.end).multiplyScalar(0.5);
      dir.subVectors(seg.end, seg.start);
      const len = dir.length();
      if (len < 0.2) continue;

      const yaw = Math.atan2(dir.x, dir.z);
      const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);

      const desc = RAPIER.ColliderDesc.cuboid(0.4, seg.height * 0.5, len * 0.5 + 0.2)
        .setTranslation(mid.x, mid.y + seg.height * 0.5, mid.z)
        .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
        .setFriction(0.25)
        .setRestitution(0.35);

      this.world.createCollider(desc, barrierBody);
    }
  }

  public getSurfaceHeightAt(x: number, z: number, fallbackY = 0): number {
    if (!this.initialized) return fallbackY;
    const ray = new RAPIER.Ray({ x, y: fallbackY + 12, z }, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRay(ray, 30, true);
    if (hit) {
      return fallbackY + 12 - hit.timeOfImpact;
    }
    return fallbackY;
  }

  public step(dt: number): void {
    this.world.timestep = Math.min(Math.max(dt, 1 / 120), 1 / 30);
    this.world.step();
  }
}
