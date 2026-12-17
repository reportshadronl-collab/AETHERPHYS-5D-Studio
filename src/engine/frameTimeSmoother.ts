export interface FrameTimeConfig {
  /** Smoothing factor during steady or noisy frames */
  baseAlpha: number;
  /** Faster adaptation factor when a sustained regime shift occurs */
  regimeAlpha: number;
  /** Deviation multiplier treated as an isolated single-frame outlier spike */
  outlierThreshold: number;
  /** Sustained ratio threshold indicating a real workload regime shift */
  regimeThreshold: number;
  /** Consecutive shifted non-outlier frames needed to confirm a regime change */
  regimeStreakRequired: number;
  /** Target frame budget in milliseconds (e.g. 16.67 ms for 60 Hz) */
  targetFrameMs: number;
  /** Minimum dynamic internal resolution scale */
  minResolutionScale: number;
  /** Maximum dynamic internal resolution scale */
  maxResolutionScale: number;
}

export interface AdaptivePerformanceSnapshot {
  rawMs: number;
  smoothedMs: number;
  regimeWeight: number;
  regimeConfirmed: boolean;
  smoothedFps: number;
  resolutionScale: number;
  cullingDistanceScale: number;
  weatherEffectDensity: number;
  distantNpcUpdateScale: number;
  shadowQualityScale: number;
  volumetricSampleScale: number;
  aoAndDofScale: number;
  sharpnessPriorityActive: boolean;
  envRefreshIntervalSec: number;
  waterTessellationTier: 0 | 1 | 2;
}

export const DEFAULT_FRAME_TIME_CONFIG: FrameTimeConfig = {
  baseAlpha: 0.12,
  regimeAlpha: 0.45,
  outlierThreshold: 2.5,
  regimeThreshold: 1.4,
  regimeStreakRequired: 4,
  targetFrameMs: 16.67,
  minResolutionScale: 0.75,
  maxResolutionScale: 1.0,
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Adaptive frame-time smoother & Dynamic Resolution Scaling (DRS) controller.
 * Separates isolated single-frame GC/hiccup spikes (`isOutlier`) from sustained
 * workload regime shifts (`regimeWeight`) so quality scales smoothly without flickering.
 * Prioritizes primary resolution sharpness by shedding volumetric, AO/DoF, and shadow cost
 * before lowering `resolutionScale`.
 */
export class FrameTimeSmoother {
  private readonly cfg: FrameTimeConfig;

  private rawMsValue = 16.67;
  private smoothedMsValue = 16.67;
  private devAbsMs = 2.0;
  private pendingOutlierStreak = 0;
  private regimeStreak = 0;
  private regimeWeightValue = 0.0;
  private regimeConfirmedValue = false;

  private sustainedPressureValue = 0.0;
  private resolutionScaleValue = 1.0;
  private cullingDistanceScaleValue = 1.0;
  private weatherEffectDensityValue = 1.0;
  private distantNpcUpdateScaleValue = 1.0;
  private shadowQualityScaleValue = 1.0;
  private volumetricSampleScaleValue = 1.0;
  private aoAndDofScaleValue = 1.0;
  private envRefreshIntervalSecValue = 0.38;
  private waterTessellationTierValue: 0 | 1 | 2 = 2;

  constructor(config: Partial<FrameTimeConfig> = {}) {
    this.cfg = { ...DEFAULT_FRAME_TIME_CONFIG, ...config };
    this.smoothedMsValue = Math.max(1.0, this.cfg.targetFrameMs);
  }

  public reset(initialFrameMs = this.cfg.targetFrameMs): void {
    const safeInitial = Math.max(1.0, initialFrameMs);
    this.rawMsValue = safeInitial;
    this.smoothedMsValue = safeInitial;
    this.devAbsMs = 2.0;
    this.pendingOutlierStreak = 0;
    this.regimeStreak = 0;
    this.regimeWeightValue = 0.0;
    this.regimeConfirmedValue = false;
  }

  /**
   * Call once per frame with delta time in milliseconds (e.g., dt * 1000.0).
   * Returns the filtered smoothed frame time in milliseconds.
   */
  public update(rawDeltaMs: number): number {
    // Clamp extreme tab-switch pauses so they do not poison the baseline
    const frameMs = clamp(rawDeltaMs, 1.0, 120.0);
    this.rawMsValue = frameMs;

    const diff = frameMs - this.smoothedMsValue;
    const absDiff = Math.abs(diff);
    const safeDev = Math.max(this.devAbsMs, 0.5);

    // Detect isolated single-frame spike (outlier) vs. sustained shift (regime change)
    const isHighJump =
      absDiff > this.cfg.outlierThreshold * safeDev && frameMs > this.smoothedMsValue;
    if (isHighJump) {
      this.pendingOutlierStreak += 1;
    } else {
      this.pendingOutlierStreak = 0;
    }

    // Only the first isolated spike is suppressed as an outlier; repeated high frames confirm a shift
    const isOutlier = isHighJump && this.pendingOutlierStreak === 1;
    const isShifted =
      frameMs > this.smoothedMsValue * this.cfg.regimeThreshold ||
      frameMs < this.smoothedMsValue / this.cfg.regimeThreshold;

    if (isShifted && !isOutlier) {
      this.regimeStreak += 1;
    } else {
      this.regimeStreak = Math.max(0, this.regimeStreak - 1);
    }

    this.regimeConfirmedValue = this.regimeStreak >= this.cfg.regimeStreakRequired;
    const targetRegime = this.regimeConfirmedValue ? 1.0 : 0.0;
    this.regimeWeightValue += 0.25 * (targetRegime - this.regimeWeightValue);

    let alpha =
      this.cfg.baseAlpha + (this.cfg.regimeAlpha - this.cfg.baseAlpha) * this.regimeWeightValue;
    if (isOutlier) {
      alpha *= 0.2; // Heavily damp single-frame spikes
    }

    this.smoothedMsValue += alpha * diff;

    // Update mean absolute deviation lightly (skipping extreme outliers)
    const devSample = isOutlier ? safeDev : absDiff;
    this.devAbsMs += 0.1 * (devSample - this.devAbsMs);

    return this.smoothedMsValue;
  }

  /**
   * Steps frame-time smoothing AND smoothly adapts graphics scalability tiers:
   * - Tier 1 (early sustained pressure / rising regimeWeight): sheds volumetric sampling,
   *   SSAO/GTAO + DoF cost, and shadow map resolution/radius FIRST while holding crispness at 1.0.
   * - Tier 2 (persistent higher pressure): smoothly engages DRS resolutionScale (0.75..1.0).
   */
  public updateAdaptive(
    rawDeltaMs: number,
    budgetMs = this.cfg.targetFrameMs * 1.2
  ): AdaptivePerformanceSnapshot {
    const smoothMs = this.update(rawDeltaMs);
    const regime = this.regimeWeightValue;
    const pressureThreshold = Math.max(18.5, budgetMs);
    const recoverThreshold = Math.max(15.0, pressureThreshold * 0.88);

    // Compute sustained pressure [0..1] from filtered smoothedMs:
    // single-frame outliers are damped by update() so smoothedMs stays below threshold
    let targetPressure = 0.0;
    if (smoothMs > pressureThreshold) {
      targetPressure = clamp(
        (smoothMs - pressureThreshold) / Math.max(12, pressureThreshold * 0.9),
        0,
        1
      );
    } else if (smoothMs < recoverThreshold) {
      targetPressure = 0.0;
    } else {
      // Hysteresis band: hold current pressure cleanly to eliminate border oscillation
      targetPressure = this.sustainedPressureValue;
    }

    // Step speed matches reference adaptive loop: slow when steady, faster once regime is confirmed
    const step = 0.02 + 0.08 * regime;
    this.sustainedPressureValue += (targetPressure - this.sustainedPressureValue) * step;
    const p = this.sustainedPressureValue;

    // Tier 1: shed volumetric sampling, AO/DoF post-process cost, and shadow resolution BEFORE sharpness
    const tier1 = clamp(p / 0.45, 0, 1);
    // Tier 2: only lower primary resolutionScale once Tier 1 headroom is mostly consumed
    const tier2 = clamp((p - 0.42) / 0.58, 0, 1);

    const targetVolumetric = clamp(1.0 - tier1 * 0.48 - tier2 * 0.17, 0.35, 1.0);
    const targetAoAndDof = clamp(1.0 - clamp(p / 0.58, 0, 1), 0.0, 1.0);
    const targetShadow = clamp(1.0 - tier1 * 0.34 - tier2 * 0.16, 0.5, 1.0);

    const targetResolution = clamp(
      this.cfg.maxResolutionScale -
        tier2 * (this.cfg.maxResolutionScale - this.cfg.minResolutionScale),
      this.cfg.minResolutionScale,
      this.cfg.maxResolutionScale
    );
    const targetCulling = clamp(1.0 - p * 0.32, 0.68, 1.0);
    const targetEffects = clamp(1.0 - p * 0.55, 0.45, 1.0);
    const targetDistantNpc = clamp(1.0 - p * 0.72, 0.28, 1.0);

    this.volumetricSampleScaleValue += (targetVolumetric - this.volumetricSampleScaleValue) * step;
    this.aoAndDofScaleValue += (targetAoAndDof - this.aoAndDofScaleValue) * step;
    this.shadowQualityScaleValue += (targetShadow - this.shadowQualityScaleValue) * step;
    this.resolutionScaleValue += (targetResolution - this.resolutionScaleValue) * step;
    this.cullingDistanceScaleValue += (targetCulling - this.cullingDistanceScaleValue) * step;
    this.weatherEffectDensityValue += (targetEffects - this.weatherEffectDensityValue) * step;
    this.distantNpcUpdateScaleValue += (targetDistantNpc - this.distantNpcUpdateScaleValue) * step;

    const reflLoad = clamp(regime * 0.55 + p * 0.45, 0, 1);
    const targetEnvInterval = 0.38 + reflLoad * 2.22; // 0.38s (high fidelity) -> 2.60s (heavy pressure)
    this.envRefreshIntervalSecValue += (targetEnvInterval - this.envRefreshIntervalSecValue) * 0.15;
    this.waterTessellationTierValue =
      p > 0.58 || (regime > 0.78 && p > 0.38)
        ? 0
        : p > 0.22 || regime > 0.48
          ? 1
          : 2;

    return this.getSnapshot();
  }

  public get smoothedMs(): number {
    return this.smoothedMsValue;
  }

  public get regimeWeight(): number {
    return this.regimeWeightValue;
  }

  public get resolutionScale(): number {
    return this.resolutionScaleValue;
  }

  public get cullingDistanceScale(): number {
    return this.cullingDistanceScaleValue;
  }

  public get weatherEffectDensity(): number {
    return this.weatherEffectDensityValue;
  }

  public get distantNpcUpdateScale(): number {
    return this.distantNpcUpdateScaleValue;
  }

  public get shadowQualityScale(): number {
    return this.shadowQualityScaleValue;
  }

  public get volumetricSampleScale(): number {
    return this.volumetricSampleScaleValue;
  }

  public get aoAndDofScale(): number {
    return this.aoAndDofScaleValue;
  }

  public get sharpnessPriorityActive(): boolean {
    return this.resolutionScaleValue >= 0.985 && this.sustainedPressureValue > 0.04;
  }

  public get envRefreshIntervalSec(): number {
    return this.envRefreshIntervalSecValue;
  }

  public get waterTessellationTier(): 0 | 1 | 2 {
    return this.waterTessellationTierValue;
  }

  public getSnapshot(): AdaptivePerformanceSnapshot {
    return {
      rawMs: this.rawMsValue,
      smoothedMs: this.smoothedMsValue,
      regimeWeight: this.regimeWeightValue,
      regimeConfirmed: this.regimeConfirmedValue,
      smoothedFps: clamp(1000 / Math.max(4, this.smoothedMsValue), 1, 240),
      resolutionScale: this.resolutionScaleValue,
      cullingDistanceScale: this.cullingDistanceScaleValue,
      weatherEffectDensity: this.weatherEffectDensityValue,
      distantNpcUpdateScale: this.distantNpcUpdateScaleValue,
      shadowQualityScale: this.shadowQualityScaleValue,
      volumetricSampleScale: this.volumetricSampleScaleValue,
      aoAndDofScale: this.aoAndDofScaleValue,
      sharpnessPriorityActive: this.sharpnessPriorityActive,
      envRefreshIntervalSec: this.envRefreshIntervalSecValue,
      waterTessellationTier: this.waterTessellationTierValue,
    };
  }
}
