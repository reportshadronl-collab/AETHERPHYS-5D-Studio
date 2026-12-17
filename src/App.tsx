import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Anchor,
  Aperture,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Atom,
  Bike,
  BookOpen,
  BookmarkPlus,
  Camera,
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Clock,
  CloudLightning,
  CloudRain,
  Compass,
  Copy,
  Cpu,
  Crosshair,
  Download,
  Droplets,
  Edit3,
  Eye,
  Flame,
  Gamepad2,
  Globe2,
  Layers,
  Lightbulb,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  Navigation,
  Pause,
  PenTool,
  Plane,
  Play,
  Radar,
  Radio,
  Rocket,
  RotateCcw,
  Route,
  Ruler,
  Satellite,
  Search,
  Send,
  Server,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sun,
  Thermometer,
  Trash2,
  Upload,
  UserCheck,
  Volume2,
  VolumeX,
  Waves,
  Wind,
  X,
} from 'lucide-react';
const Ue5ExportModal = lazy(() =>
  import('./components/Ue5ExportModal').then((m) => ({ default: m.Ue5ExportModal }))
);
const WildlifeEncyclopediaModal = lazy(() =>
  import('./components/WildlifeEncyclopediaModal').then((m) => ({ default: m.WildlifeEncyclopediaModal }))
);
import { AIR_QUALITY_PRESETS } from './engine/CityMobilityAndViewpoints';
import { CONTINENT_LABELS, normalizeCitySearchText } from './engine/CityCatalog';
import { GLOBAL_DATACENTERS } from './engine/SpaceAndOrbitalLayers';
import { TerraVivaEngine } from './engine/TerraVivaEngine';
import {
  type AirQualityLevel,
  type AnnotationToolMode,
  CITY_LIST,
  type CapturedWildlifePhoto,
  type CentralBrainMode,
  type CinematicPresetId,
  type CityId,
  type ContinentId,
  type EngineTelemetrySnapshot,
  type EventReconstructionKind,
  type GameMode,
  getCityDefinition,
  type MapStyleMode,
  type NearbyRadiusKm,
  type OpticalFilterMode,
  type Physics5DConfig,
  type PolygonOverlayStyle,
  type SavedExpeditionPack,
  type TravelMemory,
  type VoiceMessage,
  type WeatherMode,
  type WorldLayersConfig,
} from './engine/types';
import { WORLD_RADIO_STATIONS } from './engine/WorldRadioService';
import { BUILT_IN_EXPEDITIONS, parseExpeditionPackJson, serializeExpeditionPack } from './scenes/dataPacks/ExpeditionDataPacks';
import { VoiceCompanionService, type VoiceDialogueContext } from './voice/VoiceCompanionService';

type DockTab =
  | 'explore'
  | 'street'
  | 'routes'
  | 'nearbyZones'
  | 'cinemaVoice'
  | 'timelineNotes'
  | 'missions'
  | 'space5d'
  | 'radio';

function formatLocalClock(solarHourUtc: number, utcOffset: number): string {
  const local = ((solarHourUtc + utcOffset) % 24 + 24) % 24;
  const hrs = Math.floor(local);
  const mins = Math.floor((local - hrs) * 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

const ORBITAL_TARGETS: Array<{ id: EngineTelemetrySnapshot['orbitalTrack']; label: string }> = [
  { id: 'free', label: 'Libre' },
  { id: 'iss', label: 'EEI' },
  { id: 'sentinel', label: 'Sentinel-6' },
  { id: 'galileo', label: 'Galileo' },
  { id: 'meteosat', label: 'Meteosat' },
  { id: 'rocket', label: 'Cohete' },
];

const CINEMA_PRESETS: Array<{ id: CinematicPresetId; label: string }> = [
  { id: 'NONE', label: 'Manual' },
  { id: 'ORBITAL_EPIC', label: 'Órbita Épica' },
  { id: 'DRONE_FOLLOW', label: 'Dron Cine' },
  { id: 'DOCUMENTARY', label: 'Documental' },
];

const OPTICAL_FILTERS: Array<{ id: OpticalFilterMode; label: string }> = [
  { id: 'NORMAL', label: 'Normal' },
  { id: 'CINE_NOIR', label: 'Cine Noir' },
  { id: 'NIGHT_VISION', label: 'Nocturno' },
  { id: 'THERMAL_RESCUE', label: 'Térmico' },
];

const NEARBY_RADII: NearbyRadiusKm[] = [25, 100, 250, 1000];

const MAP_STYLES: Array<{ id: MapStyleMode; label: string }> = [
  { id: 'SAT_RELIEF', label: 'Satélite' },
  { id: 'OSM_STREETS', label: 'Calles OSM' },
  { id: 'TOPO_NIGHT', label: 'Topo/Noche' },
];

const POLYGON_STYLES: Array<{ id: PolygonOverlayStyle; label: string }> = [
  { id: 'TINT', label: 'Tinte' },
  { id: 'ORTHO', label: 'Orto' },
  { id: 'CONTOUR', label: 'Contorno' },
  { id: 'CLIP', label: 'Recorte' },
];

const ANNOTATION_COLORS = ['#38bdf8', '#34d399', '#fbbf24', '#f43f5e', '#a78bfa'];

export function App() {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TerraVivaEngine | null>(null);
  const voiceServiceRef = useRef<VoiceCompanionService | null>(null);
  if (!voiceServiceRef.current) {
    voiceServiceRef.current = new VoiceCompanionService();
  }

  const [snapshot, setSnapshot] = useState<EngineTelemetrySnapshot>({
    mode: 'ORBITAL',
    scaleView: 'GLOBE',
    activeCity: 'madrid',
    catalogCityCount: CITY_LIST.length,
    loadedCityActive: false,
    mapStyle: 'SAT_RELIEF',
    weather: 'CLEAR',
    solarHourUtc: 14.5,
    timelineOffsetHours: 0,
    cameraTiltDeg: 45,
    cockpitView: false,
    opticalFilter: 'NORMAL',
    altitudeMeters: 11475000,
    speedKmh: 0,
    headingDeg: 0,
    radioEnabled: false,
    radioStation: WORLD_RADIO_STATIONS[0],
    cityVehicle: 'FOOT',
    ridingBicycle: false,
    nearBikeshare: false,
    orbitalTrack: 'free',
    rocketLaunchedCount: 0,
    satellitePasses: [],
    layers: {
      satellites: true,
      naturalEvents: true,
      weatherRadar: true,
      recentImagery: true,
      thermalAtmosphere: true,
      cockpitWeather: true,
      submarineCables: true,
      wildlife: true,
      infrastructure: true,
      datacenters: true,
      viewpoints: true,
    },
    rescue: {
      fireRemainingPct: 100,
      firesExtinguished: 0,
      waterLoadPct: 0,
      canScoopWater: false,
      nearFireZone: false,
      seismicAlertActive: true,
      aidDeliveredCount: 0,
      nearAidZone: false,
    },
    photoCamera: {
      active: false,
      zoomFov: 28,
      targetedSpecies: null,
      targetDistanceMeters: null,
    },
    discoveredSpeciesIds: [],
    cinematic: {
      active: false,
      preset: 'NONE',
      currentShotLabel: '',
      documentaryIndex: 0,
    },
    streetLevel: {
      nearbyPoi: null,
      inspectedPoi: null,
      pois: [],
    },
    nearbyNpc: null,
    directions: {
      active: false,
      originId: 'plaza',
      destinationId: 'waterfront',
      followActive: false,
      progressPct: 0,
      distanceMeters: 0,
      estimatedMinutes: 0,
      waypoints: [],
    },
    viewpoints: [],
    activeViewpointId: null,
    nearestViewpoint: null,
    currentNeighborhood: null,
    airQuality: AIR_QUALITY_PRESETS.GOOD,
    gnss: {
      signalPct: 96,
      lockedSats: 11,
      hdop: 0.9,
      statusLabel: 'Óptima',
      interferenceReason: 'Cielo despejado multi-constelación',
    },
    activeDataPackId: null,
    annotationTool: 'NONE',
    pendingRoutePointsCount: 0,
    annotations: [],
    lastMeasurement: null,
    activeReconstruction: null,
    searchStatusLabel: null,
    timelinePlaying: false,
    timelineSpeed: 1,
    datacenters: GLOBAL_DATACENTERS,
    nearbyRadiusKm: 250,
    nearbyItems: [],
    zones: [],
    selectedZoneId: null,
    fleetCounts: {
      airliners: 5,
      jets: 3,
      helicopters: 2,
      cargoShips: 4,
      cruiseShips: 4,
      rockets: 2,
    },
    physics5D: {
      enabled: true,
      gravityScale: 1.0,
      ambientTempKelvin: 294,
      fifthDimCoupling: 0.65,
      waveFrequency: 1.25,
    },
    physicsMetrics: {
      gravityMps2: 9.81,
      temperatureK: 294,
      airDensityKgM3: 1.2,
      entropyIndex: 0.42,
      thermalUpdraftMps: 0.35,
      waveEnergyDensity: 0.48,
    },
    renderStats: {
      visibleElements: 0,
      latentElements: 0,
      culledElements: 0,
      efficiencyPct: 0,
      pooledVehiclesActive: 0,
      pooledVehiclesCapacity: 64,
      pooledNpcsActive: 0,
      pooledNpcsCapacity: 10,
      cachedTextures: 0,
      sseBudgetPx: 16,
      resolutionScale: 1,
      cullingDistanceScale: 1,
    },
    localCacheActive: true,
    imageryLayerLabel: 'Ortofoto Madrid (Tiempo Real)',
    radarIntensitySummary: 'Bandas Doppler activas',
    cockpitWxStatus: 'Despejado · Cabina limpia',
    zonePolygonStyle: 'TINT',
    brain: {
      mode: 'AUTO',
      activeDecision: 'Equilibrio 3D/4D/5D nominal',
      dim3dStatus: 'LOD 15px · Frustum estable',
      dim4dStatus: 'Ciclo solar y capas sincronizadas',
      dim5dStatus: 'Pulso 5D en fase ambiental',
      pendingSuggestion: null,
      suggestedActionKind: 'NONE',
      gnssLowPrecision: false,
      missionProximity: 'NONE',
      adaptiveSsePx: 15,
      smoothedFps: 60,
      smoothedMs: 16.67,
      regimeWeight: 0,
      resolutionScale: 1,
      cullingDistanceScale: 1,
      weatherEffectDensity: 1,
      distantNpcUpdateScale: 1,
      navStabilizationPct: 0,
      weatherIntensityPct: 0,
      userOverrideCount: 0,
    },
    regionalBrain: {
      active: false,
      cityId: 'madrid',
      cityName: 'Madrid',
      country: 'España',
      climateLabel: 'Ibérico seco y soleado',
      culturalTone: 'abierto y castizo',
      routineMode: 'NORMAL',
      localMoodSummary: 'En espera (vista orbital)',
      everydaySpaceFocus: 'Plaza Mayor y Sol',
      shelterSeeking: false,
      pacePct: 96,
      activeNpcCount: 0,
      distantNpcTickScale: 1,
      lastReactionCue: 'Paseo vecinal tranquilo',
    },
    adaptiveInput: {
      yawRegimeWeight: 0,
      pitchRegimeWeight: 0,
      lookRegimeWeight: 0,
      telemetryRegimeWeight: 0,
      smoothTelemetryKmh: 0,
      smoothedFov: 45,
    },
    lodStreaming: {
      action: 0,
      actionLabel: 'STEADY',
      smoothedSignal: 0.5,
      regimeWeight: 0,
      horizonDistanceScale: 1,
      envRefreshScale: 1,
      distantFilament5DScale: 1,
    },
  });

  const [autoSolar, setAutoSolar] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [perfHudOpen, setPerfHudOpen] = useState(false);
  const [virtualPadOpen, setVirtualPadOpen] = useState(true);
  const [dockTab, setDockTab] = useState<DockTab>('explore');
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [encyclopediaOpen, setEncyclopediaOpen] = useState(false);
  const [photos, setPhotos] = useState<CapturedWildlifePhoto[]>([]);
  const [expeditions, setExpeditions] = useState<SavedExpeditionPack[]>(BUILT_IN_EXPEDITIONS);
  const [shareCodeInput, setShareCodeInput] = useState('');
  const [shareFeedback, setShareFeedback] = useState<'url' | 'code' | 'applied' | 'error' | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedContinent, setSelectedContinent] = useState<'all' | ContinentId>('all');
  const [cityFilter, setCityFilter] = useState('');
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [editingAnnotationId, setEditingAnnotationId] = useState<string | null>(null);
  const [editingAnnotationText, setEditingAnnotationText] = useState('');
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [memories, setMemories] = useState<TravelMemory[]>([
    {
      id: 'mem_madrid_dusk',
      title: 'Atardecer Gran Vía',
      cityId: 'madrid',
      preset: 'DOCUMENTARY',
      weather: 'CLEAR',
      solarHourUtc: 18.25,
      mode: 'ORBITAL',
      timestamp: '19:15',
      note: 'Secuencia documental dorada sobre la plaza cívica',
    },
    {
      id: 'mem_tokyo_rain',
      title: 'Shibuya bajo Lluvia',
      cityId: 'tokyo',
      preset: 'DRONE_FOLLOW',
      weather: 'RAIN',
      solarHourUtc: 12.5,
      mode: 'PEDESTRIAN',
      timestamp: '21:30',
      note: 'Reflejos nocturnos en el asfalto y rótulos luminosos',
    },
  ]);

  const [voiceMessages, setVoiceMessages] = useState<VoiceMessage[]>([]);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceSpeaking, setVoiceSpeaking] = useState(false);
  const [voiceAudioOn, setVoiceAudioOn] = useState(true);
  const [voiceInput, setVoiceInput] = useState('');
  const [talkToNpcMode, setTalkToNpcMode] = useState(true);
  const [subtitleBannerText, setSubtitleBannerText] = useState<{ speaker: string; text: string } | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const engine = new TerraVivaEngine(container, {
      onSnapshot: (next) => setSnapshot(next),
      onPhotoCaptured: (photo) => setPhotos((prev) => [photo, ...prev].slice(0, 32)),
      onContextLost: () => setWebglError('El contexto gráfico WebGL se ha interrumpido.'),
      onContextRestored: () => setWebglError(null),
      onInitError: (message) => setWebglError(message),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const svc = voiceServiceRef.current!;
    let subtitleTimer: number | undefined;
    const unsub = svc.subscribe((msgs, listening, speaking) => {
      setVoiceMessages(msgs);
      setVoiceListening(listening);
      setVoiceSpeaking(speaking);
      const last = msgs[msgs.length - 1];
      if (last && last.speaker !== 'user') {
        setSubtitleBannerText({ speaker: last.speakerName, text: last.text });
        window.clearTimeout(subtitleTimer);
        subtitleTimer = window.setTimeout(() => {
          setSubtitleBannerText(null);
        }, 7000);
      }
    });
    return () => {
      window.clearTimeout(subtitleTimer);
      unsub();
    };
  }, []);

  const buildVoiceContext = (): VoiceDialogueContext => {
    const s = snapshotRef.current;
    const city = getCityDefinition(s.activeCity);
    const localHour = ((s.solarHourUtc + city.utcOffset) % 24 + 24) % 24;
    return {
      cityId: s.activeCity,
      localHour,
      weather: s.weather,
      mode: s.mode,
      cityVehicle: s.cityVehicle,
      ridingBicycle: s.ridingBicycle,
      cinematicActive: s.cinematic.active,
      rescue: s.rescue,
      nearbyPoi: s.streetLevel.inspectedPoi ?? s.streetLevel.nearbyPoi,
      nearbyNpc: s.nearbyNpc,
      nearestViewpoint: s.nearestViewpoint,
      directionsActive: s.directions.followActive,
      physics5DEnabled: s.physics5D.enabled,
      regionalBrain: s.regionalBrain,
      discoveredSpeciesCount: s.discoveredSpeciesIds.length,
      nearbyItemsSummary: s.nearbyItems
        .slice(0, 4)
        .map((it) => `${it.name} (${it.distanceKm < 1 ? `${Math.round(it.distanceKm * 1000)}m` : `${it.distanceKm}km`})`),
    };
  };

  const handleGreetNearbyNpc = () => {
    const ctx = buildVoiceContext();
    const npcId = voiceServiceRef.current?.greetNearbyNpc(ctx);
    if (npcId) {
      engineRef.current?.triggerNpcConversation(npcId);
    }
    setDockOpen(true);
    setDockTab('cinemaVoice');
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockOpen((prev) => !prev);
      } else if (e.key === 'u' || e.key === 'U' || e.key === 'F8') {
        if (e.key === 'F8') e.preventDefault();
        setPerfHudOpen((prev) => !prev);
      } else if (e.key === '1') {
        engineRef.current?.setMode('ORBITAL');
      } else if (e.key === '2') {
        engineRef.current?.setMode('PILOT');
      } else if (e.key === '3') {
        engineRef.current?.setMode('PEDESTRIAN');
      } else if (e.key === 't' || e.key === 'T') {
        handleGreetNearbyNpc();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const currentCity = getCityDefinition(snapshot.activeCity);
  const localClock = formatLocalClock(snapshot.solarHourUtc, currentCity.utcOffset);

  const continentTabs: Array<{ id: 'all' | ContinentId; label: string; count: number }> = [
    { id: 'all', label: 'Todo el mundo', count: CITY_LIST.length },
    ...(['americas', 'europe', 'asia_mideast', 'africa', 'oceania'] as ContinentId[]).map((cid) => ({
      id: cid,
      label: CONTINENT_LABELS[cid],
      count: CITY_LIST.filter((c) => c.continent === cid).length,
    })),
  ];

  const normalizedFilter = normalizeCitySearchText(cityFilter);
  const filteredCities = CITY_LIST.filter((city) => {
    if (selectedContinent !== 'all' && city.continent !== selectedContinent) return false;
    if (!normalizedFilter) return true;
    const hay = normalizeCitySearchText(`${city.name} ${city.country} ${city.landmarkName}`);
    return hay.includes(normalizedFilter);
  });

  const handleSelectMode = (mode: GameMode) => {
    engineRef.current?.setMode(mode);
  };

  const handleSelectCity = (cityId: CityId) => {
    engineRef.current?.selectCity(cityId, true);
    setCityPickerOpen(false);
  };

  const handleSelectWeather = (weather: WeatherMode) => {
    engineRef.current?.setWeather(weather);
  };

  const handleSolarSlider = (val: number) => {
    setAutoSolar(false);
    engineRef.current?.setAutoSolarCycle(false);
    engineRef.current?.setSolarHour(val);
  };

  const handleToggleAutoSolar = () => {
    const next = !autoSolar;
    setAutoSolar(next);
    engineRef.current?.setAutoSolarCycle(next);
  };

  const handleToggleRadio = () => {
    engineRef.current?.setRadioEnabled(!snapshot.radioEnabled);
  };

  const handleUpdatePhysics5D = (patch: Partial<Physics5DConfig>) => {
    engineRef.current?.setPhysics5D(patch);
  };

  const handleToggleLayer = (key: keyof WorldLayersConfig) => {
    engineRef.current?.setLayers({ [key]: !snapshot.layers[key] });
  };

  const submitVoicePrompt = (text: string) => {
    const svc = voiceServiceRef.current;
    if (!svc) return;
    const ctx = buildVoiceContext();
    const { action, spokenNpcId } = svc.submitQuery(text, ctx, talkToNpcMode);
    if (spokenNpcId) {
      engineRef.current?.triggerNpcConversation(spokenNpcId);
    }
    if (action.type === 'TRAVEL_CITY') {
      engineRef.current?.selectCity(action.cityId, true);
    } else if (action.type === 'SEARCH_QUERY') {
      engineRef.current?.searchLocationOrCoords(action.query);
    } else if (action.type === 'ADD_WHITEBOARD_PIN') {
      engineRef.current?.addWhiteboardPinAtFocus(action.label);
      setDockTab('timelineNotes');
    } else if (action.type === 'ACTIVATE_MEASURE_TOOL') {
      engineRef.current?.setAnnotationTool('MEASURE');
      setDockTab('timelineNotes');
    } else if (action.type === 'CLEAR_WHITEBOARD') {
      engineRef.current?.clearCityAnnotations();
    } else if (action.type === 'SET_MAP_STYLE') {
      engineRef.current?.setMapStyle(action.style);
    } else if (action.type === 'SET_MODE') {
      engineRef.current?.setMode(action.mode);
    } else if (action.type === 'SET_WEATHER') {
      engineRef.current?.setWeather(action.weather);
    } else if (action.type === 'TOGGLE_RADIO') {
      engineRef.current?.setRadioEnabled(action.enabled);
    } else if (action.type === 'SET_CINEMA') {
      engineRef.current?.setCinematicPreset(action.preset);
    } else if (action.type === 'TOGGLE_BICYCLE') {
      engineRef.current?.toggleBicycle();
    } else if (action.type === 'HIGHLIGHT_NEARBY_3D') {
      engineRef.current?.highlightNearbyEntities3D();
    }
  };

  const handleToggleMic = () => {
    const svc = voiceServiceRef.current;
    if (!svc) return;
    const started = svc.startListening((transcript) => {
      submitVoicePrompt(transcript);
    });
    if (!started && !voiceListening) {
      svc.submitQuery('¿Qué puedo explorar hoy aquí?', buildVoiceContext(), false);
    }
  };

  const handleToggleVoiceAudio = () => {
    const next = !voiceAudioOn;
    setVoiceAudioOn(next);
    voiceServiceRef.current?.setVoiceAudioEnabled(next);
  };

  const handleSaveMemory = () => {
    const preset: CinematicPresetId = snapshot.cinematic.active ? snapshot.cinematic.preset : 'DRONE_FOLLOW';
    const newMem: TravelMemory = {
      id: `mem_${Date.now()}`,
      title: `${currentCity.name} · ${localClock}`,
      cityId: snapshot.activeCity,
      preset,
      weather: snapshot.weather,
      solarHourUtc: snapshot.solarHourUtc,
      mode: snapshot.mode,
      timestamp: localClock,
      note: snapshot.streetLevel.inspectedPoi?.name ?? currentCity.landmarkName,
    };
    setMemories((prev) => [newMem, ...prev].slice(0, 6));
  };

  const handleSaveExpedition = () => {
    const newPack: SavedExpeditionPack = {
      id: `pack_${Date.now()}`,
      name: `${currentCity.name} · ${localClock}`,
      description: `${snapshot.currentNeighborhood?.name ?? currentCity.landmarkName} · ${snapshot.airQuality.label}`,
      createdAt: localClock,
      cityId: snapshot.activeCity,
      mode: snapshot.mode,
      weather: snapshot.weather,
      solarHourUtc: snapshot.solarHourUtc,
      airQuality: snapshot.airQuality.level,
      timelineSpeed: snapshot.timelineSpeed,
      routeOriginId: snapshot.directions.originId,
      routeDestinationId: snapshot.directions.destinationId,
      annotations: snapshot.annotations.filter((a) => a.cityId === snapshot.activeCity),
    };
    setExpeditions((prev) => [newPack, ...prev].slice(0, 8));
  };

  const handleExportExpeditionJson = (pack: SavedExpeditionPack) => {
    const blob = new Blob([serializeExpeditionPack(pack)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pack.cityId}_expedition.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportExpeditionFile = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseExpeditionPackJson(String(reader.result ?? ''));
      if (parsed) {
        setExpeditions((prev) => [parsed, ...prev].slice(0, 8));
        engineRef.current?.applyExpeditionPack(parsed);
      }
    };
    reader.readAsText(file);
  };

  const handleCopyShare = (kind: 'url' | 'code') => {
    const info = engineRef.current?.getSceneShareInfo();
    if (!info) return;
    const text = kind === 'url' ? info.url : info.code;
    setShareCodeInput(info.code);
    navigator.clipboard?.writeText(text).catch(() => {});
    setShareFeedback(kind);
    window.setTimeout(() => setShareFeedback(null), 2600);
  };

  const handleApplyShareCode = () => {
    const ok = engineRef.current?.applySceneShareCode(shareCodeInput.trim()) ?? false;
    setShareFeedback(ok ? 'applied' : 'error');
    window.setTimeout(() => setShareFeedback(null), 2600);
  };

  const activePoi = snapshot.streetLevel.inspectedPoi ?? snapshot.streetLevel.nearbyPoi;
  const speechSupported = useMemo(
    () => voiceServiceRef.current?.isSpeechRecognitionSupported() ?? false,
    []
  );

  const bindVirtualKey = (code: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      engineRef.current?.setVirtualInput(code, true);
    },
    onPointerUp: () => engineRef.current?.setVirtualInput(code, false),
    onPointerLeave: () => engineRef.current?.setVirtualInput(code, false),
    onPointerCancel: () => engineRef.current?.setVirtualInput(code, false),
  });

  const controlHint = snapshot.annotationTool !== 'NONE'
    ? `Pizarra 3D (${snapshot.annotationTool}): haz clic sobre el terreno de la ciudad para ${
        snapshot.annotationTool === 'MARKER'
          ? 'colocar un pin'
          : snapshot.annotationTool === 'AREA'
            ? 'marcar un área'
            : snapshot.annotationTool === 'MEASURE'
              ? `medir 2 puntos (${snapshot.pendingRoutePointsCount}/2)`
              : `trazar línea (${snapshot.pendingRoutePointsCount}/3)`
      }`
    : snapshot.photoCamera.active
      ? 'Visor Naturalista activo · Enter / P: Capturar fotografía · C: Cerrar visor'
      : snapshot.cinematic.active
        ? 'Director Cinematográfico activo · M: Cambiar plano o volver a control manual'
        : snapshot.mode === 'PILOT'
          ? 'WASD / Flechas: Volar · Q/E: Timón · Shift: Impulso · Z: Aero-freno · Espacio: Nivelar · K: Cabina · F: Agua'
          : snapshot.mode === 'PEDESTRIAN'
            ? snapshot.cityVehicle === 'CAR'
              ? 'WASD / Flechas: Conducir · Espacio: Freno de mano · Shift: Sport · Q/E: Cámara · L: Luces · V: Vehículo'
              : snapshot.cityVehicle === 'BOAT'
                ? 'WASD / Flechas: Timón y motor · Espacio: Freno náutico · Shift: Turbo · Q/E: Cámara · V: Vehículo'
                : snapshot.cityVehicle === 'BICYCLE'
                  ? 'WASD / Flechas: Pedalear · Shift: Sprint · Espacio: Saltar · Q/E: Cámara · V: Vehículo · T: Vecino'
                  : 'WASD / Flechas: Caminar · Shift: Correr · Espacio: Saltar · Q/E: Cámara · V: Vehículo · T: Vecino'
            : 'Arrastrar: Girar · Rueda: Zoom · Clic en baliza: Viajar · T: Asistente de voz · M: Cine';

  const zoomFactor = (48 / Math.max(15, snapshot.photoCamera.zoomFov)).toFixed(1);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#03060d] text-slate-100">
      <div ref={viewportRef} className="w-full h-full" />

      {webglError && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#070b14] p-6">
          <div className="max-w-sm w-full rounded-xl border border-slate-800 bg-[#0d1320] p-6 text-center space-y-4">
            <h2 className="text-base font-semibold text-slate-100">Visor 3D no disponible</h2>
            <p className="text-sm text-slate-400">{webglError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-md bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white transition-colors cursor-pointer"
            >
              Recargar visor
            </button>
          </div>
        </div>
      )}

      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="absolute top-0 left-0 right-0 z-20 h-12 px-5 bg-[#0b101b]/95 border-b border-slate-800/80 flex items-center justify-between gap-6">
        <span className="text-sm font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0 font-display">
          Terra Viva
        </span>

        <nav className="flex items-center gap-3.5 overflow-x-auto" aria-label="Modos de exploración y cámara">
          <button
            type="button"
            onClick={() => handleSelectMode('ORBITAL')}
            className={`text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              snapshot.mode === 'ORBITAL' && snapshot.scaleView === 'GLOBE'
                ? 'text-sky-400 underline underline-offset-4'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Orbital
          </button>
          <button
            type="button"
            onClick={() => engineRef.current?.selectCityVehicle('FOOT')}
            className={`text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              snapshot.mode === 'PEDESTRIAN' && snapshot.cityVehicle === 'FOOT'
                ? 'text-sky-400 underline underline-offset-4'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Peatón
          </button>
          <button
            type="button"
            onClick={() => engineRef.current?.selectCityVehicle('BICYCLE')}
            className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              snapshot.mode === 'PEDESTRIAN' && snapshot.cityVehicle === 'BICYCLE'
                ? 'text-emerald-400 underline underline-offset-4'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Bike className="w-3.5 h-3.5" />
            Bici
          </button>
          <button
            type="button"
            onClick={() => engineRef.current?.selectCityVehicle('CAR')}
            className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              snapshot.mode === 'PEDESTRIAN' && snapshot.cityVehicle === 'CAR'
                ? 'text-amber-300 underline underline-offset-4'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Car className="w-3.5 h-3.5" />
            Coche
          </button>
          <button
            type="button"
            onClick={() => engineRef.current?.selectCityVehicle('BOAT')}
            className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              snapshot.mode === 'PEDESTRIAN' && snapshot.cityVehicle === 'BOAT'
                ? 'text-cyan-300 underline underline-offset-4'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Anchor className="w-3.5 h-3.5" />
            Barco
          </button>
          <button
            type="button"
            onClick={() => handleSelectMode('PILOT')}
            className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              snapshot.mode === 'PILOT' && !snapshot.cockpitView
                ? 'text-sky-400 underline underline-offset-4'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Plane className="w-3.5 h-3.5" />
            Avión
          </button>
          <button
            type="button"
            onClick={() => engineRef.current?.enterCityView()}
            className={`text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              snapshot.scaleView === 'CITY' && snapshot.mode === 'ORBITAL'
                ? 'text-sky-400 underline underline-offset-4'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Vista ciudad
          </button>

          <span className="text-slate-700" aria-hidden="true">|</span>

          <button
            type="button"
            onClick={() => engineRef.current?.toggleCockpitView()}
            title="Alternar vista en primera persona desde la cabina del avión (K)"
            className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              snapshot.mode === 'PILOT' && snapshot.cockpitView
                ? 'text-emerald-400 underline underline-offset-4'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Plane className="w-3.5 h-3.5" />
            Cabina
          </button>
          {snapshot.mode === 'PEDESTRIAN' && snapshot.cityVehicle === 'CAR' && (
            <button
              type="button"
              onClick={() => engineRef.current?.toggleCarLights()}
              title="Encender o apagar faros del coche (L)"
              className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 text-amber-300 hover:text-amber-200 transition-colors cursor-pointer"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              Luces
            </button>
          )}
          <button
            type="button"
            onClick={() => engineRef.current?.resetNorth()}
            title="Alinear cámara al Norte"
            className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5" />
            Norte
          </button>
          <button
            type="button"
            onClick={() => engineRef.current?.toggleCameraTilt()}
            title="Alternar ángulo de inclinación de cámara"
            className="text-xs font-medium font-mono-num whitespace-nowrap shrink-0 text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
          >
            Incl. {snapshot.cameraTiltDeg}°
          </button>
          {snapshot.scaleView === 'CITY' && (
            <button
              type="button"
              onClick={() => engineRef.current?.returnToGlobe()}
              className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 text-sky-300 hover:text-sky-200 transition-colors cursor-pointer"
            >
              <Globe2 className="w-3.5 h-3.5" />
              Volver al Globo
            </button>
          )}
        </nav>

        <button
          type="button"
          onClick={() => setExportModalOpen(true)}
          className="px-3.5 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          Exportar C++ UE5
        </button>
      </header>

      {/* Compact Toggleable Adaptive Telemetry HUD (FrameTimeSmoother + InputChannelSmoother + LodStreamingController) */}
      {!snapshot.photoCamera.active && (
        <div className="pointer-events-auto absolute top-14 right-4 z-20 flex flex-col items-end">
          {!perfHudOpen ? (
            <button
              type="button"
              onClick={() => setPerfHudOpen(true)}
              aria-pressed={false}
              title="Mostrar telemetría adaptativa en tiempo real (Tecla U o F8)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/45 backdrop-blur-sm border border-white/10 text-[11px] font-medium text-slate-300 hover:text-white hover:border-white/25 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-sky-400"
            >
              <Activity className="w-3 h-3 text-sky-400 shrink-0" />
              <span className="font-mono-num">
                {snapshot.brain.smoothedFps} FPS · {Math.round(snapshot.renderStats.resolutionScale * 100)}% ·{' '}
                {snapshot.lodStreaming.actionLabel}
              </span>
            </button>
          ) : (
            <section
              aria-label="Telemetría adaptativa de rendimiento, entrada y streaming"
              className="w-76 rounded-lg bg-[#070b14]/82 backdrop-blur-sm border border-white/10 px-3 py-2 shadow-xl text-[11px] text-slate-200 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-100 whitespace-nowrap">
                  <Activity className="w-3 h-3 text-sky-400 shrink-0" />
                  Telemetría Adaptativa
                </span>
                <button
                  type="button"
                  onClick={() => setPerfHudOpen(false)}
                  aria-pressed={true}
                  title="Ocultar telemetría adaptativa (Tecla U o F8)"
                  className="text-[10px] font-mono-num text-slate-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-sky-400"
                >
                  Ocultar (U)
                </button>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono-num text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Frame</span>
                  <span className="text-sky-300">
                    {snapshot.brain.smoothedMs.toFixed(1)} ms ({snapshot.brain.smoothedFps})
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Resolución</span>
                  <span className="text-emerald-300">
                    {Math.round(snapshot.renderStats.resolutionScale * 100)}%
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Reg. Render</span>
                  <span className="text-amber-300">
                    {snapshot.brain.regimeWeight.toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Reg. Cámara</span>
                  <span className="text-cyan-300">
                    {snapshot.adaptiveInput.lookRegimeWeight.toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between col-span-2 border-t border-white/10 pt-1">
                  <span className="text-slate-400">Streaming LOD</span>
                  <span
                    className={
                      snapshot.lodStreaming.action === 2
                        ? 'text-amber-300'
                        : snapshot.lodStreaming.action === 1
                          ? 'text-sky-300'
                          : 'text-emerald-300'
                    }
                  >
                    {snapshot.lodStreaming.actionLabel} · s={snapshot.lodStreaming.smoothedSignal.toFixed(2)} · reg{' '}
                    {snapshot.lodStreaming.regimeWeight.toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between col-span-2 border-t border-white/10 pt-1">
                  <span className="text-slate-400">Velocidad suav.</span>
                  <span className="text-slate-100">
                    {snapshot.adaptiveInput.smoothTelemetryKmh.toFixed(1)} km/h · FOV {snapshot.adaptiveInput.smoothedFov.toFixed(1)}°
                  </span>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Pilot Cockpit Framing & Flight Tape HUD (Non-blocking) */}
      {snapshot.mode === 'PILOT' && snapshot.cockpitView && !snapshot.photoCamera.active && (
        <div className="pointer-events-none absolute inset-x-0 top-12 bottom-0 z-10 flex flex-col p-4">
          <div
            className={`pointer-events-auto mx-auto flex flex-wrap items-center justify-center gap-2.5 px-3 py-1 rounded-md bg-[#070c16]/85 border border-slate-700/70 text-[11px] font-mono-num text-slate-300 ${
              snapshot.cinematic.active ? 'mt-9' : ''
            }`}
          >
            <span>
              CABINA HIDROAVIÓN · TANQUE {snapshot.rescue.waterLoadPct}% · RUMBO {String(snapshot.headingDeg).padStart(3, '0')}° · GNSS {snapshot.gnss.signalPct}% ({snapshot.gnss.lockedSats} SAT{snapshot.brain.gnssLowPrecision ? ' · Precisión reducida' : ''}) · WX: {snapshot.cockpitWxStatus}
            </span>
            <button
              type="button"
              onClick={() => handleToggleLayer('cockpitWeather')}
              className={`px-1.5 py-0.5 rounded border text-[10px] cursor-pointer ${
                snapshot.layers.cockpitWeather
                  ? 'border-sky-500/45 bg-sky-500/15 text-sky-200'
                  : 'border-slate-700 text-slate-400'
              }`}
            >
              Cabina WX: {snapshot.layers.cockpitWeather ? 'ON' : 'OFF'}
            </button>
          </div>
          {/* Subtle corner windshield struts */}
          <div className="relative flex-1 mt-2">
            <div className="absolute top-0 left-0 w-24 h-24 border-t-4 border-l-4 border-slate-700/65 rounded-tl-xl" />
            <div className="absolute top-0 right-0 w-24 h-24 border-t-4 border-r-4 border-slate-700/65 rounded-tr-xl" />
            {/* Center digital horizon & flight vector */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center gap-8 text-emerald-300/85 font-mono-num text-[11px]">
              <div className="px-2 py-0.5 rounded bg-[#070c16]/75 border border-emerald-500/35">
                IAS {snapshot.speedKmh} km/h
              </div>
              <div className="flex items-center gap-2">
                <span className="w-6 h-0.5 bg-emerald-400/75" />
                <Crosshair className="w-5 h-5 text-emerald-300/90" />
                <span className="w-6 h-0.5 bg-emerald-400/75" />
              </div>
              <div className="px-2 py-0.5 rounded bg-[#070c16]/75 border border-emerald-500/35">
                ALT {snapshot.altitudeMeters} m · HDG {String(snapshot.headingDeg).padStart(3, '0')}°
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Non-blocking Cinematic Director Caption Strip */}
      {snapshot.cinematic.active && (
        <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-10 flex items-center gap-3 rounded-lg border border-slate-700/80 bg-[#0b101b]/95 px-3.5 py-1.5 text-xs shadow-lg">
          <Clapperboard className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="font-medium text-slate-100 whitespace-nowrap">
            {snapshot.cinematic.currentShotLabel}
          </span>
          <button
            type="button"
            onClick={() => engineRef.current?.setCinematicPreset('NONE')}
            className="pointer-events-auto px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 cursor-pointer"
          >
            Salir (M)
          </button>
        </div>
      )}

      {/* Naturalist Telephoto Viewfinder HUD */}
      {snapshot.photoCamera.active && (
        <div className="pointer-events-none absolute inset-x-0 top-12 bottom-0 z-30 flex flex-col justify-between p-4">
          <div
            className={`pointer-events-auto mx-auto flex flex-wrap items-center justify-center gap-3 rounded-xl border border-slate-700 bg-[#0b101b]/95 px-4 py-2 shadow-xl text-xs ${
              snapshot.cinematic.active ? 'mt-9' : ''
            }`}
          >
            <label className="flex items-center gap-2 text-slate-300">
              <span>Zoom {zoomFactor}x</span>
              <input
                type="range"
                min={15}
                max={48}
                step={1}
                value={snapshot.photoCamera.zoomFov}
                onChange={(e) => engineRef.current?.setPhotoZoomFov(Number(e.target.value))}
                className="w-24 accent-emerald-400 cursor-pointer"
              />
            </label>

            <button
              type="button"
              onClick={() => engineRef.current?.captureWildlifePhoto()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5" />
              Capturar (Enter)
            </button>

            <button
              type="button"
              onClick={() => setEncyclopediaOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700 text-slate-200 hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
              Enciclopedia ({photos.length})
            </button>

            <button
              type="button"
              onClick={() => engineRef.current?.togglePhotoCamera()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              Salir (C)
            </button>
          </div>

          <div className="relative flex-1 flex items-center justify-center">
            <div className="absolute top-2 left-2 w-8 h-8 border-t-2 border-l-2 border-slate-200/75" />
            <div className="absolute top-2 right-2 w-8 h-8 border-t-2 border-r-2 border-slate-200/75" />
            <div className="absolute bottom-2 left-2 w-8 h-8 border-b-2 border-l-2 border-slate-200/75" />
            <div className="absolute bottom-2 right-2 w-8 h-8 border-b-2 border-r-2 border-slate-200/75" />

            <div
              className={`w-48 h-32 border transition-colors flex flex-col items-center justify-end pb-2 ${
                snapshot.photoCamera.targetedSpecies ? 'border-emerald-400/90' : 'border-slate-300/45'
              }`}
            >
              {snapshot.photoCamera.targetedSpecies ? (
                <div className="bg-[#090e18]/90 border border-emerald-500/40 px-2.5 py-1 rounded text-center">
                  <div className="text-xs font-semibold text-emerald-300">
                    {snapshot.photoCamera.targetedSpecies.commonName}
                  </div>
                  <div className="text-[11px] font-mono-num text-slate-300">
                    {snapshot.photoCamera.targetedSpecies.scientificName} ·{' '}
                    {snapshot.photoCamera.targetDistanceMeters ?? 0} m
                  </div>
                </div>
              ) : (
                <span className="text-[11px] font-mono-num text-slate-300/80 bg-[#090e18]/75 px-2 py-0.5 rounded">
                  APUNTA A FAUNA O PAISAJE · {zoomFactor}x
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Diegetic Smartphone / Compass Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 max-w-[min(1020px,96vw)] w-max flex flex-col items-center gap-2">
        {/* Live Voice / NPC Subtitles Strip */}
        {(subtitleBannerText || voiceSpeaking) && subtitleBannerText && (
          <div className="pointer-events-none max-w-2xl rounded-lg border border-slate-700/80 bg-[#080d17]/95 px-3.5 py-2 text-xs text-slate-100 shadow-xl">
            <span className="font-semibold text-emerald-300 mr-1.5">{subtitleBannerText.speaker}:</span>
            <span className="text-slate-200">{subtitleBannerText.text}</span>
          </div>
        )}

        {dockOpen ? (
          <div className="w-full rounded-xl border border-slate-800 bg-[#0b101b]/95 px-4 py-2.5 shadow-2xl space-y-2">
            {/* Status Line */}
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs border-b border-slate-800/80 pb-2">
              <div className="flex flex-wrap items-center gap-2 text-slate-300">
                <Compass className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="font-medium text-slate-100">{currentCity.name}</span>
                {snapshot.currentNeighborhood && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-sky-300">{snapshot.currentNeighborhood.name}</span>
                  </>
                )}
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="font-mono-num text-slate-300">{localClock}</span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="font-mono-num text-emerald-300">
                  AQI {snapshot.airQuality.aqi}
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span
                  title={`${snapshot.gnss.statusLabel} · ${snapshot.gnss.lockedSats} satélites · HDOP ${snapshot.gnss.hdop} · ${snapshot.gnss.interferenceReason}`}
                  className={`inline-flex items-center gap-1 font-mono-num ${
                    snapshot.gnss.signalPct >= 80
                      ? 'text-emerald-300'
                      : snapshot.gnss.signalPct >= 50
                        ? 'text-amber-300'
                        : 'text-rose-300'
                  }`}
                >
                  <Satellite className="w-3 h-3" />
                  GNSS {snapshot.gnss.signalPct}%
                  {snapshot.brain.gnssLowPrecision ? ' · Precisión reducida' : ''}
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="font-mono-num text-slate-400">
                  {snapshot.altitudeMeters >= 10000
                    ? `${Math.round(snapshot.altitudeMeters / 1000)} km`
                    : `${snapshot.altitudeMeters} m`}
                </span>
                {snapshot.renderStats.latentElements > 0 && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span
                      title={`Render estricto frente a cámara (cesium-unreal1 SSE ${snapshot.renderStats.sseBudgetPx}px · DRS ${Math.round(snapshot.renderStats.resolutionScale * 100)}% · FrameTimeSmoother ${snapshot.brain.smoothedMs} ms) · Visibles: ${snapshot.renderStats.visibleElements}/${snapshot.renderStats.latentElements} · Ocultos fuera de vista/horizonte: ${snapshot.renderStats.culledElements} · Pools: ${snapshot.renderStats.pooledVehiclesActive}/${snapshot.renderStats.pooledVehiclesCapacity} veh, ${snapshot.renderStats.pooledNpcsActive}/${snapshot.renderStats.pooledNpcsCapacity} peat · Texturas en caché: ${snapshot.renderStats.cachedTextures}`}
                      className="font-mono-num text-slate-300"
                    >
                      Frustum {snapshot.renderStats.visibleElements}/{snapshot.renderStats.latentElements}
                      {snapshot.renderStats.efficiencyPct > 0 ? ` (-${snapshot.renderStats.efficiencyPct}%)` : ''}
                      {snapshot.renderStats.resolutionScale < 0.98
                        ? ` · Res ${Math.round(snapshot.renderStats.resolutionScale * 100)}%`
                        : ''}
                    </span>
                  </>
                )}
                {snapshot.speedKmh > 0 && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="font-mono-num text-sky-300">{snapshot.speedKmh} km/h</span>
                  </>
                )}
                <span className="text-slate-600" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => engineRef.current?.cycleCentralBrainMode()}
                  title={`Núcleo Cerebro Central (${snapshot.brain.mode}) · 3D: ${snapshot.brain.dim3dStatus} · 4D: ${snapshot.brain.dim4dStatus} · 5D: ${snapshot.brain.dim5dStatus} · Clic para alternar Auto / Auto Completo / Asistido / Manual`}
                  className={`inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    snapshot.brain.mode === 'AUTO'
                      ? 'text-cyan-300 hover:text-cyan-200'
                      : snapshot.brain.mode === 'FULL_AUTO'
                        ? 'text-emerald-300 hover:text-emerald-200'
                        : snapshot.brain.mode === 'ASSISTED'
                          ? 'text-amber-300 hover:text-amber-200'
                          : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Cpu className="w-3 h-3 shrink-0" />
                  <span>
                    Núcleo:{' '}
                    {snapshot.brain.mode === 'AUTO'
                      ? 'Auto'
                      : snapshot.brain.mode === 'FULL_AUTO'
                        ? 'Auto Completo'
                        : snapshot.brain.mode === 'ASSISTED'
                          ? 'Asistido'
                          : 'Manual'}
                  </span>
                  <span className="text-slate-500 hidden md:inline">
                    · {snapshot.brain.activeDecision}
                  </span>
                </button>
                {snapshot.brain.mode !== 'MANUAL' && snapshot.brain.pendingSuggestion && (
                  <button
                    type="button"
                    onClick={() => engineRef.current?.applyBrainSuggestedAction()}
                    title={snapshot.brain.pendingSuggestion}
                    className="text-amber-200 underline underline-offset-2 hover:text-amber-100 cursor-pointer"
                  >
                    {snapshot.brain.pendingSuggestion}
                  </button>
                )}
                {snapshot.nearestViewpoint && snapshot.activeViewpointId !== snapshot.nearestViewpoint.id && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.inspectViewpoint(snapshot.nearestViewpoint!.id)}
                      title={snapshot.nearestViewpoint.description}
                      className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver {snapshot.nearestViewpoint.name}</span>
                    </button>
                  </>
                )}
                {snapshot.nearbyNpc && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={handleGreetNearbyNpc}
                      title={`${snapshot.nearbyNpc.role}${snapshot.nearbyNpc.playerReaction ? ` · ${snapshot.nearbyNpc.playerReaction}` : ''}`}
                      className="inline-flex items-center gap-1 text-emerald-300 hover:text-emerald-200 cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>
                        {snapshot.nearbyNpc.name} ({snapshot.nearbyNpc.distanceMeters} m)
                        {snapshot.nearbyNpc.activity === 'sheltering' ? ' · Resguardado' : ''}
                      </span>
                    </button>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => engineRef.current?.togglePhotoCamera()}
                  title="Cámara fotográfica naturalista (C)"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    snapshot.photoCamera.active
                      ? 'bg-emerald-600/25 text-emerald-300 border border-emerald-500/45'
                      : 'text-slate-300 hover:text-white border border-slate-800'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Cámara</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEncyclopediaOpen(true)}
                  title="Fauna avistada o fotografiada en el mundo 3D (acércate a aves, ballenas o ciervos, o usa Cámara C)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-slate-300 hover:text-white border border-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Fauna</span>
                  <span className="font-mono-num text-emerald-300">{snapshot.discoveredSpeciesIds.length}/4</span>
                </button>

                <button
                  type="button"
                  onClick={() => engineRef.current?.triggerWavePulse5D()}
                  title="Emitir onda gravitacional y térmica 5D (G)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-cyan-300 border border-cyan-500/35 hover:bg-cyan-500/15 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Waves className="w-3.5 h-3.5" />
                  <span>Pulso 5D</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleRadio}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    snapshot.radioEnabled
                      ? 'bg-sky-600/20 text-sky-300 border border-sky-500/40'
                      : 'text-slate-400 hover:text-slate-200 border border-slate-800'
                  }`}
                >
                  {snapshot.radioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  <span>{snapshot.radioStation.frequency}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDockOpen(false)}
                  title="Ocultar teléfono (H)"
                  aria-label="Ocultar controles"
                  className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Dock Tabs */}
            <div className="flex flex-wrap items-center gap-1 border-b border-slate-800/70 pb-1.5 text-xs">
              <button
                type="button"
                onClick={() => setDockTab('explore')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  dockTab === 'explore' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Globe2 className="w-3.5 h-3.5 text-sky-400" />
                Explorar
              </button>
              <button
                type="button"
                onClick={() => setDockTab('street')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  dockTab === 'street' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                Nivel de Calle
              </button>
              <button
                type="button"
                onClick={() => setDockTab('routes')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  dockTab === 'routes' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Route className="w-3.5 h-3.5 text-cyan-400" />
                Rutas y Miradores
              </button>
              <button
                type="button"
                onClick={() => setDockTab('nearbyZones')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  dockTab === 'nearbyZones' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Radar className="w-3.5 h-3.5 text-amber-400" />
                Cercanías y Zonas
              </button>
              <button
                type="button"
                onClick={() => setDockTab('cinemaVoice')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  dockTab === 'cinemaVoice' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Clapperboard className="w-3.5 h-3.5 text-amber-400" />
                Cine y Voz IA
              </button>
              <button
                type="button"
                onClick={() => setDockTab('timelineNotes')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  dockTab === 'timelineNotes' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Clock className="w-3.5 h-3.5 text-indigo-400" />
                4D y Compartir
              </button>
              <button
                type="button"
                onClick={() => setDockTab('missions')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  dockTab === 'missions' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Flame className="w-3.5 h-3.5 text-orange-400" />
                Misiones e Infra
              </button>
              <button
                type="button"
                onClick={() => setDockTab('space5d')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  dockTab === 'space5d' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Satellite className="w-3.5 h-3.5 text-cyan-400" />
                Espacio y 5D
              </button>
              <button
                type="button"
                onClick={() => setDockTab('radio')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  dockTab === 'radio' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Radio className="w-3.5 h-3.5 text-emerald-400" />
                Radio
              </button>
            </div>

            {/* Tab 1: Explore (Global City Catalog, Weather, Solar, Optical Filters & Fleet Variety) */}
            {dockTab === 'explore' && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCityPickerOpen((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        cityPickerOpen
                          ? 'bg-sky-600/20 border-sky-500/50 text-sky-200'
                          : 'bg-[#070b13] border-slate-800 text-slate-100 hover:border-slate-700'
                      }`}
                    >
                      <Globe2 className="w-3.5 h-3.5 text-sky-400" />
                      <span>{currentCity.name}</span>
                      <span className="text-slate-400 font-normal">· {currentCity.country}</span>
                      <span className="font-mono-num text-[10px] text-sky-300 bg-sky-950/60 px-1.5 py-0.5 rounded">
                        {snapshot.catalogCityCount} ciudades
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => engineRef.current?.enterCityView()}
                      title="Descender y generar esta ciudad en 3D"
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        snapshot.loadedCityActive
                          ? 'bg-emerald-600/20 border-emerald-500/45 text-emerald-200'
                          : 'bg-[#070b13] border-slate-800 text-slate-300 hover:border-sky-500/50 hover:text-white'
                      }`}
                    >
                      {snapshot.loadedCityActive ? 'Ciudad 3D Activa' : 'Descender 3D'}
                    </button>

                    <select
                      aria-label="Selector rápido de Paquetes de Escena"
                      value={snapshot.activeDataPackId ?? ''}
                      onChange={(e) => {
                        const found = expeditions.find((p) => p.id === e.target.value);
                        if (found) engineRef.current?.applyExpeditionPack(found);
                      }}
                      className="rounded-lg bg-[#070b13] border border-slate-800 hover:border-slate-700 px-2 py-1 text-[11px] text-sky-200 cursor-pointer max-w-[190px]"
                    >
                      <option value="" disabled>
                        Escenas / Data Packs...
                      </option>
                      {expeditions.map((pack) => (
                        <option key={pack.id} value={pack.id}>
                          {pack.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[#070b13] border border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => handleSelectWeather('CLEAR')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        snapshot.weather === 'CLEAR' ? 'bg-slate-800 text-amber-300' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      Despejado
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectWeather('RAIN')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        snapshot.weather === 'RAIN' ? 'bg-slate-800 text-sky-300' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <CloudRain className="w-3.5 h-3.5" />
                      Lluvia
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectWeather('STORM')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        snapshot.weather === 'STORM' ? 'bg-slate-800 text-indigo-300' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <CloudLightning className="w-3.5 h-3.5" />
                      Tormenta
                    </button>
                  </div>

                  <div className="flex items-center gap-2 pl-1">
                    <label htmlFor="solar-hour" className="text-xs text-slate-400 whitespace-nowrap">
                      Sol
                    </label>
                    <input
                      id="solar-hour"
                      type="range"
                      min={0}
                      max={24}
                      step={0.25}
                      value={snapshot.solarHourUtc}
                      onChange={(e) => handleSolarSlider(Number(e.target.value))}
                      className="w-24 accent-sky-500 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={handleToggleAutoSolar}
                      title="Ciclo solar automático"
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        autoSolar
                          ? 'bg-sky-600/20 text-sky-300 border border-sky-500/40'
                          : 'text-slate-400 hover:text-slate-200 border border-slate-800'
                      }`}
                    >
                      <Play className="w-3 h-3" />
                      Ciclo
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleLayer('weatherRadar')}
                      title="Radar de lluvia, rayos y conos de ciclón 4D"
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        snapshot.layers.weatherRadar
                          ? 'bg-cyan-600/20 text-cyan-200 border border-cyan-500/40'
                          : 'text-slate-400 hover:text-slate-200 border border-slate-800'
                      }`}
                    >
                      <Radar className="w-3 h-3" />
                      Radar Clima
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleLayer('recentImagery')}
                      title="Superposición de observación terrestre reciente sobre terreno y zonas"
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        snapshot.layers.recentImagery
                          ? 'bg-emerald-600/20 text-emerald-200 border border-emerald-500/40'
                          : 'text-slate-400 hover:text-slate-200 border border-slate-800'
                      }`}
                    >
                      <Layers className="w-3 h-3" />
                      Imágenes Recientes
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleLayer('thermalAtmosphere')}
                      title="Capa ambiental 3D de temperatura y corrientes térmicas"
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        snapshot.layers.thermalAtmosphere
                          ? 'bg-orange-600/20 text-orange-200 border border-orange-500/40'
                          : 'text-slate-400 hover:text-slate-200 border border-slate-800'
                      }`}
                    >
                      <Thermometer className="w-3 h-3" />
                      Térmica 3D
                    </button>
                  </div>
                </div>

                {/* Collapsible Global City Picker by Continent & Filter */}
                {cityPickerOpen && (
                  <div className="rounded-lg bg-[#070b13] border border-slate-800/90 p-2 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1">
                        {continentTabs.map((tab) => {
                          const active = selectedContinent === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setSelectedContinent(tab.id)}
                              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                active
                                  ? 'bg-sky-600/25 border border-sky-500/45 text-sky-200'
                                  : 'text-slate-400 hover:text-slate-200 border border-slate-800'
                              }`}
                            >
                              {tab.label} <span className="font-mono-num opacity-75">({tab.count})</span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="relative min-w-[170px]">
                        <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={cityFilter}
                          onChange={(e) => setCityFilter(e.target.value)}
                          placeholder="Filtrar ciudad o país..."
                          className="w-full rounded bg-[#0b101b] border border-slate-800 pl-6 pr-2 py-0.5 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-1 max-h-36 overflow-y-auto pr-1">
                      {filteredCities.map((city) => {
                        const active = snapshot.activeCity === city.id;
                        return (
                          <button
                            key={city.id}
                            type="button"
                            onClick={() => handleSelectCity(city.id)}
                            className={`text-left px-2 py-1 rounded border transition-colors cursor-pointer ${
                              active
                                ? 'bg-sky-600/20 border-sky-500/50 text-white'
                                : 'bg-[#0b101b] border-slate-800/80 text-slate-300 hover:border-slate-700 hover:text-white'
                            }`}
                          >
                            <div className="text-[11px] font-medium truncate">{city.name}</div>
                            <div className="text-[10px] text-slate-400 truncate">{city.country}</div>
                          </button>
                        );
                      })}
                      {filteredCities.length === 0 && (
                        <div className="col-span-full text-[11px] text-slate-400 py-2 text-center">
                          Sin coincidencias en el catálogo. Usa el buscador inferior para saltar a cualquier coordenada (lat, lon).
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Search Places/Coords & Map Stack Surface Styles */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <form
                    className="flex items-center gap-1.5 flex-1 min-w-[240px]"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!searchQuery.trim()) return;
                      engineRef.current?.searchLocationOrCoords(searchQuery);
                    }}
                  >
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Buscar ciudad, país o lat, lon (ej. 35.68, 139.76)..."
                        className="w-full rounded-md bg-[#070b13] border border-slate-800 pl-7 pr-2.5 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-500 text-[11px] font-medium text-white cursor-pointer whitespace-nowrap"
                    >
                      Ir
                    </button>
                    {searchQuery.trim().length > 0 && (
                      <button
                        type="button"
                        onClick={() => engineRef.current?.searchLocationOrCoords(searchQuery, true)}
                        className="px-2 py-1 rounded-md border border-emerald-500/45 bg-emerald-600/15 hover:bg-emerald-600/25 text-[11px] font-medium text-emerald-200 cursor-pointer whitespace-nowrap"
                      >
                        Explorar 3D
                      </button>
                    )}
                    {snapshot.searchStatusLabel && (
                      <span className="text-[11px] text-amber-300 truncate max-w-[180px]">
                        {snapshot.searchStatusLabel}
                      </span>
                    )}
                  </form>

                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[#070b13] border border-slate-800/80 text-[11px]">
                    <span className="text-slate-400 px-1">Mapa:</span>
                    {MAP_STYLES.map((st) => {
                      const active = snapshot.mapStyle === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => engineRef.current?.setMapStyle(st.id)}
                          className={`px-2 py-0.5 rounded font-medium cursor-pointer whitespace-nowrap transition-colors ${
                            active ? 'bg-sky-600/25 border border-sky-500/45 text-sky-200' : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Civil Optical Filters & 3D Fleet Breakdown */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#070b13] border border-slate-800/80 px-2.5 py-1.5 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="inline-flex items-center gap-1 text-slate-400 mr-1">
                      <Aperture className="w-3.5 h-3.5 text-sky-400" />
                      Óptica:
                    </span>
                    {OPTICAL_FILTERS.map((opt) => {
                      const active = snapshot.opticalFilter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => engineRef.current?.setOpticalFilter(opt.id)}
                          className={`px-2 py-0.5 rounded font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-sky-600/25 border border-sky-500/45 text-sky-200'
                              : 'text-slate-400 hover:text-slate-200 border border-slate-800'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 font-mono-num text-slate-300">
                    <span>Aviones {snapshot.fleetCounts.airliners}</span>
                    <span className="text-slate-600">·</span>
                    <span>Jets {snapshot.fleetCounts.jets}</span>
                    <span className="text-slate-600">·</span>
                    <span>Helis {snapshot.fleetCounts.helicopters}</span>
                    <span className="text-slate-600">·</span>
                    <span>Mercantes {snapshot.fleetCounts.cargoShips}</span>
                    <span className="text-slate-600">·</span>
                    <span>Cruceros {snapshot.fleetCounts.cruiseShips}</span>
                    <span className="text-slate-600">·</span>
                    <span>Cohetes {snapshot.fleetCounts.rockets}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: Street Level / Mapillary Reference & Facade Inspection */}
            {dockTab === 'street' && (
              <div className="space-y-2 text-xs">
                {snapshot.streetLevel.pois.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#070b13] border border-slate-800/80 px-3 py-2 text-[11px] text-slate-300">
                    <span>
                      La geometría urbana local se carga bajo demanda al descender a {currentCity.name}.
                    </span>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.enterCityView()}
                      className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer whitespace-nowrap"
                    >
                      Entrar a nivel de calle
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {snapshot.streetLevel.pois.map((poi) => {
                      const selected = activePoi?.id === poi.id;
                      return (
                        <button
                          key={poi.id}
                          type="button"
                          onClick={() => engineRef.current?.inspectStreetPoi(poi.id)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                            selected
                              ? 'bg-emerald-600/20 border-emerald-500/50 text-emerald-200'
                              : 'bg-[#070b13] border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <MapPin className="w-3 h-3 text-emerald-400" />
                          {poi.name}
                        </button>
                      );
                    })}
                  </div>
                )}

                {activePoi ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#070b13] border border-slate-800/80 px-3 py-2">
                    <div className="space-y-0.5 max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-100">{activePoi.name}</span>
                        <span className="text-slate-500">·</span>
                        <span className="text-emerald-300">{activePoi.category}</span>
                        <span className="text-slate-500">·</span>
                        <span className="text-slate-400">{activePoi.district}</span>
                      </div>
                      <p className="text-[11px] text-slate-300">{activePoi.description}</p>
                      <div className="text-[11px] text-slate-400 font-mono-num">
                        Estilo: {activePoi.architecturalStyle} · Materiales: {activePoi.facadeMaterial} · Calzada{' '}
                        {activePoi.streetWidthMeters} m
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {snapshot.nearbyNpc && (
                        <button
                          type="button"
                          onClick={handleGreetNearbyNpc}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer whitespace-nowrap"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          Hablar con {snapshot.nearbyNpc.name.split(' ')[0]}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => engineRef.current?.setMode('PEDESTRIAN')}
                        className="px-2.5 py-1.5 rounded-md border border-slate-700 text-slate-200 hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                      >
                        Caminar aquí
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg bg-[#070b13] border border-slate-800/80 px-3 py-2 text-[11px] text-slate-400">
                    Selecciona cualquier punto de referencia urbana arriba para inspeccionar fachadas, toldos,
                    balcones, mobiliario y reflejos a nivel de calle en {currentCity.name}.
                  </div>
                )}
              </div>
            )}

            {/* Tab: Transit, A->B Directions, Public 3D Viewpoints & Air Quality */}
            {dockTab === 'routes' && (
              <div className="space-y-2 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {/* A -> B Directions */}
                  <div className="rounded-lg bg-[#070b13] border border-slate-800/80 p-2 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-cyan-300 inline-flex items-center gap-1.5">
                        <Navigation className="w-3.5 h-3.5" />
                        Rutas A → B y Trenes
                      </span>
                      <span className="font-mono-num text-[11px] text-slate-400">
                        {snapshot.directions.distanceMeters} m · {snapshot.directions.estimatedMinutes} min · GNSS {snapshot.gnss.signalPct}% ({snapshot.gnss.statusLabel})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        value={snapshot.directions.originId}
                        onChange={(e) =>
                          engineRef.current?.setRouteEndpoints(e.target.value, snapshot.directions.destinationId)
                        }
                        aria-label="Origen de ruta"
                        className="rounded bg-[#0d1320] border border-slate-700 px-2 py-1 text-[11px] text-slate-200"
                      >
                        {snapshot.directions.waypoints.map((w) => (
                          <option key={w.id} value={w.id}>
                            A: {w.label}
                          </option>
                        ))}
                      </select>
                      <select
                        value={snapshot.directions.destinationId}
                        onChange={(e) =>
                          engineRef.current?.setRouteEndpoints(snapshot.directions.originId, e.target.value)
                        }
                        aria-label="Destino de ruta"
                        className="rounded bg-[#0d1320] border border-slate-700 px-2 py-1 text-[11px] text-slate-200"
                      >
                        {snapshot.directions.waypoints.map((w) => (
                          <option key={w.id} value={w.id}>
                            B: {w.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => engineRef.current?.toggleRouteFollow()}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded font-medium cursor-pointer whitespace-nowrap ${
                          snapshot.directions.followActive
                            ? 'bg-emerald-600 text-white'
                            : 'bg-sky-600 hover:bg-sky-500 text-white'
                        }`}
                      >
                        {snapshot.directions.followActive ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                        {snapshot.directions.followActive
                          ? `Viajando (${snapshot.directions.progressPct}%)`
                          : 'Seguir Ruta'}
                      </button>
                    </div>
                  </div>

                  {/* Air Quality & Neighborhood */}
                  <div className="rounded-lg bg-[#070b13] border border-slate-800/80 p-2 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-emerald-300 inline-flex items-center gap-1.5">
                        <Wind className="w-3.5 h-3.5" />
                        Calidad del Aire y Atmósfera
                      </span>
                      <span className="font-mono-num text-[11px] text-slate-400">
                        PM2.5 {snapshot.airQuality.pm25} µg/m³ · Vis {snapshot.airQuality.visibilityKm} km
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {(['GOOD', 'MODERATE', 'HAZY'] as AirQualityLevel[]).map((lvl) => {
                        const preset = AIR_QUALITY_PRESETS[lvl];
                        const active = snapshot.airQuality.level === lvl;
                        return (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => engineRef.current?.setAirQuality(lvl)}
                            className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-emerald-600/25 border border-emerald-500/50 text-emerald-200'
                                : 'border border-slate-800 text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            {preset.label} (AQI {preset.aqi})
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => handleToggleLayer('viewpoints')}
                        className={`ml-auto px-2 py-1 rounded border text-[11px] cursor-pointer whitespace-nowrap ${
                          snapshot.layers.viewpoints
                            ? 'border-sky-500/40 bg-sky-500/15 text-sky-200'
                            : 'border-slate-800 text-slate-400'
                        }`}
                      >
                        Viewshed 3D
                      </button>
                    </div>
                  </div>
                </div>

                {/* Public 3D Viewpoints */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 mr-1 inline-flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5 text-sky-400" />
                    Miradores 3D:
                  </span>
                  {snapshot.viewpoints.map((vp) => {
                    const active = snapshot.activeViewpointId === vp.id;
                    return (
                      <button
                        key={vp.id}
                        type="button"
                        title={vp.description}
                        onClick={() => engineRef.current?.inspectViewpoint(vp.id)}
                        className={`px-2 py-1 rounded border text-[11px] cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-sky-600/25 border-sky-500/50 text-sky-200'
                            : 'bg-[#070b13] border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        {vp.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Tab: Nearby Selector (25–1,000 km) & Selectable 4D Hazard Zones */}
            {dockTab === 'nearbyZones' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                {/* Left: Nearby Entities by Radius */}
                <div className="rounded-lg bg-[#070b13] border border-slate-800/80 p-2 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-amber-300 inline-flex items-center gap-1.5">
                      <Radar className="w-3.5 h-3.5" />
                      Cercanías ({snapshot.nearbyItems.length})
                    </span>
                    <div className="flex items-center gap-1">
                      {NEARBY_RADII.map((rad) => {
                        const active = snapshot.nearbyRadiusKm === rad;
                        return (
                          <button
                            key={rad}
                            type="button"
                            onClick={() => engineRef.current?.setNearbyRadius(rad)}
                            className={`px-1.5 py-0.5 rounded font-mono-num text-[11px] cursor-pointer ${
                              active
                                ? 'bg-amber-500/25 border border-amber-400/50 text-amber-200'
                                : 'border border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {rad} km
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="max-h-24 overflow-y-auto space-y-1 pr-1 text-[11px]">
                    {snapshot.nearbyItems.length === 0 ? (
                      <div className="text-slate-400">
                        Sin elementos dentro de {snapshot.nearbyRadiusKm} km. Amplía el radio arriba.
                      </div>
                    ) : (
                      snapshot.nearbyItems.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => engineRef.current?.jumpToNearbyItem(item)}
                          className="w-full flex items-center justify-between gap-2 rounded bg-[#0d1320] hover:bg-slate-800 px-2 py-1 text-left transition-colors cursor-pointer"
                        >
                          <div className="min-w-0 truncate">
                            <span className="text-slate-100 font-medium">{item.name}</span>
                            <span className="text-slate-500 ml-1.5">{item.subtitle}</span>
                          </div>
                          <span className="font-mono-num text-amber-300 shrink-0">
                            {item.distanceKm < 1 ? `${Math.round(item.distanceKm * 1000)} m` : `${item.distanceKm} km`}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>

                {/* Right: Selectable Zones & 4D Progression */}
                <div className="rounded-lg bg-[#070b13] border border-slate-800/80 p-2 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-orange-300 inline-flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5" />
                      Capas de Zona 4D
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleLayer('recentImagery')}
                        title="Superposición visual de observación sobre el terreno (Recent Imagery)"
                        className={`px-2 py-0.5 rounded border text-[11px] cursor-pointer whitespace-nowrap ${
                          snapshot.layers.recentImagery
                            ? 'bg-emerald-600/20 border-emerald-500/45 text-emerald-200'
                            : 'border-slate-700 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Imágenes Recientes: {snapshot.layers.recentImagery ? 'ON' : 'OFF'}
                      </button>
                      {snapshot.selectedZoneId && (
                        <button
                          type="button"
                          onClick={() => engineRef.current?.selectHazardZone(null)}
                          className="px-2 py-0.5 rounded border border-slate-700 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                        >
                          Quitar delimitación
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] text-slate-400 font-mono-num truncate">
                      Terreno: <span className="text-emerald-300">{snapshot.imageryLayerLabel}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] text-slate-400">Polígono:</span>
                      {POLYGON_STYLES.map((st) => {
                        const active = snapshot.zonePolygonStyle === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => engineRef.current?.setZonePolygonStyle(st.id)}
                            className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                              active
                                ? 'bg-amber-500/25 border border-amber-400/60 text-amber-200'
                                : 'border border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {st.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 max-h-24 overflow-y-auto pr-0.5 text-[11px]">
                    {snapshot.zones.map((z) => {
                      const active = snapshot.selectedZoneId === z.id;
                      return (
                        <button
                          key={z.id}
                          type="button"
                          title={z.description}
                          onClick={() => engineRef.current?.selectHazardZone(active ? null : z.id)}
                          className={`rounded border p-1.5 text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-500/20 border-amber-400/70 text-slate-100'
                              : 'bg-[#0d1320] border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 font-medium">
                            <span className="truncate">{z.name}</span>
                            <span className="font-mono-num text-amber-300 shrink-0">{z.severityPct}%</span>
                          </div>
                          <div className="font-mono-num text-[10px] text-slate-400 truncate">
                            {z.areaKm2} km² · R {z.radiusKm} km · {z.phase4DLabel}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Guided Event Reconstruction (Before / During / After) */}
                  <div className="rounded bg-[#0d1320] border border-slate-800/80 p-1.5 space-y-1 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-slate-300 font-medium">Reconstrucción 4D:</span>
                      <div className="flex flex-wrap items-center gap-1">
                        {(['wildfire', 'flood'] as EventReconstructionKind[]).map((kind) => (
                          <div key={kind} className="inline-flex items-center gap-0.5 rounded bg-[#070b13] border border-slate-800 px-1 py-0.5">
                            <span className="text-[10px] text-slate-400 px-1">
                              {kind === 'wildfire' ? 'Incendio' : 'Crecida'}:
                            </span>
                            {([0, 1, 2] as const).map((idx) => {
                              const active =
                                snapshot.activeReconstruction?.kind === kind &&
                                snapshot.activeReconstruction?.stepIndex === idx;
                              const label = idx === 0 ? 'Antes' : idx === 1 ? 'Durante' : 'Después';
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => engineRef.current?.triggerEventReconstruction(kind, idx)}
                                  className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                                    active ? 'bg-orange-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                                  }`}
                                >
                                  {label}
                                </button>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    </div>
                    {snapshot.activeReconstruction && (
                      <div className="flex items-center justify-between gap-2 text-[10px] text-amber-200">
                        <span className="truncate">
                          {snapshot.activeReconstruction.title}: {snapshot.activeReconstruction.description}
                        </span>
                        <button
                          type="button"
                          onClick={() => engineRef.current?.triggerEventReconstruction(null)}
                          className="text-slate-400 hover:text-white shrink-0 cursor-pointer"
                        >
                          Cerrar
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: Cinematic Scene Director, Travel Memories & AI Voice / NPC Companion */}
            {dockTab === 'cinemaVoice' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                {/* Left: Cinematic Director & Travel Memories */}
                <div className="rounded-lg bg-[#070b13] border border-slate-800/80 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-amber-300 inline-flex items-center gap-1.5">
                      <Clapperboard className="w-3.5 h-3.5" />
                      Director Cinematográfico
                    </span>
                    <button
                      type="button"
                      onClick={handleSaveMemory}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-500/40 text-amber-200 hover:bg-amber-500/15 cursor-pointer whitespace-nowrap"
                    >
                      <BookmarkPlus className="w-3 h-3" />
                      Guardar Recuerdo
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {CINEMA_PRESETS.map((p) => {
                      const active = snapshot.cinematic.preset === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => engineRef.current?.setCinematicPreset(p.id)}
                          className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50'
                              : 'text-slate-300 border border-slate-800 hover:bg-slate-800'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[11px] text-slate-400">Recuerdos:</span>
                    {memories.map((mem) => (
                      <button
                        key={mem.id}
                        type="button"
                        onClick={() => engineRef.current?.applyTravelMemory(mem)}
                        title={mem.note}
                        className="px-2 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-[11px] text-sky-200 cursor-pointer whitespace-nowrap"
                      >
                        {mem.title}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Right: Voice Companion & NPC Conversation */}
                <div className="rounded-lg bg-[#070b13] border border-slate-800/80 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-emerald-300 inline-flex items-center gap-1.5">
                        <MessageSquare className="w-3.5 h-3.5" />
                        {talkToNpcMode && snapshot.nearbyNpc
                          ? `Vecino: ${snapshot.nearbyNpc.name}`
                          : 'Copiloto IA de Viaje'}
                      </span>
                      {snapshot.nearbyNpc && (
                        <button
                          type="button"
                          onClick={() => setTalkToNpcMode((prev) => !prev)}
                          className="px-1.5 py-0.5 rounded border border-slate-700 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
                        >
                          {talkToNpcMode ? 'Cambiar a Copiloto' : 'Hablar con Vecino'}
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleToggleVoiceAudio}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-800 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                    >
                      {voiceAudioOn ? <Volume2 className="w-3 h-3 text-emerald-400" /> : <VolumeX className="w-3 h-3" />}
                      Voz {voiceAudioOn ? 'On' : 'Off'}
                    </button>
                  </div>

                  {/* Last 2 messages */}
                  <div className="max-h-16 overflow-y-auto space-y-1 pr-1 text-[11px]">
                    {voiceMessages.slice(-2).map((m) => (
                      <div key={m.id} className="leading-snug">
                        <span
                          className={`font-semibold mr-1 ${
                            m.speaker === 'user'
                              ? 'text-sky-300'
                              : m.speaker === 'npc'
                                ? 'text-emerald-300'
                                : 'text-amber-300'
                          }`}
                        >
                          {m.speakerName}:
                        </span>
                        <span className="text-slate-300">{m.text}</span>
                      </div>
                    ))}
                  </div>

                  <form
                    className="flex items-center gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!voiceInput.trim()) return;
                      submitVoicePrompt(voiceInput);
                      setVoiceInput('');
                    }}
                  >
                    <button
                      type="button"
                      onClick={handleToggleMic}
                      title={
                        speechSupported
                          ? 'Hablar por micrófono (Web Speech API)'
                          : 'Micrófono no disponible en este navegador, envía consulta contextual'
                      }
                      className={`p-1.5 rounded-md border cursor-pointer shrink-0 ${
                        voiceListening
                          ? 'bg-rose-600/30 border-rose-500 text-rose-200'
                          : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {voiceListening ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                    </button>

                    <input
                      type="text"
                      value={voiceInput}
                      onChange={(e) => setVoiceInput(e.target.value)}
                      placeholder="Pregunta rutas, arquitectura, incendios o di 'viaja a Tokio'..."
                      className="flex-1 min-w-0 rounded-md bg-[#0d1320] border border-slate-700 px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                    />

                    <button
                      type="submit"
                      aria-label="Enviar mensaje"
                      className="p-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* Tab: 4D Timeline, 3D World Annotations & Expedition Data Packs */}
            {dockTab === 'timelineNotes' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                {/* Left: 4D Timeline & Shareable Scene Links */}
                <div className="rounded-lg bg-[#070b13] border border-slate-800/80 p-2 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-semibold text-indigo-300 inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      Línea 4D
                      <span className="font-mono-num text-[11px] text-slate-400">
                        ({snapshot.timelineOffsetHours >= 0 ? '+' : ''}
                        {snapshot.timelineOffsetHours.toFixed(1)}h)
                      </span>
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        title="Retroceder 1 hora 4D"
                        onClick={() => engineRef.current?.stepTimeline4D(-1)}
                        className="p-1 rounded border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
                      >
                        <SkipBack className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          engineRef.current?.setTimelinePlayback(!snapshot.timelinePlaying, snapshot.timelineSpeed)
                        }
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium cursor-pointer ${
                          snapshot.timelinePlaying ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-200'
                        }`}
                      >
                        {snapshot.timelinePlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                        {snapshot.timelinePlaying ? 'Pausar' : 'Play'}
                      </button>
                      <button
                        type="button"
                        title="Adelantar 1 hora 4D"
                        onClick={() => engineRef.current?.stepTimeline4D(1)}
                        className="p-1 rounded border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
                      >
                        <SkipForward className="w-3 h-3" />
                      </button>
                      {[-4, 1, 4, 12].map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => engineRef.current?.setTimelinePlayback(true, spd)}
                          className={`px-1.5 py-0.5 rounded font-mono-num text-[11px] cursor-pointer ${
                            snapshot.timelineSpeed === spd && snapshot.timelinePlaying
                              ? 'bg-indigo-500/30 border border-indigo-400/50 text-indigo-200'
                              : 'border border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {spd}x
                        </button>
                      ))}
                      <button
                        type="button"
                        title="Volver al estado actual en tiempo real"
                        onClick={() => engineRef.current?.resetTimelineToPresent()}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/15 text-[11px] cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Actual
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-400 whitespace-nowrap">Reloj Solar</span>
                    <input
                      type="range"
                      min={0}
                      max={24}
                      step={0.25}
                      value={snapshot.solarHourUtc}
                      onChange={(e) => handleSolarSlider(Number(e.target.value))}
                      className="flex-1 accent-indigo-400 cursor-pointer"
                    />
                    <span className="font-mono-num text-indigo-200 w-11 text-right">{localClock}</span>
                  </div>

                  {/* Share Scene Link & Code */}
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleCopyShare('url')}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-sky-500/40 text-sky-200 hover:bg-sky-500/15 text-[11px] cursor-pointer whitespace-nowrap"
                    >
                      {shareFeedback === 'url' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      {shareFeedback === 'url' ? 'Enlace Copiado' : 'Copiar Enlace'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyShare('code')}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-700 text-slate-200 hover:bg-slate-800 text-[11px] cursor-pointer whitespace-nowrap"
                    >
                      {shareFeedback === 'code' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      {shareFeedback === 'code' ? 'Código Copiado' : 'Código'}
                    </button>
                    <input
                      type="text"
                      value={shareCodeInput}
                      onChange={(e) => setShareCodeInput(e.target.value)}
                      placeholder="Pegar código TV1-..."
                      className="flex-1 min-w-[110px] rounded bg-[#0d1320] border border-slate-700 px-2 py-0.5 text-[11px] font-mono-num text-slate-100 placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      onClick={handleApplyShareCode}
                      className="px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] cursor-pointer whitespace-nowrap"
                    >
                      {shareFeedback === 'applied' ? 'Aplicado' : shareFeedback === 'error' ? 'Inválido' : 'Aplicar'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                    <span className="text-[11px] text-slate-400">Expediciones:</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleSaveExpedition}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-sky-500/40 text-sky-200 hover:bg-sky-500/15 cursor-pointer"
                      >
                        <BookmarkPlus className="w-3 h-3" />
                        Guardar
                      </button>
                      <button
                        type="button"
                        onClick={() => importInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-700 text-slate-200 hover:bg-slate-800 cursor-pointer"
                      >
                        <Upload className="w-3 h-3" />
                        Importar
                      </button>
                      <input
                        ref={importInputRef}
                        type="file"
                        accept=".json,application/json"
                        className="hidden"
                        onChange={(e) => handleImportExpeditionFile(e.target.files?.[0] ?? null)}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1 max-h-12 overflow-y-auto">
                    {expeditions.map((pack) => (
                      <div key={pack.id} className="inline-flex items-center rounded bg-slate-800/80">
                        <button
                          type="button"
                          title={pack.description}
                          onClick={() => engineRef.current?.applyExpeditionPack(pack)}
                          className="px-2 py-0.5 text-[11px] text-sky-200 hover:text-white cursor-pointer whitespace-nowrap"
                        >
                          {pack.name}
                        </button>
                        <button
                          type="button"
                          title="Exportar JSON"
                          onClick={() => handleExportExpeditionJson(pack)}
                          className="pr-1.5 pl-0.5 py-0.5 text-slate-400 hover:text-emerald-300 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Right: 3D World Whiteboard (Pins, Lines, Areas, Measure, Rename & Color) */}
                <div className="rounded-lg bg-[#070b13] border border-slate-800/80 p-2 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-semibold text-emerald-300 inline-flex items-center gap-1.5">
                      <PenTool className="w-3.5 h-3.5" />
                      Pizarra 3D
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {(['MARKER', 'ROUTE', 'AREA', 'MEASURE'] as AnnotationToolMode[]).map((tool) => {
                        const active = snapshot.annotationTool === tool;
                        const label =
                          tool === 'MARKER'
                            ? 'Pin'
                            : tool === 'ROUTE'
                              ? 'Línea'
                              : tool === 'AREA'
                                ? 'Área'
                                : 'Medir';
                        return (
                          <button
                            key={tool}
                            type="button"
                            onClick={() => engineRef.current?.setAnnotationTool(active ? 'NONE' : tool)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                              active
                                ? 'bg-emerald-600 text-white'
                                : 'border border-slate-800 text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            {tool === 'MEASURE' && <Ruler className="w-3 h-3" />}
                            {label}
                          </button>
                        );
                      })}
                      {snapshot.pendingRoutePointsCount >= 2 && (
                        <button
                          type="button"
                          onClick={() => engineRef.current?.finishPendingAnnotationRoute()}
                          className="px-2 py-0.5 rounded bg-amber-600 text-white text-[11px] cursor-pointer"
                        >
                          Cerrar
                        </button>
                      )}
                      {snapshot.annotations.some((a) => a.cityId === snapshot.activeCity) && (
                        <button
                          type="button"
                          onClick={() => engineRef.current?.clearCityAnnotations()}
                          className="px-1.5 py-0.5 rounded border border-slate-800 text-slate-400 hover:text-rose-300 text-[11px] cursor-pointer"
                        >
                          Limpiar
                        </button>
                      )}
                    </div>
                  </div>

                  {snapshot.lastMeasurement && (
                    <div className="flex items-center justify-between rounded bg-cyan-950/40 border border-cyan-500/35 px-2 py-1 text-[11px] font-mono-num text-cyan-200">
                      <span>Medición reciente: {snapshot.lastMeasurement.distanceMeters} m</span>
                      <span className="text-slate-400">
                        {snapshot.lastMeasurement.fromLabel} → {snapshot.lastMeasurement.toLabel}
                      </span>
                    </div>
                  )}

                  <div className="max-h-24 overflow-y-auto space-y-1 pr-1 text-[11px]">
                    {snapshot.annotations.filter((a) => a.cityId === snapshot.activeCity).length === 0 ? (
                      <div className="text-slate-400">
                        Elige Pin, Línea, Área o Medir y haz clic en el terreno 3D de {currentCity.name}.
                      </div>
                    ) : (
                      snapshot.annotations
                        .filter((a) => a.cityId === snapshot.activeCity)
                        .map((ann) => (
                          <div
                            key={ann.id}
                            className="flex items-center justify-between gap-1.5 rounded bg-[#0d1320] px-2 py-1"
                          >
                            {editingAnnotationId === ann.id ? (
                              <form
                                className="flex items-center gap-1 flex-1 min-w-0"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  engineRef.current?.renameAnnotation(ann.id, editingAnnotationText);
                                  setEditingAnnotationId(null);
                                }}
                              >
                                <input
                                  type="text"
                                  value={editingAnnotationText}
                                  onChange={(e) => setEditingAnnotationText(e.target.value)}
                                  className="flex-1 min-w-0 rounded bg-[#070b13] border border-sky-500 px-1.5 py-0.5 text-[11px] text-slate-100"
                                  autoFocus
                                />
                                <button type="submit" className="text-emerald-400 hover:text-emerald-300 cursor-pointer">
                                  <Check className="w-3 h-3" />
                                </button>
                              </form>
                            ) : (
                              <button
                                type="button"
                                onClick={() => engineRef.current?.focusAnnotation(ann.id)}
                                className="flex items-center gap-1.5 text-left text-slate-200 hover:text-sky-300 truncate cursor-pointer flex-1 min-w-0"
                              >
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: ann.color }}
                                />
                                <span className="truncate">{ann.label}</span>
                              </button>
                            )}

                            <div className="flex items-center gap-1 shrink-0">
                              {ann.kind === 'area' && (
                                <button
                                  type="button"
                                  title="Alternar estilo cartográfico del polígono (Tinte / Orto / Contorno / Recorte)"
                                  onClick={() => {
                                    const order: PolygonOverlayStyle[] = ['TINT', 'ORTHO', 'CONTOUR', 'CLIP'];
                                    const cur = ann.polygonStyle ?? 'ORTHO';
                                    const next = order[(order.indexOf(cur) + 1) % order.length];
                                    engineRef.current?.setAnnotationPolygonStyle(ann.id, next);
                                  }}
                                  className="px-1.5 py-0.5 rounded border border-emerald-500/40 text-[10px] text-emerald-200 hover:bg-emerald-500/15 cursor-pointer mr-1"
                                >
                                  {POLYGON_STYLES.find((p) => p.id === (ann.polygonStyle ?? 'ORTHO'))?.label ?? 'Orto'}
                                </button>
                              )}
                              {ANNOTATION_COLORS.map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  aria-label={`Color ${c}`}
                                  onClick={() => engineRef.current?.recolorAnnotation(ann.id, c)}
                                  className={`w-2.5 h-2.5 rounded-full cursor-pointer border ${
                                    ann.color === c ? 'border-white scale-110' : 'border-transparent opacity-70 hover:opacity-100'
                                  }`}
                                  style={{ backgroundColor: c }}
                                />
                              ))}
                              <button
                                type="button"
                                aria-label="Renombrar anotación"
                                onClick={() => {
                                  setEditingAnnotationId(ann.id);
                                  setEditingAnnotationText(ann.label);
                                }}
                                className="text-slate-400 hover:text-sky-300 cursor-pointer ml-1"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                aria-label="Eliminar anotación"
                                onClick={() => engineRef.current?.deleteAnnotation(ann.id)}
                                className="text-slate-400 hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 4: Civil Rescue Missions, Bikeshare & City Layers */}
            {dockTab === 'missions' && (
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-3 rounded-lg bg-[#070b13] border border-slate-800/80 px-3 py-1.5">
                  <span className="inline-flex items-center gap-1.5 text-orange-300 font-mono-num">
                    <Flame className="w-3.5 h-3.5" />
                    Incendio {snapshot.rescue.fireRemainingPct}%
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-sky-300 font-mono-num">
                    <Droplets className="w-3.5 h-3.5" />
                    Tanque {snapshot.rescue.waterLoadPct}%
                  </span>
                  <span className="text-slate-400 font-mono-num">
                    Ayuda entregada: {snapshot.rescue.aidDeliveredCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (snapshot.mode !== 'PILOT') {
                        engineRef.current?.setMode('PILOT');
                      } else {
                        engineRef.current?.scoopOrDropWater();
                      }
                    }}
                    className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium cursor-pointer whitespace-nowrap"
                  >
                    {snapshot.mode !== 'PILOT'
                      ? 'Volar Hidroavión'
                      : snapshot.rescue.canScoopWater
                        ? 'Recoger Agua (F)'
                        : 'Descargar Agua (F)'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleBicycle()}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      snapshot.ridingBicycle
                        ? 'bg-emerald-600/25 text-emerald-300 border border-emerald-500/45'
                        : 'text-slate-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    <Bike className="w-3.5 h-3.5" />
                    {snapshot.ridingBicycle ? 'Bajar de Bici (B)' : 'Bici (B)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.selectCityVehicle('CAR')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      snapshot.mode === 'PEDESTRIAN' && snapshot.cityVehicle === 'CAR'
                        ? 'bg-amber-600/25 text-amber-200 border border-amber-500/45'
                        : 'text-slate-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    <Car className="w-3.5 h-3.5" />
                    Coche
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.selectCityVehicle('BOAT')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      snapshot.mode === 'PEDESTRIAN' && snapshot.cityVehicle === 'BOAT'
                        ? 'bg-cyan-600/25 text-cyan-200 border border-cyan-500/45'
                        : 'text-slate-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    <Anchor className="w-3.5 h-3.5" />
                    Barco
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleLayer('naturalEvents')}
                    className={`px-2 py-1.5 rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                      snapshot.layers.naturalEvents
                        ? 'border-orange-500/40 bg-orange-500/15 text-orange-200'
                        : 'border-slate-800 text-slate-400'
                    }`}
                  >
                    Eventos
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleLayer('wildlife')}
                    className={`px-2 py-1.5 rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                      snapshot.layers.wildlife
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                        : 'border-slate-800 text-slate-400'
                    }`}
                  >
                    Fauna
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleLayer('infrastructure')}
                    className={`px-2 py-1.5 rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                      snapshot.layers.infrastructure
                        ? 'border-sky-500/40 bg-sky-500/15 text-sky-200'
                        : 'border-slate-800 text-slate-400'
                    }`}
                  >
                    Infraestructura
                  </button>
                </div>
              </div>
            )}

            {/* Tab 5: Space Orbital Camera, Launches, Submarine Cables & 5D Physics */}
            {dockTab === 'space5d' && (
              <div className="space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#070b13] border border-slate-800/80">
                    {ORBITAL_TARGETS.map((item) => {
                      const active = snapshot.orbitalTrack === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => engineRef.current?.setOrbitalTrack(item.id)}
                          className={`px-2 py-1 rounded text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                            active ? 'bg-slate-800 text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => engineRef.current?.triggerRocketLaunch()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-amber-600 hover:bg-amber-500 text-white font-medium cursor-pointer whitespace-nowrap"
                    >
                      <Rocket className="w-3.5 h-3.5" />
                      Lanzar Cohete
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleLayer('satellites')}
                      className={`px-2 py-1.5 rounded-md border cursor-pointer whitespace-nowrap ${
                        snapshot.layers.satellites
                          ? 'border-sky-500/40 bg-sky-500/15 text-sky-200'
                          : 'border-slate-800 text-slate-400'
                      }`}
                    >
                      Satélites
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleLayer('weatherRadar')}
                      className={`px-2 py-1.5 rounded-md border cursor-pointer whitespace-nowrap ${
                        snapshot.layers.weatherRadar
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                          : 'border-slate-800 text-slate-400'
                      }`}
                    >
                      Radar y Rayos
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleLayer('thermalAtmosphere')}
                      className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md border cursor-pointer whitespace-nowrap ${
                        snapshot.layers.thermalAtmosphere
                          ? 'border-orange-500/40 bg-orange-500/15 text-orange-200'
                          : 'border-slate-800 text-slate-400'
                      }`}
                    >
                      <Thermometer className="w-3.5 h-3.5" />
                      Térmica 3D
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleLayer('submarineCables')}
                      className={`px-2 py-1.5 rounded-md border cursor-pointer whitespace-nowrap ${
                        snapshot.layers.submarineCables
                          ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                          : 'border-slate-800 text-slate-400'
                      }`}
                    >
                      Cables Submarinos
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleLayer('datacenters')}
                      className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md border cursor-pointer whitespace-nowrap ${
                        snapshot.layers.datacenters
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                          : 'border-slate-800 text-slate-400'
                      }`}
                    >
                      <Server className="w-3.5 h-3.5" />
                      Centros ({snapshot.datacenters.length})
                    </button>
                  </div>
                </div>

                {/* Live Satellite Pass Visibility over Active City */}
                {snapshot.satellitePasses.length > 0 && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-1.5 text-[11px]">
                    {snapshot.satellitePasses.map((sat) => (
                      <button
                        key={sat.id}
                        type="button"
                        onClick={() => engineRef.current?.setOrbitalTrack(sat.id)}
                        className="rounded bg-[#070b13] border border-slate-800/80 hover:border-cyan-500/45 px-2 py-1 text-left cursor-pointer transition-colors"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-medium text-slate-100 truncate">{sat.name}</span>
                          <span className={`font-mono-num shrink-0 ${sat.visibleNow ? 'text-emerald-300' : 'text-slate-400'}`}>
                            {sat.visibleNow ? `${sat.elevationDeg}°` : `${sat.nextPassMinutes}m`}
                          </span>
                        </div>
                        <div className="font-mono-num text-[10px] text-slate-400 truncate">
                          {sat.orbitLabel} · {sat.visibleNow ? 'Visible sobre ciudad' : 'Próx. paso'}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#070b13] border border-slate-800/80 px-3 py-1.5">
                  <button
                    type="button"
                    onClick={() => handleUpdatePhysics5D({ enabled: !snapshot.physics5D.enabled })}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded font-medium cursor-pointer whitespace-nowrap ${
                      snapshot.physics5D.enabled
                        ? 'bg-cyan-600/25 text-cyan-200 border border-cyan-500/40'
                        : 'text-slate-400 border border-slate-800'
                    }`}
                  >
                    <Atom className="w-3.5 h-3.5" />
                    Campo 5D: {snapshot.physics5D.enabled ? 'Activo' : 'Oculto'}
                  </button>

                  <label className="flex items-center gap-1.5 text-slate-300 whitespace-nowrap">
                    <span>Gravedad</span>
                    <input
                      type="range"
                      min={0.25}
                      max={2.0}
                      step={0.05}
                      value={snapshot.physics5D.gravityScale}
                      onChange={(e) => handleUpdatePhysics5D({ gravityScale: Number(e.target.value) })}
                      className="w-20 accent-amber-400 cursor-pointer"
                    />
                    <span className="font-mono-num text-amber-300 w-10">
                      {snapshot.physics5D.gravityScale.toFixed(2)}g
                    </span>
                  </label>

                  <label className="flex items-center gap-1.5 text-slate-300 whitespace-nowrap">
                    <span>Temp</span>
                    <input
                      type="range"
                      min={255}
                      max={355}
                      step={1}
                      value={snapshot.physics5D.ambientTempKelvin}
                      onChange={(e) => handleUpdatePhysics5D({ ambientTempKelvin: Number(e.target.value) })}
                      className="w-20 accent-orange-400 cursor-pointer"
                    />
                    <span className="font-mono-num text-orange-300 w-11">
                      {Math.round(snapshot.physics5D.ambientTempKelvin)} K
                    </span>
                  </label>

                  <label className="flex items-center gap-1.5 text-slate-300 whitespace-nowrap">
                    <span>Fase 5D</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={snapshot.physics5D.fifthDimCoupling}
                      onChange={(e) => handleUpdatePhysics5D({ fifthDimCoupling: Number(e.target.value) })}
                      className="w-16 accent-cyan-400 cursor-pointer"
                    />
                    <span className="font-mono-num text-cyan-300 w-8">
                      {snapshot.physics5D.fifthDimCoupling.toFixed(2)}
                    </span>
                  </label>

                  <span className="font-mono-num text-[11px] text-slate-400">
                    ρ {snapshot.physicsMetrics.airDensityKgM3.toFixed(2)} · ↑{' '}
                    {snapshot.physicsMetrics.thermalUpdraftMps.toFixed(2)} m/s
                  </span>
                </div>

                {/* Central Brain Core (3D · 4D · 5D Background Orchestrator) */}
                <div className="rounded-lg bg-[#070b13] border border-slate-800/80 px-3 py-2 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-slate-200 font-medium">
                      <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Núcleo Cerebro Central (3D · 4D · 5D)</span>
                      <span className="text-slate-500">·</span>
                      <span className="font-normal text-slate-400">{snapshot.brain.activeDecision}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#0d1320] border border-slate-800">
                        {(
                          [
                            { id: 'AUTO', label: 'Auto' },
                            { id: 'FULL_AUTO', label: 'Auto Completo' },
                            { id: 'ASSISTED', label: 'Asistido' },
                            { id: 'MANUAL', label: 'Manual' },
                          ] as Array<{ id: CentralBrainMode; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => engineRef.current?.setCentralBrainMode(opt.id)}
                            className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                              snapshot.brain.mode === opt.id
                                ? 'bg-slate-800 text-cyan-300'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      {snapshot.brain.mode !== 'MANUAL' && snapshot.brain.pendingSuggestion && (
                        <button
                          type="button"
                          onClick={() => engineRef.current?.applyBrainSuggestedAction()}
                          className="px-2 py-0.5 rounded border border-amber-500/45 bg-amber-500/15 text-amber-200 text-[11px] cursor-pointer"
                        >
                          {snapshot.brain.pendingSuggestion}
                        </button>
                      )}

                      {snapshot.brain.userOverrideCount > 0 && (
                        <button
                          type="button"
                          onClick={() => engineRef.current?.resetBrainOverrides()}
                          title="Permite que el núcleo vuelva a ajustar automáticamente las capas fijadas manualmente"
                          className="px-2 py-0.5 rounded border border-slate-700 text-slate-300 hover:text-white text-[11px] cursor-pointer"
                        >
                          Liberar ajustes ({snapshot.brain.userOverrideCount})
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px] text-slate-400">
                    <div className="truncate">
                      <span className="text-sky-300 font-medium">3D:</span> {snapshot.brain.dim3dStatus}
                    </div>
                    <div className="truncate">
                      <span className="text-amber-300 font-medium">4D:</span> {snapshot.brain.dim4dStatus}
                    </div>
                    <div className="truncate">
                      <span className="text-cyan-300 font-medium">5D:</span> {snapshot.brain.dim5dStatus}
                    </div>
                  </div>

                  <div className="pt-1 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span className="truncate">
                      <span className="text-emerald-300 font-medium">
                        Cerebro Regional ({snapshot.regionalBrain.cityName}, {snapshot.regionalBrain.country}):
                      </span>{' '}
                      {snapshot.regionalBrain.localMoodSummary}
                    </span>
                    <span className="font-mono-num text-slate-400 shrink-0">
                      Espacio: {snapshot.regionalBrain.everydaySpaceFocus} · Ritmo {snapshot.regionalBrain.pacePct}% ·{' '}
                      {snapshot.regionalBrain.activeNpcCount} NPCs · {snapshot.brain.smoothedMs}ms · DRS{' '}
                      {Math.round(snapshot.brain.resolutionScale * 100)}%
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 6: World Radio Tuner */}
            {dockTab === 'radio' && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#070b13] border border-slate-800/80 px-3 py-2 text-xs">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-100">{snapshot.radioStation.name}</span>
                    <span className="font-mono-num text-emerald-300">{snapshot.radioStation.frequency}</span>
                    <span className="text-slate-500">·</span>
                    <span className="text-slate-300">
                      {snapshot.radioStation.city}, {snapshot.radioStation.country}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {snapshot.radioStation.genre} ·{' '}
                    {snapshot.radioEnabled
                      ? snapshot.radioStation.isLiveStream
                        ? 'Señal de emisora internacional en vivo'
                        : 'Audio ambiental generativo regional activo'
                      : 'Sintonizador en pausa (se sincroniza automáticamente al viajar)'}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.cycleRadioStation(-1)}
                    aria-label="Emisora anterior"
                    className="p-1.5 rounded-md border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleRadio}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium cursor-pointer whitespace-nowrap ${
                      snapshot.radioEnabled
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        : 'bg-sky-600 hover:bg-sky-500 text-white'
                    }`}
                  >
                    {snapshot.radioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                    {snapshot.radioEnabled ? 'Silenciar Radio' : 'Escuchar Emisora'}
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.cycleRadioStation(1)}
                    aria-label="Siguiente emisora"
                    className="p-1.5 rounded-md border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            <div className="text-[11px] text-slate-400 text-center">{controlHint}</div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setDockOpen(true)}
            title="Mostrar teléfono de viaje (H)"
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-[#0b101b]/95 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white hover:border-slate-700 shadow-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
            <span>{currentCity.name}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="font-mono-num">{localClock}</span>
          </button>
        )}
      </div>

      {/* Compact On-Screen Vehicle / Flight Controls (Non-blocking, Playable City Modes Only) */}
      {snapshot.scaleView === 'CITY' &&
        (snapshot.mode === 'PEDESTRIAN' || snapshot.mode === 'PILOT') &&
        !snapshot.cinematic.active &&
        !snapshot.photoCamera.active && (
          <div className="absolute top-16 right-4 z-20 flex flex-col items-end gap-1.5 select-none">
            {virtualPadOpen ? (
              <div className="w-48 rounded-xl border border-slate-800 bg-[#0b101b]/95 p-2.5 shadow-xl space-y-2 text-[11px]">
                <div className="flex items-center justify-between gap-1 border-b border-slate-800/80 pb-1.5">
                  <span className="inline-flex items-center gap-1 font-semibold text-sky-300">
                    <Gamepad2 className="w-3.5 h-3.5" />
                    {snapshot.mode === 'PILOT'
                      ? snapshot.cockpitView
                        ? 'Cabina'
                        : 'Avión'
                      : snapshot.cityVehicle === 'CAR'
                        ? 'Coche'
                        : snapshot.cityVehicle === 'BOAT'
                          ? 'Barco'
                          : snapshot.cityVehicle === 'BICYCLE'
                            ? 'Bicicleta'
                            : 'Peatón'}
                  </span>
                  <div className="flex items-center gap-1">
                    {snapshot.mode === 'PEDESTRIAN' ? (
                      <button
                        type="button"
                        onClick={() => engineRef.current?.cycleCityVehicle()}
                        title="Cambiar vehículo (V)"
                        className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                      >
                        Cambiar (V)
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => engineRef.current?.toggleCockpitView()}
                        title="Alternar Cabina (K)"
                        className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 cursor-pointer"
                      >
                        {snapshot.cockpitView ? 'Exterior' : 'Cabina'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setVirtualPadOpen(false)}
                      aria-label="Ocultar mandos en pantalla"
                      className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Directional D-Pad */}
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    aria-label="Cámara o timón izquierda"
                    {...bindVirtualKey('KeyQ')}
                    className="h-7 rounded bg-[#070b13] border border-slate-800 hover:border-slate-600 active:bg-sky-600/30 text-slate-400 font-mono-num cursor-pointer touch-none"
                  >
                    Q
                  </button>
                  <button
                    type="button"
                    aria-label="Avanzar o subir"
                    {...bindVirtualKey('KeyW')}
                    className="h-7 rounded bg-[#070b13] border border-slate-700 hover:border-sky-500 active:bg-sky-600/35 text-slate-100 flex items-center justify-center cursor-pointer touch-none"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Cámara o timón derecha"
                    {...bindVirtualKey('KeyE')}
                    className="h-7 rounded bg-[#070b13] border border-slate-800 hover:border-slate-600 active:bg-sky-600/30 text-slate-400 font-mono-num cursor-pointer touch-none"
                  >
                    E
                  </button>
                  <button
                    type="button"
                    aria-label="Girar izquierda"
                    {...bindVirtualKey('KeyA')}
                    className="h-7 rounded bg-[#070b13] border border-slate-700 hover:border-sky-500 active:bg-sky-600/35 text-slate-100 flex items-center justify-center cursor-pointer touch-none"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Retroceder o bajar"
                    {...bindVirtualKey('KeyS')}
                    className="h-7 rounded bg-[#070b13] border border-slate-700 hover:border-sky-500 active:bg-sky-600/35 text-slate-100 flex items-center justify-center cursor-pointer touch-none"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Girar derecha"
                    {...bindVirtualKey('KeyD')}
                    className="h-7 rounded bg-[#070b13] border border-slate-700 hover:border-sky-500 active:bg-sky-600/35 text-slate-100 flex items-center justify-center cursor-pointer touch-none"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Action Triggers */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    {...bindVirtualKey('ShiftLeft')}
                    className="py-1.5 rounded bg-sky-600/20 border border-sky-500/40 active:bg-sky-500/40 text-sky-200 font-medium cursor-pointer touch-none"
                  >
                    {snapshot.mode === 'PILOT'
                      ? 'Impulso'
                      : snapshot.cityVehicle === 'CAR'
                        ? 'Sport'
                        : snapshot.cityVehicle === 'BOAT'
                          ? 'Turbo'
                          : 'Correr'}
                  </button>
                  <button
                    type="button"
                    {...bindVirtualKey('Space')}
                    className="py-1.5 rounded bg-slate-800/80 border border-slate-700 active:bg-slate-600 text-slate-200 font-medium cursor-pointer touch-none"
                  >
                    {snapshot.mode === 'PILOT'
                      ? 'Nivelar'
                      : snapshot.cityVehicle === 'CAR' || snapshot.cityVehicle === 'BOAT'
                        ? 'Freno'
                        : 'Saltar'}
                  </button>
                </div>

                {snapshot.mode === 'PEDESTRIAN' && snapshot.cityVehicle === 'CAR' && (
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleCarLights()}
                    className="w-full py-1 rounded border border-amber-500/40 bg-amber-500/15 text-amber-200 inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Lightbulb className="w-3 h-3" />
                    Alternar Faros (L)
                  </button>
                )}
                {snapshot.mode === 'PILOT' && (
                  <button
                    type="button"
                    onClick={() => engineRef.current?.scoopOrDropWater()}
                    className="w-full py-1 rounded border border-cyan-500/40 bg-cyan-500/15 text-cyan-200 inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Droplets className="w-3 h-3" />
                    {snapshot.rescue.canScoopWater ? 'Recoger Agua (F)' : 'Descargar Agua (F)'}
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setVirtualPadOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0b101b]/95 border border-slate-800 hover:border-slate-600 text-xs font-medium text-sky-300 shadow-lg cursor-pointer"
              >
                <Gamepad2 className="w-3.5 h-3.5" />
                Mandos
              </button>
            )}
          </div>
        )}

      <Suspense fallback={null}>
        {encyclopediaOpen && (
          <WildlifeEncyclopediaModal
            open={encyclopediaOpen}
            onClose={() => setEncyclopediaOpen(false)}
            photos={photos}
            discoveredSpeciesIds={snapshot.discoveredSpeciesIds}
          />
        )}

        {exportModalOpen && (
          <Ue5ExportModal open={exportModalOpen} onClose={() => setExportModalOpen(false)} />
        )}
      </Suspense>
    </div>
  );
}

export default App;
