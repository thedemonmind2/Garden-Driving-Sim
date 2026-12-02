import * as THREE from 'three';

export function buildSwiftDzireModel(): THREE.Group {
  const root = new THREE.Group();

  const paintMat = new THREE.MeshStandardMaterial({ color: 0xdce4ee, roughness: 0.2, metalness: 0.68 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.06, metalness: 0.94 });
  const mirrorMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.04, metalness: 0.98 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x18202c, roughness: 0.65 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.12, metalness: 0.94 });
  const headlightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff8e7, emissiveIntensity: 0.85 });
  const taillightMat = new THREE.MeshStandardMaterial({ color: 0xff1e38, emissive: 0xdc2626, emissiveIntensity: 0.9 });

  // Sculpted side-profile extruded sedan body (X=length along Z after rotateY, Y=height)
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-1.95, 0.28);
  bodyShape.lineTo(1.94, 0.28);
  bodyShape.lineTo(1.96, 0.62);
  bodyShape.lineTo(1.86, 0.84);   // Trunk edge
  bodyShape.lineTo(1.22, 0.88);   // Trunk deck
  bodyShape.lineTo(0.84, 1.32);   // Rear C-pillar
  bodyShape.lineTo(-0.34, 1.34);  // Roofline
  bodyShape.lineTo(-0.88, 0.88);  // Windshield base
  bodyShape.lineTo(-1.82, 0.72);  // Sloped hood
  bodyShape.lineTo(-1.96, 0.54);  // Nose
  bodyShape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 1.48,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.06,
    bevelSegments: 2
  });
  bodyGeo.translate(0, 0, -0.74);
  bodyGeo.rotateY(-Math.PI / 2); // Align -Z forward
  const bodyMesh = new THREE.Mesh(bodyGeo, paintMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  root.add(bodyMesh);

  // Tinted greenhouse wrap (windshield, side windows, rear glass)
  const glassShape = new THREE.Shape();
  glassShape.moveTo(-0.82, 0.9);
  glassShape.lineTo(-0.32, 1.29);
  glassShape.lineTo(0.8, 1.27);
  glassShape.lineTo(1.16, 0.9);
  glassShape.closePath();

  const glassGeo = new THREE.ExtrudeGeometry(glassShape, {
    depth: 1.34,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 1
  });
  glassGeo.translate(0, 0, -0.67);
  glassGeo.rotateY(-Math.PI / 2);
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  root.add(glassMesh);

  // Sculpted wheel arch flares
  const archGeo = new THREE.TorusGeometry(0.36, 0.055, 8, 16, Math.PI);
  archGeo.rotateY(Math.PI / 2);
  for (const side of [-1, 1]) {
    for (const zPos of [-1.24, 1.24]) {
      const arch = new THREE.Mesh(archGeo, paintMat);
      arch.position.set(side * 0.8, 0.34, zPos);
      root.add(arch);
    }
  }

  // Lower skirts & bumpers
  const frontLip = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.14, 0.14), trimMat);
  frontLip.position.set(0, 0.25, -1.96);
  root.add(frontLip);

  const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.16, 0.14), trimMat);
  rearDiffuser.position.set(0, 0.27, 1.96);
  root.add(rearDiffuser);

  // Front chrome grille
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.2, 0.06), chromeMat);
  grille.position.set(0, 0.5, -2.01);
  root.add(grille);

  // Headlights, Taillights & Reflective Side Mirrors
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.13, 0.08), headlightMat);
    hl.position.set(side * 0.6, 0.6, -1.98);
    root.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.08), taillightMat);
    tl.position.set(side * 0.6, 0.68, 1.98);
    root.add(tl);

    const mirrorHousing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.14), paintMat);
    mirrorHousing.position.set(side * 0.86, 0.94, -0.58);
    root.add(mirrorHousing);

    const mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.07), mirrorMat);
    mirrorGlass.position.set(side * 0.86, 0.94, -0.505);
    root.add(mirrorGlass);
  }

  return root;
}
