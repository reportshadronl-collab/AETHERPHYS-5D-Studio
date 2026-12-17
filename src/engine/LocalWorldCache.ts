import type { CityId, MapStyleMode, WeatherMode, WorldLayersConfig } from './types';

const STORAGE_KEY = 'terraviva_world_cache_v1';

export interface CachedWorldState {
  version: 1;
  activeCity: CityId;
  customGeo?: { lat: number; lon: number; label: string };
  mapStyle: MapStyleMode;
  weather: WeatherMode;
  solarHourUtc: number;
  layers: Partial<WorldLayersConfig>;
  savedAtIso: string;
}

let inMemoryFallback: CachedWorldState | null = null;

export function loadCachedWorldState(): CachedWorldState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return inMemoryFallback;
    const parsed = JSON.parse(raw) as Partial<CachedWorldState>;
    if (!parsed || parsed.version !== 1 || typeof parsed.activeCity !== 'string') {
      return inMemoryFallback;
    }
    const validState: CachedWorldState = {
      version: 1,
      activeCity: parsed.activeCity,
      customGeo:
        parsed.customGeo &&
        typeof parsed.customGeo.lat === 'number' &&
        typeof parsed.customGeo.lon === 'number'
          ? {
              lat: parsed.customGeo.lat,
              lon: parsed.customGeo.lon,
              label: typeof parsed.customGeo.label === 'string' ? parsed.customGeo.label : 'Punto Geográfico',
            }
          : undefined,
      mapStyle:
        parsed.mapStyle === 'OSM_STREETS' || parsed.mapStyle === 'TOPO_NIGHT' ? parsed.mapStyle : 'SAT_RELIEF',
      weather: parsed.weather === 'RAIN' || parsed.weather === 'STORM' ? parsed.weather : 'CLEAR',
      solarHourUtc:
        typeof parsed.solarHourUtc === 'number' && Number.isFinite(parsed.solarHourUtc)
          ? ((parsed.solarHourUtc % 24) + 24) % 24
          : 14.5,
      layers: parsed.layers && typeof parsed.layers === 'object' ? parsed.layers : {},
      savedAtIso: typeof parsed.savedAtIso === 'string' ? parsed.savedAtIso : new Date().toISOString(),
    };
    inMemoryFallback = validState;
    return validState;
  } catch {
    return inMemoryFallback;
  }
}

export function saveCachedWorldState(state: Omit<CachedWorldState, 'version' | 'savedAtIso'>): boolean {
  const payload: CachedWorldState = {
    version: 1,
    ...state,
    savedAtIso: new Date().toISOString(),
  };
  inMemoryFallback = payload;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}
