import type {
  AirQualityLevel,
  CityId,
  GameMode,
  HazardZoneId,
  OpticalFilterMode,
  WeatherMode,
} from './types';

export interface ShareableScenePayload {
  v: 1;
  cityId: CityId;
  scaleView: 'GLOBE' | 'CITY';
  mode: GameMode;
  weather: WeatherMode;
  solarHourUtc: number;
  timelineOffsetHours: number;
  airQuality: AirQualityLevel;
  opticalFilter: OpticalFilterMode;
  cockpitView: boolean;
  selectedZoneId: HazardZoneId | null;
  cam: [number, number, number];
  target: [number, number, number];
}

export function encodeSceneShareCode(payload: ShareableScenePayload): string {
  const compact = JSON.stringify(payload);
  try {
    const bytes = new TextEncoder().encode(compact);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return 'TV1-' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch {
    return '';
  }
}

export function decodeSceneShareCode(raw: string): ShareableScenePayload | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let token = trimmed;
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = new URL(trimmed);
      token = url.searchParams.get('scene') || '';
    } else if (trimmed.includes('scene=')) {
      const m = trimmed.match(/scene=([A-Za-z0-9_-]+)/);
      token = m ? m[1] : '';
    }
  } catch {
    // fallback to raw token
  }

  if (!token.startsWith('TV1-')) return null;
  const b64 = token.slice(4).replace(/-/g, '+').replace(/_/g, '/');
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<ShareableScenePayload>;
    if (
      parsed.v !== 1 ||
      typeof parsed.cityId !== 'string' ||
      !parsed.cityId.trim() ||
      !Array.isArray(parsed.cam) ||
      !Array.isArray(parsed.target)
    ) {
      return null;
    }
    return {
      v: 1,
      cityId: parsed.cityId,
      scaleView: parsed.scaleView === 'CITY' ? 'CITY' : 'GLOBE',
      mode: parsed.mode || 'ORBITAL',
      weather: parsed.weather || 'CLEAR',
      solarHourUtc: typeof parsed.solarHourUtc === 'number' ? parsed.solarHourUtc : 14.5,
      timelineOffsetHours: typeof parsed.timelineOffsetHours === 'number' ? parsed.timelineOffsetHours : 0,
      airQuality: parsed.airQuality || 'GOOD',
      opticalFilter: parsed.opticalFilter || 'NORMAL',
      cockpitView: Boolean(parsed.cockpitView),
      selectedZoneId: parsed.selectedZoneId ?? null,
      cam: [Number(parsed.cam[0]) || 0, Number(parsed.cam[1]) || 45, Number(parsed.cam[2]) || 80],
      target: [Number(parsed.target[0]) || 0, Number(parsed.target[1]) || 0, Number(parsed.target[2]) || 0],
    };
  } catch {
    return null;
  }
}

export function buildSceneShareUrl(code: string): string {
  if (typeof window === 'undefined' || !code) return '';
  const url = new URL(window.location.href);
  url.searchParams.set('scene', code);
  return url.toString();
}
