import * as THREE from 'three';
import type { AirQualityLevel, RegionBiomeId } from './types';

export interface HeightFogUniforms {
  uHeightFogFalloff: { value: number };
}

export interface AtmosphereLightingResult {
  horizonColor: THREE.Color;
  zenithColor: THREE.Color;
  sunLightColor: THREE.Color;
  groundBounceColor: THREE.Color;
  fogDensity: number;
  heightFalloff: number;
  dayFactor: number;
  duskFactor: number;
  nightFactor: number;
}

interface BiomeClimateProfile {
  tintHex: number;
  humidity: number;
  turbidityBase: number;
  rayleighScale: number;
}

const BIOME_PROFILES: Record<RegionBiomeId, BiomeClimateProfile> = {
  mediterranean: { tintHex: 0xffd2a6, humidity: 0.44, turbidityBase: 2.3, rayleighScale: 1.05 },
  europe_north: { tintHex: 0xc2d8ee, humidity: 0.72, turbidityBase: 2.6, rayleighScale: 1.12 },
  north_america: { tintHex: 0xd4e2f2, humidity: 0.54, turbidityBase: 2.4, rayleighScale: 1.02 },
  latin_tropical: { tintHex: 0xb6e8dc, humidity: 0.86, turbidityBase: 3.1, rayleighScale: 0.96 },
  latin_andean: { tintHex: 0xdceeff, humidity: 0.32, turbidityBase: 1.65, rayleighScale: 1.24 },
  middle_east_arid: { tintHex: 0xf4c48c, humidity: 0.22, turbidityBase: 4.1, rayleighScale: 0.86 },
  africa_savanna: { tintHex: 0xf0be86, humidity: 0.36, turbidityBase: 3.6, rayleighScale: 0.92 },
  east_asia: { tintHex: 0xd0deec, humidity: 0.62, turbidityBase: 2.8, rayleighScale: 1.04 },
  southeast_asia: { tintHex: 0xbde6d4, humidity: 0.9, turbidityBase: 3.4, rayleighScale: 0.94 },
  oceania_coastal: { tintHex: 0xbbe2f8, humidity: 0.66, turbidityBase: 2.0, rayleighScale: 1.16 },
};

const _cZenithDay = new THREE.Color(0x1f5ca8);
const _cZenithDusk = new THREE.Color(0x1d2b4f);
const _cZenithNight = new THREE.Color(0x040710);
const _cZenithStorm = new THREE.Color(0x1d2633);

const _cHorizonDay = new THREE.Color(0x8ec1e8);
const _cHorizonDusk = new THREE.Color(0xe57f52);
const _cHorizonNight = new THREE.Color(0x09111f);
const _cHorizonStorm = new THREE.Color(0x364252);

const _cSunNoon = new THREE.Color(0xfff5e4);
const _cSunDusk = new THREE.Color(0xff924c);
const _cMoon = new THREE.Color(0x7aa2db);

const _cGroundDay = new THREE.Color(0x283242);
const _cGroundDusk = new THREE.Color(0x231b26);
const _cGroundNight = new THREE.Color(0x090e18);

const _cAqiMod = new THREE.Color(0xc4ccd6);
const _cAqiHazy = new THREE.Color(0xd2b38a);
const _cBiomeTmp = new THREE.Color();

export function createHeightFogUniforms(): HeightFogUniforms {
  return {
    uHeightFogFalloff: { value: 0.011 },
  };
}

/**
 * Injects world-altitude exponential fog attenuation into any Standard/Physical shader
 * using Three.js's built-in `fogDensity` and `fogColor` uniforms.
 */
export function injectHeightFogShader(
  shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string },
  heightFogUniforms: HeightFogUniforms
): void {
  shader.uniforms.uHeightFogFalloff = heightFogUniforms.uHeightFogFalloff;

  if (!shader.vertexShader.includes('vTvWorldY')) {
    shader.vertexShader =
      `varying float vTvWorldY;\n` +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         #ifdef USE_INSTANCING
           vec4 tvFogWorldPos = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
         #else
           vec4 tvFogWorldPos = modelMatrix * vec4(transformed, 1.0);
         #endif
         vTvWorldY = tvFogWorldPos.y;`
      );
  }

  if (!shader.fragmentShader.includes('uHeightFogFalloff')) {
    shader.fragmentShader =
      `uniform float uHeightFogFalloff;\nvarying float vTvWorldY;\n` +
      shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
          #ifdef FOG_EXP2
            float tvHeightAtten = exp(-max(0.0, vTvWorldY) * uHeightFogFalloff);
            float tvEffDensity = fogDensity * mix(0.42, 1.38, tvHeightAtten);
            float fogFactor = 1.0 - exp(-tvEffDensity * tvEffDensity * vFogDepth * vFogDepth);
          #else
            float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
          #endif
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, clamp(fogFactor, 0.0, 1.0));
        #endif`
      );
  }
}

export function applyHeightFogToMaterial(
  mat: THREE.Material,
  heightFogUniforms: HeightFogUniforms,
  cacheTag = 'tv_hfog'
): void {
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => `${prevKey ? prevKey() : 'std'}_${cacheTag}`;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) {
      prevCompile.call(mat, shader, renderer);
    }
    injectHeightFogShader(shader, heightFogUniforms);
  };
}

/**
 * Physical 4D Atmosphere System:
 * - Analytical Rayleigh + Henyey-Greenstein Mie sky dome synced to 4D solar angle
 * - Procedural volumetric sky cloud layers scaled smoothly by FrameTimeSmoother (`volumetricSampleScale`)
 * - Exponential height-based fog modulated by CityRegionalBrain biome climate, weather, and AQI
 */
export class Atmosphere4DSystem {
  public readonly skyMesh: THREE.Mesh;
  public readonly heightFogUniforms: HeightFogUniforms;

  private readonly skyMat: THREE.ShaderMaterial;
  private readonly result: AtmosphereLightingResult = {
    horizonColor: new THREE.Color(0x7aa3cc),
    zenithColor: new THREE.Color(0x1f5ca8),
    sunLightColor: new THREE.Color(0xfff1d6),
    groundBounceColor: new THREE.Color(0x1b2436),
    fogDensity: 0.00055,
    heightFalloff: 0.011,
    dayFactor: 1,
    duskFactor: 0,
    nightFactor: 0,
  };

  constructor() {
    this.heightFogUniforms = createHeightFogUniforms();

    const geo = new THREE.SphereGeometry(2800, 48, 32);
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
        uTime: { value: 0 },
        uTurbidity: { value: 2.4 },
        uRayleigh: { value: 1.05 },
        uMieCoeff: { value: 0.0055 },
        uMieG: { value: 0.82 },
        uWeatherIntensity: { value: 0 },
        uLightning: { value: 0 },
        uAqiHaze: { value: 0 },
        uBiomeTint: { value: new THREE.Color(0xd0deec) },
        uHorizonColor: { value: new THREE.Color(0x7aa3cc) },
        uZenithColor: { value: new THREE.Color(0x1f5ca8) },
        uVolumetricQuality: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          vec4 mv = viewMatrix * wp;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform float uTime;
        uniform float uTurbidity;
        uniform float uRayleigh;
        uniform float uMieCoeff;
        uniform float uMieG;
        uniform float uWeatherIntensity;
        uniform float uLightning;
        uniform float uAqiHaze;
        uniform vec3 uBiomeTint;
        uniform vec3 uHorizonColor;
        uniform vec3 uZenithColor;
        uniform float uVolumetricQuality;

        varying vec3 vWorldDir;

        const float PI = 3.14159265359;
        const vec3 BETA_R_BASE = vec3(5.8e-6, 1.35e-5, 3.31e-5);
        const vec3 MIE_CONST = vec3(1.84e14, 2.78e14, 4.08e14);

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float fbmClouds(vec2 p, float octavesFloat) {
          float sum = 0.0;
          float amp = 0.52;
          int maxOct = octavesFloat > 0.72 ? 5 : (octavesFloat > 0.48 ? 3 : 2);
          for (int i = 0; i < 5; i++) {
            if (i >= maxOct) break;
            sum += amp * noise2(p);
            p = p * 2.07 + vec2(1.7, -1.3);
            amp *= 0.5;
          }
          return sum;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          vec3 sunDir = normalize(uSunDir);

          float y = clamp(dir.y, 0.0, 1.0);
          float zenithCos = max(y, 0.025);
          float opticalDepth = 1.0 / (zenithCos + 0.15 * pow(93.885 - degrees(acos(zenithCos)), -1.253));
          float sR = 8400.0 * opticalDepth;
          float sM = 1250.0 * opticalDepth;

          float sunElev = sunDir.y;
          float dayFactor = smoothstep(-0.18, 0.34, sunElev);
          float duskFactor = exp(-pow((sunElev - 0.04) * 5.2, 2.0));
          float nightFactor = 1.0 - dayFactor;

          vec3 betaR = BETA_R_BASE * (uRayleigh + duskFactor * 0.65);
          float cMie = (0.2 * uTurbidity) * 1e-17;
          vec3 betaM = 0.434 * cMie * MIE_CONST * uMieCoeff * 200.0;
          vec3 extinction = exp(-(betaR * sR + betaM * sM));

          float cosTheta = dot(dir, sunDir);
          float rayleighPhase = 0.059683 * (1.0 + cosTheta * cosTheta);
          float g = uMieG;
          float g2 = g * g;
          float miePhase = 0.079577 * ((1.0 - g2) / pow(max(0.06, 1.0 - 2.0 * g * cosTheta + g2), 1.5));

          vec3 sunRadiance = mix(vec3(0.18, 0.24, 0.38), vec3(1.45, 1.28, 1.12), dayFactor);
          sunRadiance = mix(sunRadiance, vec3(1.65, 0.86, 0.44), duskFactor * 0.72);

          vec3 scatterRatio = (betaR * rayleighPhase + betaM * miePhase * (1.0 + uAqiHaze * 1.4)) / max(betaR + betaM, vec3(1e-6));
          vec3 skyScatter = scatterRatio * sunRadiance * (1.0 - extinction) * (0.48 + dayFactor * 0.88);
          skyScatter = mix(skyScatter, uZenithColor, pow(y, 0.55) * 0.32 + nightFactor * 0.65);
          skyScatter *= mix(vec3(1.0), uBiomeTint, 0.24 + uAqiHaze * 0.25);

          // Solar corona & crisp limb disc (suppressed behind thick storm overcast)
          float sunDisc = smoothstep(0.99935, 0.99985, cosTheta) * (1.0 - uWeatherIntensity * 0.85) * smoothstep(-0.08, 0.14, sunElev);
          float sunHalo = pow(max(cosTheta, 0.0), mix(18.0, 6.0, duskFactor + uAqiHaze * 0.5)) * (0.28 + duskFactor * 0.55) * (1.0 - uWeatherIntensity * 0.72);
          vec3 sunGlowCol = mix(vec3(1.0, 0.94, 0.82), vec3(1.0, 0.54, 0.22), duskFactor);
          skyScatter += sunGlowCol * (sunHalo + sunDisc * 3.8);

          // Subtle night starfield & moonlight sheen when nightFactor > 0.2
          if (nightFactor > 0.15 && dir.y > 0.04) {
            vec2 starCell = floor(dir.xz / max(0.18, dir.y + 0.35) * 190.0);
            float starVal = hash21(starCell);
            float twinkle = 0.72 + 0.28 * sin(uTime * 1.8 + starVal * 42.0);
            float starMask = step(0.9945, starVal) * nightFactor * (1.0 - uWeatherIntensity * 0.92) * smoothstep(0.04, 0.32, dir.y);
            skyScatter += vec3(0.75, 0.86, 1.0) * starMask * twinkle * 0.85;
          }

          // Volumetric sky cloud deck (octave count scaled dynamically by FrameTimeSmoother)
          if (dir.y > 0.01) {
            vec2 cloudUv = dir.xz / (dir.y + 0.14) * 1.45 + vec2(uTime * 0.0085, uTime * 0.0042);
            float cNoise = fbmClouds(cloudUv, uVolumetricQuality);
            float coverage = mix(0.42, 0.86, uWeatherIntensity);
            float cloudMask = smoothstep(1.0 - coverage, 1.0 - coverage + 0.26, cNoise);
            float horizonCloudFade = smoothstep(0.01, 0.16, dir.y);
            cloudMask *= horizonCloudFade;

            float forwardLit = pow(max(cosTheta, 0.0), 6.0) * 0.65;
            vec3 cloudBright = mix(vec3(0.88, 0.92, 0.98), vec3(1.0, 0.68, 0.44), duskFactor * 0.78);
            vec3 cloudDark = mix(vec3(0.28, 0.34, 0.44), vec3(0.08, 0.11, 0.18), nightFactor);
            vec3 cloudCol = mix(cloudDark, cloudBright, clamp(dayFactor * 0.85 + forwardLit * 0.45, 0.08, 1.0));
            cloudCol = mix(cloudCol, vec3(0.24, 0.28, 0.36), uWeatherIntensity * 0.65);
            cloudCol += vec3(0.68, 0.82, 1.0) * uLightning * 0.75;

            skyScatter = mix(skyScatter, cloudCol, cloudMask * mix(0.45, 0.92, uWeatherIntensity));
          }

          // Storm darkening & smooth horizon atmospheric haze matching scene.fog
          skyScatter = mix(skyScatter, uHorizonColor * (0.88 + uLightning * 0.35), uWeatherIntensity * 0.42);
          float horizonBlend = pow(1.0 - y, 3.2);
          vec3 finalCol = mix(skyScatter, uHorizonColor, clamp(horizonBlend * 0.92, 0.0, 1.0));

          // Below horizon hemisphere blends smoothly into horizon fog
          if (dir.y < 0.0) {
            finalCol = mix(uHorizonColor, uHorizonColor * 0.68, clamp(-dir.y * 2.5, 0.0, 1.0));
          }

          gl_FragColor = vec4(max(finalCol, vec3(0.0)), 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });

    this.skyMesh = new THREE.Mesh(geo, this.skyMat);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -10;
  }

  public update(params: {
    elapsed: number;
    sunAzimuthX: number;
    sunHeightY: number;
    sunElev: number;
    focusPos: THREE.Vector3;
    weatherIntensity: number;
    aqiHazeFactor: number;
    airQuality: AirQualityLevel;
    lightningBoost: number;
    fogClarityScale: number;
    regionBiome: RegionBiomeId;
    volumetricSampleScale: number;
  }): AtmosphereLightingResult {
    const profile = BIOME_PROFILES[params.regionBiome] ?? BIOME_PROFILES.mediterranean;
    const sunElev = params.sunElev;
    const dayFactor = THREE.MathUtils.smoothstep(sunElev, -0.18, 0.35);
    const duskFactor = Math.exp(-Math.pow((sunElev - 0.04) * 5.2, 2));
    const nightFactor = 1 - dayFactor;
    const wx = THREE.MathUtils.clamp(params.weatherIntensity, 0, 1);
    const aqi = THREE.MathUtils.clamp(params.aqiHazeFactor, 0, 1);

    // Follow camera/city focus so sky dome never clips
    this.skyMesh.position.set(params.focusPos.x, 0, params.focusPos.z);

    // Normalized sun vector in city coordinates
    const uSun = this.skyMat.uniforms.uSunDir.value as THREE.Vector3;
    uSun.set(params.sunAzimuthX, params.sunHeightY, 130).normalize();

    // Horizon & Zenith physical color targets calibrated by 4D solar angle, climate biome, storm, and AQI
    this.result.zenithColor
      .copy(_cZenithNight)
      .lerp(_cZenithDay, dayFactor)
      .lerp(_cZenithDusk, duskFactor * 0.45);

    this.result.horizonColor
      .copy(_cHorizonNight)
      .lerp(_cHorizonDay, dayFactor)
      .lerp(_cHorizonDusk, duskFactor * 0.62);

    _cBiomeTmp.setHex(profile.tintHex);
    this.result.horizonColor.lerp(_cBiomeTmp, 0.14 * dayFactor);

    if (wx > 0.01) {
      this.result.zenithColor.lerp(_cZenithStorm, wx * 0.72 * (0.28 + dayFactor * 0.72));
      this.result.horizonColor.lerp(_cHorizonStorm, wx * 0.78 * (0.32 + dayFactor * 0.68));
    }
    if (params.airQuality === 'MODERATE') {
      this.result.horizonColor.lerp(_cAqiMod, 0.18 * (0.3 + dayFactor * 0.7));
    } else if (params.airQuality === 'HAZY') {
      this.result.horizonColor.lerp(_cAqiHazy, 0.36 * (0.3 + dayFactor * 0.7));
    }
    if (params.lightningBoost > 0.05) {
      this.result.horizonColor.offsetHSL(0, 0, Math.min(0.18, params.lightningBoost * 0.065));
    }

    // Sun & ground bounce colors for PBR / IBL harmony
    this.result.sunLightColor
      .copy(_cSunNoon)
      .lerp(_cSunDusk, duskFactor * 0.72);
    if (nightFactor > 0.72) {
      this.result.sunLightColor.copy(_cMoon);
    }
    this.result.groundBounceColor
      .copy(_cGroundNight)
      .lerp(_cGroundDay, dayFactor)
      .lerp(_cGroundDusk, duskFactor * 0.45);

    // Exponential height-fog parameters driven by CityRegionalBrain climate & weather
    const humidityFogBoost = 0.75 + profile.humidity * 0.55;
    const baseWeatherDensity = THREE.MathUtils.lerp(0.00048, 0.00185, wx) * humidityFogBoost;
    const aqiDensity = aqi * 0.00165;
    const duskMistBonus = duskFactor * 0.00022 * profile.humidity;
    this.result.fogDensity = (baseWeatherDensity + aqiDensity + duskMistBonus) * params.fogClarityScale;

    // Height falloff: humid coastal / dawn mist hugs lower street altitude; storms thicken up into skyline
    this.result.heightFalloff = THREE.MathUtils.lerp(
      0.014 * (0.7 + profile.humidity * 0.6),
      0.0055,
      wx * 0.75
    );
    this.heightFogUniforms.uHeightFogFalloff.value = this.result.heightFalloff;

    this.result.dayFactor = dayFactor;
    this.result.duskFactor = duskFactor;
    this.result.nightFactor = nightFactor;

    const u = this.skyMat.uniforms;
    u.uTime.value = params.elapsed;
    u.uTurbidity.value = profile.turbidityBase + aqi * 3.8 + wx * 2.4;
    u.uRayleigh.value = profile.rayleighScale;
    u.uMieCoeff.value = 0.0045 + aqi * 0.008 + wx * 0.006;
    u.uWeatherIntensity.value = wx;
    u.uLightning.value = Math.min(1.0, params.lightningBoost * 0.65);
    u.uAqiHaze.value = aqi;
    (u.uBiomeTint.value as THREE.Color).copy(_cBiomeTmp);
    (u.uHorizonColor.value as THREE.Color).copy(this.result.horizonColor);
    (u.uZenithColor.value as THREE.Color).copy(this.result.zenithColor);
    u.uVolumetricQuality.value = THREE.MathUtils.clamp(params.volumetricSampleScale, 0.35, 1.0);

    return this.result;
  }

  public dispose(): void {
    this.skyMesh.geometry.dispose();
    this.skyMat.dispose();
  }
}
