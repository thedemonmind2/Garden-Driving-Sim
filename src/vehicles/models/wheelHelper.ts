import * as THREE from 'three';
import { WheelSpec } from '../../types/game';

export interface WheelMeshGroup {
  steerPivot: THREE.Group;
  spinGroup: THREE.Group;
}

export function createWheelMesh(
  spec: WheelSpec,
  options: {
    rimColor?: number;
    tireColor?: number;
    stripeColor?: number;
    spokes?: number;
    lugged?: boolean;
  } = {}
): WheelMeshGroup {
  const {
    rimColor = 0xcbd5e1,
    tireColor = 0x181a1f,
    stripeColor,
    spokes = 6,
    lugged = false
  } = options;

  const steerPivot = new THREE.Group();
  const spinGroup = new THREE.Group();
  steerPivot.add(spinGroup);

  // Tire cylinder (aligned along X axis)
  const tireGeo = new THREE.CylinderGeometry(spec.radius, spec.radius, spec.width, lugged ? 16 : 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: tireColor, roughness: 0.85, metalness: 0.05 });
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  spinGroup.add(tire);

  // Optional sidewall racing stripe (e.g., F1 soft red/cyan compound)
  if (stripeColor !== undefined) {
    const stripeGeo = new THREE.TorusGeometry(spec.radius * 0.72, 0.018, 6, 24);
    stripeGeo.rotateY(Math.PI / 2);
    const stripeMat = new THREE.MeshStandardMaterial({
      color: stripeColor,
      emissive: stripeColor,
      emissiveIntensity: 0.25,
      roughness: 0.4
    });
    for (const side of [-1, 1]) {
      const s = new THREE.Mesh(stripeGeo, stripeMat);
      s.position.x = side * (spec.width * 0.505);
      spinGroup.add(s);
    }
  }

  // Tractor tread lugs
  if (lugged) {
    const lugGeo = new THREE.BoxGeometry(spec.width * 0.96, 0.06, 0.09);
    const lugMat = new THREE.MeshStandardMaterial({ color: 0x111215, roughness: 0.95 });
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2;
      const lug = new THREE.Mesh(lugGeo, lugMat);
      lug.position.set(0, Math.cos(angle) * (spec.radius + 0.015), Math.sin(angle) * (spec.radius + 0.015));
      lug.rotation.x = angle;
      spinGroup.add(lug);
    }
  }

  // Rim hub + spokes
  const rimRadius = spec.radius * 0.58;
  const rimGeo = new THREE.CylinderGeometry(rimRadius, rimRadius, spec.width * 0.88, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({ color: rimColor, metalness: 0.82, roughness: 0.2 });
  const rim = new THREE.Mesh(rimGeo, rimMat);
  spinGroup.add(rim);

  const spokeGeo = new THREE.BoxGeometry(spec.width * 0.94, rimRadius * 1.85, 0.032);
  for (let i = 0; i < spokes; i++) {
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.rotation.x = (i / spokes) * Math.PI;
    spinGroup.add(spoke);
  }

  // Ventilated brake disc (spins with wheel) + stationary caliper on steerPivot
  if (!lugged && spec.width > 0.1) {
    const discGeo = new THREE.CylinderGeometry(rimRadius * 0.78, rimRadius * 0.78, 0.025, 16);
    discGeo.rotateZ(Math.PI / 2);
    const discMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.9, roughness: 0.28 });
    const disc = new THREE.Mesh(discGeo, discMat);
    spinGroup.add(disc);

    const caliperColor = stripeColor ?? 0xef4444;
    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, rimRadius * 0.45, rimRadius * 0.36),
      new THREE.MeshStandardMaterial({ color: caliperColor, metalness: 0.4, roughness: 0.35 })
    );
    caliper.position.set(0, rimRadius * 0.42, -rimRadius * 0.42);
    steerPivot.add(caliper);
  }

  return { steerPivot, spinGroup };
}
