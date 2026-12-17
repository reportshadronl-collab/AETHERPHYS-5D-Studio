import * as THREE from 'three';
import { opticalFilterToInt } from './OpticalFilterShader';
import { getSharedSoftGlowTexture } from './PbrTextureLibrary';
import type { ViewCullingContext } from './RenderCullingAndPool';
import type { CityId, DatacenterNodeInfo, HazardZoneInfo, OpticalFilterMode, OrbitalTrackId, SatellitePassInfo, WorldLayersConfig } from './types';

export const GLOBAL_DATACENTERS: DatacenterNodeInfo[] = [
  { id: 'dc_madrid', name: 'Iberia Solar Cloud', region: 'Madrid, ES', lat: 40.42, lon: -3.7, pue: 1.12, renewablePct: 98 },
  { id: 'dc_ashburn', name: 'Atlantic Core', region: 'Virginia, US', lat: 39.04, lon: -77.49, pue: 1.18, renewablePct: 89 },
  { id: 'dc_tokyo', name: 'Pacific Edge', region: 'Tokio, JP', lat: 35.68, lon: 139.65, pue: 1.15, renewablePct: 86 },
  { id: 'dc_dublin', name: 'Emerald Wind Hub', region: 'Dublín, IE', lat: 53.35, lon: -6.26, pue: 1.09, renewablePct: 100 },
  { id: 'dc_iceland', name: 'Geothermal Vault', region: 'Reikiavik, IS', lat: 64.15, lon: -21.94, pue: 1.05, renewablePct: 100 },
  { id: 'dc_singapore', name: 'ASEAN Green Node', region: 'Singapur, SG', lat: 1.35, lon: 103.82, pue: 1.21, renewablePct: 82 },
  { id: 'dc_saopaulo', name: 'Mercosur Hub', region: 'São Paulo, BR', lat: -23.55, lon: -46.63, pue: 1.16, renewablePct: 94 },
  { id: 'dc_nairobi', name: 'Rift Valley GeoCloud', region: 'Nairobi, KE', lat: -1.29, lon: 36.82, pue: 1.11, renewablePct: 96 },
];

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vWorld = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function latLonToVec3(lat: number, lon: number, radius: number, out = new THREE.Vector3()): THREE.Vector3 {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon + 180);
  return out.set(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

function createSolarPanelTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0c1f3d';
  ctx.fillRect(0, 0, 128, 256);

  // Photovoltaic cell grid with golden busbars
  ctx.fillStyle = '#14386e';
  for (let y = 4; y < 256; y += 16) {
    for (let x = 4; x < 128; x += 16) {
      ctx.fillRect(x, y, 13, 13);
    }
  }
  ctx.fillStyle = '#d4a338';
  for (let x = 2; x < 128; x += 32) {
    ctx.fillRect(x, 0, 1.5, 256);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDopplerRadarTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cells = [
    { x: 128, y: 124, r: 96, c0: 'rgba(14,165,233,0.45)', c1: 'rgba(34,197,94,0.58)' },
    { x: 112, y: 114, r: 58, c0: 'rgba(34,197,94,0.72)', c1: 'rgba(250,204,21,0.72)' },
    { x: 146, y: 138, r: 44, c0: 'rgba(249,115,22,0.82)', c1: 'rgba(232,121,249,0.75)' },
    { x: 76, y: 146, r: 46, c0: 'rgba(56,189,248,0.48)', c1: 'rgba(34,197,94,0.52)' },
    { x: 168, y: 92, r: 40, c0: 'rgba(56,189,248,0.44)', c1: 'rgba(250,204,21,0.55)' },
  ];

  for (const cell of cells) {
    const grad = ctx.createRadialGradient(cell.x, cell.y, 2, cell.x, cell.y, cell.r);
    grad.addColorStop(0, cell.c1);
    grad.addColorStop(0.55, cell.c0);
    grad.addColorStop(1, 'rgba(14,165,233,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cell.x, cell.y, cell.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle meteorological radar range rings with smooth outer radial vignette fade
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.14)';
  ctx.lineWidth = 1.0;
  for (const r of [46, 84]) {
    ctx.beginPath();
    ctx.arc(128, 128, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.globalCompositeOperation = 'destination-in';
  const maskGrad = ctx.createRadialGradient(128, 128, 36, 128, 128, 126);
  maskGrad.addColorStop(0, 'rgba(255,255,255,1)');
  maskGrad.addColorStop(0.75, 'rgba(255,255,255,0.75)');
  maskGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = maskGrad;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface OrbitingSatellite {
  id: Exclude<OrbitalTrackId, 'free' | 'rocket'>;
  group: THREE.Group;
  orbitPlane: THREE.Group;
  radius: number;
  speed: number;
  phase: number;
}

interface ActiveRocketLaunch {
  padLat: number;
  padLon: number;
  rocketGroup: THREE.Group;
  flameCone: THREE.Mesh;
  smokeSprites: THREE.Mesh[];
  trailLine: THREE.Line;
  trailPoints: THREE.Vector3[];
  flightProgress: number; // 0 on pad, 0..1 ascending, >1 cooldown
  active: boolean;
}

export class SpaceAndOrbitalLayers {
  public root = new THREE.Group();
  private satellitesGroup = new THREE.Group();
  private eventsGroup = new THREE.Group();
  private radarGroup = new THREE.Group();
  private thermalGroup = new THREE.Group();
  private cablesGroup = new THREE.Group();
  private datacentersGroup = new THREE.Group();
  private globalRailGroup = new THREE.Group();

  private planetRadius: number;
  private satellites: OrbitingSatellite[] = [];
  private orbitMaterials: THREE.LineBasicMaterial[] = [];
  private thermalShellMat!: THREE.ShaderMaterial;
  private solarDir = new THREE.Vector3(1, 0.2, 0.5).normalize();
  private launches: ActiveRocketLaunch[] = [];
  private activeLaunchIndex = 0;
  public rocketLaunchedCount = 0;

  private cyclones: Array<{
    mesh: THREE.Mesh;
    mat: THREE.ShaderMaterial;
    coneGroup: THREE.Group;
    trackCurve: THREE.CatmullRomCurve3;
    forecastMarker: THREE.Mesh;
    baseLat: number;
    baseLon: number;
  }> = [];
  private radarPatches: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    baseLat: number;
    baseLon: number;
    driftLon: number;
    driftLat: number;
    baseScale: number;
    worldPos: THREE.Vector3;
  }> = [];
  private lightningFlashes: Array<{
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    patchIndex: number;
    timer: number;
    offsetLat: number;
    offsetLon: number;
    worldPos: THREE.Vector3;
  }> = [];
  private seismicRings: Array<{ mesh: THREE.Mesh; phase: number }> = [];
  private cablePulses: Array<{ mesh: THREE.Mesh; curve: THREE.CatmullRomCurve3; t: number; speed: number }> = [];
  private globalRailTrains: Array<{ mesh: THREE.Mesh; curve: THREE.CatmullRomCurve3; t: number; speed: number }> = [];
  private dcRings: THREE.Mesh[] = [];
  private dcNodes: Array<{ group: THREE.Group; ring: THREE.Mesh; pos: THREE.Vector3 }> = [];

  private solarTex: THREE.CanvasTexture;
  private radarTex: THREE.CanvasTexture;
  private glowTex: THREE.CanvasTexture;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(planetRadius = 100) {
    this.planetRadius = planetRadius;
    this.solarTex = createSolarPanelTexture();
    this.radarTex = createDopplerRadarTexture();
    this.glowTex = getSharedSoftGlowTexture();
    this.disposables.push(this.solarTex, this.radarTex);

    this.root.add(
      this.satellitesGroup,
      this.eventsGroup,
      this.radarGroup,
      this.thermalGroup,
      this.cablesGroup,
      this.datacentersGroup,
      this.globalRailGroup
    );

    this.buildSatellites();
    this.buildSpaceportsAndRockets();
    this.buildCyclonesAndQuakes();
    this.buildWeatherRadarAndLightning();
    this.buildThermalAtmosphereShell();
    this.buildSubmarineCables();
    this.buildDatacentersAndGlobalRail();
  }

  private buildSatellites(): void {
    const goldFoilMat = new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      roughness: 0.24,
      metalness: 0.92,
      clearcoat: 0.5,
    });
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.3,
      metalness: 0.85,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.42,
      metalness: 0.88,
    });
    const solarMat = new THREE.MeshPhysicalMaterial({
      map: this.solarTex,
      roughness: 0.16,
      metalness: 0.65,
      clearcoat: 0.95,
      side: THREE.DoubleSide,
    });
    this.disposables.push(goldFoilMat, hullMat, darkMetalMat, solarMat);

    // 1. International Space Station (ISS / EEI) — Detailed Articulated Multi-Module Station
    const iss = new THREE.Group();
    const trussGeo = new THREE.BoxGeometry(6.6, 0.24, 0.24);
    iss.add(new THREE.Mesh(trussGeo, darkMetalMat));

    // Truss cross-bracing & rotary SARJ solar alpha joints
    const sarjGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.28, 12);
    sarjGeo.rotateZ(Math.PI / 2);
    for (const sx of [-1.2, 1.2]) {
      const sarj = new THREE.Mesh(sarjGeo, goldFoilMat);
      sarj.position.x = sx;
      iss.add(sarj);
    }

    // Main pressurized habitation spine (Zvezda -> Unity -> Harmony)
    const habGeo = new THREE.CylinderGeometry(0.29, 0.29, 2.85, 16);
    habGeo.rotateX(Math.PI / 2);
    iss.add(new THREE.Mesh(habGeo, hullMat));

    // Cross science labs (Columbus & Kibo perpendicular bays)
    const crossLabGeo = new THREE.CylinderGeometry(0.24, 0.24, 1.75, 14);
    crossLabGeo.rotateZ(Math.PI / 2);
    const crossLab = new THREE.Mesh(crossLabGeo, hullMat);
    crossLab.position.set(0, -0.05, 0.58);
    iss.add(crossLab);

    // Pressurized Nodes & Golden Docking Collars
    const nodeGeo = new THREE.SphereGeometry(0.36, 14, 14);
    const collarGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.12, 12);
    collarGeo.rotateX(Math.PI / 2);
    for (const nz of [-0.65, 0.58]) {
      const node = new THREE.Mesh(nodeGeo, hullMat);
      node.position.z = nz;
      iss.add(node);
      const collar = new THREE.Mesh(collarGeo, goldFoilMat);
      collar.position.z = nz + 0.34;
      iss.add(collar);
    }

    // Docked Crew Capsule (front docking port) + Cupola observation dome
    const capsuleGeo = new THREE.ConeGeometry(0.21, 0.56, 12);
    capsuleGeo.rotateX(Math.PI / 2);
    const capsule = new THREE.Mesh(capsuleGeo, hullMat);
    capsule.position.set(0, 0, 1.62);
    iss.add(capsule);

    const cupolaMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const cupolaGeo = new THREE.SphereGeometry(0.18, 12, 8);
    const cupola = new THREE.Mesh(cupolaGeo, cupolaMat);
    cupola.position.set(0, -0.32, 0.2);
    iss.add(cupola);

    // Subtle navigation/docking beacon sprites using glowTex
    const beaconMat = new THREE.SpriteMaterial({
      map: this.glowTex,
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const navSprite = new THREE.Sprite(beaconMat);
    navSprite.position.set(0, 0.35, 0.9);
    navSprite.scale.setScalar(0.95);
    iss.add(navSprite);

    // 8 articulated Photovoltaic Solar Array Wings + central thermal radiators
    const wingGeo = new THREE.BoxGeometry(0.68, 0.03, 2.35);
    const mastGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.45, 6);
    for (const sx of [-2.85, -1.95, 1.95, 2.85]) {
      const mast = new THREE.Mesh(mastGeo, darkMetalMat);
      mast.rotation.x = Math.PI / 2;
      mast.position.set(sx, 0, 0);
      iss.add(mast);
      for (const sz of [-1.36, 1.36]) {
        const wing = new THREE.Mesh(wingGeo, solarMat);
        wing.position.set(sx, 0, sz);
        iss.add(wing);
      }
    }
    const radGeo = new THREE.BoxGeometry(0.48, 0.025, 1.35);
    for (const sx of [-0.72, 0.72]) {
      const rad = new THREE.Mesh(radGeo, hullMat);
      rad.position.set(sx, 0.16, -0.82);
      iss.add(rad);
    }
    this.disposables.push(
      trussGeo,
      sarjGeo,
      habGeo,
      crossLabGeo,
      nodeGeo,
      collarGeo,
      capsuleGeo,
      cupolaMat,
      cupolaGeo,
      beaconMat,
      wingGeo,
      mastGeo,
      radGeo
    );

    // Helper for detailed scientific satellites
    const makeCompactSat = (scale: number, isDrum = false): THREE.Group => {
      const g = new THREE.Group();
      const bodyGeo = isDrum
        ? new THREE.CylinderGeometry(0.55 * scale, 0.55 * scale, 1.2 * scale, 16)
        : new THREE.CylinderGeometry(0.42 * scale, 0.42 * scale, 1.12 * scale, 8);
      const body = new THREE.Mesh(bodyGeo, goldFoilMat);
      g.add(body);

      const collarRingGeo = new THREE.CylinderGeometry(0.46 * scale, 0.46 * scale, 0.16 * scale, 12);
      const collarRing = new THREE.Mesh(collarRingGeo, darkMetalMat);
      collarRing.position.y = 0.35 * scale;
      g.add(collarRing);

      const dishGeo = new THREE.ConeGeometry(0.36 * scale, 0.24 * scale, 14, 1, true);
      const dish = new THREE.Mesh(dishGeo, hullMat);
      dish.position.y = -0.68 * scale;
      g.add(dish);

      const boomGeo = new THREE.CylinderGeometry(0.03 * scale, 0.03 * scale, 0.9 * scale, 6);
      const boom = new THREE.Mesh(boomGeo, darkMetalMat);
      boom.position.set(0, 0.92 * scale, 0);
      g.add(boom);

      if (!isDrum) {
        const pGeo = new THREE.BoxGeometry(2.2 * scale, 0.03, 0.62 * scale);
        for (const sx of [-1.5 * scale, 1.5 * scale]) {
          const panel = new THREE.Mesh(pGeo, solarMat);
          panel.position.x = sx;
          g.add(panel);
        }
        this.disposables.push(pGeo);
      } else {
        const beltGeo = new THREE.CylinderGeometry(0.58 * scale, 0.58 * scale, 0.7 * scale, 16, 1, true);
        g.add(new THREE.Mesh(beltGeo, solarMat));
        this.disposables.push(beltGeo);
      }
      this.disposables.push(bodyGeo, collarRingGeo, dishGeo, boomGeo);
      return g;
    };

    const specs: Array<{
      id: OrbitingSatellite['id'];
      mesh: THREE.Group;
      radius: number;
      inclDeg: number;
      ascNodeDeg: number;
      speed: number;
      phase: number;
      color: number;
    }> = [
      { id: 'iss', mesh: iss, radius: this.planetRadius + 6.2, inclDeg: 51.6, ascNodeDeg: 25, speed: 0.14, phase: 0.4, color: 0x38bdf8 },
      { id: 'sentinel', mesh: makeCompactSat(0.9, false), radius: this.planetRadius + 7.8, inclDeg: 82, ascNodeDeg: -45, speed: 0.11, phase: 2.1, color: 0x34d399 },
      { id: 'galileo', mesh: makeCompactSat(0.95, false), radius: this.planetRadius + 10.6, inclDeg: 56, ascNodeDeg: 110, speed: 0.075, phase: 4.0, color: 0xfbbf24 },
      { id: 'meteosat', mesh: makeCompactSat(1.05, true), radius: this.planetRadius + 14.5, inclDeg: 4, ascNodeDeg: 0, speed: 0.04, phase: 1.1, color: 0xa78bfa },
    ];

    for (const s of specs) {
      const orbitPlane = new THREE.Group();
      orbitPlane.rotation.y = THREE.MathUtils.degToRad(s.ascNodeDeg);
      orbitPlane.rotation.x = THREE.MathUtils.degToRad(s.inclDeg);

      // Smooth orbital path trace
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * s.radius, 0, Math.sin(a) * s.radius));
      }
      const orbitGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const orbitMat = new THREE.LineBasicMaterial({
        color: s.color,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
      });
      const orbitLine = new THREE.Line(orbitGeo, orbitMat);
      orbitPlane.add(orbitLine);
      this.orbitMaterials.push(orbitMat);
      this.disposables.push(orbitGeo, orbitMat);

      orbitPlane.add(s.mesh);
      this.satellitesGroup.add(orbitPlane);
      this.satellites.push({
        id: s.id,
        group: s.mesh,
        orbitPlane,
        radius: s.radius,
        speed: s.speed,
        phase: s.phase,
      });
    }
  }

  private buildSpaceportsAndRockets(): void {
    const padSteelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.78 });
    const rocketBodyMat = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.25, clearcoat: 0.9 });
    const rocketDarkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.7 });
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa726, transparent: true, opacity: 0.95 });
    const smokeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.95, transparent: true, opacity: 0.55 });
    this.disposables.push(padSteelMat, rocketBodyMat, rocketDarkMat, flameMat, smokeMat);

    const sites = [
      { lat: 28.47, lon: -80.58 }, // Cabo Cañaveral
      { lat: 5.24, lon: -52.77 },  // Kourou
    ];

    const padGeo = new THREE.BoxGeometry(2.2, 0.35, 2.2);
    const towerGeo = new THREE.BoxGeometry(0.42, 2.8, 0.42);
    const coreGeo = new THREE.CylinderGeometry(0.18, 0.21, 2.2, 12);
    const fairingGeo = new THREE.ConeGeometry(0.19, 0.65, 12);
    const boosterGeo = new THREE.CylinderGeometry(0.08, 0.09, 1.35, 8);
    const flameGeo = new THREE.ConeGeometry(0.28, 1.45, 10);
    flameGeo.rotateX(Math.PI);
    const smokeGeo = new THREE.SphereGeometry(0.45, 8, 8);
    this.disposables.push(padGeo, towerGeo, coreGeo, fairingGeo, boosterGeo, flameGeo, smokeGeo);

    sites.forEach((site, idx) => {
      const anchor = new THREE.Group();
      const surf = latLonToVec3(site.lat, site.lon, this.planetRadius + 0.35);
      anchor.position.copy(surf);
      anchor.quaternion.setFromUnitVectors(_up, surf.clone().normalize());

      const pad = new THREE.Mesh(padGeo, padSteelMat);
      anchor.add(pad);
      const tower = new THREE.Mesh(towerGeo, padSteelMat);
      tower.position.set(0.65, 1.4, 0);
      anchor.add(tower);
      this.satellitesGroup.add(anchor);

      // Rocket mesh in globe world coordinates so it travels seamlessly up into LEO
      const rocketGroup = new THREE.Group();
      const core = new THREE.Mesh(coreGeo, rocketBodyMat);
      core.position.y = 1.1;
      rocketGroup.add(core);
      const fairing = new THREE.Mesh(fairingGeo, rocketBodyMat);
      fairing.position.y = 2.5;
      rocketGroup.add(fairing);
      for (const bx of [-0.26, 0.26]) {
        const b = new THREE.Mesh(boosterGeo, rocketDarkMat);
        b.position.set(bx, 0.72, 0);
        rocketGroup.add(b);
      }

      const flameCone = new THREE.Mesh(flameGeo, flameMat);
      flameCone.position.y = -0.7;
      flameCone.visible = false;
      rocketGroup.add(flameCone);

      const smokeSprites: THREE.Mesh[] = [];
      for (let s = 0; s < 10; s++) {
        const sm = new THREE.Mesh(smokeGeo, smokeMat.clone());
        sm.visible = false;
        this.satellitesGroup.add(sm);
        smokeSprites.push(sm);
        this.disposables.push(sm.material as THREE.Material);
      }

      const trailGeo = new THREE.BufferGeometry();
      const trailPositions = new Float32Array(48 * 3);
      trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
      trailGeo.setDrawRange(0, 0);
      const trailMat = new THREE.LineBasicMaterial({ color: 0xfdba74, transparent: true, opacity: 0.75 });
      const trailLine = new THREE.Line(trailGeo, trailMat);
      trailLine.frustumCulled = false;
      this.disposables.push(trailGeo, trailMat);

      this.satellitesGroup.add(rocketGroup, trailLine);

      this.launches.push({
        padLat: site.lat,
        padLon: site.lon,
        rocketGroup,
        flameCone,
        smokeSprites,
        trailLine,
        trailPoints: [],
        flightProgress: idx === 0 ? 0.08 : 1.15, // Start first launch right away!
        active: idx === 0,
      });
      if (idx === 0) this.rocketLaunchedCount = 1;
    });
  }

  private buildCyclonesAndQuakes(): void {
    const cycloneSpecs = [
      {
        lat: 21.5,
        lon: -61.0,
        size: 17.5,
        spin: 1.0,
        waypoints: [
          [21.5, -61.0],
          [23.8, -65.5],
          [26.4, -71.0],
          [29.5, -75.2],
        ] as Array<[number, number]>,
      }, // Atlantic-Caribbean tropical cyclone
      {
        lat: 24.0,
        lon: 134.0,
        size: 19.0,
        spin: -1.1,
        waypoints: [
          [24.0, 134.0],
          [26.8, 131.5],
          [30.2, 130.0],
          [33.8, 133.5],
        ] as Array<[number, number]>,
      }, // Western Pacific typhoon
    ];

    const discGeo = new THREE.PlaneGeometry(1, 1);
    const trackMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.78,
    });
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const coneRingMat = new THREE.MeshBasicMaterial({
      color: 0xfdba74,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const markerGeo = new THREE.SphereGeometry(0.55, 10, 10);
    const markerMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    this.disposables.push(discGeo, trackMat, coneMat, coneRingMat, markerGeo, markerMat);

    for (const cyc of cycloneSpecs) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uSpin: { value: cyc.spin },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uSpin;
          varying vec2 vUv;
          void main() {
            vec2 p = vUv * 2.0 - 1.0;
            float r = length(p);
            if (r > 1.0) discard;
            float angle = atan(p.y, p.x);
            float spiral = sin(angle * 3.0 + r * 14.0 * uSpin - uTime * 2.4 * uSpin);
            float spiral2 = cos(angle * 5.0 + r * 20.0 * uSpin - uTime * 3.1 * uSpin);
            float bands = smoothstep(-0.2, 0.75, spiral * 0.65 + spiral2 * 0.35);
            float eye = smoothstep(0.06, 0.19, r);
            float fade = smoothstep(1.0, 0.38, r);
            vec3 cloudCol = mix(vec3(0.75, 0.88, 1.0), vec3(1.0), bands);
            float alpha = (0.28 + bands * 0.52) * eye * fade;
            gl_FragColor = vec4(cloudCol, alpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(discGeo, mat);
      mesh.scale.setScalar(cyc.size);
      const pos = latLonToVec3(cyc.lat, cyc.lon, this.planetRadius + 2.45);
      mesh.position.copy(pos);
      mesh.lookAt(pos.clone().multiplyScalar(2));
      this.eventsGroup.add(mesh);

      // Cyclone forecast track spline + expanding uncertainty cone (24h -> 72h)
      const coneGroup = new THREE.Group();
      const trackPts = cyc.waypoints.map(([la, lo]) => latLonToVec3(la, lo, this.planetRadius + 1.45));
      const trackCurve = new THREE.CatmullRomCurve3(trackPts);
      const trackGeo = new THREE.TubeGeometry(trackCurve, 24, 0.22, 6, false);
      coneGroup.add(new THREE.Mesh(trackGeo, trackMat));
      this.disposables.push(trackGeo);

      // Uncertainty cone discs & connecting corridor along the forecast spline
      const coneSteps = [0.28, 0.55, 0.82, 1.0];
      for (let s = 0; s < coneSteps.length; s++) {
        const t = coneSteps[s];
        const pt = trackCurve.getPointAt(t);
        const unit = pt.clone().normalize();
        const outerR = 1.6 + t * 4.4;
        const discConeGeo = new THREE.CircleGeometry(outerR, 28);
        const ringConeGeo = new THREE.RingGeometry(outerR * 0.86, outerR, 28);
        const discCone = new THREE.Mesh(discConeGeo, coneMat);
        discCone.position.copy(unit).multiplyScalar(this.planetRadius + 1.35);
        discCone.lookAt(unit.clone().multiplyScalar(220));
        const ringCone = new THREE.Mesh(ringConeGeo, coneRingMat);
        ringCone.position.copy(unit).multiplyScalar(this.planetRadius + 1.4);
        ringCone.lookAt(unit.clone().multiplyScalar(220));
        coneGroup.add(discCone, ringCone);
        this.disposables.push(discConeGeo, ringConeGeo);
      }

      const forecastMarker = new THREE.Mesh(markerGeo, markerMat);
      forecastMarker.position.copy(trackPts[0]);
      coneGroup.add(forecastMarker);
      this.eventsGroup.add(coneGroup);

      this.cyclones.push({
        mesh,
        mat,
        coneGroup,
        trackCurve,
        forecastMarker,
        baseLat: cyc.lat,
        baseLon: cyc.lon,
      });
      this.disposables.push(mat);
    }

    // Seismic epicenter rings along tectonic arcs
    const quakeCoords = [
      { lat: 36.2, lon: 141.2 }, // Japan trench
      { lat: 19.2, lon: -70.6 }, // Hispaniola fault
      { lat: 37.8, lon: -122.4 }, // San Andreas
    ];
    const ringGeo = new THREE.RingGeometry(0.9, 1.25, 32);
    this.disposables.push(ringGeo);

    quakeCoords.forEach((q, idx) => {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      const pos = latLonToVec3(q.lat, q.lon, this.planetRadius + 0.9);
      mesh.position.copy(pos);
      mesh.lookAt(pos.clone().multiplyScalar(2));
      this.eventsGroup.add(mesh);
      this.seismicRings.push({ mesh, phase: idx * 0.33 });
      this.disposables.push(mat);
    });
  }

  private buildWeatherRadarAndLightning(): void {
    const radarSpecs = [
      { lat: 22.8, lon: -63.0, scale: 20, driftLon: 0.35, driftLat: 0.14 },  // Caribbean / Atlantic hurricane belt
      { lat: 25.5, lon: 132.5, scale: 22, driftLon: -0.25, driftLat: 0.18 }, // Western Pacific typhoon corridor
      { lat: 46.5, lon: -24.0, scale: 24, driftLon: 0.45, driftLat: 0.08 },  // North Atlantic frontal system
      { lat: 40.8, lon: -3.2, scale: 14, driftLon: 0.32, driftLat: 0.05 },   // Iberian convective squall
      { lat: 3.5, lon: -78.0, scale: 16, driftLon: 0.22, driftLat: -0.06 },  // Equatorial Pacific ITCZ
      { lat: 14.0, lon: 73.0, scale: 18, driftLon: 0.28, driftLat: 0.09 },   // Indian Ocean monsoon cell
    ];

    const patchGeo = new THREE.PlaneGeometry(1, 1);
    this.disposables.push(patchGeo);

    radarSpecs.forEach((spec, idx) => {
      const mat = new THREE.MeshBasicMaterial({
        map: this.radarTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(patchGeo, mat);
      const worldPos = latLonToVec3(spec.lat, spec.lon, this.planetRadius + 1.95);
      mesh.position.copy(worldPos);
      mesh.lookAt(worldPos.clone().multiplyScalar(2));
      mesh.scale.setScalar(spec.scale);
      this.radarGroup.add(mesh);
      this.disposables.push(mat);

      this.radarPatches.push({
        mesh,
        mat,
        baseLat: spec.lat,
        baseLon: spec.lon,
        driftLon: spec.driftLon,
        driftLat: spec.driftLat,
        baseScale: spec.scale,
        worldPos,
      });

      // Add 2 localized lightning flash nodes per storm radar cell
      for (let f = 0; f < 2; f++) {
        const fMat = new THREE.SpriteMaterial({
          map: this.glowTex,
          color: 0xfef08a,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const sprite = new THREE.Sprite(fMat);
        sprite.visible = false;
        this.radarGroup.add(sprite);
        this.disposables.push(fMat);
        this.lightningFlashes.push({
          sprite,
          mat: fMat,
          patchIndex: idx,
          timer: idx * 0.43 + f * 1.15,
          offsetLat: (f === 0 ? -1 : 1) * 1.8,
          offsetLon: (f === 0 ? 1.5 : -1.9),
          worldPos: new THREE.Vector3(),
        });
      }
    });
  }

  private buildThermalAtmosphereShell(): void {
    const geo = new THREE.SphereGeometry(this.planetRadius + 1.55, 64, 48);
    this.thermalShellMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSolarDir: { value: this.solarDir.clone() },
        uOpticalMode: { value: 0 },
      },
      vertexShader: `
        varying vec3 vNormalWorld;
        varying vec3 vWorldPos;
        varying vec3 vLocalDir;
        void main() {
          vLocalDir = normalize(position);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormalWorld = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSolarDir;
        uniform int uOpticalMode;
        varying vec3 vNormalWorld;
        varying vec3 vWorldPos;
        varying vec3 vLocalDir;

        void main() {
          vec3 n = normalize(vNormalWorld);
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float ndotv = max(dot(n, viewDir), 0.0);
          // Smooth bell fade avoids hard bands or bright rings at the night horizon limb
          float limbSoft = smoothstep(0.06, 0.52, ndotv) * (0.42 + 0.58 * ndotv);

          float lat = asin(clamp(vLocalDir.y, -1.0, 1.0));
          float lon = atan(vLocalDir.z, vLocalDir.x);
          float sunAlign = dot(n, normalize(uSolarDir));
          float dayGain = smoothstep(-0.35, 0.55, sunAlign);

          // Latitude heat belt + gentle planetary Rossby waves
          float rossby = sin(lon * 4.0 + uTime * 0.14) * 0.12 + cos(lat * 6.0 - lon * 2.0 + uTime * 0.08) * 0.08;
          float equatorHeat = cos(lat * 1.15);
          float temp = clamp(equatorHeat * 0.72 + dayGain * 0.28 + rossby, 0.0, 1.0);

          vec3 coldCol = vec3(0.08, 0.45, 0.85);
          vec3 midCol = vec3(0.16, 0.78, 0.62);
          vec3 warmCol = vec3(0.95, 0.48, 0.14);
          vec3 col = temp < 0.5
            ? mix(coldCol, midCol, temp * 2.0)
            : mix(midCol, warmCol, (temp - 0.5) * 2.0);

          if (uOpticalMode == 1) {
            float luma = dot(col, vec3(0.299, 0.587, 0.114));
            col = vec3(luma * 0.9, luma * 0.92, luma * 0.96);
          } else if (uOpticalMode == 2) {
            col = mix(vec3(0.04, 0.35, 0.18), vec3(0.32, 0.95, 0.52), temp);
          } else if (uOpticalMode == 3) {
            col = mix(vec3(0.28, 0.12, 0.65), vec3(1.0, 0.78, 0.18), temp);
          }

          float alpha = limbSoft * (0.06 + dayGain * 0.12) * (0.45 + temp * 0.55);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const mesh = new THREE.Mesh(geo, this.thermalShellMat);
    this.thermalGroup.add(mesh);
    this.disposables.push(geo, this.thermalShellMat);
  }

  private buildSubmarineCables(): void {
    const corridors: Array<[number, number, number, number]> = [
      [40.7, -74.0, 51.5, -0.1],    // NY -> London
      [40.4, -3.7, 18.5, -69.9],    // Madrid -> Santo Domingo
      [18.5, -69.9, 25.8, -80.2],   // Santo Domingo -> Miami
      [35.7, 139.7, 37.8, -122.4],  // Tokyo -> San Francisco
      [38.7, -9.1, -22.9, -43.2],   // Lisbon/Europe -> Rio
      [35.7, 139.7, 1.3, 103.8],    // Tokyo -> Singapore
    ];

    const cableMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.4,
      roughness: 0.3,
      transparent: true,
      opacity: 0.78,
    });
    const pulseMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
    const pulseGeo = new THREE.SphereGeometry(0.42, 8, 8);
    this.disposables.push(cableMat, pulseMat, pulseGeo);

    corridors.forEach(([latA, lonA, latB, lonB], idx) => {
      const a = latLonToVec3(latA, lonA, 1);
      const b = latLonToVec3(latB, lonB, 1);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 28; i++) {
        const t = i / 28;
        pts.push(_vA.copy(a).lerp(b, t).normalize().multiplyScalar(this.planetRadius + 0.45).clone());
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tubeGeo = new THREE.TubeGeometry(curve, 32, 0.16, 6, false);
      const tube = new THREE.Mesh(tubeGeo, cableMat);
      this.cablesGroup.add(tube);
      this.disposables.push(tubeGeo);

      const pulseMesh = new THREE.Mesh(pulseGeo, pulseMat);
      this.cablesGroup.add(pulseMesh);
      this.cablePulses.push({
        mesh: pulseMesh,
        curve,
        t: idx * 0.18,
        speed: 0.22 + (idx % 3) * 0.05,
      });
    });
  }

  private buildDatacentersAndGlobalRail(): void {
    const dcBaseMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.35,
      metalness: 0.78,
    });
    const dcGlowMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });
    const dcRingMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
    });
    const baseGeo = new THREE.BoxGeometry(1.15, 0.75, 1.15);
    const spireGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.3, 8);
    const ringGeo = new THREE.RingGeometry(0.9, 1.18, 20);
    this.disposables.push(dcBaseMat, dcGlowMat, dcRingMat, baseGeo, spireGeo, ringGeo);

    for (const dc of GLOBAL_DATACENTERS) {
      const surf = latLonToVec3(dc.lat, dc.lon, this.planetRadius + 0.52);
      const unit = surf.clone().normalize();
      const g = new THREE.Group();
      g.position.copy(surf);
      g.quaternion.setFromUnitVectors(_up, unit);

      const campus = new THREE.Mesh(baseGeo, dcBaseMat);
      campus.position.y = 0.3;
      const spire = new THREE.Mesh(spireGeo, dcGlowMat);
      spire.position.y = 0.85;
      g.add(campus, spire);
      this.datacentersGroup.add(g);

      const ring = new THREE.Mesh(ringGeo, dcRingMat.clone());
      ring.position.copy(unit).multiplyScalar(this.planetRadius + 0.56);
      ring.lookAt(unit.clone().multiplyScalar(200));
      this.datacentersGroup.add(ring);
      this.dcRings.push(ring);
      this.dcNodes.push({ group: g, ring, pos: surf.clone() });
      this.disposables.push(ring.material as THREE.Material);
    }

    // Continental High-Speed Rail Corridors on Globe
    const railRoutes: Array<[number, number, number, number]> = [
      [40.4, -3.7, 48.85, 2.35],    // Madrid -> Paris AVE/TGV
      [48.85, 2.35, 51.5, -0.12],   // Paris -> London Eurostar
      [35.68, 139.65, 34.69, 135.5], // Tokyo -> Osaka Shinkansen
      [40.71, -74.0, 42.36, -71.06], // NY -> Boston Acela
    ];
    const railMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.72 });
    const trainBeadGeo = new THREE.BoxGeometry(0.65, 0.38, 1.35);
    const trainBeadMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    this.disposables.push(railMat, trainBeadGeo, trainBeadMat);

    railRoutes.forEach(([latA, lonA, latB, lonB], idx) => {
      const a = latLonToVec3(latA, lonA, 1);
      const b = latLonToVec3(latB, lonB, 1);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 16; i++) {
        pts.push(_vA.copy(a).lerp(b, i / 16).normalize().multiplyScalar(this.planetRadius + 0.55).clone());
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const geo = new THREE.TubeGeometry(curve, 20, 0.14, 5, false);
      this.globalRailGroup.add(new THREE.Mesh(geo, railMat));
      this.disposables.push(geo);

      const bead = new THREE.Mesh(trainBeadGeo, trainBeadMat);
      this.globalRailGroup.add(bead);
      this.globalRailTrains.push({
        mesh: bead,
        curve,
        t: idx * 0.25,
        speed: 0.28 + idx * 0.04,
      });
    });
  }

  public triggerLaunch(): void {
    this.activeLaunchIndex = (this.activeLaunchIndex + 1) % this.launches.length;
    const l = this.launches[this.activeLaunchIndex];
    l.active = true;
    l.flightProgress = 0;
    l.trailPoints.length = 0;
    this.rocketLaunchedCount += 1;
  }

  public applyLayers(layers: WorldLayersConfig): void {
    this.satellitesGroup.visible = layers.satellites;
    this.eventsGroup.visible = layers.naturalEvents;
    this.radarGroup.visible = layers.weatherRadar;
    this.thermalGroup.visible = layers.thermalAtmosphere;
    this.cablesGroup.visible = layers.submarineCables;
    this.datacentersGroup.visible = layers.datacenters;
    this.globalRailGroup.visible = layers.infrastructure;
  }

  public setOpticalAndSolarState(sunDir: THREE.Vector3, opticalMode: OpticalFilterMode): void {
    this.solarDir.copy(sunDir).normalize();
    if (this.thermalShellMat) {
      this.thermalShellMat.uniforms.uSolarDir.value.copy(this.solarDir);
      this.thermalShellMat.uniforms.uOpticalMode.value = opticalFilterToInt(opticalMode);
    }
    // Gently soften orbit rings at night/noir so horizon remains crisp and uncluttered
    const orbitOpacity = opticalMode === 'NIGHT_VISION' ? 0.18 : 0.13;
    for (let i = 0; i < this.orbitMaterials.length; i++) {
      this.orbitMaterials[i].opacity = orbitOpacity;
    }
  }

  public getRadarSummary(weather: string, timelineOffsetHours: number): string {
    if (!this.radarGroup.visible) return 'Radar inactivo';
    const intensity =
      weather === 'STORM' ? 'Celdas convectivas severas + rayos' : weather === 'RAIN' ? 'Frente lluvioso moderado' : 'Bandas Doppler activas';
    const phase = Math.abs(timelineOffsetHours) > 0.2 ? ` (${timelineOffsetHours >= 0 ? '+' : ''}${timelineOffsetHours.toFixed(1)}h)` : '';
    return `${intensity}${phase}`;
  }

  public getTrackWorldPosition(id: OrbitalTrackId, out: THREE.Vector3): boolean {
    if (id === 'free') return false;
    if (id === 'rocket') {
      const l = this.launches[this.activeLaunchIndex] ?? this.launches[0];
      l.rocketGroup.getWorldPosition(out);
      return true;
    }
    const sat = this.satellites.find((s) => s.id === id);
    if (!sat) return false;
    sat.group.getWorldPosition(out);
    return true;
  }

  public getCycloneZoneInfo(activeCity: CityId, timelineOffsetHours: number): HazardZoneInfo {
    const cycScale = THREE.MathUtils.clamp(1 + timelineOffsetHours * 0.045, 0.75, 1.4);
    const phaseText =
      timelineOffsetHours < -0.2
        ? `Histórico (${timelineOffsetHours.toFixed(1)}h)`
        : timelineOffsetHours > 0.2
          ? `Proyección (+${timelineOffsetHours.toFixed(1)}h)`
          : 'Tiempo Real';
    return {
      id: 'cyclone',
      name: 'Ciclón Tropical Atlántico',
      kindLabel: 'Ciclón / Vórtice 4D',
      cityId: activeCity,
      areaKm2: Math.round(48500 * cycScale),
      radiusKm: Math.round(124 * cycScale),
      severityPct: Math.round(THREE.MathUtils.clamp(68 * cycScale, 35, 96)),
      phase4DLabel: phaseText,
      description: 'Sistema ciclónico espiral visible en el globo cuya rotación y área evolucionan con la línea de tiempo 4D.',
      localX: 0,
      localZ: 0,
    };
  }

  public getSatellitePasses(cityLat: number, cityLon: number): SatellitePassInfo[] {
    const cityUnit = latLonToVec3(cityLat, cityLon, 1, _vA).clone().normalize();
    const meta: Record<OrbitingSatellite['id'], { name: string; orbitLabel: string; altitudeKm: number; periodMin: number }> = {
      iss: { name: 'Estación Espacial (EEI)', orbitLabel: 'LEO 51.6°', altitudeKm: 418, periodMin: 92 },
      sentinel: { name: 'Sentinel-6 Océanos', orbitLabel: 'Polar 82°', altitudeKm: 1336, periodMin: 112 },
      galileo: { name: 'Galileo Civil GNSS', orbitLabel: 'MEO 56°', altitudeKm: 23222, periodMin: 845 },
      meteosat: { name: 'Meteosat Clima', orbitLabel: 'GEO 4°', altitudeKm: 35786, periodMin: 1436 },
    };

    return this.satellites.map((sat) => {
      sat.group.getWorldPosition(_vB);
      const satDir = _vB.clone().normalize();
      const dot = THREE.MathUtils.clamp(cityUnit.dot(satDir), -1, 1);
      const centralAngleRad = Math.acos(dot);
      // Horizon elevation approximation from scaled sphere
      const elevDeg = Math.round(90 - THREE.MathUtils.radToDeg(centralAngleRad) * 1.15);
      const visibleNow = elevDeg >= 8;
      const info = meta[sat.id];
      const nextPassMinutes = visibleNow
        ? 0
        : Math.max(2, Math.round((Math.max(0, centralAngleRad - 0.35) / Math.PI) * info.periodMin * 0.65));

      return {
        id: sat.id,
        name: info.name,
        orbitLabel: info.orbitLabel,
        altitudeKm: info.altitudeKm,
        elevationDeg: Math.max(-75, elevDeg),
        visibleNow,
        nextPassMinutes,
      };
    });
  }

  public update(
    dt: number,
    elapsed: number,
    timelineOffsetHours = 0,
    cullCtx?: ViewCullingContext,
    radarHighlightBoost = 0
  ): void {
    const time4D = elapsed + timelineOffsetHours * 18;
    let visibleCount = 0;
    let totalLatent = 0;

    // 1. Update Satellites in inclined orbits (keep orbital phase in memory, render only when visible)
    const satsEnabled = this.satellitesGroup.visible;
    for (let i = 0; i < this.satellites.length; i++) {
      const s = this.satellites[i];
      totalLatent++;
      const ang = s.phase + time4D * s.speed;
      s.group.position.set(Math.cos(ang) * s.radius, 0, Math.sin(ang) * s.radius);
      s.orbitPlane.updateMatrixWorld();
      _vWorld.copy(s.group.position).applyMatrix4(s.orbitPlane.matrixWorld);
      const vis = satsEnabled && (!cullCtx || cullCtx.isSphereVisible(_vWorld, 4.5, true, Infinity, 2.5));
      s.group.visible = vis;
      if (vis) {
        visibleCount++;
        s.group.lookAt(0, 0, 0);
        if (s.id === 'meteosat') {
          s.group.rotation.y += elapsed * 2.5;
        }
      }
    }

    // 2. Update Rocket Launches (periodic auto-cycle + active gravity-turn ascent)
    for (let i = 0; i < this.launches.length; i++) {
      const l = this.launches[i];
      totalLatent++;
      if (l.active) {
        l.flightProgress += dt * 0.055;
        const p = Math.min(1, l.flightProgress);
        const padUnit = latLonToVec3(l.padLat, l.padLon, 1, _vA);
        const eastTangent = _vB.set(-padUnit.z, 0, padUnit.x).normalize();

        // Gravity turn: rise vertically then curve smoothly eastward into LEO
        const alt = this.planetRadius + 0.4 + Math.pow(p, 1.35) * 9.5;
        const downrange = Math.pow(Math.max(0, p - 0.12), 1.6) * 0.36;
        _vC.copy(padUnit).addScaledVector(eastTangent, downrange).normalize().multiplyScalar(alt);

        const prevPos = l.rocketGroup.position.clone();
        l.rocketGroup.position.copy(_vC);
        const vis = satsEnabled && (!cullCtx || cullCtx.isSphereVisible(_vC, 5.0, true, Infinity, 2.0));
        l.rocketGroup.visible = vis;
        l.trailLine.visible = vis;
        if (vis) {
          visibleCount++;
          if (p > 0.01) {
            const dir = _vC.clone().sub(prevPos).normalize();
            if (dir.lengthSq() > 0.0001) {
              l.rocketGroup.quaternion.setFromUnitVectors(_up, dir);
            }
          } else {
            l.rocketGroup.quaternion.setFromUnitVectors(_up, padUnit);
          }

          l.flameCone.visible = p < 0.85;
          const flicker = 0.85 + Math.sin(elapsed * 42) * 0.2;
          l.flameCone.scale.set(1, flicker, 1);

          // Volumetric smoke puffs near launch pad
          for (let s = 0; s < l.smokeSprites.length; s++) {
            const sm = l.smokeSprites[s];
            if (p < 0.35) {
              sm.visible = true;
              const age = (p * 3.5 + s * 0.09) % 1;
              sm.position.copy(padUnit).multiplyScalar(this.planetRadius + 0.6 + age * 2.0);
              sm.position.x += Math.cos(s * 2.1) * age * 1.1;
              sm.position.z += Math.sin(s * 2.1) * age * 1.1;
              sm.scale.setScalar(0.5 + age * 1.8);
              (sm.material as THREE.MeshStandardMaterial).opacity = (1 - age) * 0.55;
            } else {
              sm.visible = false;
            }
          }
        } else {
          for (let s = 0; s < l.smokeSprites.length; s++) {
            l.smokeSprites[s].visible = false;
          }
        }

        if (p < 0.92 && l.trailPoints.length < 48) {
          l.trailPoints.push(_vC.clone());
          const posAttr = l.trailLine.geometry.getAttribute('position') as THREE.BufferAttribute;
          const idx = l.trailPoints.length - 1;
          posAttr.setXYZ(idx, _vC.x, _vC.y, _vC.z);
          posAttr.needsUpdate = true;
          l.trailLine.geometry.setDrawRange(0, l.trailPoints.length);
        }

        if (l.flightProgress >= 1.15) {
          l.active = false;
          l.flameCone.visible = false;
          l.smokeSprites.forEach((sm) => (sm.visible = false));
          l.trailPoints.length = 0;
          l.trailLine.geometry.setDrawRange(0, 0);
          l.flightProgress = 1.2;
        }
      } else {
        l.flightProgress += dt * 0.04;
        const padSurf = latLonToVec3(l.padLat, l.padLon, this.planetRadius + 0.45, _vA);
        l.rocketGroup.position.copy(padSurf);
        const vis = satsEnabled && (!cullCtx || cullCtx.isSphereVisible(padSurf, 4.0, true, Infinity, 1.5));
        l.rocketGroup.visible = vis;
        l.trailLine.visible = false;
        if (vis) {
          visibleCount++;
          l.rocketGroup.quaternion.setFromUnitVectors(_up, padSurf.clone().normalize());
        }
        if (l.flightProgress > 2.2) {
          l.active = true;
          l.flightProgress = 0;
          this.activeLaunchIndex = i;
          this.rocketLaunchedCount += 1;
        }
      }
    }

    // 3. Cyclones, Forecast Cones & Seismic Ripples modulated by 4D timeline
    const eventsEnabled = this.eventsGroup.visible;
    const cycScale = THREE.MathUtils.clamp(1 + timelineOffsetHours * 0.04, 0.78, 1.38);
    const forecastT = THREE.MathUtils.clamp((timelineOffsetHours + 12) / 36, 0, 1);
    for (let i = 0; i < this.cyclones.length; i++) {
      totalLatent++;
      const cy = this.cyclones[i];
      const baseSize = i === 0 ? 17.5 : 19.0;
      const vis = eventsEnabled && (!cullCtx || cullCtx.isSphereVisible(cy.mesh.position, baseSize * 0.65, true, Infinity, 3.0));
      cy.mesh.visible = vis;
      cy.coneGroup.visible = vis;
      if (vis) {
        visibleCount++;
        cy.mat.uniforms.uTime.value = elapsed + timelineOffsetHours * 1.4;
        cy.mesh.scale.setScalar(baseSize * cycScale);
        cy.trackCurve.getPointAt(forecastT, _vA);
        cy.forecastMarker.position.copy(_vA);
        cy.forecastMarker.scale.setScalar(0.85 + Math.sin(elapsed * 4 + i) * 0.2);
      }
    }
    for (let i = 0; i < this.seismicRings.length; i++) {
      totalLatent++;
      const r = this.seismicRings[i];
      r.phase = (((r.phase + dt * 0.42) % 1) + 1) % 1;
      const vis = eventsEnabled && (!cullCtx || cullCtx.isSphereVisible(r.mesh.position, 5.5, true, Infinity, 1.5));
      r.mesh.visible = vis;
      if (vis) {
        visibleCount++;
        const scale = 1.0 + r.phase * 4.2;
        r.mesh.scale.setScalar(scale);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - r.phase) * 0.85;
      }
    }

    if (this.thermalGroup.visible && this.thermalShellMat) {
      this.thermalShellMat.uniforms.uTime.value = time4D;
    }

    // 3b. Precipitation Radar Patches & Storm Lightning Density (Frustum & Horizon Culled)
    const radarEnabled = this.radarGroup.visible;
    const radarBoost = THREE.MathUtils.clamp(radarHighlightBoost, 0, 1);
    for (let i = 0; i < this.radarPatches.length; i++) {
      totalLatent++;
      const rp = this.radarPatches[i];
      const driftHours = timelineOffsetHours + elapsed * 0.04;
      const lat = THREE.MathUtils.clamp(rp.baseLat + Math.sin(driftHours * 0.35 + i) * rp.driftLat * 4, -75, 75);
      const lon = rp.baseLon + driftHours * rp.driftLon * 2.2;
      latLonToVec3(lat, lon, this.planetRadius + 1.95, rp.worldPos);
      const vis = radarEnabled && (!cullCtx || cullCtx.isSphereVisible(rp.worldPos, rp.baseScale * 0.55, true, Infinity, 2.5));
      rp.mesh.visible = vis;
      if (vis) {
        visibleCount++;
        rp.mesh.position.copy(rp.worldPos);
        rp.mesh.lookAt(_vA.copy(rp.worldPos).multiplyScalar(2));
        rp.mesh.rotateZ(elapsed * 0.08 + i);
        rp.mesh.scale.setScalar(rp.baseScale * (1 + radarBoost * 0.14));
        const sunAlign = _vA.copy(rp.worldPos).normalize().dot(this.solarDir);
        const nightDamp = THREE.MathUtils.lerp(0.28, 0.72, THREE.MathUtils.smoothstep(sunAlign, -0.35, 0.35));
        rp.mat.opacity = Math.min(0.95, nightDamp + radarBoost * 0.24 + Math.sin(elapsed * 1.4 + i) * 0.08);
      }
    }

    for (let i = 0; i < this.lightningFlashes.length; i++) {
      const lf = this.lightningFlashes[i];
      const parentPatch = this.radarPatches[lf.patchIndex];
      if (!radarEnabled || !parentPatch.mesh.visible) {
        lf.sprite.visible = false;
        continue;
      }
      lf.timer -= dt * (1.6 + radarBoost * 1.4);
      if (lf.timer <= 0) {
        lf.timer = 1.2 + ((i * 0.67 + elapsed * 0.31) % 2.4);
      }
      const flashAlpha = lf.timer > 1.05 ? Math.min(1, (lf.timer - 1.05) * 3.5) : 0;
      if (flashAlpha <= 0.05) {
        lf.sprite.visible = false;
        continue;
      }
      const driftHours = timelineOffsetHours + elapsed * 0.04;
      const lat = parentPatch.baseLat + lf.offsetLat + Math.sin(driftHours * 0.35 + lf.patchIndex) * parentPatch.driftLat * 4;
      const lon = parentPatch.baseLon + lf.offsetLon + driftHours * parentPatch.driftLon * 2.2;
      latLonToVec3(lat, lon, this.planetRadius + 2.35, lf.worldPos);
      const vis = !cullCtx || cullCtx.isSphereVisible(lf.worldPos, 3.0, true, Infinity, 1.5);
      lf.sprite.visible = vis;
      if (vis) {
        lf.sprite.position.copy(lf.worldPos);
        lf.sprite.scale.setScalar(3.4 + flashAlpha * (2.6 + radarBoost * 0.9));
        lf.mat.opacity = flashAlpha * Math.min(1.0, 0.84 + radarBoost * 0.14);
      }
    }

    // 4. Submarine fiber-optic data pulses
    const cablesEnabled = this.cablesGroup.visible;
    for (let i = 0; i < this.cablePulses.length; i++) {
      totalLatent++;
      const cp = this.cablePulses[i];
      cp.t = THREE.MathUtils.clamp((((cp.t + cp.speed * dt) % 1) + 1) % 1, 0, 0.9999);
      cp.curve.getPointAt(cp.t, _vA);
      const vis = cablesEnabled && (!cullCtx || cullCtx.isSphereVisible(_vA, 2.0, true, Infinity, 1.0));
      cp.mesh.visible = vis;
      if (vis) {
        visibleCount++;
        cp.mesh.position.copy(_vA);
      }
    }

    // 5. Global High-Speed Rail trains & Datacenter pulse nodes
    const railEnabled = this.globalRailGroup.visible;
    for (let i = 0; i < this.globalRailTrains.length; i++) {
      totalLatent++;
      const rt = this.globalRailTrains[i];
      rt.t = THREE.MathUtils.clamp((((rt.t + rt.speed * dt) % 1) + 1) % 1, 0, 0.9999);
      rt.curve.getPointAt(rt.t, _vA);
      const vis = railEnabled && (!cullCtx || cullCtx.isSphereVisible(_vA, 2.5, true, Infinity, 1.0));
      rt.mesh.visible = vis;
      if (vis) {
        visibleCount++;
        rt.curve.getPointAt(Math.min(1, rt.t + 0.04), _vB);
        rt.mesh.position.copy(_vA);
        rt.mesh.up.copy(_vA).normalize();
        rt.mesh.lookAt(_vB);
      }
    }

    const dcEnabled = this.datacentersGroup.visible;
    const dcScale = 1.0 + Math.sin(elapsed * 2.8) * 0.18;
    for (let i = 0; i < this.dcNodes.length; i++) {
      totalLatent++;
      const dc = this.dcNodes[i];
      const vis = dcEnabled && (!cullCtx || cullCtx.isSphereVisible(dc.pos, 2.5, true, Infinity, 1.2));
      dc.group.visible = vis;
      dc.ring.visible = vis;
      if (vis) {
        visibleCount++;
        dc.ring.scale.setScalar(dcScale);
      }
    }

    cullCtx?.recordElements(visibleCount, totalLatent);
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
