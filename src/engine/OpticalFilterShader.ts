import * as THREE from 'three';
import type { OpticalFilterMode } from './types';

export const OpticalFilterShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uHasDepth: { value: 0.0 },
    uCameraNear: { value: 0.5 },
    uCameraFar: { value: 2600.0 },
    uFocusDistance: { value: 38.0 },
    uDofStrength: { value: 0.0 },
    uChromaticAberration: { value: 0.0008 },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uMode: { value: 0 }, // 0: NORMAL, 1: CINE_NOIR, 2: NIGHT_VISION, 3: THERMAL_RESCUE
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform float uHasDepth;
    uniform float uCameraNear;
    uniform float uCameraFar;
    uniform float uFocusDistance;
    uniform float uDofStrength;
    uniform float uChromaticAberration;
    uniform vec2 uResolution;
    uniform int uMode;
    uniform float uTime;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    float readLinearDepth(vec2 uv) {
      float z = texture2D(tDepth, clamp(uv, 0.001, 0.999)).x;
      float ndc = z * 2.0 - 1.0;
      return (2.0 * uCameraNear * uCameraFar) / max(0.0001, uCameraFar + uCameraNear - ndc * (uCameraFar - uCameraNear));
    }

    vec3 sampleCinematicColor(vec2 uv, out float centerAlpha) {
      vec4 baseTexel = texture2D(tDiffuse, uv);
      centerAlpha = baseTexel.a;
      vec3 baseCol = max(baseTexel.rgb, vec3(0.0));

      // Depth-aware 8-tap Bokeh Depth of Field (only active when GTAO/GBuffer depth is bound and uDofStrength > 0)
      if (uHasDepth > 0.5 && uDofStrength > 0.005) {
        float centerZ = readLinearDepth(uv);
        // Keep distant sky dome & focus zone crisp while softly defocusing out-of-focus planes
        float skyMask = 1.0 - smoothstep(uCameraFar * 0.82, uCameraFar * 0.96, centerZ);
        float focalBand = max(14.0, uFocusDistance * 0.58);
        float rawCoc = clamp((abs(centerZ - uFocusDistance) - focalBand * 0.35) / focalBand, 0.0, 1.0);
        float radiusPx = rawCoc * uDofStrength * 4.2 * mix(0.35, 1.0, skyMask);

        if (radiusPx > 0.25) {
          vec2 texelSize = 1.0 / max(uResolution, vec2(64.0));
          vec2 offsets[8];
          offsets[0] = vec2( 0.96,  0.26);
          offsets[1] = vec2( 0.35,  0.93);
          offsets[2] = vec2(-0.56,  0.83);
          offsets[3] = vec2(-0.98,  0.14);
          offsets[4] = vec2(-0.68, -0.73);
          offsets[5] = vec2( 0.12, -0.99);
          offsets[6] = vec2( 0.81, -0.58);
          offsets[7] = vec2( 0.45, -0.45);

          vec3 accum = baseCol;
          float totalW = 1.0;
          for (int i = 0; i < 8; i++) {
            vec2 sampleUv = clamp(uv + offsets[i] * texelSize * radiusPx, 0.002, 0.998);
            float sampleZ = readLinearDepth(sampleUv);
            // Prevent crisp foreground objects from bleeding heavily into background bokeh
            float depthGate = (sampleZ + 2.5 < centerZ && centerZ > uFocusDistance) ? 0.35 : 1.0;
            accum += max(texture2D(tDiffuse, sampleUv).rgb, vec3(0.0)) * depthGate;
            totalW += depthGate;
          }
          baseCol = accum / totalW;
        }
      }

      // Subtle optical edge Chromatic Aberration (center stays razor-sharp, lens perimeter refracts subtly)
      if (uChromaticAberration > 0.00005) {
        vec2 radial = uv - 0.5;
        float rLen = length(radial);
        float edgeWeight = smoothstep(0.14, 0.62, rLen);
        if (edgeWeight > 0.001) {
          vec2 shift = radial * (uChromaticAberration * edgeWeight);
          float rCh = max(texture2D(tDiffuse, clamp(uv + shift, 0.001, 0.999)).r, 0.0);
          float bCh = max(texture2D(tDiffuse, clamp(uv - shift, 0.001, 0.999)).b, 0.0);
          baseCol.r = mix(baseCol.r, rCh, 0.72 * edgeWeight);
          baseCol.b = mix(baseCol.b, bCh, 0.72 * edgeWeight);
        }
      }

      return baseCol;
    }

    vec3 thermalRamp(float t) {
      vec3 c0 = vec3(0.05, 0.08, 0.28);
      vec3 c1 = vec3(0.08, 0.42, 0.65);
      vec3 c2 = vec3(0.92, 0.48, 0.12);
      vec3 c3 = vec3(1.0, 0.96, 0.72);
      if (t < 0.35) return mix(c0, c1, t / 0.35);
      if (t < 0.72) return mix(c1, c2, (t - 0.35) / 0.37);
      return mix(c2, c3, (t - 0.72) / 0.28);
    }

    void main() {
      float alpha = 1.0;
      vec3 col = sampleCinematicColor(vUv, alpha);

      if (uMode == 0) {
        gl_FragColor = vec4(col, alpha);
        return;
      }

      // Soft Reinhard HDR-to-LDR compression so sunlit areas remain crisp prior to OutputPass
      vec3 ldr = col / (1.0 + col * 0.72);
      float luma = dot(ldr, vec3(0.299, 0.587, 0.114));
      float dist = distance(vUv, vec2(0.5));
      float vignette = smoothstep(0.92, 0.28, dist);

      if (uMode == 1) {
        // CINE_NOIR: balanced silver-halide cinema tone
        float contrast = smoothstep(0.05, 0.92, luma);
        vec3 silver = vec3(contrast * 0.94, contrast * 0.91, contrast * 0.86);
        float grain = (rand(vUv + fract(uTime)) - 0.5) * 0.032;
        vec3 graded = clamp((silver + grain) * mix(0.68, 1.0, vignette), 0.0, 1.0);
        gl_FragColor = vec4(pow(graded, vec3(2.2)), alpha);
        return;
      }

      if (uMode == 2) {
        // NIGHT_VISION: civil astronomical low-light emerald/cyan clarity without clipping
        float boosted = pow(clamp(luma * 1.18 + 0.035, 0.0, 0.96), 0.85);
        float scan = 0.96 + 0.04 * sin(vUv.y * 520.0);
        vec3 nv = vec3(boosted * 0.22, boosted * 0.92, boosted * 0.54) * scan;
        vec3 graded = clamp(nv * mix(0.68, 1.0, vignette), 0.0, 1.0);
        gl_FragColor = vec4(pow(graded, vec3(2.2)), alpha);
        return;
      }

      // THERMAL_RESCUE (uMode == 3): search & rescue wildfire/heat map
      float heatBias = max(ldr.r - ldr.b * 0.65, 0.0) * 0.42;
      float heat = clamp(luma * 0.88 + heatBias, 0.0, 1.0);
      vec3 therm = clamp(thermalRamp(heat) * mix(0.82, 1.0, vignette), 0.0, 1.0);
      gl_FragColor = vec4(pow(therm, vec3(2.2)), alpha);
    }
  `,
};

export function opticalFilterToInt(mode: OpticalFilterMode): number {
  if (mode === 'CINE_NOIR') return 1;
  if (mode === 'NIGHT_VISION') return 2;
  if (mode === 'THERMAL_RESCUE') return 3;
  return 0;
}

export function getSoftwareOpticalCssFilter(mode: OpticalFilterMode): string {
  if (mode === 'CINE_NOIR') return 'grayscale(0.95) contrast(1.28) brightness(0.95)';
  if (mode === 'NIGHT_VISION') return 'sepia(1) hue-rotate(85deg) saturate(2.1) brightness(1.18) contrast(1.12)';
  if (mode === 'THERMAL_RESCUE') return 'hue-rotate(190deg) saturate(2.4) contrast(1.32)';
  return 'none';
}
