import * as THREE from 'three';

export function buildMountainBicycleModel(): THREE.Group {
  const root = new THREE.Group();

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.3, metalness: 0.55 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.3 });
  const riderJersey = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.7 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });

  const tube = (len: number, r = 0.022) => new THREE.CylinderGeometry(r, r, len, 8);

  // Diamond MTB Frame
  const topTube = new THREE.Mesh(tube(0.66), frameMat);
  topTube.rotation.x = Math.PI / 2 - 0.14;
  topTube.position.set(0, 0.74, -0.05);
  topTube.castShadow = true;
  root.add(topTube);

  const downTube = new THREE.Mesh(tube(0.74), frameMat);
  downTube.rotation.x = Math.PI / 2 + 0.56;
  downTube.position.set(0, 0.56, -0.14);
  root.add(downTube);

  const seatTube = new THREE.Mesh(tube(0.56), frameMat);
  seatTube.rotation.x = 0.25;
  seatTube.position.set(0, 0.62, 0.18);
  root.add(seatTube);

  const chainStay = new THREE.Mesh(tube(0.48, 0.016), frameMat);
  chainStay.rotation.x = Math.PI / 2;
  chainStay.position.set(0, 0.36, 0.34);
  root.add(chainStay);

  // Front suspension fork
  for (const side of [-1, 1]) {
    const fork = new THREE.Mesh(tube(0.56, 0.018), darkMat);
    fork.position.set(side * 0.055, 0.56, -0.49);
    fork.rotation.x = -0.32;
    root.add(fork);
  }

  // Flat MTB handlebar
  const bar = new THREE.Mesh(tube(0.64, 0.016), darkMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 0.94, -0.38);
  root.add(bar);

  // Saddle
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.05, 0.26), darkMat);
  saddle.position.set(0, 0.91, 0.23);
  root.add(saddle);

  // Crankset + disc rotors + water bottle
  const crank = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 12), darkMat);
  crank.rotation.z = Math.PI / 2;
  crank.position.set(0, 0.35, 0.1);
  root.add(crank);

  const rotorMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.9, roughness: 0.2 });
  for (const zPos of [-0.58, 0.58]) {
    const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.015, 14), rotorMat);
    rotor.rotation.z = Math.PI / 2;
    rotor.position.set(-0.045, 0.35, zPos);
    root.add(rotor);
  }

  const bottle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, 0.18, 10),
    new THREE.MeshStandardMaterial({ color: 0x28d7ff, roughness: 0.35 })
  );
  bottle.position.set(0, 0.57, -0.08);
  bottle.rotation.x = 0.55;
  root.add(bottle);

  // Cyclist figure
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.44, 0.18), riderJersey);
  torso.position.set(0, 1.16, 0.12);
  torso.rotation.x = -0.45;
  torso.castShadow = true;
  root.add(torso);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), helmetMat);
  helmet.position.set(0, 1.44, -0.02);
  helmet.castShadow = true;
  root.add(helmet);

  return root;
}
