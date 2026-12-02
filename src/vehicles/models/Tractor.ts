import * as THREE from 'three';
import { createGaugeTexture } from './interiorHelper';

export function buildTractorModel(): THREE.Group {
  const root = new THREE.Group();

  const blueMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.45 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75, metalness: 0.4 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.25, metalness: 0.85 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });

  // Heavy cast-iron chassis spine
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.42, 2.55), ironMat);
  chassis.position.set(0, 0.68, -0.05);
  chassis.castShadow = true;
  root.add(chassis);

  // Sculpted Swaraj-style engine hood (-Z front) with beveled nose
  const hoodShape = new THREE.Shape();
  hoodShape.moveTo(-0.76, 0.0);
  hoodShape.lineTo(0.76, 0.0);
  hoodShape.lineTo(0.76, 0.56);
  hoodShape.lineTo(-0.56, 0.6);
  hoodShape.quadraticCurveTo(-0.76, 0.58, -0.78, 0.36);
  hoodShape.closePath();

  const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, {
    depth: 0.72,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2
  });
  hoodGeo.translate(0, 0, -0.36);
  hoodGeo.rotateY(-Math.PI / 2);
  const hood = new THREE.Mesh(hoodGeo, blueMat);
  hood.position.set(0, 0.86, -0.66);
  hood.castShadow = true;
  root.add(hood);

  // White racing/farm stripe on hood
  const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.14, 1.48), whiteMat);
  hoodStripe.position.set(0, 1.24, -0.66);
  root.add(hoodStripe);

  // Front grille
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.52, 0.08), whiteMat);
  grille.position.set(0, 1.14, -1.42);
  root.add(grille);

  // Twin round headlights
  const hlMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff8dc, emissiveIntensity: 0.85 });
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.1, 12), hlMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(side * 0.46, 1.05, -1.32);
    root.add(hl);
  }

  // Tall vertical exhaust stack
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.15, 10), chromeMat);
  stack.position.set(0.32, 1.82, -0.82);
  stack.castShadow = true;
  root.add(stack);

  // Massive rear wheel fenders
  for (const side of [-1, 1]) {
    const fender = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 1.18), blueMat);
    fender.position.set(side * 0.84, 1.46, 0.96);
    fender.castShadow = true;
    root.add(fender);

    const fenderBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.14), blueMat);
    fenderBack.position.set(side * 0.84, 1.22, 1.48);
    root.add(fenderBack);
  }

  // Operator platform, seat & steering wheel
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.16, 0.44), seatMat);
  seat.position.set(0, 1.32, 0.72);
  root.add(seat);

  const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 0.1), seatMat);
  backrest.position.set(0, 1.52, 0.92);
  root.add(backrest);

  const steerCol = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.58, 8), ironMat);
  steerCol.position.set(0, 1.48, 0.16);
  steerCol.rotation.x = 0.45;
  root.add(steerCol);

  const steerWheel = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 8, 16), seatMat);
  steerWheel.position.set(0, 1.72, 0.28);
  steerWheel.rotation.x = Math.PI / 2 + 0.45;
  root.add(steerWheel);

  // Tractor Steel Dashboard Console + Illuminated Analog Panel + Hydraulic Control Levers
  const dashBox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 0.24), ironMat);
  dashBox.position.set(0, 1.52, 0.06);
  root.add(dashBox);

  const panelTex = createGaugeTexture('SWARAJ 855', '#28D7FF', 'tractor_panel');
  const panelFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.18),
    new THREE.MeshStandardMaterial({ map: panelTex, emissiveMap: panelTex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.18 })
  );
  panelFace.position.set(0, 1.56, 0.182);
  panelFace.rotation.y = Math.PI;
  root.add(panelFace);

  // Hydraulic & Gear Control Levers on right operator console
  const knobColors = [0xff465a, 0xffd34e, 0x111827];
  knobColors.forEach((col, i) => {
    const leverRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 6), chromeMat);
    leverRod.position.set(0.32, 1.38, 0.35 + i * 0.14);
    leverRod.rotation.x = -0.25;
    root.add(leverRod);

    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 10, 8),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.2 })
    );
    knob.position.set(0.32, 1.52, 0.32 + i * 0.14);
    root.add(knob);
  });

  // Rear 3-point hitch bar
  const hitch = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 0.24), ironMat);
  hitch.position.set(0, 0.56, 1.35);
  root.add(hitch);

  return root;
}
