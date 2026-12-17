export interface InputSmootherConfig {
  /** Base smoothing factor during steady signal or micro-oscillations */
  baseAlpha: number;
  /** Rapid response factor once a sustained regime shift is confirmed */
  regimeAlpha: number;
  /** Deviation multiplier treated as an isolated spike outlier */
  outlierThreshold: number;
  /** Sustained shift ratio relative to deviation indicating a regime change */
  regimeThreshold: number;
  /** Consecutive shifted cycles required to confirm regime shift */
  regimeStreakRequired: number;
  /** Safety clamp limit for extreme signal jumps */
  maxDelta: number;
  /** Initial mean absolute deviation baseline (1.0 default) */
  initialDevAbs?: number;
  /** Minimum deviation floor (0.01 default) */
  minDevAbs?: number;
  /** Clamp relative to current smoothed value instead of origin (for unbounded world coordinates) */
  relativeClamp?: boolean;
}

export const DEFAULT_INPUT_SMOOTHER_CONFIG: InputSmootherConfig = {
  baseAlpha: 0.15,
  regimeAlpha: 0.50,
  outlierThreshold: 2.5,
  regimeThreshold: 1.35,
  regimeStreakRequired: 3,
  maxDelta: 1000.0,
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Adaptive single-channel signal coherence smoother (`input-camera-smoother`).
 * Filters isolated spikes and micro-oscillations cleanly while ramping `regimeWeight`
 * during sustained turns, camera sweeps, or continuous telemetry changes.
 * Zero heap allocations per update call.
 */
export class InputChannelSmoother {
  private readonly cfg: InputSmootherConfig;
  private readonly initialDevAbs: number;
  private readonly minDevAbs: number;
  private readonly relativeClamp: boolean;

  private smoothedValue_ = 0.0;
  private prevRawValue_ = 0.0;
  private devAbs_ = 1.0;
  private regimeStreak_ = 0;
  private regimeWeight_ = 0.0;
  private initialized_ = false;

  constructor(config: Partial<InputSmootherConfig> = {}) {
    this.cfg = { ...DEFAULT_INPUT_SMOOTHER_CONFIG, ...config };
    this.initialDevAbs = Math.max(0.001, config.initialDevAbs ?? 1.0);
    this.minDevAbs = Math.max(0.0005, config.minDevAbs ?? 0.01);
    this.relativeClamp = Boolean(config.relativeClamp);
    this.devAbs_ = this.initialDevAbs;
  }

  public reset(initialValue = 0.0): void {
    this.smoothedValue_ = initialValue;
    this.prevRawValue_ = initialValue;
    this.devAbs_ = this.initialDevAbs;
    this.regimeStreak_ = 0;
    this.regimeWeight_ = 0.0;
    this.initialized_ = true;
  }

  public get isInitialized(): boolean {
    return this.initialized_;
  }

  public update(rawValue: number): number {
    if (!Number.isFinite(rawValue)) {
      return this.smoothedValue_;
    }
    if (!this.initialized_) {
      this.reset(rawValue);
      return this.smoothedValue_;
    }

    const clampedRaw = this.relativeClamp
      ? this.smoothedValue_ + clamp(rawValue - this.smoothedValue_, -this.cfg.maxDelta, this.cfg.maxDelta)
      : clamp(rawValue, -this.cfg.maxDelta, this.cfg.maxDelta);

    const stepChange = Math.abs(clampedRaw - this.prevRawValue_);
    this.prevRawValue_ = clampedRaw;

    const diff = clampedRaw - this.smoothedValue_;
    const absDiff = Math.abs(diff);
    const safeDev = Math.max(this.devAbs_, this.minDevAbs);

    const isOutlier = absDiff > this.cfg.outlierThreshold * safeDev && stepChange > safeDev * 1.5;
    const isSustainedShift = absDiff > safeDev * this.cfg.regimeThreshold;

    if (isSustainedShift && !isOutlier) {
      this.regimeStreak_ += 1;
    } else {
      this.regimeStreak_ = Math.max(0, this.regimeStreak_ - 1);
    }

    const regimeConfirmed = this.regimeStreak_ >= this.cfg.regimeStreakRequired;
    const targetRegime = regimeConfirmed ? 1.0 : 0.0;
    this.regimeWeight_ += 0.25 * (targetRegime - this.regimeWeight_);

    let alpha = this.cfg.baseAlpha + (this.cfg.regimeAlpha - this.cfg.baseAlpha) * this.regimeWeight_;
    if (isOutlier) {
      alpha *= 0.2;
    }

    this.smoothedValue_ += alpha * diff;

    const devSample = isOutlier ? safeDev : absDiff;
    this.devAbs_ += 0.1 * (devSample - this.devAbs_);

    return this.smoothedValue_;
  }

  /**
   * Shortest-arc cyclic wrapper (e.g. yaw in radians or 24-hour 4D solar cycle).
   * Prevents wraparound spikes across -PI/+PI or 0/24h boundaries.
   */
  public updateCyclic(rawValue: number, period: number): number {
    if (!Number.isFinite(rawValue)) {
      return this.smoothedValue_;
    }
    if (!this.initialized_) {
      this.reset(rawValue);
      return this.smoothedValue_;
    }
    const half = period * 0.5;
    let delta = (rawValue - this.smoothedValue_) % period;
    if (delta > half) delta -= period;
    if (delta < -half) delta += period;
    return this.update(this.smoothedValue_ + delta);
  }

  public get value(): number {
    return this.smoothedValue_;
  }

  public get regimeWeight(): number {
    return this.regimeWeight_;
  }
}

export interface SmoothedCameraTelemetrySnapshot {
  yaw: number;
  pitch: number;
  yawRegimeWeight: number;
  pitchRegimeWeight: number;
  posX: number;
  posY: number;
  posZ: number;
  fov: number;
  smoothTelemetry: number;
  telemetryRegimeWeight: number;
  solarHour4D: number;
  filament5DIntensity: number;
}

/**
 * Multi-channel pre-allocated smoother hub for Terra Viva camera rotation,
 * position tracking, zoom/FOV, speed telemetry, and 4D/5D transitions.
 */
export class InputCameraTelemetryHub {
  public readonly yaw = new InputChannelSmoother({ initialDevAbs: 0.04, minDevAbs: 0.004, relativeClamp: true });
  public readonly pitch = new InputChannelSmoother({ initialDevAbs: 0.03, minDevAbs: 0.003, relativeClamp: true });
  public readonly posX = new InputChannelSmoother({ initialDevAbs: 0.4, minDevAbs: 0.01, relativeClamp: true });
  public readonly posY = new InputChannelSmoother({ initialDevAbs: 0.25, minDevAbs: 0.01, relativeClamp: true });
  public readonly posZ = new InputChannelSmoother({ initialDevAbs: 0.4, minDevAbs: 0.01, relativeClamp: true });
  public readonly fov = new InputChannelSmoother({ initialDevAbs: 0.6, minDevAbs: 0.05 });
  public readonly telemetry = new InputChannelSmoother({ initialDevAbs: 1.5, minDevAbs: 0.05 });
  public readonly solarHour = new InputChannelSmoother({
    baseAlpha: 0.14,
    regimeAlpha: 0.42,
    initialDevAbs: 0.15,
    minDevAbs: 0.005,
    relativeClamp: true,
  });
  public readonly filament5D = new InputChannelSmoother({
    baseAlpha: 0.12,
    regimeAlpha: 0.40,
    initialDevAbs: 0.05,
    minDevAbs: 0.004,
  });

  private readonly snapshot: SmoothedCameraTelemetrySnapshot = {
    yaw: 0,
    pitch: 0,
    yawRegimeWeight: 0,
    pitchRegimeWeight: 0,
    posX: 0,
    posY: 0,
    posZ: 0,
    fov: 45,
    smoothTelemetry: 0,
    telemetryRegimeWeight: 0,
    solarHour4D: 14.5,
    filament5DIntensity: 0.65,
  };

  public resetPose(x: number, y: number, z: number, yaw = 0, pitch = 0, fov = 45, speedKmh = 0): void {
    this.posX.reset(x);
    this.posY.reset(y);
    this.posZ.reset(z);
    this.yaw.reset(yaw);
    this.pitch.reset(pitch);
    this.fov.reset(fov);
    this.telemetry.reset(speedKmh);
  }

  public readSnapshot(): SmoothedCameraTelemetrySnapshot {
    this.snapshot.yaw = this.yaw.value;
    this.snapshot.pitch = this.pitch.value;
    this.snapshot.yawRegimeWeight = this.yaw.regimeWeight;
    this.snapshot.pitchRegimeWeight = this.pitch.regimeWeight;
    this.snapshot.posX = this.posX.value;
    this.snapshot.posY = this.posY.value;
    this.snapshot.posZ = this.posZ.value;
    this.snapshot.fov = this.fov.value;
    this.snapshot.smoothTelemetry = this.telemetry.value;
    this.snapshot.telemetryRegimeWeight = this.telemetry.regimeWeight;
    this.snapshot.solarHour4D = this.solarHour.value;
    this.snapshot.filament5DIntensity = this.filament5D.value;
    return this.snapshot;
  }
}
