# Web Game Frame-Time Smoother (C++ / WebAssembly)

Versión adaptada del filtro de coherencia de señal y detección de cambios de régimen para estabilizar *frametimes* y escalado dinámico de resolución (DRS) en videojuegos web.

## Archivos incluidos
* **`frame_time_smoother.cpp`**: Implementación ligera en C++ sin asignaciones dinámicas por fotograma, con exportaciones `extern "C"` listas para compilar a WebAssembly (Wasm).
* **`web_game_loop.js`**: Ejemplo de integración con `requestAnimationFrame` y manejo de `visibilitychange` para evitar saltos al cambiar de pestaña en el navegador.

## Compilación a WebAssembly (Emscripten)
```bash
emcc frame_time_smoother.cpp -O3 -s WASM=1 \
  -s EXPORTED_FUNCTIONS='["_smoother_create","_smoother_update","_smoother_get_regime_weight","_smoother_destroy"]' \
  -o smoother.js
```

## Funcionamiento
1. **Amortiguación de picos (*outliers*):** Un tirón aislado de un solo fotograma (por ejemplo, recolección de basura del navegador) se atenúa sin alterar de golpe la resolución interna.
2. **Detección de cambio de régimen:** Si la carga gráfica sube de forma sostenida durante varios fotogramas consecutivos, aumenta la velocidad de adaptación (`regimeWeight`) para ajustar la escala de renderizado con suavidad.
3. **Compatible con GPU de gama baja y alta:** En equipos modestos evita caídas bruscas y parpadeos de calidad; en equipos de gama alta estabiliza el ritmo de fotogramas ante escenas pesadas.
