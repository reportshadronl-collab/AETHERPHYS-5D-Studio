/*
 * Suavizado de Entrada, Cámara y Telemetría (input-camera-smoother)
 * Licencia: MIT License (Código fuente)
 * Autor: Héctor Bienvenido Reynoso Rodríguez
 */

#include <algorithm>
#include <cmath>

struct InputSmootherConfig {
    float baseAlpha = 0.15f;       // Suavizado base ante ruido o micro-oscilaciones
    float regimeAlpha = 0.50f;     // Respuesta rápida ante un cambio sostenido de régimen
    float outlierThreshold = 2.5f; // Umbral de desviación para tratar un salto como pico aislado
    float regimeThreshold = 1.35f; // Relación sostenida que indica cambio de régimen
    int regimeStreakRequired = 3;  // Ciclos consecutivos necesarios para confirmar el cambio
    float maxDelta = 1000.0f;      // Límite de seguridad para saltos extremos de señal
};

class InputChannelSmoother {
public:
    explicit InputChannelSmoother(const InputSmootherConfig& cfg = InputSmootherConfig{})
        : cfg_(cfg) {}

    void reset(float initialValue = 0.0f) {
        smoothedValue_ = initialValue;
        prevRawValue_ = initialValue;
        devAbs_ = 1.0f;
        regimeStreak_ = 0;
        regimeWeight_ = 0.0f;
        initialized_ = true;
    }

    float update(float rawValue) {
        if (!initialized_) {
            reset(rawValue);
            return smoothedValue_;
        }

        float clampedRaw = std::clamp(rawValue, -cfg_.maxDelta, cfg_.maxDelta);
        float stepChange = std::fabs(clampedRaw - prevRawValue_);
        prevRawValue_ = clampedRaw;

        float diff = clampedRaw - smoothedValue_;
        float absDiff = std::fabs(diff);
        float safeDev = std::max(devAbs_, 0.01f);

        bool isOutlier = (absDiff > cfg_.outlierThreshold * safeDev) && (stepChange > safeDev * 1.5f);
        bool isSustainedShift = (absDiff > safeDev * cfg_.regimeThreshold);

        if (isSustainedShift && !isOutlier) {
            regimeStreak_++;
        } else {
            regimeStreak_ = std::max(0, regimeStreak_ - 1);
        }

        bool regimeConfirmed = (regimeStreak_ >= cfg_.regimeStreakRequired);
        float targetRegime = regimeConfirmed ? 1.0f : 0.0f;
        regimeWeight_ += 0.25f * (targetRegime - regimeWeight_);

        float alpha = cfg_.baseAlpha + (cfg_.regimeAlpha - cfg_.baseAlpha) * regimeWeight_;
        if (isOutlier) {
            alpha *= 0.2f;
        }

        smoothedValue_ += alpha * diff;

        float devSample = isOutlier ? safeDev : absDiff;
        devAbs_ += 0.1f * (devSample - devAbs_);

        return smoothedValue_;
    }

    float value() const { return smoothedValue_; }
    float regimeWeight() const { return regimeWeight_; }

private:
    InputSmootherConfig cfg_;
    float smoothedValue_ = 0.0f;
    float prevRawValue_ = 0.0f;
    float devAbs_ = 1.0f;
    int regimeStreak_ = 0;
    float regimeWeight_ = 0.0f;
    bool initialized_ = false;
};

extern "C" {

InputChannelSmoother* channel_smoother_create(float initial_val) {
    auto* s = new InputChannelSmoother();
    s->reset(initial_val);
    return s;
}

float channel_smoother_update(InputChannelSmoother* s, float raw_val) {
    if (!s) return raw_val;
    return s->update(raw_val);
}

float channel_smoother_get_regime(InputChannelSmoother* s) {
    if (!s) return 0.0f;
    return s->regimeWeight();
}

void channel_smoother_destroy(InputChannelSmoother* s) {
    delete s;
}

} // extern "C"
