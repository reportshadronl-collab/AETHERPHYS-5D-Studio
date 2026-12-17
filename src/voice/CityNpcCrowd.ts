import * as THREE from 'three';
import type { BrainTravelMode } from '../engine/CentralBrainCore';
import type { RegionalBrainDirective } from '../engine/CityRegionalBrain';
import { createNpcCharacter, type NpcAppearanceOptions, type PedestrianRig } from '../engine/ProceduralModels';
import type { ViewCullingContext } from '../engine/RenderCullingAndPool';
import type { CityDefinition, NpcCitizenSummary, RegionBiomeId } from '../engine/types';

interface NpcBlueprint {
  name: string;
  role: string;
  district: string;
  topicHint: string;
  activity: 'walking' | 'conversing' | 'waiting';
  x: number;
  z: number;
  waypoints?: Array<[number, number]>;
  facingYaw: number;
  appearance: NpcAppearanceOptions;
}

interface SimulatedNpc {
  id: string;
  name: string;
  role: string;
  district: string;
  topicHint: string;
  baseActivity: 'walking' | 'conversing' | 'waiting';
  activity: 'walking' | 'conversing' | 'waiting' | 'sheltering';
  pos: THREE.Vector3;
  yaw: number;
  speed: number;
  phase: number;
  waypoints: Array<[number, number]>;
  waypointIdx: number;
  pauseTimer: number;
  shelterTarget: [number, number];
  talkTimer: number;
  stepAccum: number;
  playerReaction: string;
  assignedSlot: number | null;
}

const COVERED_SHELTER_POINTS: Array<[number, number]> = [
  [-24.0, -65.0],
  [26.0, 9.8],
  [-9.8, 34.0],
  [76.0, 65.5],
  [11.2, 26.0],
  [-13.5, 21.5],
  [64.0, -64.0],
  [-66.0, 66.0],
  [136.0, 68.0],
  [-104.0, 96.0],
  [-140.0, -68.0],
  [68.0, -68.0],
];

function findNearestShelter(x: number, z: number): [number, number] {
  let best = COVERED_SHELTER_POINTS[0];
  let bestDist = Infinity;
  for (let i = 0; i < COVERED_SHELTER_POINTS.length; i++) {
    const pt = COVERED_SHELTER_POINTS[i];
    const d = Math.hypot(pt[0] - x, pt[1] - z);
    if (d < bestDist) {
      bestDist = d;
      best = pt;
    }
  }
  return best;
}

interface NpcRigSlot {
  rig: PedestrianRig;
  ring: THREE.Mesh;
  inUse: boolean;
}

const BIOME_NPC_PALETTES: Record<
  RegionBiomeId,
  { skins: number[]; hairs: number[]; coats: number[]; hats: Array<'none' | 'cap' | 'beret'> }
> = {
  mediterranean: {
    skins: [0xe6b89c, 0xdca583, 0xc98f6d],
    hairs: [0x241914, 0x3f2718, 0x5c3a21],
    coats: [0x991b1b, 0x1e3a8a, 0x92400e, 0x065f46, 0x475569, 0x7c2d12],
    hats: ['none', 'beret', 'none', 'cap'],
  },
  europe_north: {
    skins: [0xf1ccb8, 0xe8b99d, 0xd49c7c],
    hairs: [0x3b281e, 0x6b4b2a, 0x1f1916, 0x8a6434],
    coats: [0x1e293b, 0x334155, 0x0f766e, 0x4338ca, 0x7c2d12, 0x3f6212],
    hats: ['beret', 'none', 'cap', 'none'],
  },
  latin_tropical: {
    skins: [0x9c6240, 0xb87a52, 0x7a492e, 0xd1946a],
    hairs: [0x171412, 0x241914, 0x332018],
    coats: [0xd97706, 0x0d9488, 0xe11d48, 0x2563eb, 0xca8a04, 0x16a34a],
    hats: ['none', 'cap', 'none', 'beret'],
  },
  latin_andean: {
    skins: [0xc98f6d, 0xb57a56, 0xdda886, 0x8f5b3c],
    hairs: [0x181412, 0x241914, 0x3b2718],
    coats: [0xb91c1c, 0x0f766e, 0xd97706, 0x1d4ed8, 0x7c2d12, 0x475569],
    hats: ['beret', 'none', 'cap', 'none'],
  },
  north_america: {
    skins: [0xe5b799, 0x8d5534, 0xc98a63, 0xf0c9b2],
    hairs: [0x1c1917, 0x451a03, 0x78350f, 0x111827],
    coats: [0x1e293b, 0x7c2d12, 0x0f766e, 0x3730a3, 0x52525b, 0xb45309],
    hats: ['cap', 'none', 'beret', 'none'],
  },
  east_asia: {
    skins: [0xf1cbb5, 0xe8bc9e, 0xd9ab8d],
    hairs: [0x111827, 0x1f1916, 0x2b221e],
    coats: [0x1e293b, 0x334155, 0x0369a1, 0x4b5563, 0xbe185d, 0x0f766e],
    hats: ['none', 'cap', 'none', 'none'],
  },
  southeast_asia: {
    skins: [0xd8a37f, 0xc48a64, 0xe6b998],
    hairs: [0x141210, 0x221c18, 0x1c1917],
    coats: [0x0d9488, 0x0284c7, 0xd97706, 0x16a34a, 0x475569, 0xe11d48],
    hats: ['none', 'cap', 'none', 'none'],
  },
  middle_east_arid: {
    skins: [0xd69f78, 0xc2875e, 0xe4b895, 0xa8704a],
    hairs: [0x171412, 0x241914, 0x111827],
    coats: [0xe2e8f0, 0x92400e, 0x0f766e, 0xb45309, 0x334155, 0x1e3a8a],
    hats: ['none', 'none', 'cap', 'none'],
  },
  africa_savanna: {
    skins: [0x6b3e26, 0x824d31, 0x56301c, 0x9c6240],
    hairs: [0x111111, 0x1b1614, 0x241d19],
    coats: [0xd97706, 0x16a34a, 0x0284c7, 0xb91c1c, 0xca8a04, 0x0f766e],
    hats: ['none', 'cap', 'none', 'beret'],
  },
  oceania_coastal: {
    skins: [0xe7b99a, 0xd9a17c, 0xc2855e, 0xf2ccb3],
    hairs: [0x3f2718, 0x784f2a, 0x1f1916, 0x9a7038],
    coats: [0x0284c7, 0x0d9488, 0x334155, 0xd97706, 0x15803d, 0x475569],
    hats: ['cap', 'none', 'cap', 'none'],
  },
};

const BIOME_NAME_POOLS: Record<RegionBiomeId, string[]> = {
  mediterranean: ['Carmen Ruiz', 'Mateo Serrano', 'Lucía Navarro', 'Diego Morales', 'Elena Vargas', 'Sofía Gil', 'Pablo Ortega', 'Clara Mendoza'],
  europe_north: ['Camille Laurent', 'Oliver Bennett', 'Lukas Weber', 'Freja Lindholm', 'Sander Vermeulen', 'Klara Novak', 'Henrik Holm', 'Nora Davies'],
  latin_tropical: ['Valeria Peña', 'Kelvin Rosario', 'Camila Mejía', 'Rafael Batista', 'Nadia Guzmán', 'Héctor Almonte', 'Isabel Cruz', 'Mateo Silva'],
  latin_andean: ['Sofía Paredes', 'Andrés Rojas', 'Camila Quispe', 'Santiago Vega', 'Valentina Soto', 'Gabriel Torres', 'Luciana Mora', 'Diego Salazar'],
  north_america: ['Maya Brooks', 'Marcus Cole', 'Elena Kim', 'Liam Murphy', 'Chloe Rivera', 'Noah Bennett', 'Zoe Carter', 'Arthur Vance'],
  east_asia: ['Haruka Sato', 'Kenji Takahashi', 'Min-ji Park', 'Ren Watanabe', 'Wei Chen', 'Sora Tanaka', 'Joon-ho Lee', 'Yuna Kobayashi'],
  southeast_asia: ['Mei Lin Tan', 'Arjun Nair', 'Niran Chai', 'Siti Nurhaliza', 'Ananya Rao', 'Kiran Patel', 'Pimchanok S.', 'Ravi Kumar'],
  middle_east_arid: ['Layla Al-Mansoor', 'Omar Hassan', 'Nadia El-Sayed', 'Tariq Al-Nuaimi', 'Yasmin Farid', 'Karim Mansour', 'Salma Zahra', 'Zayd Haddad'],
  africa_savanna: ['Amara Okafor', 'Chidi Nwosu', 'Wanjiku Kamau', 'Thabo Mbeki', 'Zainab Bello', 'Kofi Mensah', 'Naledi Molefe', 'Tunde Adeyemi'],
  oceania_coastal: ['Chloe Taylor', 'Liam Gallagher', 'Aroha Wiremu', 'Jack Mitchell', 'Tessa Reid', 'Noah Fraser', 'Sienna Cook', 'Maui Rangi'],
};

function hashSeed(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) >>> 0;
  }
  return h;
}

function getCityNpcBlueprints(city: CityDefinition): NpcBlueprint[] {
  const p = BIOME_NPC_PALETTES[city.regionBiome] ?? BIOME_NPC_PALETTES.mediterranean;
  const names = BIOME_NAME_POOLS[city.regionBiome] ?? BIOME_NAME_POOLS.mediterranean;
  const shift = hashSeed(city.id) % names.length;
  const [d0, d1, d2, d3, d4] = city.districtNames;
  const transit = city.transitModes[0] ?? 'transporte urbano';

  const defs = [
    { name: names[(0 + shift) % names.length], role: 'Guía de Arquitectura', district: d0, topicHint: `Historia y diseño de ${city.landmarkName}` },
    { name: names[(1 + shift) % names.length], role: 'Barista de Terraza', district: d0, topicHint: `Cafés de barrio y paseos peatonales por ${city.name}` },
    { name: names[(2 + shift) % names.length], role: 'Técnica Ambiental', district: d1, topicHint: `Fauna local, brisa urbana y prevención de incendios` },
    { name: names[(3 + shift) % names.length], role: 'Coordinador de Movilidad', district: d2, topicHint: `Red de ${transit} y bicicletas públicas` },
    { name: names[(4 + shift) % names.length], role: 'Ingeniera Hídrica', district: d4, topicHint: `Estado del embalse y recarga de hidroaviones` },
    { name: names[(5 + shift) % names.length], role: 'Cronista Local', district: d3, topicHint: `Cultura cotidiana y música en ${city.radioStation}` },
    { name: names[(6 + shift) % names.length], role: 'Pasajero de Tránsito', district: d2, topicHint: `Conexión rápida por ${transit}` },
    { name: names[(7 + shift) % names.length], role: 'Fotógrafa Urbana', district: d1, topicHint: `Mejores encuadres de ${city.landmarkName}` },
  ];

  return [
    // Conversing pair in central civic plaza
    {
      ...defs[0],
      activity: 'conversing',
      x: 9.5,
      z: 6.5,
      facingYaw: -Math.PI * 0.7,
      appearance: {
        jacketColor: p.coats[0],
        pantsColor: 0x1e293b,
        skinColor: p.skins[0],
        hairColor: p.hairs[0],
        hatStyle: p.hats[1],
      },
    },
    {
      ...defs[1],
      activity: 'conversing',
      x: 11.0,
      z: 7.5,
      facingYaw: Math.PI * 0.3,
      appearance: {
        jacketColor: p.coats[1],
        pantsColor: 0x334155,
        skinColor: p.skins[1 % p.skins.length],
        hairColor: p.hairs[1 % p.hairs.length],
        hatStyle: 'none',
      },
    },
    // Sidewalk walkers patrolling wide boulevard loops
    {
      ...defs[2],
      activity: 'walking',
      x: -12,
      z: 16,
      waypoints: [[-12, 16], [64, 16], [64, -64], [-12, -64]],
      facingYaw: Math.PI / 2,
      appearance: {
        jacketColor: p.coats[2],
        pantsColor: 0x1e293b,
        skinColor: p.skins[2 % p.skins.length],
        hairColor: p.hairs[0],
        hasBag: true,
      },
    },
    {
      ...defs[3],
      activity: 'walking',
      x: 20,
      z: -14,
      waypoints: [[20, -14], [-64, -14], [-64, 64], [20, 64]],
      facingYaw: -Math.PI / 2,
      appearance: {
        jacketColor: p.coats[3],
        pantsColor: 0x374151,
        skinColor: p.skins[0],
        hairColor: p.hairs[2 % p.hairs.length],
        hatStyle: p.hats[3],
      },
    },
    // Near Café / Storefront conversing pair
    {
      ...defs[4],
      activity: 'conversing',
      x: -13.5,
      z: 21.5,
      facingYaw: 0.4,
      appearance: {
        jacketColor: p.coats[4],
        pantsColor: 0x1f2937,
        skinColor: p.skins[1 % p.skins.length],
        hairColor: p.hairs[1 % p.hairs.length],
      },
    },
    {
      ...defs[5],
      activity: 'conversing',
      x: -12.0,
      z: 22.8,
      facingYaw: -2.7,
      appearance: {
        jacketColor: p.coats[5],
        pantsColor: 0x334155,
        skinColor: p.skins[2 % p.skins.length],
        hairColor: p.hairs[0],
        hasBag: true,
      },
    },
    // Waiting at transit shelter near viaduct boulevard
    {
      ...defs[6],
      activity: 'waiting',
      x: -24.0,
      z: -64.5,
      facingYaw: 0,
      appearance: {
        jacketColor: p.coats[1],
        pantsColor: 0x1e293b,
        skinColor: p.skins[0],
        hairColor: p.hairs[1 % p.hairs.length],
      },
    },
    // Walking along South/East avenue
    {
      ...defs[7],
      activity: 'walking',
      x: 11,
      z: 36,
      waypoints: [[11, 36], [11, 138], [-11, 138], [-11, 36]],
      facingYaw: 0,
      appearance: {
        jacketColor: p.coats[0],
        pantsColor: 0x27272a,
        skinColor: p.skins[1 % p.skins.length],
        hairColor: p.hairs[2 % p.hairs.length],
        hatStyle: p.hats[0],
        hasBag: true,
      },
    },
    // Outer districts & park walkers kept lightweight in memory until entering camera frustum
    {
      ...defs[0],
      name: `${defs[0].name.split(' ')[0]} · Norte`,
      district: d2,
      activity: 'walking',
      x: 68,
      z: -66,
      waypoints: [[68, -66], [142, -66], [142, -142], [68, -142]],
      facingYaw: 0,
      appearance: { jacketColor: p.coats[2], pantsColor: 0x1e293b, skinColor: p.skins[0], hairColor: p.hairs[0] },
    },
    {
      ...defs[2],
      name: `${defs[2].name.split(' ')[0]} · Parque`,
      district: d1,
      activity: 'walking',
      x: -102,
      z: 96,
      waypoints: [[-102, 96], [-134, 96], [-134, 134], [-102, 134]],
      facingYaw: Math.PI / 2,
      appearance: { jacketColor: p.coats[3], pantsColor: 0x334155, skinColor: p.skins[1 % p.skins.length], hairColor: p.hairs[1 % p.hairs.length] },
    },
    {
      ...defs[4],
      name: `${defs[4].name.split(' ')[0]} · Costa`,
      district: d3,
      activity: 'walking',
      x: 138,
      z: 68,
      waypoints: [[138, 68], [138, 146], [68, 146], [68, 68]],
      facingYaw: Math.PI,
      appearance: { jacketColor: p.coats[4], pantsColor: 0x1f2937, skinColor: p.skins[2 % p.skins.length], hairColor: p.hairs[0], hasBag: true },
    },
    {
      ...defs[5],
      name: `${defs[5].name.split(' ')[0]} · Bulevar`,
      district: d3,
      activity: 'conversing',
      x: -66,
      z: 66,
      facingYaw: 0.8,
      appearance: { jacketColor: p.coats[5], pantsColor: 0x27272a, skinColor: p.skins[0], hairColor: p.hairs[1 % p.hairs.length] },
    },
    {
      ...defs[6],
      name: `${defs[6].name.split(' ')[0]} · Estación`,
      district: d2,
      activity: 'waiting',
      x: 64,
      z: -64,
      facingYaw: -0.4,
      appearance: { jacketColor: p.coats[1], pantsColor: 0x1e293b, skinColor: p.skins[1 % p.skins.length], hairColor: p.hairs[2 % p.hairs.length] },
    },
    {
      ...defs[7],
      name: `${defs[7].name.split(' ')[0]} · Mirador`,
      district: d4,
      activity: 'walking',
      x: -142,
      z: -68,
      waypoints: [[-142, -68], [-68, -68], [-68, -142], [-142, -142]],
      facingYaw: Math.PI * 0.5,
      appearance: { jacketColor: p.coats[0], pantsColor: 0x334155, skinColor: p.skins[0], hairColor: p.hairs[0], hatStyle: p.hats[1] },
    },
  ];
}

export class CityNpcCrowd {
  public readonly root = new THREE.Group();
  private npcs: SimulatedNpc[] = [];
  private rigPool: NpcRigSlot[] = [];
  private visibleCandidates: Array<{
    npcIdx: number;
    dist: number;
    isSpeaking: boolean;
    isMoving: boolean;
    playerNear: boolean;
  }> = [];
  private disposables: Array<{ dispose: () => void }> = [];
  private speakingNpcId: string | null = null;

  constructor(city: CityDefinition, maxAnisotropy: number) {
    const blueprints = getCityNpcBlueprints(city);
    const ringGeo = new THREE.RingGeometry(0.65, 0.82, 24);
    ringGeo.rotateX(-Math.PI / 2);
    this.disposables.push(ringGeo);

    // Pre-allocate bounded pool of 10 3D NPC rigs while keeping all 14 citizens simulated in memory
    const poolCapacity = Math.min(10, blueprints.length);
    for (let s = 0; s < poolCapacity; s++) {
      const bp = blueprints[s];
      const rig = createNpcCharacter(bp.appearance, maxAnisotropy);
      rig.group.visible = false;
      this.root.add(rig.group);
      this.disposables.push(rig);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.visible = false;
      this.root.add(ring);
      this.disposables.push(ringMat);

      this.rigPool.push({ rig, ring, inUse: false });
    }

    for (let i = 0; i < blueprints.length; i++) {
      const bp = blueprints[i];
      this.npcs.push({
        id: `${city.id}_npc_${i}`,
        name: bp.name,
        role: bp.role,
        district: bp.district,
        topicHint: bp.topicHint,
        baseActivity: bp.activity,
        activity: bp.activity,
        pos: new THREE.Vector3(bp.x, 0.17, bp.z),
        yaw: bp.facingYaw,
        speed: 1.65 + (i % 3) * 0.25,
        phase: i * 1.37,
        waypoints: bp.waypoints ?? [],
        waypointIdx: 0,
        pauseTimer: 0,
        shelterTarget: findNearestShelter(bp.x, bp.z),
        talkTimer: 0,
        stepAccum: 0,
        playerReaction: 'Paseo vecinal',
        assignedSlot: null,
      });
    }
  }

  public triggerNpcConversation(npcId: string, durationSeconds = 5.5): void {
    this.speakingNpcId = npcId;
    for (let i = 0; i < this.npcs.length; i++) {
      if (this.npcs[i].id === npcId) {
        this.npcs[i].talkTimer = durationSeconds;
      }
    }
  }

  public getNearestNpc(playerPos: THREE.Vector3, maxDistance = 16): NpcCitizenSummary | null {
    let best: SimulatedNpc | null = null;
    let bestDist = maxDistance;
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      const d = Math.hypot(playerPos.x - n.pos.x, playerPos.z - n.pos.z);
      if (d < bestDist) {
        bestDist = d;
        best = n;
      }
    }
    if (!best) return null;
    return {
      id: best.id,
      name: best.name,
      role: best.role,
      district: best.district,
      distanceMeters: Math.round(bestDist),
      topicHint: best.topicHint,
      activity: best.activity,
      playerReaction: best.playerReaction,
    };
  }

  public getSimulatedNpcCount(): number {
    return this.npcs.length;
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    cullCtx?: ViewCullingContext,
    regional?: RegionalBrainDirective,
    travelMode: BrainTravelMode = 'FOOT'
  ): void {
    this.visibleCandidates.length = 0;
    const paceMult = regional ? regional.paceMultiplier : 1.0;
    const shelteringActive = regional ? regional.shelterSeekFactor > 0.25 : false;
    const shadeStopProb = regional ? regional.shadeStopProbability : 0.12;
    const distantTickScale = regional ? Math.max(0.28, regional.distantNpcTickScale) : 1.0;
    const distantMinInterval = 0.016 / distantTickScale;
    const npcCullDist = cullCtx ? Math.max(115, 175 * cullCtx.distanceScale) : 175;
    const reactDist = travelMode === 'PILOT' || travelMode === 'COCKPIT' ? 42 : 16;

    // 1. Advance all 14 citizen states in lightweight memory (throttle distant NPCs smoothly under sustained load)
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      if (n.talkTimer > 0) {
        n.talkTimer = Math.max(0, n.talkTimer - dt);
        if (n.talkTimer === 0 && this.speakingNpcId === n.id) {
          this.speakingNpcId = null;
        }
      }
      if (n.pauseTimer > 0) {
        n.pauseTimer = Math.max(0, n.pauseTimer - dt);
      }

      const distToPlayer = Math.hypot(playerPos.x - n.pos.x, playerPos.z - n.pos.z);
      const isSpeaking = n.talkTimer > 0;
      const playerNear = distToPlayer < reactDist;

      let stepDt = dt;
      let skipKinematics = false;
      if (distToPlayer > 28 && !isSpeaking && !playerNear && distantTickScale < 0.96) {
        n.stepAccum += dt;
        if (n.stepAccum < distantMinInterval) {
          skipKinematics = true;
        } else {
          stepDt = Math.min(0.18, n.stepAccum);
          n.stepAccum = 0;
        }
      } else {
        n.stepAccum = 0;
      }

      if (playerNear) {
        if (travelMode === 'PILOT' || travelMode === 'COCKPIT') {
          n.playerReaction = 'Observa el sobrevuelo civil';
        } else if (travelMode === 'BICYCLE') {
          n.playerReaction = 'Cede paso y saluda al ciclista';
        } else if (travelMode === 'CAR') {
          n.playerReaction = 'Atento al tránsito en acera';
        } else if (travelMode === 'BOAT') {
          n.playerReaction = 'Saluda hacia la embarcación';
        } else {
          n.playerReaction = regional ? regional.playerReactionCue : 'Saludo vecinal cercano';
        }
      } else if (shelteringActive) {
        n.playerReaction = 'Resguardado bajo cubierta por clima';
      } else {
        n.playerReaction = regional ? regional.state.localMoodSummary : 'Rutina de barrio';
      }

      let isMovingNow = false;

      if (!skipKinematics) {
        if (isSpeaking) {
          n.activity = n.baseActivity;
          const targetYaw = Math.atan2(playerPos.x - n.pos.x, playerPos.z - n.pos.z);
          let dYaw = targetYaw - n.yaw;
          while (dYaw > Math.PI) dYaw -= Math.PI * 2;
          while (dYaw < -Math.PI) dYaw += Math.PI * 2;
          n.yaw += dYaw * Math.min(1, stepDt * 8);
        } else if (shelteringActive && (n.baseActivity === 'walking' || n.baseActivity === 'waiting')) {
          const [sx, sz] = n.shelterTarget;
          const dx = sx - n.pos.x;
          const dz = sz - n.pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 1.5) {
            n.activity = 'walking';
            isMovingNow = true;
            const stepSpeed = n.speed * paceMult;
            n.pos.x += (dx / dist) * stepSpeed * stepDt;
            n.pos.z += (dz / dist) * stepSpeed * stepDt;
            const targetYaw = Math.atan2(dx, dz);
            let dYaw = targetYaw - n.yaw;
            while (dYaw > Math.PI) dYaw -= Math.PI * 2;
            while (dYaw < -Math.PI) dYaw += Math.PI * 2;
            n.yaw += dYaw * Math.min(1, stepDt * 7);
            n.phase += stepDt * 7.2 * paceMult;
          } else {
            n.activity = 'sheltering';
          }
        } else {
          n.activity = n.baseActivity;
          if (n.activity === 'walking' && n.waypoints.length > 1) {
            if (n.pauseTimer <= 0) {
              const [tx, tz] = n.waypoints[n.waypointIdx];
              const dx = tx - n.pos.x;
              const dz = tz - n.pos.z;
              const dist = Math.hypot(dx, dz);
              if (dist < 0.85) {
                n.waypointIdx = (n.waypointIdx + 1) % n.waypoints.length;
                // Deterministic cultural pause in plazas/shade based on RegionalBrain probability
                const deterministicSlot = ((i * 7 + n.waypointIdx * 3) % 10) / 10;
                if (deterministicSlot < shadeStopProb) {
                  n.pauseTimer = 2.6 + (i % 3) * 0.8;
                }
              } else {
                isMovingNow = true;
                const stepSpeed = n.speed * paceMult;
                n.pos.x += (dx / dist) * stepSpeed * stepDt;
                n.pos.z += (dz / dist) * stepSpeed * stepDt;
                const targetYaw = Math.atan2(dx, dz);
                let dYaw = targetYaw - n.yaw;
                while (dYaw > Math.PI) dYaw -= Math.PI * 2;
                while (dYaw < -Math.PI) dYaw += Math.PI * 2;
                n.yaw += dYaw * Math.min(1, stepDt * 6);
                n.phase += stepDt * 7.2 * paceMult;
              }
            } else if (playerNear) {
              const targetYaw = Math.atan2(playerPos.x - n.pos.x, playerPos.z - n.pos.z);
              let dYaw = targetYaw - n.yaw;
              while (dYaw > Math.PI) dYaw -= Math.PI * 2;
              while (dYaw < -Math.PI) dYaw += Math.PI * 2;
              n.yaw += dYaw * Math.min(1, stepDt * 4);
            }
          } else if (playerNear && distToPlayer < 12) {
            const targetYaw = Math.atan2(playerPos.x - n.pos.x, playerPos.z - n.pos.z);
            let dYaw = targetYaw - n.yaw;
            while (dYaw > Math.PI) dYaw -= Math.PI * 2;
            while (dYaw < -Math.PI) dYaw += Math.PI * 2;
            n.yaw += dYaw * Math.min(1, stepDt * 3.5);
          }
        }
      }

      const inFrustum = cullCtx
        ? cullCtx.isPointVisible(n.pos.x, 1.0, n.pos.z, 1.8, npcCullDist, true) || isSpeaking
        : distToPlayer < npcCullDist || isSpeaking;

      if (!inFrustum) {
        if (n.assignedSlot !== null) {
          this.rigPool[n.assignedSlot].inUse = false;
          n.assignedSlot = null;
        }
      } else {
        this.visibleCandidates.push({
          npcIdx: i,
          dist: distToPlayer,
          isSpeaking,
          isMoving: isMovingNow,
          playerNear,
        });
      }
    }

    // 2. Sort visible citizens by proximity and bind up to 10 pooled 3D character rigs
    this.visibleCandidates.sort((a, b) => a.dist - b.dist);

    // Keep sticky slots for top visible citizens, release overflow beyond pool capacity
    for (let k = 0; k < this.visibleCandidates.length; k++) {
      const n = this.npcs[this.visibleCandidates[k].npcIdx];
      if (k >= this.rigPool.length && n.assignedSlot !== null) {
        this.rigPool[n.assignedSlot].inUse = false;
        n.assignedSlot = null;
      }
    }

    let activeRigs = 0;
    for (let k = 0; k < this.visibleCandidates.length && k < this.rigPool.length; k++) {
      const cand = this.visibleCandidates[k];
      const n = this.npcs[cand.npcIdx];
      if (n.assignedSlot === null) {
        // Acquire first free rig slot from pool
        for (let s = 0; s < this.rigPool.length; s++) {
          if (!this.rigPool[s].inUse) {
            this.rigPool[s].inUse = true;
            n.assignedSlot = s;
            break;
          }
        }
      }
      if (n.assignedSlot === null) continue;

      const slot = this.rigPool[n.assignedSlot];
      const rig = slot.rig;
      const ring = slot.ring;
      activeRigs += 1;

      rig.group.visible = true;
      ring.visible = true;
      rig.group.position.copy(n.pos);
      rig.group.rotation.y = n.yaw;

      const walkingNow = !cand.isSpeaking && cand.isMoving;
      if (walkingNow) {
        const lw = Math.sin(n.phase);
        const rw = Math.sin(n.phase + Math.PI);
        rig.hips.position.y = 0.92 + Math.abs(lw) * 0.025;
        rig.leftThigh.rotation.x = -lw * 0.42;
        rig.rightThigh.rotation.x = -rw * 0.42;
        rig.leftShin.rotation.x = Math.max(0.06, Math.sin(n.phase + 0.5) * 0.52);
        rig.rightShin.rotation.x = Math.max(0.06, Math.sin(n.phase + Math.PI + 0.5) * 0.52);
        rig.leftUpperArm.rotation.x = lw * 0.34;
        rig.rightUpperArm.rotation.x = cand.playerNear && (travelMode === 'FOOT' || travelMode === 'BICYCLE')
          ? -0.95 + Math.sin(elapsed * 5.0) * 0.18
          : rw * 0.34;
        rig.leftForearm.rotation.x = -0.35;
        rig.rightForearm.rotation.x = cand.playerNear ? -0.65 : -0.35;
        rig.head.rotation.y = cand.playerNear
          ? Math.sin(elapsed * 2.2) * 0.16
          : Math.sin(elapsed * 0.8 + cand.npcIdx) * 0.08;
        rig.head.rotation.x = travelMode === 'PILOT' || travelMode === 'COCKPIT' ? -0.25 : 0;
      } else {
        const gesturing = n.activity === 'conversing' || cand.isSpeaking;
        const waving = !gesturing && cand.playerNear && n.activity !== 'sheltering';
        const gWave = Math.sin(elapsed * 3.6 + cand.npcIdx * 1.9);
        rig.hips.position.y = 0.92 + Math.sin(elapsed * 2 + cand.npcIdx) * 0.007;
        rig.leftThigh.rotation.x = THREE.MathUtils.damp(rig.leftThigh.rotation.x, 0, 10, dt);
        rig.rightThigh.rotation.x = THREE.MathUtils.damp(rig.rightThigh.rotation.x, 0, 10, dt);
        rig.leftShin.rotation.x = THREE.MathUtils.damp(rig.leftShin.rotation.x, 0.04, 10, dt);
        rig.rightShin.rotation.x = THREE.MathUtils.damp(rig.rightShin.rotation.x, 0.04, 10, dt);
        rig.rightUpperArm.rotation.x = gesturing
          ? -0.55 + gWave * 0.25
          : waving
            ? -1.25 + Math.sin(elapsed * 6.0) * 0.22
            : n.activity === 'sheltering'
              ? -0.45
              : -0.05;
        rig.rightForearm.rotation.x = gesturing
          ? -0.75 + Math.cos(elapsed * 4.2 + cand.npcIdx) * 0.22
          : waving
            ? -0.85
            : n.activity === 'sheltering'
              ? -0.95
              : -0.18;
        rig.leftUpperArm.rotation.x = gesturing
          ? -0.28 - gWave * 0.12
          : n.activity === 'sheltering'
            ? -0.42
            : 0.05;
        rig.leftForearm.rotation.x = gesturing ? -0.55 : n.activity === 'sheltering' ? -0.92 : -0.16;
        rig.head.rotation.y = gesturing
          ? Math.sin(elapsed * 2.1 + cand.npcIdx) * 0.18
          : cand.playerNear
            ? Math.sin(elapsed * 1.4) * 0.14
            : Math.sin(elapsed * 0.7 + cand.npcIdx) * 0.25;
        rig.head.rotation.x = cand.playerNear && (travelMode === 'PILOT' || travelMode === 'COCKPIT') ? -0.32 : 0;
      }

      ring.position.set(n.pos.x, 0.19, n.pos.z);
      const ringMat = ring.material as THREE.MeshBasicMaterial;
      const showRing = cand.dist < 14 || cand.isSpeaking;
      ringMat.color.setHex(
        cand.isSpeaking ? 0x34d399 : n.activity === 'sheltering' ? 0xf59e0b : 0x38bdf8
      );
      ringMat.opacity = showRing ? (cand.isSpeaking ? 0.85 : 0.45) : 0.0;
      ring.scale.setScalar(cand.isSpeaking ? 1.25 + Math.sin(elapsed * 6) * 0.08 : 1.0);
    }

    // 3. Suspend unused GPU rig slots
    for (let s = 0; s < this.rigPool.length; s++) {
      if (!this.rigPool[s].inUse) {
        this.rigPool[s].rig.group.visible = false;
        this.rigPool[s].ring.visible = false;
      }
    }

    cullCtx?.recordNpcPool(activeRigs, this.rigPool.length);
    cullCtx?.recordElements(activeRigs, this.npcs.length);
  }

  public dispose(): void {
    for (let i = 0; i < this.disposables.length; i++) {
      this.disposables[i].dispose();
    }
  }
}
