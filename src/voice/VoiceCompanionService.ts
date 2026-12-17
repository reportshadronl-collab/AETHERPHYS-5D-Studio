import { matchCatalogCityByName } from '../engine/CityCatalog';
import { resolveCountryCityProfile } from '../engine/CityRegionalBrain';
import {
  getCityDefinition,
  type CinematicPresetId,
  type CityId,
  type CityVehicleMode,
  type GameMode,
  type MapStyleMode,
  type NpcCitizenSummary,
  type PublicViewpoint3D,
  type RegionalBrainState,
  type RescueMissionState,
  type StreetPointOfInterest,
  type VoiceMessage,
  type WeatherMode,
} from '../engine/types';

export interface VoiceDialogueContext {
  cityId: CityId;
  localHour: number;
  weather: WeatherMode;
  mode: GameMode;
  cityVehicle?: CityVehicleMode;
  ridingBicycle: boolean;
  cinematicActive?: boolean;
  rescue: RescueMissionState;
  nearbyPoi: StreetPointOfInterest | null;
  nearbyNpc: NpcCitizenSummary | null;
  nearestViewpoint?: PublicViewpoint3D | null;
  directionsActive?: boolean;
  physics5DEnabled?: boolean;
  regionalBrain?: RegionalBrainState;
  discoveredSpeciesCount: number;
  nearbyItemsSummary?: string[];
}

export type VoiceActionIntent =
  | { type: 'TRAVEL_CITY'; cityId: CityId }
  | { type: 'SEARCH_QUERY'; query: string }
  | { type: 'ADD_WHITEBOARD_PIN'; label: string }
  | { type: 'ACTIVATE_MEASURE_TOOL' }
  | { type: 'CLEAR_WHITEBOARD' }
  | { type: 'SET_MAP_STYLE'; style: MapStyleMode }
  | { type: 'SET_MODE'; mode: GameMode }
  | { type: 'SET_WEATHER'; weather: WeatherMode }
  | { type: 'TOGGLE_RADIO'; enabled: boolean }
  | { type: 'SET_CINEMA'; preset: CinematicPresetId }
  | { type: 'TOGGLE_BICYCLE' }
  | { type: 'INSPECT_NEARBY_POI' }
  | { type: 'HIGHLIGHT_NEARBY_3D' }
  | { type: 'NONE' };

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export class VoiceCompanionService {
  private messages: VoiceMessage[] = [];
  private listeners = new Set<(msgs: VoiceMessage[], listening: boolean, speaking: boolean) => void>();
  private recognition: SpeechRecognitionLike | null = null;
  private isListening = false;
  private isSpeaking = false;
  private voiceEnabled = true;

  constructor() {
    this.pushMessage(
      'copilot',
      'Copiloto Terra Viva',
      'Hola, soy tu copiloto de viaje. Pregúntame por rutas, arquitectura, misiones civiles o habla con cualquier vecino cercano.'
    );
  }

  public isSpeechRecognitionSupported(): boolean {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }

  public subscribe(
    cb: (msgs: VoiceMessage[], listening: boolean, speaking: boolean) => void
  ): () => void {
    this.listeners.add(cb);
    cb([...this.messages], this.isListening, this.isSpeaking);
    return () => {
      this.listeners.delete(cb);
    };
  }

  private emit(): void {
    const snap = [...this.messages];
    for (const cb of this.listeners) {
      cb(snap, this.isListening, this.isSpeaking);
    }
  }

  public setVoiceAudioEnabled(enabled: boolean): void {
    this.voiceEnabled = enabled;
    if (!enabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech synthesis errors in restricted environments
      }
      this.isSpeaking = false;
      this.emit();
    }
  }

  public getVoiceAudioEnabled(): boolean {
    return this.voiceEnabled;
  }

  private formatTimestamp(): string {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  private pushMessage(speaker: VoiceMessage['speaker'], speakerName: string, text: string): void {
    this.messages = [
      ...this.messages.slice(-14),
      {
        id: `${speaker}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        speaker,
        speakerName,
        text,
        timestamp: this.formatTimestamp(),
      },
    ];
    this.emit();
  }

  private speak(text: string, isNpc: boolean): void {
    if (!this.voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'es-ES';
      utter.rate = isNpc ? 1.02 : 0.98;
      utter.pitch = isNpc ? 1.08 : 0.95;

      const voices = synth.getVoices();
      const esVoice = voices.find((v) => v.lang.toLowerCase().startsWith('es'));
      if (esVoice) utter.voice = esVoice;

      utter.onstart = () => {
        this.isSpeaking = true;
        this.emit();
      };
      utter.onend = () => {
        this.isSpeaking = false;
        this.emit();
      };
      utter.onerror = () => {
        this.isSpeaking = false;
        this.emit();
      };
      synth.speak(utter);
    } catch {
      this.isSpeaking = false;
    }
  }

  public startListening(onTranscript: (text: string) => void): boolean {
    if (this.isListening) {
      this.stopListening();
      return false;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return false;

    try {
      const rec = new Ctor();
      rec.lang = 'es-ES';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (evt) => {
        const transcript = evt.results?.[0]?.[0]?.transcript?.trim();
        this.isListening = false;
        this.emit();
        if (transcript) {
          onTranscript(transcript);
        }
      };
      rec.onerror = () => {
        this.isListening = false;
        this.emit();
      };
      rec.onend = () => {
        this.isListening = false;
        this.emit();
      };
      this.recognition = rec;
      this.isListening = true;
      this.emit();
      rec.start();
      return true;
    } catch {
      this.isListening = false;
      this.emit();
      return false;
    }
  }

  public stopListening(): void {
    try {
      this.recognition?.stop();
    } catch {
      // Ignore stop errors
    }
    this.isListening = false;
    this.emit();
  }

  public greetNearbyNpc(ctx: VoiceDialogueContext): string | null {
    if (!ctx.nearbyNpc) return null;
    const npc = ctx.nearbyNpc;
    const city = getCityDefinition(ctx.cityId);
    const profile = resolveCountryCityProfile(city);
    const hr = Math.floor(ctx.localHour);
    const hourText = ctx.localHour >= 20 || ctx.localHour < 6 ? 'noche' : ctx.localHour >= 17 ? 'tarde' : 'día';
    const spaceHint = ctx.regionalBrain?.everydaySpaceFocus ?? profile.everydaySpaces[0] ?? city.landmarkName;

    let vehicleGreeting = '';
    if (ctx.cinematicActive) {
      vehicleGreeting = 'Qué gran plano panorámico estás grabando sobre la avenida. ';
    } else if (ctx.mode === 'PILOT') {
      vehicleGreeting = '¡Te vimos pasar en el hidroavión sobre los tejados! ';
    } else if (ctx.cityVehicle === 'BICYCLE' || ctx.ridingBicycle) {
      vehicleGreeting = '¡Buena ruta en bicicleta por el bulevar! ';
    } else if (ctx.cityVehicle === 'CAR') {
      vehicleGreeting = '¡Bienvenido al sector! Conduce con calma por este cruce. ';
    } else if (ctx.cityVehicle === 'BOAT') {
      vehicleGreeting = '¡Qué bien se ve tu embarcación desde el muelle! ';
    }

    let line = `${profile.localGreeting} Soy ${npc.name}, ${npc.role} en ${npc.district} (${city.name}, ${city.country}; ~${hr}:00). ${vehicleGreeting}`;
    if (npc.activity === 'sheltering' || ctx.weather === 'RAIN' || ctx.weather === 'STORM') {
      line += `Estamos resguardados bajo las marquesinas mientras pasa el temporal; el asfalto refleja todas las luces del barrio. `;
    } else if (ctx.rescue.fireRemainingPct > 15 && city.skylineTier !== 'highrise') {
      line += `Se aprecia humo hacia la reserva del suroeste; en hidroavión puedes recargar agua del embalse. `;
    } else if (ctx.rescue.nearAidZone) {
      line += `Hay un operativo civil activo en la zona cercana por si quieres colaborar. `;
    } else if (ctx.nearestViewpoint) {
      line += `Muy cerca tienes ${ctx.nearestViewpoint.name} y la zona de ${spaceHint}. `;
    } else {
      line += `En ${hourText} suele animarse ${spaceHint} (${profile.climateLabel.toLowerCase()}). `;
    }

    if (ctx.physics5DEnabled) {
      line += `Además, el Pulso 5D acompaña suavemente el ambiente local.`;
    } else {
      line += `Pregúntame sobre ${npc.topicHint.toLowerCase()}.`;
    }

    this.pushMessage('npc', `${npc.name} · ${npc.role}`, line.trim());
    this.speak(line.trim(), true);
    return npc.id;
  }

  public submitQuery(
    rawInput: string,
    ctx: VoiceDialogueContext,
    preferNpc = false
  ): { action: VoiceActionIntent; spokenNpcId: string | null } {
    const query = rawInput.trim();
    if (!query) return { action: { type: 'NONE' }, spokenNpcId: null };

    this.pushMessage('user', 'Tú', query);
    const q = query
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    const city = getCityDefinition(ctx.cityId);
    const useNpc = preferNpc && Boolean(ctx.nearbyNpc);
    const speakerType: VoiceMessage['speaker'] = useNpc ? 'npc' : 'copilot';
    const speakerName = useNpc && ctx.nearbyNpc ? `${ctx.nearbyNpc.name} · ${ctx.nearbyNpc.role}` : 'Copiloto Terra Viva';
    const spokenNpcId = useNpc && ctx.nearbyNpc ? ctx.nearbyNpc.id : null;

    // 1. Check whiteboard / search / map-style / navigation intents
    if (q.startsWith('anota ') || q.startsWith('marca ') || q.startsWith('dibuja pin ')) {
      const noteText = query.replace(/^(anota|marca|dibuja pin)\s+/i, '').trim() || 'Nota de Campo';
      const reply = `Marcando "${noteText}" directamente en la pizarra 3D del mundo.`;
      this.pushMessage(speakerType, speakerName, reply);
      this.speak(reply, useNpc);
      return { action: { type: 'ADD_WHITEBOARD_PIN', label: noteText }, spokenNpcId };
    }
    if (q.includes('mide distancia') || q.includes('medir distancia') || q.includes('regla')) {
      const reply = `Herramienta de medición activada: haz clic en dos puntos del terreno para calcular los metros exactos.`;
      this.pushMessage(speakerType, speakerName, reply);
      this.speak(reply, useNpc);
      return { action: { type: 'ACTIVATE_MEASURE_TOOL' }, spokenNpcId };
    }
    if (q.includes('limpia pizarra') || q.includes('borra notas') || q.includes('limpia anotaciones')) {
      const reply = `Pizarra 3D despejada en ${city.name}.`;
      this.pushMessage(speakerType, speakerName, reply);
      this.speak(reply, useNpc);
      return { action: { type: 'CLEAR_WHITEBOARD' }, spokenNpcId };
    }
    if (q.startsWith('busca ') || q.startsWith('ir a ') || /-?\d+(\.\d+)?\s*[,\s]\s*-?\d+(\.\d+)?/.test(q)) {
      const targetQuery = query.replace(/^(busca|ir a)\s+/i, '').trim();
      const reply = `Buscando "${targetQuery}" y orientando la cámara hacia las coordenadas.`;
      this.pushMessage(speakerType, speakerName, reply);
      this.speak(reply, useNpc);
      return { action: { type: 'SEARCH_QUERY', query: targetQuery }, spokenNpcId };
    }
    if (q.includes('mapa calles') || q.includes('osm')) {
      const reply = `Cambiando superficie a estilo Calles y Arterias OSM.`;
      this.pushMessage(speakerType, speakerName, reply);
      this.speak(reply, useNpc);
      return { action: { type: 'SET_MAP_STYLE', style: 'OSM_STREETS' }, spokenNpcId };
    }
    if (q.includes('mapa topo') || q.includes('topografico')) {
      const reply = `Activando relieve topográfico nocturno con curvas de nivel.`;
      this.pushMessage(speakerType, speakerName, reply);
      this.speak(reply, useNpc);
      return { action: { type: 'SET_MAP_STYLE', style: 'TOPO_NIGHT' }, spokenNpcId };
    }
    if (q.includes('mapa satelite') || q.includes('relieve natural')) {
      const reply = `Restaurando estilo Satélite y Relieve PBR.`;
      this.pushMessage(speakerType, speakerName, reply);
      this.speak(reply, useNpc);
      return { action: { type: 'SET_MAP_STYLE', style: 'SAT_RELIEF' }, spokenNpcId };
    }
    const matchedCity = matchCatalogCityByName(q);
    if (matchedCity && matchedCity.id !== ctx.cityId) {
      const reply = `Rumbo fijado hacia ${matchedCity.name}, ${matchedCity.country}. Descendiendo sobre ${matchedCity.landmarkName} y sintonizando ${matchedCity.radioStation}.`;
      this.pushMessage(speakerType, speakerName, reply);
      this.speak(reply, useNpc);
      return { action: { type: 'TRAVEL_CITY', cityId: matchedCity.id }, spokenNpcId };
    }
    if (q.includes('documental') || q.includes('camara cine') || q.includes('director')) {
      const reply = `Activando Secuencia Documental automática por los puntos vivos de ${city.name}.`;
      this.pushMessage(speakerType, speakerName, reply);
      this.speak(reply, useNpc);
      return { action: { type: 'SET_CINEMA', preset: 'DOCUMENTARY' }, spokenNpcId };
    }
    if (q.includes('dron')) {
      const reply = `Activando cámara de seguimiento de dron cinematográfico.`;
      this.pushMessage(speakerType, speakerName, reply);
      this.speak(reply, useNpc);
      return { action: { type: 'SET_CINEMA', preset: 'DRONE_FOLLOW' }, spokenNpcId };
    }
    if (q.includes('orbita epica') || q.includes('espacio')) {
      const reply = `Iniciando plano orbital épico desde el espacio hacia ${city.name}.`;
      this.pushMessage(speakerType, speakerName, reply);
      this.speak(reply, useNpc);
      return { action: { type: 'SET_CINEMA', preset: 'ORBITAL_EPIC' }, spokenNpcId };
    }
    if (q.includes('bici') || q.includes('bicicleta')) {
      const reply = `Alternando bicicleta pública en el modo peatón. Usa Shift para pedalear más rápido por los bulevares.`;
      this.pushMessage(speakerType, speakerName, reply);
      this.speak(reply, useNpc);
      return { action: { type: 'TOGGLE_BICYCLE' }, spokenNpcId };
    }
    if (q.includes('radio') || q.includes('musica')) {
      const turnOff = q.includes('apaga') || q.includes('silencia');
      const reply = turnOff
        ? `Silenciando la radio local de ${city.name}.`
        : `Sintonizando ${city.radioStation} (${city.radioGenre}) en ${city.name}.`;
      this.pushMessage(speakerType, speakerName, reply);
      this.speak(reply, useNpc);
      return { action: { type: 'TOGGLE_RADIO', enabled: !turnOff }, spokenNpcId };
    }

    // 2. Contextual semantic replies (directions, missions, culture, weather, wildlife)
    let reply = '';

    if (
      q.includes('que hay cerca') ||
      q.includes('cerca de mi') ||
      q.includes('cercanias') ||
      q.includes('alrededor') ||
      q.includes('que ves')
    ) {
      const list = ctx.nearbyItemsSummary?.slice(0, 3) ?? [];
      const poiLine = ctx.nearbyPoi
        ? `Cerca tienes ${ctx.nearbyPoi.name} (${ctx.nearbyPoi.district}). `
        : '';
      const reply =
        list.length > 0
          ? `${poiLine}Destacando en 3D lo más cercano en ${city.name}: ${list.join(', ')}.`
          : `${poiLine}He marcado en 3D los miradores, zonas activas y puntos urbanos cercanos en ${city.name}.`;
      this.pushMessage(speakerType, speakerName, reply);
      this.speak(reply, useNpc);
      return { action: { type: 'HIGHLIGHT_NEARBY_3D' }, spokenNpcId };
    }

    const profile = resolveCountryCityProfile(city);
    const spaceFocus = ctx.regionalBrain?.everydaySpaceFocus ?? profile.everydaySpaces[0] ?? city.landmarkName;

    if (q.includes('incendio') || q.includes('fuego') || q.includes('bombero') || q.includes('rescate') || q.includes('trabajo') || q.includes('mision')) {
      if (ctx.rescue.fireRemainingPct > 5) {
        reply = `En ${city.name} (${city.country}) tenemos un incendio forestal al suroeste al ${ctx.rescue.fireRemainingPct}%. Despega en modo Piloto, vuela rasante sobre la presa o el mar para llenar el tanque (actualmente ${ctx.rescue.waterLoadPct}%) y pulsa F sobre las llamas. También puedes entregar ayuda civil en la zona sísmica.`;
      } else {
        reply = `El perímetro forestal de ${city.name} está controlado (${ctx.rescue.firesExtinguished} incendios extinguidos). Puedes patrullar la presa hidroeléctrica, fotografiar fauna con C o entregar suministros civiles en la zona sísmica.`;
      }
    } else if (q.includes('direccion') || q.includes('ruta') || q.includes('como llego') || q.includes('donde')) {
      if (ctx.nearbyPoi) {
        reply = `Estás cerca de ${ctx.nearbyPoi.name} en ${ctx.nearbyPoi.district} (${city.name}). ${ctx.nearbyPoi.description} También te recomiendo visitar ${spaceFocus}${ctx.nearestViewpoint ? ` y el mirador ${ctx.nearestViewpoint.name}` : ''}.`;
      } else {
        reply = `En ${city.name}, ${city.country}, la plaza central está en el eje cero y ${spaceFocus} concentra gran parte del movimiento local; el transporte principal incluye ${city.transitModes.join(', ')}.`;
      }
    } else if (q.includes('arquitectura') || q.includes('edificio') || q.includes('calle') || q.includes('cultura') || q.includes('historia')) {
      if (ctx.nearbyPoi) {
        reply = `${ctx.nearbyPoi.name} destaca por su estilo ${ctx.nearbyPoi.architecturalStyle} con ${ctx.nearbyPoi.facadeMaterial}. ${profile.courtesyTip}`;
      } else {
        reply = `${city.name} (${city.country}) tiene un ambiente ${profile.culturalTone}: combina ${city.landmarkName} con ${profile.everydaySpaces.slice(0, 3).join(', ')}. ${profile.courtesyTip}`;
      }
    } else if (q.includes('clima') || q.includes('tiempo') || q.includes('lluvia') || q.includes('hora') || q.includes('sol')) {
      const hr = Math.floor(ctx.localHour);
      const wLabel =
        ctx.weather === 'STORM'
          ? 'tormenta eléctrica con vecinos resguardándose bajo marquesinas'
          : ctx.weather === 'RAIN'
            ? 'lluvia suave con reflejos y gente buscando soportales'
            : `cielo despejado de clima ${profile.climateLabel.toLowerCase()}`;
      reply = `Son las ${hr}:00 hora local en ${city.name} (${city.country}), con ${wLabel}.${ctx.physics5DEnabled ? ' El Pulso 5D acompaña el ritmo atmosférico actual.' : ''}`;
    } else if (q.includes('fauna') || q.includes('animal') || q.includes('foto') || q.includes('ballena') || q.includes('ave')) {
      reply = `Llevas ${ctx.discoveredSpeciesCount} de 4 especies catalogadas en ${city.name}. Pulsa C para activar la cámara naturalista, busca gaviotas y halcones sobre los tejados, ciervos en la reserva verde o ballenas jorobadas en la costa.`;
    } else if (useNpc && ctx.nearbyNpc) {
      const modeNote =
        ctx.mode === 'PILOT'
          ? 'Te vimos sobrevolar el barrio'
          : ctx.cityVehicle === 'BICYCLE' || ctx.ridingBicycle
            ? 'Qué cómodo moverse en bici por estas avenidas'
            : ctx.cityVehicle === 'BOAT'
              ? 'Gran vista tienes desde el agua'
              : `A pie se disfruta mucho ${spaceFocus}`;
      const missionNote = ctx.nearestViewpoint
        ? ` Si subes hacia ${ctx.nearestViewpoint.name} tendrás una vista panorámica increíble.`
        : ctx.directionsActive
          ? ' Sigue la ruta activa y disfruta del recorrido.'
          : '';
      reply = `${profile.localGreeting} Como ${ctx.nearbyNpc.role} en ${ctx.nearbyNpc.district} (${city.country}), te cuento: ${ctx.nearbyNpc.topicHint}. ${modeNote}.${missionNote}${ctx.physics5DEnabled ? ' Además, hoy el campo 5D se siente especialmente armónico.' : ''}`;
    } else {
      reply = `En ${city.name} (${city.country}) el ritmo urbano es ${profile.culturalTone}: puedes visitar ${spaceFocus}, subir a miradores, recorrer en bici, coche, barco o hidroavión, escuchar ${city.radioStation} o conversar con los vecinos.`;
    }

    this.pushMessage(speakerType, speakerName, reply);
    this.speak(reply, useNpc);
    return { action: { type: 'NONE' }, spokenNpcId };
  }
}
