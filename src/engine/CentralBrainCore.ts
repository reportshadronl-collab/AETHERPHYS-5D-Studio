import type {
  BrainMissionProximityKind,
  BrainSuggestedActionKind,
  CentralBrainMode,
  CentralBrainState,
  CityId,
  GnssStatusInfo,
  HazardZoneId,
  OpticalFilterMode,
  Physics5DConfig,
  Physics5DMetrics,
  WeatherMode,
  WorldLayersConfig,
} from './types';

export type BrainTravelMode =
  | 'ORBITAL'
  | 'FOOT'
  | 'BICYCLE'
  | 'CAR'
  | 'BOAT'
  | 'PILOT'
  | 'COCKPIT';

export type BrainUserOverrideKey =
  | 'mode'
  | 'vehicle'
  | 'camera'
  | 'opticalFilter'
  | 'mapStyle'
  | 'radio'
  | 'weather'
  | 'solarHour'
  | 'physics5D'
  | 'layer:weatherRadar'
  | 'layer:recentImagery'
  | 'layer:thermalAtmosphere'
  | 'layer:cockpitWeather'
  | 'layer:viewpoints'
  | 'layer:satellites'
  | 'layer:naturalEvents'
  | 'layer:wildlife';

export interface BrainTelemetryInput {
  dt: number;
  rawFrameMs: number;
  smoothedMs: number;
  regimeWeight: number;
  resolutionScale: number;
  cullingDistanceScale: number;
  weatherEffectDensity: number;
  distantNpcUpdateScale: number;
  elapsed: number;
  scaleView: 'GLOBE' | 'CITY';
  travelMode: BrainTravelMode;
  cityId: CityId;
  cityName: string;
  districtName: string | null;
  altitudeMeters: number;
  speedKmh: number;
  aqi: number;
  gnssPct: number;
  gnssLabel: GnssStatusInfo['statusLabel'];
  weather: WeatherMode;
  solarHourUtc: number;
  timelineOffsetHours: number;
  nightFactor: number;
  opticalFilter: OpticalFilterMode;
  photoCameraActive: boolean;
  activeViewpointId: string | null;
  routeActive: boolean;
  layers: WorldLayersConfig;
  visibleElements: number;
  culledElements: number;
  nearFireZone: boolean;
  nearAidZone: boolean;
  nearWildlife: boolean;
  nearViewpoint: boolean;
  nearPoiOrNpc: boolean;
  selectedZoneId: HazardZoneId | null;
  basePhysics5D: Physics5DConfig;
  physicsMetrics: Physics5DMetrics;
}

export interface BrainDirectiveOutput {
  sseBudgetPx: number;
  cullingDistanceScale: number;
  weatherEffectDensity: number;
  distantNpcUpdateScale: number;
  navStabilizationFactor: number;
  cameraAnticipationWeight: number;
  weatherIntensity: number;
  weatherLightBoost: number;
  radarHighlightBoost: number;
  aqiHazeFactor: number;
  cityEmissiveScale: number;
  fogClarityScale: number;
  effectiveWaveFrequency: number;
  effectiveFifthDimCoupling: number;
  layerPatch: Partial<WorldLayersConfig> | null;
  autoOpticalFilter: OpticalFilterMode | null;
  shouldTriggerPulse5D: boolean;
  state: CentralBrainState;
}

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * clamp(t, 0, 1);

/**
 * Núcleo Cerebro Central (CentralBrainCore)
 * Ejecuta reglas reactivas en segundo plano en 3D, 4D y 5D según clima, GNSS, AQI,
 * altitud, FPS, ciclo solar y proximidad a misiones, respetando siempre las
 * selecciones manuales del usuario (salvo modo Auto Completo explícito).
 */
export class CentralBrainCore {
  private brainMode: CentralBrainMode = 'AUTO';
  private userOverrides = new Set<BrainUserOverrideKey>();

  private smoothedFps = 60;
  private adaptiveSsePx = 15;
  private navStabilizationFactor = 0.0;
  private cameraAnticipationWeight = 0.0;
  private weatherIntensity = 0.0;
  private radarHighlightBoost = 0.0;
  private aqiHazeFactor = 0.0;
  private cityEmissiveScale = 1.0;
  private fogClarityScale = 1.0;

  private evalAccumulator = 0.25;
  private pulseCooldownSec = 5;
  private fullAutoOpticCooldownSec = 0;
  private lastCityId: CityId | null = null;
  private lastDistrict: string | null = null;
  private lastWeather: WeatherMode = 'CLEAR';
  private lastScaleView: 'GLOBE' | 'CITY' = 'GLOBE';
  private lastNightPhase = false;
  private lastGnssLow = false;

  private pendingLayerPatch: Partial<WorldLayersConfig> | null = null;
  private pendingSuggestion: string | null = null;
  private pendingActionKind: BrainSuggestedActionKind = 'NONE';

  private state: CentralBrainState = {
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
  };

  public getMode(): CentralBrainMode {
    return this.brainMode;
  }

  public setMode(mode: CentralBrainMode): void {
    this.brainMode = mode;
    if (mode === 'MANUAL') {
      this.pendingLayerPatch = null;
      this.pendingSuggestion = null;
      this.pendingActionKind = 'NONE';
    }
    this.state.mode = mode;
    this.state.suggestedActionKind = this.pendingActionKind;
  }

  public cycleMode(): CentralBrainMode {
    const order: CentralBrainMode[] = ['AUTO', 'FULL_AUTO', 'ASSISTED', 'MANUAL'];
    const next = order[(order.indexOf(this.brainMode) + 1) % order.length];
    this.setMode(next);
    return next;
  }

  public registerUserOverride(key: BrainUserOverrideKey): void {
    this.userOverrides.add(key);
    if (key === 'opticalFilter') {
      this.fullAutoOpticCooldownSec = 20;
    }
    this.state.userOverrideCount = this.userOverrides.size;
  }

  public clearUserOverrides(): void {
    this.userOverrides.clear();
    this.fullAutoOpticCooldownSec = 0;
    this.state.userOverrideCount = 0;
  }

  public consumeSuggestedAction(): {
    actionKind: BrainSuggestedActionKind;
    layerPatch: Partial<WorldLayersConfig> | null;
  } {
    const result = {
      actionKind: this.pendingActionKind,
      layerPatch: this.pendingLayerPatch,
    };
    this.pendingLayerPatch = null;
    this.pendingSuggestion = null;
    this.pendingActionKind = 'NONE';
    this.state.pendingSuggestion = null;
    this.state.suggestedActionKind = 'NONE';
    return result;
  }

  public getState(): CentralBrainState {
    return this.state;
  }

  public step(input: BrainTelemetryInput, out: BrainDirectiveOutput): void {
    const dt = clamp(input.dt, 0.001, 0.1);
    const smoothMs = Math.max(4, input.smoothedMs || input.rawFrameMs || 16.67);
    this.smoothedFps = clamp(1000 / smoothMs, 8, 144);

    this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec - dt);
    this.fullAutoOpticCooldownSec = Math.max(0, this.fullAutoOpticCooldownSec - dt);
    this.evalAccumulator += dt;

    const isManual = this.brainMode === 'MANUAL';
    const isAuto = this.brainMode === 'AUTO';
    const isFullAuto = this.brainMode === 'FULL_AUTO';
    const isAdaptive = isAuto || isFullAuto;

    // -----------------------------------------------------------------------
    // 1. Smooth Weather & AQI Ramping (gradual intensification & dissipation)
    // -----------------------------------------------------------------------
    const targetWeatherIntensity =
      input.weather === 'STORM' ? 1.0 : input.weather === 'RAIN' ? 0.55 : 0.0;
    const weatherRate = targetWeatherIntensity > this.weatherIntensity ? 1.15 : 0.52;
    this.weatherIntensity = lerp(this.weatherIntensity, targetWeatherIntensity, clamp(dt * weatherRate, 0, 1));

    const targetRadarBoost = isManual ? 0.0 : this.weatherIntensity;
    this.radarHighlightBoost = lerp(this.radarHighlightBoost, targetRadarBoost, clamp(dt * 1.4, 0, 1));

    const targetAqiFactor = clamp((input.aqi - 25) / 115, 0, 1);
    this.aqiHazeFactor = lerp(this.aqiHazeFactor, targetAqiFactor, clamp(dt * 1.6, 0, 1));

    // -----------------------------------------------------------------------
    // 2. Mission Proximity Detection & 3D Adaptive SSE / Frustum Budget
    // -----------------------------------------------------------------------
    let missionProx: BrainMissionProximityKind = 'NONE';
    if (input.nearFireZone) missionProx = 'FIRE';
    else if (input.nearAidZone) missionProx = 'AID';
    else if (input.nearWildlife) missionProx = 'WILDLIFE';
    else if (input.nearViewpoint) missionProx = 'VIEWPOINT';
    else if (input.routeActive) missionProx = 'ROUTE';

    const nearMissionOrKey =
      missionProx !== 'NONE' || input.nearPoiOrNpc || input.selectedZoneId !== null;

    let targetSse = 15;
    if (!isManual) {
      // Altitude tier baseline (street vs flight vs high/orbital)
      if (input.scaleView === 'GLOBE' || input.altitudeMeters > 450) {
        targetSse = 21;
      } else if (
        input.altitudeMeters <= 25 &&
        (input.travelMode === 'FOOT' ||
          input.travelMode === 'BICYCLE' ||
          input.travelMode === 'CAR' ||
          input.travelMode === 'BOAT')
      ) {
        targetSse = 12;
      } else if (input.travelMode === 'PILOT' || input.travelMode === 'COCKPIT') {
        targetSse = input.speedKmh > 240 ? 18 : 15;
      } else {
        targetSse = 15;
      }

      // Prepare mission zone in frustum by sharpening detail slightly near active missions
      if (missionProx === 'FIRE' || missionProx === 'WILDLIFE' || missionProx === 'VIEWPOINT') {
        targetSse = Math.max(10, targetSse - 2);
      }

      // Sustained FPS safeguard (only relaxes SSE when FrameTimeSmoother confirms sustained load shift)
      const sustainedOverload = input.regimeWeight > 0.25 || input.resolutionScale < 0.94;
      if (sustainedOverload && this.smoothedFps < 30) {
        targetSse = Math.max(targetSse, 24);
      } else if (sustainedOverload && this.smoothedFps < 43) {
        targetSse = Math.max(targetSse, 19);
      }
    }
    this.adaptiveSsePx = lerp(this.adaptiveSsePx, targetSse, clamp(dt * 1.8, 0, 1));

    // GNSS & Storm navigation stabilization
    const gnssLowPrecision = input.gnssPct < 50;
    const gnssDegradation = clamp((86 - input.gnssPct) / 58, 0, 1);
    const targetNavStab = isManual
      ? 0
      : clamp(gnssDegradation * 0.58 + this.weatherIntensity * 0.52, 0, 1);
    this.navStabilizationFactor = lerp(this.navStabilizationFactor, targetNavStab, clamp(dt * 2.8, 0, 1));

    const targetAnticipation = isManual
      ? 0
      : clamp((nearMissionOrKey ? 0.22 : 0) + (input.nearFireZone || input.nearAidZone ? 0.14 : 0), 0, 0.35);
    this.cameraAnticipationWeight = lerp(
      this.cameraAnticipationWeight,
      targetAnticipation,
      clamp(dt * 3.2, 0, 1)
    );

    // -----------------------------------------------------------------------
    // 3. 4D Lighting, Fog Clarity & 5D Resonance Coupling
    // -----------------------------------------------------------------------
    const weatherLightBoost = isManual ? 0 : clamp(this.weatherIntensity * 0.72, 0, 0.75);
    const targetEmissive = isManual
      ? 1.0
      : input.nightFactor > 0.45 && this.weatherIntensity > 0.25
        ? 1.12
        : input.nightFactor > 0.6
          ? 1.06
          : 1.0;
    this.cityEmissiveScale = lerp(this.cityEmissiveScale, targetEmissive, clamp(dt * 2.0, 0, 1));

    const hazeRelief = !isManual && this.aqiHazeFactor > 0.65 ? 0.93 : 1.0;
    this.fogClarityScale = lerp(this.fogClarityScale, hazeRelief, clamp(dt * 1.5, 0, 1));

    let effectiveFreq = input.basePhysics5D.waveFrequency;
    let effectiveCoupling = input.basePhysics5D.fifthDimCoupling;
    if (!isManual && input.basePhysics5D.enabled) {
      const speedNorm = clamp(input.speedKmh / 360, 0, 0.55);
      const altNorm = clamp(input.altitudeMeters / 8000, 0, 0.35);
      const stormMod = this.weatherIntensity * 0.36;
      const twilightMod = Math.sin(clamp(input.nightFactor, 0, 1) * Math.PI) * 0.16;
      const thermalBoost = clamp((input.physicsMetrics.entropyIndex - 0.45) * 0.32, -0.1, 0.24);

      effectiveFreq = clamp(
        input.basePhysics5D.waveFrequency + speedNorm * 0.42 + stormMod * 0.55 + twilightMod,
        0.3,
        3.2
      );
      effectiveCoupling = clamp(
        input.basePhysics5D.fifthDimCoupling + altNorm * 0.2 + stormMod * 0.22 + thermalBoost,
        0.1,
        1.0
      );
    }

    // -----------------------------------------------------------------------
    // 4. Periodic Reactive Rule Evaluation (~4 Hz)
    // -----------------------------------------------------------------------
    let layerPatch: Partial<WorldLayersConfig> | null = null;
    let autoOpticalFilter: OpticalFilterMode | null = null;
    let shouldTriggerPulse5D = false;

    const immediateTrigger =
      this.evalAccumulator >= 0.25 ||
      this.brainMode !== this.state.mode ||
      this.lastScaleView !== input.scaleView ||
      this.lastCityId !== input.cityId ||
      this.lastWeather !== input.weather ||
      gnssLowPrecision !== this.lastGnssLow;

    if (immediateTrigger) {
      this.evalAccumulator = 0;

      const isNightNow = input.nightFactor >= 0.48;
      const twilightCrossed = isNightNow !== this.lastNightPhase;
      this.lastNightPhase = isNightNow;

      const gnssDroppedBelow50 = gnssLowPrecision && !this.lastGnssLow;
      this.lastGnssLow = gnssLowPrecision;

      const contextShifted =
        (this.lastCityId !== null && this.lastCityId !== input.cityId) ||
        (this.lastDistrict !== null && input.districtName !== null && this.lastDistrict !== input.districtName) ||
        (this.lastWeather !== input.weather && input.weather !== 'CLEAR') ||
        this.lastScaleView !== input.scaleView;

      this.lastCityId = input.cityId;
      this.lastDistrict = input.districtName;
      this.lastWeather = input.weather;
      this.lastScaleView = input.scaleView;

      const candidatePatch: Partial<WorldLayersConfig> = {};
      const decisionReasons: string[] = [];

      // Storm/Rain 4D Radar & Thermal & Cockpit WX
      if ((input.weather === 'RAIN' || input.weather === 'STORM') && !input.layers.weatherRadar) {
        if (isFullAuto || !this.userOverrides.has('layer:weatherRadar')) {
          candidatePatch.weatherRadar = true;
          decisionReasons.push('Radar Clima 4D destacado por precipitación');
        }
      }
      if (
        (input.weather === 'STORM' || input.aqi >= 95 || input.nearFireZone || input.nearAidZone) &&
        !input.layers.thermalAtmosphere
      ) {
        if (isFullAuto || !this.userOverrides.has('layer:thermalAtmosphere')) {
          candidatePatch.thermalAtmosphere = true;
          decisionReasons.push('Térmica 3D activada por gradiente');
        }
      }
      if (
        (input.selectedZoneId !== null || input.nearFireZone || input.nearAidZone) &&
        input.scaleView === 'CITY' &&
        !input.layers.recentImagery
      ) {
        if (isFullAuto || !this.userOverrides.has('layer:recentImagery')) {
          candidatePatch.recentImagery = true;
          decisionReasons.push('Zona preparada en frustum');
        }
      }
      if (
        (input.travelMode === 'COCKPIT' || input.travelMode === 'PILOT') &&
        input.weather !== 'CLEAR' &&
        !input.layers.cockpitWeather
      ) {
        if (isFullAuto || !this.userOverrides.has('layer:cockpitWeather')) {
          candidatePatch.cockpitWeather = true;
          decisionReasons.push('Cabina WX activa para clima');
        }
      }
      if (gnssLowPrecision && !input.layers.viewpoints) {
        if (isFullAuto || !this.userOverrides.has('layer:viewpoints')) {
          candidatePatch.viewpoints = true;
          decisionReasons.push('Miradores activados por GNSS reducido');
        }
      }
      if (input.nearWildlife && !input.layers.wildlife) {
        if (isFullAuto || !this.userOverrides.has('layer:wildlife')) {
          candidatePatch.wildlife = true;
        }
      }

      const hasPatch = Object.keys(candidatePatch).length > 0;

      // Contextual mission / GNSS suggestion (respecting user manual choices unless FULL_AUTO)
      let nextSuggestion: string | null = null;
      let nextActionKind: BrainSuggestedActionKind = 'NONE';

      if (!isManual) {
        if (input.nearFireZone && input.opticalFilter !== 'THERMAL_RESCUE') {
          if (isFullAuto && !this.userOverrides.has('opticalFilter') && this.fullAutoOpticCooldownSec <= 0) {
            autoOpticalFilter = 'THERMAL_RESCUE';
            decisionReasons.push('Auto Completo: óptica térmica cerca del incendio');
          } else {
            nextSuggestion = 'Sugerencia: Óptica Térmica cerca del incendio';
            nextActionKind = 'OPTICAL_THERMAL';
          }
        } else if (input.nearWildlife && !input.photoCameraActive) {
          nextSuggestion = 'Fauna cercana: abrir Cámara naturalista (C)';
          nextActionKind = 'PHOTO_CAMERA';
        } else if (gnssLowPrecision) {
          nextSuggestion = 'GNSS <50%: usar Pulso 5D o Miradores de referencia';
          nextActionKind = 'PULSE_5D';
        } else if (input.nearViewpoint && !input.activeViewpointId) {
          nextSuggestion = 'Mirador cercano disponible en ruta';
          nextActionKind = 'VIEWPOINT';
        } else if (this.brainMode === 'ASSISTED' && hasPatch) {
          nextSuggestion = decisionReasons[0] ?? 'Activar capas 4D recomendadas';
          nextActionKind = 'APPLY_LAYERS';
        }
      }

      if (isAdaptive) {
        if (hasPatch) {
          layerPatch = candidatePatch;
        }
        this.pendingLayerPatch = null;
        this.pendingSuggestion = nextSuggestion;
        this.pendingActionKind = nextActionKind;

        if (
          input.basePhysics5D.enabled &&
          this.pulseCooldownSec <= 0 &&
          (contextShifted || twilightCrossed || gnssDroppedBelow50 || input.nearFireZone || input.nearAidZone)
        ) {
          shouldTriggerPulse5D = true;
          this.pulseCooldownSec = 15;
          if (twilightCrossed) {
            decisionReasons.push('Sincronía 4D/5D crepuscular');
          } else if (gnssDroppedBelow50) {
            decisionReasons.push('Pulso 5D de apoyo por GNSS <50%');
          } else {
            decisionReasons.push('Pulso 5D sincronizado');
          }
        }
      } else if (this.brainMode === 'ASSISTED') {
        this.pendingLayerPatch = hasPatch ? candidatePatch : null;
        this.pendingSuggestion = nextSuggestion;
        this.pendingActionKind = nextActionKind;
      } else {
        this.pendingLayerPatch = null;
        this.pendingSuggestion = null;
        this.pendingActionKind = 'NONE';
      }

      const sseRounded = Math.round(this.adaptiveSsePx);
      const navPct = Math.round(this.navStabilizationFactor * 100);
      const wxPct = Math.round(this.weatherIntensity * 100);
      const resPct = Math.round(clamp(input.resolutionScale, 0.75, 1) * 100);
      const drsNote = resPct < 97 ? ` · DRS ${resPct}%` : '';

      const dim3d = isManual
        ? `Manual · LOD ${sseRounded}px${drsNote}`
        : gnssLowPrecision
          ? `LOD ${sseRounded}px · Precisión GNSS reducida${drsNote}`
          : wxPct > 25
            ? `LOD ${sseRounded}px · Estab. clima +${navPct}%${drsNote}`
            : missionProx !== 'NONE'
              ? `LOD ${sseRounded}px · Zona ${missionProx.toLowerCase()} lista${drsNote}`
              : `LOD ${sseRounded}px · Frustum óptimo${drsNote}`;

      const dim4d = isManual
        ? 'Ciclo horario y capas manuales'
        : wxPct > 20 || input.weather !== 'CLEAR'
          ? `4D clima ${wxPct}% · luces y radar activos`
          : isNightNow
            ? '4D transición nocturna coordinada'
            : this.aqiHazeFactor > 0.35
              ? `4D bruma AQI ${input.aqi} compensada`
              : '4D ciclo solar y capas en línea';

      const dim5d = isManual
        ? 'Onda 5D en ajuste manual'
        : input.basePhysics5D.enabled
          ? `5D ${effectiveFreq.toFixed(2)}Hz · acople ${effectiveCoupling.toFixed(2)}`
          : 'Campo 5D en reposo';

      let activeDecision = 'Equilibrio 3D/4D/5D';
      if (isManual) {
        activeDecision = 'Prioridad manual del usuario';
      } else if (gnssLowPrecision) {
        activeDecision = `GNSS reducido (${input.gnssPct}%) · apoyo visual`;
      } else if (decisionReasons.length > 0) {
        activeDecision = decisionReasons[0];
      } else if (resPct < 96 && input.regimeWeight > 0.3) {
        activeDecision = `DRS ${resPct}% · LOD ${sseRounded}px estable`;
      } else if (wxPct > 20) {
        activeDecision = `Clima activo (${wxPct}%) · 3D/4D/5D`;
      } else if (missionProx !== 'NONE') {
        activeDecision = 'Preparando entorno cercano en frustum';
      } else if (input.speedKmh > 140) {
        activeDecision = 'Sincronía 5D de desplazamiento rápido';
      }

      this.state = {
        mode: this.brainMode,
        activeDecision,
        dim3dStatus: dim3d,
        dim4dStatus: dim4d,
        dim5dStatus: dim5d,
        pendingSuggestion: this.pendingSuggestion,
        suggestedActionKind: this.pendingActionKind,
        gnssLowPrecision,
        missionProximity: missionProx,
        adaptiveSsePx: sseRounded,
        smoothedFps: Math.round(this.smoothedFps),
        smoothedMs: Number(smoothMs.toFixed(1)),
        regimeWeight: Number(clamp(input.regimeWeight, 0, 1).toFixed(2)),
        resolutionScale: Number(clamp(input.resolutionScale, 0.75, 1).toFixed(2)),
        cullingDistanceScale: Number(clamp(input.cullingDistanceScale, 0.68, 1).toFixed(2)),
        weatherEffectDensity: Number(clamp(input.weatherEffectDensity, 0.45, 1).toFixed(2)),
        distantNpcUpdateScale: Number(clamp(input.distantNpcUpdateScale, 0.25, 1).toFixed(2)),
        navStabilizationPct: navPct,
        weatherIntensityPct: wxPct,
        userOverrideCount: this.userOverrides.size,
      };
    }

    out.sseBudgetPx = Math.round(this.adaptiveSsePx);
    out.cullingDistanceScale = clamp(input.cullingDistanceScale, 0.68, 1);
    out.weatherEffectDensity = clamp(input.weatherEffectDensity, 0.45, 1);
    out.distantNpcUpdateScale = clamp(input.distantNpcUpdateScale, 0.25, 1);
    out.navStabilizationFactor = this.navStabilizationFactor;
    out.cameraAnticipationWeight = this.cameraAnticipationWeight;
    out.weatherIntensity = this.weatherIntensity;
    out.weatherLightBoost = weatherLightBoost;
    out.radarHighlightBoost = this.radarHighlightBoost;
    out.aqiHazeFactor = this.aqiHazeFactor;
    out.cityEmissiveScale = this.cityEmissiveScale;
    out.fogClarityScale = this.fogClarityScale;
    out.effectiveWaveFrequency = effectiveFreq;
    out.effectiveFifthDimCoupling = effectiveCoupling;
    out.layerPatch = layerPatch;
    out.autoOpticalFilter = autoOpticalFilter;
    out.shouldTriggerPulse5D = shouldTriggerPulse5D;
    out.state = this.state;
  }
}
