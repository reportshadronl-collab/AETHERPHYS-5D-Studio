import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Atmosphere4DSystem } from './Atmosphere4DSystem';
import { buildCityWorld, sampleOceanWaveHeight, type BuiltCityWorld } from './CityWorldBuilder';
import { createEarthTextures, type EarthTextureBundle } from './EarthTextures';
import {
  createBikeshareBicycle,
  createCommercialAirliner,
  createCruiseShip,
  createExecutiveJet,
  createOceanVessel,
  createPedestrianCharacter,
  createPilotAircraft,
  createPilotCockpitRig,
  createPlayerBoatRig,
  createPlayerCarRig,
  type PedestrianRig,
  type PilotAircraftRig,
  type PilotCockpitRig,
  type PlayerBoatRig,
  type PlayerCarRig,
} from './ProceduralModels';
import {
  findNearestCatalogCity,
  matchCatalogCityByName,
  resolveOrCreateGeoCity,
} from './CityCatalog';
import {
  type AirQualityLevel,
  type AnnotationToolMode,
  CITY_LIST,
  type CinematicPresetId,
  type CityDefinition,
  type CityId,
  type CityVehicleMode,
  type EventReconstructionKind,
  type EventReconstructionStep,
  type FleetCountsSummary,
  type GameMode,
  getCityDefinition,
  type GnssStatusInfo,
  type HazardZoneId,
  type HazardZoneInfo,
  type MapStyleMode,
  type NearbyEntityItem,
  type NearbyRadiusKm,
  type OpticalFilterMode,
  type OrbitalTrackId,
  type PhotoCameraState,
  type Physics5DConfig,
  type PolygonOverlayStyle,
  type SavedExpeditionPack,
  type StreetPointOfInterest,
  type TerraVivaCallbacks,
  type TravelMemory,
  type WeatherMode,
  type WorldLayersConfig,
} from './types';
import { AIR_QUALITY_PRESETS, CityMobilityAndViewpoints } from './CityMobilityAndViewpoints';
import { loadCachedWorldState, saveCachedWorldState } from './LocalWorldCache';
import { getSoftwareOpticalCssFilter, OpticalFilterShader, opticalFilterToInt } from './OpticalFilterShader';
import { buildSceneShareUrl, decodeSceneShareCode, encodeSceneShareCode } from './SceneShareCodec';
import { StreetLevelDetailLayer } from './StreetLevelDetailLayer';
import { WaveThermo5DPhysics } from './WaveThermo5DPhysics';
import { WeatherSystem } from './WeatherAndAudio';
import { WorldEventsAndWildlife } from './WorldEventsAndWildlife';
import { WorldRadioService } from './WorldRadioService';
import { CinematicSceneDirector, computeStreetInspectionFrame } from '../scenes/CinematicSceneDirector';
import { CityNpcCrowd } from '../voice/CityNpcCrowd';
import { WorldAnnotationsLayer } from '../annotations/WorldAnnotationsLayer';
import { disposeAllSharedPbrTextures, getSharedPbrCacheCount } from './PbrTextureLibrary';
import { ViewCullingContext } from './RenderCullingAndPool';
import { GLOBAL_DATACENTERS, SpaceAndOrbitalLayers } from './SpaceAndOrbitalLayers';
import {
  CentralBrainCore,
  type BrainDirectiveOutput,
  type BrainTelemetryInput,
  type BrainTravelMode,
  type BrainUserOverrideKey,
} from './CentralBrainCore';
import { CityRegionalBrain, type RegionalBrainInput } from './CityRegionalBrain';
import { FrameTimeSmoother, type AdaptivePerformanceSnapshot } from './frameTimeSmoother';
import { InputCameraTelemetryHub } from './inputCameraSmoother';
import { computeStreamingDemandSignal, LodStreamingController } from './lodStreamingController';
import type { CentralBrainMode } from './types';

const PLANET_RADIUS = 100;

// Pre-allocated math helpers for zero-GC render loop
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _vecD = new THREE.Vector3();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.18);
const _pointerNdc = new THREE.Vector2();
const _sunDir = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _lookDesired = new THREE.Vector3();
const _camFwdTmp = new THREE.Vector3();
const _skyCurrent = new THREE.Color();
const _spaceBg = new THREE.Color(0x03060d);
const _localSunDir = new THREE.Vector3(0.4, 0.7, 0.4).normalize();
const _sunLightColor = new THREE.Color(0xfff1d6);
const _horizonColor = new THREE.Color(0x7aa3cc);
const _boatFwd = new THREE.Vector3(0, 0, 1);
const _waveNormal = new THREE.Vector3(0, 1, 0);

function latLonToVector3(lat: number, lon: number, radius: number, out = new THREE.Vector3()): THREE.Vector3 {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon + 180);
  out.set(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
  return out;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') as WebGL2RenderingContext | null;
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface OrbitalRouteEntity {
  mesh: THREE.Group;
  startLat: number;
  startLon: number;
  endLat: number;
  endLon: number;
  t: number;
  speed: number;
  altitude: number;
}

export class TerraVivaEngine {
  private container: HTMLElement;
  private callbacks: TerraVivaCallbacks;
  private isSoftwareGl: boolean;

  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private gtaoPass: GTAOPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private opticalPass: ShaderPass | null = null;
  private controls!: OrbitControls;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private dynamicEnvTarget: THREE.WebGLRenderTarget | null = null;
  private cubeRenderTarget: THREE.WebGLCubeRenderTarget | null = null;
  private cubeCamera: THREE.CubeCamera | null = null;
  private envPmremGen: THREE.PMREMGenerator | null = null;
  private envRefreshTimerSec = 0.05;

  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;

  // Globe scale
  private globeGroup = new THREE.Group();
  private earthMesh!: THREE.Mesh;
  private earthTextures: EarthTextureBundle | null = null;
  private cloudShell!: THREE.Mesh;
  private cloudShellOuter!: THREE.Mesh;
  private atmosphereMesh!: THREE.Mesh;
  private starPoints!: THREE.Points;
  private sunUniform = { value: new THREE.Vector3(1, 0.2, 0.5).normalize() };
  private atmoSunUniform = { value: new THREE.Vector3(1, 0.2, 0.5).normalize() };
  private oceanTimeUniform = { value: 0 };
  private cityBeacons: Array<{
    cityId: CityId;
    anchor: THREE.Group;
    hitMesh: THREE.Mesh;
    ring: THREE.Mesh;
    surfacePos: THREE.Vector3;
  }> = [];
  private searchGlobeBeacon!: THREE.Group;
  private orbitalFlights: OrbitalRouteEntity[] = [];
  private orbitalVessels: OrbitalRouteEntity[] = [];
  private spaceLayers = new SpaceAndOrbitalLayers(PLANET_RADIUS);

  // City scale
  private localGroup = new THREE.Group();
  private currentCityWorld: BuiltCityWorld | null = null;
  private streetDetailLayer: StreetLevelDetailLayer | null = null;
  private npcCrowd: CityNpcCrowd | null = null;
  private cityEvents: WorldEventsAndWildlife | null = null;
  private cityMobility: CityMobilityAndViewpoints | null = null;
  private annotationsLayer = new WorldAnnotationsLayer();
  private weatherSystem!: WeatherSystem;
  private physics5D = new WaveThermo5DPhysics(PLANET_RADIUS);
  private atmosphere4D = new Atmosphere4DSystem();
  private radioService = new WorldRadioService();
  private cinematicDirector = new CinematicSceneDirector();
  private viewCullCtx = new ViewCullingContext();
  private centralBrain = new CentralBrainCore();
  private regionalBrain = new CityRegionalBrain();
  private frameTimeSmoother!: FrameTimeSmoother;
  private inputSmoother = new InputCameraTelemetryHub();
  private lodStreaming = new LodStreamingController();
  private prevOrbitalCamPos = new THREE.Vector3();
  private hasPrevOrbitalCamPos = false;
  private adaptivePerf!: AdaptivePerformanceSnapshot;
  private baseMaxPixelRatio = 1;
  private lastAppliedPixelRatio = 1;
  private drsApplyCooldownSec = 0;
  private lastShadowSizeApplied = 2048;
  private shadowResizeCooldownSec = 0;
  private pulseRecentTimer = 0;
  private regionalInput: RegionalBrainInput = {
    dt: 0.016,
    smoothedMs: 16.67,
    regimeWeight: 0,
    distantNpcUpdateScale: 1,
    scaleView: 'GLOBE',
    city: getCityDefinition('madrid'),
    localHour: 15.5,
    weatherIntensity: 0,
    nightFactor: 0,
    travelMode: 'ORBITAL',
    cinematicActive: false,
    missionProximity: 'NONE',
    physics5DEnabled: true,
    pulseRecentlyTriggered: false,
    activeNpcCount: 0,
  };
  private rawFrameMs = 16.7;
  private lastGnssSnapshot: GnssStatusInfo = {
    signalPct: 96,
    lockedSats: 11,
    hdop: 0.8,
    statusLabel: 'Óptima',
    interferenceReason: 'Cielo despejado multi-constelación',
  };
  private brainInput: BrainTelemetryInput = {
    dt: 0.016,
    rawFrameMs: 16.7,
    smoothedMs: 16.67,
    regimeWeight: 0,
    resolutionScale: 1,
    cullingDistanceScale: 1,
    weatherEffectDensity: 1,
    distantNpcUpdateScale: 1,
    elapsed: 0,
    scaleView: 'GLOBE',
    travelMode: 'ORBITAL',
    cityId: 'madrid',
    cityName: 'Madrid',
    districtName: null,
    altitudeMeters: 200000,
    speedKmh: 0,
    aqi: 34,
    gnssPct: 96,
    gnssLabel: 'Óptima',
    weather: 'CLEAR',
    solarHourUtc: 14.5,
    timelineOffsetHours: 0,
    nightFactor: 0,
    opticalFilter: 'NORMAL',
    photoCameraActive: false,
    activeViewpointId: null,
    routeActive: false,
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
    visibleElements: 0,
    culledElements: 0,
    nearFireZone: false,
    nearAidZone: false,
    nearWildlife: false,
    nearViewpoint: false,
    nearPoiOrNpc: false,
    selectedZoneId: null,
    basePhysics5D: {
      enabled: true,
      gravityScale: 1.0,
      ambientTempKelvin: 294,
      fifthDimCoupling: 0.65,
      waveFrequency: 1.25,
    },
    physicsMetrics: {
      gravityMps2: 9.81,
      temperatureK: 294,
      airDensityKgM3: 1.201,
      entropyIndex: 0.42,
      thermalUpdraftMps: 0.35,
      waveEnergyDensity: 0.48,
    },
  };
  private brainOutput: BrainDirectiveOutput = {
    sseBudgetPx: 15,
    cullingDistanceScale: 1,
    weatherEffectDensity: 1,
    distantNpcUpdateScale: 1,
    navStabilizationFactor: 0,
    cameraAnticipationWeight: 0,
    weatherIntensity: 0,
    weatherLightBoost: 0,
    radarHighlightBoost: 0,
    aqiHazeFactor: 0,
    cityEmissiveScale: 1,
    fogClarityScale: 1,
    effectiveWaveFrequency: 1.25,
    effectiveFifthDimCoupling: 0.65,
    layerPatch: null,
    autoOpticalFilter: null,
    shouldTriggerPulse5D: false,
    state: {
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
  };

  // Playable actors
  private pilotRig!: PilotAircraftRig;
  private cockpitRig!: PilotCockpitRig;
  private pilotPos = new THREE.Vector3(0, 96, 260);
  private pilotYaw = Math.PI;
  private pilotPitch = 0;
  private pilotRoll = 0;
  private pilotYawVel = 0;
  private pilotPitchVel = 0;
  private pilotSpeed = 54;
  private cockpitView = false;
  private cockpitBlend = 0;
  private leftTrailPoints: THREE.Vector3[] = [];
  private rightTrailPoints: THREE.Vector3[] = [];
  private leftTrailLine!: THREE.Line;
  private rightTrailLine!: THREE.Line;

  private pedestrianRig!: PedestrianRig;
  private bicycleRig!: { group: THREE.Group; frontWheel: THREE.Group; rearWheel: THREE.Group };
  private carRig!: PlayerCarRig;
  private boatRig!: PlayerBoatRig;
  private pedShadow!: THREE.Mesh;
  private pedPos = new THREE.Vector3(0, 0.19, 18);
  private pedVelX = 0;
  private pedVelY = 0;
  private pedVelZ = 0;
  private pedMoveSpeed = 0;
  private pedYaw = Math.PI;
  private pedStridePhase = 0;
  private pedLandingSquash = 0;
  private bikeLean = 0;
  private bikeSteer = 0;
  private cityVehicle: CityVehicleMode = 'FOOT';
  private ridingBicycle = false;

  private carPos = new THREE.Vector3(3.5, 0.02, 52);
  private carYaw = Math.PI;
  private carSpeed = 0;
  private carSteer = 0;
  private carPitch = 0;
  private carRoll = 0;
  private carWheelSpin = 0;
  private carLightsOverride: boolean | null = null;

  private boatPos = new THREE.Vector3(0, -0.24, 385);
  private boatYaw = Math.PI / 2;
  private boatSpeed = 0;
  private boatRudder = 0;
  private boatRoll = 0;
  private boatPitch = 0;

  private currentNightFactor = 0;
  private camTransitionRemaining = 0;
  private userOrbitDragging = false;
  private virtualKeys = new Set<string>();

  // State
  private mode: GameMode = 'ORBITAL';
  private scaleView: 'GLOBE' | 'CITY' = 'GLOBE';
  private activeCity: CityId = 'madrid';
  private loadedCityId: CityId | null = null;
  private mapStyle: MapStyleMode = 'SAT_RELIEF';
  private weather: WeatherMode = 'CLEAR';
  private baseSolarHourUtc = 14.5;
  private solarHourUtc = 14.5;
  private timelineOffsetHours = 0;
  private autoSolarCycle = false;
  private timelinePlaying = false;
  private timelineSpeed = 1;
  private airQualityLevel: AirQualityLevel = 'GOOD';
  private opticalFilter: OpticalFilterMode = 'NORMAL';
  private nearbyRadiusKm: NearbyRadiusKm = 250;
  private selectedZoneId: HazardZoneId | null = null;
  private activeReconstruction: EventReconstructionStep | null = null;
  private searchStatusLabel: string | null = null;
  private activeDataPackId: string | null = null;
  private passiveSightTimer = 0;
  private cameraTiltHigh = false;
  private radioEnabled = false;
  private orbitalTrack: OrbitalTrackId = 'free';
  private localCacheActive = false;
  private zonePolygonStyle: PolygonOverlayStyle = 'TINT';
  private cockpitWxStatus = 'Despejado · Cabina limpia';
  private layers: WorldLayersConfig = {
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
  };
  private photoCamera: PhotoCameraState = {
    active: false,
    zoomFov: 28,
    targetedSpecies: null,
    targetDistanceMeters: null,
  };
  private discoveredSpeciesIds = new Set<string>();

  // Globe camera fly animation & street-level inspection glide
  private isGlobeFlying = false;
  private globeFlyTargetPos = new THREE.Vector3();
  private inspectedPoi: StreetPointOfInterest | null = null;
  private isStreetInspecting = false;
  private streetInspectCamPos = new THREE.Vector3();
  private streetInspectLookAt = new THREE.Vector3();

  // Input
  private keys = new Set<string>();
  private raycaster = new THREE.Raycaster();
  private pointerDownPos = { x: 0, y: 0 };

  // Loop & lifecycle
  private resizeObserver: ResizeObserver | null = null;
  private frameId = 0;
  private isDisposed = false;
  private isContextLost = false;
  private elapsed = 0;
  private lastTickMs = 0;
  private snapshotTimer = 0.25;

  private onKeyDownBound = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
      return;
    }
    this.keys.add(e.code);
    if (!e.repeat) {
      if (e.code === 'KeyG') {
        this.triggerWavePulse5D();
      } else if (e.code === 'KeyB' && this.scaleView === 'CITY') {
        this.toggleBicycle();
      } else if (e.code === 'KeyV' && this.scaleView === 'CITY') {
        this.cycleCityVehicle();
      } else if (e.code === 'KeyL' && this.mode === 'PEDESTRIAN' && this.cityVehicle === 'CAR') {
        this.toggleCarLights();
      } else if (e.code === 'KeyK' && this.mode === 'PILOT') {
        this.toggleCockpitView();
      } else if (e.code === 'KeyF' && this.mode === 'PILOT') {
        this.scoopOrDropWater();
      } else if (e.code === 'KeyC' && this.scaleView === 'CITY') {
        this.togglePhotoCamera();
      } else if ((e.code === 'Enter' || e.code === 'KeyP') && this.photoCamera.active) {
        this.captureWildlifePhoto();
      } else if (e.code === 'KeyM') {
        this.cycleCinematicPreset();
      }
    }
  };

  private onKeyUpBound = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onWindowBlurBound = () => {
    this.keys.clear();
    this.virtualKeys.clear();
  };

  private onVisibilityChangeBound = () => {
    if (!document.hidden) {
      this.lastTickMs = performance.now();
      this.frameTimeSmoother?.reset(this.isSoftwareGl ? 95 : 16.67);
      this.inputSmoother.solarHour.reset(this.solarHourUtc);
      this.lodStreaming.reset();
      this.hasPrevOrbitalCamPos = false;
    }
  };

  private onPointerDownBound = (e: PointerEvent) => {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  };

  private onPointerUpBound = (e: PointerEvent) => {
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (moved > 6) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    _pointerNdc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(_pointerNdc, this.camera);

    if (this.scaleView === 'CITY' && this.annotationsLayer.getToolMode() !== 'NONE') {
      if (this.raycaster.ray.intersectPlane(_groundPlane, _vecA)) {
        _vecA.x = THREE.MathUtils.clamp(_vecA.x, -450, 450);
        _vecA.z = THREE.MathUtils.clamp(_vecA.z, -450, 450);
        this.annotationsLayer.addTerrainClick(_vecA, this.activeCity);
        this.emitSnapshot();
      }
      return;
    }

    if (this.scaleView === 'CITY' && this.mode === 'ORBITAL') {
      const clickedVpId = this.cityMobility?.pickViewpoint(this.raycaster);
      if (clickedVpId) {
        this.inspectViewpoint(clickedVpId);
      }
      return;
    }

    if (this.scaleView !== 'GLOBE' || this.mode !== 'ORBITAL') return;

    const hitTargets = this.cityBeacons.map((b) => b.hitMesh);
    const hits = this.raycaster.intersectObjects(hitTargets, false);
    if (hits.length > 0) {
      const cityId = hits[0].object.userData.cityId as CityId | undefined;
      if (cityId) {
        this.callbacks.onCitySelectedFromGlobe?.(cityId);
        this.selectCity(cityId, true);
      }
    }
  };

  private onControlsStartBound = () => {
    this.isGlobeFlying = false;
    this.isStreetInspecting = false;
    this.camTransitionRemaining = 0;
    this.userOrbitDragging = true;
  };

  private onControlsEndBound = () => {
    this.userOrbitDragging = false;
  };

  private onContextLostBound = (e: Event) => {
    e.preventDefault();
    this.isContextLost = true;
    this.stopLoop();
    this.callbacks.onContextLost?.();
  };

  private onContextRestoredBound = () => {
    this.isContextLost = false;
    this.callbacks.onContextRestored?.();
    this.startLoop();
  };

  constructor(container: HTMLElement, callbacks: TerraVivaCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    try {
      this.init();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo inicializar el motor WebGL.';
      this.callbacks.onInitError?.(msg);
    }
  }

  private init(): void {
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);

    this.scene = new THREE.Scene();
    this.scene.background = _spaceBg.clone();

    this.camera = new THREE.PerspectiveCamera(45, w / h, 0.25, 4200);
    // Start overlooking Europe / Americas sunlit Earth
    latLonToVector3(28, -22, 235, this.camera.position);

    this.frameTimeSmoother = new FrameTimeSmoother({
      targetFrameMs: this.isSoftwareGl ? 95 : 16.67,
    });
    this.adaptivePerf = this.frameTimeSmoother.getSnapshot();
    this.inputSmoother.solarHour.reset(this.solarHourUtc);
    this.inputSmoother.fov.reset(45);

    this.baseMaxPixelRatio = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    this.lastAppliedPixelRatio = this.baseMaxPixelRatio;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(this.lastAppliedPixelRatio);
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.88;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.addEventListener('webglcontextlost', this.onContextLostBound);
    canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound);
    canvas.addEventListener('pointerdown', this.onPointerDownBound);
    canvas.addEventListener('pointerup', this.onPointerUpBound);
    this.container.appendChild(canvas);

    // Studio & Sky PMREM Environment + adaptive live CubeCamera reflections (disabled on software GL)
    this.envPmremGen = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTarget = this.envPmremGen.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = 0.24;
    roomEnv.dispose();
    if (!this.isSoftwareGl) {
      this.cubeRenderTarget = new THREE.WebGLCubeRenderTarget(128, {
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
      });
      this.cubeCamera = new THREE.CubeCamera(0.8, 3200, this.cubeRenderTarget);
      this.scene.add(this.cubeCamera);
    } else {
      this.envPmremGen.dispose();
      this.envPmremGen = null;
    }

    // Calibrated 3-Point Astronomical Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(0xcbe2ff, 0x1b2436, 0.26);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 1.48);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 520;
    this.sunLight.shadow.camera.left = -165;
    this.sunLight.shadow.camera.right = 165;
    this.sunLight.shadow.camera.top = 165;
    this.sunLight.shadow.camera.bottom = -165;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x5ea3ff, 0.18);
    this.rimLight.position.set(-150, 90, -140);
    this.scene.add(this.rimLight);

    // Build Orbital Planet & Local Rig (city geometry streams dynamically on demand when descending)
    this.buildOrbitalWorld();
    this.buildLocalRig();

    // OrbitControls
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 1.05;
    this.controls.minDistance = 104;
    this.controls.maxDistance = 380;
    this.controls.target.set(0, 0, 0);
    this.controls.update();
    this.controls.addEventListener('start', this.onControlsStartBound);
    this.controls.addEventListener('end', this.onControlsEndBound);

    // Input & Resize
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onWindowBlurBound);
    document.addEventListener('visibilitychange', this.onVisibilityChangeBound);

    this.resizeObserver = new ResizeObserver((entries) => {
      if (this.isDisposed) return;
      const entry = entries[0];
      if (!entry) return;
      const nw = Math.max(Math.floor(entry.contentRect.width), 1);
      const nh = Math.max(Math.floor(entry.contentRect.height), 1);
      this.camera.aspect = nw / nh;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(nw, nh);
      if (this.composer) {
        this.composer.setSize(nw, nh);
      }
      if (this.gtaoPass) {
        this.gtaoPass.setSize(nw, nh);
      }
      if (this.bloomPass) {
        this.bloomPass.resolution.set(nw, nh);
      }
      if (this.opticalPass) {
        (this.opticalPass.uniforms.uResolution.value as THREE.Vector2).set(nw, nh);
      }
    });
    this.resizeObserver.observe(this.container);

    this.applyScaleVisibility();
    this.updateSolarLighting(0);

    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      this.gtaoPass = new GTAOPass(this.scene, this.camera, w, h);
      this.gtaoPass.output = GTAOPass.OUTPUT.Default;
      this.gtaoPass.blendIntensity = 0.56;
      this.gtaoPass.updateGtaoMaterial({
        radius: 1.4,
        distanceExponent: 1.6,
        thickness: 1.15,
        distanceFallOff: 1.0,
        scale: 1.0,
        samples: 12,
      });
      this.gtaoPass.updatePdMaterial({
        lumaPhi: 8.5,
        depthPhi: 2.0,
        normalPhi: 3.0,
        radius: 3.5,
        radiusExponent: 1.0,
        rings: 2,
        samples: 8,
      });
      // Prevent translucent 5D shells, sky dome, and cloud volumes from polluting GTAO's G-Buffer depth/normal pass
      const rawGtaoRender = this.gtaoPass.render.bind(this.gtaoPass);
      this.gtaoPass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
        const prev5dVis = this.physics5D.localGroup.visible;
        const prevSkyVis = this.atmosphere4D.skyMesh.visible;
        const prevWxVis = this.weatherSystem.group.visible;
        this.physics5D.localGroup.visible = false;
        this.atmosphere4D.skyMesh.visible = false;
        this.weatherSystem.group.visible = false;
        try {
          rawGtaoRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
        } finally {
          this.physics5D.localGroup.visible = prev5dVis;
          this.atmosphere4D.skyMesh.visible = prevSkyVis;
          this.weatherSystem.group.visible = prevWxVis;
        }
      };
      this.composer.addPass(this.gtaoPass);

      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.14, 0.42, 0.94);
      this.composer.addPass(this.bloomPass);
      this.opticalPass = new ShaderPass(OpticalFilterShader);
      (this.opticalPass.uniforms.uResolution.value as THREE.Vector2).set(w, h);
      this.composer.addPass(this.opticalPass);
      this.composer.addPass(new OutputPass());
      this.renderer.compile(this.scene, this.camera);
    }

    // Hydrate shareable scene URL parameter or LocalWorldCache resilient offline fallback
    let hydratedFromUrl = false;
    try {
      const param = new URLSearchParams(window.location.search).get('scene');
      if (param) {
        hydratedFromUrl = this.applySceneShareCode(param);
      }
    } catch {
      // ignore invalid URL params
    }

    if (!hydratedFromUrl) {
      const cached = loadCachedWorldState();
      if (cached) {
        if (cached.customGeo) {
          resolveOrCreateGeoCity(cached.customGeo.lat, cached.customGeo.lon, cached.customGeo.label);
        }
        this.activeCity = getCityDefinition(cached.activeCity).id;
        this.weather = cached.weather;
        this.baseSolarHourUtc = cached.solarHourUtc;
        this.solarHourUtc = cached.solarHourUtc;
        this.layers = { ...this.layers, ...cached.layers };
        this.spaceLayers.applyLayers(this.layers);
        this.setMapStyle(cached.mapStyle);
        this.radioService.tuneToCity(this.activeCity);
        this.localCacheActive = true;
      } else {
        this.persistLocalWorldCache();
      }
    }

    this.lastTickMs = performance.now();
    this.emitSnapshot();
    this.startLoop();
  }

  private persistLocalWorldCache(): void {
    const city = getCityDefinition(this.activeCity);
    const saved = saveCachedWorldState({
      activeCity: this.activeCity,
      customGeo: city.isDynamicGeo ? { lat: city.lat, lon: city.lon, label: city.name } : undefined,
      mapStyle: this.mapStyle,
      weather: this.weather,
      solarHourUtc: this.solarHourUtc,
      layers: { ...this.layers },
    });
    if (saved) {
      this.localCacheActive = true;
    }
  }

  private buildOrbitalWorld(): void {
    this.scene.add(this.globeGroup);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.earthTextures = createEarthTextures(maxAniso);

    // 1. Earth Sphere with Procedural PBR + Relief + Animated Ocean Waves + Terminator City Lights
    const earthGeo = new THREE.SphereGeometry(PLANET_RADIUS, 128, 96);
    const earthMat = new THREE.MeshStandardMaterial({
      map: this.earthTextures.albedoMap,
      roughnessMap: this.earthTextures.roughnessMap,
      roughness: 0.92,
      metalness: 0.08,
      normalMap: this.earthTextures.normalMap,
      normalScale: new THREE.Vector2(1.45, 1.45),
      displacementMap: this.earthTextures.displacementMap,
      displacementScale: 1.9,
    });

    earthMat.onBeforeCompile = (shader) => {
      shader.uniforms.uNightMap = { value: this.earthTextures!.nightMap };
      shader.uniforms.uSunDir = this.sunUniform;
      shader.uniforms.uOceanTime = this.oceanTimeUniform;

      shader.vertexShader =
        `varying vec3 vEarthWorldNormal;\nvarying vec2 vEarthUv;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vEarthUv = uv;
           vEarthWorldNormal = normalize(mat3(modelMatrix) * normal);`
        );

      shader.fragmentShader =
        `uniform sampler2D uNightMap;\nuniform vec3 uSunDir;\nuniform float uOceanTime;\nvarying vec3 vEarthWorldNormal;\nvarying vec2 vEarthUv;\n` +
        shader.fragmentShader
          .replace(
            '#include <normal_fragment_maps>',
            `#include <normal_fragment_maps>
             float oceanMask = smoothstep(0.45, 0.25, roughnessFactor);
             float waveX = sin(vEarthUv.x * 420.0 + uOceanTime * 1.8) * cos(vEarthUv.y * 210.0 - uOceanTime * 1.1);
             float waveY = cos(vEarthUv.x * 360.0 - uOceanTime * 1.4) * sin(vEarthUv.y * 260.0 + uOceanTime * 1.6);
             normal = normalize(normal + vec3(waveX, waveY, 0.0) * oceanMask * 0.065);`
          )
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             float sunDot = dot(normalize(vEarthWorldNormal), normalize(uSunDir));
             float nightMask = smoothstep(0.14, -0.22, sunDot);
             vec3 cityLights = texture2D(uNightMap, vEarthUv).rgb;
             totalEmissiveRadiance += cityLights * nightMask * 1.95;`
          );
    };

    this.earthMesh = new THREE.Mesh(earthGeo, earthMat);
    this.earthMesh.receiveShadow = false;
    this.globeGroup.add(this.earthMesh);

    // 2. Dual-Layer Parallax Volumetric Cloud Shells (night terminator attenuation so no pale rings on dark limb)
    const cloudGeo = new THREE.SphereGeometry(PLANET_RADIUS + 2.3, 72, 48);
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xdbe4f0,
      map: this.earthTextures.cloudMap,
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
      roughness: 0.98,
    });
    cloudMat.onBeforeCompile = (shader) => {
      shader.uniforms.uSunDir = this.sunUniform;
      shader.vertexShader =
        `varying vec3 vCloudNormalW;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\n vCloudNormalW = normalize(mat3(modelMatrix) * normal);`
        );
      shader.fragmentShader =
        `uniform vec3 uSunDir;\nvarying vec3 vCloudNormalW;\n` +
        shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          `float cSun = dot(normalize(vCloudNormalW), normalize(uSunDir));\nfloat cDay = smoothstep(-0.32, 0.35, cSun);\ngl_FragColor.rgb *= mix(0.24, 1.0, cDay);\ngl_FragColor.a *= mix(0.32, 1.0, cDay);\n#include <dithering_fragment>`
        );
    };
    this.cloudShell = new THREE.Mesh(cloudGeo, cloudMat);
    this.globeGroup.add(this.cloudShell);

    const cloudOuterGeo = new THREE.SphereGeometry(PLANET_RADIUS + 3.0, 64, 42);
    const cloudOuterMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      map: this.earthTextures.cloudMap,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      roughness: 0.99,
    });
    this.cloudShellOuter = new THREE.Mesh(cloudOuterGeo, cloudOuterMat);
    this.cloudShellOuter.rotation.y = Math.PI * 0.62;
    this.cloudShellOuter.rotation.z = 0.14;
    this.globeGroup.add(this.cloudShellOuter);

    // 3. Softened Fresnel Atmospheric Halo (no hard band on night side)
    const atmoGeo = new THREE.SphereGeometry(PLANET_RADIUS + 5.6, 64, 42);
    const atmoMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: this.atmoSunUniform,
      },
      vertexShader: `
        varying vec3 vNormalWorld;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormalWorld = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        varying vec3 vNormalWorld;
        varying vec3 vWorldPos;
        void main() {
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fres = clamp(0.65 - dot(viewDir, vNormalWorld), 0.0, 1.0);
          float rim = smoothstep(0.0, 0.36, fres) * pow(fres, 3.2);
          float sunAlign = dot(normalize(vNormalWorld), normalize(uSunDir));
          float dayWeight = smoothstep(-0.32, 0.45, sunAlign);
          float terminator = exp(-pow((sunAlign + 0.04) * 4.4, 2.0));
          vec3 dayBlue = vec3(0.24, 0.56, 0.92);
          vec3 sunsetGold = vec3(0.88, 0.48, 0.22);
          vec3 col = mix(dayBlue * 0.045, dayBlue, dayWeight) + sunsetGold * terminator * 0.32;
          gl_FragColor = vec4(col, rim * (0.07 + dayWeight * 0.42));
        }
      `,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.atmosphereMesh = new THREE.Mesh(atmoGeo, atmoMat);
    this.globeGroup.add(this.atmosphereMesh);

    // 4. Deep Space Starfield
    const starCount = 1800;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 680 + Math.random() * 250;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xe2e8f0,
      size: 1.65,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.78,
    });
    this.starPoints = new THREE.Points(starGeo, starMat);
    this.globeGroup.add(this.starPoints);

    // 5. Interactive 3D City Beacons on Globe (All Global Catalog Cities)
    const hitGeo = new THREE.SphereGeometry(2.6, 8, 8);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const pinGeo = new THREE.CylinderGeometry(0.13, 0.32, 3.3, 8);
    pinGeo.translate(0, 1.65, 0);
    const ringGeo = new THREE.RingGeometry(0.85, 1.25, 20);

    const featuredPinMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.4,
    });
    const regionalPinMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.9,
    });
    const featuredRingMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const regionalRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.58,
    });

    for (const city of CITY_LIST) {
      const anchor = new THREE.Group();
      const surfacePos = latLonToVector3(city.lat, city.lon, PLANET_RADIUS + 0.15);
      anchor.position.copy(surfacePos);
      anchor.quaternion.setFromUnitVectors(_vecA.set(0, 1, 0), surfacePos.clone().normalize());

      const pin = new THREE.Mesh(pinGeo, city.featured ? featuredPinMat : regionalPinMat);
      anchor.add(pin);

      const ring = new THREE.Mesh(ringGeo, city.featured ? featuredRingMat : regionalRingMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.25;
      anchor.add(ring);

      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.y = 1.4;
      hitMesh.userData.cityId = city.id;
      anchor.add(hitMesh);

      this.globeGroup.add(anchor);
      this.cityBeacons.push({
        cityId: city.id,
        anchor,
        hitMesh,
        ring,
        surfacePos: surfacePos.clone(),
      });
    }

    // Dynamic Globe Search Beacon (highlights searched coordinates or landmarks)
    this.searchGlobeBeacon = new THREE.Group();
    const sbPin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.45, 5.2, 10),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 1.0 })
    );
    sbPin.position.y = 2.6;
    const sbRing = new THREE.Mesh(
      new THREE.RingGeometry(1.4, 2.1, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide })
    );
    sbRing.position.y = 0.3;
    this.searchGlobeBeacon.add(sbPin, sbRing);
    this.searchGlobeBeacon.visible = false;
    this.globeGroup.add(this.searchGlobeBeacon);

    // 6. Orbital Great-Circle Commercial Flights Across All 5 Continents
    const flightCorridors: Array<[CityId, CityId]> = [
      ['madrid', 'new_york'],
      ['new_york', 'tokyo'],
      ['madrid', 'santo_domingo'],
      ['santo_domingo', 'bogota'],
      ['paris', 'dubai'],
      ['dubai', 'singapore'],
      ['singapore', 'tokyo'],
      ['london', 'lagos'],
      ['cairo', 'nairobi'],
      ['sao_paulo', 'buenos_aires'],
      ['los_angeles', 'sydney'],
      ['sydney', 'auckland'],
    ];

    flightCorridors.forEach(([fromId, toId], idx) => {
      const a = getCityDefinition(fromId);
      const b = getCityDefinition(toId);
      const plane = idx % 2 === 1 ? createExecutiveJet(0.62) : createCommercialAirliner(0.65);
      this.globeGroup.add(plane);
      this.orbitalFlights.push({
        mesh: plane,
        startLat: a.lat,
        startLon: a.lon,
        endLat: b.lat,
        endLon: b.lon,
        t: (idx * 0.13) % 1,
        speed: idx % 2 === 1 ? 0.031 : 0.022 + (idx % 4) * 0.003,
        altitude: PLANET_RADIUS + 3.4 + (idx % 3) * 0.65,
      });
    });

    // 7. Orbital Ocean Vessels along Global Shipping Lanes (Atlantic, Pacific, Indian)
    const seaRoutes = [
      { startLat: 36, startLon: -10, endLat: 24, endLon: -62 },
      { startLat: 38, startLon: -68, endLat: 49, endLon: -8 },
      { startLat: 32, startLon: 142, endLat: 22, endLon: -158 },
      { startLat: 16, startLon: -66, endLat: 10, endLon: -78 },
      { startLat: -33, startLon: 153, endLat: -36, endLon: 174 },
      { startLat: 18, startLon: 71, endLat: 1, endLon: 103 },
    ];
    seaRoutes.forEach((r, idx) => {
      const ship = idx % 2 === 1 ? createCruiseShip(0.58) : createOceanVessel(0.55, maxAniso);
      this.globeGroup.add(ship);
      this.orbitalVessels.push({
        mesh: ship,
        ...r,
        t: (idx * 0.19) % 1,
        speed: 0.011 + (idx % 3) * 0.002,
        altitude: PLANET_RADIUS + 0.32,
      });
    });

    // 8. Orbital 5D Gravitational & Thermodynamic Field Layer + Satellites, Launches & Submarine Cables
    this.globeGroup.add(this.physics5D.orbitalGroup);
    this.spaceLayers.applyLayers(this.layers);
    this.globeGroup.add(this.spaceLayers.root);
  }

  private buildLocalRig(): void {
    this.scene.add(this.localGroup);

    // Weather, Physical 4D Sky & 5D Wave/Thermodynamics systems + 3D World Annotations
    this.localGroup.add(this.atmosphere4D.skyMesh);
    this.weatherSystem = new WeatherSystem();
    this.localGroup.add(this.weatherSystem.group);
    this.localGroup.add(this.physics5D.localGroup);
    this.localGroup.add(this.annotationsLayer.root);

    // Pilot Aircraft & 3D Cockpit Interior Rig
    this.pilotRig = createPilotAircraft();
    this.pilotRig.group.visible = false;
    this.localGroup.add(this.pilotRig.group);

    this.cockpitRig = createPilotCockpitRig();
    this.cockpitRig.group.visible = false;
    this.localGroup.add(this.cockpitRig.group);

    // Wingtip contrail ribbons
    const trailMat = new THREE.LineBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.55,
    });
    const leftGeo = new THREE.BufferGeometry();
    leftGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(36 * 3), 3));
    leftGeo.setDrawRange(0, 0);
    const rightGeo = new THREE.BufferGeometry();
    rightGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(36 * 3), 3));
    rightGeo.setDrawRange(0, 0);
    this.leftTrailLine = new THREE.Line(leftGeo, trailMat);
    this.rightTrailLine = new THREE.Line(rightGeo, trailMat);
    this.leftTrailLine.frustumCulled = false;
    this.rightTrailLine.frustumCulled = false;
    this.localGroup.add(this.leftTrailLine, this.rightTrailLine);

    // Pedestrian Traveler + Rideable Bikeshare Bicycle + Playable Car + Playable Boat + Contact Shadow
    this.pedestrianRig = createPedestrianCharacter(this.renderer.capabilities.getMaxAnisotropy());
    this.pedestrianRig.group.visible = false;
    this.bicycleRig = createBikeshareBicycle(0x0284c7);
    this.bicycleRig.group.visible = false;
    this.pedestrianRig.group.add(this.bicycleRig.group);
    this.localGroup.add(this.pedestrianRig.group);

    this.carRig = createPlayerCarRig(0x0284c7);
    this.carRig.group.visible = false;
    this.localGroup.add(this.carRig.group);

    this.boatRig = createPlayerBoatRig();
    this.boatRig.group.visible = false;
    this.localGroup.add(this.boatRig.group);

    const shadowGeo = new THREE.CircleGeometry(0.45, 16);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    this.pedShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.pedShadow.position.y = 0.09;
    this.pedShadow.visible = false;
    this.localGroup.add(this.pedShadow);
  }

  private unloadCityWorld(): void {
    if (this.currentCityWorld) {
      this.localGroup.remove(this.currentCityWorld.root);
      this.currentCityWorld.dispose();
      this.currentCityWorld = null;
    }
    if (this.streetDetailLayer) {
      this.localGroup.remove(this.streetDetailLayer.root);
      this.streetDetailLayer.dispose();
      this.streetDetailLayer = null;
    }
    if (this.npcCrowd) {
      this.localGroup.remove(this.npcCrowd.root);
      this.npcCrowd.dispose();
      this.npcCrowd = null;
    }
    if (this.cityEvents) {
      this.localGroup.remove(this.cityEvents.root);
      this.cityEvents.dispose();
      this.cityEvents = null;
    }
    if (this.cityMobility) {
      this.localGroup.remove(this.cityMobility.root);
      this.cityMobility.dispose();
      this.cityMobility = null;
    }
    this.loadedCityId = null;
    this.inspectedPoi = null;
    this.isStreetInspecting = false;
  }

  private ensureCityWorldLoaded(): void {
    if (this.loadedCityId === this.activeCity && this.currentCityWorld) {
      return;
    }
    this.loadCityWorld(this.activeCity);
  }

  private loadCityWorld(cityId: CityId): void {
    this.unloadCityWorld();

    const city = getCityDefinition(cityId);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.currentCityWorld = buildCityWorld(city, this.isSoftwareGl, maxAniso, this.atmosphere4D.heightFogUniforms);
    this.currentCityWorld.setMapStyle(this.mapStyle);
    this.localGroup.add(this.currentCityWorld.root);

    this.streetDetailLayer = new StreetLevelDetailLayer(
      city,
      this.currentCityWorld.footprints,
      this.currentCityWorld.sidewalkBlocks,
      this.isSoftwareGl,
      maxAniso
    );
    this.localGroup.add(this.streetDetailLayer.root);

    this.npcCrowd = new CityNpcCrowd(city, maxAniso);
    this.localGroup.add(this.npcCrowd.root);

    this.cityEvents = new WorldEventsAndWildlife(city, this.isSoftwareGl);
    this.cityEvents.applyLayers(this.layers);
    this.cityEvents.setOpticalMode(this.opticalFilter);
    this.cityEvents.setZonePolygonStyle(this.zonePolygonStyle);
    this.localGroup.add(this.cityEvents.root);

    this.cityMobility = new CityMobilityAndViewpoints(city, this.isSoftwareGl);
    this.cityMobility.setAirQuality(this.airQualityLevel);
    this.cityMobility.applyLayers(this.layers);
    this.localGroup.add(this.cityMobility.root);
    this.annotationsLayer.setActiveCity(cityId);
    this.loadedCityId = cityId;

    this.inspectedPoi = null;
    this.isStreetInspecting = false;

    // Reset player spawn positions cleanly in civic plaza, road, harbor & sky
    this.pedPos.set(0, 0.19, 18);
    this.pedVelX = 0;
    this.pedVelY = 0;
    this.pedVelZ = 0;
    this.pedMoveSpeed = 0;
    this.pedYaw = Math.PI;
    this.bikeLean = 0;
    this.bikeSteer = 0;
    this.cityVehicle = 'FOOT';
    this.ridingBicycle = false;
    this.bicycleRig.group.visible = false;

    this.carPos.set(3.5, 0.02, 52);
    this.carYaw = Math.PI;
    this.carSpeed = 0;
    this.carSteer = 0;
    this.carPitch = 0;
    this.carRoll = 0;

    this.spawnBoatInWater(city);

    this.pilotPos.set(0, 96, 260);
    this.pilotSpeed = 54;
    this.pilotYaw = Math.PI;
    this.pilotPitch = 0;
    this.pilotRoll = 0;
    this.pilotYawVel = 0;
    this.pilotPitchVel = 0;
    this.leftTrailPoints.length = 0;
    this.rightTrailPoints.length = 0;
    this.inputSmoother.resetPose(0, 1.65, 18, Math.PI, 0.3, 45, 0);
  }

  private spawnBoatInWater(city: CityDefinition): void {
    if (city.hasCoastline) {
      if (city.coastSide === 'south') {
        this.boatPos.set(0, -0.24, 355);
        this.boatYaw = Math.PI / 2;
      } else if (city.coastSide === 'east') {
        this.boatPos.set(355, -0.24, 0);
        this.boatYaw = 0;
      } else {
        this.boatPos.set(-355, -0.24, 0);
        this.boatYaw = 0;
      }
    } else {
      // Inland river channel along south boulevard
      this.boatPos.set(0, -0.22, 385);
      this.boatYaw = Math.PI / 2;
    }
    this.boatSpeed = 0;
    this.boatRudder = 0;
    this.boatRoll = 0;
    this.boatPitch = 0;
  }

  public selectCity(cityId: CityId, diveIntoStreet = false): void {
    const changed = this.activeCity !== cityId;
    this.activeCity = cityId;
    if (changed) {
      this.activeDataPackId = null;
    }
    this.orbitalTrack = 'free';

    this.radioService.tuneToCity(cityId);
    this.radioService.updateContext(this.activeCity, this.weather, this.mode);
    this.persistLocalWorldCache();

    if (diveIntoStreet || this.scaleView === 'CITY') {
      this.ensureCityWorldLoaded();
      this.enterCityView();
    } else {
      if (changed && this.loadedCityId && this.loadedCityId !== cityId) {
        this.unloadCityWorld();
      }
      // Smoothly fly orbital camera to face the chosen city
      const city = getCityDefinition(cityId);
      latLonToVector3(city.lat, city.lon, 165, this.globeFlyTargetPos);
      this.isGlobeFlying = true;
    }
    this.emitSnapshot();
  }

  public exploreGeoCoordinates(lat: number, lon: number, customLabel?: string, diveIntoStreet = true): void {
    const geoCity = resolveOrCreateGeoCity(lat, lon, customLabel);
    this.searchGlobeBeacon.visible = !diveIntoStreet;
    this.searchStatusLabel = `${geoCity.name} (${geoCity.country})`;
    this.selectCity(geoCity.id, diveIntoStreet);
  }

  public setVirtualInput(code: string, active: boolean): void {
    if (active) {
      this.virtualKeys.add(code);
    } else {
      this.virtualKeys.delete(code);
    }
  }

  private isInputActive(code: string): boolean {
    return this.keys.has(code) || this.virtualKeys.has(code);
  }

  public setMode(newMode: GameMode): void {
    this.centralBrain.registerUserOverride('mode');
    const prevMode = this.mode;
    const prevScale = this.scaleView;
    this.mode = newMode;
    this.isGlobeFlying = false;
    this.isStreetInspecting = false;
    this.inspectedPoi = null;
    this.streetDetailLayer?.setInspectedPoi(null);

    if (newMode === 'ORBITAL') {
      this.scaleView = 'GLOBE';
      this.cockpitView = false;
      this.cockpitBlend = 0;
      this.controls.enabled = !this.cinematicDirector.isActive();
      this.controls.minDistance = 104;
      this.controls.maxDistance = 380;
      this.controls.maxPolarAngle = Math.PI;
      this.controls.target.set(0, 0, 0);
      const city = getCityDefinition(this.activeCity);
      latLonToVector3(city.lat, city.lon, 215, this.globeFlyTargetPos);
      this.isGlobeFlying = true;
    } else if (newMode === 'PILOT') {
      this.scaleView = 'CITY';
      this.ensureCityWorldLoaded();
      this.controls.enabled = false;
      if (prevMode !== 'PILOT' || prevScale !== 'CITY') {
        this.pilotPos.set(0, 96, 260);
        this.pilotSpeed = 54;
        this.pilotYaw = Math.PI;
        this.pilotPitch = 0;
        this.pilotRoll = 0;
        this.pilotYawVel = 0;
        this.pilotPitchVel = 0;
        this.leftTrailPoints.length = 0;
        this.rightTrailPoints.length = 0;
        this.camTransitionRemaining = 0.85;
        this.inputSmoother.resetPose(0, 96, 260, Math.PI, 0, this.cockpitView ? 58 : 48, 54 * 3.6);
      }
    } else if (newMode === 'PEDESTRIAN') {
      this.scaleView = 'CITY';
      this.ensureCityWorldLoaded();
      this.controls.enabled = !this.cinematicDirector.isActive();
      this.configureSurfaceOrbitLimits();
      if (prevMode !== 'PEDESTRIAN' || prevScale !== 'CITY') {
        if (this.cityVehicle === 'BOAT') {
          this.spawnBoatInWater(getCityDefinition(this.activeCity));
          this.controls.target.set(this.boatPos.x, 1.4, this.boatPos.z);
          this.inputSmoother.resetPose(this.boatPos.x, 1.4, this.boatPos.z, this.boatYaw + Math.PI, 0.32, 45, 0);
        } else if (this.cityVehicle === 'CAR') {
          this.carPos.set(3.5, 0.02, 52);
          this.carYaw = Math.PI;
          this.carSpeed = 0;
          this.controls.target.set(this.carPos.x, 1.4, this.carPos.z);
          this.inputSmoother.resetPose(this.carPos.x, 1.4, this.carPos.z, this.carYaw + Math.PI, 0.32, 45, 0);
        } else {
          this.pedPos.set(0, 0.19, 18);
          this.pedVelX = 0;
          this.pedVelY = 0;
          this.pedVelZ = 0;
          this.pedYaw = Math.PI;
          this.controls.target.set(this.pedPos.x, this.pedPos.y + 1.5, this.pedPos.z);
          this.inputSmoother.resetPose(this.pedPos.x, this.pedPos.y + 1.5, this.pedPos.z, this.pedYaw + Math.PI, 0.32, 45, 0);
        }
        this.camTransitionRemaining = 0.75;
      }
    }

    if (newMode === 'ORBITAL') {
      this.photoCamera.active = false;
      this.photoCamera.targetedSpecies = null;
    }

    this.applyScaleVisibility();
    this.radioService.updateContext(this.activeCity, this.weather, this.mode);
    this.emitSnapshot();
  }

  private configureSurfaceOrbitLimits(): void {
    this.controls.maxPolarAngle = Math.PI * 0.47;
    if (this.cityVehicle === 'BOAT') {
      this.controls.minDistance = 7;
      this.controls.maxDistance = 42;
    } else if (this.cityVehicle === 'CAR') {
      this.controls.minDistance = 5.5;
      this.controls.maxDistance = 34;
    } else if (this.cityVehicle === 'BICYCLE') {
      this.controls.minDistance = 4;
      this.controls.maxDistance = 26;
    } else {
      this.controls.minDistance = 3.5;
      this.controls.maxDistance = 22;
    }
  }

  public selectCityVehicle(vehicle: CityVehicleMode): void {
    this.centralBrain.registerUserOverride('vehicle');
    const prevVehicle = this.cityVehicle;
    this.scaleView = 'CITY';
    this.ensureCityWorldLoaded();
    const city = getCityDefinition(this.activeCity);

    if (this.mode !== 'PEDESTRIAN') {
      this.mode = 'PEDESTRIAN';
    }
    this.cityVehicle = vehicle;
    this.ridingBicycle = vehicle === 'BICYCLE';
    this.isGlobeFlying = false;
    this.isStreetInspecting = false;
    this.controls.enabled = !this.cinematicDirector.isActive();

    if (vehicle === 'BOAT') {
      if (prevVehicle !== 'BOAT') {
        this.spawnBoatInWater(city);
      }
      this.controls.target.set(this.boatPos.x, 1.4, this.boatPos.z);
      this.inputSmoother.resetPose(this.boatPos.x, 1.4, this.boatPos.z, this.boatYaw + Math.PI, 0.32, this.camera.fov, 0);
    } else if (vehicle === 'CAR') {
      if (prevVehicle === 'FOOT' || prevVehicle === 'BICYCLE') {
        this.carPos.set(this.pedPos.x, 0.02, this.pedPos.z);
        this.carYaw = this.pedYaw;
        this.carSpeed = 0;
      } else if (prevVehicle === 'BOAT') {
        this.carPos.set(3.5, 0.02, 52);
        this.carYaw = Math.PI;
        this.carSpeed = 0;
      }
      // Keep car safely clear of buildings on mount
      const resolved = this.resolveCircleAabbCollision(this.carPos.x, this.carPos.z, 1.75);
      this.carPos.x = resolved.x;
      this.carPos.z = resolved.z;
      this.controls.target.set(this.carPos.x, 1.4, this.carPos.z);
      this.inputSmoother.resetPose(this.carPos.x, 1.4, this.carPos.z, this.carYaw + Math.PI, 0.32, this.camera.fov, 0);
    } else {
      if (prevVehicle === 'CAR') {
        this.pedPos.set(
          THREE.MathUtils.clamp(this.carPos.x + Math.cos(this.carYaw) * 2.1, -448, 448),
          this.getSurfaceGroundY(this.carPos.x, this.carPos.z),
          THREE.MathUtils.clamp(this.carPos.z - Math.sin(this.carYaw) * 2.1, -448, 448)
        );
        this.pedYaw = this.carYaw;
      } else if (prevVehicle === 'BOAT') {
        this.pedPos.set(0, 0.19, 18);
        this.pedYaw = Math.PI;
      }
      this.pedVelX = 0;
      this.pedVelY = 0;
      this.pedVelZ = 0;
      const resolved = this.resolveCircleAabbCollision(this.pedPos.x, this.pedPos.z, 0.72);
      this.pedPos.x = resolved.x;
      this.pedPos.z = resolved.z;
      this.controls.target.set(this.pedPos.x, this.pedPos.y + 1.45, this.pedPos.z);
      this.inputSmoother.resetPose(this.pedPos.x, this.pedPos.y + 1.45, this.pedPos.z, this.pedYaw + Math.PI, 0.32, this.camera.fov, 0);
    }

    this.camTransitionRemaining = 0.7;
    this.configureSurfaceOrbitLimits();
    this.applyScaleVisibility();
    this.radioService.updateContext(this.activeCity, this.weather, this.mode);
    this.emitSnapshot();
  }

  public cycleCityVehicle(): void {
    const order: CityVehicleMode[] = ['FOOT', 'BICYCLE', 'CAR', 'BOAT'];
    if (this.mode !== 'PEDESTRIAN') {
      this.selectCityVehicle('FOOT');
      return;
    }
    const idx = order.indexOf(this.cityVehicle);
    this.selectCityVehicle(order[(idx + 1) % order.length]);
  }

  public toggleCarLights(): void {
    const autoOn = this.currentNightFactor > 0.28 || this.weather !== 'CLEAR';
    const current = this.carLightsOverride ?? autoOn;
    this.carLightsOverride = !current;
    this.emitSnapshot();
  }

  public enterCityView(): void {
    this.scaleView = 'CITY';
    this.orbitalTrack = 'free';
    this.ensureCityWorldLoaded();
    if (this.mode === 'ORBITAL') {
      this.controls.enabled = !this.cinematicDirector.isActive();
      this.controls.minDistance = 12;
      this.controls.maxDistance = 880;
      this.controls.maxPolarAngle = Math.PI * 0.485;
      if (!this.isStreetInspecting && !this.cinematicDirector.isActive()) {
        this.controls.target.set(0, 14, 0);
        this.camera.position.set(185, 128, 225);
        this.controls.update();
        this.inputSmoother.resetPose(0, 14, 0, Math.atan2(185, 225), 0.44, this.camera.fov, 0);
      }
    }
    this.applyScaleVisibility();
    this.emitSnapshot();
  }

  public setCinematicPreset(preset: CinematicPresetId): void {
    const city = getCityDefinition(this.activeCity);
    this.cinematicDirector.setPreset(preset, city.name);
    this.isStreetInspecting = false;
    this.isGlobeFlying = false;
    if (preset === 'NONE') {
      this.controls.enabled = this.mode !== 'PILOT';
      if (this.scaleView === 'CITY' && this.mode === 'ORBITAL') {
        this.controls.target.set(0, 4, 0);
      } else if (this.scaleView === 'GLOBE') {
        this.controls.target.set(0, 0, 0);
      }
    } else {
      this.controls.enabled = false;
      if (preset === 'ORBITAL_EPIC' && this.scaleView !== 'GLOBE') {
        this.scaleView = 'GLOBE';
        this.applyScaleVisibility();
      } else if ((preset === 'DRONE_FOLLOW' || preset === 'DOCUMENTARY') && this.scaleView !== 'CITY') {
        this.scaleView = 'CITY';
        this.ensureCityWorldLoaded();
        this.applyScaleVisibility();
      }
    }
    this.emitSnapshot();
  }

  public cycleCinematicPreset(): void {
    const city = getCityDefinition(this.activeCity);
    const next = this.cinematicDirector.cyclePreset(city.name);
    this.setCinematicPreset(next);
  }

  public inspectStreetPoi(poiId: string): void {
    this.ensureCityWorldLoaded();
    const poi = this.streetDetailLayer?.pois.find((p) => p.id === poiId) ?? null;
    if (!poi) return;
    this.setCinematicPreset('NONE');
    if (this.mode === 'PILOT') {
      this.mode = 'ORBITAL';
    }
    this.scaleView = 'CITY';
    this.inspectedPoi = poi;
    this.streetDetailLayer?.setInspectedPoi(poi.id);

    if (this.mode === 'PEDESTRIAN') {
      this.pedPos.set(poi.x, 0.14, poi.z);
      this.pedVelY = 0;
      this.pedYaw = Math.atan2(poi.lookAtX - poi.x, poi.lookAtZ - poi.z);
      this.controls.target.set(poi.lookAtX, poi.lookAtY, poi.lookAtZ);
      this.camera.position.set(poi.x, 2.35, poi.z);
      this.controls.update();
    } else {
      computeStreetInspectionFrame(poi, this.streetInspectCamPos, this.streetInspectLookAt);
      this.isStreetInspecting = true;
      this.controls.enabled = true;
      this.controls.minDistance = 4;
      this.controls.maxDistance = 880;
      this.controls.maxPolarAngle = Math.PI * 0.49;
    }

    this.applyScaleVisibility();
    this.emitSnapshot();
  }

  public triggerNpcConversation(npcId: string): void {
    this.npcCrowd?.triggerNpcConversation(npcId, 5.5);
  }

  public applyTravelMemory(memory: TravelMemory): void {
    this.selectCity(memory.cityId, memory.mode !== 'ORBITAL' || memory.preset !== 'ORBITAL_EPIC');
    this.setWeather(memory.weather);
    this.setSolarHour(memory.solarHourUtc);
    if (memory.mode !== 'ORBITAL') {
      this.setMode(memory.mode);
    }
    this.setCinematicPreset(memory.preset);
  }

  public setWeather(weather: WeatherMode): void {
    this.centralBrain.registerUserOverride('weather');
    this.weather = weather;
    this.radioService.updateContext(this.activeCity, this.weather, this.mode);
    this.persistLocalWorldCache();
    this.emitSnapshot();
  }

  public setSolarHour(hourUtc: number): void {
    this.centralBrain.registerUserOverride('solarHour');
    this.solarHourUtc = ((hourUtc % 24) + 24) % 24;
    this.persistLocalWorldCache();
    this.emitSnapshot();
  }

  public setAutoSolarCycle(enabled: boolean): void {
    this.autoSolarCycle = enabled;
  }

  public setRadioEnabled(enabled: boolean): void {
    this.centralBrain.registerUserOverride('radio');
    this.radioEnabled = enabled;
    this.radioService.setEnabled(enabled);
    this.radioService.updateContext(this.activeCity, this.weather, this.mode);
    this.emitSnapshot();
  }

  public cycleRadioStation(delta: 1 | -1): void {
    this.centralBrain.registerUserOverride('radio');
    this.radioService.cycleStation(delta);
    this.emitSnapshot();
  }

  private applyLayersInternal(patch: Partial<WorldLayersConfig>): void {
    this.layers = { ...this.layers, ...patch };
    this.spaceLayers.applyLayers(this.layers);
    this.cityEvents?.applyLayers(this.layers);
    this.cityMobility?.applyLayers(this.layers);
  }

  public setLayers(patch: Partial<WorldLayersConfig>): void {
    const trackedKeys: Array<keyof WorldLayersConfig> = [
      'weatherRadar',
      'recentImagery',
      'thermalAtmosphere',
      'cockpitWeather',
      'viewpoints',
      'satellites',
      'naturalEvents',
      'wildlife',
    ];
    for (const k of trackedKeys) {
      if (patch[k] !== undefined) {
        this.centralBrain.registerUserOverride(`layer:${k}` as BrainUserOverrideKey);
      }
    }
    this.applyLayersInternal(patch);
    this.persistLocalWorldCache();
    this.emitSnapshot();
  }

  public setCentralBrainMode(mode: CentralBrainMode): void {
    this.centralBrain.setMode(mode);
    this.emitSnapshot();
  }

  public cycleCentralBrainMode(): void {
    this.centralBrain.cycleMode();
    this.emitSnapshot();
  }

  public applyBrainSuggestedAction(): void {
    const { actionKind, layerPatch } = this.centralBrain.consumeSuggestedAction();
    if (layerPatch) {
      this.applyLayersInternal(layerPatch);
      this.persistLocalWorldCache();
    }
    if (actionKind === 'OPTICAL_THERMAL') {
      this.setOpticalFilter('THERMAL_RESCUE');
    } else if (actionKind === 'PHOTO_CAMERA') {
      if (!this.photoCamera.active) {
        this.togglePhotoCamera();
      }
    } else if (actionKind === 'VIEWPOINT') {
      const focus =
        this.mode === 'PILOT'
          ? this.pilotPos
          : this.mode === 'PEDESTRIAN'
            ? this.cityVehicle === 'CAR'
              ? this.carPos
              : this.cityVehicle === 'BOAT'
                ? this.boatPos
                : this.pedPos
            : this.controls.target;
      const vp = this.cityMobility?.getNearestViewpoint(focus, 70);
      if (vp) {
        this.inspectViewpoint(vp.id);
      }
    } else if (actionKind === 'PULSE_5D') {
      if (this.physics5D.config.enabled) {
        this.triggerWavePulse5D();
      }
    } else if (actionKind === 'ENABLE_RADAR') {
      this.setLayers({ weatherRadar: true });
    }
    this.emitSnapshot();
  }

  public resetBrainOverrides(): void {
    this.centralBrain.clearUserOverrides();
    this.emitSnapshot();
  }

  public setRouteEndpoints(originId: string, destinationId: string): void {
    this.cityMobility?.setRouteEndpoints(originId, destinationId);
    this.emitSnapshot();
  }

  public toggleRouteFollow(): void {
    this.ensureCityWorldLoaded();
    if (!this.cityMobility) return;
    const cur = this.cityMobility.getDirectionsState();
    if (!cur.active) return;
    if (this.scaleView !== 'CITY') {
      this.enterCityView();
    }
    if (this.mode === 'PILOT') {
      this.mode = 'ORBITAL';
      this.applyScaleVisibility();
    }
    this.setCinematicPreset('NONE');
    this.isStreetInspecting = false;
    this.cityMobility.setRouteFollow(!cur.followActive);
    this.emitSnapshot();
  }

  public inspectViewpoint(viewpointId: string): void {
    this.ensureCityWorldLoaded();
    const vp = this.cityMobility?.viewpoints.find((v) => v.id === viewpointId);
    if (!vp || !this.cityMobility) return;
    this.setCinematicPreset('NONE');
    this.cityMobility.setRouteFollow(false);
    if (this.mode === 'PILOT') {
      this.mode = 'ORBITAL';
    }
    this.scaleView = 'CITY';
    this.cityMobility.setActiveViewpoint(vp.id);
    this.streetInspectCamPos.set(vp.x, vp.y + 0.35, vp.z);
    this.streetInspectLookAt.set(vp.lookAtX, vp.lookAtY, vp.lookAtZ);
    this.isStreetInspecting = true;
    this.controls.enabled = true;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 880;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.applyScaleVisibility();

    // Register wildlife visible from this public viewpoint's vista sector
    if (this.cityEvents && this.layers.wildlife) {
      _vecA.set(vp.lookAtX, vp.lookAtY, vp.lookAtZ);
      for (const sp of this.cityEvents.evaluatePassiveSighting(_vecA, 48)) {
        this.discoveredSpeciesIds.add(sp.id);
      }
    }

    this.emitSnapshot();
  }

  public setAirQuality(level: AirQualityLevel): void {
    this.airQualityLevel = level;
    this.cityMobility?.setAirQuality(level);
    this.emitSnapshot();
  }

  public setAnnotationTool(tool: AnnotationToolMode): void {
    if (this.scaleView !== 'CITY' && tool !== 'NONE') {
      this.enterCityView();
    }
    this.annotationsLayer.setToolMode(tool);
    this.emitSnapshot();
  }

  public finishPendingAnnotationRoute(): void {
    this.annotationsLayer.finishPendingRoute(this.activeCity);
    this.emitSnapshot();
  }

  public focusAnnotation(id: string): void {
    const target = this.annotationsLayer.getFocusTarget(id, _vecA);
    if (!target) return;
    if (this.scaleView !== 'CITY') {
      this.enterCityView();
    }
    this.setCinematicPreset('NONE');
    this.cityMobility?.setRouteFollow(false);
    this.streetInspectCamPos.set(target.x + 22, 18, target.z + 24);
    this.streetInspectLookAt.set(target.x, 1.5, target.z);
    this.isStreetInspecting = true;
    this.controls.enabled = true;
    this.emitSnapshot();
  }

  public deleteAnnotation(id: string): void {
    this.annotationsLayer.deleteAnnotation(id);
    this.emitSnapshot();
  }

  public renameAnnotation(id: string, label: string): void {
    this.annotationsLayer.renameAnnotation(id, label);
    this.emitSnapshot();
  }

  public recolorAnnotation(id: string, color: string): void {
    this.annotationsLayer.recolorAnnotation(id, color);
    this.emitSnapshot();
  }

  public setAnnotationPolygonStyle(id: string, style: PolygonOverlayStyle): void {
    this.annotationsLayer.setAnnotationPolygonStyle(id, style);
    this.emitSnapshot();
  }

  public setZonePolygonStyle(style: PolygonOverlayStyle): void {
    this.zonePolygonStyle = style;
    this.cityEvents?.setZonePolygonStyle(style);
    this.emitSnapshot();
  }

  public highlightNearbyEntities3D(): void {
    if (this.scaleView !== 'CITY') {
      this.enterCityView();
    } else {
      this.ensureCityWorldLoaded();
    }
    const focus =
      this.mode === 'PILOT'
        ? this.pilotPos
        : this.mode === 'PEDESTRIAN'
          ? this.cityVehicle === 'CAR'
            ? this.carPos
            : this.cityVehicle === 'BOAT'
              ? this.boatPos
              : this.pedPos
          : this.controls.target;

    const candidates: Array<{ label: string; x: number; z: number; dist: number }> = [];
    for (const poi of this.streetDetailLayer?.pois ?? []) {
      candidates.push({
        label: poi.name,
        x: poi.x,
        z: poi.z,
        dist: Math.hypot(poi.x - focus.x, poi.z - focus.z),
      });
    }
    for (const vp of this.cityMobility?.viewpoints ?? []) {
      candidates.push({
        label: vp.name,
        x: vp.x,
        z: vp.z,
        dist: Math.hypot(vp.x - focus.x, vp.z - focus.z),
      });
    }
    for (const z of this.cityEvents?.getCityZones(this.timelineOffsetHours, this.weather) ?? []) {
      candidates.push({
        label: z.name,
        x: z.localX,
        z: z.localZ,
        dist: Math.hypot(z.localX - focus.x, z.localZ - focus.z),
      });
    }
    candidates.sort((a, b) => a.dist - b.dist);
    this.annotationsLayer.setNearbyQueryBeacons(
      this.activeCity,
      candidates.slice(0, 5).map(({ label, x, z }) => ({ label, x, z }))
    );
    this.emitSnapshot();
  }

  public addWhiteboardPinAtFocus(label: string, color = '#38bdf8'): void {
    if (this.scaleView !== 'CITY') {
      this.enterCityView();
    }
    const focus =
      this.mode === 'PILOT'
        ? this.pilotPos
        : this.mode === 'PEDESTRIAN'
          ? this.pedPos
          : this.controls.target;
    this.annotationsLayer.addNamedAnnotation(
      'marker',
      this.activeCity,
      [{ x: Number(focus.x.toFixed(1)), y: 0.3, z: Number(focus.z.toFixed(1)) }],
      label,
      color
    );
    this.emitSnapshot();
  }

  public clearCityAnnotations(): void {
    this.annotationsLayer.clearAll(this.activeCity);
    this.emitSnapshot();
  }

  public setMapStyle(style: MapStyleMode): void {
    this.centralBrain.registerUserOverride('mapStyle');
    this.mapStyle = style;
    if (this.earthMesh && this.earthTextures) {
      const mat = this.earthMesh.material as THREE.MeshStandardMaterial;
      mat.map =
        style === 'OSM_STREETS'
          ? this.earthTextures.streetsMap
          : style === 'TOPO_NIGHT'
            ? this.earthTextures.topoNightMap
            : this.earthTextures.albedoMap;
      mat.needsUpdate = true;
    }
    this.currentCityWorld?.setMapStyle(style);
    this.persistLocalWorldCache();
    this.emitSnapshot();
  }

  public searchLocationOrCoords(rawQuery: string, diveIntoCity = false): boolean {
    const q = rawQuery.trim();
    if (!q) return false;
    const norm = q
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    // 1. Check explicit "lat, lon" coordinates
    const coordMatch = q.match(/(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)/);
    if (coordMatch) {
      const lat = THREE.MathUtils.clamp(parseFloat(coordMatch[1]), -85, 85);
      const lon = THREE.MathUtils.clamp(parseFloat(coordMatch[2]), -180, 180);
      if (diveIntoCity) {
        this.exploreGeoCoordinates(lat, lon, undefined, true);
        return true;
      }
      this.setCinematicPreset('NONE');
      this.setMode('ORBITAL');
      this.orbitalTrack = 'free';
      const surf = latLonToVector3(lat, lon, PLANET_RADIUS + 0.15);
      this.searchGlobeBeacon.position.copy(surf);
      this.searchGlobeBeacon.quaternion.setFromUnitVectors(_vecA.set(0, 1, 0), surf.clone().normalize());
      this.searchGlobeBeacon.visible = true;
      latLonToVector3(lat, lon, 165, this.globeFlyTargetPos);
      this.isGlobeFlying = true;
      const geoPreview = resolveOrCreateGeoCity(lat, lon);
      this.activeCity = geoPreview.id;
      this.radioService.tuneToCity(geoPreview.id);
      this.searchStatusLabel = `${geoPreview.name} (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`;
      this.emitSnapshot();
      return true;
    }

    // 2. Check all cities in Global Catalog (accent-insensitive, country & id aliases)
    const cityMatch = matchCatalogCityByName(q);
    if (cityMatch) {
      this.searchGlobeBeacon.visible = false;
      this.searchStatusLabel = `${cityMatch.name}, ${cityMatch.country}`;
      this.selectCity(cityMatch.id, true);
      return true;
    }

    // 3. Check Street POIs & 3D Viewpoints in active city
    const poi = this.streetDetailLayer?.pois.find((p) =>
      p.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(norm)
    );
    if (poi) {
      this.searchStatusLabel = poi.name;
      this.inspectStreetPoi(poi.id);
      return true;
    }
    const vp = this.cityMobility?.viewpoints.find((v) =>
      v.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(norm)
    );
    if (vp) {
      this.searchStatusLabel = vp.name;
      this.inspectViewpoint(vp.id);
      return true;
    }

    // 4. Check Global Datacenters & Spaceports
    const dc = GLOBAL_DATACENTERS.find(
      (d) =>
        d.name.toLowerCase().includes(norm) ||
        d.region.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(norm)
    );
    if (dc) {
      this.setMode('ORBITAL');
      const surf = latLonToVector3(dc.lat, dc.lon, PLANET_RADIUS + 0.15);
      this.searchGlobeBeacon.position.copy(surf);
      this.searchGlobeBeacon.quaternion.setFromUnitVectors(_vecA.set(0, 1, 0), surf.clone().normalize());
      this.searchGlobeBeacon.visible = true;
      latLonToVector3(dc.lat, dc.lon, 168, this.globeFlyTargetPos);
      this.isGlobeFlying = true;
      this.searchStatusLabel = `${dc.name} (${dc.region})`;
      this.emitSnapshot();
      return true;
    }

    // 5. Spaceports & special non-city landmarks
    const worldPlaces: Array<{ keys: string[]; label: string; lat: number; lon: number }> = [
      { keys: ['cabo canaveral', 'kennedy'], label: 'Cabo Cañaveral', lat: 28.5729, lon: -80.649 },
      { keys: ['kourou', 'guayana'], label: 'Puerto Espacial Kourou', lat: 5.236, lon: -52.768 },
    ];
    const wp = worldPlaces.find((p) => p.keys.some((k) => norm.includes(k)));
    if (wp) {
      this.exploreGeoCoordinates(wp.lat, wp.lon, wp.label, diveIntoCity);
      return true;
    }

    this.searchStatusLabel = `Sin coincidencias para "${q}"`;
    this.emitSnapshot();
    return false;
  }

  public triggerEventReconstruction(kind: EventReconstructionKind | null, stepIndex: 0 | 1 | 2 = 0): void {
    if (!kind) {
      this.activeReconstruction = null;
      this.selectedZoneId = null;
      this.cityEvents?.setSelectedZone(null);
      this.emitSnapshot();
      return;
    }

    const sequences: Record<EventReconstructionKind, EventReconstructionStep[]> = {
      wildfire: [
        {
          kind: 'wildfire',
          stepIndex: 0,
          title: 'Incendio Forestal · Antes',
          phaseLabel: 'Antes (-3.0h)',
          timelineOffsetHours: -3,
          weather: 'CLEAR',
          description: 'Condiciones secas previas al foco inicial en la ladera suroeste del bosque.',
        },
        {
          kind: 'wildfire',
          stepIndex: 1,
          title: 'Incendio Forestal · Propagación',
          phaseLabel: 'Durante (+1.5h)',
          timelineOffsetHours: 1.5,
          weather: 'CLEAR',
          description: 'Pico térmico y expansión del perímetro con columna de humo orientada por el viento.',
        },
        {
          kind: 'wildfire',
          stepIndex: 2,
          title: 'Incendio Forestal · Contención',
          phaseLabel: 'Después (+6.0h)',
          timelineOffsetHours: 6,
          weather: 'RAIN',
          description: 'Descarga aérea de agua y precipitación ayudando a enfriar y estabilizar el perímetro.',
        },
      ],
      flood: [
        {
          kind: 'flood',
          stepIndex: 0,
          title: 'Crecida Fluvial · Pre-Lluvias',
          phaseLabel: 'Antes (-4.0h)',
          timelineOffsetHours: -4,
          weather: 'CLEAR',
          description: 'Caudal normal del cauce y riberas estables antes del frente atmosférico.',
        },
        {
          kind: 'flood',
          stepIndex: 1,
          title: 'Crecida Fluvial · Tormenta Pico',
          phaseLabel: 'Durante (+2.0h)',
          timelineOffsetHours: 2,
          weather: 'STORM',
          description: 'Lluvia intensa elevando la cota fluvial y activando protocolos de drenaje civil.',
        },
        {
          kind: 'flood',
          stepIndex: 2,
          title: 'Crecida Fluvial · Drenaje',
          phaseLabel: 'Después (+7.0h)',
          timelineOffsetHours: 7,
          weather: 'RAIN',
          description: 'Descenso progresivo del nivel hídrico y evaluación de puentes y paseos fluviales.',
        },
      ],
    };

    const step = sequences[kind][stepIndex];
    this.activeReconstruction = step;
    this.timelinePlaying = false;
    this.timelineOffsetHours = step.timelineOffsetHours;
    this.solarHourUtc = ((this.baseSolarHourUtc + step.timelineOffsetHours) % 24 + 24) % 24;
    this.setWeather(step.weather);
    this.selectHazardZone(kind);
  }

  public setTimelinePlayback(playing: boolean, speed?: number): void {
    this.timelinePlaying = playing;
    if (typeof speed === 'number' && speed !== 0) {
      this.timelineSpeed = speed;
    }
    this.emitSnapshot();
  }

  public stepTimeline4D(deltaHours: number): void {
    this.timelineOffsetHours = THREE.MathUtils.clamp(this.timelineOffsetHours + deltaHours, -24, 24);
    this.solarHourUtc = ((this.baseSolarHourUtc + this.timelineOffsetHours) % 24 + 24) % 24;
    this.emitSnapshot();
  }

  public resetTimelineToPresent(): void {
    const now = new Date();
    this.baseSolarHourUtc = now.getUTCHours() + now.getUTCMinutes() / 60;
    this.timelineOffsetHours = 0;
    this.solarHourUtc = this.baseSolarHourUtc;
    this.timelinePlaying = false;
    this.timelineSpeed = 1;
    this.autoSolarCycle = false;
    this.emitSnapshot();
  }

  public toggleCockpitView(): void {
    this.centralBrain.registerUserOverride('camera');
    if (this.mode !== 'PILOT') {
      this.cockpitView = true;
      this.cockpitBlend = 1;
      this.setMode('PILOT');
    } else {
      this.cockpitView = !this.cockpitView;
      this.emitSnapshot();
    }
  }

  private setOpticalFilterInternal(mode: OpticalFilterMode): void {
    this.opticalFilter = mode;
    if (this.opticalPass) {
      this.opticalPass.uniforms.uMode.value = opticalFilterToInt(mode);
    }
    if (this.isSoftwareGl && this.renderer) {
      this.renderer.domElement.style.filter = getSoftwareOpticalCssFilter(mode);
    }
    this.spaceLayers.setOpticalAndSolarState(_sunDir, mode);
    this.cityEvents?.setOpticalMode(mode);
  }

  public setOpticalFilter(mode: OpticalFilterMode): void {
    this.centralBrain.registerUserOverride('opticalFilter');
    this.setOpticalFilterInternal(mode);
    this.emitSnapshot();
  }

  public resetNorth(): void {
    this.setCinematicPreset('NONE');
    if (this.scaleView === 'GLOBE') {
      const city = getCityDefinition(this.activeCity);
      const dist = Math.max(150, this.camera.position.length());
      latLonToVector3(city.lat, city.lon, dist, this.globeFlyTargetPos);
      this.controls.target.set(0, 0, 0);
      this.isGlobeFlying = true;
    } else {
      if (this.mode === 'PILOT') {
        this.pilotYaw = Math.PI;
        this.pilotRoll = 0;
      } else {
        const dist = Math.max(24, this.camera.position.distanceTo(this.controls.target));
        const pitchRad = this.cameraTiltHigh ? 1.25 : 0.45;
        this.streetInspectLookAt.copy(this.controls.target);
        this.streetInspectCamPos.set(
          this.controls.target.x,
          Math.max(4, this.controls.target.y + Math.sin(pitchRad) * dist),
          this.controls.target.z + Math.cos(pitchRad) * dist
        );
        this.isStreetInspecting = true;
      }
    }
    this.emitSnapshot();
  }

  public toggleCameraTilt(): void {
    this.cameraTiltHigh = !this.cameraTiltHigh;
    if (this.scaleView === 'CITY' && this.mode !== 'PILOT') {
      this.setCinematicPreset('NONE');
      const dx = this.camera.position.x - this.controls.target.x;
      const dz = this.camera.position.z - this.controls.target.z;
      const dist = Math.max(22, this.camera.position.distanceTo(this.controls.target));
      const az = Math.atan2(dx, dz);
      const elev = this.cameraTiltHigh ? 1.28 : 0.36;
      this.streetInspectLookAt.copy(this.controls.target);
      this.streetInspectCamPos.set(
        this.controls.target.x + Math.sin(az) * Math.cos(elev) * dist,
        this.controls.target.y + Math.sin(elev) * dist,
        this.controls.target.z + Math.cos(az) * Math.cos(elev) * dist
      );
      this.isStreetInspecting = true;
    } else if (this.scaleView === 'GLOBE') {
      const cur = this.camera.position.clone();
      const r = cur.length();
      const targetLat = this.cameraTiltHigh ? 62 : 24;
      const lon = Math.atan2(cur.z, -cur.x) * (180 / Math.PI) - 180;
      latLonToVector3(targetLat, lon, r, this.globeFlyTargetPos);
      this.isGlobeFlying = true;
    }
    this.emitSnapshot();
  }

  public returnToGlobe(): void {
    this.cockpitView = false;
    this.setMode('ORBITAL');
  }

  public setNearbyRadius(radiusKm: NearbyRadiusKm): void {
    this.nearbyRadiusKm = radiusKm;
    this.emitSnapshot();
  }

  public jumpToNearbyItem(item: NearbyEntityItem): void {
    if (item.targetViewpointId) {
      this.inspectViewpoint(item.targetViewpointId);
    } else if (item.targetPoiId) {
      this.inspectStreetPoi(item.targetPoiId);
    } else if (item.targetZoneId) {
      this.selectHazardZone(item.targetZoneId);
    } else if (item.targetCityId) {
      this.selectCity(item.targetCityId, this.scaleView === 'CITY');
    } else if (typeof item.lat === 'number' && typeof item.lon === 'number') {
      this.setMode('ORBITAL');
      latLonToVector3(item.lat, item.lon, 175, this.globeFlyTargetPos);
      this.isGlobeFlying = true;
    }
  }

  public selectHazardZone(zoneId: HazardZoneId | null): void {
    this.selectedZoneId = zoneId;
    if (zoneId === 'cyclone') {
      this.cityEvents?.setSelectedZone(zoneId);
      this.setMode('ORBITAL');
      latLonToVector3(21.5, -61.0, 178, this.globeFlyTargetPos);
      this.isGlobeFlying = true;
    } else if (zoneId) {
      if (this.scaleView !== 'CITY') {
        this.enterCityView();
      } else {
        this.ensureCityWorldLoaded();
      }
      this.cityEvents?.setSelectedZone(zoneId);
      if (this.mode === 'PILOT') {
        this.mode = 'ORBITAL';
        this.applyScaleVisibility();
      }
      this.setCinematicPreset('NONE');
      const zones = this.cityEvents?.getCityZones(this.timelineOffsetHours, this.weather) ?? [];
      const found = zones.find((z) => z.id === zoneId);
      if (found) {
        this.streetInspectLookAt.set(found.localX, 2, found.localZ);
        this.streetInspectCamPos.set(found.localX + 72, 54, found.localZ + 82);
        this.isStreetInspecting = true;
        this.controls.enabled = true;
      }
    } else {
      this.cityEvents?.setSelectedZone(null);
    }
    this.emitSnapshot();
  }

  public getSceneShareInfo(): { code: string; url: string } {
    const code = encodeSceneShareCode({
      v: 1,
      cityId: this.activeCity,
      scaleView: this.scaleView,
      mode: this.mode,
      weather: this.weather,
      solarHourUtc: Number(this.solarHourUtc.toFixed(2)),
      timelineOffsetHours: Number(this.timelineOffsetHours.toFixed(2)),
      airQuality: this.airQualityLevel,
      opticalFilter: this.opticalFilter,
      cockpitView: this.cockpitView,
      selectedZoneId: this.selectedZoneId,
      cam: [
        Number(this.camera.position.x.toFixed(2)),
        Number(this.camera.position.y.toFixed(2)),
        Number(this.camera.position.z.toFixed(2)),
      ],
      target: [
        Number(this.controls.target.x.toFixed(2)),
        Number(this.controls.target.y.toFixed(2)),
        Number(this.controls.target.z.toFixed(2)),
      ],
    });
    return { code, url: buildSceneShareUrl(code) };
  }

  public applySceneShareCode(raw: string): boolean {
    const payload = decodeSceneShareCode(raw);
    if (!payload) return false;
    if (payload.cityId.startsWith('geo_')) {
      const m = payload.cityId.match(/^geo_(-?\d+(?:\.\d+)?)_(-?\d+(?:\.\d+)?)$/);
      if (m) {
        resolveOrCreateGeoCity(parseFloat(m[1]), parseFloat(m[2]));
      }
    }
    this.selectCity(payload.cityId, payload.scaleView === 'CITY');
    this.setWeather(payload.weather);
    this.baseSolarHourUtc = payload.solarHourUtc;
    this.timelineOffsetHours = payload.timelineOffsetHours;
    this.solarHourUtc = payload.solarHourUtc;
    this.setAirQuality(payload.airQuality);
    this.setOpticalFilter(payload.opticalFilter);
    this.cockpitView = payload.cockpitView;
    this.setMode(payload.mode);
    if (payload.scaleView === 'CITY' && payload.mode === 'ORBITAL') {
      this.enterCityView();
    }
    this.selectedZoneId = payload.selectedZoneId;
    this.cityEvents?.setSelectedZone(payload.selectedZoneId);
    this.isGlobeFlying = false;
    this.isStreetInspecting = false;
    this.camera.position.set(payload.cam[0], payload.cam[1], payload.cam[2]);
    this.controls.target.set(payload.target[0], payload.target[1], payload.target[2]);
    this.controls.update();
    this.emitSnapshot();
    return true;
  }

  public applyExpeditionPack(pack: SavedExpeditionPack): void {
    this.selectCity(pack.cityId, pack.mode !== 'ORBITAL');
    this.activeDataPackId = pack.id;
    this.setWeather(pack.weather);
    this.setSolarHour(pack.solarHourUtc);
    this.setAirQuality(pack.airQuality);
    this.timelineSpeed = pack.timelineSpeed || 1;
    if (pack.mode !== 'ORBITAL') {
      this.setMode(pack.mode);
    }
    this.annotationsLayer.replaceAnnotations(pack.annotations);
    this.annotationsLayer.setActiveCity(pack.cityId);
    this.cityMobility?.setRouteEndpoints(pack.routeOriginId, pack.routeDestinationId);
    this.emitSnapshot();
  }

  public setOrbitalTrack(trackId: OrbitalTrackId): void {
    if (this.scaleView !== 'GLOBE') {
      this.setMode('ORBITAL');
    }
    this.orbitalTrack = trackId;
    this.isGlobeFlying = false;
    if (trackId === 'free') {
      this.controls.target.set(0, 0, 0);
      this.controls.minDistance = 104;
      this.controls.maxDistance = 380;
    } else {
      this.controls.minDistance = 5;
      this.controls.maxDistance = 95;
      if (this.spaceLayers.getTrackWorldPosition(trackId, _vecA)) {
        this.controls.target.copy(_vecA);
        _vecB.copy(_vecA).normalize().multiplyScalar(16);
        this.camera.position.copy(_vecA).add(_vecB);
        this.camera.position.y += 4;
      }
    }
    this.emitSnapshot();
  }

  public triggerRocketLaunch(): void {
    if (this.scaleView !== 'GLOBE') {
      this.setMode('ORBITAL');
    }
    this.spaceLayers.triggerLaunch();
    this.setOrbitalTrack('rocket');
  }

  public toggleBicycle(): void {
    if (this.mode === 'PEDESTRIAN' && this.cityVehicle === 'BICYCLE') {
      this.selectCityVehicle('FOOT');
    } else {
      this.selectCityVehicle('BICYCLE');
    }
  }

  public scoopOrDropWater(): void {
    if (this.mode !== 'PILOT' || !this.cityEvents) return;
    this.cityEvents.tryScoopOrDropWater(this.pilotPos, true);
    this.emitSnapshot();
  }

  public togglePhotoCamera(): void {
    this.centralBrain.registerUserOverride('camera');
    if (this.scaleView !== 'CITY') {
      this.enterCityView();
    }
    this.photoCamera.active = !this.photoCamera.active;
    if (!this.photoCamera.active) {
      this.photoCamera.targetedSpecies = null;
      this.photoCamera.targetDistanceMeters = null;
    }
    this.emitSnapshot();
  }

  public setPhotoZoomFov(fov: number): void {
    this.photoCamera.zoomFov = THREE.MathUtils.clamp(fov, 15, 48);
    this.emitSnapshot();
  }

  public captureWildlifePhoto(): void {
    if (!this.photoCamera.active || !this.renderer) return;

    // Render one fresh frame synchronously right before toDataURL()
    if (this.isSoftwareGl || !this.composer) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }

    let dataUrl = '';
    try {
      dataUrl = this.renderer.domElement.toDataURL('image/jpeg', 0.84);
    } catch {
      return;
    }

    const activeCityDef = getCityDefinition(this.activeCity);
    const sp = this.photoCamera.targetedSpecies ?? {
      id: 'bioma_' + this.activeCity,
      commonName: 'Paisaje de ' + activeCityDef.name,
      scientificName: 'Terra Viva Atlas',
      biome: activeCityDef.landmarkName,
      fact: 'Registro visual panorámico capturado durante la expedición de campo.',
    };

    if (this.photoCamera.targetedSpecies) {
      this.discoveredSpeciesIds.add(this.photoCamera.targetedSpecies.id);
    }

    const now = new Date();
    const timestamp = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

    this.callbacks.onPhotoCaptured?.({
      id: `${sp.id}_${Date.now()}`,
      speciesId: sp.id,
      commonName: sp.commonName,
      scientificName: sp.scientificName,
      cityName: activeCityDef.name,
      timestamp,
      dataUrl,
      fact: sp.fact,
    });
    this.emitSnapshot();
  }

  public setPhysics5D(patch: Partial<Physics5DConfig>): void {
    this.centralBrain.registerUserOverride('physics5D');
    this.physics5D.setConfig(patch);
    this.emitSnapshot();
  }

  public triggerWavePulse5D(): void {
    this.pulseRecentTimer = 14;
    if (this.scaleView === 'GLOBE') {
      const city = getCityDefinition(this.activeCity);
      latLonToVector3(city.lat, city.lon, 1, _vecA);
      this.physics5D.triggerPulse('GLOBE', _vecA);
    } else {
      const origin =
        this.mode === 'PILOT'
          ? this.pilotPos
          : this.mode === 'PEDESTRIAN'
            ? this.pedPos
            : this.controls.target;
      this.physics5D.triggerPulse('CITY', origin);
    }
    this.emitSnapshot();
  }

  private applyScaleVisibility(): void {
    const inGlobe = this.scaleView === 'GLOBE';
    this.globeGroup.visible = inGlobe;
    this.localGroup.visible = !inGlobe;

    const showCockpit = !inGlobe && this.mode === 'PILOT' && (this.cockpitView || this.cockpitBlend > 0.48);
    this.pilotRig.group.visible = !inGlobe && this.mode === 'PILOT' && !showCockpit;
    this.cockpitRig.group.visible = showCockpit;
    this.leftTrailLine.visible = !inGlobe && this.mode === 'PILOT';
    this.rightTrailLine.visible = !inGlobe && this.mode === 'PILOT';

    const inSurface = !inGlobe && this.mode === 'PEDESTRIAN';
    const isFootOrBike = inSurface && (this.cityVehicle === 'FOOT' || this.cityVehicle === 'BICYCLE');
    this.pedestrianRig.group.visible = isFootOrBike;
    this.bicycleRig.group.visible = inSurface && this.cityVehicle === 'BICYCLE';
    this.pedShadow.visible = isFootOrBike;
    this.carRig.group.visible = inSurface && this.cityVehicle === 'CAR';
    this.boatRig.group.visible = inSurface && this.cityVehicle === 'BOAT';

    if (inGlobe) {
      this.scene.fog = null;
      this.scene.background = _spaceBg;
      if (this.envTarget) {
        this.scene.environment = this.envTarget.texture;
      }
      this.scene.environmentIntensity = 0.22;
      this.camera.fov = 45;
      this.camera.updateProjectionMatrix();
    } else {
      this.scene.fog = new THREE.FogExp2(0x7aa3cc, 0.00055);
      if (this.dynamicEnvTarget) {
        this.scene.environment = this.dynamicEnvTarget.texture;
      }
      this.scene.environmentIntensity = 0.44;
      this.envRefreshTimerSec = 0.02;
    }
  }

  private applyAdaptiveResolutionScale(dt: number): void {
    this.drsApplyCooldownSec = Math.max(0, this.drsApplyCooldownSec - dt);
    this.shadowResizeCooldownSec = Math.max(0, this.shadowResizeCooldownSec - dt);
    if (this.isSoftwareGl || !this.renderer) return;

    // Tier-1 shadow scalability before primary DRS engages
    const sScale = this.adaptivePerf.shadowQualityScale;
    const desiredShadowSize = sScale >= 0.84 ? 2048 : sScale >= 0.66 ? 1536 : 1024;
    if (desiredShadowSize !== this.lastShadowSizeApplied && this.shadowResizeCooldownSec <= 0 && this.sunLight) {
      this.lastShadowSizeApplied = desiredShadowSize;
      this.shadowResizeCooldownSec = 1.4;
      this.sunLight.shadow.mapSize.set(desiredShadowSize, desiredShadowSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
      this.sunLight.shadow.needsUpdate = true;
    }
    if (this.sunLight) {
      this.sunLight.shadow.radius = THREE.MathUtils.lerp(1.0, 2.4, sScale);
    }

    this.baseMaxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const scale = THREE.MathUtils.clamp(this.adaptivePerf.resolutionScale, 0.75, 1.0);
    // Quantize slightly to prevent micro-oscillations on WebGL render targets
    const targetDpr = Math.max(0.75, Math.round(this.baseMaxPixelRatio * scale * 25) / 25);

    if (Math.abs(targetDpr - this.lastAppliedPixelRatio) >= 0.04 && this.drsApplyCooldownSec <= 0) {
      this.lastAppliedPixelRatio = targetDpr;
      this.drsApplyCooldownSec = 0.35;
      const cw = Math.max(this.container.clientWidth, 1);
      const ch = Math.max(this.container.clientHeight, 1);
      this.renderer.setPixelRatio(targetDpr);
      this.renderer.setSize(cw, ch, false);
      if (this.composer) {
        this.composer.setPixelRatio(targetDpr);
        this.composer.setSize(cw, ch);
      }
      if (this.gtaoPass) {
        this.gtaoPass.setSize(cw, ch);
      }
      if (this.bloomPass) {
        this.bloomPass.resolution.set(Math.round(cw * targetDpr), Math.round(ch * targetDpr));
      }
      if (this.opticalPass) {
        (this.opticalPass.uniforms.uResolution.value as THREE.Vector2).set(
          Math.round(cw * targetDpr),
          Math.round(ch * targetDpr)
        );
      }
    }
  }

  private startLoop(): void {
    if (this.frameId || this.isDisposed || this.isContextLost) return;
    this.lastTickMs = performance.now();

    const tick = () => {
      if (this.isDisposed || this.isContextLost) return;
      if (document.hidden) {
        this.lastTickMs = performance.now();
        this.frameId = requestAnimationFrame(tick);
        return;
      }

      const now = performance.now();
      const rawDeltaMs = Math.max(1, now - this.lastTickMs);
      const elapsedMs = Math.max(8, rawDeltaMs);
      this.rawFrameMs = elapsedMs;
      const dt = Math.min(Math.max(elapsedMs / 1000, 0.001), 0.1);
      this.lastTickMs = now;

      this.adaptivePerf = this.frameTimeSmoother.updateAdaptive(
        rawDeltaMs,
        this.isSoftwareGl ? 115 : 20.0
      );
      this.applyAdaptiveResolutionScale(dt);

      this.updateSimulation(dt);
      if (this.isSoftwareGl || !this.composer) {
        this.renderer.render(this.scene, this.camera);
      } else {
        this.composer.render();
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.frameId) {
      cancelAnimationFrame(this.frameId);
      window.clearTimeout(this.frameId);
      this.frameId = 0;
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.isDisposed || this.isContextLost) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateSolarLighting(dt: number): number {
    if (this.timelinePlaying || this.autoSolarCycle) {
      const speedMult = this.timelinePlaying ? this.timelineSpeed : 1;
      const deltaHours = dt * 0.45 * speedMult;
      this.timelineOffsetHours = THREE.MathUtils.clamp(this.timelineOffsetHours + deltaHours, -24, 24);
      this.solarHourUtc = ((this.baseSolarHourUtc + this.timelineOffsetHours) % 24 + 24) % 24;
    }

    if (dt <= 0) {
      this.inputSmoother.solarHour.reset(this.solarHourUtc);
    }
    const smoothSolarUtc = dt > 0
      ? ((this.inputSmoother.solarHour.updateCyclic(this.solarHourUtc, 24) % 24) + 24) % 24
      : this.solarHourUtc;

    // Compute Sun direction from smoothed 4D UTC hour (zero harsh flicker on abrupt time jumps)
    const sunLonDeg = (12 - smoothSolarUtc) * 15;
    const sunLatDeg = 16; // Pleasant seasonal tilt
    latLonToVector3(sunLatDeg, sunLonDeg, 1, _sunDir).normalize();
    this.sunUniform.value.copy(_sunDir);
    this.atmoSunUniform.value.copy(_sunDir);
    this.spaceLayers.setOpticalAndSolarState(_sunDir, this.opticalFilter);

    if (this.scaleView === 'GLOBE') {
      this.sunLight.position.copy(_sunDir).multiplyScalar(280);
      this.sunLight.target.position.set(0, 0, 0);
      this.sunLight.color.setHex(0xfff4e0);
      this.sunLight.intensity = 1.55;
      this.hemiLight.intensity = 0.24;
      this.hemiLight.color.setHex(0x8ec5fc);
      this.hemiLight.groundColor.setHex(0x0b1220);
      return 0;
    }

    // Local City Sun Elevation based on City Longitude / UTC Offset + stabilized shadow follow around active focus
    const city = getCityDefinition(this.activeCity);
    const localHour = ((smoothSolarUtc + city.utcOffset) % 24 + 24) % 24;
    const hourAngle = ((localHour - 12) / 12) * Math.PI;
    const sunElev = Math.cos(hourAngle); // +1 noon, 0 horizon, -1 midnight
    const sunAzimuthX = Math.sin(hourAngle) * 240;
    const sunHeightY = Math.max(-25, sunElev * 220);

    const activeFocus =
      this.mode === 'PILOT'
        ? this.pilotPos
        : this.mode === 'PEDESTRIAN'
          ? this.cityVehicle === 'CAR'
            ? this.carPos
            : this.cityVehicle === 'BOAT'
              ? this.boatPos
              : this.pedPos
          : this.controls.target;
    const snapX = Math.round(activeFocus.x * 0.5) * 2;
    const snapZ = Math.round(activeFocus.z * 0.5) * 2;

    this.sunLight.position.set(snapX + sunAzimuthX, sunHeightY, snapZ + 130);
    this.sunLight.target.position.set(snapX, 0, snapZ);

    const wxBlend = this.brainOutput.weatherIntensity;
    const weatherDim = THREE.MathUtils.lerp(1.0, 0.42, wxBlend);
    const lightningBoost = Math.min(1.6, this.weatherSystem.lightningFlash * 2.2);

    const atmo = this.atmosphere4D.update({
      elapsed: this.elapsed,
      sunAzimuthX,
      sunHeightY,
      sunElev,
      focusPos: activeFocus,
      weatherIntensity: wxBlend,
      aqiHazeFactor: this.brainOutput.aqiHazeFactor,
      airQuality: this.airQualityLevel,
      lightningBoost,
      fogClarityScale: this.brainOutput.fogClarityScale,
      regionBiome: city.regionBiome,
      volumetricSampleScale: this.adaptivePerf?.volumetricSampleScale ?? 1.0,
    });

    _localSunDir.set(sunAzimuthX, sunHeightY, 130).normalize();
    _sunLightColor.copy(atmo.sunLightColor);
    _horizonColor.copy(atmo.horizonColor);

    this.sunLight.color.copy(atmo.sunLightColor);
    this.sunLight.intensity =
      atmo.nightFactor > 0.72
        ? 0.34 + lightningBoost * 0.8
        : Math.max(0.22, atmo.dayFactor * 1.48 * weatherDim) + lightningBoost;

    this.hemiLight.color.copy(atmo.zenithColor).lerp(atmo.horizonColor, 0.45);
    this.hemiLight.groundColor.copy(atmo.groundBounceColor);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.22, 0.46, atmo.dayFactor) * weatherDim + lightningBoost * 0.22;

    this.rimLight.color.copy(atmo.horizonColor);
    this.rimLight.intensity = THREE.MathUtils.lerp(0.14, 0.26, atmo.dayFactor);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(0.14, 0.30, atmo.dayFactor) * weatherDim;

    if (this.bloomPass) {
      const aoScale = this.adaptivePerf?.aoAndDofScale ?? 1.0;
      const baseBloom = 0.11 + atmo.nightFactor * 0.11 + wxBlend * 0.03 - lightningBoost * 0.035;
      const targetBloom = THREE.MathUtils.clamp(baseBloom * (0.45 + 0.55 * aoScale), 0.05, 0.24);
      this.bloomPass.strength = THREE.MathUtils.damp(this.bloomPass.strength, targetBloom, 6, Math.max(dt, 0.001));
    }

    _skyCurrent.copy(atmo.horizonColor);
    this.scene.background = _skyCurrent;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(atmo.horizonColor);
      this.scene.fog.density =
        dt > 0 ? THREE.MathUtils.damp(this.scene.fog.density, atmo.fogDensity, 2.2, dt) : atmo.fogDensity;
    }

    return atmo.nightFactor;
  }

  private getCurrentTravelModeForBrain(): BrainTravelMode {
    if (this.scaleView === 'GLOBE' || this.mode === 'ORBITAL') return 'ORBITAL';
    if (this.mode === 'PILOT') return this.cockpitView ? 'COCKPIT' : 'PILOT';
    if (this.cityVehicle === 'BICYCLE') return 'BICYCLE';
    if (this.cityVehicle === 'CAR') return 'CAR';
    if (this.cityVehicle === 'BOAT') return 'BOAT';
    return 'FOOT';
  }

  private stepCentralBrain(dt: number, nightFactor: number): void {
    const focusPos =
      this.mode === 'PILOT'
        ? this.pilotPos
        : this.mode === 'PEDESTRIAN'
          ? this.cityVehicle === 'CAR'
            ? this.carPos
            : this.cityVehicle === 'BOAT'
              ? this.boatPos
              : this.pedPos
          : this.controls.target;

    const cityDef = getCityDefinition(this.activeCity);
    const curDistrict =
      this.scaleView === 'CITY' && this.cityMobility
        ? this.cityMobility.getNeighborhoodAt(focusPos)?.name ?? null
        : null;

    const altitudeMeters =
      this.scaleView === 'GLOBE'
        ? Math.round(Math.max(500, (this.camera.position.length() - PLANET_RADIUS) * 85000))
        : this.mode === 'PILOT'
          ? Math.round(this.pilotPos.y)
          : this.mode === 'PEDESTRIAN'
            ? this.cityVehicle === 'CAR'
              ? Math.round(this.carPos.y)
              : this.cityVehicle === 'BOAT'
                ? 0
                : Math.round(this.pedPos.y)
            : Math.round(this.camera.position.y);

    const speedKmh =
      this.mode === 'PILOT'
        ? Math.round(this.pilotSpeed * 3.6)
        : this.mode === 'PEDESTRIAN'
          ? this.cityVehicle === 'CAR'
            ? Math.round(Math.abs(this.carSpeed) * 3.6)
            : this.cityVehicle === 'BOAT'
              ? Math.round(Math.abs(this.boatSpeed) * 3.6)
              : Math.round(this.pedMoveSpeed * 3.6)
          : 0;

    const nearViewpoint =
      this.scaleView === 'CITY' && Boolean(this.cityMobility?.getNearestViewpoint(focusPos, 56));
    const nearPoi =
      this.scaleView === 'CITY' && Boolean(this.streetDetailLayer?.getNearestPoi(focusPos, 36));
    const nearNpc =
      this.scaleView === 'CITY' && Boolean(this.npcCrowd?.getNearestNpc(focusPos, 20));
    const nearWildlife =
      this.scaleView === 'CITY' && Boolean(this.cityEvents?.hasNearbyWildlife(focusPos, 48));
    const rescue = this.cityEvents?.rescue;
    const cullStats = this.viewCullCtx.getStatsSnapshot();

    this.brainInput.dt = dt;
    this.brainInput.rawFrameMs = this.rawFrameMs;
    this.brainInput.smoothedMs = this.adaptivePerf.smoothedMs;
    this.brainInput.regimeWeight = this.adaptivePerf.regimeWeight;
    this.brainInput.resolutionScale = this.adaptivePerf.resolutionScale;
    this.brainInput.cullingDistanceScale = this.adaptivePerf.cullingDistanceScale;
    this.brainInput.weatherEffectDensity = this.adaptivePerf.weatherEffectDensity;
    this.brainInput.distantNpcUpdateScale = this.adaptivePerf.distantNpcUpdateScale;
    this.brainInput.elapsed = this.elapsed;
    this.brainInput.scaleView = this.scaleView;
    this.brainInput.travelMode = this.getCurrentTravelModeForBrain();
    this.brainInput.cityId = this.activeCity;
    this.brainInput.cityName = cityDef.name;
    this.brainInput.districtName = curDistrict;
    this.brainInput.altitudeMeters = altitudeMeters;
    this.brainInput.speedKmh = speedKmh;
    this.brainInput.aqi = AIR_QUALITY_PRESETS[this.airQualityLevel].aqi;
    this.brainInput.gnssPct = this.lastGnssSnapshot.signalPct;
    this.brainInput.gnssLabel = this.lastGnssSnapshot.statusLabel;
    this.brainInput.weather = this.weather;
    this.brainInput.solarHourUtc = this.solarHourUtc;
    this.brainInput.timelineOffsetHours = this.timelineOffsetHours;
    this.brainInput.nightFactor = nightFactor;
    this.brainInput.opticalFilter = this.opticalFilter;
    this.brainInput.photoCameraActive = this.photoCamera.active;
    this.brainInput.activeViewpointId = this.cityMobility?.getActiveViewpointId() ?? null;
    this.brainInput.routeActive = Boolean(this.cityMobility?.getDirectionsState().followActive);
    this.brainInput.layers = this.layers;
    this.brainInput.visibleElements = cullStats.visibleElements;
    this.brainInput.culledElements = cullStats.culledElements;
    this.brainInput.nearFireZone = Boolean(rescue?.nearFireZone);
    this.brainInput.nearAidZone = Boolean(rescue?.nearAidZone);
    this.brainInput.nearWildlife = nearWildlife;
    this.brainInput.nearViewpoint = nearViewpoint;
    this.brainInput.nearPoiOrNpc = nearPoi || nearNpc;
    this.brainInput.selectedZoneId = this.selectedZoneId;
    this.brainInput.basePhysics5D = this.physics5D.config;
    this.brainInput.physicsMetrics = this.physics5D.metrics;

    this.centralBrain.step(this.brainInput, this.brainOutput);

    // Apply 3D adaptive SSE budget, DRS & distance culling scale
    this.viewCullCtx.sseBudgetPx = this.brainOutput.sseBudgetPx;
    this.viewCullCtx.resolutionScale = this.adaptivePerf.resolutionScale;
    this.viewCullCtx.distanceScale = this.brainOutput.cullingDistanceScale;

    // Apply 4D non-overridden layer adaptations in AUTO / FULL_AUTO mode
    if (this.brainOutput.layerPatch) {
      this.applyLayersInternal(this.brainOutput.layerPatch);
    }

    // Apply FULL_AUTO optical mode only when user hasn't manually overridden it
    if (this.brainOutput.autoOpticalFilter && this.brainOutput.autoOpticalFilter !== this.opticalFilter) {
      this.setOpticalFilterInternal(this.brainOutput.autoOpticalFilter);
    }

    // Apply 5D dynamic spacetime resonance modulation & contextual pulse
    if (this.centralBrain.getMode() === 'MANUAL') {
      this.physics5D.setDynamicModulation(null, null);
    } else {
      this.physics5D.setDynamicModulation(
        this.brainOutput.effectiveWaveFrequency,
        this.brainOutput.effectiveFifthDimCoupling
      );
      if (this.brainOutput.shouldTriggerPulse5D) {
        this.pulseRecentTimer = 14;
        if (this.scaleView === 'GLOBE') {
          latLonToVector3(cityDef.lat, cityDef.lon, 1, _vecA);
          this.physics5D.triggerPulse('GLOBE', _vecA);
        } else {
          this.physics5D.triggerPulse('CITY', focusPos);
        }
      }
    }

    if (this.pulseRecentTimer > 0) {
      this.pulseRecentTimer = Math.max(0, this.pulseRecentTimer - dt);
    }

    // Secondary minor brain per country/city coordinated lightly with CentralBrainCore & FrameTimeSmoother
    const localHour = (((this.solarHourUtc + cityDef.utcOffset) % 24) + 24) % 24;
    this.regionalInput.dt = dt;
    this.regionalInput.smoothedMs = this.adaptivePerf.smoothedMs;
    this.regionalInput.regimeWeight = this.adaptivePerf.regimeWeight;
    this.regionalInput.distantNpcUpdateScale = this.brainOutput.distantNpcUpdateScale;
    this.regionalInput.scaleView = this.scaleView;
    this.regionalInput.city = cityDef;
    this.regionalInput.localHour = localHour;
    this.regionalInput.weatherIntensity = this.brainOutput.weatherIntensity;
    this.regionalInput.nightFactor = nightFactor;
    this.regionalInput.travelMode = this.brainInput.travelMode;
    this.regionalInput.cinematicActive = this.cinematicDirector.isActive();
    this.regionalInput.missionProximity = this.brainOutput.state.missionProximity;
    this.regionalInput.physics5DEnabled = this.physics5D.config.enabled;
    this.regionalInput.pulseRecentlyTriggered = this.pulseRecentTimer > 0;
    this.regionalInput.activeNpcCount =
      this.scaleView === 'CITY' ? this.npcCrowd?.getSimulatedNpcCount() ?? 0 : 0;
    this.regionalBrain.evaluate(this.regionalInput);
  }

  private computeNearbyUrbanDensity(focusPos: THREE.Vector3): number {
    if (this.scaleView !== 'CITY' || !this.currentCityWorld) return 0;
    const footprints = this.currentCityWorld.footprints;
    let nearbyCount = 0;
    const radiusSq = 185 * 185;
    for (let i = 0; i < footprints.length; i++) {
      const fp = footprints[i];
      const dx = fp.x - focusPos.x;
      const dz = fp.z - focusPos.z;
      if (dx * dx + dz * dz <= radiusSq) {
        nearbyCount += 1;
        if (nearbyCount >= 42) return 1.0;
      }
    }
    return nearbyCount / 42;
  }

  private updateSimulation(dt: number): void {
    this.elapsed += dt;
    const nightFactor = this.updateSolarLighting(dt);
    this.currentNightFactor = nightFactor;
    const dayFactor = this.scaleView === 'GLOBE' ? 0.75 : 1 - nightFactor;
    const directorActive = this.cinematicDirector.isActive();

    this.stepCentralBrain(dt, nightFactor);

    // Filter speed telemetry & 5D filament intensity smoothly via InputChannelSmoother
    let orbitalPanMps = 0;
    if (this.mode === 'ORBITAL') {
      if (this.hasPrevOrbitalCamPos) {
        const odx = this.camera.position.x - this.prevOrbitalCamPos.x;
        const ody = this.camera.position.y - this.prevOrbitalCamPos.y;
        const odz = this.camera.position.z - this.prevOrbitalCamPos.z;
        orbitalPanMps = Math.min(110, Math.hypot(odx, ody, odz) / Math.max(0.008, dt));
      }
      this.prevOrbitalCamPos.copy(this.camera.position);
      this.hasPrevOrbitalCamPos = true;
    } else {
      this.hasPrevOrbitalCamPos = false;
    }

    const forwardSpeedMps =
      this.scaleView === 'CITY'
        ? this.mode === 'PILOT'
          ? this.pilotSpeed
          : this.mode === 'PEDESTRIAN'
            ? this.cityVehicle === 'CAR'
              ? Math.abs(this.carSpeed)
              : this.cityVehicle === 'BOAT'
                ? Math.abs(this.boatSpeed)
                : this.pedMoveSpeed
            : orbitalPanMps
        : orbitalPanMps * 0.6;

    const rawSpeedKmh =
      this.scaleView === 'CITY' && this.mode !== 'ORBITAL' ? forwardSpeedMps * 3.6 : 0;
    const smoothSpeedKmh = this.inputSmoother.telemetry.update(rawSpeedKmh);
    const smooth5DIntensity = this.inputSmoother.filament5D.update(
      this.physics5D.config.enabled ? this.physics5D.metrics.waveEnergyDensity : 0
    );

    const streamingFocus =
      this.scaleView === 'CITY'
        ? this.mode === 'PILOT'
          ? this.pilotPos
          : this.mode === 'PEDESTRIAN'
            ? this.cityVehicle === 'CAR'
              ? this.carPos
              : this.cityVehicle === 'BOAT'
                ? this.boatPos
                : this.pedPos
            : this.controls.target
        : this.camera.position;
    const nearbyUrbanDensity = this.computeNearbyUrbanDensity(streamingFocus);
    const boatSwellPressure =
      this.scaleView === 'CITY' && this.mode === 'PEDESTRIAN' && this.cityVehicle === 'BOAT'
        ? THREE.MathUtils.clamp(
            (Math.abs(this.boatSpeed) / 28) * 0.65 +
              (this.weather === 'STORM' ? 0.35 : this.weather === 'RAIN' ? 0.18 : 0.05),
            0,
            1
          )
        : 0;
    const streamingDemandSignal = computeStreamingDemandSignal(
      forwardSpeedMps,
      nearbyUrbanDensity,
      boatSwellPressure
    );
    const frameBudgetMs = this.isSoftwareGl ? 115 : 20.0;
    const frameLoadRatio = this.adaptivePerf.smoothedMs / frameBudgetMs;
    this.lodStreaming.update(streamingDemandSignal, frameLoadRatio);
    const lodSnap = this.lodStreaming.readSnapshot();
    this.viewCullCtx.streamingAction = lodSnap.action;
    this.viewCullCtx.preloadFactor = lodSnap.preloadFactor;
    this.viewCullCtx.stepDownFactor = lodSnap.stepDownFactor;
    this.viewCullCtx.horizonDistanceScale = lodSnap.horizonDistanceScale;
    this.viewCullCtx.distantLodBias = lodSnap.distantLodBias;

    const aoScale = this.adaptivePerf.aoAndDofScale;
    const inCityScale = this.scaleView === 'CITY';
    if (this.gtaoPass) {
      this.gtaoPass.enabled = inCityScale && aoScale >= 0.18;
      this.gtaoPass.blendIntensity = THREE.MathUtils.lerp(0.22, 0.58, aoScale);
    }

    if (this.opticalPass) {
      const ou = this.opticalPass.uniforms;
      ou.uTime.value = this.elapsed;
      ou.tDepth.value = this.gtaoPass?.enabled ? this.gtaoPass.depthTexture : null;
      ou.uHasDepth.value = this.gtaoPass?.enabled ? 1.0 : 0.0;
      ou.uCameraNear.value = this.camera.near;
      ou.uCameraFar.value = this.camera.far;

      const focusTarget =
        this.mode === 'PILOT'
          ? this.pilotPos
          : this.mode === 'PEDESTRIAN'
            ? this.cityVehicle === 'CAR'
              ? this.carPos
              : this.cityVehicle === 'BOAT'
                ? this.boatPos
                : this.pedPos
            : this.controls.target;
      const camDistFocus = Math.max(8, this.camera.position.distanceTo(focusTarget));
      const speedLookAhead = Math.min(18, smoothSpeedKmh * 0.06);
      const targetFocusDist = this.photoCamera.active
        ? camDistFocus
        : this.mode === 'PILOT'
          ? this.cockpitView
            ? 85 + speedLookAhead * 0.5
            : Math.max(22, camDistFocus + speedLookAhead * 0.35)
          : this.mode === 'PEDESTRIAN'
            ? this.cityVehicle === 'CAR'
              ? 15 + speedLookAhead * 0.45
              : this.cityVehicle === 'BOAT'
                ? 24 + speedLookAhead * 0.4
                : 10
            : camDistFocus;
      ou.uFocusDistance.value = THREE.MathUtils.damp(ou.uFocusDistance.value as number, targetFocusDist, 6, dt);

      const speedBoost = Math.min(0.48, smoothSpeedKmh / 145);
      const baseDof = this.photoCamera.active
        ? 0.85
        : this.mode === 'PEDESTRIAN'
          ? 0.34 + speedBoost
          : this.mode === 'PILOT'
            ? 0.24 + speedBoost * 0.5
            : 0.26;
      const targetDof = inCityScale && aoScale >= 0.18 ? baseDof * aoScale : 0.0;
      ou.uDofStrength.value = THREE.MathUtils.damp(ou.uDofStrength.value as number, targetDof, 6, dt);

      const pulseCaBoost = (this.pulseRecentTimer > 11.5 ? 0.0004 : 0.0) + smooth5DIntensity * 0.00018;
      const speedCa = Math.min(1, smoothSpeedKmh / 260) * 0.00088;
      ou.uChromaticAberration.value = (0.00048 + speedCa + pulseCaBoost) * (0.45 + 0.55 * aoScale);
    }

    if (this.scaleView === 'GLOBE') {
      if (!directorActive) {
        if (this.orbitalTrack !== 'free' && this.spaceLayers.getTrackWorldPosition(this.orbitalTrack, _vecA)) {
          const trackX = this.inputSmoother.posX.update(_vecA.x);
          const trackY = this.inputSmoother.posY.update(_vecA.y);
          const trackZ = this.inputSmoother.posZ.update(_vecA.z);
          const dx = trackX - this.controls.target.x;
          const dy = trackY - this.controls.target.y;
          const dz = trackZ - this.controls.target.z;
          const followAlpha = Math.min(1, dt * (7 + 6 * Math.max(this.inputSmoother.posX.regimeWeight, this.inputSmoother.posZ.regimeWeight)));
          this.controls.target.set(
            this.controls.target.x + dx * followAlpha,
            this.controls.target.y + dy * followAlpha,
            this.controls.target.z + dz * followAlpha
          );
          this.camera.position.x += dx * followAlpha;
          this.camera.position.y += dy * followAlpha;
          this.camera.position.z += dz * followAlpha;
        } else if (this.isGlobeFlying) {
          this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.globeFlyTargetPos.x, 5.5, dt);
          this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.globeFlyTargetPos.y, 5.5, dt);
          this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.globeFlyTargetPos.z, 5.5, dt);
          if (this.camera.position.distanceTo(this.globeFlyTargetPos) < 0.8) {
            this.isGlobeFlying = false;
          }
        }

        // Sample OrbitControls spherical angles so sustained orbital sweeps raise regimeWeight while micro-tremors stay damped
        _vecB.copy(this.camera.position).sub(this.controls.target);
        const orbDist = _vecB.length();
        if (orbDist > 0.5) {
          this.inputSmoother.yaw.updateCyclic(Math.atan2(_vecB.x, _vecB.z), Math.PI * 2);
          this.inputSmoother.pitch.update(Math.acos(THREE.MathUtils.clamp(_vecB.y / orbDist, -1, 1)));
          const lookRegime = Math.max(this.inputSmoother.yaw.regimeWeight, this.inputSmoother.pitch.regimeWeight);
          this.controls.rotateSpeed = 0.62 + 0.34 * lookRegime;
          this.controls.dampingFactor = 0.055 + 0.055 * lookRegime;
        }

        this.controls.update();

        // Continuous zoom threshold + on-demand regional streaming/unloading
        const camDist = this.camera.position.length();
        if (this.orbitalTrack === 'free') {
          if (camDist > 218 && this.loadedCityId !== null && !this.isGlobeFlying) {
            this.unloadCityWorld();
          } else if (camDist < 115 && !this.isGlobeFlying) {
            _vecA.copy(this.camera.position).normalize();
            const lat = 90 - THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(_vecA.y, -1, 1)));
            let lon = THREE.MathUtils.radToDeg(Math.atan2(_vecA.z, -_vecA.x)) - 180;
            while (lon < -180) lon += 360;
            while (lon > 180) lon -= 360;
            const nearest = findNearestCatalogCity(lat, lon);
            if (nearest.distanceKm <= 950) {
              this.selectCity(nearest.city.id, true);
            } else {
              this.exploreGeoCoordinates(lat, lon, undefined, true);
            }
          }
        }
      } else {
        this.cinematicDirector.update(
          dt,
          this.elapsed,
          this.scaleView,
          this.mode,
          getCityDefinition(this.activeCity),
          this.camera,
          _vecA.set(0, 0, 0),
          () => {
            this.scaleView = 'CITY';
            this.ensureCityWorldLoaded();
            this.applyScaleVisibility();
          },
          () => {
            this.scaleView = 'GLOBE';
            this.applyScaleVisibility();
          }
        );
      }

      if (this.scaleView === 'GLOBE') {
        const viewportH = this.renderer.domElement.clientHeight || 720;
        this.viewCullCtx.beginFrame(this.camera, PLANET_RADIUS, 'GLOBE', viewportH, getSharedPbrCacheCount());
        this.updateGlobeEntities(dt);
        this.spaceLayers.update(
          dt,
          this.elapsed,
          this.timelineOffsetHours,
          this.viewCullCtx,
          this.brainOutput.radarHighlightBoost
        );
        const fxOrbital = Math.min(
          this.brainOutput.weatherEffectDensity,
          this.adaptivePerf.volumetricSampleScale
        );
        this.physics5D.update(
          dt,
          this.elapsed,
          'GLOBE',
          this.camera.position,
          _sunDir,
          dayFactor,
          this.weather,
          this.activeCity,
          fxOrbital,
          lodSnap.distantFilament5DScale
        );
      }
    } else {
      // City scale: update physics/camera pose first so Frustum + Horizon + Skyline Occlusion matches exact rendered frame
      const preFocusPos =
        this.mode === 'PILOT'
          ? this.pilotPos
          : this.mode === 'PEDESTRIAN'
            ? this.cityVehicle === 'CAR'
              ? this.carPos
              : this.cityVehicle === 'BOAT'
                ? this.boatPos
                : this.pedPos
            : this.controls.target;

      const fxDensity = this.brainOutput.weatherEffectDensity;
      const fx5dDensity = Math.min(fxDensity, this.adaptivePerf.volumetricSampleScale);
      this.physics5D.update(
        dt,
        this.elapsed,
        'CITY',
        preFocusPos,
        _sunDir,
        dayFactor,
        this.weather,
        this.activeCity,
        fx5dDensity,
        lodSnap.distantFilament5DScale
      );

      this.camera.getWorldDirection(_camFwdTmp);
      const wxIntensity = this.brainOutput.weatherIntensity;

      if (this.mode === 'PILOT') {
        this.updatePilotFlight(dt, directorActive);
        this.weatherSystem.update(dt, this.weather, nightFactor, this.pilotPos, this.viewCullCtx, _camFwdTmp, wxIntensity, fxDensity);
      } else if (this.mode === 'PEDESTRIAN') {
        this.updatePedestrian(dt, directorActive);
        this.weatherSystem.update(dt, this.weather, nightFactor, preFocusPos, this.viewCullCtx, _camFwdTmp, wxIntensity, fxDensity);
      } else if (!directorActive) {
        if (this.cityMobility?.sampleRouteFollowFrame(dt, _camDesired, _lookDesired)) {
          this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camDesired.x, 5.5, dt);
          this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camDesired.y, 5.5, dt);
          this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camDesired.z, 5.5, dt);
          this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _lookDesired.x, 6.5, dt);
          this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _lookDesired.y, 6.5, dt);
          this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _lookDesired.z, 6.5, dt);
        } else if (this.isStreetInspecting) {
          this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.streetInspectCamPos.x, 5.5, dt);
          this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.streetInspectCamPos.y, 5.5, dt);
          this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.streetInspectCamPos.z, 5.5, dt);
          this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.streetInspectLookAt.x, 5.5, dt);
          this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.streetInspectLookAt.y, 5.5, dt);
          this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.streetInspectLookAt.z, 5.5, dt);
          if (this.camera.position.distanceTo(this.streetInspectCamPos) < 0.25) {
            this.isStreetInspecting = false;
          }
        }
        // Adaptive Orbital city camera damping + smoothed PhotoCamera zoom FOV
        _vecB.copy(this.camera.position).sub(this.controls.target);
        const cityOrbDist = _vecB.length();
        if (cityOrbDist > 0.5) {
          this.inputSmoother.yaw.updateCyclic(Math.atan2(_vecB.x, _vecB.z), Math.PI * 2);
          this.inputSmoother.pitch.update(Math.acos(THREE.MathUtils.clamp(_vecB.y / cityOrbDist, -1, 1)));
          const lookRegime = Math.max(this.inputSmoother.yaw.regimeWeight, this.inputSmoother.pitch.regimeWeight);
          this.controls.rotateSpeed = 0.62 + 0.34 * lookRegime;
          this.controls.dampingFactor = 0.055 + 0.055 * lookRegime;
        }
        this.controls.update();
        const orbitalTargetFov = this.photoCamera.active ? this.photoCamera.zoomFov : 45;
        const smoothedOrbFov = this.inputSmoother.fov.update(orbitalTargetFov);
        if (Math.abs(this.camera.fov - smoothedOrbFov) > 0.05) {
          this.camera.fov = smoothedOrbFov;
          this.camera.updateProjectionMatrix();
        }
        this.weatherSystem.update(dt, this.weather, nightFactor, this.controls.target, this.viewCullCtx, _camFwdTmp, wxIntensity, fxDensity);

        const distFromPlaza = this.camera.position.distanceTo(this.controls.target);
        if (distFromPlaza > 860) {
          this.setMode('ORBITAL');
        }
      } else {
        this.weatherSystem.update(dt, this.weather, nightFactor, preFocusPos, this.viewCullCtx, _camFwdTmp, wxIntensity, fxDensity);
      }

      if (this.photoCamera.active) {
        if (Math.abs(this.camera.fov - this.photoCamera.zoomFov) > 0.1) {
          this.camera.fov = THREE.MathUtils.damp(this.camera.fov, this.photoCamera.zoomFov, 7, dt);
          this.camera.updateProjectionMatrix();
        }
        this.evaluateWildlifeViewfinder();
      } else if (
        !directorActive &&
        this.mode !== 'PILOT' &&
        !(this.mode === 'PEDESTRIAN' && this.cityVehicle === 'CAR') &&
        Math.abs(this.camera.fov - 45) > 0.1
      ) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 45, 7, dt);
        this.camera.updateProjectionMatrix();
      }

      if (directorActive) {
        const subjectPos =
          this.mode === 'PILOT'
            ? this.pilotPos
            : this.mode === 'PEDESTRIAN'
              ? this.cityVehicle === 'CAR'
                ? this.carPos
                : this.cityVehicle === 'BOAT'
                  ? this.boatPos
                  : this.pedPos
              : _vecA.set(0, 1.8, 0);
        this.cinematicDirector.update(
          dt,
          this.elapsed,
          this.scaleView,
          this.mode,
          getCityDefinition(this.activeCity),
          this.camera,
          subjectPos,
          () => {
            this.scaleView = 'CITY';
            this.ensureCityWorldLoaded();
            this.applyScaleVisibility();
          },
          () => {
            this.scaleView = 'GLOBE';
            this.applyScaleVisibility();
          }
        );
      }

      if (this.scaleView === 'CITY') {
        const focusPos =
          this.mode === 'PILOT'
            ? this.pilotPos
            : this.mode === 'PEDESTRIAN'
              ? this.cityVehicle === 'CAR'
                ? this.carPos
                : this.cityVehicle === 'BOAT'
                  ? this.boatPos
                  : this.pedPos
              : this.controls.target;

        const viewportH = this.renderer.domElement.clientHeight || 720;
        this.viewCullCtx.beginFrame(this.camera, PLANET_RADIUS, 'CITY', viewportH, getSharedPbrCacheCount());
        if (this.currentCityWorld) {
          this.viewCullCtx.buildSkylineOccluders(this.currentCityWorld.footprints);
        }

        const windStrength = THREE.MathUtils.lerp(0.32, 1.4, wxIntensity);
        const smoothSwell = THREE.MathUtils.lerp(0.44, 1.38, wxIntensity);
        const simMult = this.timelinePlaying ? THREE.MathUtils.clamp(this.timelineSpeed, -4, 4) : 1;
        const adaptiveNight = THREE.MathUtils.clamp(nightFactor * this.brainOutput.cityEmissiveScale, 0, 1);
        const regionalDir = this.regionalBrain.getDirective();
        _boatFwd.set(Math.sin(this.boatYaw), 0, Math.cos(this.boatYaw));
        const effectiveWaterTier = Math.min(
          this.adaptivePerf.waterTessellationTier,
          lodSnap.waterTessellationCap
        ) as 0 | 1 | 2;
        this.currentCityWorld?.update(
          dt * simMult,
          this.elapsed,
          adaptiveNight,
          this.weather,
          windStrength,
          focusPos,
          this.viewCullCtx,
          this.brainOutput.weatherLightBoost,
          smoothSwell,
          _horizonColor,
          _localSunDir,
          _sunLightColor,
          this.boatPos,
          this.mode === 'PEDESTRIAN' && this.cityVehicle === 'BOAT',
          _boatFwd,
          this.boatSpeed,
          regionalDir.precipitationLevel,
          effectiveWaterTier
        );

        // Adaptive live CubeCamera environment reflection refresh throttled by FrameTimeSmoother & LodStreamingController regimeWeight
        if (
          !this.isSoftwareGl &&
          this.cubeCamera &&
          this.cubeRenderTarget &&
          this.envPmremGen
        ) {
          this.envRefreshTimerSec -= dt;
          if (this.envRefreshTimerSec <= 0) {
            this.envRefreshTimerSec = this.adaptivePerf.envRefreshIntervalSec * lodSnap.envRefreshScale;
            this.cubeCamera.position.set(focusPos.x, Math.max(focusPos.y + 18, 20), focusPos.z);

            const prevPedVis = this.pedestrianRig.group.visible;
            const prevBikeVis = this.bicycleRig.group.visible;
            const prevCarVis = this.carRig.group.visible;
            const prevBoatVis = this.boatRig.group.visible;
            const prevPilotVis = this.pilotRig.group.visible;
            const prevCockpitVis = this.cockpitRig.group.visible;
            this.pedestrianRig.group.visible = false;
            this.bicycleRig.group.visible = false;
            this.carRig.group.visible = false;
            this.boatRig.group.visible = false;
            this.pilotRig.group.visible = false;
            this.cockpitRig.group.visible = false;

            this.cubeCamera.update(this.renderer, this.scene);

            this.pedestrianRig.group.visible = prevPedVis;
            this.bicycleRig.group.visible = prevBikeVis;
            this.carRig.group.visible = prevCarVis;
            this.boatRig.group.visible = prevBoatVis;
            this.pilotRig.group.visible = prevPilotVis;
            this.cockpitRig.group.visible = prevCockpitVis;

            const nextEnv = this.envPmremGen.fromCubemap(this.cubeRenderTarget.texture);
            const prevDyn = this.dynamicEnvTarget;
            this.dynamicEnvTarget = nextEnv;
            this.scene.environment = nextEnv.texture;
            this.scene.environmentIntensity = 0.46;
            prevDyn?.dispose();
          }
        }
        this.streetDetailLayer?.update(this.elapsed, nightFactor, this.weather, focusPos, this.viewCullCtx);
        this.npcCrowd?.update(
          dt,
          this.elapsed,
          focusPos,
          this.viewCullCtx,
          this.regionalBrain.getDirective(),
          this.brainInput.travelMode
        );
        this.cityEvents?.update(
          dt,
          this.elapsed,
          this.weather,
          windStrength,
          focusPos,
          this.mode === 'PILOT',
          this.timelineOffsetHours,
          this.viewCullCtx
        );
        this.cityMobility?.update(dt * simMult, this.elapsed, windStrength, this.viewCullCtx);
        this.annotationsLayer.update(this.elapsed);

        this.passiveSightTimer += dt;
        if (this.passiveSightTimer >= 0.6) {
          this.passiveSightTimer = 0;
          if (this.cityEvents && this.layers.wildlife) {
            const prevCount = this.discoveredSpeciesIds.size;
            const sightRange = this.mode === 'PILOT' ? 70 : 42;
            for (const sp of this.cityEvents.evaluatePassiveSighting(focusPos, sightRange)) {
              this.discoveredSpeciesIds.add(sp.id);
            }
            if (this.discoveredSpeciesIds.size !== prevCount) {
              this.emitSnapshot();
            }
          }
        }
      }
    }

    this.snapshotTimer += dt;
    if (this.snapshotTimer >= 0.25) {
      this.snapshotTimer = 0;
      if (this.scaleView === 'GLOBE') {
        _vecA.copy(this.camera.position).normalize();
        const lat = 90 - THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(_vecA.y, -1, 1)));
        let lon = THREE.MathUtils.radToDeg(Math.atan2(_vecA.z, -_vecA.x)) - 180;
        while (lon < -180) lon += 360;
        while (lon > 180) lon -= 360;
        this.radioService.tuneByGeoCoordinate(lat, lon);
      }
      this.emitSnapshot();
    }
  }

  private updateGlobeEntities(dt: number): void {
    const cloudMult = this.timelinePlaying ? THREE.MathUtils.clamp(this.timelineSpeed, -6, 6) : 1;
    const fleetStep = dt * (this.timelinePlaying ? THREE.MathUtils.clamp(this.timelineSpeed, -4, 4) : 1);
    this.oceanTimeUniform.value = this.elapsed;
    this.cloudShell.rotation.y += dt * 0.009 * cloudMult;
    this.cloudShellOuter.rotation.y += dt * 0.0045 * cloudMult;
    const cloudMat = this.cloudShell.material as THREE.MeshStandardMaterial;
    const cloudOuterMat = this.cloudShellOuter.material as THREE.MeshStandardMaterial;
    cloudMat.opacity = this.weather === 'STORM' ? 0.84 : this.weather === 'RAIN' ? 0.76 : 0.68;
    cloudOuterMat.opacity = this.weather === 'STORM' ? 0.42 : this.weather === 'RAIN' ? 0.34 : 0.26;

    let visibleElements = 0;

    // City beacons: cull strictly by frustum + planet horizon occlusion
    const ringScale = 1.0 + Math.sin(this.elapsed * 2.4) * 0.16;
    for (let i = 0; i < this.cityBeacons.length; i++) {
      const b = this.cityBeacons[i];
      const vis = this.viewCullCtx.isSphereVisible(b.surfacePos, 3.5, true, Infinity, 1.5);
      b.anchor.visible = vis;
      if (vis) {
        visibleElements += 1;
        const activeMult = b.cityId === this.activeCity ? 1.35 : 0.95;
        b.ring.scale.setScalar(ringScale * activeMult);
      }
    }

    // Great-circle orbital flights (advance route in memory; hide GPU mesh outside frustum/horizon)
    for (let i = 0; i < this.orbitalFlights.length; i++) {
      const f = this.orbitalFlights[i];
      f.t = (((f.t + f.speed * fleetStep) % 1) + 1) % 1;
      latLonToVector3(f.startLat, f.startLon, 1, _vecA);
      latLonToVector3(f.endLat, f.endLon, 1, _vecB);
      _vecC.copy(_vecA).lerp(_vecB, f.t).normalize();
      _vecD.copy(_vecC).multiplyScalar(f.altitude);
      const vis = this.viewCullCtx.isSphereVisible(_vecD, 4.5, true, Infinity, 1.5);
      f.mesh.visible = vis;
      if (!vis) continue;

      visibleElements += 1;
      f.mesh.position.copy(_vecD);
      f.mesh.up.copy(_vecC);
      const nextT = Math.min(1, f.t + 0.01);
      _vecD.copy(_vecA).lerp(_vecB, nextT).normalize().multiplyScalar(f.altitude);
      f.mesh.lookAt(_vecD);
    }

    // Orbital ships (advance route in memory; hide GPU mesh outside frustum/horizon)
    for (let i = 0; i < this.orbitalVessels.length; i++) {
      const v = this.orbitalVessels[i];
      v.t = (((v.t + v.speed * fleetStep) % 1) + 1) % 1;
      latLonToVector3(v.startLat, v.startLon, 1, _vecA);
      latLonToVector3(v.endLat, v.endLon, 1, _vecB);
      _vecC.copy(_vecA).lerp(_vecB, v.t).normalize();
      _vecD.copy(_vecC).multiplyScalar(v.altitude);
      const vis = this.viewCullCtx.isSphereVisible(_vecD, 4.0, true, Infinity, 1.5);
      v.mesh.visible = vis;
      if (!vis) continue;

      visibleElements += 1;
      v.mesh.position.copy(_vecD);
      v.mesh.up.copy(_vecC);
      const nextT = Math.min(1, v.t + 0.01);
      _vecD.copy(_vecA).lerp(_vecB, nextT).normalize().multiplyScalar(v.altitude);
      v.mesh.lookAt(_vecD);
    }

    this.viewCullCtx.recordElements(
      visibleElements,
      this.cityBeacons.length + this.orbitalFlights.length + this.orbitalVessels.length
    );
  }

  private getSurfaceGroundY(x: number, z: number): number {
    if (Math.hypot(x, z) < 26.2) return 0.19;
    const blocks = this.currentCityWorld?.sidewalkBlocks;
    if (blocks) {
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        if (Math.abs(x - b.x) < 29.0 && Math.abs(z - b.z) < 29.0) {
          return 0.17;
        }
      }
    }
    return 0.02;
  }

  private resolveCircleAabbCollision(
    x: number,
    z: number,
    radius: number
  ): { x: number; z: number; hitNx: number; hitNz: number; hit: boolean } {
    const colliders = this.currentCityWorld?.colliders ?? [];
    let cx = x;
    let cz = z;
    let hitNx = 0;
    let hitNz = 0;
    let hit = false;

    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < colliders.length; i++) {
        const b = colliders[i];
        const closestX = THREE.MathUtils.clamp(cx, b.minX, b.maxX);
        const closestZ = THREE.MathUtils.clamp(cz, b.minZ, b.maxZ);
        const dx = cx - closestX;
        const dz = cz - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < radius * radius) {
          hit = true;
          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const nz = dz / dist;
            const push = radius - dist;
            cx += nx * push;
            cz += nz * push;
            hitNx += nx;
            hitNz += nz;
          } else {
            // Inside AABB fallback: push toward nearest edge
            const left = Math.abs(cx - b.minX);
            const right = Math.abs(b.maxX - cx);
            const top = Math.abs(cz - b.minZ);
            const bottom = Math.abs(b.maxZ - cz);
            const minEdge = Math.min(left, right, top, bottom);
            if (minEdge === left) {
              cx = b.minX - radius;
              hitNx -= 1;
            } else if (minEdge === right) {
              cx = b.maxX + radius;
              hitNx += 1;
            } else if (minEdge === top) {
              cz = b.minZ - radius;
              hitNz -= 1;
            } else {
              cz = b.maxZ + radius;
              hitNz += 1;
            }
          }
        }
      }
    }

    const nLen = Math.hypot(hitNx, hitNz);
    if (nLen > 1e-4) {
      hitNx /= nLen;
      hitNz /= nLen;
    }

    // Clamp away from coastal shoreline / river so land actors stay cleanly on boardwalk/streets
    const city = getCityDefinition(this.activeCity);
    let minX = -456;
    let maxX = 456;
    let minZ = -456;
    let maxZ = 456;
    if (city.hasCoastline) {
      if (city.coastSide === 'south') maxZ = 298 - radius;
      else if (city.coastSide === 'east') maxX = 298 - radius;
      else if (city.coastSide === 'west') minX = -298 + radius;
    } else {
      maxZ = 290 - radius;
    }
    cx = THREE.MathUtils.clamp(cx, minX, maxX);
    cz = THREE.MathUtils.clamp(cz, minZ, maxZ);

    return { x: cx, z: cz, hitNx, hitNz, hit };
  }

  private resolveCameraAntiClip(targetPos: THREE.Vector3, camPos: THREE.Vector3, minGroundY: number): void {
    const footprints = this.currentCityWorld?.footprints;
    if (footprints && footprints.length > 0) {
      const dx = camPos.x - targetPos.x;
      const dy = camPos.y - targetPos.y;
      const dz = camPos.z - targetPos.z;
      let bestT = 1.0;

      for (let i = 0; i < footprints.length; i++) {
        const b = footprints[i];
        const minX = b.x - b.w * 0.54 - 0.45;
        const maxX = b.x + b.w * 0.54 + 0.45;
        const minY = 0;
        const maxY = b.h + 1.0;
        const minZ = b.z - b.d * 0.54 - 0.45;
        const maxZ = b.z + b.d * 0.54 + 0.45;

        let tmin = 0;
        let tmax = bestT;

        const axes: Array<[number, number, number, number]> = [
          [targetPos.x, dx, minX, maxX],
          [targetPos.y, dy, minY, maxY],
          [targetPos.z, dz, minZ, maxZ],
        ];
        let intersected = true;
        for (let a = 0; a < 3; a++) {
          const [orig, dir, bmin, bmax] = axes[a];
          if (Math.abs(dir) < 1e-6) {
            if (orig < bmin || orig > bmax) {
              intersected = false;
              break;
            }
          } else {
            let t1 = (bmin - orig) / dir;
            let t2 = (bmax - orig) / dir;
            if (t1 > t2) {
              const tmp = t1;
              t1 = t2;
              t2 = tmp;
            }
            tmin = Math.max(tmin, t1);
            tmax = Math.min(tmax, t2);
            if (tmin > tmax) {
              intersected = false;
              break;
            }
          }
        }

        if (intersected && tmin > 0.05 && tmin < bestT) {
          bestT = tmin;
        }
      }

      if (bestT < 1.0) {
        const pulled = Math.max(0.24, bestT * 0.88);
        camPos.set(
          targetPos.x + dx * pulled,
          targetPos.y + dy * pulled,
          targetPos.z + dz * pulled
        );
      }
    }

    if (camPos.y < minGroundY) {
      camPos.y = minGroundY;
    }
  }

  private getBuildingClearanceAt(x: number, z: number): number {
    const footprints = this.currentCityWorld?.footprints;
    if (!footprints) return 10;
    let floorY = 10;
    for (let i = 0; i < footprints.length; i++) {
      const b = footprints[i];
      if (Math.abs(x - b.x) < b.w * 0.62 + 3.0 && Math.abs(z - b.z) < b.d * 0.62 + 3.0) {
        floorY = Math.max(floorY, b.h + 4.5);
      }
    }
    return floorY;
  }

  private updatePilotFlight(dt: number, skipCamera = false): void {
    const rhoRatio = THREE.MathUtils.clamp(this.physics5D.metrics.airDensityKgM3 / 1.201, 0.45, 2.0);
    const gScale = this.physics5D.config.gravityScale;
    const maxYawRate = 1.1 * (0.75 + 0.25 * rhoRatio);
    const maxPitchRate = 1.05 * (0.75 + 0.25 * rhoRatio);

    const bankLeft = this.isInputActive('KeyA') || this.isInputActive('ArrowLeft');
    const bankRight = this.isInputActive('KeyD') || this.isInputActive('ArrowRight');
    const pitchUp = this.isInputActive('KeyW') || this.isInputActive('ArrowUp');
    const pitchDown = this.isInputActive('KeyS') || this.isInputActive('ArrowDown');
    const rudderLeft = this.isInputActive('KeyQ');
    const rudderRight = this.isInputActive('KeyE');
    const levelHold = this.isInputActive('Space');
    const boost = this.isInputActive('ShiftLeft') || this.isInputActive('ShiftRight');
    const airbrake = this.isInputActive('ControlLeft') || this.isInputActive('KeyZ');

    // Smooth roll, pitch & coordinated bank-to-turn yaw (assisted by CentralBrain GNSS/storm trim)
    const navTrimBoost = 1 + this.brainOutput.navStabilizationFactor * 0.65;
    const targetRoll = levelHold ? 0 : (bankLeft ? 0.52 : 0) - (bankRight ? 0.52 : 0);
    this.pilotRoll = THREE.MathUtils.damp(this.pilotRoll, targetRoll, 5.2 * navTrimBoost, dt);

    const rollTurnYaw = Math.sin(this.pilotRoll) * maxYawRate * 1.12;
    const rudderInput = (rudderLeft ? 0.65 : 0) - (rudderRight ? 0.65 : 0);
    const desiredYawVel = rollTurnYaw + rudderInput * maxYawRate;
    this.pilotYawVel = THREE.MathUtils.damp(this.pilotYawVel, desiredYawVel, 6.5, dt);
    this.pilotYaw += this.pilotYawVel * dt;

    let desiredPitchVel = 0;
    if (levelHold) {
      this.pilotPitch = THREE.MathUtils.damp(this.pilotPitch, 0, 5.5, dt);
    } else if (pitchUp) {
      desiredPitchVel = maxPitchRate;
    } else if (pitchDown) {
      desiredPitchVel = -maxPitchRate;
    } else {
      // Gentle trim stabilization toward level horizon without fighting climbs
      this.pilotPitch = THREE.MathUtils.damp(this.pilotPitch, 0, 1.35 * navTrimBoost, dt);
    }
    this.pilotPitchVel = THREE.MathUtils.damp(this.pilotPitchVel, desiredPitchVel, 7.5, dt);
    this.pilotPitch = THREE.MathUtils.clamp(this.pilotPitch + this.pilotPitchVel * dt, -0.52, 0.52);

    const targetSpeed = boost ? 92 : airbrake ? 28 : 54;
    this.pilotSpeed = THREE.MathUtils.damp(this.pilotSpeed, targetSpeed, 2.8, dt);

    // Move aircraft forward along yaw/pitch + 5D thermodynamic updrafts & gravity load
    const cosP = Math.cos(this.pilotPitch);
    const fwdX = Math.sin(this.pilotYaw) * cosP;
    const fwdY = Math.sin(this.pilotPitch);
    const fwdZ = Math.cos(this.pilotYaw) * cosP;

    const thermalLift = this.physics5D.metrics.thermalUpdraftMps * 0.85;
    const gravLoad = (gScale - 1.0) * 3.0;

    this.pilotPos.x += fwdX * this.pilotSpeed * dt;
    this.pilotPos.y += (fwdY * this.pilotSpeed * (0.72 + 0.28 * rhoRatio) + thermalLift - gravLoad) * dt;
    this.pilotPos.z += fwdZ * this.pilotSpeed * dt;

    // Building rooftop cushion + wide metropolitan perimeter turnback
    const minClearance = this.getBuildingClearanceAt(this.pilotPos.x, this.pilotPos.z);
    if (this.pilotPos.y < minClearance) {
      this.pilotPos.y = THREE.MathUtils.damp(this.pilotPos.y, minClearance, 8, dt);
      if (this.pilotPitch < 0) {
        this.pilotPitch = THREE.MathUtils.damp(this.pilotPitch, 0.08, 6, dt);
      }
    }
    this.pilotPos.y = THREE.MathUtils.clamp(this.pilotPos.y, 7.5, 380);

    const horizDist = Math.hypot(this.pilotPos.x, this.pilotPos.z);
    if (horizDist > 740) {
      const toCenterYaw = Math.atan2(-this.pilotPos.x, -this.pilotPos.z);
      let dYaw = toCenterYaw - this.pilotYaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      this.pilotYaw += dYaw * Math.min(1, dt * 1.4);
    }

    this.pilotRig.group.position.copy(this.pilotPos);
    this.pilotRig.group.rotation.set(-this.pilotPitch, this.pilotYaw, -this.pilotRoll, 'YXZ');
    this.pilotRig.propeller.rotation.z += dt * (boost ? 48 : airbrake ? 18 : 30);

    // Update wingtip contrail ribbons (pre-allocated Float32Array buffers)
    this.pilotRig.leftTrailAnchor.getWorldPosition(_vecA);
    this.pilotRig.rightTrailAnchor.getWorldPosition(_vecB);
    this.leftTrailPoints.push(_vecA.clone());
    this.rightTrailPoints.push(_vecB.clone());
    if (this.leftTrailPoints.length > 36) this.leftTrailPoints.shift();
    if (this.rightTrailPoints.length > 36) this.rightTrailPoints.shift();
    const leftAttr = this.leftTrailLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.leftTrailPoints.length; i++) {
      const p = this.leftTrailPoints[i];
      leftAttr.setXYZ(i, p.x, p.y, p.z);
    }
    leftAttr.needsUpdate = true;
    this.leftTrailLine.geometry.setDrawRange(0, this.leftTrailPoints.length);

    const rightAttr = this.rightTrailLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.rightTrailPoints.length; i++) {
      const p = this.rightTrailPoints[i];
      rightAttr.setXYZ(i, p.x, p.y, p.z);
    }
    rightAttr.needsUpdate = true;
    this.rightTrailLine.geometry.setDrawRange(0, this.rightTrailPoints.length);

    if (skipCamera) return;

    // Smooth blend between external chase camera and unobstructed 3D Cockpit
    const prevShowCockpit = this.cockpitRig.group.visible;
    this.cockpitBlend = THREE.MathUtils.damp(this.cockpitBlend, this.cockpitView ? 1 : 0, 7.5, dt);
    const shouldShowCockpit = this.cockpitView || this.cockpitBlend > 0.48;
    if (shouldShowCockpit !== prevShowCockpit) {
      this.pilotRig.group.visible = !shouldShowCockpit;
      this.cockpitRig.group.visible = shouldShowCockpit;
    }

    // Desired exterior chase pose (with anti-clipping)
    const camBack = 18.5 + (this.pilotSpeed - 54) * 0.1;
    const camUp = 5.4;
    const extCamX = this.pilotPos.x - Math.sin(this.pilotYaw) * camBack;
    const extCamY = this.pilotPos.y + camUp - Math.sin(this.pilotPitch) * 3.2;
    const extCamZ = this.pilotPos.z - Math.cos(this.pilotYaw) * camBack;
    _camDesired.set(extCamX, extCamY, extCamZ);
    this.resolveCameraAntiClip(this.pilotPos, _camDesired, 2.2);

    const extLookX = this.pilotPos.x + fwdX * 24;
    const extLookY = this.pilotPos.y + fwdY * 12;
    const extLookZ = this.pilotPos.z + fwdZ * 24;

    // Desired cockpit eye pose (cleanly positioned ahead of canopy struts, clear horizon)
    const cockCamX = this.pilotPos.x + fwdX * 1.25;
    const cockCamY = this.pilotPos.y + 0.68 + fwdY * 0.35;
    const cockCamZ = this.pilotPos.z + fwdZ * 1.25;
    const cockLookX = this.pilotPos.x + fwdX * 75;
    const cockLookY = this.pilotPos.y + 0.45 + fwdY * 75;
    const cockLookZ = this.pilotPos.z + fwdZ * 75;

    const b = this.cockpitBlend;
    const targetCamX = THREE.MathUtils.lerp(_camDesired.x, cockCamX, b);
    const targetCamY = THREE.MathUtils.lerp(_camDesired.y, cockCamY, b);
    const targetCamZ = THREE.MathUtils.lerp(_camDesired.z, cockCamZ, b);

    const smoothCamX = this.inputSmoother.posX.update(targetCamX);
    const smoothCamY = this.inputSmoother.posY.update(targetCamY);
    const smoothCamZ = this.inputSmoother.posZ.update(targetCamZ);

    if (b > 0.85) {
      this.camera.position.set(targetCamX, targetCamY, targetCamZ);
    } else {
      const posRegime = Math.max(
        this.inputSmoother.posX.regimeWeight,
        this.inputSmoother.posY.regimeWeight,
        this.inputSmoother.posZ.regimeWeight
      );
      const followRate =
        (this.camTransitionRemaining > 0 ? 5.8 : 9.2 + posRegime * 3.5) *
        (1 - this.brainOutput.cameraAnticipationWeight * 0.42);
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, smoothCamX, followRate, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, smoothCamY, followRate, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, smoothCamZ, followRate, dt);
    }
    if (this.camTransitionRemaining > 0) {
      this.camTransitionRemaining = Math.max(0, this.camTransitionRemaining - dt);
    }

    _lookDesired.set(
      THREE.MathUtils.lerp(extLookX, cockLookX, b),
      THREE.MathUtils.lerp(extLookY, cockLookY, b),
      THREE.MathUtils.lerp(extLookZ, cockLookZ, b)
    );
    this.camera.lookAt(_lookDesired);

    const smoothRoll = this.inputSmoother.yaw.updateCyclic(this.pilotRoll, Math.PI * 2);
    if (b > 0.05) {
      this.camera.rotateZ(-smoothRoll * 0.42 * b);
    }

    const inCloudLayer = this.pilotPos.y >= 78 && this.pilotPos.y <= 145;
    const wxEnabled = this.layers.cockpitWeather;
    const stormWeight = this.brainOutput.weatherIntensity;
    const cloudWeight = inCloudLayer ? 0.42 : 0;
    const wxIntensity = wxEnabled ? Math.min(1, stormWeight + cloudWeight * 0.55) : 0;

    // Gentle, comfortable visual flight turbulence during storm/rain (dampened by GNSS/storm stabilization & telemetry speed)
    const smoothSpeedRatio = THREE.MathUtils.clamp(this.inputSmoother.telemetry.value / (92 * 3.6), 0.25, 1.0);
    const turbAmp = stormWeight * (1 - this.brainOutput.navStabilizationFactor * 0.32) * (0.7 + 0.3 * smoothSpeedRatio);
    if (turbAmp > 0.08 && !this.cockpitRig.group.visible) {
      this.camera.position.y += Math.sin(this.elapsed * 5.8) * 0.032 * turbAmp;
      this.camera.rotateZ(Math.cos(this.elapsed * 4.4) * 0.008 * turbAmp);
    }

    if (!wxEnabled) {
      this.cockpitWxStatus = 'Cockpit WX desactivado';
    } else if (this.weather === 'STORM') {
      this.cockpitWxStatus = inCloudLayer ? 'Tormenta en nubes · Gotas y bruma' : 'Tormenta · Gotas en parabrisas';
    } else if (this.weather === 'RAIN') {
      this.cockpitWxStatus = inCloudLayer ? 'Nubes húmedas · Lluvia ligera' : 'Lluvia · Parabrisas húmedo';
    } else if (inCloudLayer) {
      this.cockpitWxStatus = 'Cruzando nubes · Bruma sutil';
    } else {
      this.cockpitWxStatus = 'Despejado · Cabina limpia';
    }

    if (this.cockpitRig.group.visible) {
      const microTurb = wxEnabled && wxIntensity > 0.15 ? Math.sin(this.elapsed * 7.8) * 0.014 * wxIntensity : 0;
      this.camera.position.y += microTurb;
      this.camera.rotateZ(microTurb * 0.72);

      this.cockpitRig.group.position.copy(this.camera.position);
      this.cockpitRig.group.quaternion.copy(this.camera.quaternion);
      this.cockpitRig.horizonIndicator.rotation.z = this.pilotRoll;
      this.cockpitRig.horizonIndicator.position.y = -0.4 - THREE.MathUtils.clamp(this.pilotPitch * 0.06, -0.04, 0.04);

      if (wxEnabled && (stormWeight > 0.04 || inCloudLayer)) {
        const rainTarget = stormWeight * 0.34 + (this.weather === 'CLEAR' && inCloudLayer ? 0.05 : 0);
        const mistTarget = Math.min(0.30, (inCloudLayer ? 0.22 : 0) + stormWeight * 0.12);
        this.cockpitRig.wxRainMat.opacity = THREE.MathUtils.damp(this.cockpitRig.wxRainMat.opacity, rainTarget, 4.5, dt);
        this.cockpitRig.wxMistMat.opacity = THREE.MathUtils.damp(this.cockpitRig.wxMistMat.opacity, mistTarget, 3.8, dt);
        this.cockpitRig.wxRainTex.offset.y = (this.cockpitRig.wxRainTex.offset.y - dt * (1.2 + this.pilotSpeed * 0.025)) % 1;
        this.cockpitRig.wxRainTex.offset.x = Math.sin(this.elapsed * 2.2) * 0.04 - this.pilotRoll * 0.12;
      } else {
        this.cockpitRig.wxRainMat.opacity = THREE.MathUtils.damp(this.cockpitRig.wxRainMat.opacity, 0, 5, dt);
        this.cockpitRig.wxMistMat.opacity = THREE.MathUtils.damp(this.cockpitRig.wxMistMat.opacity, 0, 4, dt);
      }
    } else {
      this.cockpitRig.wxRainMat.opacity = 0;
      this.cockpitRig.wxMistMat.opacity = 0;
    }

    const smoothAirspeedMps = this.inputSmoother.telemetry.value / 3.6;
    const speedFovBoost = THREE.MathUtils.clamp((smoothAirspeedMps - 54) / 38, -0.5, 1.0) * 6.5;
    const baseFov = (this.cockpitView ? 58 : 48.5) + speedFovBoost;
    const targetFov = this.photoCamera.active ? this.photoCamera.zoomFov : baseFov;
    const smoothedFov = this.inputSmoother.fov.update(targetFov);
    if (Math.abs(this.camera.fov - smoothedFov) > 0.05) {
      this.camera.fov = smoothedFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private evaluateWildlifeViewfinder(): void {
    const targets = this.cityEvents?.getWildlifeTargets();
    if (!targets || targets.length === 0) {
      this.photoCamera.targetedSpecies = null;
      this.photoCamera.targetDistanceMeters = null;
      return;
    }

    let bestScore = Infinity;
    let bestTarget: (typeof targets)[number] | null = null;
    let bestDist = 0;

    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      t.object.getWorldPosition(_vecA);
      const dist = this.camera.position.distanceTo(_vecA);
      _vecB.copy(_vecA).project(this.camera);

      // Must be in front of camera and near center reticle
      if (_vecB.z >= -1 && _vecB.z <= 1) {
        const ndcDist = Math.hypot(_vecB.x, _vecB.y);
        if (ndcDist < 0.28 && dist < 420) {
          const score = ndcDist + dist * 0.0005;
          if (score < bestScore) {
            bestScore = score;
            bestTarget = t;
            bestDist = dist;
          }
        }
      }
    }

    this.photoCamera.targetedSpecies = bestTarget ? bestTarget.species : null;
    this.photoCamera.targetDistanceMeters = bestTarget ? Math.round(bestDist) : null;
  }

  private syncSurfaceFollowCamera(
    dt: number,
    focusX: number,
    focusY: number,
    focusZ: number,
    actorYaw: number,
    autoFollowRate: number,
    defaultDist: number,
    defaultHeight: number,
    minGroundY: number
  ): void {
    const prevTx = this.controls.target.x;
    const prevTy = this.controls.target.y;
    const prevTz = this.controls.target.z;

    if (Math.hypot(focusX - this.inputSmoother.posX.value, focusZ - this.inputSmoother.posZ.value) > 24) {
      this.inputSmoother.posX.reset(focusX);
      this.inputSmoother.posY.reset(focusY);
      this.inputSmoother.posZ.reset(focusZ);
    }

    const sx = this.inputSmoother.posX.update(focusX);
    const sy = this.inputSmoother.posY.update(focusY);
    const sz = this.inputSmoother.posZ.update(focusZ);

    const posRegime = Math.max(this.inputSmoother.posX.regimeWeight, this.inputSmoother.posZ.regimeWeight);
    const targetFollowRate = (this.camTransitionRemaining > 0 ? 7.2 : 12.5) + posRegime * 5.0;
    this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, sx, targetFollowRate, dt);
    this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, sy, targetFollowRate, dt);
    this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, sz, targetFollowRate, dt);

    const transitioning = this.camTransitionRemaining > 0;
    if (transitioning) {
      this.camTransitionRemaining = Math.max(0, this.camTransitionRemaining - dt);
      _camDesired.set(
        sx - Math.sin(actorYaw) * defaultDist,
        sy + defaultHeight,
        sz - Math.cos(actorYaw) * defaultDist
      );
      this.resolveCameraAntiClip(this.controls.target, _camDesired, minGroundY);
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camDesired.x, 6.2, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camDesired.y, 6.2, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camDesired.z, 6.2, dt);
      _vecA.copy(this.camera.position).sub(this.controls.target);
      const dist = Math.max(0.5, _vecA.length());
      this.inputSmoother.yaw.updateCyclic(Math.atan2(_vecA.x, _vecA.z), Math.PI * 2);
      this.inputSmoother.pitch.update(Math.acos(THREE.MathUtils.clamp(_vecA.y / dist, -1, 1)));
    } else {
      this.camera.position.x += this.controls.target.x - prevTx;
      this.camera.position.y += this.controls.target.y - prevTy;
      this.camera.position.z += this.controls.target.z - prevTz;

      _vecA.copy(this.camera.position).sub(this.controls.target);
      const offsetDist = _vecA.length();
      const horizLen = Math.hypot(_vecA.x, _vecA.z);
      if (offsetDist > 0.5 && horizLen > 0.35) {
        const curAz = Math.atan2(_vecA.x, _vecA.z);
        const curPolar = Math.acos(THREE.MathUtils.clamp(_vecA.y / offsetDist, -1, 1));
        let desiredAz = curAz;

        // Gentle chase alignment behind vehicle when moving and not actively mouse-dragging
        if (autoFollowRate > 0 && !this.userOrbitDragging) {
          const aimAz = actorYaw + Math.PI;
          let dAz = aimAz - curAz;
          while (dAz > Math.PI) dAz -= Math.PI * 2;
          while (dAz < -Math.PI) dAz += Math.PI * 2;
          const yawAuthority = autoFollowRate * (0.85 + 0.45 * this.inputSmoother.yaw.regimeWeight);
          desiredAz = curAz + dAz * Math.min(1, yawAuthority * dt);
        }

        // Keyboard Q/E camera orbit assist
        const qHeld = this.isInputActive('KeyQ');
        const eHeld = this.isInputActive('KeyE');
        if (qHeld || eHeld) {
          const yawRegimeBoost = 1.0 + 0.35 * this.inputSmoother.yaw.regimeWeight;
          desiredAz += ((qHeld ? 1 : 0) - (eHeld ? 1 : 0)) * 1.9 * yawRegimeBoost * dt;
        }

        const smoothAz = this.inputSmoother.yaw.updateCyclic(desiredAz, Math.PI * 2);
        const smoothPolar = this.inputSmoother.pitch.update(curPolar);
        const lookRegime = Math.max(this.inputSmoother.yaw.regimeWeight, this.inputSmoother.pitch.regimeWeight);
        this.controls.rotateSpeed = 0.62 + 0.34 * lookRegime;
        this.controls.dampingFactor = 0.055 + 0.055 * lookRegime;

        if (!this.userOrbitDragging) {
          const sinP = Math.sin(smoothPolar);
          const cosP = Math.cos(smoothPolar);
          this.camera.position.set(
            this.controls.target.x + Math.sin(smoothAz) * sinP * offsetDist,
            this.controls.target.y + cosP * offsetDist,
            this.controls.target.z + Math.cos(smoothAz) * sinP * offsetDist
          );
        }
      }

      this.resolveCameraAntiClip(this.controls.target, this.camera.position, minGroundY);
    }

    if (transitioning) {
      const prevDamp = this.controls.enableDamping;
      this.controls.enableDamping = false;
      this.controls.update();
      this.controls.enableDamping = prevDamp;
    } else {
      this.controls.update();
    }
  }

  private updateCar(dt: number, skipCamera = false): void {
    const throttle = (this.isInputActive('KeyW') || this.isInputActive('ArrowUp') ? 1 : 0) -
      (this.isInputActive('KeyS') || this.isInputActive('ArrowDown') ? 1 : 0);
    const steerInput = (this.isInputActive('KeyA') || this.isInputActive('ArrowLeft') ? 1 : 0) -
      (this.isInputActive('KeyD') || this.isInputActive('ArrowRight') ? 1 : 0);
    const handbrake = this.isInputActive('Space');
    const sport = this.isInputActive('ShiftLeft') || this.isInputActive('ShiftRight');

    const maxFwd = sport ? 50 : 36;
    const maxRev = -12;
    const accelRate = sport ? 28 : 20;

    const prevSpeed = this.carSpeed;
    if (handbrake) {
      this.carSpeed = THREE.MathUtils.damp(this.carSpeed, 0, 7.5, dt);
    } else if (throttle > 0) {
      this.carSpeed = Math.min(maxFwd, this.carSpeed + accelRate * dt);
    } else if (throttle < 0) {
      const decel = this.carSpeed > 0.5 ? 36 : 14;
      this.carSpeed = Math.max(maxRev, this.carSpeed - decel * dt);
    } else {
      this.carSpeed = THREE.MathUtils.damp(this.carSpeed, 0, 2.2, dt);
    }

    const longAccel = (this.carSpeed - prevSpeed) / Math.max(dt, 0.001);

    // Speed-progressive Ackermann steering: agile at low speed, stable at high speed
    const speedNorm = Math.min(1, Math.abs(this.carSpeed) / maxFwd);
    const maxSteerAngle = THREE.MathUtils.lerp(0.56, 0.24, speedNorm);
    const desiredSteer = steerInput * maxSteerAngle;
    this.carSteer = THREE.MathUtils.damp(this.carSteer, desiredSteer, steerInput !== 0 ? 9 : 11, dt);

    const wheelbase = 2.55;
    if (Math.abs(this.carSpeed) > 0.25) {
      const turnRate = (this.carSpeed / wheelbase) * Math.tan(this.carSteer) * (handbrake ? 1.25 : 0.88);
      this.carYaw += turnRate * dt;
    }

    const fwdX = Math.sin(this.carYaw);
    const fwdZ = Math.cos(this.carYaw);
    const nextX = this.carPos.x + fwdX * this.carSpeed * dt;
    const nextZ = this.carPos.z + fwdZ * this.carSpeed * dt;

    const resolved = this.resolveCircleAabbCollision(nextX, nextZ, 1.65);
    this.carPos.x = resolved.x;
    this.carPos.z = resolved.z;
    if (resolved.hit) {
      // Softly deflect speed along wall normal
      const vn = fwdX * resolved.hitNx + fwdZ * resolved.hitNz;
      if (vn * this.carSpeed < 0) {
        this.carSpeed *= 0.65;
      }
    }
    this.carPos.y = THREE.MathUtils.damp(this.carPos.y, 0.02, 12, dt);

    // Suspension pitch & cornering roll
    const targetPitch = THREE.MathUtils.clamp(-longAccel * 0.0022, -0.055, 0.055);
    const targetRoll = THREE.MathUtils.clamp(-this.carSpeed * this.carSteer * 0.0075, -0.09, 0.09);
    this.carPitch = THREE.MathUtils.damp(this.carPitch, targetPitch, 9, dt);
    this.carRoll = THREE.MathUtils.damp(this.carRoll, targetRoll, 9, dt);

    this.carRig.group.position.copy(this.carPos);
    this.carRig.group.rotation.set(0, this.carYaw, 0);
    this.carRig.chassisPivot.rotation.set(this.carPitch, 0, this.carRoll);
    this.carRig.frontLeftSteer.rotation.y = this.carSteer * 0.85;
    this.carRig.frontRightSteer.rotation.y = this.carSteer * 0.85;

    this.carWheelSpin += (this.carSpeed / 0.28) * dt;
    for (let i = 0; i < this.carRig.wheels.length; i++) {
      this.carRig.wheels[i].rotation.x = this.carWheelSpin;
    }

    // Active headlights at night/rain/storm + bright brake lights
    const lightsOn = this.carLightsOverride ?? (this.currentNightFactor > 0.28 || this.brainOutput.weatherLightBoost > 0.22);
    this.carRig.beamGroup.visible = lightsOn;
    this.carRig.headlightMat.emissiveIntensity = lightsOn ? 2.8 : 0.45;
    const braking = handbrake || (throttle < 0 && this.carSpeed > 0.4);
    this.carRig.taillightMat.emissiveIntensity = braking ? 3.2 : lightsOn ? 1.5 : 0.65;

    if (skipCamera) return;

    const smoothCarSpeedNorm = THREE.MathUtils.clamp(
      Math.abs(this.inputSmoother.telemetry.value / 3.6) / maxFwd,
      0,
      1
    );
    const chaseDist = 9.5 + smoothCarSpeedNorm * 2.8;
    this.syncSurfaceFollowCamera(
      dt,
      this.carPos.x,
      this.carPos.y + 1.35,
      this.carPos.z,
      this.carYaw,
      Math.abs(this.carSpeed) > 1.2 ? 3.4 : 0,
      chaseDist,
      3.3,
      0.85
    );

    const targetFov = this.photoCamera.active ? this.photoCamera.zoomFov : 45 + smoothCarSpeedNorm * 8.5;
    const smoothedFov = this.inputSmoother.fov.update(targetFov);
    if (Math.abs(this.camera.fov - smoothedFov) > 0.05) {
      this.camera.fov = smoothedFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private updateBoat(dt: number, skipCamera = false): void {
    const throttle = (this.isInputActive('KeyW') || this.isInputActive('ArrowUp') ? 1 : 0) -
      (this.isInputActive('KeyS') || this.isInputActive('ArrowDown') ? 1 : 0);
    const rudderInput = (this.isInputActive('KeyA') || this.isInputActive('ArrowLeft') ? 1 : 0) -
      (this.isInputActive('KeyD') || this.isInputActive('ArrowRight') ? 1 : 0);
    const brake = this.isInputActive('Space');
    const boost = this.isInputActive('ShiftLeft') || this.isInputActive('ShiftRight');

    const maxSpeed = boost ? 34 : 24;
    const targetSpeed = brake ? 0 : throttle > 0 ? maxSpeed : throttle < 0 ? -9 : 0;
    // Nautical inertia: gradual throttle build-up & lingering glide when off-throttle
    const speedRate = throttle !== 0 ? 2.1 : brake ? 3.2 : 0.85;
    this.boatSpeed = THREE.MathUtils.damp(this.boatSpeed, targetSpeed, speedRate, dt);

    this.boatRudder = THREE.MathUtils.damp(this.boatRudder, rudderInput * 0.65, 5.5, dt);
    const turnAuthority = 0.45 + 0.55 * Math.min(1, Math.abs(this.boatSpeed) / 14);
    const reverseSign = this.boatSpeed < -0.5 ? -1 : 1;
    this.boatYaw += this.boatRudder * 1.45 * turnAuthority * reverseSign * dt;

    const fwdX = Math.sin(this.boatYaw);
    const fwdZ = Math.cos(this.boatYaw);
    let nextX = this.boatPos.x + fwdX * this.boatSpeed * dt;
    let nextZ = this.boatPos.z + fwdZ * this.boatSpeed * dt;

    // Navigable 1:1 harbor / sea / inland river boundaries
    const city = getCityDefinition(this.activeCity);
    let minX = -520;
    let maxX = 520;
    let minZ = 302;
    let maxZ = 468;
    if (city.hasCoastline) {
      if (city.coastSide === 'south') {
        minX = -520;
        maxX = 520;
        minZ = 314;
        maxZ = 720;
      } else if (city.coastSide === 'east') {
        minX = 314;
        maxX = 720;
        minZ = -520;
        maxZ = 520;
      } else if (city.coastSide === 'west') {
        minX = -720;
        maxX = -314;
        minZ = -520;
        maxZ = 520;
      }
    }

    if (nextX < minX || nextX > maxX || nextZ < minZ || nextZ > maxZ) {
      nextX = THREE.MathUtils.clamp(nextX, minX, maxX);
      nextZ = THREE.MathUtils.clamp(nextZ, minZ, maxZ);
      this.boatSpeed *= 0.72;
    }

    const swell = THREE.MathUtils.lerp(0.44, 1.38, this.brainOutput.weatherIntensity);
    const waveAmpScale = city.hasCoastline ? 1.0 : 0.58;
    const waveHeave = sampleOceanWaveHeight(nextX, nextZ, this.elapsed, swell, _waveNormal) * waveAmpScale;
    const bowH = sampleOceanWaveHeight(nextX + fwdX * 2.2, nextZ + fwdZ * 2.2, this.elapsed, swell) * waveAmpScale;
    const sternH = sampleOceanWaveHeight(nextX - fwdX * 2.2, nextZ - fwdZ * 2.2, this.elapsed, swell) * waveAmpScale;
    const rightX = fwdZ;
    const rightZ = -fwdX;
    const stbH = sampleOceanWaveHeight(nextX + rightX * 1.1, nextZ + rightZ * 1.1, this.elapsed, swell) * waveAmpScale;
    const portH = sampleOceanWaveHeight(nextX - rightX * 1.1, nextZ - rightZ * 1.1, this.elapsed, swell) * waveAmpScale;

    this.boatPos.set(nextX, -0.26 + waveHeave, nextZ);

    const smoothBoatSpeedMps =
      Math.sign(this.boatSpeed || 1) * Math.min(maxSpeed, Math.abs(this.inputSmoother.telemetry.value / 3.6));
    const waveStab = 1 - this.brainOutput.navStabilizationFactor * 0.28;
    const waveRoll = Math.atan2(portH - stbH, 2.2) * waveStab * 0.85;
    const turnRoll = -this.boatRudder * (smoothBoatSpeedMps / maxSpeed) * 0.14;
    const waveSlopePitch = -Math.atan2(bowH - sternH, 4.4) * waveStab * 0.85;
    const planingPitch = -THREE.MathUtils.clamp(smoothBoatSpeedMps / maxSpeed, -0.3, 1) * 0.068 + waveSlopePitch;

    this.boatRoll = THREE.MathUtils.damp(this.boatRoll, waveRoll + turnRoll, 6, dt);
    this.boatPitch = THREE.MathUtils.damp(this.boatPitch, planingPitch, 6, dt);

    this.boatRig.group.position.copy(this.boatPos);
    this.boatRig.group.rotation.set(0, this.boatYaw, 0);
    this.boatRig.hullPivot.rotation.set(this.boatPitch, 0, this.boatRoll);

    const speedRatio = THREE.MathUtils.clamp(Math.abs(this.boatSpeed) / 24, 0, 1.2);
    this.boatRig.wakeMesh.scale.set(0.75 + speedRatio * 0.45, 1, 0.35 + speedRatio * 1.15);
    const wakeMat = this.boatRig.wakeMesh.material as THREE.MeshBasicMaterial;
    wakeMat.opacity = 0.06 + speedRatio * 0.34;
    const waveImpact = Math.max(0, (1 - _waveNormal.y) * 28 + Math.max(0, bowH - sternH) * 0.9);
    this.boatRig.updateSpray(dt, this.boatSpeed, waveImpact, this.boatRudder);
    this.boatRig.navGlowMat.emissiveIntensity =
      this.currentNightFactor > 0.25 || this.brainOutput.weatherLightBoost > 0.25 ? 2.4 : 0.75;

    if (skipCamera) return;

    this.syncSurfaceFollowCamera(
      dt,
      this.boatPos.x,
      this.boatPos.y + 1.45,
      this.boatPos.z,
      this.boatYaw,
      Math.abs(this.boatSpeed) > 1.2 ? 2.4 : 0,
      14.5 + Math.min(2.4, Math.abs(smoothBoatSpeedMps) * 0.08),
      4.6,
      0.85
    );

    const boatTargetFov = this.photoCamera.active
      ? this.photoCamera.zoomFov
      : 45 + THREE.MathUtils.clamp(Math.abs(smoothBoatSpeedMps) / maxSpeed, 0, 1) * 6.5;
    const smoothedBoatFov = this.inputSmoother.fov.update(boatTargetFov);
    if (Math.abs(this.camera.fov - smoothedBoatFov) > 0.05) {
      this.camera.fov = smoothedBoatFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private updatePedestrian(dt: number, skipCamera = false): void {
    if (this.cityVehicle === 'CAR') {
      this.updateCar(dt, skipCamera);
      return;
    }
    if (this.cityVehicle === 'BOAT') {
      this.updateBoat(dt, skipCamera);
      return;
    }

    // Camera-relative movement on city streets & plazas with smooth inertia
    let moveForward = 0;
    let moveRight = 0;
    if (this.isInputActive('KeyW') || this.isInputActive('ArrowUp')) moveForward += 1;
    if (this.isInputActive('KeyS') || this.isInputActive('ArrowDown')) moveForward -= 1;
    if (this.isInputActive('KeyD') || this.isInputActive('ArrowRight')) moveRight += 1;
    if (this.isInputActive('KeyA') || this.isInputActive('ArrowLeft')) moveRight -= 1;

    const sprinting = this.isInputActive('ShiftLeft') || this.isInputActive('ShiftRight');
    const maxSpeed = this.ridingBicycle
      ? sprinting
        ? 24.0
        : 16.5
      : sprinting
        ? 12.2
        : 6.2;

    // Derive horizontal camera forward direction
    this.camera.getWorldDirection(_vecA);
    _vecA.y = 0;
    if (_vecA.lengthSq() < 0.0001) _vecA.set(0, 0, -1);
    _vecA.normalize();

    _vecB.set(-_vecA.z, 0, _vecA.x); // Right vector

    _vecC.set(0, 0, 0);
    _vecC.addScaledVector(_vecA, moveForward);
    _vecC.addScaledVector(_vecB, moveRight);

    const hasInput = _vecC.lengthSq() > 0.01;
    let desiredVx = 0;
    let desiredVz = 0;
    if (hasInput) {
      _vecC.normalize();
      desiredVx = _vecC.x * maxSpeed;
      desiredVz = _vecC.z * maxSpeed;
    }

    const accelDamp = this.ridingBicycle ? (hasInput ? 6.5 : 3.2) : hasInput ? 14.0 : 12.5;
    this.pedVelX = THREE.MathUtils.damp(this.pedVelX, desiredVx, accelDamp, dt);
    this.pedVelZ = THREE.MathUtils.damp(this.pedVelZ, desiredVz, accelDamp, dt);
    this.pedMoveSpeed = Math.hypot(this.pedVelX, this.pedVelZ);

    const isMoving = this.pedMoveSpeed > 0.25;
    if (isMoving) {
      const nextX = this.pedPos.x + this.pedVelX * dt;
      const nextZ = this.pedPos.z + this.pedVelZ * dt;

      // Smooth sliding Circle-vs-AABB collision against buildings & landmarks
      const radius = this.ridingBicycle ? 0.78 : 0.62;
      const resolved = this.resolveCircleAabbCollision(nextX, nextZ, radius);
      this.pedPos.x = resolved.x;
      this.pedPos.z = resolved.z;

      if (resolved.hit) {
        const vn = this.pedVelX * resolved.hitNx + this.pedVelZ * resolved.hitNz;
        if (vn < 0) {
          this.pedVelX -= vn * resolved.hitNx;
          this.pedVelZ -= vn * resolved.hitNz;
          this.pedMoveSpeed = Math.hypot(this.pedVelX, this.pedVelZ);
        }
      }

      const targetYaw = Math.atan2(this.pedVelX, this.pedVelZ);
      let deltaYaw = targetYaw - this.pedYaw;
      while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
      while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
      const turnRate = this.ridingBicycle ? 8.5 : 13.5;
      const appliedYawStep = deltaYaw * Math.min(1, dt * turnRate);
      this.pedYaw += appliedYawStep;

      if (this.ridingBicycle) {
        const targetLean = THREE.MathUtils.clamp(-deltaYaw * (this.pedMoveSpeed / 18) * 0.42, -0.34, 0.34);
        this.bikeLean = THREE.MathUtils.damp(this.bikeLean, targetLean, 9, dt);
        this.bikeSteer = THREE.MathUtils.damp(this.bikeSteer, THREE.MathUtils.clamp(deltaYaw * 0.45, -0.45, 0.45), 11, dt);
      } else {
        this.bikeLean = THREE.MathUtils.damp(this.bikeLean, 0, 10, dt);
        this.bikeSteer = THREE.MathUtils.damp(this.bikeSteer, 0, 10, dt);
      }

      const phaseRate = this.ridingBicycle
        ? 2.2 + this.pedMoveSpeed * 0.52
        : 3.2 + this.pedMoveSpeed * 0.95;
      this.pedStridePhase += dt * phaseRate;
    } else {
      this.bikeLean = THREE.MathUtils.damp(this.bikeLean, 0, 10, dt);
      this.bikeSteer = THREE.MathUtils.damp(this.bikeSteer, 0, 10, dt);
    }

    // Jump physics coupled with 5D gravity multiplier, thermal buoyancy & sidewalk surface height
    const floorY = this.getSurfaceGroundY(this.pedPos.x, this.pedPos.z);
    if (this.isInputActive('Space') && this.pedPos.y <= floorY + 0.04) {
      this.pedVelY = this.ridingBicycle ? 5.2 : 7.4;
    }
    const localGrav = 19.6 * this.physics5D.config.gravityScale;
    const thermalAssist = Math.max(0, this.physics5D.metrics.thermalUpdraftMps) * 0.35;
    this.pedVelY -= Math.max(2.5, localGrav - thermalAssist) * dt;
    const prevY = this.pedPos.y;
    this.pedPos.y += this.pedVelY * dt;
    if (this.pedPos.y <= floorY) {
      if (prevY > floorY + 0.08 && this.pedVelY < -3.0) {
        this.pedLandingSquash = 0.09;
      }
      this.pedPos.y = floorY;
      this.pedVelY = 0;
    }
    this.pedLandingSquash = THREE.MathUtils.damp(this.pedLandingSquash, 0, 14, dt);

    // Apply transform & articulated limb gait / bicycle pedaling kinematics
    this.pedestrianRig.group.position.copy(this.pedPos);
    this.pedestrianRig.group.rotation.set(0, this.pedYaw, this.bikeLean, 'YXZ');

    const speedRatio = THREE.MathUtils.clamp(this.pedMoveSpeed / maxSpeed, 0, 1);

    if (this.ridingBicycle) {
      const wheelSpin = this.pedMoveSpeed * dt * 2.8;
      this.bicycleRig.frontWheel.rotation.x += wheelSpin;
      this.bicycleRig.frontWheel.rotation.y = this.bikeSteer;
      this.bicycleRig.rearWheel.rotation.x += wheelSpin;
      this.pedestrianRig.hips.position.y = THREE.MathUtils.damp(this.pedestrianRig.hips.position.y, 0.96 - this.pedLandingSquash, 14, dt);
      this.pedestrianRig.torso.rotation.x = THREE.MathUtils.damp(this.pedestrianRig.torso.rotation.x, 0.3 + speedRatio * 0.1, 12, dt);
      this.pedestrianRig.torso.rotation.y = THREE.MathUtils.damp(this.pedestrianRig.torso.rotation.y, 0, 12, dt);
      const pedalWave = Math.sin(this.pedStridePhase * 1.35) * (0.25 + 0.75 * speedRatio);
      this.pedestrianRig.leftThigh.rotation.x = THREE.MathUtils.damp(this.pedestrianRig.leftThigh.rotation.x, -0.55 - pedalWave * 0.38, 14, dt);
      this.pedestrianRig.rightThigh.rotation.x = THREE.MathUtils.damp(this.pedestrianRig.rightThigh.rotation.x, -0.55 + pedalWave * 0.38, 14, dt);
      this.pedestrianRig.leftShin.rotation.x = THREE.MathUtils.damp(this.pedestrianRig.leftShin.rotation.x, 0.72 + pedalWave * 0.25, 14, dt);
      this.pedestrianRig.rightShin.rotation.x = THREE.MathUtils.damp(this.pedestrianRig.rightShin.rotation.x, 0.72 - pedalWave * 0.25, 14, dt);
      this.pedestrianRig.leftUpperArm.rotation.x = THREE.MathUtils.damp(this.pedestrianRig.leftUpperArm.rotation.x, -0.72, 12, dt);
      this.pedestrianRig.rightUpperArm.rotation.x = THREE.MathUtils.damp(this.pedestrianRig.rightUpperArm.rotation.x, -0.72, 12, dt);
      this.pedestrianRig.leftForearm.rotation.x = THREE.MathUtils.damp(this.pedestrianRig.leftForearm.rotation.x, -0.25, 12, dt);
      this.pedestrianRig.rightForearm.rotation.x = THREE.MathUtils.damp(this.pedestrianRig.rightForearm.rotation.x, -0.25, 12, dt);
    } else {
      const airborne = this.pedPos.y > floorY + 0.15;
      const strideAmp = airborne ? 0.32 : THREE.MathUtils.clamp(this.pedMoveSpeed / 14.2, 0, 1) * 0.7;
      const phase = this.pedStridePhase;
      const leftLegWave = Math.sin(phase);
      const rightLegWave = Math.sin(phase + Math.PI);

      const hipBob = airborne
        ? 0.04
        : isMoving
          ? Math.abs(Math.sin(phase)) * (0.02 + speedRatio * 0.038)
          : Math.sin(this.elapsed * 2.0) * 0.008;
      this.pedestrianRig.hips.position.y = THREE.MathUtils.damp(
        this.pedestrianRig.hips.position.y,
        0.92 + hipBob - this.pedLandingSquash,
        16,
        dt
      );
      this.pedestrianRig.torso.rotation.x = THREE.MathUtils.damp(
        this.pedestrianRig.torso.rotation.x,
        isMoving ? 0.04 + speedRatio * 0.12 : 0,
        10,
        dt
      );
      this.pedestrianRig.torso.rotation.y = THREE.MathUtils.damp(
        this.pedestrianRig.torso.rotation.y,
        isMoving ? -leftLegWave * (0.05 + speedRatio * 0.05) : 0,
        12,
        dt
      );

      this.pedestrianRig.leftThigh.rotation.x = THREE.MathUtils.damp(
        this.pedestrianRig.leftThigh.rotation.x,
        airborne ? -0.35 : -leftLegWave * strideAmp,
        15,
        dt
      );
      this.pedestrianRig.rightThigh.rotation.x = THREE.MathUtils.damp(
        this.pedestrianRig.rightThigh.rotation.x,
        airborne ? 0.18 : -rightLegWave * strideAmp,
        15,
        dt
      );

      const leftKneeBend = airborne
        ? 0.65
        : isMoving
          ? Math.max(0.06, Math.sin(phase + 0.6) * (0.35 + speedRatio * 0.62))
          : 0.04;
      const rightKneeBend = airborne
        ? 0.3
        : isMoving
          ? Math.max(0.06, Math.sin(phase + Math.PI + 0.6) * (0.35 + speedRatio * 0.62))
          : 0.04;
      this.pedestrianRig.leftShin.rotation.x = THREE.MathUtils.damp(this.pedestrianRig.leftShin.rotation.x, leftKneeBend, 15, dt);
      this.pedestrianRig.rightShin.rotation.x = THREE.MathUtils.damp(this.pedestrianRig.rightShin.rotation.x, rightKneeBend, 15, dt);

      this.pedestrianRig.leftUpperArm.rotation.x = THREE.MathUtils.damp(
        this.pedestrianRig.leftUpperArm.rotation.x,
        airborne ? -0.8 : leftLegWave * strideAmp * 0.8,
        14,
        dt
      );
      this.pedestrianRig.rightUpperArm.rotation.x = THREE.MathUtils.damp(
        this.pedestrianRig.rightUpperArm.rotation.x,
        airborne ? -0.6 : rightLegWave * strideAmp * 0.8,
        14,
        dt
      );
      const elbowRest = isMoving ? -0.35 - speedRatio * 0.45 : -0.18;
      this.pedestrianRig.leftForearm.rotation.x = THREE.MathUtils.damp(this.pedestrianRig.leftForearm.rotation.x, elbowRest, 12, dt);
      this.pedestrianRig.rightForearm.rotation.x = THREE.MathUtils.damp(this.pedestrianRig.rightForearm.rotation.x, elbowRest, 12, dt);
    }

    this.pedShadow.position.set(this.pedPos.x, floorY + 0.015, this.pedPos.z);
    if (skipCamera) return;

    this.syncSurfaceFollowCamera(
      dt,
      this.pedPos.x,
      this.pedPos.y + 1.48,
      this.pedPos.z,
      this.pedYaw,
      this.ridingBicycle && isMoving ? 1.8 : 0,
      this.ridingBicycle ? 7.6 : 5.8,
      this.ridingBicycle ? 2.45 : 1.95,
      floorY + 0.75
    );

    const smoothPedMps = this.inputSmoother.telemetry.value / 3.6;
    const pedFovBoost = this.ridingBicycle
      ? THREE.MathUtils.clamp(smoothPedMps / 24, 0, 1) * 5.0
      : THREE.MathUtils.clamp(smoothPedMps / 12.2, 0, 1) * 2.5;
    const pedTargetFov = this.photoCamera.active ? this.photoCamera.zoomFov : 45 + pedFovBoost;
    const smoothedPedFov = this.inputSmoother.fov.update(pedTargetFov);
    if (Math.abs(this.camera.fov - smoothedPedFov) > 0.05) {
      this.camera.fov = smoothedPedFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private emitSnapshot(): void {
    let altitudeMeters = 0;
    let speedKmh = 0;
    let headingDeg = 0;

    if (this.scaleView === 'GLOBE') {
      const dist = this.camera.position.length();
      altitudeMeters = Math.round(Math.max(500, (dist - PLANET_RADIUS) * 85000));
    } else if (this.mode === 'PILOT') {
      altitudeMeters = Math.round(this.pilotPos.y);
      speedKmh = Math.round(this.pilotSpeed * 3.6);
      headingDeg = Math.round(((THREE.MathUtils.radToDeg(this.pilotYaw) % 360) + 360) % 360);
    } else if (this.mode === 'PEDESTRIAN') {
      if (this.cityVehicle === 'CAR') {
        altitudeMeters = Math.round(this.carPos.y);
        speedKmh = Math.round(Math.abs(this.carSpeed) * 3.6);
        headingDeg = Math.round(((THREE.MathUtils.radToDeg(this.carYaw) % 360) + 360) % 360);
      } else if (this.cityVehicle === 'BOAT') {
        altitudeMeters = 0;
        speedKmh = Math.round(Math.abs(this.boatSpeed) * 3.6);
        headingDeg = Math.round(((THREE.MathUtils.radToDeg(this.boatYaw) % 360) + 360) % 360);
      } else {
        altitudeMeters = Math.round(this.pedPos.y);
        speedKmh = Math.round(this.pedMoveSpeed * 3.6);
        headingDeg = Math.round(((THREE.MathUtils.radToDeg(this.pedYaw) % 360) + 360) % 360);
      }
    } else {
      altitudeMeters = Math.round(this.camera.position.y);
    }

    const defaultRescue = {
      fireRemainingPct: 100,
      firesExtinguished: 0,
      waterLoadPct: 0,
      canScoopWater: false,
      nearFireZone: false,
      seismicAlertActive: true,
      aidDeliveredCount: 0,
      nearAidZone: false,
    };

    const focusPos =
      this.mode === 'PILOT'
        ? this.pilotPos
        : this.mode === 'PEDESTRIAN'
          ? this.cityVehicle === 'CAR'
            ? this.carPos
            : this.cityVehicle === 'BOAT'
              ? this.boatPos
              : this.pedPos
          : this.controls.target;

    const nearbyPoi = this.scaleView === 'CITY' ? this.streetDetailLayer?.getNearestPoi(focusPos, 36) ?? null : null;
    const nearbyNpc = this.scaleView === 'CITY' ? this.npcCrowd?.getNearestNpc(focusPos, 20) ?? null : null;

    const defaultDirections = {
      active: false,
      originId: 'plaza',
      destinationId: 'waterfront',
      followActive: false,
      progressPct: 0,
      distanceMeters: 0,
      estimatedMinutes: 0,
      waypoints: [],
    };

    const zones: HazardZoneInfo[] = [
      ...(this.cityEvents ? this.cityEvents.getCityZones(this.timelineOffsetHours, this.weather) : []),
      this.spaceLayers.getCycloneZoneInfo(this.activeCity, this.timelineOffsetHours),
    ];

    const cityDef = getCityDefinition(this.activeCity);
    const nearbyItems: NearbyEntityItem[] = [];
    const haversineKm = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
      const r = 6371;
      const dLat = THREE.MathUtils.degToRad(lat2 - lat1);
      const dLon = THREE.MathUtils.degToRad(lon2 - lon1);
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(THREE.MathUtils.degToRad(lat1)) *
          Math.cos(THREE.MathUtils.degToRad(lat2)) *
          Math.sin(dLon / 2) *
          Math.sin(dLon / 2);
      return r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    // Local POIs, viewpoints, hazard zones & aerial fleet (true 1:1 meters converted to km)
    for (const vp of this.cityMobility?.viewpoints ?? []) {
      const dKm = Number((Math.hypot(vp.x - focusPos.x, vp.z - focusPos.z) * 0.001).toFixed(2));
      if (dKm <= this.nearbyRadiusKm) {
        nearbyItems.push({
          id: `nb_${vp.id}`,
          name: vp.name,
          category: 'viewpoint',
          distanceKm: dKm,
          subtitle: `Mirador 3D · ${vp.district}`,
          targetViewpointId: vp.id,
        });
      }
    }
    for (const z of zones) {
      const dKm =
        z.id === 'cyclone'
          ? Math.round(haversineKm(cityDef.lat, cityDef.lon, 21.5, -61.0))
          : Number((Math.hypot(z.localX - focusPos.x, z.localZ - focusPos.z) * 0.001).toFixed(2));
      if (dKm <= this.nearbyRadiusKm) {
        nearbyItems.push({
          id: `nb_zone_${z.id}`,
          name: z.name,
          category: 'event',
          distanceKm: dKm,
          subtitle: `${z.kindLabel} · ${z.areaKm2} km²`,
          targetZoneId: z.id,
        });
      }
    }
    for (const fl of this.currentCityWorld?.aerialFleet ?? []) {
      const dKm = Number((Math.hypot(fl.pos.x - focusPos.x, fl.pos.z - focusPos.z) * 0.001).toFixed(2));
      if (dKm <= this.nearbyRadiusKm) {
        nearbyItems.push({
          id: `nb_fleet_${fl.id}`,
          name: fl.label,
          category: 'fleet',
          distanceKm: dKm,
          subtitle:
            fl.kind === 'helicopter'
              ? 'Helicóptero Civil'
              : fl.kind === 'jet'
                ? 'Jet Regional'
                : 'Avión Comercial',
          targetCityId: this.activeCity,
        });
      }
    }
    for (const dc of GLOBAL_DATACENTERS) {
      const dKm = Math.round(haversineKm(cityDef.lat, cityDef.lon, dc.lat, dc.lon));
      if (dKm <= this.nearbyRadiusKm) {
        nearbyItems.push({
          id: `nb_${dc.id}`,
          name: dc.name,
          category: 'datacenter',
          distanceKm: dKm,
          subtitle: `${dc.region} · ${dc.renewablePct}% renovable`,
          lat: dc.lat,
          lon: dc.lon,
        });
      }
    }
    for (const c of CITY_LIST) {
      if (c.id === this.activeCity) continue;
      const dKm = Math.round(haversineKm(cityDef.lat, cityDef.lon, c.lat, c.lon));
      if (dKm <= this.nearbyRadiusKm) {
        nearbyItems.push({
          id: `nb_city_${c.id}`,
          name: c.name,
          category: 'city',
          distanceKm: dKm,
          subtitle: `${c.country} · ${c.landmarkName}`,
          targetCityId: c.id,
        });
      }
    }
    nearbyItems.sort((a, b) => a.distanceKm - b.distanceKm);

    // Camera tilt in degrees (0 = top-down nadir, 90 = horizon)
    _vecA.copy(this.camera.position).sub(this.controls.target);
    const camLen = Math.max(0.001, _vecA.length());
    const cameraTiltDeg = Math.round(THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(_vecA.y / camLen, -1, 1))));

    const satellitePasses = this.spaceLayers.getSatellitePasses(cityDef.lat, cityDef.lon);
    const visibleSatCount = satellitePasses.filter((s) => s.visibleNow).length;

    // Dynamic fleet counts driven by active city skyline/coastline, player mode, and toggled layers
    const localAirliners = this.currentCityWorld?.aerialFleet.filter((f) => f.kind === 'airliner').length ?? 0;
    const localJets = this.currentCityWorld?.aerialFleet.filter((f) => f.kind === 'jet').length ?? 0;
    const localHelis = this.currentCityWorld?.aerialFleet.filter((f) => f.kind === 'helicopter').length ?? 0;
    const globalCorridors = this.layers.infrastructure ? (cityDef.skylineTier === 'highrise' ? 5 : 3) : 0;
    const fireRescueHeliBonus =
      this.scaleView === 'CITY' && this.layers.naturalEvents && (this.cityEvents?.rescue.fireRemainingPct ?? 0) > 10
        ? 1
        : 0;
    const playerAircraftBonus = this.scaleView === 'CITY' && this.mode === 'PILOT' ? 1 : 0;
    const playerBoatBonus = this.scaleView === 'CITY' && this.mode === 'PEDESTRIAN' && this.cityVehicle === 'BOAT' ? 1 : 0;

    const fleetCounts: FleetCountsSummary = {
      airliners: localAirliners + globalCorridors + playerAircraftBonus,
      jets: localJets + (this.layers.infrastructure ? 2 : 0),
      helicopters: localHelis + fireRescueHeliBonus,
      cargoShips:
        (this.currentCityWorld?.shipCounts.cargo ?? (cityDef.hasCoastline ? 2 : 0)) +
        (this.scaleView === 'GLOBE' && this.layers.infrastructure ? 3 : 0),
      cruiseShips:
        (this.currentCityWorld?.shipCounts.cruise ?? (cityDef.hasCoastline ? 1 : 0)) +
        (this.scaleView === 'GLOBE' && this.layers.infrastructure ? 3 : 0) +
        playerBoatBonus,
      rockets: this.layers.satellites ? Math.max(2, this.spaceLayers.rocketLaunchedCount + 1) : 0,
    };

    // Real-time GNSS / Navigation Quality affected by satellites, weather, air haze & urban canyon density
    let gnss: GnssStatusInfo;
    if (!this.layers.satellites) {
      gnss = {
        signalPct: 0,
        lockedSats: 0,
        hdop: 9.9,
        statusLabel: 'Sin Satélites',
        interferenceReason: 'Capa satelital desactivada',
      };
    } else {
      const weatherPenalty = this.weather === 'STORM' ? 38 : this.weather === 'RAIN' ? 14 : 0;
      const airPenalty = this.airQualityLevel === 'HAZY' ? 14 : this.airQualityLevel === 'MODERATE' ? 6 : 0;
      let urbanCanyonPenalty = 0;
      if (this.scaleView === 'CITY' && this.mode !== 'PILOT' && this.cityVehicle !== 'BOAT') {
        const footprints = this.currentCityWorld?.footprints ?? [];
        let tallNeighbors = 0;
        for (let i = 0; i < footprints.length; i++) {
          const fp = footprints[i];
          if (fp.h > 42 && Math.hypot(fp.x - focusPos.x, fp.z - focusPos.z) < 48) {
            tallNeighbors += 1;
          }
        }
        urbanCanyonPenalty = Math.min(28, tallNeighbors * 6);
      }
      const basePct = 86 + visibleSatCount * 3.5;
      const signalPct = Math.round(
        THREE.MathUtils.clamp(basePct - weatherPenalty - airPenalty - urbanCanyonPenalty, 22, 100)
      );
      const lockedSats = Math.max(
        3,
        Math.round(5 + visibleSatCount * 2 - weatherPenalty * 0.1 - urbanCanyonPenalty * 0.14)
      );
      const hdop = Number(THREE.MathUtils.clamp(0.7 + (100 - signalPct) * 0.045, 0.7, 5.2).toFixed(1));
      const reasons: string[] = [];
      if (weatherPenalty > 0) reasons.push(this.weather === 'STORM' ? 'tormenta eléctrica' : 'lluvia');
      if (urbanCanyonPenalty >= 12) reasons.push('cañón urbano');
      if (airPenalty >= 8) reasons.push('bruma densa');
      const statusLabel: GnssStatusInfo['statusLabel'] =
        signalPct >= 82 ? 'Óptima' : urbanCanyonPenalty >= 12 ? 'Cañón Urbano' : 'Atenuada';
      gnss = {
        signalPct,
        lockedSats,
        hdop,
        statusLabel,
        interferenceReason: reasons.length > 0 ? `Atenuación por ${reasons.join(' y ')}` : 'Cielo despejado multi-constelación',
      };
    }

    this.lastGnssSnapshot = gnss;
    if (
      this.brainInput.cityId !== this.activeCity ||
      this.brainInput.scaleView !== this.scaleView ||
      this.brainInput.weather !== this.weather ||
      this.centralBrain.getState().gnssLowPrecision !== (gnss.signalPct < 50) ||
      this.centralBrain.getMode() !== this.centralBrain.getState().mode ||
      this.regionalBrain.getDirective().state.cityId !== this.activeCity ||
      this.regionalBrain.getDirective().state.active !== (this.scaleView === 'CITY')
    ) {
      this.stepCentralBrain(0.016, this.currentNightFactor);
    }
    const nearestViewpoint =
      this.scaleView === 'CITY' && this.cityMobility
        ? this.cityMobility.getNearestViewpoint(focusPos, 48)
        : null;

    const inputSnap = this.inputSmoother.readSnapshot();
    const lodSnap = this.lodStreaming.readSnapshot();

    this.callbacks.onSnapshot?.({
      mode: this.mode,
      scaleView: this.scaleView,
      activeCity: this.activeCity,
      catalogCityCount: CITY_LIST.length,
      loadedCityActive: Boolean(this.currentCityWorld),
      mapStyle: this.mapStyle,
      weather: this.weather,
      solarHourUtc: this.solarHourUtc,
      timelineOffsetHours: this.timelineOffsetHours,
      altitudeMeters,
      speedKmh,
      headingDeg,
      cameraTiltDeg,
      cockpitView: this.cockpitView,
      opticalFilter: this.opticalFilter,
      radioEnabled: this.radioEnabled,
      radioStation: this.radioService.getCurrentStation(),
      cityVehicle: this.cityVehicle,
      ridingBicycle: this.ridingBicycle,
      nearBikeshare: this.cityEvents?.isNearBikeshare(this.pedPos) ?? false,
      orbitalTrack: this.orbitalTrack,
      rocketLaunchedCount: this.spaceLayers.rocketLaunchedCount,
      satellitePasses,
      layers: { ...this.layers },
      rescue: this.cityEvents ? { ...this.cityEvents.rescue } : defaultRescue,
      photoCamera: { ...this.photoCamera },
      discoveredSpeciesIds: Array.from(this.discoveredSpeciesIds),
      cinematic: this.cinematicDirector.getState(),
      streetLevel: {
        nearbyPoi,
        inspectedPoi: this.inspectedPoi,
        pois: this.streetDetailLayer?.pois ?? [],
      },
      nearbyNpc,
      directions: this.cityMobility?.getDirectionsState() ?? defaultDirections,
      viewpoints: this.cityMobility?.viewpoints ?? [],
      activeViewpointId: this.cityMobility?.getActiveViewpointId() ?? null,
      nearestViewpoint,
      currentNeighborhood:
        this.scaleView === 'CITY' && this.cityMobility ? this.cityMobility.getNeighborhoodAt(focusPos) : null,
      airQuality: AIR_QUALITY_PRESETS[this.airQualityLevel],
      gnss,
      activeDataPackId: this.activeDataPackId,
      annotationTool: this.annotationsLayer.getToolMode(),
      pendingRoutePointsCount: this.annotationsLayer.getPendingPointsCount(),
      annotations: this.annotationsLayer.getAnnotations(),
      lastMeasurement: this.annotationsLayer.getLastMeasurement(),
      activeReconstruction: this.activeReconstruction,
      searchStatusLabel: this.searchStatusLabel,
      timelinePlaying: this.timelinePlaying,
      timelineSpeed: this.timelineSpeed,
      datacenters: GLOBAL_DATACENTERS,
      nearbyRadiusKm: this.nearbyRadiusKm,
      nearbyItems: nearbyItems.slice(0, 8),
      zones,
      selectedZoneId: this.selectedZoneId,
      fleetCounts,
      physics5D: { ...this.physics5D.config },
      physicsMetrics: { ...this.physics5D.metrics },
      renderStats: this.viewCullCtx.getStatsSnapshot(),
      localCacheActive: this.localCacheActive,
      imageryLayerLabel:
        this.cityEvents?.getImageryLayerLabel(this.timelineOffsetHours) ??
        (this.layers.recentImagery ? `Ortofoto ${cityDef.name}` : 'Superposición desactivada'),
      radarIntensitySummary: this.spaceLayers.getRadarSummary(this.weather, this.timelineOffsetHours),
      cockpitWxStatus: this.cockpitWxStatus,
      zonePolygonStyle: this.zonePolygonStyle,
      brain: { ...this.centralBrain.getState() },
      regionalBrain: { ...this.regionalBrain.getDirective().state },
      adaptiveInput: {
        yawRegimeWeight: Number(inputSnap.yawRegimeWeight.toFixed(2)),
        pitchRegimeWeight: Number(inputSnap.pitchRegimeWeight.toFixed(2)),
        lookRegimeWeight: Number(Math.max(inputSnap.yawRegimeWeight, inputSnap.pitchRegimeWeight).toFixed(2)),
        telemetryRegimeWeight: Number(inputSnap.telemetryRegimeWeight.toFixed(2)),
        smoothTelemetryKmh: Number(inputSnap.smoothTelemetry.toFixed(1)),
        smoothedFov: Number(inputSnap.fov.toFixed(1)),
      },
      lodStreaming: {
        action: lodSnap.action,
        actionLabel: lodSnap.actionLabel,
        smoothedSignal: Number(lodSnap.smoothedSignal.toFixed(2)),
        regimeWeight: Number(lodSnap.regimeWeight.toFixed(2)),
        horizonDistanceScale: Number(lodSnap.horizonDistanceScale.toFixed(2)),
        envRefreshScale: Number(lodSnap.envRefreshScale.toFixed(2)),
        distantFilament5DScale: Number(lodSnap.distantFilament5DScale.toFixed(2)),
      },
    });
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.stopLoop();

    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onWindowBlurBound);
    document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);

    this.resizeObserver?.disconnect();
    this.radioService.dispose();
    this.weatherSystem?.dispose();
    this.physics5D?.dispose();
    this.atmosphere4D.dispose();
    this.spaceLayers.dispose();
    this.cityEvents?.dispose();
    this.cityMobility?.dispose();
    this.annotationsLayer.dispose();
    this.streetDetailLayer?.dispose();
    this.npcCrowd?.dispose();
    this.currentCityWorld?.dispose();
    disposeAllSharedPbrTextures();
    this.cockpitRig?.dispose();
    this.pedestrianRig?.dispose();
    this.carRig?.dispose();
    this.boatRig?.dispose();
    this.earthTextures?.dispose();
    this.gtaoPass?.dispose();
    this.composer?.dispose();

    if (this.controls) {
      this.controls.removeEventListener('start', this.onControlsStartBound);
      this.controls.removeEventListener('end', this.onControlsEndBound);
      this.controls.dispose();
    }

    this.scene.environment = null;
    this.dynamicEnvTarget?.dispose();
    this.cubeRenderTarget?.dispose();
    this.envPmremGen?.dispose();
    if (this.envTarget) {
      this.envTarget.dispose();
    }

    if (this.renderer) {
      const canvas = this.renderer.domElement;
      canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
      canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
      canvas.removeEventListener('pointerdown', this.onPointerDownBound);
      canvas.removeEventListener('pointerup', this.onPointerUpBound);
      if (canvas.parentElement === this.container) {
        this.container.removeChild(canvas);
      }
      this.renderer.dispose();
    }
  }
}
