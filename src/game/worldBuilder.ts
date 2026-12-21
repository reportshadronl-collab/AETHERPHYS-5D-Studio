import * as THREE from 'three';
import type { ProceduralTexturePack } from './textures';
import {
  BEACON_DEFS,
  RAMP_DEFS,
  RELIC_DEFS,
  RING_DEFS,
  sampleBaseTerrainHeight,
  sampleTerrainHeight,
  sampleWaveHeight,
  TERRAIN_SIZE,
  UPDRAFT_DEFS,
} from './terrain';

export interface BeaconRuntime {
  id: string;
  name: string;
  x: number;
  baseY: number;
  z: number;
  topY: number;
  lit: boolean;
  lightLerp: number;
  prism: THREE.Mesh;
  beamGroup: THREE.Group;
  halo: THREE.Mesh;
  beaconLight: THREE.PointLight;
  accentHex: number;
}

export interface RingRuntime {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  yaw: number;
  label?: string;
  cleared: boolean;
  flash: number;
  group: THREE.Group;
  innerMat: THREE.MeshStandardMaterial;
  outerMesh: THREE.Mesh;
}

export interface RelicRuntime {
  id: number;
  x: number;
  baseY: number;
  z: number;
  collected: boolean;
  group: THREE.Group;
}

export interface BuoyRuntime {
  x: number;
  z: number;
  phase: number;
  mesh: THREE.Group;
}

export interface WorldBundle {
  group: THREE.Group;
  beacons: BeaconRuntime[];
  rings: RingRuntime[];
  relics: RelicRuntime[];
  update: (timeSec: number, dt: number, activeRingIdx: number | null) => void;
  dispose: () => void;
}

function buildCompositeLighthouse(
  height: number,
  accentHex: number,
  tex: ProceduralTexturePack
): {
  root: THREE.Group;
  prism: THREE.Mesh;
  beamGroup: THREE.Group;
  halo: THREE.Mesh;
  beaconLight: THREE.PointLight;
} {
  const root = new THREE.Group();

  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0xcabfae,
    roughness: 0.9,
    metalness: 0.04,
  });
  const ivoryMat = new THREE.MeshStandardMaterial({
    color: 0xf4efe4,
    roughness: 0.62,
    metalness: 0.05,
    normalMap: tex.limestoneNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
  });
  const terraMat = new THREE.MeshStandardMaterial({
    color: 0xc84f39,
    roughness: 0.56,
    metalness: 0.06,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd0a24a,
    roughness: 0.28,
    metalness: 0.88,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6f8ff,
    roughness: 0.08,
    metalness: 0.05,
    transparent: true,
    opacity: 0.42,
    clearcoat: 1.0,
    depthWrite: false,
  });

  // 1. Stepped stone plinth (extends down 6m so it sits rock-solid on sloped peaks)
  const base = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 8.8, 8, 12), plinthMat);
  base.position.y = -2;
  base.castShadow = true;
  base.receiveShadow = true;
  root.add(base);

  const terrace = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.2, 1.8, 12), ivoryMat);
  terrace.position.y = 2.6;
  terrace.castShadow = true;
  terrace.receiveShadow = true;
  root.add(terrace);

  // 2. Tapered banded shaft
  const shaftH = height - 9;
  const segCount = 5;
  const segH = shaftH / segCount;
  for (let i = 0; i < segCount; i++) {
    const r0 = THREE.MathUtils.lerp(4.6, 2.7, i / segCount);
    const r1 = THREE.MathUtils.lerp(4.6, 2.7, (i + 1) / segCount);
    const mat = i % 2 === 1 ? terraMat : ivoryMat;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, segH + 0.05, 16), mat);
    seg.position.y = 3.5 + i * segH + segH * 0.5;
    seg.castShadow = true;
    seg.receiveShadow = true;
    root.add(seg);
  }

  const galleryY = 3.5 + shaftH;
  // 3. Flared gallery balcony & railing
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(4.1, 2.85, 1.6, 16), plinthMat);
  gallery.position.y = galleryY;
  gallery.castShadow = true;
  root.add(gallery);

  const rail = new THREE.Mesh(new THREE.TorusGeometry(3.85, 0.14, 8, 24), brassMat);
  rail.rotation.x = Math.PI / 2;
  rail.position.y = galleryY + 1.4;
  root.add(rail);

  // 4. Lantern glass room + bronze dome roof
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 4.4, 14), glassMat);
  lantern.position.y = galleryY + 3.0;
  lantern.renderOrder = 3;
  root.add(lantern);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.1, 3.2, 14), terraMat);
  roof.position.y = galleryY + 6.7;
  roof.castShadow = true;
  root.add(roof);

  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.28, 3.6, 8), brassMat);
  spire.position.y = galleryY + 9.4;
  root.add(spire);

  // 5. Spinning Fresnel prism crystal
  const prismMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.45,
    roughness: 0.15,
    metalness: 0.35,
  });
  const prism = new THREE.Mesh(new THREE.OctahedronGeometry(1.55, 0), prismMat);
  prism.position.y = galleryY + 3.0;
  root.add(prism);

  // 6. Vertical skyward beacon halo (visible from across archipelago)
  const haloGeo = new THREE.CylinderGeometry(1.3, 4.6, 110, 14, 1, true);
  haloGeo.translate(0, 55, 0);
  const haloMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.y = galleryY + 4.5;
  root.add(halo);

  // 7. Twin rotating lighthouse beam cones (brighten dramatically when lit)
  const beamGroup = new THREE.Group();
  beamGroup.position.y = galleryY + 3.0;
  const coneGeo = new THREE.ConeGeometry(16, 130, 18, 1, true);
  coneGeo.rotateZ(Math.PI / 2);
  coneGeo.translate(65, 0, 0);
  const beamMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamA = new THREE.Mesh(coneGeo, beamMat);
  const beamB = new THREE.Mesh(coneGeo, beamMat);
  beamB.rotation.y = Math.PI;
  beamGroup.add(beamA, beamB);
  root.add(beamGroup);

  const beaconLight = new THREE.PointLight(accentHex, 0.8, 45, 1.5);
  beaconLight.position.y = galleryY + 3.5;
  root.add(beaconLight);

  return { root, prism, beamGroup, halo, beaconLight };
}

function buildSeaArch(tex: ProceduralTexturePack): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xe6dac5,
    roughness: 0.88,
    metalness: 0.04,
    map: tex.limestoneColor,
    normalMap: tex.limestoneNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: tex.limestoneRoughness,
  });
  // Giant sculpted stone arch bridging Peñón del Norte (-36,-206) and Arco de Sal (68,-215)
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-28, -4, -206),
    new THREE.Vector3(-12, 22, -209),
    new THREE.Vector3(16, 31, -210),
    new THREE.Vector3(44, 22, -212),
    new THREE.Vector3(62, -4, -215),
  ]);
  const archGeo = new THREE.TubeGeometry(curve, 32, 7.6, 10, false);
  const arch = new THREE.Mesh(archGeo, stoneMat);
  arch.castShadow = true;
  arch.receiveShadow = true;
  g.add(arch);

  // Add carved keystones / buttress blocks for architectural silhouette
  const capMat = new THREE.MeshStandardMaterial({ color: 0xf4eee1, roughness: 0.8 });
  for (let i = 1; i < 6; i++) {
    const pt = curve.getPoint(i / 6);
    const blk = new THREE.Mesh(new THREE.BoxGeometry(6.5, 4.2, 13.5), capMat);
    blk.position.set(pt.x, pt.y + 4.8, pt.z);
    blk.rotation.z = (i - 3) * -0.14;
    blk.castShadow = true;
    blk.receiveShadow = true;
    g.add(blk);
  }
  return g;
}

function buildAqueduct(tex: ProceduralTexturePack): THREE.Group {
  const g = new THREE.Group();
  const marbleMat = new THREE.MeshStandardMaterial({
    color: 0xeae1cf,
    roughness: 0.78,
    metalness: 0.05,
    normalMap: tex.limestoneNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
  });
  const capMat = new THREE.MeshStandardMaterial({ color: 0xcf6a4c, roughness: 0.68 });

  // Ruined aqueduct marching from Central Island toward East Viaduct Island
  const startX = 56;
  const endX = 186;
  const spans = 6;
  const step = (endX - startX) / spans;

  for (let i = 0; i <= spans; i++) {
    const x = startX + i * step;
    const z = -12 + Math.sin(i * 0.55) * 8;
    const pillarH = 22;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(4.2, pillarH, 6.2), marbleMat);
    pillar.position.set(x, pillarH * 0.5 - 5, z);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    g.add(pillar);

    const capital = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.4, 7.6), capMat);
    capital.position.set(x, pillarH - 4.8, z);
    g.add(capital);

    // Leave middle gap broken/tall enough to boost right through!
    if (i < spans && i !== 2) {
      const nextX = startX + (i + 1) * step;
      const nextZ = -12 + Math.sin((i + 1) * 0.55) * 8;
      const beamLen = Math.hypot(nextX - x, nextZ - z);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(beamLen, 2.4, 5.2), marbleMat);
      beam.position.set((x + nextX) * 0.5, 17.5, (z + nextZ) * 0.5);
      beam.rotation.y = -Math.atan2(nextZ - z, nextX - x);
      beam.castShadow = true;
      beam.receiveShadow = true;
      g.add(beam);

      // Decorative arch curve underneath
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(step * 0.42, 1.15, 7, 14, Math.PI),
        marbleMat
      );
      arch.position.set((x + nextX) * 0.5, 10.5, (z + nextZ) * 0.5);
      arch.rotation.y = -Math.atan2(nextZ - z, nextX - x);
      g.add(arch);
    }
  }
  return g;
}

function buildWindTurbine(): { root: THREE.Group; rotor: THREE.Group } {
  const root = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f7, roughness: 0.42, metalness: 0.2 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xd0533a, roughness: 0.48, metalness: 0.15 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.8, 3, 10), whiteMat);
  base.position.y = 0;
  root.add(base);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.35, 22, 12), whiteMat);
  mast.position.y = 11;
  mast.castShadow = true;
  root.add(mast);

  const nacelle = new THREE.Mesh(new THREE.CapsuleGeometry(0.95, 2.6, 6, 10), accentMat);
  nacelle.rotation.x = Math.PI / 2;
  nacelle.position.set(0, 22.2, 0.2);
  nacelle.castShadow = true;
  root.add(nacelle);

  const rotor = new THREE.Group();
  rotor.position.set(0, 22.2, 2.0);
  const hub = new THREE.Mesh(new THREE.ConeGeometry(0.8, 1.6, 10), whiteMat);
  hub.rotation.x = Math.PI / 2;
  rotor.add(hub);

  const bladeGeo = new THREE.BoxGeometry(0.68, 9.6, 0.16);
  bladeGeo.translate(0, 4.8, 0);
  for (let b = 0; b < 3; b++) {
    const blade = new THREE.Mesh(bladeGeo, whiteMat);
    blade.rotation.z = (b / 3) * Math.PI * 2;
    blade.castShadow = true;
    rotor.add(blade);
  }
  root.add(rotor);
  return { root, rotor };
}

function buildRampMesh(width: number, length: number, height: number): THREE.Group {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-length * 0.5, 0);
  shape.lineTo(length * 0.5, 0);
  shape.lineTo(length * 0.5, height);
  shape.quadraticCurveTo(0, height * 0.16, -length * 0.5, 0.25);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.45,
    bevelSize: 0.35,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(-Math.PI * 0.5);

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xe3d6c0,
    roughness: 0.78,
    metalness: 0.08,
  });
  const mesh = new THREE.Mesh(geo, stoneMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);

  // Glowing golden launch lip chevron strip
  const lipMat = new THREE.MeshStandardMaterial({
    color: 0xffc663,
    emissive: 0xffa630,
    emissiveIntensity: 1.4,
    roughness: 0.25,
  });
  const lip = new THREE.Mesh(new THREE.BoxGeometry(width - 1.2, 0.35, 1.4), lipMat);
  lip.position.set(0, height + 0.08, length * 0.5 - 0.8);
  g.add(lip);

  // Brass side guide rails
  const railMat = new THREE.MeshStandardMaterial({ color: 0xc9963e, roughness: 0.32, metalness: 0.85 });
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 2.2, 8), railMat);
    post.position.set(side * (width * 0.5 - 0.2), height + 1.0, length * 0.5 - 0.8);
    g.add(post);
  }
  return g;
}

export function buildArchipelagoWorld(tex: ProceduralTexturePack): WorldBundle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Displaced Multi-Island Terrain Mesh with rich Mediterranean vertex colors
  const segs = 160;
  const terrGeo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segs, segs);
  terrGeo.rotateX(-Math.PI / 2);
  const posAttr = terrGeo.attributes.position as THREE.BufferAttribute;
  const colArr = new Float32Array(posAttr.count * 3);
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const vy = sampleBaseTerrainHeight(vx, vz);
    posAttr.setY(i, vy);

    if (vy < -1.5) {
      cTmp.setHex(0x887d68); // deep sandy shoal
    } else if (vy < 0.7) {
      cTmp.setHex(0xdcc293); // wet shoreline sand
    } else if (vy < 2.8) {
      cTmp.setHex(0xebd4a7); // sunlit golden beach
    } else if (vy < 10.5) {
      // Limestone cliff blended with terracotta strata
      const f = (vy - 2.8) / 7.7;
      cTmp.setHex(0xd5b892).lerp(new THREE.Color(0xc19874), f);
    } else {
      // Elevated Mediterranean olive grass & pale karst crown
      const f = Math.min(1, (vy - 10.5) / 10);
      cTmp.setHex(0x7c9455).lerp(new THREE.Color(0x9ea866), f);
    }
    colArr[i * 3] = cTmp.r;
    colArr[i * 3 + 1] = cTmp.g;
    colArr[i * 3 + 2] = cTmp.b;
  }
  terrGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  terrGeo.computeVertexNormals();

  const terrMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.03,
    normalMap: tex.limestoneNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: tex.limestoneRoughness,
  });
  const terrainMesh = new THREE.Mesh(terrGeo, terrMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  group.add(terrainMesh);
  disposables.push(terrGeo, terrMat);

  // 2. Sculpted Landmarks: Sea Arch & Ruined Marble Aqueduct
  group.add(buildSeaArch(tex));
  group.add(buildAqueduct(tex));

  // 3. Stone Launch Ramps
  for (const r of RAMP_DEFS) {
    const ramp = buildRampMesh(r.width, r.length, r.height);
    ramp.position.set(r.x, 0, r.z);
    ramp.rotation.y = r.yaw;
    group.add(ramp);
  }

  // 4. Three Monumental Lighthouses (Beacons)
  const beacons: BeaconRuntime[] = [];
  for (const b of BEACON_DEFS) {
    const baseY = Math.max(0.5, sampleBaseTerrainHeight(b.x, b.z));
    const built = buildCompositeLighthouse(b.towerHeight, b.accentHex, tex);
    built.root.position.set(b.x, baseY, b.z);
    group.add(built.root);
    beacons.push({
      id: b.id,
      name: b.name,
      x: b.x,
      baseY,
      z: b.z,
      topY: baseY + b.towerHeight,
      lit: false,
      lightLerp: 0,
      prism: built.prism,
      beamGroup: built.beamGroup,
      halo: built.halo,
      beaconLight: built.beaconLight,
      accentHex: b.accentHex,
    });
  }

  // 5. Spinning Coastal Wind Turbines
  const turbines: Array<{ rotor: THREE.Group; speed: number; phase: number }> = [];
  const turbineSpots: Array<[number, number, number]> = [
    [224, -46, 0.8],
    [194, 14, -0.4],
    [-232, -52, 1.3],
    [-190, 14, 0.5],
    [298, -172, -0.9],
  ];
  for (let i = 0; i < turbineSpots.length; i++) {
    const [tx, tz, yaw] = turbineSpots[i];
    const ty = sampleBaseTerrainHeight(tx, tz);
    const t = buildWindTurbine();
    t.root.position.set(tx, ty - 0.5, tz);
    t.root.rotation.y = yaw;
    group.add(t.root);
    turbines.push({ rotor: t.rotor, speed: 1.05 + (i % 3) * 0.25, phase: i * 1.7 });
  }

  // 6. Instanced Coastal Flora (Stone Pines & Palms) + Rocks + Horizon Sea Stacks
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.52, 5.2, 6);
  trunkGeo.translate(0, 2.6, 0);
  const crownGeo = new THREE.DodecahedronGeometry(2.6, 1);
  crownGeo.scale(1.25, 0.72, 1.25);
  crownGeo.translate(0, 5.9, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6f4e34, roughness: 0.94 });
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x3b6e42, roughness: 0.86 });
  const palmMat = new THREE.MeshStandardMaterial({ color: 0x5c8c3f, roughness: 0.82 });

  const pineSpots: Array<{ x: number; y: number; z: number; s: number; rot: number }> = [];
  const palmSpots: Array<{ x: number; y: number; z: number; s: number; rot: number }> = [];
  for (let i = 0; i < 650; i++) {
    const a = i * 2.39996;
    const rad = Math.sqrt(i / 650) * 355;
    const px = Math.cos(a) * rad;
    const pz = Math.sin(a) * rad;
    const py = sampleTerrainHeight(px, pz);
    if (py < 1.3) continue;
    // Keep beacon bases clear
    if (BEACON_DEFS.some((b) => Math.hypot(b.x - px, b.z - pz) < 16)) continue;
    // Keep launch ramps clear
    if (RAMP_DEFS.some((r) => Math.hypot(r.x - px, r.z - pz) < 20)) continue;

    if (py > 5.8 && pineSpots.length < 135) {
      pineSpots.push({ x: px, y: py - 0.3, z: pz, s: 0.82 + (i % 7) * 0.08, rot: a });
    } else if (py >= 1.3 && py <= 5.8 && palmSpots.length < 95) {
      palmSpots.push({ x: px, y: py - 0.2, z: pz, s: 0.8 + (i % 5) * 0.09, rot: a });
    }
  }

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  const pineTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, pineSpots.length);
  const pineCrowns = new THREE.InstancedMesh(crownGeo, pineMat, pineSpots.length);
  pineTrunks.castShadow = true;
  pineCrowns.castShadow = true;
  for (let i = 0; i < pineSpots.length; i++) {
    const p = pineSpots[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    pineTrunks.setMatrixAt(i, dummy.matrix);
    pineCrowns.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.32 + (i % 5) * 0.012, 0.38, 0.32 + (i % 4) * 0.035);
    pineCrowns.setColorAt(i, tint);
  }
  if (pineCrowns.instanceColor) pineCrowns.instanceColor.needsUpdate = true;
  pineTrunks.computeBoundingSphere();
  pineCrowns.computeBoundingSphere();
  group.add(pineTrunks, pineCrowns);

  const palmFrondGeo = new THREE.ConeGeometry(2.8, 1.5, 6);
  palmFrondGeo.scale(1.2, 0.55, 1.2);
  palmFrondGeo.translate(0, 5.8, 0);
  const palmTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmSpots.length);
  const palmCrowns = new THREE.InstancedMesh(palmFrondGeo, palmMat, palmSpots.length);
  for (let i = 0; i < palmSpots.length; i++) {
    const p = palmSpots[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0.16, p.rot, 0.12);
    dummy.scale.set(p.s * 0.72, p.s * 1.15, p.s * 0.72);
    dummy.updateMatrix();
    palmTrunks.setMatrixAt(i, dummy.matrix);
    palmCrowns.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.24 + (i % 4) * 0.014, 0.44, 0.38 + (i % 3) * 0.04);
    palmCrowns.setColorAt(i, tint);
  }
  if (palmCrowns.instanceColor) palmCrowns.instanceColor.needsUpdate = true;
  palmTrunks.computeBoundingSphere();
  palmCrowns.computeBoundingSphere();
  group.add(palmTrunks, palmCrowns);

  // Coastal sea stacks & boulders framing the horizon (natural outdoor perimeter)
  const rockGeo = new THREE.DodecahedronGeometry(1, 1);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xcabaa0,
    roughness: 0.92,
    metalness: 0.03,
    normalMap: tex.limestoneNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
  });
  const stackCount = 34;
  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, stackCount);
  rockMesh.castShadow = true;
  rockMesh.receiveShadow = true;
  for (let i = 0; i < stackCount; i++) {
    const a = (i / stackCount) * Math.PI * 2;
    const isOuter = i < 20;
    const rad = isOuter ? 430 + (i % 4) * 35 : 88 + ((i * 53) % 210);
    const rx = Math.cos(a) * rad;
    const rz = Math.sin(a) * rad;
    const sx = isOuter ? 16 + (i % 5) * 8 : 3.5 + (i % 4) * 1.8;
    const sy = isOuter ? 24 + (i % 6) * 12 : 2.8 + (i % 3) * 1.6;
    const sz = isOuter ? 14 + (i % 4) * 7 : 3.2 + (i % 4) * 1.4;
    const ry = isOuter ? sy * 0.35 : sampleBaseTerrainHeight(rx, rz);
    dummy.position.set(rx, ry, rz);
    dummy.rotation.set((i % 3) * 0.12, a, (i % 4) * 0.08);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rockMesh.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.09, 0.18, isOuter ? 0.62 + (i % 3) * 0.05 : 0.7 + (i % 3) * 0.04);
    rockMesh.setColorAt(i, tint);
  }
  if (rockMesh.instanceColor) rockMesh.instanceColor.needsUpdate = true;
  rockMesh.computeBoundingSphere();
  group.add(rockMesh);

  disposables.push(
    trunkGeo,
    crownGeo,
    palmFrondGeo,
    trunkMat,
    pineMat,
    palmMat,
    rockGeo,
    rockMat
  );

  // 7. Bobbing Channel Buoys marking the sunlit bay
  const buoys: BuoyRuntime[] = [];
  const buoyRedMat = new THREE.MeshStandardMaterial({ color: 0xe3543a, roughness: 0.4 });
  const buoyBrassMat = new THREE.MeshStandardMaterial({ color: 0xd9a84c, roughness: 0.3, metalness: 0.85 });
  const buoyLampMat = new THREE.MeshStandardMaterial({
    color: 0xffe49e,
    emissive: 0xffb347,
    emissiveIntensity: 1.6,
  });
  const buoyCoords: Array<[number, number]> = [
    [-22, 168],
    [22, 168],
    [-28, 128],
    [28, 128],
    [72, 24],
    [72, -46],
    [-70, 32],
    [-68, -68],
  ];
  for (let i = 0; i < buoyCoords.length; i++) {
    const [bx, bz] = buoyCoords[i];
    const bg = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.35, 1.2, 10), buoyRedMat);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 2.2, 8), buoyBrassMat);
    mast.position.y = 1.6;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), buoyLampMat);
    lamp.position.y = 2.8;
    bg.add(hull, mast, lamp);
    bg.position.set(bx, 0, bz);
    group.add(bg);
    buoys.push({ x: bx, z: bz, phase: i * 1.3, mesh: bg });
  }

  // 8. 12 Solar Resonance Rings (composite brass + luminous inner core)
  const rings: RingRuntime[] = [];
  const brassRingMat = new THREE.MeshStandardMaterial({
    color: 0xd8a84e,
    roughness: 0.26,
    metalness: 0.88,
  });
  for (const rDef of RING_DEFS) {
    const rg = new THREE.Group();
    rg.position.set(rDef.x, rDef.y, rDef.z);
    rg.rotation.y = rDef.yaw;

    const outerMesh = new THREE.Mesh(
      new THREE.TorusGeometry(rDef.radius, 0.42, 10, 36),
      brassRingMat
    );
    const innerMat = new THREE.MeshStandardMaterial({
      color: 0xffe08a,
      emissive: 0xffb347,
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.2,
      transparent: true,
      opacity: 0.9,
    });
    const inner = new THREE.Mesh(new THREE.TorusGeometry(rDef.radius - 0.8, 0.22, 8, 36), innerMat);
    rg.add(outerMesh, inner);

    // 4 directional chevron brackets around rim
    const finGeo = new THREE.ConeGeometry(0.55, 1.5, 4);
    for (let k = 0; k < 4; k++) {
      const ang = (k / 4) * Math.PI * 2;
      const fin = new THREE.Mesh(finGeo, brassRingMat);
      fin.position.set(Math.cos(ang) * (rDef.radius + 0.8), Math.sin(ang) * (rDef.radius + 0.8), 0);
      fin.rotation.z = ang + Math.PI * 0.5;
      rg.add(fin);
    }

    group.add(rg);
    rings.push({
      id: rDef.id,
      x: rDef.x,
      y: rDef.y,
      z: rDef.z,
      radius: rDef.radius,
      yaw: rDef.yaw,
      label: rDef.label,
      cleared: false,
      flash: 0,
      group: rg,
      innerMat,
      outerMesh,
    });
  }

  // 9. 12 Floating Solar Relics (octahedron crystal inside orbiting brass gimbal)
  const relics: RelicRuntime[] = [];
  const relicCoreGeo = new THREE.OctahedronGeometry(1.15, 0);
  const relicCageGeo = new THREE.TorusGeometry(1.7, 0.14, 6, 20);
  const relicCoreMat = new THREE.MeshStandardMaterial({
    color: 0x62f5e6,
    emissive: 0x16c5c0,
    emissiveIntensity: 1.4,
    roughness: 0.14,
    metalness: 0.35,
  });
  for (const rel of RELIC_DEFS) {
    const g = new THREE.Group();
    g.position.set(rel.x, rel.y, rel.z);
    const core = new THREE.Mesh(relicCoreGeo, relicCoreMat);
    const cageA = new THREE.Mesh(relicCageGeo, brassRingMat);
    const cageB = new THREE.Mesh(relicCageGeo, brassRingMat);
    cageB.rotation.x = Math.PI / 2;
    g.add(core, cageA, cageB);
    group.add(g);
    relics.push({
      id: rel.id,
      x: rel.x,
      baseY: rel.y,
      z: rel.z,
      collected: false,
      group: g,
    });
  }

  // 10. 3 Swirling Helical Thermal Updraft Columns
  const updraftGroups: THREE.Group[] = [];
  const updraftMat = new THREE.MeshBasicMaterial({
    color: 0xfff1c4,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (const u of UPDRAFT_DEFS) {
    const ug = new THREE.Group();
    ug.position.set(u.x, 0, u.z);
    for (let s = 0; s < 3; s++) {
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 24; k++) {
        const t = k / 24;
        const ang = t * Math.PI * 3.5 + (s * Math.PI * 2) / 3;
        const rad = THREE.MathUtils.lerp(u.radius * 0.55, u.radius * 0.92, t);
        pts.push(new THREE.Vector3(Math.cos(ang) * rad, t * u.height, Math.sin(ang) * rad));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.36, 5, false), updraftMat);
      ug.add(tube);
    }
    group.add(ug);
    updraftGroups.push(ug);
  }

  const _cGold = new THREE.Color(0xffb347);
  const _cAqua = new THREE.Color(0x36e6d5);
  const _cNext = new THREE.Color(0xff6b57);

  const update = (timeSec: number, dt: number, activeRingIdx: number | null) => {
    // Animate beacons
    for (let i = 0; i < beacons.length; i++) {
      const b = beacons[i];
      b.lightLerp = THREE.MathUtils.damp(b.lightLerp, b.lit ? 1 : 0, 2.5, dt);
      b.prism.rotation.y += dt * (b.lit ? 2.8 : 0.8);
      b.prism.rotation.x = Math.sin(timeSec * 1.4 + i) * 0.25;
      b.beamGroup.rotation.y += dt * (0.48 + b.lightLerp * 0.55);

      const prismMat = b.prism.material as THREE.MeshStandardMaterial;
      prismMat.emissiveIntensity = 0.5 + b.lightLerp * 2.4;

      const beamMat = (b.beamGroup.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
      beamMat.opacity = b.lightLerp * 0.22;

      const haloMat = b.halo.material as THREE.MeshBasicMaterial;
      haloMat.opacity = b.lit ? 0.24 : 0.14 + Math.sin(timeSec * 2.2 + i) * 0.05;
      b.beaconLight.intensity = 0.8 + b.lightLerp * 3.8;
    }

    // Wind turbines
    for (let i = 0; i < turbines.length; i++) {
      turbines[i].rotor.rotation.z -= dt * turbines[i].speed;
    }

    // Bobbing buoys
    for (let i = 0; i < buoys.length; i++) {
      const bu = buoys[i];
      const wy = sampleWaveHeight(bu.x, bu.z, timeSec);
      bu.mesh.position.y = wy - 0.12;
      bu.mesh.rotation.z = Math.sin(timeSec * 1.8 + bu.phase) * 0.14;
      bu.mesh.rotation.x = Math.cos(timeSec * 1.5 + bu.phase) * 0.1;
    }

    // Solar Rings
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      r.flash = Math.max(0, r.flash - dt * 2.2);
      const isNext = activeRingIdx === i;
      const pulse = 1 + (isNext ? Math.sin(timeSec * 5.0) * 0.055 : 0) + r.flash * 0.18;
      r.group.scale.setScalar(pulse);
      r.outerMesh.rotation.z = timeSec * (r.cleared ? 0.4 : 0.85) + i * 0.3;

      if (r.cleared) {
        r.innerMat.color.copy(_cAqua);
        r.innerMat.emissive.copy(_cAqua);
        r.innerMat.emissiveIntensity = 0.85 + r.flash * 2.5;
        r.innerMat.opacity = 0.52;
      } else if (isNext) {
        r.innerMat.color.copy(_cNext);
        r.innerMat.emissive.copy(_cNext);
        r.innerMat.emissiveIntensity = 2.0 + Math.sin(timeSec * 6) * 0.4;
        r.innerMat.opacity = 0.96;
      } else {
        r.innerMat.color.copy(_cGold);
        r.innerMat.emissive.copy(_cGold);
        r.innerMat.emissiveIntensity = 1.3;
        r.innerMat.opacity = 0.86;
      }
    }

    // Floating Relics
    for (let i = 0; i < relics.length; i++) {
      const rel = relics[i];
      if (rel.collected) continue;
      rel.group.position.y = rel.baseY + Math.sin(timeSec * 2.2 + i) * 0.9;
      rel.group.rotation.y += dt * 1.15;
      rel.group.children[1].rotation.z += dt * 1.4;
      rel.group.children[2].rotation.x -= dt * 1.2;
    }

    // Swirling Updraft Columns
    for (let i = 0; i < updraftGroups.length; i++) {
      updraftGroups[i].rotation.y += dt * (1.25 + i * 0.15);
    }
  };

  const dispose = () => {
    for (const d of disposables) d.dispose();
  };

  return { group, beacons, rings, relics, update, dispose };
}
