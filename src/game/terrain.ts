import type { BeaconDef, IslandDef, RampDef, RelicDef, RingDef, UpdraftDef } from './types';

export const SEA_LEVEL = 0;
export const WORLD_PLAY_RADIUS = 415;
export const TERRAIN_SIZE = 960;

export const ISLANDS: ReadonlyArray<IslandDef> = [
  {
    id: 'central',
    name: 'Isla del Faro Central',
    x: 0,
    z: -12,
    radius: 68,
    peakHeight: 16,
    plateau: 0.56,
    shapeSeed: 1.1,
    hasPines: true,
    hasPalms: true,
  },
  {
    id: 'north_arch',
    name: 'Arco de Sal',
    x: 68,
    z: -215,
    radius: 56,
    peakHeight: 22,
    plateau: 0.48,
    shapeSeed: 2.7,
    hasPines: true,
  },
  {
    id: 'north_arch_west',
    name: 'Peñón del Norte',
    x: -36,
    z: -206,
    radius: 42,
    peakHeight: 18,
    plateau: 0.35,
    shapeSeed: 4.3,
    hasPines: true,
  },
  {
    id: 'east_viaduct',
    name: 'Cabo del Acueducto',
    x: 215,
    z: -18,
    radius: 62,
    peakHeight: 15,
    plateau: 0.62,
    shapeSeed: 5.9,
    hasPines: true,
  },
  {
    id: 'east_islet',
    name: 'Islote Dorado',
    x: 155,
    z: 145,
    radius: 44,
    peakHeight: 8.5,
    plateau: 0.58,
    shapeSeed: 7.4,
    hasPalms: true,
  },
  {
    id: 'west_mesa',
    name: 'Cumbre del Viento',
    x: -208,
    z: -28,
    radius: 72,
    peakHeight: 24,
    plateau: 0.68,
    shapeSeed: 9.2,
    hasPines: true,
  },
  {
    id: 'south_atoll',
    name: 'Atolón de Coral',
    x: -110,
    z: 185,
    radius: 60,
    peakHeight: 6.2,
    plateau: 0.64,
    shapeSeed: 11.6,
    hasPalms: true,
  },
  {
    id: 'far_east',
    name: 'Acantilado del Alba',
    x: 295,
    z: -175,
    radius: 48,
    peakHeight: 19,
    plateau: 0.3,
    shapeSeed: 13.8,
    hasPines: true,
  },
  {
    id: 'far_west',
    name: 'Estrella de Espuma',
    x: -290,
    z: 150,
    radius: 45,
    peakHeight: 14,
    plateau: 0.4,
    shapeSeed: 15.1,
    hasPalms: true,
  },
];

export const BEACON_DEFS: ReadonlyArray<BeaconDef> = [
  { id: 'central', name: 'Faro Central', x: 0, z: -14, towerHeight: 36, accentHex: 0xffb347 },
  { id: 'north', name: 'Faro Arco de Sal', x: 66, z: -216, towerHeight: 34, accentHex: 0x38e2d8 },
  { id: 'west', name: 'Faro Cumbre del Viento', x: -208, z: -28, towerHeight: 38, accentHex: 0xff7b6b },
];

export const UPDRAFT_DEFS: ReadonlyArray<UpdraftDef> = [
  { id: 'u1', x: -120, z: -18, radius: 18, height: 52, liftStrength: 34 },
  { id: 'u2', x: 112, z: -115, radius: 17, height: 48, liftStrength: 32 },
  { id: 'u3', x: 105, z: 82, radius: 17, height: 46, liftStrength: 30 },
];

export const RAMP_DEFS: ReadonlyArray<RampDef> = [
  // Launch ramp facing central lighthouse channel
  { id: 'r1', x: -14, z: 118, yaw: Math.PI, width: 14, length: 24, height: 6.5 },
  // Launch ramp leading into eastern viaduct jump
  { id: 'r2', x: 120, z: -8, yaw: Math.PI * 0.5, width: 14, length: 26, height: 7.2 },
  // Launch ramp aiming at Arco de Sal
  { id: 'r3', x: 14, z: -126, yaw: Math.PI, width: 14, length: 24, height: 6.8 },
  // Launch ramp onto West Mesa
  { id: 'r4', x: -118, z: 40, yaw: -Math.PI * 0.65, width: 14, length: 26, height: 7.4 },
];

export const RING_DEFS: ReadonlyArray<RingDef> = [
  { id: 0, x: 0, y: 7.5, z: 126, yaw: 0, radius: 8.5, label: 'Bahía del Alba' },
  { id: 1, x: 46, y: 12.5, z: 68, yaw: 0.45, radius: 8.5 },
  { id: 2, x: 112, y: 16, z: 16, yaw: 1.35, radius: 8.5, label: 'Viaducto del Este' },
  { id: 3, x: 148, y: 20, z: -86, yaw: 0.25, radius: 8.5 },
  { id: 4, x: 105, y: 22, z: -168, yaw: -0.95, radius: 8.5 },
  { id: 5, x: 16, y: 16, z: -210, yaw: Math.PI * 0.5, radius: 9.8, label: 'Arco de Sal' },
  { id: 6, x: -95, y: 24, z: -165, yaw: -2.25, radius: 8.8 },
  { id: 7, x: -148, y: 31, z: -90, yaw: -0.35, radius: 8.8 },
  { id: 8, x: -206, y: 34, z: 48, yaw: 0.5, radius: 8.8, label: 'Cumbre del Viento' },
  { id: 9, x: -165, y: 16, z: 142, yaw: 0.95, radius: 8.8 },
  { id: 10, x: -72, y: 11, z: 196, yaw: 1.65, radius: 8.8, label: 'Atolón de Coral' },
  { id: 11, x: 58, y: 10, z: 175, yaw: -1.15, radius: 8.8 },
];

export const RELIC_DEFS: ReadonlyArray<RelicDef> = [
  { id: 0, x: 0, y: 19, z: 24 },
  { id: 1, x: 16, y: 29, z: -210 },
  { id: 2, x: 215, y: 20, z: -18 },
  { id: 3, x: 155, y: 13.5, z: 145 },
  { id: 4, x: -110, y: 11.5, z: 185 },
  { id: 5, x: -208, y: 30, z: -72 },
  { id: 6, x: 105, y: 34, z: -115 },
  { id: 7, x: -120, y: 35, z: -18 },
  { id: 8, x: 112, y: 10, z: 108 },
  { id: 9, x: -288, y: 19, z: 148 },
  { id: 10, x: 295, y: 24, z: -175 },
  { id: 11, x: -36, y: 22.5, z: -206 },
];

// Deterministic organic 2D noise (zero allocations)
function organicNoise(x: number, z: number, seed: number): number {
  return (
    Math.sin(x * 0.043 + seed) * Math.cos(z * 0.039 - seed * 0.7) * 0.5 +
    Math.sin(x * 0.091 - z * 0.077 + seed * 1.3) * 0.3 +
    Math.cos(x * 0.16 + z * 0.14 - seed * 2.1) * 0.2
  );
}

/**
 * Pure single-source-of-truth terrain height query.
 * Returns elevation in meters relative to SEA_LEVEL = 0.
 */
export function sampleBaseTerrainHeight(x: number, z: number): number {
  let maxH = -6.8;

  for (let i = 0; i < ISLANDS.length; i++) {
    const isl = ISLANDS[i];
    const dx = x - isl.x;
    const dz = z - isl.z;
    const rawDist = Math.hypot(dx, dz);
    if (rawDist > isl.radius * 1.55) continue;

    // Warp coast outline organically for sculpted natural coves
    const angle = Math.atan2(dz, dx);
    const coastWarp =
      1 +
      Math.sin(angle * 3 + isl.shapeSeed) * 0.12 +
      Math.cos(angle * 5 - isl.shapeSeed * 1.4) * 0.06 +
      Math.sin(angle * 2 + isl.shapeSeed * 0.5) * 0.08;
    const effR = isl.radius * coastWarp;
    const t = rawDist / effR;

    let h: number;
    if (t >= 1.35) {
      h = -6.8;
    } else if (t >= 0.92) {
      // Gentle turquoise sandbar shelf underwater
      const u = (1.35 - t) / 0.43;
      h = -6.8 + u * u * 6.8;
    } else {
      // Smooth terraced Mediterranean limestone rise
      const u = Math.max(0, 1 - t / 0.92);
      const shaped = Math.pow(u, 1.0 - isl.plateau * 0.58);
      // Add subtle stepped terrace & rock grain
      const terrace = Math.sin(shaped * Math.PI * 3) * 0.032;
      const micro = organicNoise(x, z, isl.shapeSeed) * 0.85 * Math.min(1, u * 1.8);
      h = (shaped + terrace) * isl.peakHeight + micro;
    }

    if (h > maxH) maxH = h;
  }

  return maxH;
}

/**
 * Includes stone launch ramps so the SolSkiff glides smoothly up and launches skyward.
 */
export function sampleTerrainHeight(x: number, z: number): number {
  let h = sampleBaseTerrainHeight(x, z);

  for (let i = 0; i < RAMP_DEFS.length; i++) {
    const r = RAMP_DEFS[i];
    const dx = x - r.x;
    const dz = z - r.z;
    const cos = Math.cos(r.yaw);
    const sin = Math.sin(r.yaw);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) <= r.width * 0.5 && Math.abs(lz) <= r.length * 0.5) {
      const progress = (lz + r.length * 0.5) / r.length; // 0 (base) -> 1 (lip)
      const rampY = 0.25 + progress * progress * r.height;
      if (rampY > h) h = rampY;
    }
  }

  return h;
}

export function sampleWaveHeight(x: number, z: number, timeSec: number): number {
  return (
    Math.sin(x * 0.055 + timeSec * 1.35) * 0.34 +
    Math.cos(z * 0.048 - timeSec * 1.1) * 0.28 +
    Math.sin((x + z) * 0.095 + timeSec * 1.85) * 0.12
  );
}

export function samplePlayableSurfaceHeight(x: number, z: number, timeSec: number): {
  y: number;
  isWater: boolean;
  isSand: boolean;
} {
  const landY = sampleTerrainHeight(x, z);
  const waveY = sampleWaveHeight(x, z, timeSec);
  if (landY > waveY + 0.05) {
    return { y: landY, isWater: false, isSand: landY < 2.2 };
  }
  return { y: waveY, isWater: true, isSand: false };
}

export function sampleTerrainNormal(
  x: number,
  z: number,
  out: { x: number; y: number; z: number }
): void {
  const eps = 1.6;
  const hl = sampleTerrainHeight(x - eps, z);
  const hr = sampleTerrainHeight(x + eps, z);
  const hd = sampleTerrainHeight(x, z - eps);
  const hu = sampleTerrainHeight(x, z + eps);
  const nx = hl - hr;
  const ny = 2 * eps;
  const nz = hd - hu;
  const inv = 1 / Math.hypot(nx, ny, nz);
  out.x = nx * inv;
  out.y = ny * inv;
  out.z = nz * inv;
}

export function getNearestZoneName(x: number, z: number): string {
  let bestName = 'Mar del Solsticio';
  let bestDist = Infinity;
  for (let i = 0; i < ISLANDS.length; i++) {
    const isl = ISLANDS[i];
    const d = Math.hypot(x - isl.x, z - isl.z) - isl.radius;
    if (d < 28 && d < bestDist) {
      bestDist = d;
      bestName = isl.name;
    }
  }
  return bestName;
}
