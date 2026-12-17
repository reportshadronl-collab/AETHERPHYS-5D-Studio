import type { BrainTravelMode } from './CentralBrainCore';
import type {
  BrainMissionProximityKind,
  CityDefinition,
  CityId,
  RegionalBrainState,
  RegionalRoutineMode,
  RegionBiomeId,
} from './types';

export interface CountryCityCulturalProfile {
  climateLabel: string;
  urbanPace: number;
  heatRestWindow: [number, number] | null;
  everydaySpaces: string[];
  culturalTone: string;
  localGreeting: string;
  courtesyTip: string;
}

export interface RegionalBrainInput {
  dt: number;
  smoothedMs: number;
  regimeWeight: number;
  distantNpcUpdateScale: number;
  scaleView: 'GLOBE' | 'CITY';
  city: CityDefinition;
  localHour: number;
  weatherIntensity: number;
  nightFactor: number;
  travelMode: BrainTravelMode;
  cinematicActive: boolean;
  missionProximity: BrainMissionProximityKind;
  physics5DEnabled: boolean;
  pulseRecentlyTriggered: boolean;
  activeNpcCount: number;
}

export interface RegionalBrainDirective {
  routineMode: RegionalRoutineMode;
  paceMultiplier: number;
  precipitationLevel: number;
  shelterSeekFactor: number;
  shadeStopProbability: number;
  distantNpcTickScale: number;
  profile: CountryCityCulturalProfile;
  everydaySpaceFocus: string;
  playerReactionCue: string;
  npc5dNote: string | null;
  state: RegionalBrainState;
}

const BIOME_CULTURAL_DEFAULTS: Record<RegionBiomeId, CountryCityCulturalProfile> = {
  mediterranean: {
    climateLabel: 'Mediterráneo luminoso',
    urbanPace: 0.94,
    heatRestWindow: [14, 17],
    everydaySpaces: ['Plaza Mayor', 'Terrazas y cafés', 'Paseo arbolado', 'Mercado municipal'],
    culturalTone: 'cercano y pausado',
    localGreeting: '¡Buenas! Qué gusto verte paseando por aquí',
    courtesyTip: 'La vida vecinal se reúne en las plazas sombreadas y terrazas de tarde.',
  },
  europe_north: {
    climateLabel: 'Templado oceánico y fresco',
    urbanPace: 1.04,
    heatRestWindow: null,
    everydaySpaces: ['Bulevar peatonal', 'Carril bici cívico', 'Galería cultural', 'Parque central'],
    culturalTone: 'cortés y ordenado',
    localGreeting: '¡Hola! Bienvenido al corredor cívico del barrio',
    courtesyTip: 'Abundan los desplazamientos en bicicleta, tranvía y paseos junto al agua.',
  },
  latin_tropical: {
    climateLabel: 'Tropical cálido con brisa costera',
    urbanPace: 0.9,
    heatRestWindow: [12.5, 16],
    everydaySpaces: ['Malecón costero', 'Cafetería con sombra', 'Plaza colonial', 'Parque tropical'],
    culturalTone: 'hospitalario y alegre',
    localGreeting: '¡Qué tal, vecino! Bienvenido a nuestra ciudad',
    courtesyTip: 'En horas de sol fuerte la gente busca palmeras, brisa marina y cafés de esquina.',
  },
  latin_andean: {
    climateLabel: 'Altiplano fresco y cordillera',
    urbanPace: 0.98,
    heatRestWindow: null,
    everydaySpaces: ['Plaza histórica', 'Mercado verde', 'Paseo cultural', 'Mirador de cerro'],
    culturalTone: 'amable y atento',
    localGreeting: '¡Hola! Qué buen recorrido llevas por este sector',
    courtesyTip: 'El aire de altura invita a caminar con calma entre parques y cafés culturales.',
  },
  north_america: {
    climateLabel: 'Continental urbano dinámico',
    urbanPace: 1.14,
    heatRestWindow: null,
    everydaySpaces: ['Avenida principal', 'Centro comercial cívico', 'Parque metropolitano', 'Estación metro'],
    culturalTone: 'ágil y directo',
    localGreeting: '¡Hey, bienvenido! Buen ritmo llevas hoy por la avenida',
    courtesyTip: 'Las avenidas amplias conectan estaciones rápidas, parques y torres comerciales.',
  },
  east_asia: {
    climateLabel: 'Templado de alta densidad tecnológica',
    urbanPace: 1.18,
    heatRestWindow: null,
    everydaySpaces: ['Paso peatonal central', 'Estación de tránsito', 'Galería luminosa', 'Parque santuario'],
    culturalTone: 'respetuoso y preciso',
    localGreeting: '¡Hola! Bienvenido al distrito, todo funciona al minuto',
    courtesyTip: 'Incluso en cruces muy concurridos predomina la calma cívica y el orden peatonal.',
  },
  southeast_asia: {
    climateLabel: 'Tropical húmedo y jardines urbanos',
    urbanPace: 0.96,
    heatRestWindow: [12.5, 15.5],
    everydaySpaces: ['Paseo botánico', 'Mercado nocturno', 'Bahía cívica', 'Pasarela sombreada'],
    culturalTone: 'cordial y sereno',
    localGreeting: '¡Saludos! Disfruta la brisa entre los jardines urbanos',
    courtesyTip: 'Las pasarelas cubiertas y parques botánicos protegen tanto del sol como de los chubascos.',
  },
  middle_east_arid: {
    climateLabel: 'Árido soleado y brisa de tarde',
    urbanPace: 0.93,
    heatRestWindow: [12, 16.5],
    everydaySpaces: ['Bulevar sombreado', 'Bazar artesanal', 'Paseo del frente marítimo', 'Café del patio'],
    culturalTone: 'hospitalario y sereno',
    localGreeting: '¡Bienvenido! Te acompaño por los paseos más frescos del barrio',
    courtesyTip: 'Al caer la tarde, las plazas y paseos costeros cobran su mayor vitalidad civil.',
  },
  africa_savanna: {
    climateLabel: 'Sabana luminosa y templada',
    urbanPace: 0.95,
    heatRestWindow: [13, 15.5],
    everydaySpaces: ['Mercado cívico', 'Parque de acacias', 'Bulevar central', 'Paseo del mirador'],
    culturalTone: 'cálido y comunitario',
    localGreeting: '¡Bienvenido! Qué alegría compartir la ruta contigo',
    courtesyTip: 'Los mercados al aire libre y parques verdes son puntos de encuentro durante todo el día.',
  },
  oceania_coastal: {
    climateLabel: 'Costero oceánico ventilado',
    urbanPace: 1.0,
    heatRestWindow: [13, 15],
    everydaySpaces: ['Muelle del puerto', 'Paseo marítimo', 'Café costero', 'Parque de bahía'],
    culturalTone: 'relajado y abierto',
    localGreeting: '¡Hola! La brisa del puerto acompaña muy bien el paseo',
    courtesyTip: 'Frente al mar se mezclan ciclistas, ferris civiles y terrazas abiertas al horizonte.',
  },
};

const CITY_PROFILE_OVERRIDES: Partial<Record<CityId, Partial<CountryCityCulturalProfile>>> = {
  santo_domingo: {
    climateLabel: 'Caribeño tropical marítimo',
    urbanPace: 0.89,
    heatRestWindow: [12, 16],
    everydaySpaces: ['Malecón del Caribe', 'Plaza España', 'Cafés de Zona Colonial', 'Parque Independencia'],
    culturalTone: 'cálido y caribeño',
    localGreeting: '¡Saludos desde Santo Domingo! Qué brisa tan buena trae el Caribe',
  },
  madrid: {
    climateLabel: 'Ibérico seco y soleado',
    urbanPace: 0.96,
    heatRestWindow: [14.5, 17],
    everydaySpaces: ['Plaza Mayor y Sol', 'Gran Vía comercial', 'Parque del Retiro', 'Terrazas de Chamberí'],
    culturalTone: 'abierto y castizo',
    localGreeting: '¡Buenas! Qué buen día hace para pasear desde Gran Vía al Retiro',
  },
  barcelona: {
    climateLabel: 'Mediterráneo costero',
    urbanPace: 0.98,
    everydaySpaces: ['Eixample arbolado', 'Paseo de la Barceloneta', 'Plazas de Gràcia', 'Puerto Olímpico'],
    localGreeting: '¡Hola! Entre el Eixample y la Barceloneta siempre corre aire marino',
  },
  tokyo: {
    climateLabel: 'Templado marítimo metropolitano',
    urbanPace: 1.2,
    everydaySpaces: ['Cruce de Shibuya', 'Parque Yoyogi', 'Paseo de Odaiba', 'Galería Marunouchi'],
    culturalTone: 'atento y meticuloso',
    localGreeting: '¡Bienvenido a Tokio! Desde el cruce central hasta Yoyogi todo fluye con armonía',
  },
  new_york: {
    climateLabel: 'Atlántico urbano de cuatro estaciones',
    urbanPace: 1.18,
    everydaySpaces: ['Avenidas de Midtown', 'West Side del Hudson', 'Cafés de SoHo', 'Mirador de Chelsea'],
    culturalTone: 'energético y cosmopolita',
    localGreeting: '¡Bienvenido a Nueva York! Las avenidas y muelles del Hudson están llenos de vida',
  },
  paris: {
    climateLabel: 'Templado fluvial del Sena',
    urbanPace: 0.97,
    everydaySpaces: ['Terrazas de Saint-Germain', 'Paseo del Sena', 'Jardines cívicos', 'Bulevares de Le Marais'],
    localGreeting: '¡Buenas tardes en París! Las terrazas y paseos arbolados invitan a ir sin prisa',
  },
  london: {
    climateLabel: 'Oceánico fresco y cambiante',
    urbanPace: 1.08,
    everydaySpaces: ['South Bank', 'Hyde Park', 'Corredor de Westminster', 'Muelle del Támesis'],
    localGreeting: '¡Hola desde Londres! Por el South Bank siempre conviene llevar chubasquero ligero',
  },
  mexico_city: {
    climateLabel: 'Valle de altura templado',
    urbanPace: 1.02,
    everydaySpaces: ['Paseo de la Reforma', 'Bosque de Chapultepec', 'Plazas del Centro Histórico', 'Cafés de Roma-Condesa'],
    localGreeting: '¡Qué tal! Qué gusto recibirte entre Reforma y el Bosque de Chapultepec',
  },
  bogota: {
    climateLabel: 'Andino fresco de montaña',
    urbanPace: 0.99,
    everydaySpaces: ['Plazas de La Candelaria', 'Ciclovía dominical', 'Parques de Chapinero', 'Mirador de los Cerros'],
    localGreeting: '¡Bienvenido a Bogotá! Con este aire fresco de cordillera la ciclovía es imperdible',
  },
  buenos_aires: {
    climateLabel: 'Templado del Río de la Plata',
    urbanPace: 0.95,
    everydaySpaces: ['Avenida 9 de Julio', 'Paseo de Puerto Madero', 'Cafés de San Telmo', 'Reserva Ecológica'],
    localGreeting: '¡Hola! Qué lindo día para recorrer desde San Telmo hasta Puerto Madero',
  },
  rio_de_janeiro: {
    climateLabel: 'Tropical atlántico de bahía',
    urbanPace: 0.9,
    heatRestWindow: [12, 16],
    everydaySpaces: ['Paseo de Copacabana', 'Bahía de Guanabara', 'Botafogo costero', 'Parque Tijuca'],
    localGreeting: '¡Saludos desde Río! La brisa entre la bahía y Copacabana anima todo el paseo',
  },
  dubai: {
    climateLabel: 'Desértico costero cálido',
    urbanPace: 0.95,
    heatRestWindow: [11.5, 16.5],
    everydaySpaces: ['Bulevar de Downtown', 'Paseo de Jumeirah', 'Zoco de Deira Creek', 'Galerías climatizadas'],
    localGreeting: '¡Bienvenido a Dubái! Al caer el sol las fuentes y paseos costeros cobran vida',
  },
  reykjavik: {
    climateLabel: 'Subártico geotérmico',
    urbanPace: 0.94,
    everydaySpaces: ['Puerto Viejo de Miðborg', 'Parque geotérmico Laugardalur', 'Paseo de Faxaflói'],
    localGreeting: '¡Hola desde Reikiavik! El aire limpio del Atlántico norte despeja todo el horizonte',
  },
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function resolveCountryCityProfile(city: CityDefinition): CountryCityCulturalProfile {
  const base = BIOME_CULTURAL_DEFAULTS[city.regionBiome] ?? BIOME_CULTURAL_DEFAULTS.mediterranean;
  const override = CITY_PROFILE_OVERRIDES[city.id];

  const dynamicSpaces: string[] = override?.everydaySpaces ? [...override.everydaySpaces] : [...base.everydaySpaces];
  if (city.hasCoastline && !dynamicSpaces.some((s) => /cost|malec|bahía|muelle|mar|puerto/i.test(s))) {
    dynamicSpaces[dynamicSpaces.length - 1] = `Paseo marítimo de ${city.name}`;
  }
  if (!override && city.districtNames[0]) {
    dynamicSpaces[0] = `Plaza central de ${city.districtNames[0]}`;
  }

  return {
    climateLabel: override?.climateLabel ?? base.climateLabel,
    urbanPace: override?.urbanPace ?? base.urbanPace,
    heatRestWindow: override?.heatRestWindow !== undefined ? override.heatRestWindow : base.heatRestWindow,
    everydaySpaces: dynamicSpaces,
    culturalTone: override?.culturalTone ?? base.culturalTone,
    localGreeting: override?.localGreeting ?? `${base.localGreeting} (${city.name}, ${city.country})`,
    courtesyTip: override?.courtesyTip ?? base.courtesyTip,
  };
}

/**
 * Cerebro Secundario Menor por Ciudad (`CityRegionalBrain`)
 * Evalúa de forma ligera el perfil cultural, climático y cotidiano del país/ciudad actual,
 * coordinándose con `CentralBrainCore` para modular rutinas NPC, paradas en sombra/plazas,
 * resguardo ante lluvia/tormenta y respuestas contextuales al jugador.
 */
export class CityRegionalBrain {
  private lastCityId: CityId | null = null;
  private lastScaleView: 'GLOBE' | 'CITY' = 'GLOBE';
  private cachedProfile: CountryCityCulturalProfile | null = null;
  private evalAccum = 0.25; // evaluate on first frame of active city
  private directive: RegionalBrainDirective = {
    routineMode: 'NORMAL',
    paceMultiplier: 1.0,
    precipitationLevel: 0,
    shelterSeekFactor: 0,
    shadeStopProbability: 0.14,
    distantNpcTickScale: 1.0,
    profile: BIOME_CULTURAL_DEFAULTS.mediterranean,
    everydaySpaceFocus: 'Plaza Mayor',
    playerReactionCue: 'Paseo vecinal tranquilo',
    npc5dNote: null,
    state: {
      active: false,
      cityId: 'madrid',
      cityName: 'Madrid',
      country: 'España',
      climateLabel: 'Ibérico seco y soleado',
      culturalTone: 'abierto y castizo',
      routineMode: 'NORMAL',
      localMoodSummary: 'En espera (vista orbital)',
      everydaySpaceFocus: 'Gran Vía y Retiro',
      shelterSeeking: false,
      pacePct: 100,
      activeNpcCount: 0,
      distantNpcTickScale: 1.0,
      lastReactionCue: 'Paseo vecinal tranquilo',
    },
  };

  public getProfile(city: CityDefinition): CountryCityCulturalProfile {
    if (this.lastCityId !== city.id || !this.cachedProfile) {
      this.lastCityId = city.id;
      this.cachedProfile = resolveCountryCityProfile(city);
    }
    return this.cachedProfile;
  }

  public getDirective(): RegionalBrainDirective {
    return this.directive;
  }

  public evaluate(input: RegionalBrainInput): RegionalBrainDirective {
    const cityChanged = this.lastCityId !== input.city.id;
    const scaleChanged = this.lastScaleView !== input.scaleView;
    const profile = this.getProfile(input.city);
    if (cityChanged || scaleChanged) {
      this.lastScaleView = input.scaleView;
      this.evalAccum = 0.25;
    } else {
      this.evalAccum += input.dt;
    }

    // Dormant lightweight mode when orbiting the globe; only evaluate heavily when in active city
    const nextTickScale = clamp(
      input.distantNpcUpdateScale * (1 - input.regimeWeight * 0.18),
      0.28,
      1.0
    );
    this.directive.distantNpcTickScale = nextTickScale;
    this.directive.state.distantNpcTickScale = Number(nextTickScale.toFixed(2));

    if (input.scaleView !== 'CITY') {
      if (this.evalAccum >= 0.4) {
        this.evalAccum = 0;
        this.directive.routineMode = 'NORMAL';
        this.directive.paceMultiplier = profile.urbanPace;
        this.directive.precipitationLevel = clamp((input.weatherIntensity - 0.18) / 0.72, 0, 1);
        this.directive.shelterSeekFactor = 0;
        this.directive.shadeStopProbability = 0.1;
        this.directive.profile = profile;
        this.directive.everydaySpaceFocus = profile.everydaySpaces[0] ?? input.city.landmarkName;
        this.directive.playerReactionCue = `Perfil regional listo: ${input.city.country}`;
        this.directive.npc5dNote = null;
        this.directive.state = {
          active: false,
          cityId: input.city.id,
          cityName: input.city.name,
          country: input.city.country,
          climateLabel: profile.climateLabel,
          culturalTone: profile.culturalTone,
          routineMode: 'NORMAL',
          localMoodSummary: `Perfil ${input.city.country} listo en segundo plano`,
          everydaySpaceFocus: this.directive.everydaySpaceFocus,
          shelterSeeking: false,
          pacePct: Math.round(profile.urbanPace * 100),
          activeNpcCount: 0,
          distantNpcTickScale: Number(nextTickScale.toFixed(2)),
          lastReactionCue: this.directive.playerReactionCue,
        };
      }
      return this.directive;
    }

    // Scale background evaluation interval slightly under sustained high frame times without starving updates
    const evalInterval = input.regimeWeight > 0.45 && input.smoothedMs > 24 ? 0.36 : 0.25;
    if (this.evalAccum < evalInterval) {
      this.directive.state.activeNpcCount = input.activeNpcCount;
      return this.directive;
    }
    this.evalAccum = 0;

    const hr = ((input.localHour % 24) + 24) % 24;
    const isPeakCommute = (hr >= 7.5 && hr <= 9.5) || (hr >= 17.5 && hr <= 19.5);
    const isEveningStroll = hr >= 19.5 && hr <= 22.5;
    const isWarmHeatWindow = Boolean(
      profile.heatRestWindow && hr >= profile.heatRestWindow[0] && hr <= profile.heatRestWindow[1]
    );

    const shelterSeek = clamp((input.weatherIntensity - 0.25) / 0.55, 0, 1);
    const sheltering = shelterSeek > 0.22;

    let routineMode: RegionalRoutineMode = 'NORMAL';
    let paceMult = profile.urbanPace;
    let shadeStopProb = 0.12;
    let moodSummary = `Ritmo ${profile.culturalTone} en ${input.city.name}`;

    if (sheltering) {
      routineMode = 'SHELTERING';
      paceMult = profile.urbanPace * 1.32; // brisk step toward awnings & covered transit stops
      shadeStopProb = 0.08;
      moodSummary =
        input.weatherIntensity > 0.65
          ? 'Resguardo bajo soportales y marquesinas por tormenta'
          : 'Paso ligero buscando soportales ante la lluvia';
    } else if (isWarmHeatWindow && input.nightFactor < 0.35) {
      routineMode = 'SHADE_REST';
      paceMult = profile.urbanPace * 0.82;
      shadeStopProb = 0.48;
      moodSummary = 'Pausa en plazas sombreadas y cafés ante el calor del mediodía';
    } else if (isPeakCommute) {
      routineMode = 'PEAK_COMMUTE';
      paceMult = profile.urbanPace * 1.16;
      shadeStopProb = 0.08;
      moodSummary = `Hora punta hacia ${input.city.transitModes[0] ?? 'estaciones'}`;
    } else if (isEveningStroll) {
      routineMode = 'EVENING_STROLL';
      paceMult = profile.urbanPace * 0.88;
      shadeStopProb = 0.34;
      moodSummary = 'Paseo de tarde-noche por plazas, bulevares y terrazas';
    } else if (input.nightFactor > 0.6) {
      paceMult = profile.urbanPace * 0.84;
      shadeStopProb = 0.22;
      moodSummary = 'Tránsito nocturno sereno junto a comercios iluminados';
    }

    // Everyday space focus rotates naturally by hour & weather
    const spaceIdx = sheltering
      ? Math.min(profile.everydaySpaces.length - 1, 1)
      : isEveningStroll || isWarmHeatWindow
        ? 0
        : Math.floor(hr / 6) % profile.everydaySpaces.length;
    const spaceFocus = profile.everydaySpaces[spaceIdx] ?? input.city.landmarkName;

    // Player travel reaction cue
    let playerCue = 'Saludo vecinal cercano';
    if (input.cinematicActive) {
      playerCue = 'Vecinos observan la cámara panorámica/dron';
    } else if (input.travelMode === 'BICYCLE') {
      playerCue = 'Ceden paso amablemente al ciclista';
    } else if (input.travelMode === 'CAR') {
      playerCue = 'Atentos al tránsito vehicular en cruce';
    } else if (input.travelMode === 'BOAT') {
      playerCue = 'Observan la embarcación desde el muelle';
    } else if (input.travelMode === 'PILOT' || input.travelMode === 'COCKPIT') {
      playerCue = 'Miran el sobrevuelo civil sobre los tejados';
    } else if (input.missionProximity === 'FIRE' || input.missionProximity === 'AID') {
      playerCue = 'Indican la dirección del operativo de ayuda civil';
    } else if (input.missionProximity === 'VIEWPOINT' || input.missionProximity === 'ROUTE') {
      playerCue = 'Orientan hacia el mirador o ruta cercana';
    } else if (input.missionProximity === 'WILDLIFE') {
      playerCue = 'Señalan fauna urbana sin alterarla';
    }

    const npc5dNote =
      input.physics5DEnabled && input.pulseRecentlyTriggered
        ? 'Se percibe la vibración armónica del Pulso 5D en el ambiente de la ciudad.'
        : input.physics5DEnabled
          ? 'El campo 5D mantiene una atmósfera estable y nítida sobre las avenidas.'
          : null;

    const biomeRainBoost =
      input.city.regionBiome === 'middle_east_arid'
        ? 0.88
        : input.city.regionBiome === 'latin_tropical' || input.city.regionBiome === 'southeast_asia'
          ? 1.08
          : 1.0;
    const rawPrecip =
      input.weatherIntensity < 0.22
        ? 0
        : clamp(((input.weatherIntensity - 0.18) / 0.74) * biomeRainBoost, 0, 1);

    this.directive.routineMode = routineMode;
    this.directive.paceMultiplier = clamp(paceMult, 0.65, 1.65);
    this.directive.precipitationLevel = rawPrecip;
    this.directive.shelterSeekFactor = shelterSeek;
    this.directive.shadeStopProbability = shadeStopProb;
    this.directive.profile = profile;
    this.directive.everydaySpaceFocus = spaceFocus;
    this.directive.playerReactionCue = playerCue;
    this.directive.npc5dNote = npc5dNote;
    this.directive.state = {
      active: true,
      cityId: input.city.id,
      cityName: input.city.name,
      country: input.city.country,
      climateLabel: profile.climateLabel,
      culturalTone: profile.culturalTone,
      routineMode,
      localMoodSummary: moodSummary,
      everydaySpaceFocus: spaceFocus,
      shelterSeeking: sheltering,
      pacePct: Math.round(this.directive.paceMultiplier * 100),
      activeNpcCount: input.activeNpcCount,
      distantNpcTickScale: Number(nextTickScale.toFixed(2)),
      lastReactionCue: playerCue,
    };

    return this.directive;
  }
}
