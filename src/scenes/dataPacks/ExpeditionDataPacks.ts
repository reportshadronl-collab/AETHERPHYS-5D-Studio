import type { SavedExpeditionPack } from '../../engine/types';

export const BUILT_IN_EXPEDITIONS: SavedExpeditionPack[] = [
  {
    id: 'pack_madrid_rescue',
    name: 'Operación Sierra de Madrid',
    description: 'Hidroavión listo sobre el embalse, cielo vespertino y ruta trazada hacia el centro.',
    createdAt: 'Preajuste 1.0',
    cityId: 'madrid',
    mode: 'PILOT',
    weather: 'CLEAR',
    solarHourUtc: 17.5,
    airQuality: 'MODERATE',
    timelineSpeed: 1,
    routeOriginId: 'dam',
    routeDestinationId: 'plaza',
    annotations: [
      {
        id: 'ann_builtin_madrid_1',
        kind: 'area',
        label: 'Zona de Recarga Hídrica',
        cityId: 'madrid',
        points: [{ x: -102, y: 0.3, z: -58 }],
        color: '#34d399',
        createdAt: 'Base',
      },
      {
        id: 'ann_builtin_madrid_2',
        kind: 'marker',
        label: 'Punto Fotográfico Retiro',
        cityId: 'madrid',
        points: [{ x: 18, y: 0.3, z: -52 }],
        color: '#38bdf8',
        createdAt: 'Base',
      },
    ],
  },
  {
    id: 'pack_tokyo_express',
    name: 'Expreso Nocturno en Tokio',
    description: 'Lluvia urbana nocturna, reflejos en Shibuya y ruta de trenes de alta velocidad.',
    createdAt: 'Preajuste 1.0',
    cityId: 'tokyo',
    mode: 'PEDESTRIAN',
    weather: 'RAIN',
    solarHourUtc: 13.0,
    airQuality: 'GOOD',
    timelineSpeed: 1,
    routeOriginId: 'station',
    routeDestinationId: 'waterfront',
    annotations: [
      {
        id: 'ann_builtin_tokyo_1',
        kind: 'route',
        label: 'Paseo Bahía y Neón',
        cityId: 'tokyo',
        points: [
          { x: 0, y: 0.3, z: 0 },
          { x: 35, y: 0.3, z: 12 },
          { x: 70, y: 0.3, z: 0 },
        ],
        color: '#fbbf24',
        createdAt: 'Base',
      },
    ],
  },
  {
    id: 'pack_caribbean_coast',
    name: 'Expedición Costa Caribe',
    description: 'Amanecer en Santo Domingo con brisa marina y avistamiento de ballenas en el Malecón.',
    createdAt: 'Preajuste 1.0',
    cityId: 'santo_domingo',
    mode: 'ORBITAL',
    weather: 'CLEAR',
    solarHourUtc: 11.5,
    airQuality: 'GOOD',
    timelineSpeed: 2,
    routeOriginId: 'plaza',
    routeDestinationId: 'waterfront',
    annotations: [
      {
        id: 'ann_builtin_sd_1',
        kind: 'marker',
        label: 'Mirador de Ballenas',
        cityId: 'santo_domingo',
        points: [{ x: 12, y: 0.3, z: 72 }],
        color: '#38bdf8',
        createdAt: 'Base',
      },
    ],
  },
];

export function serializeExpeditionPack(pack: SavedExpeditionPack): string {
  return JSON.stringify(pack, null, 2);
}

export function parseExpeditionPackJson(raw: string): SavedExpeditionPack | null {
  try {
    const parsed = JSON.parse(raw) as Partial<SavedExpeditionPack>;
    if (
      !parsed ||
      typeof parsed.name !== 'string' ||
      typeof parsed.cityId !== 'string' ||
      !parsed.cityId.trim()
    ) {
      return null;
    }
    return {
      id: parsed.id || `pack_${Date.now()}`,
      name: parsed.name,
      description: parsed.description || 'Expedición importada',
      createdAt: parsed.createdAt || 'Importada',
      cityId: parsed.cityId,
      mode: parsed.mode || 'ORBITAL',
      weather: parsed.weather || 'CLEAR',
      solarHourUtc: typeof parsed.solarHourUtc === 'number' ? parsed.solarHourUtc : 14.5,
      airQuality: parsed.airQuality || 'GOOD',
      timelineSpeed: typeof parsed.timelineSpeed === 'number' ? parsed.timelineSpeed : 1,
      routeOriginId: parsed.routeOriginId || 'plaza',
      routeDestinationId: parsed.routeDestinationId || 'waterfront',
      annotations: Array.isArray(parsed.annotations) ? parsed.annotations : [],
    };
  } catch {
    return null;
  }
}
