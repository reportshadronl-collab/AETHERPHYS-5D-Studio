/**
 * Integración de Suavizado de Entrada, Cámara y Telemetría (JavaScript + WebAssembly)
 * Licencia: MIT License (Código fuente)
 * Autor: Héctor Bienvenido Reynoso Rodríguez
 */

let smoothX = null;
let smoothY = null;
let smoothTelemetry = null;

function initInputSmoothers(initialX = 0.0, initialY = 0.0, initialTelemetry = 0.0) {
  smoothX = Module._channel_smoother_create(initialX);
  smoothY = Module._channel_smoother_create(initialY);
  smoothTelemetry = Module._channel_smoother_create(initialTelemetry);
}

function updateInputChannels(rawX, rawY, rawTelemetry = null) {
  if (!smoothX || !smoothY) {
    initInputSmoothers(rawX, rawY, rawTelemetry ?? 0.0);
  }

  const filteredX = Module._channel_smoother_update(smoothX, rawX);
  const filteredY = Module._channel_smoother_update(smoothY, rawY);
  const regimeX = Module._channel_smoother_get_regime(smoothX);
  const regimeY = Module._channel_smoother_get_regime(smoothY);

  let filteredTelemetry = null;
  if (rawTelemetry !== null && smoothTelemetry) {
    filteredTelemetry = Module._channel_smoother_update(smoothTelemetry, rawTelemetry);
  }

  return {
    x: filteredX,
    y: filteredY,
    regimeX,
    regimeY,
    telemetry: filteredTelemetry,
  };
}

function destroyInputSmoothers() {
  if (smoothX) Module._channel_smoother_destroy(smoothX);
  if (smoothY) Module._channel_smoother_destroy(smoothY);
  if (smoothTelemetry) Module._channel_smoother_destroy(smoothTelemetry);
  smoothX = smoothY = smoothTelemetry = null;
}

// Ejemplo de inicialización al cargar el módulo Wasm
Module.onRuntimeInitialized = () => {
  initInputSmoothers(0.0, 0.0, 0.0);
};
