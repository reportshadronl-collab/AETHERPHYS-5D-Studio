# Suavizado de Entrada, Cámara y Telemetría (`input-camera-smoother`)

[![Code License: MIT](https://img.shields.io/badge/Code_License-MIT-blue.svg)](LICENSE)
[![Docs License: CC BY 4.0](https://img.shields.io/badge/Docs_License-CC_BY_4.0-lightgrey.svg)](https://creativecommons.org/licenses/by/4.0/)

* **Autor:** Héctor Bienvenido Reynoso Rodríguez
* **Ubicación:** Santiago de los Caballeros, República Dominicana
* **Fecha:** 16 de diciembre de 2026

## 1. Resumen

Este módulo adapta la lógica de coherencia de señal y detección de cambios de régimen al **suavizado en tiempo real de entradas de usuario, movimiento de cámara y telemetría continua** (C++ / WebAssembly), siguiendo la misma arquitectura modular sin dependencias pesadas del repositorio.

* **Amortiguación de micro-oscilaciones y picos (*outliers*):** Filtra ruido puntual o vibraciones leves en lecturas de sensores, puntero o red sin introducir saltos bruscos.
* **Respuesta rápida ante cambios de régimen:** Cuando el desplazamiento o la señal cambia de forma sostenida durante varios ciclos consecutivos, incrementa `regimeWeight` para responder sin retardo excesivo.
* **Canales independientes sin asignaciones por ciclo:** Cada eje o variable (`x`, `y`, telemetría) opera en su propia instancia escalar en memoria fija.

## 2. Estructura de la carpeta

* **`input_camera_smoother.cpp`**: Implementación ligera en C++ con exportaciones `extern "C"` (`channel_smoother_create`, `channel_smoother_update`, `channel_smoother_get_regime`, `channel_smoother_destroy`) lista para compilar a WebAssembly.
* **`input_telemetry_loop.js`**: Wrapper en JavaScript para gestionar canales independientes de entrada (`x`, `y`) y telemetría en tiempo real.
* **`README.md`**: Documentación de arquitectura, parámetros y compilación.
* **`LICENSE`**: Texto completo de la licencia MIT para el código fuente.

## 3. Compilación a WebAssembly (Emscripten)

```bash
emcc input_camera_smoother.cpp -O3 -s WASM=1 \
  -s EXPORTED_FUNCTIONS='["_channel_smoother_create","_channel_smoother_update","_channel_smoother_get_regime","_channel_smoother_destroy"]' \
  -o input_smoother.js
```

## 4. Guía rápida de parámetros (`InputSmootherConfig`)

| Parámetro | Valor base | Función |
| :--- | :---: | :--- |
| `baseAlpha` | `0.15` | Factor de suavizado en estado estable o con ruido leve. |
| `regimeAlpha` | `0.50` | Factor de respuesta cuando se confirma un cambio sostenido. |
| `outlierThreshold` | `2.5` | Multiplicador de desviación para atenuar picos aislados. |
| `regimeThreshold` | `1.35` | Umbral relativo de desplazamiento sostenido. |
| `regimeStreakRequired` | `3` | Muestras consecutivas necesarias para confirmar cambio de régimen. |

## 5. Licencias (Doble Esquema: Código vs. Documentación)

Copyright (c) 2026 Héctor Bienvenido Reynoso Rodríguez.

* **Código fuente (`*.cpp`, `*.js`):** Distribuido bajo la **MIT License** (ver [`LICENSE`](LICENSE)).
* **Documentación y notas técnicas (`README.md`):** Distribuido bajo la licencia **Creative Commons Attribution 4.0 International (CC BY 4.0)**.
