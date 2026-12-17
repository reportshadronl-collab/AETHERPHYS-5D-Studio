import * as THREE from 'three';
import { createCargoContainerPbr, createFabricPbr, createSoftGlowTexture } from './PbrTextureLibrary';

export interface PedestrianRig {
  group: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftThigh: THREE.Group;
  leftShin: THREE.Group;
  rightThigh: THREE.Group;
  rightShin: THREE.Group;
  leftUpperArm: THREE.Group;
  leftForearm: THREE.Group;
  rightUpperArm: THREE.Group;
  rightForearm: THREE.Group;
  dispose: () => void;
}

export interface PilotAircraftRig {
  group: THREE.Group;
  propeller: THREE.Group;
  leftTrailAnchor: THREE.Object3D;
  rightTrailAnchor: THREE.Object3D;
}

export interface DetailedCarGeometries {
  bodyGeo: THREE.BufferGeometry;
  glassGeo: THREE.BufferGeometry;
  wheelGeo: THREE.BufferGeometry;
  dispose: () => void;
}

function createAirlinerWindowStripTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#fde68a';
  for (let x = 28; x < 224; x += 10) {
    ctx.fillRect(x, 26, 5, 10);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCommercialAirliner(scale = 1): THREE.Group {
  const root = new THREE.Group();

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xf1f5f9,
    roughness: 0.24,
    metalness: 0.3,
    clearcoat: 0.85,
    clearcoatRoughness: 0.15,
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.34,
    metalness: 0.62,
  });
  const liveryMat = new THREE.MeshPhysicalMaterial({
    color: 0x0369a1,
    roughness: 0.28,
    metalness: 0.3,
    clearcoat: 0.9,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 1.0,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.4,
    metalness: 0.85,
  });

  // 1. Sculpted Aerodynamic Fuselage (LatheGeometry along Y, rotated onto +Z)
  const lathePts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 2.0),
    new THREE.Vector2(0.14, 1.88),
    new THREE.Vector2(0.28, 1.58),
    new THREE.Vector2(0.36, 1.15),
    new THREE.Vector2(0.37, 0.2),
    new THREE.Vector2(0.35, -0.85),
    new THREE.Vector2(0.24, -1.55),
    new THREE.Vector2(0.09, -2.05),
    new THREE.Vector2(0.0, -2.12),
  ];
  const fuselageGeo = new THREE.LatheGeometry(lathePts, 18);
  fuselageGeo.rotateX(Math.PI / 2);
  const fuselage = new THREE.Mesh(fuselageGeo, bodyMat);
  fuselage.castShadow = true;
  root.add(fuselage);

  // Illuminated cabin window belt
  const winTex = createAirlinerWindowStripTexture();
  const winBeltMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: 0xffdca8,
    emissiveMap: winTex,
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });
  const winBelt = new THREE.Mesh(new THREE.CylinderGeometry(0.373, 0.373, 2.1, 18, 1, true), winBeltMat);
  winBelt.rotation.x = Math.PI / 2;
  winBelt.position.z = 0.15;
  root.add(winBelt);

  // Cockpit curved wraparound windshield
  const cockpitVisor = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 14, 10, 0, Math.PI, 0, Math.PI * 0.45),
    glassMat
  );
  cockpitVisor.rotation.x = -Math.PI * 0.32;
  cockpitVisor.scale.set(1.05, 0.72, 1.15);
  cockpitVisor.position.set(0, 0.16, 1.38);
  root.add(cockpitVisor);

  // 2. Beveled Swept Wings + Upturned Winglets
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0.25, 0.55);
  wingShape.lineTo(2.15, -0.58);
  wingShape.lineTo(2.15, -0.82);
  wingShape.lineTo(0.25, -0.24);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  wingGeo.rotateX(Math.PI / 2);

  const rightWing = new THREE.Mesh(wingGeo, wingMat);
  rightWing.position.set(0, -0.06, 0.15);
  rightWing.castShadow = true;
  root.add(rightWing);

  const leftWing = rightWing.clone();
  leftWing.scale.x = -1;
  root.add(leftWing);

  // Winglets
  const wingletShape = new THREE.Shape();
  wingletShape.moveTo(0, 0);
  wingletShape.lineTo(0.28, 0.34);
  wingletShape.lineTo(0.1, 0.34);
  wingletShape.lineTo(-0.18, 0);
  wingletShape.closePath();
  const wingletGeo = new THREE.ExtrudeGeometry(wingletShape, { depth: 0.03, bevelEnabled: false });
  wingletGeo.rotateY(Math.PI / 2);

  const rWinglet = new THREE.Mesh(wingletGeo, liveryMat);
  rWinglet.position.set(2.13, -0.05, -0.58);
  root.add(rWinglet);
  const lWinglet = rWinglet.clone();
  lWinglet.position.x = -2.16;
  root.add(lWinglet);

  // 3. Swept Vertical Tail Fin & Horizontal Stabilizers
  const tailShape = new THREE.Shape();
  tailShape.moveTo(-0.2, 0);
  tailShape.lineTo(-1.05, 0.92);
  tailShape.lineTo(-0.72, 0.92);
  tailShape.lineTo(0.35, 0);
  tailShape.closePath();
  const tailGeo = new THREE.ExtrudeGeometry(tailShape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  tailGeo.rotateY(Math.PI / 2);
  const tailFin = new THREE.Mesh(tailGeo, liveryMat);
  tailFin.position.set(-0.025, 0.18, -1.65);
  tailFin.castShadow = true;
  root.add(tailFin);

  const hStabShape = new THREE.Shape();
  hStabShape.moveTo(0.1, 0.25);
  hStabShape.lineTo(0.95, -0.25);
  hStabShape.lineTo(0.95, -0.4);
  hStabShape.lineTo(0.1, -0.15);
  hStabShape.closePath();
  const hStabGeo = new THREE.ExtrudeGeometry(hStabShape, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01 });
  hStabGeo.rotateX(Math.PI / 2);
  const rHStab = new THREE.Mesh(hStabGeo, wingMat);
  rHStab.position.set(0, 0.08, -1.7);
  root.add(rHStab);
  const lHStab = rHStab.clone();
  lHStab.scale.x = -1;
  root.add(lHStab);

  // 4. Sculpted Underwing Turbofan Nacelles
  const nacellePts: THREE.Vector2[] = [
    new THREE.Vector2(0.13, 0.34),
    new THREE.Vector2(0.18, 0.26),
    new THREE.Vector2(0.19, -0.15),
    new THREE.Vector2(0.14, -0.36),
  ];
  const nacelleGeo = new THREE.LatheGeometry(nacellePts, 14);
  nacelleGeo.rotateX(Math.PI / 2);

  for (const side of [-1, 1]) {
    const engGroup = new THREE.Group();
    engGroup.position.set(side * 0.85, -0.22, 0.22);
    const cowl = new THREE.Mesh(nacelleGeo, bodyMat);
    const intake = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.08, 12), darkMetalMat);
    intake.rotation.x = Math.PI / 2;
    intake.position.z = 0.28;
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.42), wingMat);
    pylon.position.set(0, 0.14, -0.02);
    engGroup.add(cowl, intake, pylon);
    root.add(engGroup);
  }

  // 5. Navigation Lights (Port Red, Starboard Green, Tail White)
  const navGeo = new THREE.SphereGeometry(0.055, 8, 8);
  const portLight = new THREE.Mesh(
    navGeo,
    new THREE.MeshBasicMaterial({ color: 0xff3b30 })
  );
  portLight.position.set(-2.15, -0.02, -0.68);
  const stbdLight = new THREE.Mesh(
    navGeo,
    new THREE.MeshBasicMaterial({ color: 0x34c759 })
  );
  stbdLight.position.set(2.15, -0.02, -0.68);
  const tailStrobe = new THREE.Mesh(
    navGeo,
    new THREE.MeshBasicMaterial({ color: 0xfff8e7 })
  );
  tailStrobe.position.set(0, 1.12, -2.02);
  root.add(portLight, stbdLight, tailStrobe);

  root.scale.setScalar(scale);
  return root;
}

export function createPilotAircraft(): PilotAircraftRig {
  const group = new THREE.Group();

  const hullMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.25,
    metalness: 0.2,
    clearcoat: 0.88,
    clearcoatRoughness: 0.12,
  });
  const trimMat = new THREE.MeshPhysicalMaterial({
    color: 0xea580c,
    roughness: 0.28,
    metalness: 0.25,
    clearcoat: 0.85,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.3,
    metalness: 0.86,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.9,
    metalness: 0.05,
  });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    roughness: 0.06,
    metalness: 0.08,
    transparent: true,
    opacity: 0.58,
    clearcoat: 1.0,
  });

  // 1. Sculpted Lathe Touring Fuselage
  const fusePts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 1.85),
    new THREE.Vector2(0.32, 1.72),
    new THREE.Vector2(0.46, 1.15),
    new THREE.Vector2(0.48, 0.25),
    new THREE.Vector2(0.36, -0.65),
    new THREE.Vector2(0.18, -1.55),
    new THREE.Vector2(0.06, -1.9),
    new THREE.Vector2(0.0, -1.95),
  ];
  const fuseGeo = new THREE.LatheGeometry(fusePts, 18);
  fuseGeo.rotateX(Math.PI / 2);
  const fuselage = new THREE.Mesh(fuseGeo, hullMat);
  fuselage.castShadow = true;
  group.add(fuselage);

  // Orange cowling nose band
  const cowlRing = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.45, 16), trimMat);
  cowlRing.rotation.x = Math.PI / 2;
  cowlRing.position.z = 1.48;
  group.add(cowlRing);

  // 2. Glass Canopy Greenhouse
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), canopyMat);
  canopy.scale.set(0.88, 0.78, 1.75);
  canopy.position.set(0, 0.35, 0.25);
  group.add(canopy);

  // 3. Beveled High Airfoil Wing + Struts
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0.55);
  wingShape.lineTo(3.1, 0.38);
  wingShape.lineTo(3.1, -0.45);
  wingShape.lineTo(0, -0.52);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  wingGeo.rotateX(Math.PI / 2);
  const rightWing = new THREE.Mesh(wingGeo, hullMat);
  rightWing.position.set(0, 0.52, 0.2);
  rightWing.castShadow = true;
  group.add(rightWing);
  const leftWing = rightWing.clone();
  leftWing.scale.x = -1;
  group.add(leftWing);

  // Wingtip fairings + struts
  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.72, 4, 8), trimMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(side * 3.12, 0.48, 0.16);
    group.add(tip);

    const strutCurve = new THREE.LineCurve3(
      new THREE.Vector3(side * 0.42, -0.22, 0.25),
      new THREE.Vector3(side * 1.75, 0.46, 0.22)
    );
    const strut = new THREE.Mesh(new THREE.TubeGeometry(strutCurve, 4, 0.035, 8, false), metalMat);
    group.add(strut);
  }

  // 4. Sculpted Empennage (Vertical Fin + Horizontal Stabilizer)
  const vTailShape = new THREE.Shape();
  vTailShape.moveTo(-0.15, 0);
  vTailShape.lineTo(-0.78, 0.92);
  vTailShape.lineTo(-0.42, 0.92);
  vTailShape.lineTo(0.32, 0);
  vTailShape.closePath();
  const vTailGeo = new THREE.ExtrudeGeometry(vTailShape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012 });
  vTailGeo.rotateY(Math.PI / 2);
  const vTail = new THREE.Mesh(vTailGeo, trimMat);
  vTail.position.set(-0.025, 0.08, -1.62);
  vTail.castShadow = true;
  group.add(vTail);

  const hStab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.055, 0.44), hullMat);
  hStab.position.set(0, 0.12, -1.65);
  group.add(hStab);

  // 5. Landing Gear Struts & Torus Tires
  for (const side of [-1, 1]) {
    const gearStrut = new THREE.LineCurve3(
      new THREE.Vector3(side * 0.28, -0.3, 0.45),
      new THREE.Vector3(side * 0.65, -0.72, 0.45)
    );
    group.add(new THREE.Mesh(new THREE.TubeGeometry(gearStrut, 4, 0.04, 8, false), metalMat));

    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.065, 8, 16), tireMat);
    tire.rotation.y = Math.PI / 2;
    tire.position.set(side * 0.66, -0.74, 0.45);
    group.add(tire);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10), metalMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(side * 0.66, -0.74, 0.45);
    group.add(hub);

    // Amphibious Seaplane Pontoon Float (water-bomber firefighting scoop)
    const pontoonPts: THREE.Vector2[] = [
      new THREE.Vector2(0.0, 1.35),
      new THREE.Vector2(0.11, 1.1),
      new THREE.Vector2(0.15, 0.45),
      new THREE.Vector2(0.14, -0.65),
      new THREE.Vector2(0.07, -1.25),
      new THREE.Vector2(0.0, -1.35),
    ];
    const pontoonGeo = new THREE.LatheGeometry(pontoonPts, 12);
    pontoonGeo.rotateX(Math.PI / 2);
    const pontoon = new THREE.Mesh(pontoonGeo, hullMat);
    pontoon.position.set(side * 0.68, -0.78, 0.15);
    pontoon.castShadow = true;
    group.add(pontoon);

    const pontoonStripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, 1.6), trimMat);
    pontoonStripe.position.set(side * 0.81, -0.74, 0.12);
    group.add(pontoonStripe);
  }

  // Belly Firefighting Water Tank
  const tankGeo = new THREE.CapsuleGeometry(0.22, 0.9, 6, 10);
  tankGeo.rotateX(Math.PI / 2);
  const tank = new THREE.Mesh(tankGeo, trimMat);
  tank.position.set(0, -0.45, 0.15);
  group.add(tank);

  // 6. 3-Blade Propeller & Spinner
  const propeller = new THREE.Group();
  propeller.position.set(0, 0, 1.9);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 14), metalMat);
  spinner.rotation.x = Math.PI / 2;
  propeller.add(spinner);

  const bladeGeo = new THREE.BoxGeometry(0.11, 0.82, 0.025);
  bladeGeo.translate(0, 0.41, 0);
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(bladeGeo, metalMat);
    b.rotation.z = (i * Math.PI * 2) / 3;
    b.rotation.y = 0.22;
    propeller.add(b);
  }
  group.add(propeller);

  // Nav lights
  const port = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
  port.position.set(-3.14, 0.48, 0.16);
  const stbd = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshBasicMaterial({ color: 0x34c759 }));
  stbd.position.set(3.14, 0.48, 0.16);
  group.add(port, stbd);

  const leftTrailAnchor = new THREE.Object3D();
  leftTrailAnchor.position.set(-3.12, 0.48, -0.3);
  group.add(leftTrailAnchor);

  const rightTrailAnchor = new THREE.Object3D();
  rightTrailAnchor.position.set(3.12, 0.48, -0.3);
  group.add(rightTrailAnchor);

  return { group, propeller, leftTrailAnchor, rightTrailAnchor };
}

export function createOceanVessel(scale = 1, maxAnisotropy = 4): THREE.Group {
  const root = new THREE.Group();

  const hullMat = new THREE.MeshPhysicalMaterial({
    color: 0x162436,
    roughness: 0.42,
    metalness: 0.45,
    clearcoat: 0.4,
  });
  const bootTopMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    roughness: 0.55,
    metalness: 0.15,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.78,
    metalness: 0.18,
  });
  const cabinMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.28,
    metalness: 0.18,
    clearcoat: 0.65,
  });
  const bridgeGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.65,
    roughness: 0.1,
    clearcoat: 1.0,
  });

  // 1. Sculpted Ship Hull Planform (ExtrudeGeometry)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, 2.55); // Bow tip
  hullShape.quadraticCurveTo(0.68, 1.5, 0.68, -0.2);
  hullShape.lineTo(0.64, -2.1);
  hullShape.lineTo(-0.64, -2.1);
  hullShape.lineTo(-0.68, -0.2);
  hullShape.quadraticCurveTo(-0.68, 1.5, 0, 2.55);

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.52,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  hullGeo.rotateX(Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.y = 0.56;
  hull.castShadow = true;
  root.add(hull);

  // Red waterline boot-topping
  const boot = new THREE.Mesh(hullGeo, bootTopMat);
  boot.scale.set(1.015, 0.28, 1.005);
  boot.position.y = 0.16;
  root.add(boot);

  // Steel main deck
  const deck = new THREE.Mesh(hullGeo, deckMat);
  deck.scale.set(0.92, 0.14, 0.94);
  deck.position.y = 0.66;
  root.add(deck);

  // 2. Corrugated Shipping Containers
  const containerPbr = createCargoContainerPbr(maxAnisotropy);
  const containerColors = [0x0369a1, 0xc2410c, 0x15803d, 0xb45309, 0x334155];
  const contGeo = new THREE.BoxGeometry(0.38, 0.24, 0.72);
  for (let row = 0; row < 3; row++) {
    for (let col = -1; col <= 1; col++) {
      const tiers = row === 1 ? 2 : 1;
      for (let t = 0; t < tiers; t++) {
        const cMat = new THREE.MeshStandardMaterial({
          color: containerColors[(row * 3 + col + t + 5) % containerColors.length],
          map: containerPbr.map,
          normalMap: containerPbr.normalMap,
          roughnessMap: containerPbr.roughnessMap,
          roughness: 0.65,
          metalness: 0.45,
        });
        const cont = new THREE.Mesh(contGeo, cMat);
        cont.position.set(col * 0.41, 0.74 + t * 0.25, 1.15 - row * 0.8);
        cont.castShadow = true;
        root.add(cont);
      }
    }
  }

  // 3. Terraced Bridge Superstructure & Radar Mast
  const superBase = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.56, 0.92), cabinMat);
  superBase.position.set(0, 0.88, -1.25);
  superBase.castShadow = true;
  root.add(superBase);

  const bridgeWing = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.22, 0.45), cabinMat);
  bridgeWing.position.set(0, 1.24, -1.12);
  root.add(bridgeWing);

  const bridgeGlass = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 0.36), bridgeGlassMat);
  bridgeGlass.position.set(0, 1.25, -1.04);
  root.add(bridgeGlass);

  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.55, 12), bootTopMat);
  funnel.position.set(0, 1.38, -1.56);
  root.add(funnel);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.75, 8), cabinMat);
  mast.position.set(0, 1.65, -1.18);
  root.add(mast);

  // 4. Foam Wake V-Trail
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const wakeShape = new THREE.Shape();
  wakeShape.moveTo(0, 2.1);
  wakeShape.lineTo(1.25, -3.6);
  wakeShape.lineTo(0.45, -3.6);
  wakeShape.lineTo(0, 0.8);
  wakeShape.lineTo(-0.45, -3.6);
  wakeShape.lineTo(-1.25, -3.6);
  wakeShape.closePath();
  const wakeGeo = new THREE.ShapeGeometry(wakeShape);
  wakeGeo.rotateX(-Math.PI / 2);
  const wake = new THREE.Mesh(wakeGeo, wakeMat);
  wake.position.y = 0.08;
  root.add(wake);

  root.scale.setScalar(scale);
  return root;
}

export interface RescueHelicopterRig {
  group: THREE.Group;
  mainRotor: THREE.Group;
  tailRotor: THREE.Group;
}

export function createExecutiveJet(scale = 1): THREE.Group {
  const root = new THREE.Group();
  const hullMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.18,
    metalness: 0.35,
    clearcoat: 0.95,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    roughness: 0.25,
    metalness: 0.45,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.06,
    clearcoat: 1.0,
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3, metalness: 0.85 });

  const pts = [
    new THREE.Vector2(0, 1.85),
    new THREE.Vector2(0.14, 1.55),
    new THREE.Vector2(0.24, 1.05),
    new THREE.Vector2(0.25, -0.55),
    new THREE.Vector2(0.16, -1.35),
    new THREE.Vector2(0.05, -1.78),
    new THREE.Vector2(0, -1.85),
  ];
  const fuseGeo = new THREE.LatheGeometry(pts, 16);
  fuseGeo.rotateX(Math.PI / 2);
  root.add(new THREE.Mesh(fuseGeo, hullMat));

  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10, 0, Math.PI, 0, Math.PI * 0.5), glassMat);
  visor.rotation.x = -Math.PI * 0.35;
  visor.scale.set(1.0, 0.7, 1.3);
  visor.position.set(0, 0.12, 1.18);
  root.add(visor);

  const wingShape = new THREE.Shape();
  wingShape.moveTo(0.15, 0.3);
  wingShape.lineTo(1.65, -0.7);
  wingShape.lineTo(1.65, -0.88);
  wingShape.lineTo(0.15, -0.25);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01 });
  wingGeo.rotateX(Math.PI / 2);
  const rWing = new THREE.Mesh(wingGeo, hullMat);
  rWing.position.set(0, -0.04, 0.1);
  const lWing = rWing.clone();
  lWing.scale.x = -1;
  root.add(rWing, lWing);

  // T-tail vertical + high horizontal stabilizer
  const vTail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.78, 0.58), stripeMat);
  vTail.position.set(0, 0.42, -1.42);
  vTail.rotation.x = -0.32;
  const hTail = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.04, 0.28), hullMat);
  hTail.position.set(0, 0.82, -1.56);
  root.add(vTail, hTail);

  // Twin rear fuselage turbofans
  const engGeo = new THREE.CylinderGeometry(0.11, 0.12, 0.52, 12);
  engGeo.rotateX(Math.PI / 2);
  for (const side of [-1, 1]) {
    const eng = new THREE.Mesh(engGeo, metalMat);
    eng.position.set(side * 0.32, 0.06, -0.95);
    root.add(eng);
  }

  root.scale.setScalar(scale);
  return root;
}

export function createRescueHelicopter(scale = 1): RescueHelicopterRig {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xf97316,
    roughness: 0.26,
    metalness: 0.25,
    clearcoat: 0.85,
  });
  const whiteMat = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.25, clearcoat: 0.8 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.06,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.82,
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.85 });

  // Cabin bubble pod
  const cabin = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), bodyMat);
  cabin.scale.set(0.88, 0.85, 1.55);
  cabin.position.set(0, 0.55, 0.2);
  group.add(cabin);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.22, 1.05), whiteMat);
  stripe.position.set(0, 0.55, 0.08);
  group.add(stripe);

  const noseGlass = new THREE.Mesh(new THREE.SphereGeometry(0.56, 14, 10), glassMat);
  noseGlass.scale.set(0.84, 0.72, 1.0);
  noseGlass.position.set(0, 0.62, 0.58);
  group.add(noseGlass);

  // Tail boom & vertical fin
  const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 2.0, 10), bodyMat);
  tailBoom.rotation.x = Math.PI / 2;
  tailBoom.position.set(0, 0.62, -1.35);
  group.add(tailBoom);

  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.36), whiteMat);
  tailFin.position.set(0, 0.85, -2.25);
  tailFin.rotation.x = -0.25;
  group.add(tailFin);

  // Landing skids
  const skidGeo = new THREE.CylinderGeometry(0.035, 0.035, 1.9, 8);
  skidGeo.rotateX(Math.PI / 2);
  const strutGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.48, 8);
  for (const side of [-1, 1]) {
    const skid = new THREE.Mesh(skidGeo, metalMat);
    skid.position.set(side * 0.48, 0.04, 0.15);
    group.add(skid);
    for (const sz of [-0.3, 0.55]) {
      const st = new THREE.Mesh(strutGeo, metalMat);
      st.position.set(side * 0.42, 0.26, sz);
      st.rotation.z = side * -0.25;
      group.add(st);
    }
  }

  // Main 4-blade rotor
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 1.24, 0.1);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.22, 10), metalMat);
  mainRotor.add(hub);
  const bladeGeo = new THREE.BoxGeometry(0.11, 0.025, 2.25);
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Mesh(bladeGeo, metalMat);
    b.rotation.y = (i * Math.PI) / 2;
    b.position.set(Math.sin(b.rotation.y) * 1.12, 0.06, Math.cos(b.rotation.y) * 1.12);
    mainRotor.add(b);
  }
  group.add(mainRotor);

  // Tail rotor
  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.12, 0.88, -2.28);
  const tb = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.56, 0.07), whiteMat);
  const tb2 = tb.clone();
  tb2.rotation.x = Math.PI / 2;
  tailRotor.add(tb, tb2);
  group.add(tailRotor);

  // Searchlight pod
  const spot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
  spot.position.set(0, 0.15, 0.92);
  group.add(spot);

  group.scale.setScalar(scale);
  return { group, mainRotor, tailRotor };
}

export function createCruiseShip(scale = 1): THREE.Group {
  const root = new THREE.Group();
  const hullMat = new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.35, clearcoat: 0.6 });
  const superMat = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.24, clearcoat: 0.8 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.65,
    roughness: 0.1,
    clearcoat: 1.0,
  });
  const funnelMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.25 });
  const poolMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });

  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, 2.75);
  hullShape.quadraticCurveTo(0.66, 1.5, 0.64, -0.3);
  hullShape.lineTo(0.58, -2.35);
  hullShape.lineTo(-0.58, -2.35);
  hullShape.lineTo(-0.64, -0.3);
  hullShape.quadraticCurveTo(-0.66, 1.5, 0, 2.75);

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.48, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05 });
  hullGeo.rotateX(Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.y = 0.5;
  root.add(hull);

  // Multi-deck terraced passenger superstructure
  const decks = [
    { w: 1.08, h: 0.38, l: 3.6, y: 0.72, z: -0.22 },
    { w: 0.96, h: 0.34, l: 3.1, y: 1.06, z: -0.25 },
    { w: 0.84, h: 0.3, l: 2.5, y: 1.36, z: -0.28 },
  ];
  for (const d of decks) {
    const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(d.w, d.h, d.l), superMat);
    deckMesh.position.set(0, d.y, d.z);
    root.add(deckMesh);

    const glassBand = new THREE.Mesh(new THREE.BoxGeometry(d.w + 0.03, 0.11, d.l - 0.15), glassMat);
    glassBand.position.set(0, d.y + 0.05, d.z);
    root.add(glassBand);
  }

  // Sun deck pool + twin panoramic funnels
  const pool = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.72), poolMat);
  pool.position.set(0, 1.53, 0.35);
  root.add(pool);

  for (const fz of [-0.75, -1.25]) {
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.5, 12), funnelMat);
    funnel.position.set(0, 1.72, fz);
    root.add(funnel);
  }

  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.8).rotateX(-Math.PI / 2), wakeMat);
  wake.position.set(0, 0.08, -3.5);
  root.add(wake);

  root.scale.setScalar(scale);
  return root;
}

export function createCommuterTrain(variant: 'urban' | 'regional' | 'high_speed' = 'urban'): THREE.Group {
  const train = new THREE.Group();

  const bodyColor = variant === 'high_speed' ? 0xf8fafc : variant === 'regional' ? 0xdbeafe : 0xe2e8f0;
  const trimColor = variant === 'high_speed' ? 0xf59e0b : variant === 'regional' ? 0x059669 : 0x0284c7;

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: bodyColor,
    roughness: 0.2,
    metalness: 0.62,
    clearcoat: 0.92,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: trimColor,
    roughness: 0.3,
    metalness: 0.35,
  });
  const bogieMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
    metalness: 0.8,
  });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: variant === 'high_speed' ? 0x93c5fd : 0xfbbf24,
    emissiveIntensity: 1.35,
    roughness: 0.18,
  });

  // Aerodynamic carriage cross-section (beveled top shoulder)
  const carProfile = new THREE.Shape();
  carProfile.moveTo(-0.78, 0);
  carProfile.lineTo(0.78, 0);
  carProfile.lineTo(0.78, 1.05);
  carProfile.quadraticCurveTo(0.74, 1.38, 0.45, 1.42);
  carProfile.lineTo(-0.45, 1.42);
  carProfile.quadraticCurveTo(-0.74, 1.38, -0.78, 1.05);
  carProfile.closePath();

  const carGeo = new THREE.ExtrudeGeometry(carProfile, {
    depth: 4.1,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  carGeo.translate(0, 0.28, -2.05);

  const carOffsets = variant === 'high_speed' ? [-6.7, -2.2, 2.2, 6.7] : [-4.5, 0, 4.5];
  for (let i = 0; i < carOffsets.length; i++) {
    const car = new THREE.Group();
    car.position.z = carOffsets[i];

    const shell = new THREE.Mesh(carGeo, bodyMat);
    shell.castShadow = true;
    car.add(shell);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.22, 4.12), trimMat);
    stripe.position.y = 0.62;
    car.add(stripe);

    const windows = new THREE.Mesh(new THREE.BoxGeometry(1.61, 0.44, 3.55), winMat);
    windows.position.y = 1.06;
    car.add(windows);

    // Wheel bogies
    for (const wz of [-1.35, 1.35]) {
      const bogie = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.26, 0.9), bogieMat);
      bogie.position.set(0, 0.16, wz);
      car.add(bogie);
    }

    // Pantograph on middle car
    if (i === 1) {
      const pantoCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.3, 1.72, -0.35),
        new THREE.Vector3(0, 2.15, 0),
        new THREE.Vector3(0.3, 1.72, 0.35),
      ]);
      car.add(new THREE.Mesh(new THREE.TubeGeometry(pantoCurve, 8, 0.03, 6, false), bogieMat));
    }

    train.add(car);
  }

  const endZ = variant === 'high_speed' ? 8.85 : 6.62;
  if (variant === 'high_speed') {
    const nosePts = [
      new THREE.Vector2(0.0, 2.2),
      new THREE.Vector2(0.35, 1.35),
      new THREE.Vector2(0.7, 0.45),
      new THREE.Vector2(0.76, 0.0),
    ];
    const noseGeo = new THREE.LatheGeometry(nosePts, 14);
    noseGeo.rotateX(Math.PI / 2);
    const frontNose = new THREE.Mesh(noseGeo, bodyMat);
    frontNose.scale.set(1.0, 0.9, 1.0);
    frontNose.position.set(0, 0.85, 8.75);
    const rearNose = frontNose.clone();
    rearNose.rotation.y = Math.PI;
    rearNose.position.z = -8.75;
    train.add(frontNose, rearNose);
  }

  // Bright front headlights & red taillights
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  for (const sx of [-0.46, 0.46]) {
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), headMat);
    hl.position.set(sx, 0.62, endZ + (variant === 'high_speed' ? 1.15 : 0));
    const tl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), tailMat);
    tl.position.set(sx, 0.62, -(endZ + (variant === 'high_speed' ? 1.15 : 0)));
    train.add(hl, tl);
  }

  return train;
}

export function createDetailedCarGeometries(): DetailedCarGeometries {
  // Sculpted sedan/coupe side profile extruded across car width
  const sideProfile = new THREE.Shape();
  sideProfile.moveTo(-1.82, 0.22);
  sideProfile.lineTo(1.82, 0.22);
  sideProfile.lineTo(1.88, 0.56); // Front bumper
  sideProfile.lineTo(1.22, 0.72); // Hood
  sideProfile.lineTo(0.55, 1.18); // Windshield A-pillar
  sideProfile.lineTo(-0.72, 1.18); // Roofline
  sideProfile.lineTo(-1.42, 0.76); // Fastback rear glass
  sideProfile.lineTo(-1.85, 0.62); // Trunk lip
  sideProfile.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(sideProfile, {
    depth: 1.56,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  // Extrude was along +Z (car width) and X was length; rotate so +Z is forward!
  bodyGeo.translate(0, 0, -0.78);
  bodyGeo.rotateY(-Math.PI / 2);
  bodyGeo.computeVertexNormals();

  // Greenhouse tinted glass wrap
  const glassProfile = new THREE.Shape();
  glassProfile.moveTo(1.08, 0.75);
  glassProfile.lineTo(0.52, 1.14);
  glassProfile.lineTo(-0.68, 1.14);
  glassProfile.lineTo(-1.32, 0.75);
  glassProfile.closePath();

  const glassGeo = new THREE.ExtrudeGeometry(glassProfile, {
    depth: 1.44,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 1,
  });
  glassGeo.translate(0, 0, -0.72);
  glassGeo.rotateY(-Math.PI / 2);
  glassGeo.computeVertexNormals();

  // Sculpted wheel (tire + rim) rotated onto X axle
  const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.2, 14);
  wheelGeo.rotateZ(Math.PI / 2);

  return {
    bodyGeo,
    glassGeo,
    wheelGeo,
    dispose: () => {
      bodyGeo.dispose();
      glassGeo.dispose();
      wheelGeo.dispose();
    },
  };
}

export function createPedestrianCharacter(maxAnisotropy = 4): PedestrianRig {
  const group = new THREE.Group();

  const jacketPbr = createFabricPbr(0x1f5673, maxAnisotropy);
  const pantsPbr = createFabricPbr(0x232f42, maxAnisotropy);
  const packPbr = createFabricPbr(0xa15c2b, maxAnisotropy);

  const jacketMat = new THREE.MeshStandardMaterial({
    map: jacketPbr.map,
    normalMap: jacketPbr.normalMap,
    roughnessMap: jacketPbr.roughnessMap,
    roughness: 0.82,
    metalness: 0.04,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    map: pantsPbr.map,
    normalMap: pantsPbr.normalMap,
    roughnessMap: pantsPbr.roughnessMap,
    roughness: 0.88,
    metalness: 0.02,
  });
  const packMat = new THREE.MeshStandardMaterial({
    map: packPbr.map,
    normalMap: packPbr.normalMap,
    roughnessMap: packPbr.roughnessMap,
    roughness: 0.8,
    metalness: 0.05,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xdca583,
    roughness: 0.58,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x241914,
    roughness: 0.72,
    metalness: 0.05,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x3b2618,
    roughness: 0.55,
    metalness: 0.15,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.25,
    metalness: 0.9,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.15 });

  // Hips root at y = 0.92 (total character ~1.78m standing cleanly on y=0)
  const hips = new THREE.Group();
  hips.position.y = 0.92;
  group.add(hips);

  const pelvisMesh = new THREE.Mesh(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, -0.08),
        new THREE.Vector2(0.16, -0.05),
        new THREE.Vector2(0.18, 0.06),
        new THREE.Vector2(0.15, 0.12),
      ],
      14
    ),
    pantsMat
  );
  pelvisMesh.scale.set(1.12, 1.0, 0.82);
  pelvisMesh.castShadow = true;
  hips.add(pelvisMesh);

  // Leather belt with metallic buckle
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.17, 0.055, 14), leatherMat);
  belt.scale.set(1.1, 1, 0.82);
  belt.position.y = 0.09;
  hips.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.03), metalMat);
  buckle.position.set(0, 0.09, 0.14);
  hips.add(buckle);

  // Articulated Torso (Lathe chest/waist taper)
  const torso = new THREE.Group();
  torso.position.y = 0.1;
  hips.add(torso);

  const torsoGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.155, 0.02),
      new THREE.Vector2(0.148, 0.16),
      new THREE.Vector2(0.205, 0.36),
      new THREE.Vector2(0.215, 0.45),
      new THREE.Vector2(0.11, 0.51),
      new THREE.Vector2(0.0, 0.52),
    ],
    16
  );
  const torsoMesh = new THREE.Mesh(torsoGeo, jacketMat);
  torsoMesh.scale.set(1.14, 1.0, 0.78);
  torsoMesh.castShadow = true;
  torso.add(torsoMesh);

  // Jacket collar + zipper trim
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.028, 8, 16), jacketMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.49, 0.01);
  torso.add(collar);
  const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.44, 0.02), metalMat);
  zipper.position.set(0, 0.25, 0.165);
  torso.add(zipper);

  // Detailed Expedition Backpack
  const packGroup = new THREE.Group();
  packGroup.position.set(0, 0.27, -0.22);
  torso.add(packGroup);

  const packShape = new THREE.Shape();
  packShape.moveTo(-0.14, -0.2);
  packShape.lineTo(0.14, -0.2);
  packShape.lineTo(0.15, 0.16);
  packShape.quadraticCurveTo(0, 0.23, -0.15, 0.16);
  packShape.closePath();
  const packBodyGeo = new THREE.ExtrudeGeometry(packShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  packBodyGeo.translate(0, 0, -0.07);
  const packBody = new THREE.Mesh(packBodyGeo, packMat);
  packBody.castShadow = true;
  packGroup.add(packBody);

  const sleepRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.34, 12), leatherMat);
  sleepRoll.rotation.z = Math.PI / 2;
  sleepRoll.position.set(0, 0.23, 0);
  packGroup.add(sleepRoll);

  for (const sx of [-0.1, 0.1]) {
    const strap = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, 0.18, 0.06),
      new THREE.Vector3(sx * 1.25, 0.23, 0.22),
      new THREE.Vector3(sx * 1.15, 0.02, 0.34),
      new THREE.Vector3(sx * 1.15, -0.16, 0.12),
    ]);
    packGroup.add(new THREE.Mesh(new THREE.TubeGeometry(strap, 10, 0.022, 6, false), leatherMat));
  }

  // Neck + Sculpted Head + Layered Hair
  const head = new THREE.Group();
  head.position.set(0, 0.54, 0);
  torso.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.11, 12), skinMat);
  neck.position.y = 0.03;
  head.add(neck);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 14), skinMat);
  cranium.scale.set(0.92, 1.08, 0.98);
  cranium.position.y = 0.17;
  cranium.castShadow = true;
  head.add(cranium);

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat
  );
  hairCap.scale.set(0.95, 1.05, 1.02);
  hairCap.rotation.x = -0.22;
  hairCap.position.set(0, 0.185, -0.012);
  head.add(hairCap);

  for (const ex of [-0.042, 0.042]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), eyeMat);
    eye.position.set(ex, 0.175, 0.115);
    head.add(eye);
  }

  // Helper to build articulated leg (thigh -> knee -> shin -> boot)
  const buildLeg = (side: -1 | 1) => {
    const thigh = new THREE.Group();
    thigh.position.set(side * 0.105, -0.04, 0);
    hips.add(thigh);

    const thighGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, -0.42),
        new THREE.Vector2(0.065, -0.4),
        new THREE.Vector2(0.088, -0.18),
        new THREE.Vector2(0.095, 0.0),
        new THREE.Vector2(0.0, 0.03),
      ],
      12
    );
    const thighMesh = new THREE.Mesh(thighGeo, pantsMat);
    thighMesh.castShadow = true;
    thigh.add(thighMesh);

    const shin = new THREE.Group();
    shin.position.set(0, -0.42, 0);
    thigh.add(shin);

    const shinGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, -0.4),
        new THREE.Vector2(0.052, -0.38),
        new THREE.Vector2(0.068, -0.15),
        new THREE.Vector2(0.066, 0.0),
      ],
      12
    );
    const shinMesh = new THREE.Mesh(shinGeo, pantsMat);
    shinMesh.castShadow = true;
    shin.add(shinMesh);

    // Sculpted Hiking Boot
    const bootUpper = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.22), leatherMat);
    bootUpper.position.set(0, -0.41, 0.045);
    bootUpper.castShadow = true;
    shin.add(bootUpper);

    const bootToe = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), leatherMat);
    bootToe.scale.set(1.0, 0.72, 1.15);
    bootToe.position.set(0, -0.42, 0.145);
    shin.add(bootToe);

    return { thigh, shin };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Helper to build articulated arm (upperArm -> elbow -> forearm -> hand)
  const buildArm = (side: -1 | 1) => {
    const upperArm = new THREE.Group();
    upperArm.position.set(side * 0.255, 0.43, 0);
    torso.add(upperArm);

    const upperGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, -0.28),
        new THREE.Vector2(0.048, -0.27),
        new THREE.Vector2(0.058, -0.1),
        new THREE.Vector2(0.062, 0.0),
        new THREE.Vector2(0.0, 0.03),
      ],
      10
    );
    const upperMesh = new THREE.Mesh(upperGeo, jacketMat);
    upperMesh.castShadow = true;
    upperArm.add(upperMesh);

    const forearm = new THREE.Group();
    forearm.position.set(0, -0.28, 0);
    upperArm.add(forearm);

    const foreGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, -0.24),
        new THREE.Vector2(0.04, -0.23),
        new THREE.Vector2(0.05, -0.05),
        new THREE.Vector2(0.048, 0.0),
      ],
      10
    );
    const foreMesh = new THREE.Mesh(foreGeo, jacketMat);
    foreMesh.castShadow = true;
    forearm.add(foreMesh);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), skinMat);
    hand.scale.set(0.85, 1.25, 0.75);
    hand.position.set(0, -0.27, 0.01);
    forearm.add(hand);

    return { upperArm, forearm };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  return {
    group,
    hips,
    torso,
    head,
    leftThigh: leftLeg.thigh,
    leftShin: leftLeg.shin,
    rightThigh: rightLeg.thigh,
    rightShin: rightLeg.shin,
    leftUpperArm: leftArm.upperArm,
    leftForearm: leftArm.forearm,
    rightUpperArm: rightArm.upperArm,
    rightForearm: rightArm.forearm,
    dispose: () => {
      jacketPbr.dispose();
      pantsPbr.dispose();
      packPbr.dispose();
    },
  };
}

export function createBikeshareBicycle(accentColor = 0x0284c7): {
  group: THREE.Group;
  frontWheel: THREE.Group;
  rearWheel: THREE.Group;
} {
  const group = new THREE.Group();

  const frameMat = new THREE.MeshPhysicalMaterial({
    color: accentColor,
    roughness: 0.25,
    metalness: 0.65,
    clearcoat: 0.9,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.24,
    metalness: 0.9,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.88,
    metalness: 0.08,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x292524,
    roughness: 0.68,
    metalness: 0.1,
  });

  const buildWheel = (zPos: number): THREE.Group => {
    const wg = new THREE.Group();
    wg.position.set(0, 0.34, zPos);
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.042, 8, 22), tireMat);
    tire.rotation.y = Math.PI / 2;
    tire.castShadow = true;
    wg.add(tire);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.018, 6, 20), metalMat);
    rim.rotation.y = Math.PI / 2;
    wg.add(rim);
    for (let i = 0; i < 4; i++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.56, 4), metalMat);
      spoke.rotation.x = (i * Math.PI) / 4;
      wg.add(spoke);
    }
    return wg;
  };

  const rearWheel = buildWheel(-0.52);
  const frontWheel = buildWheel(0.52);
  group.add(rearWheel, frontWheel);

  // Diamond bike frame tubes
  const tubes: Array<[THREE.Vector3, THREE.Vector3]> = [
    [new THREE.Vector3(0, 0.34, -0.52), new THREE.Vector3(0, 0.36, -0.05)], // Chainstay
    [new THREE.Vector3(0, 0.34, -0.52), new THREE.Vector3(0, 0.78, -0.18)], // Seatstay
    [new THREE.Vector3(0, 0.36, -0.05), new THREE.Vector3(0, 0.86, -0.2)],  // Seat tube
    [new THREE.Vector3(0, 0.36, -0.05), new THREE.Vector3(0, 0.78, 0.38)],  // Down tube
    [new THREE.Vector3(0, 0.78, -0.18), new THREE.Vector3(0, 0.82, 0.36)],  // Top tube
    [new THREE.Vector3(0, 0.34, 0.52), new THREE.Vector3(0, 0.98, 0.33)],   // Fork & stem
  ];
  for (const [a, b] of tubes) {
    const curve = new THREE.LineCurve3(a, b);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 2, 0.025, 6, false), frameMat);
    tube.castShadow = true;
    group.add(tube);
  }

  // Handlebars + front basket + saddle
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.52, 8), metalMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 0.99, 0.32);
  group.add(bar);

  const basket = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.2), metalMat);
  basket.position.set(0, 0.84, 0.45);
  group.add(basket);

  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.06, 0.24), seatMat);
  saddle.position.set(0, 0.9, -0.21);
  group.add(saddle);

  return { group, frontWheel, rearWheel };
}

export interface NpcAppearanceOptions {
  jacketColor: number;
  pantsColor: number;
  skinColor: number;
  hairColor: number;
  hatStyle?: 'none' | 'cap' | 'beret';
  hasBag?: boolean;
}

export function createNpcCharacter(
  options: NpcAppearanceOptions,
  maxAnisotropy = 4
): PedestrianRig {
  const rig = createPedestrianCharacter(maxAnisotropy);

  // Customize colors & subtle silhouette accents so each citizen looks distinct
  const jacketPbr = createFabricPbr(options.jacketColor, maxAnisotropy);
  const pantsPbr = createFabricPbr(options.pantsColor, maxAnisotropy);

  const jacketMat = new THREE.MeshStandardMaterial({
    map: jacketPbr.map,
    normalMap: jacketPbr.normalMap,
    roughnessMap: jacketPbr.roughnessMap,
    roughness: 0.8,
    metalness: 0.04,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    map: pantsPbr.map,
    normalMap: pantsPbr.normalMap,
    roughnessMap: pantsPbr.roughnessMap,
    roughness: 0.88,
    metalness: 0.02,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: options.skinColor,
    roughness: 0.58,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: options.hairColor,
    roughness: 0.72,
    metalness: 0.05,
  });

  // Hide backpack on everyday citizens unless specified, and swap jacket/pants/skin/hair materials
  const torsoChildren = rig.torso.children;
  for (let i = 0; i < torsoChildren.length; i++) {
    const child = torsoChildren[i];
    if (child instanceof THREE.Group && child.position.z < -0.15) {
      child.visible = Boolean(options.hasBag);
    } else if (child instanceof THREE.Mesh && (i === 0 || i === 1)) {
      child.material = jacketMat;
    }
  }

  rig.hips.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.parent === rig.hips && obj.geometry instanceof THREE.LatheGeometry) {
      obj.material = pantsMat;
    } else if (
      (obj.parent === rig.leftThigh ||
        obj.parent === rig.rightThigh ||
        obj.parent === rig.leftShin ||
        obj.parent === rig.rightShin) &&
      obj.geometry instanceof THREE.LatheGeometry
    ) {
      obj.material = pantsMat;
    } else if (
      (obj.parent === rig.leftUpperArm ||
        obj.parent === rig.rightUpperArm ||
        obj.parent === rig.leftForearm ||
        obj.parent === rig.rightForearm) &&
      obj.geometry instanceof THREE.LatheGeometry
    ) {
      obj.material = jacketMat;
    }
  });

  rig.head.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.geometry instanceof THREE.CylinderGeometry) {
      obj.material = skinMat;
    } else if (obj.geometry instanceof THREE.SphereGeometry) {
      const params = obj.geometry.parameters;
      if (params.radius > 0.13) {
        obj.material = hairMat;
      } else if (params.radius > 0.08) {
        obj.material = skinMat;
      }
    }
  });

  if (options.hatStyle === 'cap' || options.hatStyle === 'beret') {
    const hatMat = new THREE.MeshStandardMaterial({
      color: options.hatStyle === 'beret' ? 0x7f1d1d : options.jacketColor,
      roughness: 0.76,
    });
    if (options.hatStyle === 'beret') {
      const beret = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.125, 0.055, 14), hatMat);
      beret.position.set(0.01, 0.285, -0.01);
      beret.rotation.z = -0.18;
      rig.head.add(beret);
    } else {
      const crown = new THREE.Mesh(
        new THREE.SphereGeometry(0.135, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.48),
        hatMat
      );
      crown.position.set(0, 0.21, 0);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, 0.11), hatMat);
      visor.position.set(0, 0.22, 0.14);
      visor.rotation.x = 0.18;
      rig.head.add(crown, visor);
    }
  }

  const baseDispose = rig.dispose;
  rig.dispose = () => {
    baseDispose();
    jacketPbr.dispose();
    pantsPbr.dispose();
    jacketMat.dispose();
    pantsMat.dispose();
    skinMat.dispose();
    hairMat.dispose();
  };

  return rig;
}

export interface PilotCockpitRig {
  group: THREE.Group;
  horizonIndicator: THREE.Mesh;
  wxRainMat: THREE.MeshBasicMaterial;
  wxMistMat: THREE.MeshBasicMaterial;
  wxRainTex: THREE.CanvasTexture;
  dispose: () => void;
}

function createCanopyRainTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Fine oblique water droplets & wind-swept streaks kept subtle toward periphery
  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 85; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const distFromCenter = Math.hypot(x - 128, y - 128) / 128;
    const alpha = Math.min(0.65, 0.12 + distFromCenter * 0.45);
    const len = 8 + rand() * 16;
    ctx.strokeStyle = `rgba(214, 236, 255, ${alpha.toFixed(2)})`;
    ctx.lineWidth = 1.1 + rand() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (x > 128 ? 3.5 : -3.5), y + len);
    ctx.stroke();

    ctx.fillStyle = `rgba(235, 246, 255, ${(alpha * 0.9).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.1 + rand() * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPilotCockpitRig(): PilotCockpitRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Matte charcoal anti-glare cowling & canopy frame (zero specular blowout)
  const glareMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.94,
    metalness: 0.08,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.78,
    metalness: 0.32,
  });
  const bezelMat = new THREE.MeshStandardMaterial({
    color: 0x090d16,
    roughness: 0.85,
    metalness: 0.2,
  });
  const mfdScreenMat = new THREE.MeshStandardMaterial({
    color: 0x0b1a28,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.45,
    roughness: 0.4,
  });
  const horizonMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
  disposables.push(glareMat, frameMat, bezelMat, mfdScreenMat, horizonMat);

  // Lower glare-shield dashboard cleanly below eye level (-Z is forward in camera local space)
  const cowlingGeo = new THREE.BoxGeometry(1.42, 0.16, 0.56);
  const cowling = new THREE.Mesh(cowlingGeo, glareMat);
  cowling.position.set(0, -0.39, -0.68);
  cowling.rotation.x = 0.08;
  group.add(cowling);

  // Instrument panel face angled toward pilot
  const panelGeo = new THREE.BoxGeometry(1.18, 0.22, 0.08);
  const panel = new THREE.Mesh(panelGeo, bezelMat);
  panel.position.set(0, -0.42, -0.44);
  panel.rotation.x = -0.22;
  group.add(panel);

  // Twin Multi-Function Civil Nav Displays (subtle, readable, non-glaring)
  const mfdGeo = new THREE.PlaneGeometry(0.28, 0.14);
  for (const sx of [-0.28, 0.28]) {
    const mfd = new THREE.Mesh(mfdGeo, mfdScreenMat);
    mfd.position.set(sx, -0.41, -0.395);
    mfd.rotation.x = -0.22;
    group.add(mfd);
  }

  // Center artificial horizon bar on central instrument bezel
  const horGeo = new THREE.BoxGeometry(0.18, 0.012, 0.01);
  const horizonIndicator = new THREE.Mesh(horGeo, horizonMat);
  horizonIndicator.position.set(0, -0.4, -0.392);
  group.add(horizonIndicator);

  // Left & Right A-pillar canopy struts (kept wide so forward horizon view is crystal clear)
  const pillarGeo = new THREE.BoxGeometry(0.044, 0.9, 0.06);
  for (const sx of [-0.74, 0.74]) {
    const pillar = new THREE.Mesh(pillarGeo, frameMat);
    pillar.position.set(sx, 0.03, -0.58);
    pillar.rotation.z = sx > 0 ? 0.14 : -0.14;
    pillar.rotation.x = 0.24;
    group.add(pillar);
  }

  // Upper windshield header arch + subtle left/right sill rails
  const topArchGeo = new THREE.BoxGeometry(1.36, 0.042, 0.075);
  const topArch = new THREE.Mesh(topArchGeo, frameMat);
  topArch.position.set(0, 0.47, -0.46);
  group.add(topArch);

  const sillGeo = new THREE.BoxGeometry(0.055, 0.14, 0.72);
  for (const sx of [-0.76, 0.76]) {
    const sill = new THREE.Mesh(sillGeo, glareMat);
    sill.position.set(sx, -0.34, -0.46);
    group.add(sill);
  }

  // Cockpit WX: Subtle wind-swept raindrop pane + peripheral cloud mist vignette (non-blinding)
  const wxRainTex = createCanopyRainTexture();
  const wxRainMat = new THREE.MeshBasicMaterial({
    map: wxRainTex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: false,
  });
  const wxRainGeo = new THREE.PlaneGeometry(1.52, 0.92);
  const wxRainPane = new THREE.Mesh(wxRainGeo, wxRainMat);
  wxRainPane.position.set(0, 0.04, -0.54);
  wxRainPane.rotation.x = 0.2;
  wxRainPane.renderOrder = 10;
  group.add(wxRainPane);

  const mistCanvas = document.createElement('canvas');
  mistCanvas.width = 128;
  mistCanvas.height = 128;
  const mCtx = mistCanvas.getContext('2d')!;
  const mGrad = mCtx.createRadialGradient(64, 64, 24, 64, 64, 64);
  mGrad.addColorStop(0, 'rgba(226, 238, 250, 0.0)');
  mGrad.addColorStop(0.65, 'rgba(226, 238, 250, 0.14)');
  mGrad.addColorStop(1, 'rgba(226, 238, 250, 0.42)');
  mCtx.fillStyle = mGrad;
  mCtx.fillRect(0, 0, 128, 128);
  const wxMistTex = new THREE.CanvasTexture(mistCanvas);
  wxMistTex.colorSpace = THREE.SRGBColorSpace;
  const wxMistMat = new THREE.MeshBasicMaterial({
    map: wxMistTex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: false,
  });
  const wxMistGeo = new THREE.PlaneGeometry(1.62, 1.04);
  const wxMistPane = new THREE.Mesh(wxMistGeo, wxMistMat);
  wxMistPane.position.set(0, 0.03, -0.52);
  wxMistPane.renderOrder = 11;
  group.add(wxMistPane);

  disposables.push(
    cowlingGeo,
    panelGeo,
    mfdGeo,
    horGeo,
    pillarGeo,
    topArchGeo,
    sillGeo,
    wxRainTex,
    wxRainMat,
    wxRainGeo,
    wxMistTex,
    wxMistMat,
    wxMistGeo
  );

  return {
    group,
    horizonIndicator,
    wxRainMat,
    wxMistMat,
    wxRainTex,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export interface PlayerCarRig {
  group: THREE.Group;
  chassisPivot: THREE.Group;
  frontLeftSteer: THREE.Group;
  frontRightSteer: THREE.Group;
  wheels: THREE.Mesh[];
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  beamGroup: THREE.Group;
  dispose: () => void;
}

export function createPlayerCarRig(accentColor = 0x0284c7): PlayerCarRig {
  const group = new THREE.Group();
  const chassisPivot = new THREE.Group();
  group.add(chassisPivot);

  const geos = createDetailedCarGeometries();
  const disposables: Array<{ dispose: () => void }> = [geos];

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: accentColor,
    roughness: 0.2,
    metalness: 0.58,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    metalness: 0.2,
    clearcoat: 1.0,
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.78,
    metalness: 0.35,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.25,
    metalness: 0.88,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff5d6,
    emissiveIntensity: 0.6,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xff3b30,
    emissive: 0xff2d20,
    emissiveIntensity: 0.75,
  });
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfef3c7,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  disposables.push(bodyMat, glassMat, wheelMat, rimMat, headlightMat, taillightMat, beamMat);

  const body = new THREE.Mesh(geos.bodyGeo, bodyMat);
  body.castShadow = true;
  const glass = new THREE.Mesh(geos.glassGeo, glassMat);
  chassisPivot.add(body, glass);

  const headBarGeo = new THREE.BoxGeometry(0.34, 0.13, 0.1);
  const tailBarGeo = new THREE.BoxGeometry(0.38, 0.12, 0.1);
  const beamConeGeo = new THREE.ConeGeometry(1.45, 11.5, 16, 1, true);
  beamConeGeo.rotateX(Math.PI / 2);
  beamConeGeo.translate(0, 0, 5.75);
  disposables.push(headBarGeo, tailBarGeo, beamConeGeo);

  const beamGroup = new THREE.Group();
  chassisPivot.add(beamGroup);

  for (const sx of [-0.52, 0.52]) {
    const hl = new THREE.Mesh(headBarGeo, headlightMat);
    hl.position.set(sx, 0.45, 1.88);
    const tl = new THREE.Mesh(tailBarGeo, taillightMat);
    tl.position.set(sx, 0.5, -1.86);
    chassisPivot.add(hl, tl);

    const beam = new THREE.Mesh(beamConeGeo, beamMat);
    beam.position.set(sx, 0.44, 1.9);
    beam.rotation.x = 0.06;
    beamGroup.add(beam);
  }
  beamGroup.visible = false;

  const rimGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.22, 10);
  rimGeo.rotateZ(Math.PI / 2);
  disposables.push(rimGeo);

  const frontLeftSteer = new THREE.Group();
  frontLeftSteer.position.set(0.79, 0.28, 1.12);
  const frontRightSteer = new THREE.Group();
  frontRightSteer.position.set(-0.79, 0.28, 1.12);
  group.add(frontLeftSteer, frontRightSteer);

  const makeWheel = (): THREE.Mesh => {
    const w = new THREE.Mesh(geos.wheelGeo, wheelMat);
    w.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    w.add(rim);
    return w;
  };

  const flWheel = makeWheel();
  frontLeftSteer.add(flWheel);
  const frWheel = makeWheel();
  frontRightSteer.add(frWheel);

  const rlWheel = makeWheel();
  rlWheel.position.set(0.79, 0.28, -1.12);
  const rrWheel = makeWheel();
  rrWheel.position.set(-0.79, 0.28, -1.12);
  group.add(rlWheel, rrWheel);

  return {
    group,
    chassisPivot,
    frontLeftSteer,
    frontRightSteer,
    wheels: [flWheel, frWheel, rlWheel, rrWheel],
    headlightMat,
    taillightMat,
    beamGroup,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export interface PlayerBoatRig {
  group: THREE.Group;
  hullPivot: THREE.Group;
  wakeMesh: THREE.Mesh;
  sprayPoints: THREE.Points;
  navGlowMat: THREE.MeshStandardMaterial;
  updateSpray: (dt: number, speed: number, waveImpact: number, rudder: number) => void;
  dispose: () => void;
}

export function createPlayerBoatRig(): PlayerBoatRig {
  const group = new THREE.Group();
  const hullPivot = new THREE.Group();
  group.add(hullPivot);

  const disposables: Array<{ dispose: () => void }> = [];

  const hullMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.24,
    metalness: 0.18,
    clearcoat: 0.9,
  });
  const accentMat = new THREE.MeshPhysicalMaterial({
    color: 0x0369a1,
    roughness: 0.28,
    metalness: 0.35,
    clearcoat: 0.85,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x9a6f47,
    roughness: 0.72,
    metalness: 0.06,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    transparent: true,
    opacity: 0.75,
    clearcoat: 1.0,
  });
  const navGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfef08a,
    emissiveIntensity: 0.9,
  });
  const wakeGlowTex = createSoftGlowTexture();
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    map: wakeGlowTex,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  disposables.push(hullMat, accentMat, deckMat, glassMat, navGlowMat, wakeGlowTex, wakeMat);

  // Sculpted planing motorboat hull (+Z forward)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, 2.75);
  hullShape.quadraticCurveTo(0.95, 1.45, 0.95, -0.4);
  hullShape.lineTo(0.86, -2.25);
  hullShape.lineTo(-0.86, -2.25);
  hullShape.lineTo(-0.95, -0.4);
  hullShape.quadraticCurveTo(-0.95, 1.45, 0, 2.75);

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.52,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.07,
    bevelSegments: 2,
  });
  hullGeo.rotateX(Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.y = 0.56;
  hull.castShadow = true;
  hullPivot.add(hull);

  const stripe = new THREE.Mesh(hullGeo, accentMat);
  stripe.scale.set(1.02, 0.25, 1.01);
  stripe.position.y = 0.22;
  hullPivot.add(stripe);

  const deck = new THREE.Mesh(hullGeo, deckMat);
  deck.scale.set(0.86, 0.14, 0.9);
  deck.position.y = 0.65;
  hullPivot.add(deck);

  // Helm cabin & wraparound windshield
  const consoleGeo = new THREE.BoxGeometry(1.18, 0.58, 1.05);
  const consoleMesh = new THREE.Mesh(consoleGeo, hullMat);
  consoleMesh.position.set(0, 0.92, 0.15);
  hullPivot.add(consoleMesh);

  const visorGeo = new THREE.BoxGeometry(1.16, 0.34, 0.72);
  const visor = new THREE.Mesh(visorGeo, glassMat);
  visor.position.set(0, 1.24, 0.24);
  visor.rotation.x = -0.22;
  hullPivot.add(visor);

  const roofGeo = new THREE.BoxGeometry(1.24, 0.08, 1.15);
  const roof = new THREE.Mesh(roofGeo, accentMat);
  roof.position.set(0, 1.44, 0.02);
  hullPivot.add(roof);

  // Twin outboard motors + nav beacon
  const motorGeo = new THREE.BoxGeometry(0.24, 0.48, 0.32);
  for (const sx of [-0.34, 0.34]) {
    const motor = new THREE.Mesh(motorGeo, glassMat);
    motor.position.set(sx, 0.55, -2.42);
    hullPivot.add(motor);
  }
  const mastBulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), navGlowMat);
  mastBulb.position.set(0, 1.56, 0.02);
  hullPivot.add(mastBulb);

  // Dynamic V-shaped stern wake
  const wakeShape = new THREE.Shape();
  wakeShape.moveTo(0, 2.2);
  wakeShape.lineTo(1.75, -5.2);
  wakeShape.lineTo(0.45, -5.2);
  wakeShape.lineTo(0, -1.0);
  wakeShape.lineTo(-0.45, -5.2);
  wakeShape.lineTo(-1.75, -5.2);
  wakeShape.closePath();
  const wakeGeo = new THREE.ShapeGeometry(wakeShape);
  wakeGeo.rotateX(-Math.PI / 2);
  const wakeMesh = new THREE.Mesh(wakeGeo, wakeMat);
  wakeMesh.position.y = 0.08;
  group.add(wakeMesh);

  // 96-particle pooled 3D bow & stern spray splash emitter (zero-GC preallocated buffers)
  const SPRAY_COUNT = 96;
  const sprayPos = new Float32Array(SPRAY_COUNT * 3);
  const sprayVel = new Float32Array(SPRAY_COUNT * 3);
  const sprayLife = new Float32Array(SPRAY_COUNT);
  for (let i = 0; i < SPRAY_COUNT; i++) {
    sprayLife[i] = -(i / SPRAY_COUNT);
    sprayPos[i * 3 + 1] = -20;
  }
  const sprayGeo = new THREE.BufferGeometry();
  const sprayPosAttr = new THREE.BufferAttribute(sprayPos, 3);
  sprayPosAttr.setUsage(THREE.DynamicDrawUsage);
  sprayGeo.setAttribute('position', sprayPosAttr);

  const sprayMat = new THREE.PointsMaterial({
    color: 0xeff6ff,
    map: wakeGlowTex,
    size: 0.44,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const sprayPoints = new THREE.Points(sprayGeo, sprayMat);
  sprayPoints.frustumCulled = false;
  group.add(sprayPoints);

  disposables.push(hullGeo, consoleGeo, visorGeo, roofGeo, motorGeo, mastBulb.geometry, wakeGeo, sprayGeo, sprayMat);

  let rngSeed = 1337;
  const nextRand = () => {
    rngSeed = (rngSeed * 16807) % 2147483647;
    return (rngSeed - 1) / 2147483646;
  };

  return {
    group,
    hullPivot,
    wakeMesh,
    sprayPoints,
    navGlowMat,
    updateSpray: (dt: number, speed: number, waveImpact: number, rudder: number) => {
      const absSpeed = Math.abs(speed);
      const activeFactor = THREE.MathUtils.clamp(absSpeed / 24 + waveImpact * 0.45, 0, 1.4);
      sprayMat.opacity = THREE.MathUtils.clamp(0.18 + activeFactor * 0.56, 0.0, 0.85);
      sprayMat.size = THREE.MathUtils.lerp(0.28, 0.58, Math.min(1, activeFactor));

      for (let i = 0; i < SPRAY_COUNT; i++) {
        sprayLife[i] -= dt * (1.25 + activeFactor * 0.65);
        const i3 = i * 3;
        if (sprayLife[i] <= 0) {
          if (activeFactor < 0.08) {
            sprayPos[i3 + 1] = -20;
            continue;
          }
          sprayLife[i] = 0.42 + nextRand() * 0.55;
          const isBowSpray = i % 3 !== 0;
          const side = i % 2 === 0 ? 1 : -1;
          if (isBowSpray) {
            // Bow chine outward spray sheets
            const bowT = 0.5 + nextRand() * 1.85;
            sprayPos[i3] = side * (0.28 + (2.4 - bowT) * 0.34);
            sprayPos[i3 + 1] = 0.24 + nextRand() * 0.2;
            sprayPos[i3 + 2] = bowT;
            sprayVel[i3] = side * (1.1 + activeFactor * 2.1 + nextRand() * 0.9) - rudder * 1.1;
            sprayVel[i3 + 1] = 1.15 + activeFactor * 2.1 + waveImpact * 1.6 + nextRand() * 0.8;
            sprayVel[i3 + 2] = -speed * 0.28 - nextRand() * 1.4;
          } else {
            // Twin outboard rooster-tail wake spray at stern
            sprayPos[i3] = side * (0.22 + nextRand() * 0.45);
            sprayPos[i3 + 1] = 0.14 + nextRand() * 0.12;
            sprayPos[i3 + 2] = -2.45 - nextRand() * 0.4;
            sprayVel[i3] = side * (0.35 + nextRand() * 0.85);
            sprayVel[i3 + 1] = 0.75 + activeFactor * 1.45 + nextRand() * 0.6;
            sprayVel[i3 + 2] = -absSpeed * 0.48 - 1.2;
          }
        } else {
          sprayVel[i3 + 1] -= 7.8 * dt;
          sprayPos[i3] += sprayVel[i3] * dt;
          sprayPos[i3 + 1] += sprayVel[i3 + 1] * dt;
          sprayPos[i3 + 2] += sprayVel[i3 + 2] * dt;
          if (sprayPos[i3 + 1] < 0.02) {
            sprayPos[i3 + 1] = 0.02;
            sprayVel[i3 + 1] *= -0.18;
          }
        }
      }
      sprayPosAttr.needsUpdate = true;
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export { createSoftGlowTexture };



