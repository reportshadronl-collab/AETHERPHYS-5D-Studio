import * as THREE from 'three';
import { getSharedSoftGlowTexture } from './PbrTextureLibrary';
import { createBikeshareBicycle } from './ProceduralModels';
import type { ViewCullingContext } from './RenderCullingAndPool';
import type {
  CityDefinition,
  HazardZoneId,
  HazardZoneInfo,
  OpticalFilterMode,
  PolygonOverlayStyle,
  RescueMissionState,
  WeatherMode,
  WildlifeSpeciesInfo,
  WorldLayersConfig,
} from './types';

export const WILDLIFE_CATALOG: Record<string, WildlifeSpeciesInfo> = {
  gaviota: {
    id: 'gaviota',
    commonName: 'Gaviota Atlántica',
    scientificName: 'Larus michahellis',
    biome: 'Costa y bahías urbanas',
    fact: 'Aprovecha las corrientes térmicas ascendentes entre edificios y acantilados para planear kilómetros sin batir las alas.',
  },
  halcon: {
    id: 'halcon',
    commonName: 'Halcón Peregrino',
    scientificName: 'Falco peregrinus',
    biome: 'Cumbres y rascacielos',
    fact: 'El ave más rápida del planeta; anida en cornisas elevadas de grandes metrópolis de todo el mundo.',
  },
  ballena: {
    id: 'ballena',
    commonName: 'Ballena Jorobada',
    scientificName: 'Megaptera novaeangliae',
    biome: 'Océanos y aguas costeras',
    fact: 'Realiza migraciones de hasta 8.000 km cada año guiándose por el campo magnético terrestre y la temperatura marina.',
  },
  ciervo: {
    id: 'ciervo',
    commonName: 'Ciervo Común',
    scientificName: 'Cervus elaphus',
    biome: 'Parques y reservas forestales',
    fact: 'Especie clave en bosques templados que favorece la regeneración del sotobosque y la biodiversidad vegetal.',
  },
};

interface AnimatedBird {
  root: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  centerX: number;
  centerZ: number;
  radius: number;
  altitude: number;
  angle: number;
  speed: number;
  flapOffset: number;
  species: WildlifeSpeciesInfo;
}

interface AnimatedWhale {
  root: THREE.Group;
  tail: THREE.Group;
  spout: THREE.Points;
  centerX: number;
  centerZ: number;
  radius: number;
  angle: number;
  speed: number;
  species: WildlifeSpeciesInfo;
}

interface AnimatedDeer {
  root: THREE.Group;
  legs: THREE.Mesh[];
  centerX: number;
  centerZ: number;
  radius: number;
  angle: number;
  speed: number;
  species: WildlifeSpeciesInfo;
}

export interface WildlifeTrackTarget {
  object: THREE.Object3D;
  species: WildlifeSpeciesInfo;
}

function createRecentImageryTexture(kind: 'wildfire' | 'flood' | 'seismic' | 'urban'): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  if (kind === 'wildfire') {
    const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 118);
    grad.addColorStop(0, 'rgba(251, 146, 60, 0.72)');
    grad.addColorStop(0.38, 'rgba(180, 83, 9, 0.56)');
    grad.addColorStop(0.72, 'rgba(55, 65, 81, 0.42)');
    grad.addColorStop(1, 'rgba(20, 83, 45, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(128, 128, 92, 0, Math.PI * 2);
    ctx.stroke();
  } else if (kind === 'flood') {
    const grad = ctx.createRadialGradient(128, 128, 14, 128, 128, 120);
    grad.addColorStop(0, 'rgba(14, 165, 233, 0.62)');
    grad.addColorStop(0.55, 'rgba(2, 132, 199, 0.44)');
    grad.addColorStop(1, 'rgba(3, 105, 161, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
    ctx.lineWidth = 1.5;
    for (const r of [42, 76, 104]) {
      ctx.beginPath();
      ctx.arc(128, 128, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    // Civic / Urban high-res ortho tile calibration border + NDVI/surface scanlines
    ctx.fillStyle = kind === 'seismic' ? 'rgba(16, 185, 129, 0.18)' : 'rgba(56, 189, 248, 0.14)';
    ctx.fillRect(10, 10, size - 20, size - 20);
    ctx.strokeStyle = kind === 'seismic' ? 'rgba(52, 211, 153, 0.65)' : 'rgba(125, 211, 252, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(12, 12, size - 24, size - 24);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
    ctx.lineWidth = 1;
    for (let g = 32; g < size - 20; g += 32) {
      ctx.beginPath();
      ctx.moveTo(g, 12);
      ctx.lineTo(g, size - 12);
      ctx.moveTo(12, g);
      ctx.lineTo(size - 12, g);
      ctx.stroke();
    }
  }

  // Corner orthophoto registration fiducials
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
  ctx.lineWidth = 2;
  for (const [cx, cy, sx, sy] of [
    [18, 18, 1, 1],
    [size - 18, 18, -1, 1],
    [18, size - 18, 1, -1],
    [size - 18, size - 18, -1, -1],
  ]) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * 14, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + sy * 14);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createZonePolygonOverlayTexture(style: PolygonOverlayStyle): THREE.CanvasTexture | null {
  if (style === 'TINT') return null;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  if (style === 'ORTHO') {
    ctx.fillStyle = 'rgba(14, 165, 233, 0.16)';
    ctx.fillRect(10, 10, size - 20, size - 20);
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.36)';
    ctx.lineWidth = 1;
    for (let i = 16; i < size - 16; i += 28) {
      ctx.beginPath();
      ctx.moveTo(i, 12);
      ctx.lineTo(i, size - 12);
      ctx.moveTo(12, i);
      ctx.lineTo(size - 12, i);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.8)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(12, 12, size - 24, size - 24);
  } else if (style === 'CONTOUR') {
    ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
    ctx.fillRect(12, 12, size - 24, size - 24);
    ctx.strokeStyle = 'rgba(110, 231, 183, 0.72)';
    ctx.lineWidth = 1.8;
    for (const r of [24, 48, 72, 96, 118]) {
      ctx.beginPath();
      ctx.ellipse(128, 128, r, r * 0.85, 0.4, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (style === 'CLIP') {
    const grad = ctx.createRadialGradient(128, 128, 52, 128, 128, 128);
    grad.addColorStop(0, 'rgba(2, 6, 23, 0.02)');
    grad.addColorStop(0.7, 'rgba(15, 23, 42, 0.48)');
    grad.addColorStop(0.95, 'rgba(250, 204, 21, 0.85)');
    grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class WorldEventsAndWildlife {
  public root = new THREE.Group();
  private eventsGroup = new THREE.Group();
  private imageryGroup = new THREE.Group();
  private thermalLocalGroup = new THREE.Group();
  private infraGroup = new THREE.Group();
  private wildlifeGroup = new THREE.Group();

  private city: CityDefinition;
  private glowTex: THREE.CanvasTexture;
  private disposables: Array<{ dispose: () => void }> = [];

  // Wildfire & Water-Bomber Rescue
  private fireCenter = new THREE.Vector3();
  private fireCluster = new THREE.Group();
  private flameMeshes: THREE.Mesh[] = [];
  private emberMat!: THREE.MeshBasicMaterial;
  private smokePoints!: THREE.Points;
  private smokePos!: Float32Array;
  private smokeAge!: Float32Array;
  private smokeCount = 120;

  // Water Drop Splash Mist
  private dropMistPoints!: THREE.Points;
  private dropMistPos!: Float32Array;
  private dropMistAge = 99;
  private dropMistOrigin = new THREE.Vector3();

  // Hydroelectric Dam & Cascade
  private damPos = new THREE.Vector3();
  private reservoirCenter = new THREE.Vector3();
  private cascadePoints!: THREE.Points;
  private cascadePos!: Float32Array;
  private cascadeCount = 140;

  // Humanitarian Relief Pad inside open Civic Plaza edge
  private aidPos = new THREE.Vector3(-19, 0.22, 19);
  private aidRing!: THREE.Mesh;
  private aidBeacon!: THREE.Mesh;
  private seismicCooldown = 14;

  // River / Coastal Flood Monitoring Zone & Selected Zone Cartographic Polygon Highlighter
  private floodCenter = new THREE.Vector3();
  private floodWaterMesh!: THREE.Mesh;
  private floodRingMesh!: THREE.Mesh;
  private zoneSelectionRing!: THREE.Mesh;
  private zonePolygonOverlayMesh!: THREE.Mesh;
  private zonePolygonOverlayMat!: THREE.MeshBasicMaterial;
  private zonePolygonStyle: PolygonOverlayStyle = 'TINT';
  private zoneStyleTextures: Partial<Record<PolygonOverlayStyle, THREE.CanvasTexture>> = {};
  private selectedZoneId: HazardZoneId | null = null;
  private recentImageryEnabled = true;
  private thermalAtmoEnabled = true;
  private thermalRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number; center: THREE.Vector3 }> = [];
  private currentOpticalMode: OpticalFilterMode = 'NORMAL';
  private imagerySwatches: Array<{
    zone: HazardZoneId | 'urban';
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    center: THREE.Vector3;
    radius: number;
  }> = [];
  private currentFloodScale = 1.0;

  // Bikeshare stations spaced around Civic Plaza & inner avenues
  private bikeshareSpots: THREE.Vector3[] = [
    new THREE.Vector3(18, 0.18, 18),
    new THREE.Vector3(-28, 0.18, 12),
    new THREE.Vector3(64, 0.18, -64),
  ];

  // Wildlife
  private birds: AnimatedBird[] = [];
  private whales: AnimatedWhale[] = [];
  private deer: AnimatedDeer[] = [];
  private wildlifeTargets: WildlifeTrackTarget[] = [];

  // State
  private fireIntensity = 1.0; // 0..1
  private fireRespawnTimer = 0;
  public rescue: RescueMissionState = {
    fireRemainingPct: 100,
    firesExtinguished: 0,
    waterLoadPct: 0,
    canScoopWater: false,
    nearFireZone: false,
    seismicAlertActive: true,
    aidDeliveredCount: 0,
    nearAidZone: false,
  };

  constructor(city: CityDefinition, isSoftwareGl: boolean) {
    this.city = city;
    this.glowTex = getSharedSoftGlowTexture();

    this.root.add(this.eventsGroup, this.imageryGroup, this.thermalLocalGroup, this.infraGroup, this.wildlifeGroup);

    // Coordinates synchronized with excluded reserve sectors in CityWorldBuilder
    if (city.coastSide === 'east') {
      this.fireCenter.set(-340, 0.1, -228);
      this.damPos.set(-330, 0, 228);
      this.reservoirCenter.set(-375, 0, 228);
      this.floodCenter.set(280, 0.2, -152);
    } else if (city.coastSide === 'west') {
      this.fireCenter.set(340, 0.1, 228);
      this.damPos.set(330, 0, -228);
      this.reservoirCenter.set(375, 0, -228);
      this.floodCenter.set(-280, 0.2, 152);
    } else if (city.coastSide === 'south') {
      this.fireCenter.set(-340, 0.1, -228);
      this.damPos.set(330, 0, -228);
      this.reservoirCenter.set(375, 0, -228);
      this.floodCenter.set(-152, 0.2, 280);
    } else {
      // Inland cities
      this.fireCenter.set(340, 0.1, -228);
      this.damPos.set(-330, 0, -228);
      this.reservoirCenter.set(-375, 0, -228);
      this.floodCenter.set(-228, 0.2, 275);
    }

    this.buildWildfirePerimeter();
    this.buildHumanitarianZone();
    this.buildFloodZone();
    this.buildZoneSelectionHighlighter();
    this.buildRecentImageryOverlays();
    this.buildLocalThermalAtmosphere();
    this.buildHydroelectricDam(isSoftwareGl);
    this.buildBikeshareStations();
    this.buildWildlife();
  }

  private buildWildfirePerimeter(): void {
    this.fireCluster.position.copy(this.fireCenter);
    this.eventsGroup.add(this.fireCluster);

    // Charred woodland perimeter ring + glowing ember bed
    const ringGeo = new THREE.RingGeometry(11.5, 17.5, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xea580c,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.22;
    this.fireCluster.add(ring);

    const bedGeo = new THREE.CircleGeometry(14.0, 24);
    bedGeo.rotateX(-Math.PI / 2);
    this.emberMat = new THREE.MeshBasicMaterial({
      color: 0xff5722,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const bed = new THREE.Mesh(bedGeo, this.emberMat);
    bed.position.y = 0.18;
    this.fireCluster.add(bed);
    this.disposables.push(ringGeo, ringMat, bedGeo, this.emberMat);

    // Woodland trees around perimeter
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.92 });
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x2d4a2b, roughness: 0.85 });
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 4.2, 8);
    const coneGeo = new THREE.ConeGeometry(2.2, 6.2, 10);
    this.disposables.push(trunkMat, pineMat, trunkGeo, coneGeo);

    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const dist = 10 + (i % 3) * 3.5;
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;
      const tr = new THREE.Mesh(trunkGeo, trunkMat);
      tr.position.set(tx, 2.1, tz);
      const cn = new THREE.Mesh(coneGeo, pineMat);
      cn.position.set(tx, 6.0, tz);
      this.fireCluster.add(tr, cn);
    }

    // Dynamic flame tongues
    const flameGeo = new THREE.ConeGeometry(1.4, 5.2, 8);
    flameGeo.translate(0, 2.6, 0);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xff9100,
      transparent: true,
      opacity: 0.88,
    });
    this.disposables.push(flameGeo, flameMat);

    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const r = i === 0 ? 0 : 3.2 + (i % 3) * 2.4;
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(Math.cos(a) * r, 0.2, Math.sin(a) * r);
      flame.scale.setScalar(0.8 + (i % 3) * 0.35);
      this.fireCluster.add(flame);
      this.flameMeshes.push(flame);
    }

    // Volumetric wind-tilted smoke & ember plume
    this.smokePos = new Float32Array(this.smokeCount * 3);
    this.smokeAge = new Float32Array(this.smokeCount);
    for (let i = 0; i < this.smokeCount; i++) {
      this.smokeAge[i] = Math.random();
      this.smokePos[i * 3] = this.fireCenter.x + (Math.random() - 0.5) * 11;
      this.smokePos[i * 3 + 1] = 1 + this.smokeAge[i] * 38;
      this.smokePos[i * 3 + 2] = this.fireCenter.z + (Math.random() - 0.5) * 11;
    }
    const smokeGeo = new THREE.BufferGeometry();
    smokeGeo.setAttribute('position', new THREE.BufferAttribute(this.smokePos, 3));
    const smokeMat = new THREE.PointsMaterial({
      size: 6.2,
      map: this.glowTex,
      color: 0x475569,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.smokePoints = new THREE.Points(smokeGeo, smokeMat);
    this.smokePoints.frustumCulled = false;
    this.eventsGroup.add(this.smokePoints);
    this.disposables.push(smokeGeo, smokeMat);

    // Water-bomb drop mist burst
    const dropCount = 90;
    this.dropMistPos = new Float32Array(dropCount * 3);
    const dropGeo = new THREE.BufferGeometry();
    dropGeo.setAttribute('position', new THREE.BufferAttribute(this.dropMistPos, 3));
    const dropMat = new THREE.PointsMaterial({
      size: 3.6,
      map: this.glowTex,
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.dropMistPoints = new THREE.Points(dropGeo, dropMat);
    this.dropMistPoints.frustumCulled = false;
    this.dropMistPoints.visible = false;
    this.eventsGroup.add(this.dropMistPoints);
    this.disposables.push(dropGeo, dropMat);
  }

  private buildHumanitarianZone(): void {
    const padGroup = new THREE.Group();
    padGroup.position.copy(this.aidPos);

    const padBaseGeo = new THREE.CylinderGeometry(4.2, 4.5, 0.16, 24);
    const padBaseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.2 });
    padGroup.add(new THREE.Mesh(padBaseGeo, padBaseMat));

    const ringGeo = new THREE.RingGeometry(3.3, 3.9, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.aidRing = new THREE.Mesh(ringGeo, ringMat);
    this.aidRing.position.y = 0.12;
    padGroup.add(this.aidRing);

    // Sculpted humanitarian dome tent + supply crates
    const tentMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
    const crossMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.5 });
    const tentGeo = new THREE.SphereGeometry(1.9, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const tent = new THREE.Mesh(tentGeo, tentMat);
    tent.scale.set(1.2, 0.9, 1.5);
    tent.position.set(-1.6, 0.1, -1.2);
    padGroup.add(tent);

    const crateGeo = new THREE.BoxGeometry(0.95, 0.75, 0.95);
    const crate = new THREE.Mesh(crateGeo, crossMat);
    crate.position.set(1.9, 0.45, 1.2);
    padGroup.add(crate);

    const beaconGeo = new THREE.CylinderGeometry(0.18, 0.55, 22, 12, 1, true);
    const beaconMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.aidBeacon = new THREE.Mesh(beaconGeo, beaconMat);
    this.aidBeacon.position.y = 11.2;
    padGroup.add(this.aidBeacon);

    this.eventsGroup.add(padGroup);
    this.disposables.push(padBaseGeo, padBaseMat, ringGeo, ringMat, tentMat, crossMat, tentGeo, crateGeo, beaconGeo, beaconMat);
  }

  private buildFloodZone(): void {
    const g = new THREE.Group();
    g.position.copy(this.floodCenter);

    const waterGeo = new THREE.CircleGeometry(21, 32).rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.45,
      roughness: 0.1,
      metalness: 0.2,
      clearcoat: 0.9,
      depthWrite: false,
    });
    this.floodWaterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.floodWaterMesh.position.y = 0.24;
    g.add(this.floodWaterMesh);

    const ringGeo = new THREE.RingGeometry(20.2, 22.4, 36).rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.floodRingMesh = new THREE.Mesh(ringGeo, ringMat);
    this.floodRingMesh.position.y = 0.28;
    g.add(this.floodRingMesh);

    this.eventsGroup.add(g);
    this.disposables.push(waterGeo, waterMat, ringGeo, ringMat);
  }

  private buildZoneSelectionHighlighter(): void {
    const selGeo = new THREE.RingGeometry(23.5, 26.2, 8).rotateX(-Math.PI / 2);
    const selMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.zoneSelectionRing = new THREE.Mesh(selGeo, selMat);
    this.zoneSelectionRing.position.y = 0.42;
    this.zoneSelectionRing.rotation.y = Math.PI / 8;
    this.zoneSelectionRing.visible = false;
    this.eventsGroup.add(this.zoneSelectionRing);

    const polyGeo = new THREE.PlaneGeometry(54, 54);
    polyGeo.rotateX(-Math.PI / 2);
    this.zonePolygonOverlayMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.zonePolygonOverlayMesh = new THREE.Mesh(polyGeo, this.zonePolygonOverlayMat);
    this.zonePolygonOverlayMesh.position.y = 0.34;
    this.zonePolygonOverlayMesh.visible = false;
    this.eventsGroup.add(this.zonePolygonOverlayMesh);

    this.disposables.push(selGeo, selMat, polyGeo, this.zonePolygonOverlayMat);
  }

  private buildLocalThermalAtmosphere(): void {
    const ringGeo = new THREE.RingGeometry(14, 17.5, 32).rotateX(-Math.PI / 2);
    this.disposables.push(ringGeo);

    const anchors = [
      new THREE.Vector3(0, 0, 0), // Civic heat-island thermal core
      this.fireCenter.clone(),   // Wildfire convective updraft column
    ];

    anchors.forEach((center, aIdx) => {
      for (let i = 0; i < 3; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: aIdx === 1 ? 0xf97316 : 0x38bdf8,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(ringGeo, mat);
        mesh.position.set(center.x, 8 + i * 18, center.z);
        this.thermalLocalGroup.add(mesh);
        this.thermalRings.push({
          mesh,
          mat,
          phase: i * 0.33 + aIdx * 0.2,
          center: center.clone(),
        });
        this.disposables.push(mat);
      }
    });
  }

  public setZonePolygonStyle(style: PolygonOverlayStyle): void {
    this.zonePolygonStyle = style;
    if (style !== 'TINT' && !this.zoneStyleTextures[style]) {
      const tex = createZonePolygonOverlayTexture(style);
      if (tex) {
        this.zoneStyleTextures[style] = tex;
        this.disposables.push(tex);
      }
    }
    this.zonePolygonOverlayMat.map = style === 'TINT' ? null : (this.zoneStyleTextures[style] ?? null);
    this.zonePolygonOverlayMat.color.setHex(style === 'TINT' ? 0xfacc15 : 0xffffff);
    this.zonePolygonOverlayMat.opacity = style === 'TINT' ? 0.24 : style === 'CLIP' ? 0.65 : 0.7;
    this.zonePolygonOverlayMat.needsUpdate = true;
  }

  public getZonePolygonStyle(): PolygonOverlayStyle {
    return this.zonePolygonStyle;
  }

  public setOpticalMode(mode: OpticalFilterMode): void {
    this.currentOpticalMode = mode;
  }

  private buildRecentImageryOverlays(): void {
    const specs: Array<{
      zone: HazardZoneId | 'urban';
      kind: 'wildfire' | 'flood' | 'seismic' | 'urban';
      center: THREE.Vector3;
      size: number;
      y: number;
    }> = [
      { zone: 'wildfire', kind: 'wildfire', center: this.fireCenter, size: 54, y: 0.30 },
      { zone: 'flood', kind: 'flood', center: this.floodCenter, size: 58, y: 0.31 },
      { zone: 'seismic', kind: 'seismic', center: this.aidPos, size: 42, y: 0.32 },
      { zone: 'urban', kind: 'urban', center: new THREE.Vector3(0, 0, 0), size: 96, y: 0.29 },
    ];

    for (const spec of specs) {
      const tex = createRecentImageryTexture(spec.kind);
      const geo = new THREE.PlaneGeometry(spec.size, spec.size);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(spec.center.x, spec.y, spec.center.z);
      this.imageryGroup.add(mesh);
      this.disposables.push(tex, geo, mat);

      this.imagerySwatches.push({
        zone: spec.zone,
        mesh,
        mat,
        center: spec.center.clone(),
        radius: spec.size * 0.62,
      });
    }
  }

  public getImageryLayerLabel(timelineOffsetHours: number): string {
    if (!this.recentImageryEnabled) return 'Superposición desactivada';
    const zoneTag =
      this.selectedZoneId === 'wildfire'
        ? 'Térmica Forestal'
        : this.selectedZoneId === 'flood'
          ? 'Batimetría Fluvial'
          : this.selectedZoneId === 'seismic'
            ? 'Ortofoto Base Civil'
            : `Ortofoto ${this.city.name}`;
    const timeTag =
      Math.abs(timelineOffsetHours) > 0.2
        ? ` (${timelineOffsetHours >= 0 ? '+' : ''}${timelineOffsetHours.toFixed(1)}h)`
        : ' (Tiempo Real)';
    return `${zoneTag}${timeTag}`;
  }

  public setSelectedZone(zoneId: HazardZoneId | null): void {
    this.selectedZoneId = zoneId;
    if (!zoneId || zoneId === 'cyclone') {
      this.zoneSelectionRing.visible = false;
      this.zonePolygonOverlayMesh.visible = false;
      return;
    }
    this.zoneSelectionRing.visible = true;
    this.zonePolygonOverlayMesh.visible = true;
    const target =
      zoneId === 'wildfire' ? this.fireCenter : zoneId === 'flood' ? this.floodCenter : this.aidPos;
    this.zoneSelectionRing.position.set(target.x, 0.45, target.z);
    this.zonePolygonOverlayMesh.position.set(target.x, 0.34, target.z);
  }

  public getCityZones(timelineOffsetHours: number, weather: WeatherMode): HazardZoneInfo[] {
    const fire4DScale = THREE.MathUtils.clamp(1 + timelineOffsetHours * 0.05, 0.65, 1.45);
    const fireSev = Math.round(THREE.MathUtils.clamp(this.fireIntensity * fire4DScale * 100, 0, 100));
    const floodWeatherMod = weather === 'STORM' ? 1.38 : weather === 'RAIN' ? 1.15 : 0.82;
    const flood4DMod = THREE.MathUtils.clamp(floodWeatherMod + Math.max(-0.25, timelineOffsetHours * 0.055), 0.55, 1.65);
    const floodSev = Math.round(THREE.MathUtils.clamp(flood4DMod * 56, 15, 98));
    const phaseText =
      timelineOffsetHours < -0.2
        ? `Histórico (${timelineOffsetHours.toFixed(1)}h)`
        : timelineOffsetHours > 0.2
          ? `Proyección (+${timelineOffsetHours.toFixed(1)}h)`
          : 'Tiempo Real';

    return [
      {
        id: 'wildfire',
        name: `Perímetro Forestal ${this.city.name}`,
        kindLabel: 'Incendio Forestal',
        cityId: this.city.id,
        areaKm2: Number((1.4 * Math.max(0.15, this.fireIntensity) * fire4DScale).toFixed(2)),
        radiusKm: Number((0.68 * fire4DScale).toFixed(2)),
        severityPct: fireSev,
        phase4DLabel: phaseText,
        description: 'Foco forestal activo con columna de humo orientada por viento; extinguible con hidroavión.',
        localX: this.fireCenter.x,
        localZ: this.fireCenter.z,
      },
      {
        id: 'flood',
        name: `Llanura Fluvial / Costera`,
        kindLabel: 'Inundación Controlada',
        cityId: this.city.id,
        areaKm2: Number((2.1 * flood4DMod).toFixed(2)),
        radiusKm: Number((0.82 * flood4DMod).toFixed(2)),
        severityPct: floodSev,
        phase4DLabel: phaseText,
        description: 'Monitorización hidrológica de crecida y marea; su lámina responde al clima y avance 4D.',
        localX: this.floodCenter.x,
        localZ: this.floodCenter.z,
      },
      {
        id: 'seismic',
        name: `Base Humanitaria y Sismo`,
        kindLabel: 'Rescate Civil',
        cityId: this.city.id,
        areaKm2: 0.45,
        radiusKm: 0.38,
        severityPct: this.rescue.seismicAlertActive ? 72 : 18,
        phase4DLabel: phaseText,
        description: 'Zona de aterrizaje y entrega de suministros de emergencia para brigadas civiles.',
        localX: this.aidPos.x,
        localZ: this.aidPos.z,
      },
    ];
  }

  private buildHydroelectricDam(isSoftwareGl: boolean): void {
    const damGroup = new THREE.Group();
    damGroup.position.copy(this.damPos);
    // Face reservoir outward
    if (this.reservoirCenter.x < this.damPos.x) {
      damGroup.rotation.y = Math.PI / 2;
    } else {
      damGroup.rotation.y = -Math.PI / 2;
    }

    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.78, metalness: 0.1 });
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x0284c7,
      roughness: 0.08,
      metalness: 0.2,
      clearcoat: 1.0,
    });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.85 });

    // Concrete curved gravity dam wall + buttress piers
    const wallGeo = new THREE.BoxGeometry(34, 11.5, 4.2);
    const wall = new THREE.Mesh(wallGeo, concreteMat);
    wall.position.y = 5.75;
    wall.castShadow = !isSoftwareGl;
    wall.receiveShadow = !isSoftwareGl;
    damGroup.add(wall);

    const pierGeo = new THREE.BoxGeometry(1.6, 12.2, 6.2);
    for (let x = -14; x <= 14; x += 7) {
      const pier = new THREE.Mesh(pierGeo, concreteMat);
      pier.position.set(x, 6.1, 0.6);
      damGroup.add(pier);
    }

    // Spillway gates & powerhouse
    const gateGeo = new THREE.BoxGeometry(4.4, 3.8, 0.5);
    for (const gx of [-10.5, -3.5, 3.5, 10.5]) {
      const gate = new THREE.Mesh(gateGeo, steelMat);
      gate.position.set(gx, 8.2, 2.25);
      damGroup.add(gate);
    }

    // Upstream turquoise reservoir basin
    const resGeo = new THREE.PlaneGeometry(46, 38);
    resGeo.rotateX(-Math.PI / 2);
    const resMesh = new THREE.Mesh(resGeo, waterMat);
    resMesh.position.set(0, 9.2, -20);
    damGroup.add(resMesh);

    // Downstream tailrace basin
    const tailGeo = new THREE.PlaneGeometry(42, 22);
    tailGeo.rotateX(-Math.PI / 2);
    const tailMesh = new THREE.Mesh(tailGeo, waterMat);
    tailMesh.position.set(0, 0.25, 13);
    damGroup.add(tailMesh);

    // Animated cascading spillway waterfall spray particles
    this.cascadePos = new Float32Array(this.cascadeCount * 3);
    for (let i = 0; i < this.cascadeCount; i++) {
      this.cascadePos[i * 3] = (Math.random() - 0.5) * 24;
      this.cascadePos[i * 3 + 1] = 0.5 + Math.random() * 9.2;
      this.cascadePos[i * 3 + 2] = 2.4 + Math.random() * 2.5;
    }
    const casGeo = new THREE.BufferGeometry();
    casGeo.setAttribute('position', new THREE.BufferAttribute(this.cascadePos, 3));
    const casMat = new THREE.PointsMaterial({
      size: 2.1,
      map: this.glowTex,
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.cascadePoints = new THREE.Points(casGeo, casMat);
    this.cascadePoints.frustumCulled = false;
    damGroup.add(this.cascadePoints);

    this.infraGroup.add(damGroup);
    this.disposables.push(concreteMat, waterMat, steelMat, wallGeo, pierGeo, gateGeo, resGeo, tailGeo, casGeo, casMat);
  }

  private buildBikeshareStations(): void {
    const kioskMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.7 });
    const screenMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.2,
    });
    const kioskGeo = new THREE.BoxGeometry(0.42, 2.2, 0.75);
    const dockBarGeo = new THREE.BoxGeometry(4.8, 0.14, 0.45);
    this.disposables.push(kioskMat, screenMat, kioskGeo, dockBarGeo);

    for (const spot of this.bikeshareSpots) {
      const station = new THREE.Group();
      station.position.copy(spot);

      const kiosk = new THREE.Mesh(kioskGeo, kioskMat);
      kiosk.position.set(-2.6, 1.1, 0);
      station.add(kiosk);

      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.65, 0.5), screenMat);
      screen.position.set(-2.6, 1.55, 0);
      station.add(screen);

      const dockBar = new THREE.Mesh(dockBarGeo, kioskMat);
      dockBar.position.set(0.3, 0.07, 0);
      station.add(dockBar);

      for (let b = 0; b < 3; b++) {
        const bike = createBikeshareBicycle(0x0ea5e9);
        bike.group.position.set(-1.1 + b * 1.35, 0, 0.25);
        station.add(bike.group);
      }

      this.infraGroup.add(station);
    }
  }

  private buildWildlife(): void {
    // 1. Soaring Bird Flocks (Seagulls + Peregrine Falcons)
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
    const falconMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45 });
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 });
    const bodyGeo = new THREE.ConeGeometry(0.14, 0.72, 8);
    bodyGeo.rotateX(Math.PI / 2);
    const wingGeo = new THREE.BoxGeometry(0.75, 0.03, 0.26);
    wingGeo.translate(0.38, 0, 0);
    this.disposables.push(whiteMat, falconMat, beakMat, bodyGeo, wingGeo);

    for (let i = 0; i < 8; i++) {
      const isFalcon = i >= 5;
      const species = isFalcon ? WILDLIFE_CATALOG.halcon : WILDLIFE_CATALOG.gaviota;
      const mat = isFalcon ? falconMat : whiteMat;

      const root = new THREE.Group();
      root.add(new THREE.Mesh(bodyGeo, mat));
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 6), beakMat);
      beak.rotation.x = Math.PI / 2;
      beak.position.z = 0.42;
      root.add(beak);

      const leftWing = new THREE.Group();
      const lwMesh = new THREE.Mesh(wingGeo, mat);
      lwMesh.scale.x = -1;
      leftWing.add(lwMesh);
      root.add(leftWing);

      const rightWing = new THREE.Group();
      rightWing.add(new THREE.Mesh(wingGeo, mat));
      root.add(rightWing);

      root.scale.setScalar(1.35);
      this.wildlifeGroup.add(root);
      this.birds.push({
        root,
        leftWing,
        rightWing,
        centerX: (i % 3 - 1) * 95,
        centerZ: (Math.floor(i / 3) - 1) * 85,
        radius: 48 + i * 16,
        altitude: 52 + (i % 4) * 14,
        angle: i * 0.9,
        speed: 0.36 + (i % 3) * 0.08,
        flapOffset: i * 1.4,
        species,
      });
      this.wildlifeTargets.push({ object: root, species });
    }

    // 2. Humpback Whales (in coastal waters or reservoir lake)
    const whaleMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e3a5f,
      roughness: 0.22,
      metalness: 0.15,
      clearcoat: 0.85,
    });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4 });
    const whalePts: THREE.Vector2[] = [
      new THREE.Vector2(0, 3.6),
      new THREE.Vector2(0.75, 2.8),
      new THREE.Vector2(1.05, 1.1),
      new THREE.Vector2(0.85, -1.1),
      new THREE.Vector2(0.35, -3.1),
      new THREE.Vector2(0.15, -3.8),
    ];
    const whaleBodyGeo = new THREE.LatheGeometry(whalePts, 14);
    whaleBodyGeo.rotateX(Math.PI / 2);
    const flukeGeo = new THREE.BoxGeometry(2.6, 0.12, 0.85);
    const flipperGeo = new THREE.BoxGeometry(2.2, 0.08, 0.55);
    const spoutMat = new THREE.PointsMaterial({
      size: 1.8,
      map: this.glowTex,
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.disposables.push(whaleMat, bellyMat, whaleBodyGeo, flukeGeo, flipperGeo, spoutMat);

    for (let w = 0; w < 2; w++) {
      const root = new THREE.Group();
      const body = new THREE.Mesh(whaleBodyGeo, whaleMat);
      body.scale.set(1.0, 0.88, 1.0);
      root.add(body);

      for (const sx of [-1.2, 1.2]) {
        const flip = new THREE.Mesh(flipperGeo, bellyMat);
        flip.position.set(sx, -0.25, 0.6);
        flip.rotation.y = sx > 0 ? -0.45 : 0.45;
        root.add(flip);
      }

      const tail = new THREE.Group();
      tail.position.set(0, 0, -3.6);
      tail.add(new THREE.Mesh(flukeGeo, whaleMat));
      root.add(tail);

      const spoutArr = new Float32Array(18 * 3);
      for (let s = 0; s < 18; s++) {
        spoutArr[s * 3] = (Math.random() - 0.5) * 0.6;
        spoutArr[s * 3 + 1] = 0.9 + (s / 18) * 3.8;
        spoutArr[s * 3 + 2] = 2.4 + (Math.random() - 0.5) * 0.6;
      }
      const spoutGeo = new THREE.BufferGeometry();
      spoutGeo.setAttribute('position', new THREE.BufferAttribute(spoutArr, 3));
      const spout = new THREE.Points(spoutGeo, spoutMat);
      root.add(spout);
      this.disposables.push(spoutGeo);

      let cx = 0;
      let cz = 410;
      if (this.city.coastSide === 'east') {
        cx = 410 + w * 48;
        cz = (w - 0.5) * 95;
      } else if (this.city.coastSide === 'west') {
        cx = -410 - w * 48;
        cz = (w - 0.5) * 95;
      } else if (this.city.coastSide === 'south') {
        cx = (w - 0.5) * 110;
        cz = 410 + w * 45;
      } else {
        // Inland reservoir sanctuary
        cx = this.reservoirCenter.x;
        cz = this.reservoirCenter.z;
      }

      this.wildlifeGroup.add(root);
      this.whales.push({
        root,
        tail,
        spout,
        centerX: cx,
        centerZ: cz,
        radius: this.city.hasCoastline ? 45 + w * 14 : 16,
        angle: w * Math.PI,
        speed: 0.2 + w * 0.05,
        species: WILDLIFE_CATALOG.ballena,
      });
      this.wildlifeTargets.push({ object: root, species: WILDLIFE_CATALOG.ballena });
    }

    // 3. Parkland Deer
    const deerMat = new THREE.MeshStandardMaterial({ color: 0x9a6b42, roughness: 0.78 });
    const antlerMat = new THREE.MeshStandardMaterial({ color: 0xe7d9c4, roughness: 0.65 });
    const deerBodyGeo = new THREE.CapsuleGeometry(0.28, 0.78, 4, 8);
    deerBodyGeo.rotateX(Math.PI / 2);
    const deerNeckGeo = new THREE.CylinderGeometry(0.11, 0.16, 0.52, 8);
    const deerHeadGeo = new THREE.ConeGeometry(0.14, 0.34, 8);
    deerHeadGeo.rotateX(Math.PI / 2);
    const deerLegGeo = new THREE.CylinderGeometry(0.045, 0.035, 0.68, 6);
    deerLegGeo.translate(0, -0.34, 0);
    this.disposables.push(deerMat, antlerMat, deerBodyGeo, deerNeckGeo, deerHeadGeo, deerLegGeo);

    for (let d = 0; d < 3; d++) {
      const root = new THREE.Group();
      const torso = new THREE.Mesh(deerBodyGeo, deerMat);
      torso.position.y = 0.78;
      root.add(torso);

      const neck = new THREE.Mesh(deerNeckGeo, deerMat);
      neck.position.set(0, 1.04, 0.42);
      neck.rotation.x = 0.35;
      root.add(neck);

      const head = new THREE.Mesh(deerHeadGeo, deerMat);
      head.position.set(0, 1.24, 0.62);
      root.add(head);

      const legs: THREE.Mesh[] = [];
      for (const [lx, lz] of [
        [-0.14, 0.34],
        [0.14, 0.34],
        [-0.14, -0.34],
        [0.14, -0.34],
      ]) {
        const leg = new THREE.Mesh(deerLegGeo, deerMat);
        leg.position.set(lx, 0.7, lz);
        root.add(leg);
        legs.push(leg);
      }

      this.wildlifeGroup.add(root);
      this.deer.push({
        root,
        legs,
        centerX: -114 + (d - 1) * 8,
        centerZ: 114 + (d - 1) * 7,
        radius: 8 + d * 2.5,
        angle: d * 2.1,
        speed: 0.35,
        species: WILDLIFE_CATALOG.ciervo,
      });
      this.wildlifeTargets.push({ object: root, species: WILDLIFE_CATALOG.ciervo });
    }
  }

  public applyLayers(layers: WorldLayersConfig): void {
    this.eventsGroup.visible = layers.naturalEvents;
    this.recentImageryEnabled = layers.recentImagery;
    this.imageryGroup.visible = layers.recentImagery;
    this.thermalAtmoEnabled = layers.thermalAtmosphere;
    this.thermalLocalGroup.visible = layers.thermalAtmosphere;
    this.infraGroup.visible = layers.infrastructure;
    this.wildlifeGroup.visible = layers.wildlife;
  }

  public getWildlifeTargets(): WildlifeTrackTarget[] {
    return this.wildlifeTargets;
  }

  private wildlifeProbeTmp = new THREE.Vector3();

  public hasNearbyWildlife(pos: THREE.Vector3, maxRange = 48): boolean {
    if (!this.wildlifeGroup.visible) return false;
    const maxSq = maxRange * maxRange;
    for (let i = 0; i < this.wildlifeTargets.length; i++) {
      this.wildlifeTargets[i].object.getWorldPosition(this.wildlifeProbeTmp);
      if (this.wildlifeProbeTmp.distanceToSquared(pos) <= maxSq) {
        return true;
      }
    }
    return false;
  }

  public evaluatePassiveSighting(pos: THREE.Vector3, maxRange = 28): WildlifeSpeciesInfo[] {
    if (!this.wildlifeGroup.visible) return [];
    const seen: WildlifeSpeciesInfo[] = [];
    const seenIds = new Set<string>();
    const tmp = new THREE.Vector3();
    for (let i = 0; i < this.wildlifeTargets.length; i++) {
      const target = this.wildlifeTargets[i];
      if (seenIds.has(target.species.id)) continue;
      target.object.getWorldPosition(tmp);
      if (tmp.distanceTo(pos) <= maxRange) {
        seenIds.add(target.species.id);
        seen.push(target.species);
      }
    }
    return seen;
  }

  public isNearBikeshare(pos: THREE.Vector3): boolean {
    for (let i = 0; i < this.bikeshareSpots.length; i++) {
      if (this.bikeshareSpots[i].distanceTo(pos) < 6.5) return true;
    }
    return false;
  }

  public tryScoopOrDropWater(pilotPos: THREE.Vector3, manualDrop = false): 'SCOOPED' | 'DROPPED' | 'NONE' {
    if (this.rescue.canScoopWater && this.rescue.waterLoadPct < 100 && !manualDrop) {
      this.rescue.waterLoadPct = Math.min(100, this.rescue.waterLoadPct + 45);
      return 'SCOOPED';
    }

    if ((manualDrop || this.rescue.nearFireZone) && this.rescue.waterLoadPct > 15) {
      this.rescue.waterLoadPct = 0;
      this.dropMistAge = 0;
      this.dropMistOrigin.copy(pilotPos);
      this.dropMistPoints.visible = true;

      const distToFire = Math.hypot(pilotPos.x - this.fireCenter.x, pilotPos.z - this.fireCenter.z);
      if (distToFire < 52 && this.fireIntensity > 0) {
        this.fireIntensity = Math.max(0, this.fireIntensity - 0.52);
        this.rescue.fireRemainingPct = Math.round(this.fireIntensity * 100);
        if (this.fireIntensity <= 0.02) {
          this.fireIntensity = 0;
          this.rescue.fireRemainingPct = 0;
          this.rescue.firesExtinguished += 1;
          this.fireRespawnTimer = 18;
        }
      }
      return 'DROPPED';
    }
    return 'NONE';
  }

  public deliverHumanitarianAid(): boolean {
    if (this.rescue.nearAidZone && this.rescue.seismicAlertActive) {
      this.rescue.aidDeliveredCount += 1;
      this.rescue.seismicAlertActive = false;
      this.seismicCooldown = 22;
      return true;
    }
    return false;
  }

  public update(
    dt: number,
    elapsed: number,
    weather: WeatherMode,
    windStrength: number,
    playerPos: THREE.Vector3,
    isPilot: boolean,
    timelineOffsetHours = 0,
    cullCtx?: ViewCullingContext
  ): void {
    let visibleElements = 0;
    let totalLatentElements = 0;

    // 1. Wildfire respawn & flame animation modulated by 4D timeline offset
    if (this.fireIntensity <= 0 && this.fireRespawnTimer > 0) {
      this.fireRespawnTimer -= dt;
      if (this.fireRespawnTimer <= 0) {
        this.fireIntensity = 1.0;
        this.rescue.fireRemainingPct = 100;
      }
    }

    const fire4DMod = THREE.MathUtils.clamp(1 + timelineOffsetHours * 0.05, 0.65, 1.45);
    const activeFireScale = Math.max(0, this.fireIntensity) * fire4DMod;
    const fireVisible =
      this.eventsGroup.visible &&
      activeFireScale > 0.02 &&
      (!cullCtx || cullCtx.isPointVisible(this.fireCenter.x, 12, this.fireCenter.z, 34, 880, false));
    totalLatentElements += 1;
    this.fireCluster.visible = fireVisible;
    if (fireVisible) {
      visibleElements += 1;
      this.emberMat.opacity = Math.min(0.85, activeFireScale * 0.58);
      for (let i = 0; i < this.flameMeshes.length; i++) {
        const f = this.flameMeshes[i];
        const pulse = 0.78 + Math.sin(elapsed * 11 + i * 1.7) * 0.25;
        f.scale.set(
          (0.8 + (i % 3) * 0.25) * activeFireScale,
          (0.75 + (i % 3) * 0.35) * pulse * activeFireScale,
          (0.8 + (i % 3) * 0.25) * activeFireScale
        );
      }
    }

    // Flood zone 4D level & selection ring pulse
    const floodWeatherMod = weather === 'STORM' ? 1.38 : weather === 'RAIN' ? 1.15 : 0.82;
    this.currentFloodScale = THREE.MathUtils.clamp(
      floodWeatherMod + Math.max(-0.25, timelineOffsetHours * 0.055),
      0.55,
      1.65
    );
    totalLatentElements += 1;
    const floodVis =
      this.eventsGroup.visible &&
      (!cullCtx || cullCtx.isPointVisible(this.floodCenter.x, 1.0, this.floodCenter.z, 32, 880, false));
    this.floodWaterMesh.visible = floodVis;
    this.floodRingMesh.visible = floodVis;
    if (floodVis) {
      visibleElements += 1;
      const surge = this.currentFloodScale + Math.sin((elapsed + timelineOffsetHours) * 1.1) * 0.04;
      this.floodWaterMesh.scale.set(surge, 1, surge);
      this.floodRingMesh.scale.set(surge, 1, surge);
    }
    if (this.zoneSelectionRing.visible) {
      this.zoneSelectionRing.scale.setScalar(1.0 + Math.sin(elapsed * 3.4) * 0.06);
    }

    // Local 3D Thermal Updraft & Atmospheric Temperature Layer (culled & colored by optical mode)
    for (let i = 0; i < this.thermalRings.length; i++) {
      const tr = this.thermalRings[i];
      totalLatentElements += 1;
      tr.phase = (tr.phase + dt * 0.22) % 1;
      const y = 8 + tr.phase * 58;
      const vis =
        this.thermalAtmoEnabled &&
        (!cullCtx || cullCtx.isPointVisible(tr.center.x, y, tr.center.z, 22, 920, false));
      tr.mesh.visible = vis;
      if (vis) {
        visibleElements += 1;
        tr.mesh.position.set(tr.center.x, y, tr.center.z);
        tr.mesh.scale.setScalar(0.85 + tr.phase * 0.95);
        const isFireCore = i >= 3;
        if (this.currentOpticalMode === 'THERMAL_RESCUE') {
          tr.mat.color.setHex(isFireCore ? 0xfbbf24 : 0xf97316);
        } else if (this.currentOpticalMode === 'NIGHT_VISION') {
          tr.mat.color.setHex(0x4ade80);
        } else if (this.currentOpticalMode === 'CINE_NOIR') {
          tr.mat.color.setHex(0xcbd5e1);
        } else {
          tr.mat.color.setHex(isFireCore ? 0xfb923c : 0x38bdf8);
        }
        tr.mat.opacity = Math.sin(tr.phase * Math.PI) * (this.currentOpticalMode === 'THERMAL_RESCUE' ? 0.36 : 0.22);
      }
    }

    // Recent Imagery Terrain Observation Overlay (frustum-culled & modulated by selected zone + 4D timeline)
    for (let i = 0; i < this.imagerySwatches.length; i++) {
      const sw = this.imagerySwatches[i];
      totalLatentElements += 1;
      const focused =
        this.selectedZoneId === sw.zone || (!this.selectedZoneId && sw.zone === 'urban');
      const shouldShow =
        this.recentImageryEnabled &&
        (focused || (this.eventsGroup.visible && sw.zone !== 'urban')) &&
        (!cullCtx || cullCtx.isPointVisible(sw.center.x, 0.35, sw.center.z, sw.radius, 980, false));
      sw.mesh.visible = shouldShow;
      if (shouldShow) {
        visibleElements += 1;
        const scaleMod =
          sw.zone === 'flood'
            ? this.currentFloodScale
            : sw.zone === 'wildfire'
              ? fire4DMod
              : 1.0;
        sw.mesh.scale.setScalar(scaleMod);
        sw.mat.opacity = focused ? 0.78 : 0.44;
      }
    }

    // Wind-tilted wildfire smoke plume (only upload GPU vertex attribute when plume is inside frustum)
    const windDriftX = (weather === 'STORM' ? 14 : weather === 'RAIN' ? 8 : 4.2) * windStrength;
    const windDriftZ = 2.2 * windStrength;
    const smokeVisible =
      this.eventsGroup.visible &&
      activeFireScale > 0.02 &&
      (!cullCtx || cullCtx.isPointVisible(this.fireCenter.x, 18, this.fireCenter.z, 44, 980, false));
    this.smokePoints.visible = smokeVisible;
    if (smokeVisible) {
      for (let i = 0; i < this.smokeCount; i++) {
        this.smokeAge[i] += dt * (0.28 + (i % 3) * 0.06);
        if (this.smokeAge[i] >= 1) {
          this.smokeAge[i] = 0;
          this.smokePos[i * 3] = this.fireCenter.x + (Math.random() - 0.5) * 9;
          this.smokePos[i * 3 + 1] = 1.4;
          this.smokePos[i * 3 + 2] = this.fireCenter.z + (Math.random() - 0.5) * 9;
        } else {
          this.smokePos[i * 3] += windDriftX * dt;
          this.smokePos[i * 3 + 1] += 13 * dt;
          this.smokePos[i * 3 + 2] += windDriftZ * dt;
        }
      }
      this.smokePoints.geometry.attributes.position.needsUpdate = true;
    }

    // Water drop spray animation
    if (this.dropMistAge < 1.8) {
      this.dropMistAge += dt;
      const n = this.dropMistPos.length / 3;
      for (let i = 0; i < n; i++) {
        const angle = (i / n) * Math.PI * 2;
        const spread = 1.5 + this.dropMistAge * 9.5;
        this.dropMistPos[i * 3] = this.dropMistOrigin.x + Math.cos(angle) * spread * ((i % 3) * 0.35 + 0.3);
        this.dropMistPos[i * 3 + 1] = Math.max(0.4, this.dropMistOrigin.y - this.dropMistAge * 18 - (i % 4) * 1.5);
        this.dropMistPos[i * 3 + 2] = this.dropMistOrigin.z + Math.sin(angle) * spread * ((i % 3) * 0.35 + 0.3);
      }
      this.dropMistPoints.geometry.attributes.position.needsUpdate = true;
      (this.dropMistPoints.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - this.dropMistAge / 1.8);
      if (this.dropMistAge >= 1.8) this.dropMistPoints.visible = false;
    }

    // 2. Water-scoop proximity & Fire proximity (Pilot water-bomber over 1:1 ocean/river/reservoir)
    const overOcean =
      (this.city.coastSide === 'east' && playerPos.x > 304) ||
      (this.city.coastSide === 'west' && playerPos.x < -304) ||
      (this.city.coastSide === 'south' && playerPos.z > 304) ||
      (!this.city.hasCoastline && playerPos.z > 300);
    const overReservoir = Math.hypot(playerPos.x - this.reservoirCenter.x, playerPos.z - this.reservoirCenter.z) < 42;
    this.rescue.canScoopWater = isPilot && playerPos.y < 24 && (overOcean || overReservoir);
    if (this.rescue.canScoopWater && this.rescue.waterLoadPct < 100) {
      this.rescue.waterLoadPct = Math.min(100, Math.round(this.rescue.waterLoadPct + dt * 55));
    }

    this.rescue.nearFireZone =
      this.fireIntensity > 0.02 &&
      Math.hypot(playerPos.x - this.fireCenter.x, playerPos.z - this.fireCenter.z) < 52;

    // 3. Humanitarian Aid / Seismic Cycle
    if (!this.rescue.seismicAlertActive) {
      this.seismicCooldown -= dt;
      if (this.seismicCooldown <= 0) {
        this.rescue.seismicAlertActive = true;
      }
    }
    const aidInView =
      this.eventsGroup.visible &&
      this.rescue.seismicAlertActive &&
      (!cullCtx || cullCtx.isPointVisible(this.aidPos.x, 4, this.aidPos.z, 12, 600, true));
    this.aidRing.visible = aidInView;
    this.aidBeacon.visible = aidInView;
    if (aidInView) {
      const s = 1 + Math.sin(elapsed * 4) * 0.14;
      this.aidRing.scale.setScalar(s);
    }
    this.rescue.nearAidZone = Math.hypot(playerPos.x - this.aidPos.x, playerPos.z - this.aidPos.z) < 18 && playerPos.y < 24;
    if (this.rescue.nearAidZone && this.rescue.seismicAlertActive) {
      this.deliverHumanitarianAid();
    }

    // 4. Hydroelectric Dam Spillway Waterfall (culled outside frustum)
    totalLatentElements += 1;
    const damVis =
      this.infraGroup.visible &&
      (!cullCtx || cullCtx.isPointVisible(this.damPos.x, 6, this.damPos.z, 36, 860, false));
    this.cascadePoints.visible = damVis;
    if (damVis) {
      visibleElements += 1;
      for (let i = 0; i < this.cascadeCount; i++) {
        const idx = i * 3;
        this.cascadePos[idx + 1] -= dt * 11.5;
        this.cascadePos[idx + 2] += dt * 3.8;
        if (this.cascadePos[idx + 1] < 0.35) {
          this.cascadePos[idx] = (Math.random() - 0.5) * 24;
          this.cascadePos[idx + 1] = 9.2;
          this.cascadePos[idx + 2] = 2.3 + Math.random() * 0.8;
        }
      }
      this.cascadePoints.geometry.attributes.position.needsUpdate = true;
    }

    // 5. Wildlife Animation (Birds, Whales, Deer: keep flight/swim paths in memory; skip bone/GPU transforms outside frustum)
    if (this.wildlifeGroup.visible) {
      for (let i = 0; i < this.birds.length; i++) {
        const b = this.birds[i];
        b.angle += b.speed * dt;
        const x = b.centerX + Math.cos(b.angle) * b.radius;
        const z = b.centerZ + Math.sin(b.angle) * b.radius;
        const y = b.altitude + Math.sin(elapsed * 1.4 + b.flapOffset) * 1.6;
        totalLatentElements += 1;
        const vis = !cullCtx || cullCtx.isPointVisible(x, y, z, 4.5, 520, false);
        b.root.visible = vis;
        if (!vis) continue;
        visibleElements += 1;
        b.root.position.set(x, y, z);
        b.root.rotation.y = -b.angle;
        const flap = Math.sin(elapsed * 8.5 + b.flapOffset) * 0.45;
        b.leftWing.rotation.z = -flap;
        b.rightWing.rotation.z = flap;
      }

      for (let i = 0; i < this.whales.length; i++) {
        const w = this.whales[i];
        w.angle += w.speed * dt;
        const x = w.centerX + Math.cos(w.angle) * w.radius;
        const z = w.centerZ + Math.sin(w.angle) * w.radius;
        const breach = Math.sin(elapsed * 0.65 + i * 2.2);
        const y = this.city.hasCoastline ? -0.35 + breach * 1.15 : 8.95 + breach * 0.55;
        totalLatentElements += 1;
        const vis = !cullCtx || cullCtx.isPointVisible(x, y, z, 8, 720, false);
        w.root.visible = vis;
        if (!vis) continue;
        visibleElements += 1;
        w.root.position.set(x, y, z);
        w.root.rotation.y = -w.angle;
        w.root.rotation.x = Math.cos(elapsed * 0.65 + i * 2.2) * -0.22;
        w.tail.rotation.x = Math.sin(elapsed * 3.8 + i) * 0.35;
        w.spout.visible = breach > 0.35;
      }

      for (let i = 0; i < this.deer.length; i++) {
        const d = this.deer[i];
        d.angle += d.speed * dt;
        const x = d.centerX + Math.cos(d.angle) * d.radius;
        const z = d.centerZ + Math.sin(d.angle) * d.radius;
        totalLatentElements += 1;
        const vis = !cullCtx || cullCtx.isPointVisible(x, 0.9, z, 3.0, 260, true);
        d.root.visible = vis;
        if (!vis) continue;
        visibleElements += 1;
        d.root.position.set(x, 0.16, z);
        d.root.rotation.y = -d.angle;
        const step = Math.sin(elapsed * 6.5 + i) * 0.36;
        d.legs[0].rotation.x = step;
        d.legs[1].rotation.x = -step;
        d.legs[2].rotation.x = -step;
        d.legs[3].rotation.x = step;
      }
    }

    cullCtx?.recordElements(visibleElements, totalLatentElements);
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
