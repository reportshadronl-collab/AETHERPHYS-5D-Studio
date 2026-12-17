export type GameMode = 'ORBITAL' | 'PILOT' | 'PEDESTRIAN';
export type CityVehicleMode = 'FOOT' | 'BICYCLE' | 'CAR' | 'BOAT';
export type WeatherMode = 'CLEAR' | 'RAIN' | 'STORM';
export type CityId = string;
export type ContinentId = 'americas' | 'europe' | 'asia_mideast' | 'africa' | 'oceania';
export type RegionBiomeId =
  | 'mediterranean'
  | 'europe_north'
  | 'latin_tropical'
  | 'latin_andean'
  | 'north_america'
  | 'east_asia'
  | 'southeast_asia'
  | 'middle_east_arid'
  | 'africa_savanna'
  | 'oceania_coastal';
export type FacadeStyle = 'classic' | 'modern' | 'tropical' | 'metro';
export type SkylineTier = 'highrise' | 'midrise' | 'historic';
export type LandmarkArchetype = 'tower' | 'rotunda' | 'bridge_tower' | 'arch';

export interface CityDefinition {
  id: CityId;
  name: string;
  country: string;
  lat: number;
  lon: number;
  utcOffset: number;
  continent: ContinentId;
  regionBiome: RegionBiomeId;
  facadeStyle: FacadeStyle;
  skylineTier: SkylineTier;
  landmarkArchetype: LandmarkArchetype;
  radioStation: string;
  radioGenre: string;
  hasCoastline: boolean;
  coastSide: 'south' | 'east' | 'west' | 'none';
  palette: {
    ground: number;
    road: number;
    facadePrimary: number;
    facadeSecondary: number;
    facadeAccent: number;
    water: number;
    foliage: number;
    windowGlow: number;
  };
  landmarkName: string;
  districtNames: [string, string, string, string, string];
  transitModes: string[];
  climateBiasK: number;
  featured?: boolean;
  isDynamicGeo?: boolean;
}

export { CITIES, CITY_LIST, getCityDefinition } from './CityCatalog';

export interface Physics5DConfig {
  enabled: boolean;
  gravityScale: number;
  ambientTempKelvin: number;
  fifthDimCoupling: number;
  waveFrequency: number;
}

export interface Physics5DMetrics {
  gravityMps2: number;
  temperatureK: number;
  airDensityKgM3: number;
  entropyIndex: number;
  thermalUpdraftMps: number;
  waveEnergyDensity: number;
}

export type OrbitalTrackId = 'free' | 'iss' | 'sentinel' | 'galileo' | 'meteosat' | 'rocket';

export interface WorldLayersConfig {
  satellites: boolean;
  naturalEvents: boolean;
  weatherRadar: boolean;
  recentImagery: boolean;
  thermalAtmosphere: boolean;
  cockpitWeather: boolean;
  submarineCables: boolean;
  wildlife: boolean;
  infrastructure: boolean;
  datacenters: boolean;
  viewpoints: boolean;
}

export interface RadioStationInfo {
  id: string;
  city: string;
  country: string;
  name: string;
  frequency: string;
  genre: string;
  lat: number;
  lon: number;
  streamUrl: string;
  isLiveStream: boolean;
}

export interface WildlifeSpeciesInfo {
  id: string;
  commonName: string;
  scientificName: string;
  biome: string;
  fact: string;
}

export interface CapturedWildlifePhoto {
  id: string;
  speciesId: string;
  commonName: string;
  scientificName: string;
  cityName: string;
  timestamp: string;
  dataUrl: string;
  fact: string;
}

export interface RescueMissionState {
  fireRemainingPct: number;
  firesExtinguished: number;
  waterLoadPct: number;
  canScoopWater: boolean;
  nearFireZone: boolean;
  seismicAlertActive: boolean;
  aidDeliveredCount: number;
  nearAidZone: boolean;
}

export interface PhotoCameraState {
  active: boolean;
  zoomFov: number;
  targetedSpecies: WildlifeSpeciesInfo | null;
  targetDistanceMeters: number | null;
}

export type CinematicPresetId = 'NONE' | 'ORBITAL_EPIC' | 'DRONE_FOLLOW' | 'DOCUMENTARY';

export interface TravelMemory {
  id: string;
  title: string;
  cityId: CityId;
  preset: CinematicPresetId;
  weather: WeatherMode;
  solarHourUtc: number;
  mode: GameMode;
  timestamp: string;
  note: string;
}

export interface NpcCitizenSummary {
  id: string;
  name: string;
  role: string;
  district: string;
  distanceMeters: number;
  topicHint: string;
  activity: 'walking' | 'conversing' | 'waiting' | 'sheltering';
  playerReaction?: string;
}

export interface VoiceMessage {
  id: string;
  speaker: 'user' | 'copilot' | 'npc';
  speakerName: string;
  text: string;
  timestamp: string;
}

export interface StreetPointOfInterest {
  id: string;
  name: string;
  category: string;
  district: string;
  architecturalStyle: string;
  facadeMaterial: string;
  streetWidthMeters: number;
  x: number;
  z: number;
  lookAtX: number;
  lookAtY: number;
  lookAtZ: number;
  description: string;
}

export interface CinematicDirectorState {
  active: boolean;
  preset: CinematicPresetId;
  currentShotLabel: string;
  documentaryIndex: number;
}

export interface StreetLevelState {
  nearbyPoi: StreetPointOfInterest | null;
  inspectedPoi: StreetPointOfInterest | null;
  pois: StreetPointOfInterest[];
}

export interface RouteWaypoint {
  id: string;
  label: string;
  x: number;
  z: number;
}

export interface DirectionsRouteState {
  active: boolean;
  originId: string;
  destinationId: string;
  followActive: boolean;
  progressPct: number;
  distanceMeters: number;
  estimatedMinutes: number;
  waypoints: RouteWaypoint[];
}

export interface PublicViewpoint3D {
  id: string;
  name: string;
  district: string;
  x: number;
  y: number;
  z: number;
  lookAtX: number;
  lookAtY: number;
  lookAtZ: number;
  description: string;
}

export interface NeighborhoodZone {
  id: string;
  name: string;
  vibe: string;
  centerX: number;
  centerZ: number;
  radius: number;
  colorHex: number;
}

export type AirQualityLevel = 'GOOD' | 'MODERATE' | 'HAZY';

export interface AirQualityMetrics {
  level: AirQualityLevel;
  aqi: number;
  pm25: number;
  visibilityKm: number;
  label: string;
}

export type AnnotationToolMode = 'NONE' | 'MARKER' | 'ROUTE' | 'AREA' | 'MEASURE';

export type PolygonOverlayStyle = 'TINT' | 'ORTHO' | 'CONTOUR' | 'CLIP';

export interface WorldAnnotation {
  id: string;
  kind: 'marker' | 'route' | 'area' | 'measure';
  label: string;
  cityId: CityId;
  points: Array<{ x: number; y: number; z: number }>;
  color: string;
  createdAt: string;
  distanceMeters?: number;
  polygonStyle?: PolygonOverlayStyle;
}

export interface AnnotationDistanceMeasurement {
  id: string;
  fromLabel: string;
  toLabel: string;
  distanceMeters: number;
}

export type MapStyleMode = 'SAT_RELIEF' | 'OSM_STREETS' | 'TOPO_NIGHT';

export interface SatellitePassInfo {
  id: Exclude<OrbitalTrackId, 'free' | 'rocket'>;
  name: string;
  orbitLabel: string;
  altitudeKm: number;
  elevationDeg: number;
  visibleNow: boolean;
  nextPassMinutes: number;
}

export type EventReconstructionKind = 'wildfire' | 'flood';

export interface EventReconstructionStep {
  kind: EventReconstructionKind;
  stepIndex: 0 | 1 | 2;
  title: string;
  phaseLabel: string;
  timelineOffsetHours: number;
  weather: WeatherMode;
  description: string;
}

export interface DatacenterNodeInfo {
  id: string;
  name: string;
  region: string;
  lat: number;
  lon: number;
  pue: number;
  renewablePct: number;
}

export interface SavedExpeditionPack {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  cityId: CityId;
  mode: GameMode;
  weather: WeatherMode;
  solarHourUtc: number;
  airQuality: AirQualityLevel;
  timelineSpeed: number;
  routeOriginId: string;
  routeDestinationId: string;
  annotations: WorldAnnotation[];
}

export type OpticalFilterMode = 'NORMAL' | 'CINE_NOIR' | 'NIGHT_VISION' | 'THERMAL_RESCUE';

export type FleetVehicleKind = 'airliner' | 'jet' | 'helicopter' | 'cargo_ship' | 'cruise_ship' | 'rocket';

export type NearbyRadiusKm = 25 | 100 | 250 | 1000;

export interface NearbyEntityItem {
  id: string;
  name: string;
  category: 'city' | 'event' | 'datacenter' | 'viewpoint' | 'poi' | 'fleet';
  distanceKm: number;
  subtitle: string;
  targetCityId?: CityId;
  targetViewpointId?: string;
  targetPoiId?: string;
  targetZoneId?: HazardZoneId;
  lat?: number;
  lon?: number;
}

export type HazardZoneId = 'wildfire' | 'cyclone' | 'flood' | 'seismic';

export interface HazardZoneInfo {
  id: HazardZoneId;
  name: string;
  kindLabel: string;
  cityId: CityId;
  areaKm2: number;
  radiusKm: number;
  severityPct: number;
  phase4DLabel: string;
  description: string;
  localX: number;
  localZ: number;
}

export interface FleetCountsSummary {
  airliners: number;
  jets: number;
  helicopters: number;
  cargoShips: number;
  cruiseShips: number;
  rockets: number;
}

export interface GnssStatusInfo {
  signalPct: number;
  lockedSats: number;
  hdop: number;
  statusLabel: 'Óptima' | 'Atenuada' | 'Cañón Urbano' | 'Sin Satélites';
  interferenceReason: string;
}

export interface RenderCullingStats {
  visibleElements: number;
  latentElements: number;
  culledElements: number;
  efficiencyPct: number;
  pooledVehiclesActive: number;
  pooledVehiclesCapacity: number;
  pooledNpcsActive: number;
  pooledNpcsCapacity: number;
  cachedTextures: number;
  sseBudgetPx: number;
  resolutionScale: number;
  cullingDistanceScale: number;
}

export type CentralBrainMode = 'AUTO' | 'FULL_AUTO' | 'ASSISTED' | 'MANUAL';

export type BrainSuggestedActionKind =
  | 'NONE'
  | 'OPTICAL_THERMAL'
  | 'PHOTO_CAMERA'
  | 'VIEWPOINT'
  | 'PULSE_5D'
  | 'ENABLE_RADAR'
  | 'APPLY_LAYERS';

export type BrainMissionProximityKind = 'NONE' | 'FIRE' | 'AID' | 'WILDLIFE' | 'VIEWPOINT' | 'ROUTE';

export interface CentralBrainState {
  mode: CentralBrainMode;
  activeDecision: string;
  dim3dStatus: string;
  dim4dStatus: string;
  dim5dStatus: string;
  pendingSuggestion: string | null;
  suggestedActionKind: BrainSuggestedActionKind;
  gnssLowPrecision: boolean;
  missionProximity: BrainMissionProximityKind;
  adaptiveSsePx: number;
  smoothedFps: number;
  smoothedMs: number;
  regimeWeight: number;
  resolutionScale: number;
  cullingDistanceScale: number;
  weatherEffectDensity: number;
  distantNpcUpdateScale: number;
  navStabilizationPct: number;
  weatherIntensityPct: number;
  userOverrideCount: number;
}

export type RegionalRoutineMode =
  | 'NORMAL'
  | 'PEAK_COMMUTE'
  | 'SHADE_REST'
  | 'SHELTERING'
  | 'EVENING_STROLL';

export interface RegionalBrainState {
  active: boolean;
  cityId: CityId;
  cityName: string;
  country: string;
  climateLabel: string;
  culturalTone: string;
  routineMode: RegionalRoutineMode;
  localMoodSummary: string;
  everydaySpaceFocus: string;
  shelterSeeking: boolean;
  pacePct: number;
  activeNpcCount: number;
  distantNpcTickScale: number;
  lastReactionCue: string;
}

export interface AdaptiveInputTelemetryState {
  yawRegimeWeight: number;
  pitchRegimeWeight: number;
  lookRegimeWeight: number;
  telemetryRegimeWeight: number;
  smoothTelemetryKmh: number;
  smoothedFov: number;
}

export interface LodStreamingTelemetryState {
  action: 0 | 1 | 2;
  actionLabel: 'STEADY' | 'PRELOAD' | 'STEP_DOWN';
  smoothedSignal: number;
  regimeWeight: number;
  horizonDistanceScale: number;
  envRefreshScale: number;
  distantFilament5DScale: number;
}

export interface EngineTelemetrySnapshot {
  mode: GameMode;
  scaleView: 'GLOBE' | 'CITY';
  activeCity: CityId;
  catalogCityCount: number;
  loadedCityActive: boolean;
  mapStyle: MapStyleMode;
  weather: WeatherMode;
  solarHourUtc: number;
  timelineOffsetHours: number;
  altitudeMeters: number;
  speedKmh: number;
  headingDeg: number;
  cameraTiltDeg: number;
  cockpitView: boolean;
  opticalFilter: OpticalFilterMode;
  radioEnabled: boolean;
  radioStation: RadioStationInfo;
  cityVehicle: CityVehicleMode;
  ridingBicycle: boolean;
  nearBikeshare: boolean;
  orbitalTrack: OrbitalTrackId;
  rocketLaunchedCount: number;
  satellitePasses: SatellitePassInfo[];
  layers: WorldLayersConfig;
  rescue: RescueMissionState;
  photoCamera: PhotoCameraState;
  discoveredSpeciesIds: string[];
  cinematic: CinematicDirectorState;
  streetLevel: StreetLevelState;
  nearbyNpc: NpcCitizenSummary | null;
  directions: DirectionsRouteState;
  viewpoints: PublicViewpoint3D[];
  activeViewpointId: string | null;
  nearestViewpoint: PublicViewpoint3D | null;
  currentNeighborhood: NeighborhoodZone | null;
  airQuality: AirQualityMetrics;
  gnss: GnssStatusInfo;
  activeDataPackId: string | null;
  annotationTool: AnnotationToolMode;
  pendingRoutePointsCount: number;
  annotations: WorldAnnotation[];
  lastMeasurement: AnnotationDistanceMeasurement | null;
  activeReconstruction: EventReconstructionStep | null;
  searchStatusLabel: string | null;
  timelinePlaying: boolean;
  timelineSpeed: number;
  datacenters: DatacenterNodeInfo[];
  nearbyRadiusKm: NearbyRadiusKm;
  nearbyItems: NearbyEntityItem[];
  zones: HazardZoneInfo[];
  selectedZoneId: HazardZoneId | null;
  fleetCounts: FleetCountsSummary;
  physics5D: Physics5DConfig;
  physicsMetrics: Physics5DMetrics;
  renderStats: RenderCullingStats;
  localCacheActive: boolean;
  imageryLayerLabel: string;
  radarIntensitySummary: string;
  cockpitWxStatus: string;
  zonePolygonStyle: PolygonOverlayStyle;
  brain: CentralBrainState;
  regionalBrain: RegionalBrainState;
  adaptiveInput: AdaptiveInputTelemetryState;
  lodStreaming: LodStreamingTelemetryState;
}

export interface TerraVivaCallbacks {
  onSnapshot?: (snapshot: EngineTelemetrySnapshot) => void;
  onCitySelectedFromGlobe?: (cityId: CityId) => void;
  onPhotoCaptured?: (photo: CapturedWildlifePhoto) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
  onInitError?: (message: string) => void;
}





