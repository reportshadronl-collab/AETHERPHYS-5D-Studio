// Web Game Integration (JavaScript / TypeScript + WebAssembly)
// Assumes Emscripten compiled frame_time_smoother.cpp to smoother.js

let lastTime = performance.now();
let smoother = null;
let resolutionScale = 1.0;
let isPaused = false;

// Reset delta baseline when returning from a background tab
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    isPaused = true;
  } else {
    isPaused = false;
    lastTime = performance.now();
    if (smoother) {
      Module._smoother_destroy(smoother);
      smoother = Module._smoother_create(16.67);
    }
  }
});

function initFrameSmoother() {
  smoother = Module._smoother_create(16.67);
}

function gameLoop(now) {
  if (!isPaused && smoother) {
    const rawDeltaMs = now - lastTime;
    lastTime = now;

    const smoothMs = Module._smoother_update(smoother, rawDeltaMs);
    const regime = Module._smoother_get_regime_weight(smoother);

    // Gently step down internal render scale only during sustained load shifts
    const targetScale = smoothMs > 20.0 ? 0.85 : 1.0;
    const step = 0.02 + 0.08 * regime;
    resolutionScale += (targetScale - resolutionScale) * step;

    // Apply `resolutionScale` to your WebGL/Canvas viewport here
  } else {
    lastTime = now;
  }

  requestAnimationFrame(gameLoop);
}

// Start once Wasm Module is ready
Module.onRuntimeInitialized = () => {
  initFrameSmoother();
  requestAnimationFrame(gameLoop);
};
