import * as THREE from 'three';
import { createGaugeTexture } from './interiorHelper';

export function buildFortunerSUVModel(): THREE.Group {
  const root = new THREE.Group();

  const paintMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.22, metalness: 0.68 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x070b14,
    roughness: 0.06,
    metalness: 0.9,
    transparent: true,
    opacity: 0.36
  });
  const mirrorMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.04, metalness: 0.98 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.14, metalness: 0.94 });
  const headlightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0f2fe, emissiveIntensity: 0.9 });
  const taillightMat = new THREE.MeshStandardMaterial({ color: 0xff1e38, emissive: 0xdc2626, emissiveIntensity: 0.95 });

  // Sculpted side-profile SUV body with sloped hood & angled tailgate
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-2.32, 0.44);
  bodyShape.lineTo(2.3, 0.46);
  bodyShape.lineTo(2.34, 1.05);
  bodyShape.lineTo(2.05, 1.72);   // Angled rear D-pillar
  bodyShape.lineTo(-0.55, 1.74);  // Long SUV roof
  bodyShape.lineTo(-1.08, 1.18);  // Raked windshield
  bodyShape.lineTo(-2.22, 1.02);  // Muscular hood
  bodyShape.lineTo(-2.36, 0.72);  // Bold front fascia
  bodyShape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 1.62,
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.07,
    bevelSegments: 2
  });
  bodyGeo.translate(0, 0, -0.81);
  bodyGeo.rotateY(-Math.PI / 2);
  const bodyMesh = new THREE.Mesh(bodyGeo, paintMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  root.add(bodyMesh);

  // Tinted SUV greenhouse
  const glassShape = new THREE.Shape();
  glassShape.moveTo(-1.02, 1.2);
  glassShape.lineTo(-0.52, 1.67);
  glassShape.lineTo(1.94, 1.66);
  glassShape.lineTo(2.14, 1.2);
  glassShape.closePath();

  const glassGeo = new THREE.ExtrudeGeometry(glassShape, {
    depth: 1.48,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 1
  });
  glassGeo.translate(0, 0, -0.74);
  glassGeo.rotateY(-Math.PI / 2);
  root.add(new THREE.Mesh(glassGeo, glassMat));

  // Muscular wheel arch flares
  const archGeo = new THREE.TorusGeometry(0.47, 0.075, 8, 16, Math.PI);
  archGeo.rotateY(Math.PI / 2);
  for (const side of [-1, 1]) {
    for (const zPos of [-1.46, 1.44]) {
      const arch = new THREE.Mesh(archGeo, trimMat);
      arch.position.set(side * 0.88, 0.45, zPos);
      root.add(arch);
    }

    // Roof rails
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 2.3), chromeMat);
    rail.position.set(side * 0.68, 1.84, 0.55);
    root.add(rail);

    // Side steps
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 2.2), trimMat);
    step.position.set(side * 0.95, 0.38, 0);
    root.add(step);

    // Reflective Side mirrors
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.16), paintMat);
    mirror.position.set(side * 0.96, 1.24, -0.75);
    root.add(mirror);

    const mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.09), mirrorMat);
    mirrorGlass.position.set(side * 0.96, 1.24, -0.665);
    root.add(mirrorGlass);

    // Headlights & Taillights
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.13, 0.1), headlightMat);
    hl.position.set(side * 0.64, 0.94, -2.38);
    root.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.08), taillightMat);
    tl.position.set(side * 0.62, 1.05, 2.38);
    root.add(tl);
  }

  // Bold chrome grille + front skid plate
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.34, 0.08), chromeMat);
  grille.position.set(0, 0.84, -2.41);
  root.add(grille);

  const skid = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.16, 0.2), chromeMat);
  skid.position.set(0, 0.45, -2.33);
  root.add(skid);

  // Rear roof spoiler
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.1, 0.28), paintMat);
  spoiler.position.set(0, 1.76, 2.08);
  root.add(spoiler);

  // Premium Fortuner SUV Interior (Leather Seats, Metallic Trim, Optitron Cluster, Floating Screen, Warm Ambient LED)
  const suvDashMat = new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.32, metalness: 0.25 });
  const pianoMat = new THREE.MeshStandardMaterial({ color: 0x080b10, roughness: 0.08, metalness: 0.8 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x6b442a, roughness: 0.55, metalness: 0.08 });

  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.28, 0.48), suvDashMat);
  dash.position.set(0, 1.15, -0.78);
  root.add(dash);

  const silverTrim = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.035, 0.03), chromeMat);
  silverTrim.position.set(0, 1.18, -0.53);
  root.add(silverTrim);

  // Warm amber/gold ambient LED strip
  const ambientLed = new THREE.Mesh(
    new THREE.BoxGeometry(1.36, 0.015, 0.02),
    new THREE.MeshStandardMaterial({ color: 0xff9d35, emissive: 0xff9d35, emissiveIntensity: 0.9 })
  );
  ambientLed.position.set(0, 1.14, -0.535);
  root.add(ambientLed);

  // Optitron Illuminated Cluster (RHD x=0.42)
  const clusterTex = createGaugeTexture('FORTUNER 4x4', '#3478F6', 'car_cluster');
  const cluster = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.14),
    new THREE.MeshStandardMaterial({ map: clusterTex, emissiveMap: clusterTex, emissive: 0xffffff, emissiveIntensity: 0.95, roughness: 0.1 })
  );
  cluster.position.set(0.42, 1.28, -0.54);
  cluster.rotation.y = Math.PI;
  root.add(cluster);

  // Floating 9-inch SUV Infotainment Screen
  const infoBezel = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.04), pianoMat);
  infoBezel.position.set(0, 1.32, -0.56);
  root.add(infoBezel);

  const infoTex = createGaugeTexture('TOYOTA 4WD', '#28D7FF', 'infotainment');
  const infoScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.3, 0.16),
    new THREE.MeshStandardMaterial({ map: infoTex, emissiveMap: infoTex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.08 })
  );
  infoScreen.position.set(0, 1.32, -0.538);
  infoScreen.rotation.y = Math.PI;
  root.add(infoScreen);

  // 4-Spoke SUV Steering Wheel (RHD x=0.42)
  const steerRim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.024, 10, 22), pianoMat);
  steerRim.position.set(0.42, 1.26, -0.36);
  steerRim.rotation.x = -0.35;
  root.add(steerRim);

  // Center Console + Leather Front Seats
  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 1.05), pianoMat);
  consoleBox.position.set(0, 0.92, -0.15);
  root.add(consoleBox);

  for (const sx of [-0.42, 0.42]) {
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.58, 0.14), leatherMat);
    seatBack.position.set(sx, 1.24, 0.22);
    seatBack.rotation.x = 0.14;
    root.add(seatBack);
  }

  return root;
}
