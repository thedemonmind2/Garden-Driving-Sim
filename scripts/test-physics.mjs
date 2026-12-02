import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

const VEHICLES = [
  { id: 'f1', mass: 798, maxKmh: 342, engineForce: 14500, brakeForce: 22000, restLen: 0.24, wheels: 4, twoWheeler: false },
  { id: 'swift', mass: 1015, maxKmh: 168, engineForce: 5400, brakeForce: 9200, restLen: 0.34, wheels: 4, twoWheeler: false },
  { id: 'fortuner', mass: 2150, maxKmh: 185, engineForce: 11200, brakeForce: 16500, restLen: 0.44, wheels: 4, twoWheeler: false },
  { id: 'bullet', mass: 265, maxKmh: 136, engineForce: 1950, brakeForce: 2900, restLen: 0.28, wheels: 2, twoWheeler: true },
  { id: 'bicycle', mass: 86, maxKmh: 46, engineForce: 340, brakeForce: 820, restLen: 0.2, wheels: 2, twoWheeler: true },
  { id: 'tractor', mass: 2650, maxKmh: 42, engineForce: 8200, brakeForce: 12000, restLen: 0.28, wheels: 4, twoWheeler: false }
];

async function runTest() {
  await RAPIER.init();
  let allPassed = true;

  for (const v of VEHICLES) {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
    world.createCollider(RAPIER.ColliderDesc.cuboid(500, 0.5, 500), ground);
    world.step();

    const rb = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, 0.08, 0)
        .setLinearDamping(0.06)
        .setAngularDamping(v.twoWheeler ? 3.5 : 0.55)
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.8, 0.3, 1.8).setTranslation(0, 0.35, 0).setMass(v.mass).setFriction(0.04),
      rb
    );

    const wheelPts = v.twoWheeler
      ? [{ x: 0, y: 0.34, z: -0.7, r: 0.34, d: false }, { x: 0, y: 0.34, z: 0.7, r: 0.34, d: true }]
      : [
          { x: -0.8, y: 0.35, z: -1.4, r: 0.35, d: false },
          { x: 0.8, y: 0.35, z: -1.4, r: 0.35, d: false },
          { x: -0.8, y: 0.35, z: 1.4, r: 0.35, d: true },
          { x: 0.8, y: 0.35, z: 1.4, r: 0.35, d: true }
        ];

    const dt = 1 / 60;
    let peakKmh = 0;
    let maxY = 0;

    // 0..30: settle (0.5s), 30..150: full throttle (2.0s), 150..210: full brake (1.0s)
    for (let f = 0; f < 210; f++) {
      rb.resetForces(true);
      rb.resetTorques(true);
      const t = rb.translation();
      const r = rb.rotation();
      const lv = rb.linvel();
      const av = rb.angvel();
      const pos = new THREE.Vector3(t.x, t.y, t.z);
      const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);

      const throttle = f >= 30 && f < 150 ? 1 : 0;
      const brake = f >= 150 ? 1 : 0;
      const drivenCount = wheelPts.filter((w) => w.d).length;

      for (const ws of wheelPts) {
        const orig = new THREE.Vector3(ws.x, ws.y + v.restLen * 0.5, ws.z).applyQuaternion(q).add(pos);
        const dir = up.clone().negate();
        const maxL = v.restLen + ws.r;
        const hit = world.castRay(new RAPIER.Ray(orig, dir), maxL, true, undefined, undefined, undefined, rb);
        if (hit) {
          const c = THREE.MathUtils.clamp((maxL - hit.timeOfImpact) / v.restLen, 0, 1.25);
          const cp = orig.clone().addScaledVector(dir, hit.timeOfImpact);
          const rx = cp.x - pos.x, ry = cp.y - pos.y, rz = cp.z - pos.z;
          const pvx = lv.x + (av.y * rz - av.z * ry);
          const pvy = lv.y + (av.z * rx - av.x * rz);
          const pvz = lv.z + (av.x * ry - av.y * rx);
          const suspVel = pvx * up.x + pvy * up.y + pvz * up.z;
          const mW = v.mass / v.wheels;
          const wl = mW * 9.81;
          const k = (2 * wl) / v.restLen;
          const cCrit = 2 * Math.sqrt(k * mW);
          const sf = THREE.MathUtils.clamp(c * 2 * wl - suspVel * cCrit * 0.92, 0, wl * 2.5);

          let lf = 0;
          const fwdSpeed = lv.x * fwd.x + lv.y * fwd.y + lv.z * fwd.z;
          if (ws.d && throttle > 0 && fwdSpeed < v.maxKmh / 3.6) {
            lf += (v.engineForce / drivenCount) * throttle;
          }
          if (brake > 0 && fwdSpeed > 0.5) {
            lf -= (v.brakeForce / v.wheels) * brake;
          }

          rb.addForceAtPoint(
            { x: up.x * sf + fwd.x * lf, y: up.y * sf + fwd.y * lf, z: up.z * sf + fwd.z * lf },
            cp,
            true
          );
        }
      }

      world.timestep = dt;
      world.step();

      const curPos = rb.translation();
      const curVel = rb.linvel();
      const kmh = Math.hypot(curVel.x, curVel.z) * 3.6;
      peakKmh = Math.max(peakKmh, kmh);
      maxY = Math.max(maxY, curPos.y);
    }

    const endKmh = Math.hypot(rb.linvel().x, rb.linvel().z) * 3.6;
    const stable = maxY < 0.8 && Number.isFinite(endKmh) && peakKmh > 10 && endKmh < peakKmh;
    if (!stable) allPassed = false;
    console.log(
      `[${stable ? 'PASS' : 'FAIL'}] ${v.id.padEnd(8)} | peak: ${peakKmh.toFixed(1).padStart(5)} km/h | after brake: ${endKmh.toFixed(1).padStart(5)} km/h | maxY: ${maxY.toFixed(3)}m`
    );
  }

  if (!allPassed) process.exit(1);
}

runTest();
