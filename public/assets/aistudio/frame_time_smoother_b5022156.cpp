#include <algorithm>
#include <cmath>
#include <cstddef>

struct FrameTimeConfig {
    float baseAlpha = 0.12f;       // Smoothing factor during steady/noisy frames
    float regimeAlpha = 0.45f;     // Faster adaptation when a sustained regime shift occurs
    float outlierThreshold = 2.5f; // Deviation multiplier treated as a single-frame spike
    float regimeThreshold = 1.4f;  // Sustained ratio threshold indicating a real regime shift
    int regimeStreakRequired = 4;  // Consecutive frames needed to confirm a regime shift
};

class FrameTimeSmoother {
public:
    explicit FrameTimeSmoother(const FrameTimeConfig& cfg = FrameTimeConfig{})
        : cfg_(cfg) {}

    void reset(float initialFrameMs = 16.67f) {
        smoothedMs_ = std::max(1.0f, initialFrameMs);
        devAbsMs_ = 2.0f;
        regimeStreak_ = 0;
        regimeWeight_ = 0.0f;
    }

    // Call once per frame with delta time in milliseconds (e.g., dt * 1000.0)
    float update(float rawDeltaMs) {
        // Clamp extreme tab-switch pauses so they don't poison the baseline
        float frameMs = std::clamp(rawDeltaMs, 1.0f, 120.0f);

        float diff = frameMs - smoothedMs_;
        float absDiff = std::fabs(diff);
        float safeDev = std::max(devAbsMs_, 0.5f);

        // Detect isolated spike (outlier) vs. sustained shift (regime change)
        bool isOutlier = (absDiff > cfg_.outlierThreshold * safeDev) && (frameMs > smoothedMs_);
        bool isShifted = (frameMs > smoothedMs_ * cfg_.regimeThreshold) ||
                         (frameMs < smoothedMs_ / cfg_.regimeThreshold);

        if (isShifted && !isOutlier) {
            regimeStreak_++;
        } else {
            regimeStreak_ = std::max(0, regimeStreak_ - 1);
        }

        bool regimeConfirmed = (regimeStreak_ >= cfg_.regimeStreakRequired);
        float targetRegime = regimeConfirmed ? 1.0f : 0.0f;
        regimeWeight_ += 0.25f * (targetRegime - regimeWeight_);

        float alpha = cfg_.baseAlpha + (cfg_.regimeAlpha - cfg_.baseAlpha) * regimeWeight_;
        if (isOutlier) {
            alpha *= 0.2f; // Heavily damp single-frame spikes
        }

        smoothedMs_ += alpha * diff;

        // Update mean absolute deviation lightly (skipping extreme outliers)
        float devSample = isOutlier ? safeDev : absDiff;
        devAbsMs_ += 0.1f * (devSample - devAbsMs_);

        return smoothedMs_;
    }

    float smoothedMs() const { return smoothedMs_; }
    float regimeWeight() const { return regimeWeight_; }

private:
    FrameTimeConfig cfg_;
    float smoothedMs_ = 16.67f;
    float devAbsMs_ = 2.0f;
    int regimeStreak_ = 0;
    float regimeWeight_ = 0.0f;
};

// C ABI exports for WebAssembly / JavaScript integration
extern "C" {

FrameTimeSmoother* smoother_create(float initial_ms) {
    auto* s = new FrameTimeSmoother();
    s->reset(initial_ms);
    return s;
}

float smoother_update(FrameTimeSmoother* s, float raw_delta_ms) {
    if (!s) return raw_delta_ms;
    return s->update(raw_delta_ms);
}

float smoother_get_regime_weight(FrameTimeSmoother* s) {
    if (!s) return 0.0f;
    return s->regimeWeight();
}

void smoother_destroy(FrameTimeSmoother* s) {
    delete s;
}

} // extern "C"
