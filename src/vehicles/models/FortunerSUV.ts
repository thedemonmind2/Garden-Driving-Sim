import * as THREE from 'three';

export function buildFortunerSUVModel(): THREE.Group {
  const root = new THREE.Group();

  const paintMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.26, metalness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.08, metalness: 0.9 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.75 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.9 });
  const headlightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0f2fe, emissiveIntensity: 0.85 });
  const taillightMat = new THREE.MeshStandardMaterial({ color: 0xff1e38, emissive: 0xdc2626, emissiveIntensity: 0.9 });

  // Tall SUV lower body
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.68, 4.65), paintMat);
  body.position.set(0, 0.76, 0);
  body.castShadow = true;
  root.add(body);

  // Muscular hood
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.22, 1.38), paintMat);
  hood.position.set(0, 1.12, -1.56);
  hood.rotation.x = 0.05;
  hood.castShadow = true;
  root.add(hood);

  // Full-length SUV cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.62, 2.75), glassMat);
  cabin.position.set(0, 1.38, 0.45);
  cabin.castShadow = true;
  root.add(cabin);

  // Roof + Roof rails
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.08, 2.65), paintMat);
  roof.position.set(0, 1.72, 0.48);
  roof.castShadow = true;
  root.add(roof);

  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 2.2), chromeMat);
    rail.position.set(side * 0.68, 1.79, 0.48);
    root.add(rail);

    // Side steps
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 2.2), trimMat);
    step.position.set(side * 0.94, 0.38, 0.0);
    root.add(step);

    // Side mirrors
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.16), paintMat);
    mirror.position.set(side * 0.96, 1.22, -0.75);
    root.add(mirror);

    // Headlights & Taillights
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.1), headlightMat);
    hl.position.set(side * 0.64, 0.96, -2.32);
    root.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.08), taillightMat);
    tl.position.set(side * 0.62, 1.02, 2.33);
    root.add(tl);
  }

  // Bold front grille + skid plate
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.36, 0.08), chromeMat);
  grille.position.set(0, 0.86, -2.34);
  root.add(grille);

  const skid = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.16, 0.2), chromeMat);
  skid.position.set(0, 0.45, -2.28);
  root.add(skid);

  // Rear roof spoiler
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.1, 0.28), paintMat);
  spoiler.position.set(0, 1.7, 1.88);
  root.add(spoiler);

  return root;
}
