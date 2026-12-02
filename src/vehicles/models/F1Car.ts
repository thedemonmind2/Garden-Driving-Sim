import * as THREE from 'three';
import { createGaugeTexture } from './interiorHelper';

export function buildF1CarModel(): THREE.Group {
  const root = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xbbe814, roughness: 0.18, metalness: 0.55 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x11151c,
    roughness: 0.28,
    metalness: 0.45
  });
  const redStripeMat = new THREE.MeshStandardMaterial({
    color: 0xff2a4b,
    emissive: 0x44000c,
    emissiveIntensity: 0.25,
    roughness: 0.22,
    metalness: 0.4
  });
  const mirrorMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.04, metalness: 0.98 });
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.5, metalness: 0.3 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.2, metalness: 0.4 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x020617, roughness: 0.05, metalness: 0.95 });

  // Carbon floor plank
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.06, 4.15), carbonMat);
  floor.position.set(0, 0.12, 0.05);
  floor.castShadow = true;
  root.add(floor);

  // Monocoque central tub
  const tub = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 2.3), bodyMat);
  tub.position.set(0, 0.34, -0.35);
  tub.castShadow = true;
  root.add(tub);

  // Tapered nosecone (-Z is forward)
  const noseGeo = new THREE.BoxGeometry(0.46, 0.24, 1.55);
  const nose = new THREE.Mesh(noseGeo, bodyMat);
  nose.position.set(0, 0.27, -1.95);
  nose.rotation.x = 0.09;
  nose.castShadow = true;
  root.add(nose);

  const noseTip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.55), accentMat);
  noseTip.position.set(0, 0.18, -2.62);
  noseTip.rotation.x = 0.08;
  root.add(noseTip);

  // Sculpted sidepods
  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 1.75), bodyMat);
    pod.position.set(side * 0.54, 0.32, 0.28);
    pod.castShadow = true;
    root.add(pod);

    const podStripe = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.07, 1.7), redStripeMat);
    podStripe.position.set(side * 0.54, 0.44, 0.28);
    root.add(podStripe);

    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.26, 0.08), carbonMat);
    intake.position.set(side * 0.54, 0.34, -0.6);
    root.add(intake);

    // Aerodynamic side mirrors
    const mirrorPod = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.09), bodyMat);
    mirrorPod.position.set(side * 0.48, 0.62, -0.45);
    root.add(mirrorPod);
    const mirrorFace = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.045), mirrorMat);
    mirrorFace.position.set(side * 0.48, 0.62, -0.402);
    root.add(mirrorFace);
  }

  // Engine cover & shark fin
  const engineCover = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 1.45), bodyMat);
  engineCover.position.set(0, 0.54, 0.85);
  engineCover.castShadow = true;
  root.add(engineCover);

  const airbox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.45), accentMat);
  airbox.position.set(0, 0.82, 0.22);
  root.add(airbox);

  const sharkFin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.36, 1.15), accentMat);
  sharkFin.position.set(0, 0.84, 1.02);
  root.add(sharkFin);

  // Halo + Driver Helmet
  const haloBar = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.032, 8, 16, Math.PI), carbonMat);
  haloBar.rotation.x = Math.PI / 2;
  haloBar.position.set(0, 0.68, -0.22);
  root.add(haloBar);

  const haloPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.26, 8), carbonMat);
  haloPillar.position.set(0, 0.58, -0.49);
  haloPillar.rotation.x = -0.35;
  root.add(haloPillar);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), helmetMat);
  helmet.position.set(0, 0.62, -0.14);
  root.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.14), visorMat);
  visor.position.set(0, 0.63, -0.24);
  root.add(visor);

  // F1 Carbon Cockpit Interior: Yoke Steering Wheel, Glowing OLED Telemetry & Rotary Dials
  const f1Wheel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.15, 0.03), carbonMat);
  f1Wheel.position.set(0, 0.62, -0.38);
  f1Wheel.rotation.x = -0.22;
  root.add(f1Wheel);

  const oledTex = createGaugeTexture('F1-26', '#28D7FF', 'f1_oled');
  const oledScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.16, 0.08),
    new THREE.MeshStandardMaterial({ map: oledTex, emissiveMap: oledTex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.15 })
  );
  oledScreen.position.set(0, 0.63, -0.362);
  oledScreen.rotation.x = -0.22;
  oledScreen.rotation.y = Math.PI; // Faces driver (+Z)
  root.add(oledScreen);

  const dialColors = [0x28d7ff, 0xff465a, 0xffd34e];
  dialColors.forEach((col, i) => {
    const dial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 0.015, 10),
      new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.85 })
    );
    dial.rotation.x = Math.PI / 2 - 0.22;
    dial.position.set(-0.045 + i * 0.045, 0.565, -0.365);
    root.add(dial);
  });

  const ledCockpit = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.012, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x28d7ff, emissive: 0x28d7ff, emissiveIntensity: 1.0 })
  );
  ledCockpit.position.set(0, 0.54, -0.45);
  root.add(ledCockpit);

  // Multi-element Front Wing
  const frontWingMain = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.045, 0.44), carbonMat);
  frontWingMain.position.set(0, 0.13, -2.55);
  frontWingMain.castShadow = true;
  root.add(frontWingMain);

  const frontWingFlap = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.035, 0.22), accentMat);
  frontWingFlap.position.set(0, 0.18, -2.42);
  frontWingFlap.rotation.x = -0.22;
  root.add(frontWingFlap);

  for (const side of [-1, 1]) {
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.52), bodyMat);
    endplate.position.set(side * 0.96, 0.2, -2.52);
    root.add(endplate);
  }

  // Tall Rear Wing + Rain Light
  const rearWingMain = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.05, 0.36), carbonMat);
  rearWingMain.position.set(0, 0.98, 2.08);
  rearWingMain.rotation.x = -0.15;
  rearWingMain.castShadow = true;
  root.add(rearWingMain);

  const wingCanvas = document.createElement('canvas');
  wingCanvas.width = 256;
  wingCanvas.height = 64;
  const wctx = wingCanvas.getContext('2d')!;
  wctx.fillStyle = '#11151c';
  wctx.fillRect(0, 0, 256, 64);
  wctx.fillStyle = '#bbe814';
  wctx.font = 'bold 30px sans-serif';
  wctx.textAlign = 'center';
  wctx.textBaseline = 'middle';
  wctx.fillText('GARDEN SIM', 128, 34);
  const wingTex = new THREE.CanvasTexture(wingCanvas);
  wingTex.colorSpace = THREE.SRGBColorSpace;

  const rearWingDRS = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.04, 0.2),
    new THREE.MeshStandardMaterial({ map: wingTex, roughness: 0.3, metalness: 0.4 })
  );
  rearWingDRS.position.set(0, 1.09, 2.2);
  rearWingDRS.rotation.x = -0.35;
  root.add(rearWingDRS);

  for (const side of [-1, 1]) {
    const rEnd = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.58, 0.48), bodyMat);
    rEnd.position.set(side * 0.62, 0.88, 2.1);
    root.add(rEnd);
  }

  const rainLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.14, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xff1e38, emissive: 0xff1e38, emissiveIntensity: 1.5 })
  );
  rainLight.position.set(0, 0.32, 2.22);
  root.add(rainLight);

  // Suspension wishbones
  const armMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 });
  for (const side of [-1, 1]) {
    const fArm = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.035, 0.14), armMat);
    fArm.position.set(side * 0.54, 0.3, -1.68);
    root.add(fArm);

    const rArm = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.035, 0.14), armMat);
    rArm.position.set(side * 0.54, 0.32, 1.55);
    root.add(rArm);
  }

  return root;
}
