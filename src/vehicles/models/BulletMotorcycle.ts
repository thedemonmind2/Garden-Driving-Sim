import * as THREE from 'three';
import { createGaugeTexture } from './interiorHelper';

export function buildBulletMotorcycleModel(): THREE.Group {
  const root = new THREE.Group();

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45, metalness: 0.5 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.22, metalness: 0.65 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.8 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.14, metalness: 0.94 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x5c3317, roughness: 0.8 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0x00e5ff, roughness: 0.25, metalness: 0.45 });

  // Main tubular cradle frame
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 1.35), frameMat);
  spine.position.set(0, 0.58, 0);
  spine.castShadow = true;
  root.add(spine);

  // Single-cylinder finned thumper engine block + gearbox
  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.38), chromeMat);
  engine.position.set(0, 0.45, -0.05);
  engine.castShadow = true;
  root.add(engine);

  // Long chrome peashooter exhaust
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 1.25, 10), chromeMat);
  exhaust.rotation.x = Math.PI / 2;
  exhaust.position.set(0.18, 0.32, 0.48);
  exhaust.castShadow = true;
  root.add(exhaust);

  // Sculpted teardrop fuel tank with bevels & gold pinstripe
  const tankShape = new THREE.Shape();
  tankShape.moveTo(-0.28, 0.0);
  tankShape.quadraticCurveTo(-0.26, 0.22, 0.0, 0.24);
  tankShape.quadraticCurveTo(0.24, 0.22, 0.28, 0.04);
  tankShape.lineTo(0.24, -0.02);
  tankShape.lineTo(-0.24, -0.02);
  tankShape.closePath();

  const tankGeo = new THREE.ExtrudeGeometry(tankShape, {
    depth: 0.26,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2
  });
  tankGeo.translate(0, 0, -0.13);
  tankGeo.rotateY(-Math.PI / 2);
  const tank = new THREE.Mesh(tankGeo, tankMat);
  tank.position.set(0, 0.72, -0.22);
  tank.castShadow = true;
  root.add(tank);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.028, 0.46), goldMat);
  stripe.position.set(0, 0.83, -0.22);
  stripe.rotation.x = 0.08;
  root.add(stripe);

  // Ribbed leather saddle seat
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.56), leatherMat);
  seat.position.set(0, 0.74, 0.32);
  seat.castShadow = true;
  root.add(seat);

  // Front telescopic forks
  for (const side of [-1, 1]) {
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.78, 8), chromeMat);
    fork.position.set(side * 0.11, 0.68, -0.62);
    fork.rotation.x = -0.35;
    root.add(fork);

    // Rear twin shock springs
    const shock = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.38, 8), chromeMat);
    shock.position.set(side * 0.12, 0.52, 0.58);
    shock.rotation.x = 0.32;
    root.add(shock);
  }

  // Wide handlebars + illuminated twin-pod chrome gauges + levers + mirrors
  const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 8), chromeMat);
  handlebar.rotation.z = Math.PI / 2;
  handlebar.position.set(0, 1.0, -0.5);
  root.add(handlebar);

  const gripMat = new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.9 });
  const mirrorGlassMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.04, metalness: 0.98 });
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.14, 10), gripMat);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(side * 0.31, 1.0, -0.5);
    root.add(grip);

    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.014, 0.02), chromeMat);
    lever.position.set(side * 0.24, 0.99, -0.54);
    root.add(lever);

    // Chrome round mirrors
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 6), chromeMat);
    stalk.position.set(side * 0.24, 1.08, -0.5);
    root.add(stalk);

    const mirrorPod = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 14), chromeMat);
    mirrorPod.rotation.x = Math.PI / 2;
    mirrorPod.position.set(side * 0.27, 1.15, -0.5);
    root.add(mirrorPod);

    const mirrorGlass = new THREE.Mesh(new THREE.CircleGeometry(0.048, 14), mirrorGlassMat);
    mirrorGlass.position.set(side * 0.27, 1.15, -0.488);
    root.add(mirrorGlass);
  }

  // Illuminated Chrome Speedometer Pod
  const podTex = createGaugeTexture('BULLET 350', '#FFD34E', 'bike_pod');
  const podHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 16), chromeMat);
  podHousing.rotation.x = Math.PI / 2 - 0.55;
  podHousing.position.set(0, 1.04, -0.54);
  root.add(podHousing);

  const podFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.056, 16),
    new THREE.MeshStandardMaterial({ map: podTex, emissiveMap: podTex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.15 })
  );
  podFace.rotation.x = -0.55;
  podFace.position.set(0, 1.055, -0.518);
  root.add(podFace);

  const headlight = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 14), chromeMat);
  headlight.rotation.x = Math.PI / 2;
  headlight.position.set(0, 0.88, -0.68);
  root.add(headlight);

  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.08, 12),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d1, emissiveIntensity: 1.0 })
  );
  lens.rotation.y = Math.PI;
  lens.position.set(0, 0.88, -0.745);
  root.add(lens);

  // Mudguards
  const rearFender = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.48), tankMat);
  rearFender.position.set(0, 0.66, 0.78);
  rearFender.rotation.x = 0.28;
  root.add(rearFender);

  // Stylized Rider
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.46, 0.22), jacketMat);
  torso.position.set(0, 1.04, 0.24);
  torso.rotation.x = -0.22;
  torso.castShadow = true;
  root.add(torso);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), helmetMat);
  helmet.position.set(0, 1.36, 0.14);
  helmet.castShadow = true;
  root.add(helmet);

  return root;
}
