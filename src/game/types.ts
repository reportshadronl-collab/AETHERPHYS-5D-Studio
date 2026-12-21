export type GameMode = 'adventure' | 'timetrial';
export type GamePhase = 'menu' | 'playing' | 'paused' | 'victory';
export type CraftSurface = 'water' | 'sand' | 'land' | 'air';

export interface CompassTarget {
  id: string;
  label: string;
  kind: 'beacon' | 'ring';
  angleDeg: number; // relative to camera/craft heading: -180..180
  distanceM: number;
}

export interface HudToast {
  id: number;
  title: string;
  detail: string;
  accent: 'gold' | 'aqua' | 'coral';
}

export interface SavedRecords {
  bestScore: number;
  bestTimeSec: number | null;
  muted: boolean;
}

export interface GameSnapshot {
  phase: GamePhase;
  mode: GameMode;
  speedKmh: number;
  altitudeM: number;
  headingDeg: number;
  boostPct: number;
  boosting: boolean;
  airborne: boolean;
  surface: CraftSurface;
  zoneName: string;
  score: number;
  combo: number;
  comboTimerPct: number;
  maxCombo: number;
  beaconsLit: number;
  totalBeacons: number;
  ringsCleared: number;
  totalRings: number;
  relicsFound: number;
  totalRelics: number;
  elapsedSec: number;
  bestScore: number;
  bestTimeSec: number | null;
  newRecord: boolean;
  muted: boolean;
  hasMoved: boolean;
  compassTargets: CompassTarget[];
  toast: HudToast | null;
  webglError: string | null;
}

export interface IslandDef {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  peakHeight: number;
  plateau: number; // 0..1 flat-top factor
  shapeSeed: number;
  hasPalms?: boolean;
  hasPines?: boolean;
}

export interface BeaconDef {
  id: string;
  name: string;
  x: number;
  z: number;
  towerHeight: number;
  accentHex: number;
}

export interface UpdraftDef {
  id: string;
  x: number;
  z: number;
  radius: number;
  height: number;
  liftStrength: number;
}

export interface RampDef {
  id: string;
  x: number;
  z: number;
  yaw: number;
  width: number;
  length: number;
  height: number;
}

export interface RingDef {
  id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  radius: number;
  label?: string;
}

export interface RelicDef {
  id: number;
  x: number;
  y: number;
  z: number;
}
