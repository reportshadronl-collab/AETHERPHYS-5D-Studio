/**
 * Adaptive LOD & Asset Streaming Controller (`lod-asset-streaming`).
 *
 * Original Author: Héctor Bienvenido Reynoso Rodríguez
 * Origin: Santiago de los Caballeros, República Dominicana · 2026
 * Source Code License: MIT | Documentation: CC BY 4.0
 */

export enum StreamingAction {
  Steady = 0,
  PreloadPriority = 1,
  StepDownLOD = 2,
}

export type StreamingActionLabel = 'STEADY' | 'PRELOAD' | 'STEP_DOWN';

export interface StreamingControllerConfig {
  /** Smoothing factor during steady streaming demand */
  baseAlpha: number;
  /** Faster adaptation factor once a sustained regime shift is confirmed */
  regimeAlpha: number;
  /** Deviation multiplier treated as an isolated spike outlier */
  outlierThreshold: number;
  /** Sustained shift ratio indicating a real velocity/density regime change */
  regimeThreshold: number;
  /** Consecutive non-outlier shifted cycles required to confirm regime shift */
  regimeStreakRequired: number;
  /** Upper safety clamp for incoming signal values */
  maxSignalValue: number;
  /** High load threshold above which distant LODs step down instead of preloading */
  highLoadThreshold: number;
  /** Signal threshold (with confirmed regime) above which forward preloading activates */
  preloadThreshold?: number;
  /** Minimum absolute deviation floor */
  minDevAbs?: number;
  /** Initial mean absolute deviation baseline */
  initialDevAbs?: number;
}

export const DEFAULT_STREAMING_CONTROLLER_CONFIG: StreamingControllerConfig = {
  baseAlpha: 0.14,
  regimeAlpha: 0.55,
  outlierThreshold: 2.4,
  regimeThreshold: 1.35,
  regimeStreakRequired: 3,
  maxSignalValue: 5000.0,
  highLoadThreshold: 1.5,
};

export interface LodStreamingSnapshot {
  action: StreamingAction;
  actionLabel: StreamingActionLabel;
  rawSignal: number;
  smoothedSignal: number;
  regimeWeight: number;
  regimeConfirmed: boolean;
  preloadFactor: number;
  stepDownFactor: number;
  horizonDistanceScale: number;
  distantLodBias: number;
  waterTessellationCap: 0 | 1 | 2;
  envRefreshScale: number;
  distantFilament5DScale: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Computes a normalized streaming demand signal from forward player velocity
 * and nearby urban building density without any heap allocation.
 */
export function computeStreamingDemandSignal(
  forwardSpeedMps: number,
  nearbyUrbanDensity: number,
  swellPressure = 0
): number {
  const speedNorm = clamp(Math.abs(forwardSpeedMps) / 62.0, 0, 2.2);
  const densityNorm = clamp(nearbyUrbanDensity, 0, 1.0);
  const swellNorm = clamp(swellPressure, 0, 1.0);
  return 0.34 + densityNorm * 0.52 + speedNorm * 0.78 + swellNorm * 0.22;
}

/**
 * Adaptive LOD / Asset Streaming controller completing the Terra Viva triad
 * alongside FrameTimeSmoother and InputChannelSmoother.
 *
 * Zero heap allocations per frame. Filters isolated single-frame spikes (`isOutlier`)
 * so transient hiccups never trigger heavy asset preloads or abrupt LOD drops.
 */
export class LodStreamingController {
  private readonly cfg: StreamingControllerConfig;
  private readonly preloadThreshold: number;
  private readonly minDevAbs: number;
  private readonly initialDevAbs: number;

  private rawSignal_ = 0.5;
  private smoothedSignal_ = 0.5;
  private prevRawSignal_ = 0.5;
  private devAbs_ = 0.15;
  private regimeStreak_ = 0;
  private regimeWeight_ = 0.0;
  private regimeConfirmed_ = false;
  private initialized_ = false;

  private action_: StreamingAction = StreamingAction.Steady;
  private preloadFactor_ = 0.0;
  private stepDownFactor_ = 0.0;
  private horizonDistanceScale_ = 1.0;
  private distantLodBias_ = 1.0;
  private waterTessellationCap_: 0 | 1 | 2 = 2;
  private envRefreshScale_ = 1.0;
  private distantFilament5DScale_ = 1.0;

  private readonly snapshot: LodStreamingSnapshot = {
    action: StreamingAction.Steady,
    actionLabel: 'STEADY',
    rawSignal: 0.5,
    smoothedSignal: 0.5,
    regimeWeight: 0,
    regimeConfirmed: false,
    preloadFactor: 0,
    stepDownFactor: 0,
    horizonDistanceScale: 1,
    distantLodBias: 1,
    waterTessellationCap: 2,
    envRefreshScale: 1,
    distantFilament5DScale: 1,
  };

  constructor(config: Partial<StreamingControllerConfig> = {}) {
    this.cfg = { ...DEFAULT_STREAMING_CONTROLLER_CONFIG, ...config };
    this.preloadThreshold = config.preloadThreshold ?? 0.96;
    this.minDevAbs = Math.max(0.005, config.minDevAbs ?? 0.04);
    this.initialDevAbs = Math.max(this.minDevAbs, config.initialDevAbs ?? 0.14);
    this.devAbs_ = this.initialDevAbs;
  }

  public reset(initialSignal = 0.5): void {
    const safe = clamp(Number.isFinite(initialSignal) ? initialSignal : 0.5, 0, this.cfg.maxSignalValue);
    this.rawSignal_ = safe;
    this.smoothedSignal_ = safe;
    this.prevRawSignal_ = safe;
    this.devAbs_ = this.initialDevAbs;
    this.regimeStreak_ = 0;
    this.regimeWeight_ = 0.0;
    this.regimeConfirmed_ = false;
    this.action_ = StreamingAction.Steady;
    this.preloadFactor_ = 0.0;
    this.stepDownFactor_ = 0.0;
    this.horizonDistanceScale_ = 1.0;
    this.distantLodBias_ = 1.0;
    this.waterTessellationCap_ = 2;
    this.envRefreshScale_ = 1.0;
    this.distantFilament5DScale_ = 1.0;
    this.initialized_ = true;
  }

  /**
   * Evaluates one frame/cycle of streaming demand without allocations.
   *
   * @param rawSignal Player movement + nearby urban density demand signal.
   * @param renderPressureRatio Optional GPU/CPU frame budget ratio (`smoothedMs / targetBudgetMs`, 1.0 nominal).
   */
  public update(rawSignal: number, renderPressureRatio = 1.0): StreamingAction {
    if (!Number.isFinite(rawSignal)) {
      return this.action_;
    }

    const safeRaw = clamp(rawSignal, 0.0, this.cfg.maxSignalValue);
    if (!this.initialized_) {
      this.reset(safeRaw);
      return this.action_;
    }

    this.rawSignal_ = safeRaw;
    const stepChange = Math.abs(safeRaw - this.prevRawSignal_);
    this.prevRawSignal_ = safeRaw;

    const diff = safeRaw - this.smoothedSignal_;
    const absDiff = Math.abs(diff);
    const safeDev = Math.max(this.devAbs_, this.minDevAbs);

    // Reject isolated single-cycle spikes so transient bursts never thrash streaming state
    const isOutlier =
      absDiff > this.cfg.outlierThreshold * safeDev && stepChange > safeDev * 1.5;

    const ratioShifted =
      this.smoothedSignal_ > 0.05 &&
      (safeRaw > this.smoothedSignal_ * this.cfg.regimeThreshold ||
        safeRaw < this.smoothedSignal_ / this.cfg.regimeThreshold);
    const absShifted = absDiff > safeDev * this.cfg.regimeThreshold;
    const isSustainedHighDemand =
      safeRaw >= this.preloadThreshold && absDiff > safeDev * 0.75;
    const isShifted = ratioShifted || absShifted || isSustainedHighDemand;

    if (isShifted && !isOutlier) {
      this.regimeStreak_ += 1;
    } else {
      this.regimeStreak_ = Math.max(0, this.regimeStreak_ - 1);
    }

    this.regimeConfirmed_ = this.regimeStreak_ >= this.cfg.regimeStreakRequired;
    const targetRegime = this.regimeConfirmed_ ? 1.0 : 0.0;
    this.regimeWeight_ += 0.25 * (targetRegime - this.regimeWeight_);

    let alpha =
      this.cfg.baseAlpha + (this.cfg.regimeAlpha - this.cfg.baseAlpha) * this.regimeWeight_;
    if (isOutlier) {
      alpha *= 0.2;
    }

    this.smoothedSignal_ += alpha * diff;

    const devSample = isOutlier ? safeDev : absDiff;
    this.devAbs_ += 0.1 * (devSample - this.devAbs_);

    // Combine smoothed demand with render budget ratio to select Steady / PreloadPriority / StepDownLOD
    const safeLoadRatio = Number.isFinite(renderPressureRatio) ? Math.max(0, renderPressureRatio) : 1.0;
    const effectiveLoad = Math.max(this.smoothedSignal_, safeLoadRatio);
    const regimeActive = this.regimeWeight_ >= 0.35 || this.regimeConfirmed_;

    if (isOutlier && this.regimeWeight_ < 0.25) {
      // Isolated spike while steady: keep current action without thrashing
      this.action_ = StreamingAction.Steady;
    } else if (
      this.action_ === StreamingAction.StepDownLOD
        ? effectiveLoad >= this.cfg.highLoadThreshold * 0.86
        : effectiveLoad >= this.cfg.highLoadThreshold && (regimeActive || safeLoadRatio >= this.cfg.highLoadThreshold)
    ) {
      this.action_ = StreamingAction.StepDownLOD;
    } else if (
      this.action_ === StreamingAction.PreloadPriority
        ? this.smoothedSignal_ >= this.preloadThreshold * 0.84
        : this.smoothedSignal_ >= this.preloadThreshold && regimeActive
    ) {
      this.action_ = StreamingAction.PreloadPriority;
    } else {
      this.action_ = StreamingAction.Steady;
    }

    // Smoothly derive continuous 3D/4D/5D control scales
    const targetPreload =
      this.action_ === StreamingAction.PreloadPriority
        ? clamp((this.smoothedSignal_ - this.preloadThreshold * 0.8) / 0.55, 0.25, 1.0)
        : 0.0;
    const targetStepDown =
      this.action_ === StreamingAction.StepDownLOD
        ? clamp(
            0.38 +
              ((effectiveLoad - this.cfg.highLoadThreshold) /
                Math.max(0.5, this.cfg.highLoadThreshold * 0.6)) *
                0.62,
            0.25,
            1.0
          )
        : 0.0;

    const blendRate = 0.08 + 0.14 * this.regimeWeight_;
    this.preloadFactor_ += (targetPreload - this.preloadFactor_) * blendRate;
    this.stepDownFactor_ += (targetStepDown - this.stepDownFactor_) * blendRate;

    // Horizon distance anticipates ahead in PreloadPriority and contracts gently in StepDownLOD
    const targetHorizon = clamp(
      1.0 + this.preloadFactor_ * 0.24 - this.stepDownFactor_ * 0.26,
      0.72,
      1.26
    );
    const targetLodBias = clamp(
      1.0 - this.preloadFactor_ * 0.12 + this.stepDownFactor_ * 0.34,
      0.86,
      1.36
    );

    // 4D environment map / wet reflection interval scales up once regimeWeight confirms sustained shift
    const sustainedShiftLoad = clamp(
      this.regimeWeight_ * (this.action_ === StreamingAction.StepDownLOD ? 0.95 : 0.45) +
        this.stepDownFactor_ * 0.55,
      0.0,
      1.0
    );
    const targetEnvScale = 1.0 + sustainedShiftLoad * 1.65;

    // 5D distant energy filaments gently thin out under sustained step-down load without popping
    const targetFilament5D = clamp(
      1.0 - this.stepDownFactor_ * 0.52 - this.regimeWeight_ * 0.10,
      0.42,
      1.0
    );

    this.horizonDistanceScale_ += (targetHorizon - this.horizonDistanceScale_) * 0.16;
    this.distantLodBias_ += (targetLodBias - this.distantLodBias_) * 0.16;
    this.envRefreshScale_ += (targetEnvScale - this.envRefreshScale_) * 0.14;
    this.distantFilament5DScale_ += (targetFilament5D - this.distantFilament5DScale_) * 0.14;

    this.waterTessellationCap_ =
      this.stepDownFactor_ > 0.55 || (this.action_ === StreamingAction.StepDownLOD && this.regimeWeight_ > 0.72)
        ? 0
        : this.action_ === StreamingAction.StepDownLOD || this.stepDownFactor_ > 0.2
          ? 1
          : 2;

    return this.action_;
  }

  public get action(): StreamingAction {
    return this.action_;
  }

  public get actionLabel(): StreamingActionLabel {
    return this.action_ === StreamingAction.StepDownLOD
      ? 'STEP_DOWN'
      : this.action_ === StreamingAction.PreloadPriority
        ? 'PRELOAD'
        : 'STEADY';
  }

  public get smoothedSignal(): number {
    return this.smoothedSignal_;
  }

  public get regimeWeight(): number {
    return this.regimeWeight_;
  }

  public get regimeConfirmed(): boolean {
    return this.regimeConfirmed_;
  }

  public get preloadFactor(): number {
    return this.preloadFactor_;
  }

  public get stepDownFactor(): number {
    return this.stepDownFactor_;
  }

  public get horizonDistanceScale(): number {
    return this.horizonDistanceScale_;
  }

  public get distantLodBias(): number {
    return this.distantLodBias_;
  }

  public get waterTessellationCap(): 0 | 1 | 2 {
    return this.waterTessellationCap_;
  }

  public get envRefreshScale(): number {
    return this.envRefreshScale_;
  }

  public get distantFilament5DScale(): number {
    return this.distantFilament5DScale_;
  }

  public readSnapshot(): LodStreamingSnapshot {
    this.snapshot.action = this.action_;
    this.snapshot.actionLabel = this.actionLabel;
    this.snapshot.rawSignal = this.rawSignal_;
    this.snapshot.smoothedSignal = this.smoothedSignal_;
    this.snapshot.regimeWeight = this.regimeWeight_;
    this.snapshot.regimeConfirmed = this.regimeConfirmed_;
    this.snapshot.preloadFactor = this.preloadFactor_;
    this.snapshot.stepDownFactor = this.stepDownFactor_;
    this.snapshot.horizonDistanceScale = this.horizonDistanceScale_;
    this.snapshot.distantLodBias = this.distantLodBias_;
    this.snapshot.waterTessellationCap = this.waterTessellationCap_;
    this.snapshot.envRefreshScale = this.envRefreshScale_;
    this.snapshot.distantFilament5DScale = this.distantFilament5DScale_;
    return this.snapshot;
  }
}
