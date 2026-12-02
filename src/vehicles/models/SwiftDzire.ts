import * as THREE from 'three';

export function buildSwiftDzireModel(): THREE.Group {
  const root = new THREE.Group();

  const paintMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.28, metalness: 0.55 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.85 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.15, metalness: 0.92 });
  const headlightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff8e7, emissiveIntensity: 0.7 });
  const taillightMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.8 });

  // Lower body shell
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.52, 3.88), paintMat);
  lowerBody.position.set(0, 0.52, 0);
  lowerBody.castShadow = true;
  root.add(lowerBody);

  // Sloped hood (-Z front)
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 1.1), paintMat);
  hood.position.set(0, 0.78, -1.32);
  hood.rotation.x = 0.08;
  hood.castShadow = true;
  root.add(hood);

  // Sedan cabin greenhouse
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.54, 1.65), glassMat);
  cabin.position.set(0, 1.04, 0.02);
  cabin.castShadow = true;
  root.add(cabin);

  // Roof panel
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.06, 1.32), paintMat);
  roof.position.set(0, 1.32, 0.08);
  roof.castShadow = true;
  root.add(roof);

  // Boot / Trunk (+Z rear)
  const trunk = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.22, 0.85), paintMat);
  trunk.position.set(0, 0.82, 1.46);
  trunk.castShadow = true;
  root.add(trunk);

  // Bumpers
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.24, 0.18), trimMat);
  frontBumper.position.set(0, 0.34, -1.94);
  root.add(frontBumper);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.24, 0.18), trimMat);
  rearBumper.position.set(0, 0.34, 1.94);
  root.add(rearBumper);

  // Front chrome grille
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.2, 0.06), chromeMat);
  grille.position.set(0, 0.54, -1.95);
  root.add(grille);

  // Headlights & Taillights
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), headlightMat);
    hl.position.set(side * 0.62, 0.62, -1.92);
    root.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.08), taillightMat);
    tl.position.set(side * 0.62, 0.66, 1.93);
    root.add(tl);

    // Side mirrors
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.14), paintMat);
    mirror.position.set(side * 0.88, 0.9, -0.58);
    root.add(mirror);
  }

  return root;
}
