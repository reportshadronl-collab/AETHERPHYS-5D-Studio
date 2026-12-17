import * as THREE from 'three';
import { InputChannelSmoother } from './inputCameraSmoother';
import { createSoftGlowTexture } from './PbrTextureLibrary';
import { CITIES, getCityDefinition, type CityId, type Physics5DConfig, type Physics5DMetrics, type WeatherMode } from './types';

const SPECIFIC_GAS_CONSTANT_AIR = 287.058; // J/(kg·K)
const STANDARD_PRESSURE_PA = 101325;
const THERMAL_EXPANSION_BETA = 0.0034; // ~1/293 K^-1
const EARTH_GRAVITY_MPS2 = 9.80665;

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _color = new THREE.Color();

function latLonUnit(lat: number, lon: number): THREE.Vector3 {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon + 180);
  return new THREE.Vector3(
    -Math.sin(phi) * Math.cos(theta),
    Math.cos(phi),
    Math.sin(phi) * Math.sin(theta)
  ).normalize();
}

export class WaveThermo5DPhysics {
  public orbitalGroup = new THREE.Group();
  public localGroup = new THREE.Group();

  public config: Physics5DConfig = {
    enabled: true,
    gravityScale: 1.0,
    ambientTempKelvin: 294,
    fifthDimCoupling: 0.65,
    waveFrequency: 1.25,
  };

  public metrics: Physics5DMetrics = {
    gravityMps2: EARTH_GRAVITY_MPS2,
    temperatureK: 294,
    airDensityKgM3: 1.201,
    entropyIndex: 0.42,
    thermalUpdraftMps: 0.35,
    waveEnergyDensity: 0.48,
  };

  private planetRadius: number;
  private glowTex: THREE.CanvasTexture;

  // Orbital visual layers
  private orbitalWaveMesh: THREE.Mesh;
  private orbitalWaveMat: THREE.ShaderMaterial;
  private orbitalPoints: THREE.Points;
  private orbitalPos: Float32Array;
  private orbitalVel: Float32Array;
  private orbitalCol: Float32Array;
  private orbitalTemp: Float32Array;
  private orbitalPhase5D: Float32Array;
  private orbitalCount = 900;

  // Local city visual layers
  private localWaveMesh: THREE.Mesh;
  private localWaveMat: THREE.ShaderMaterial;
  private localPoints: THREE.Points;
  private localPos: Float32Array;
  private localVel: Float32Array;
  private localCol: Float32Array;
  private localTemp: Float32Array;
  private localPhase5D: Float32Array;
  private localCount = 1200;

  // Active 5D Gravito-Thermal Pulse state
  private orbitalPulseAge = 99;
  private orbitalPulseDir = new THREE.Vector3(0, 1, 0);
  private localPulseAge = 99;
  private localPulseOrigin = new THREE.Vector3(0, 1, 0);
  private dynamicWaveFreq: number | null = null;
  private dynamicFifthDim: number | null = null;

  // High-precision 5D energy/data filaments
  private orbitalFilamentsGroup = new THREE.Group();
  private orbitalFilamentMeshes: THREE.Mesh[] = [];
  private orbitalFilamentMat!: THREE.ShaderMaterial;
  private orbitalOuterFilamentMat!: THREE.ShaderMaterial;
  private localFilamentsGroup = new THREE.Group();
  private localFilamentMeshes: THREE.Mesh[] = [];
  private localFilamentMat!: THREE.ShaderMaterial;
  private localOuterFilamentMat!: THREE.ShaderMaterial;

  private readonly fifthDimSmoother = new InputChannelSmoother({ initialDevAbs: 0.04, minDevAbs: 0.004 });
  private readonly waveFreqSmoother = new InputChannelSmoother({ initialDevAbs: 0.05, minDevAbs: 0.005 });
  private readonly filamentDensitySmoother = new InputChannelSmoother({ initialDevAbs: 0.04, minDevAbs: 0.004 });
  private readonly distantFilamentSmoother = new InputChannelSmoother({ initialDevAbs: 0.04, minDevAbs: 0.004 });
  private smoothedFifthDim = 0.65;
  private smoothedWaveFreq = 1.25;
  private smoothedFilamentDensity = 1.0;
  private smoothedDistantFilamentDensity = 1.0;

  private cityUnitDirs: THREE.Vector3[];

  constructor(planetRadius = 100) {
    this.planetRadius = planetRadius;
    this.glowTex = createSoftGlowTexture();

    this.cityUnitDirs = [
      latLonUnit(CITIES.madrid.lat, CITIES.madrid.lon),
      latLonUnit(CITIES.tokyo.lat, CITIES.tokyo.lon),
      latLonUnit(CITIES.santo_domingo.lat, CITIES.santo_domingo.lon),
      latLonUnit(CITIES.new_york.lat, CITIES.new_york.lon),
    ];

    // 1. Orbital 5D Gravitational & Thermodynamic Harmonic Shell
    const orbitalGeo = new THREE.SphereGeometry(planetRadius + 4.35, 96, 64);
    this.orbitalWaveMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(1, 0.2, 0.5).normalize() },
        uFifthDim: { value: this.config.fifthDimCoupling },
        uGravityScale: { value: this.config.gravityScale },
        uThermalNorm: { value: 0.39 },
        uWaveFreq: { value: this.config.waveFrequency },
        uPulseDir: { value: this.orbitalPulseDir },
        uPulseAge: { value: this.orbitalPulseAge },
        uCityDirs: { value: this.cityUnitDirs },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uFifthDim;
        uniform float uGravityScale;
        uniform float uWaveFreq;
        uniform vec3 uPulseDir;
        uniform float uPulseAge;
        varying vec3 vUnitPos;
        varying float vWaveVal;
        varying float vPulseWave;

        void main() {
          vec3 dir = normalize(position);
          vUnitPos = dir;

          float theta = acos(clamp(dir.y, -1.0, 1.0));
          float phi = atan(dir.z, dir.x);

          // 5D Kaluza-Klein standing spherical harmonics
          float wPhase = uTime * uWaveFreq * 1.4 + uFifthDim * 6.2831;
          float h1 = sin(theta * 6.0 - wPhase) * cos(phi * 4.0 + uTime * 0.65);
          float h2 = cos(theta * 9.0 + phi * 5.0 - wPhase * 0.8);
          float harmonic = mix(h1, h2, 0.5) * (0.28 + uFifthDim * 0.72);

          // Traveling geodesic 5D shockwave pulse
          float angDist = acos(clamp(dot(dir, normalize(uPulseDir)), -1.0, 1.0));
          float pulseFront = uPulseAge * 1.15;
          float pulseEnv = exp(-pow((angDist - pulseFront) * 6.5, 2.0)) * exp(-uPulseAge * 0.55);
          vPulseWave = pulseEnv * step(uPulseAge, 6.0);

          float disp = harmonic * (0.35 + uGravityScale * 0.45) + vPulseWave * 2.2;
          vec3 displaced = position + dir * disp;
          vWaveVal = harmonic;

          gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform float uFifthDim;
        uniform float uThermalNorm;
        uniform float uGravityScale;
        uniform vec3 uCityDirs[4];
        varying vec3 vUnitPos;
        varying float vWaveVal;
        varying float vPulseWave;

        void main() {
          vec3 dir = normalize(vUnitPos);
          float sunDot = dot(dir, normalize(uSunDir));
          float thermalDay = clamp(sunDot * 0.5 + 0.5, 0.0, 1.0);

          // City gravitational well harmonic rings
          float cityWells = 0.0;
          for (int i = 0; i < 4; i++) {
            float d = acos(clamp(dot(dir, normalize(uCityDirs[i])), -1.0, 1.0));
            float ring = smoothstep(0.028, 0.0, abs(fract(d * 14.0 - abs(vWaveVal) * 0.4) - 0.5));
            cityWells += ring * exp(-d * 4.2);
          }

          // Iso-contour 5D interference fringes
          float contour = smoothstep(0.84, 0.98, abs(sin(vWaveVal * 10.5)));

          vec3 coolGrav = vec3(0.16, 0.56, 0.98);
          vec3 warmThermo = vec3(0.98, 0.58, 0.22);
          vec3 pulseCol = vec3(0.45, 0.95, 1.0);

          float heatWeight = clamp(thermalDay * 0.6 + uThermalNorm * 0.4, 0.0, 1.0);
          vec3 baseCol = mix(coolGrav, warmThermo, heatWeight);
          baseCol = mix(baseCol, pulseCol, clamp(vPulseWave * 1.1, 0.0, 1.0));

          float alpha =
            (contour * (0.045 + uFifthDim * 0.085) + cityWells * 0.14) * (0.55 + uGravityScale * 0.35)
            + vPulseWave * 0.48;

          gl_FragColor = vec4(baseCol, clamp(alpha, 0.0, 0.62));
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.orbitalWaveMesh = new THREE.Mesh(orbitalGeo, this.orbitalWaveMat);
    this.orbitalWaveMesh.frustumCulled = false;
    this.orbitalGroup.add(this.orbitalWaveMesh);

    // 2. Orbital Thermogravitational Particle Swarm
    this.orbitalPos = new Float32Array(this.orbitalCount * 3);
    this.orbitalVel = new Float32Array(this.orbitalCount * 3);
    this.orbitalCol = new Float32Array(this.orbitalCount * 3);
    this.orbitalTemp = new Float32Array(this.orbitalCount);
    this.orbitalPhase5D = new Float32Array(this.orbitalCount);

    for (let i = 0; i < this.orbitalCount; i++) {
      const r = this.planetRadius + 2.2 + Math.random() * 7.8;
      const theta = Math.acos(2 * Math.random() - 1);
      const phi = Math.random() * Math.PI * 2;

      const px = r * Math.sin(theta) * Math.cos(phi);
      const py = r * Math.cos(theta);
      const pz = r * Math.sin(theta) * Math.sin(phi);

      const idx = i * 3;
      this.orbitalPos[idx] = px;
      this.orbitalPos[idx + 1] = py;
      this.orbitalPos[idx + 2] = pz;

      // Tangential Keplerian orbital velocity perpendicular to radius
      _v1.set(px, py, pz).normalize();
      _v2.set(0, 1, 0.25).normalize();
      _v3.crossVectors(_v2, _v1).normalize();
      if (_v3.lengthSq() < 0.01) _v3.set(1, 0, 0);
      const speed = 7.5 + Math.random() * 4.5;
      this.orbitalVel[idx] = _v3.x * speed;
      this.orbitalVel[idx + 1] = _v3.y * speed;
      this.orbitalVel[idx + 2] = _v3.z * speed;

      this.orbitalTemp[i] = 285 + (Math.random() - 0.5) * 35;
      this.orbitalPhase5D[i] = Math.random() * Math.PI * 2;
      this.writeThermoColor(this.orbitalCol, idx, this.orbitalTemp[i], this.config.ambientTempKelvin);
    }

    const orbitalPtsGeo = new THREE.BufferGeometry();
    orbitalPtsGeo.setAttribute('position', new THREE.BufferAttribute(this.orbitalPos, 3));
    orbitalPtsGeo.setAttribute('color', new THREE.BufferAttribute(this.orbitalCol, 3));
    const orbitalPtsMat = new THREE.PointsMaterial({
      size: 1.55,
      map: this.glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.orbitalPoints = new THREE.Points(orbitalPtsGeo, orbitalPtsMat);
    this.orbitalPoints.frustumCulled = false;
    this.orbitalGroup.add(this.orbitalPoints);

    // 3. Local City 5D Spacetime Curvature & Thermodynamic Metric Field
    const localGridGeo = new THREE.PlaneGeometry(240, 240, 96, 96);
    localGridGeo.rotateX(-Math.PI / 2);

    this.localWaveMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFifthDim: { value: this.config.fifthDimCoupling },
        uGravityScale: { value: this.config.gravityScale },
        uThermalNorm: { value: 0.39 },
        uWaveFreq: { value: this.config.waveFrequency },
        uFocusPos: { value: new THREE.Vector3(0, 0, 12) },
        uPulseOrigin: { value: this.localPulseOrigin },
        uPulseAge: { value: this.localPulseAge },
        uWeatherStorm: { value: 0 },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uFifthDim;
        uniform float uGravityScale;
        uniform float uWaveFreq;
        uniform vec3 uFocusPos;
        uniform vec3 uPulseOrigin;
        uniform float uPulseAge;
        varying vec2 vWorldXZ;
        varying float vPotential;
        varying float vPulseWave;

        void main() {
          vec3 pos = position;
          vWorldXZ = pos.xz;

          // Gravitational potential wells (city core + 4 skyscraper districts + player/aircraft)
          float rCenter = length(pos.xz);
          float wellCenter = -1.6 / (1.0 + (rCenter * rCenter) * 0.0014);

          float dFocus = length(pos.xz - uFocusPos.xz);
          float wellFocus = -0.95 / (1.0 + (dFocus * dFocus) * 0.012);

          float wellDistricts =
            -0.75 / (1.0 + dot(pos.xz - vec2(44.0, 44.0), pos.xz - vec2(44.0, 44.0)) * 0.003)
            -0.75 / (1.0 + dot(pos.xz - vec2(-44.0, 44.0), pos.xz - vec2(-44.0, 44.0)) * 0.003)
            -0.75 / (1.0 + dot(pos.xz - vec2(44.0, -44.0), pos.xz - vec2(44.0, -44.0)) * 0.003)
            -0.75 / (1.0 + dot(pos.xz - vec2(-44.0, -44.0), pos.xz - vec2(-44.0, -44.0)) * 0.003);

          float gravWell = (wellCenter + wellFocus + wellDistricts) * uGravityScale;

          // Coupled 5D gravitational interference wave
          float omega = uTime * uWaveFreq * 2.2;
          float waveA = sin(rCenter * 0.22 - omega + uFifthDim * 3.14159);
          float waveB = cos(dFocus * 0.34 - omega * 1.25);
          float waveInterference = (waveA * 0.55 + waveB * 0.45) * (0.12 + uFifthDim * 0.38);

          // Traveling 5D Gravito-Thermal Pulse shockwave
          float dPulse = length(pos.xz - uPulseOrigin.xz);
          float pulseFront = uPulseAge * 34.0;
          float pulseBand = exp(-pow((dPulse - pulseFront) * 0.14, 2.0)) * exp(-uPulseAge * 0.38);
          vPulseWave = pulseBand * step(uPulseAge, 5.5);

          pos.y += max(-0.18, gravWell * 0.14) + waveInterference * 0.45 + vPulseWave * 1.85;
          vPotential = gravWell + waveInterference;

          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uFifthDim;
        uniform float uThermalNorm;
        uniform float uWeatherStorm;
        varying vec2 vWorldXZ;
        varying float vPotential;
        varying float vPulseWave;

        void main() {
          float dist = length(vWorldXZ);
          float edgeFade = smoothstep(118.0, 32.0, dist);

          // Anti-aliased spacetime lattice & iso-potential rings
          vec2 gridUv = abs(fract(vWorldXZ * 0.16 - 0.5) - 0.5) / fwidth(vWorldXZ * 0.16);
          float gridLine = 1.0 - min(min(gridUv.x, gridUv.y), 1.0);

          float isoRing = smoothstep(0.86, 0.99, abs(sin(vPotential * 5.2)));

          vec3 gravCool = vec3(0.18, 0.65, 1.0);
          vec3 thermoWarm = vec3(0.98, 0.52, 0.18);
          vec3 stormIon = vec3(0.42, 0.78, 1.0);
          vec3 pulseGlow = vec3(0.65, 0.96, 1.0);

          vec3 col = mix(gravCool, thermoWarm, clamp(uThermalNorm + abs(vPotential) * 0.12, 0.0, 1.0));
          col = mix(col, stormIon, uWeatherStorm * 0.45);
          col = mix(col, pulseGlow, clamp(vPulseWave * 1.2, 0.0, 1.0));

          float alpha =
            (gridLine * 0.16 + isoRing * (0.12 + uFifthDim * 0.16)) * edgeFade
            + vPulseWave * 0.52 * edgeFade;

          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.68));
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.localWaveMesh = new THREE.Mesh(localGridGeo, this.localWaveMat);
    this.localWaveMesh.position.y = 0.24;
    this.localWaveMesh.frustumCulled = false;
    this.localGroup.add(this.localWaveMesh);

    // 4. Local City Convective Thermodynamic & Gravitational Particle Swarm
    this.localPos = new Float32Array(this.localCount * 3);
    this.localVel = new Float32Array(this.localCount * 3);
    this.localCol = new Float32Array(this.localCount * 3);
    this.localTemp = new Float32Array(this.localCount);
    this.localPhase5D = new Float32Array(this.localCount);

    for (let i = 0; i < this.localCount; i++) {
      this.respawnLocalParticle(i, Math.random() * 54);
    }

    const localPtsGeo = new THREE.BufferGeometry();
    localPtsGeo.setAttribute('position', new THREE.BufferAttribute(this.localPos, 3));
    localPtsGeo.setAttribute('color', new THREE.BufferAttribute(this.localCol, 3));
    const localPtsMat = new THREE.PointsMaterial({
      size: 0.95,
      map: this.glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.localPoints = new THREE.Points(localPtsGeo, localPtsMat);
    this.localPoints.frustumCulled = false;
    this.localGroup.add(this.localPoints);

    // 5. High-Precision Translucent 5D Energy/Data Filaments (Orbital Geodesic & Local Field Lines)
    this.build5DFilaments();
  }

  private build5DFilaments(): void {
    const filamentVert = /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `;

    const filamentFrag = /* glsl */ `
      uniform float uTime;
      uniform float uWaveFreq;
      uniform float uFifthDim;
      uniform float uPulseAge;
      uniform float uFilamentAlpha;
      uniform vec3 uPrimaryCol;
      uniform vec3 uAccentCol;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vec3 viewDir = normalize(vViewPos);
        float fresnelCore = pow(max(0.0, abs(dot(normalize(vNormalView), viewDir))), 0.65);

        // Dual counter-propagating precision data packets along spline U
        float travelA = fract(vUv.x * 2.5 - uTime * (0.18 + uWaveFreq * 0.14));
        float packetA = pow(max(0.0, sin(travelA * 3.14159265)), 10.0);

        float travelB = fract(-vUv.x * 4.0 - uTime * (0.28 + uFifthDim * 0.18));
        float packetB = pow(max(0.0, sin(travelB * 3.14159265)), 14.0) * 0.65;

        // End-cap fade so arcs emerge gracefully from gravity wells
        float endFade = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        float pulseSurge = exp(-uPulseAge * 0.65) * step(uPulseAge, 5.0) * 1.15;

        float energy = 0.22 + packetA * 1.45 + packetB * 0.95 + pulseSurge;
        vec3 col = mix(uPrimaryCol, uAccentCol, clamp(packetA + pulseSurge * 0.5, 0.0, 1.0));
        // Subtle HDR push on packets so UnrealBloomPass lifts the traveling nodes cleanly
        col *= (0.85 + (packetA + pulseSurge) * 0.72);

        float alpha = clamp(energy * fresnelCore * endFade * uFilamentAlpha * (0.45 + uFifthDim * 0.55), 0.0, 0.78);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `;

    this.orbitalFilamentMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uWaveFreq: { value: this.config.waveFrequency },
        uFifthDim: { value: this.config.fifthDimCoupling },
        uPulseAge: { value: 99 },
        uFilamentAlpha: { value: 0.42 },
        uPrimaryCol: { value: new THREE.Color(0x38bdf8) },
        uAccentCol: { value: new THREE.Color(0xfbbf24) },
      },
      vertexShader: filamentVert,
      fragmentShader: filamentFrag,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // 6 orbital great-circle energy/data filaments linking key hubs & geomagnetic poles
    const orbitalAnchorPairs: Array<[THREE.Vector3, THREE.Vector3]> = [
      [this.cityUnitDirs[0], this.cityUnitDirs[3]], // Madrid <-> New York
      [this.cityUnitDirs[0], this.cityUnitDirs[1]], // Madrid <-> Tokyo
      [this.cityUnitDirs[1], this.cityUnitDirs[3]], // Tokyo <-> New York
      [this.cityUnitDirs[2], this.cityUnitDirs[0]], // Santo Domingo <-> Madrid
      [latLonUnit(64, -18), latLonUnit(-42, 172)],  // Iceland <-> New Zealand geomagnetic meridian
      [latLonUnit(25, 55), latLonUnit(-23, -46)],   // Dubai <-> Sao Paulo equatorial flux
    ];

    this.orbitalOuterFilamentMat = this.orbitalFilamentMat.clone();
    for (let i = 0; i < orbitalAnchorPairs.length; i++) {
      const [a, b] = orbitalAnchorPairs[i];
      const pts: THREE.Vector3[] = [];
      const steps = 16;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        _v1.copy(a).lerp(b, t).normalize();
        const arch = Math.sin(t * Math.PI);
        const r = this.planetRadius + 2.8 + arch * 6.8;
        pts.push(_v1.clone().multiplyScalar(r));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const geo = new THREE.TubeGeometry(curve, 64, 0.24, 6, false);
      const mat = i >= 4 ? this.orbitalOuterFilamentMat : this.orbitalFilamentMat;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      this.orbitalFilamentMeshes.push(mesh);
      this.orbitalFilamentsGroup.add(mesh);
    }
    this.orbitalGroup.add(this.orbitalFilamentsGroup);

    this.localFilamentMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uWaveFreq: { value: this.config.waveFrequency },
        uFifthDim: { value: this.config.fifthDimCoupling },
        uPulseAge: { value: 99 },
        uFilamentAlpha: { value: 0.34 },
        uPrimaryCol: { value: new THREE.Color(0x22d3ee) },
        uAccentCol: { value: new THREE.Color(0xf59e0b) },
      },
      vertexShader: filamentVert,
      fragmentShader: filamentFrag,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // 8 elevated harmonic spline filaments connecting city core & skyline energy wells
    const localEndpoints: Array<[THREE.Vector3, THREE.Vector3, number]> = [
      [new THREE.Vector3(0, 6, 0), new THREE.Vector3(52, 16, 48), 54],
      [new THREE.Vector3(0, 6, 0), new THREE.Vector3(-52, 16, 48), 52],
      [new THREE.Vector3(0, 6, 0), new THREE.Vector3(48, 16, -52), 56],
      [new THREE.Vector3(0, 6, 0), new THREE.Vector3(-48, 16, -52), 50],
      [new THREE.Vector3(-82, 18, 12), new THREE.Vector3(82, 20, -14), 66],
      [new THREE.Vector3(-18, 18, -84), new THREE.Vector3(24, 20, 84), 62],
      [new THREE.Vector3(-64, 14, -46), new THREE.Vector3(64, 14, -46), 44],
      [new THREE.Vector3(-64, 14, 46), new THREE.Vector3(64, 14, 46), 44],
    ];

    this.localOuterFilamentMat = this.localFilamentMat.clone();
    for (let i = 0; i < localEndpoints.length; i++) {
      const [p0, p1, apexY] = localEndpoints[i];
      const mid = p0.clone().lerp(p1, 0.5);
      mid.y = apexY;
      const q1 = p0.clone().lerp(p1, 0.25);
      q1.y = apexY * 0.72;
      const q3 = p0.clone().lerp(p1, 0.75);
      q3.y = apexY * 0.72;
      const curve = new THREE.CatmullRomCurve3([p0, q1, mid, q3, p1]);
      const geo = new THREE.TubeGeometry(curve, 48, 0.19, 6, false);
      const mat = i >= 4 ? this.localOuterFilamentMat : this.localFilamentMat;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      this.localFilamentMeshes.push(mesh);
      this.localFilamentsGroup.add(mesh);
    }
    this.localGroup.add(this.localFilamentsGroup);
  }

  private respawnLocalParticle(i: number, yOverride?: number): void {
    const idx = i * 3;
    const angle = Math.random() * Math.PI * 2;
    const radius = 3 + Math.pow(Math.random(), 0.72) * 105;
    this.localPos[idx] = Math.cos(angle) * radius;
    this.localPos[idx + 1] = yOverride ?? 0.6 + Math.random() * 8;
    this.localPos[idx + 2] = Math.sin(angle) * radius;

    this.localVel[idx] = (Math.random() - 0.5) * 1.4;
    this.localVel[idx + 1] = (Math.random() - 0.3) * 1.2;
    this.localVel[idx + 2] = (Math.random() - 0.5) * 1.4;

    this.localTemp[i] = this.config.ambientTempKelvin + (Math.random() - 0.42) * 32;
    this.localPhase5D[i] = Math.random() * Math.PI * 2;
    this.writeThermoColor(this.localCol, idx, this.localTemp[i], this.config.ambientTempKelvin);
  }

  private writeThermoColor(arr: Float32Array, idx: number, tempK: number, ambientK: number): void {
    const delta = THREE.MathUtils.clamp((tempK - ambientK) / 36, -1, 1);
    if (delta >= 0) {
      // Warm rising plume: cyan-emerald -> solar gold -> amber-orange
      _color.setRGB(
        THREE.MathUtils.lerp(0.28, 1.0, delta),
        THREE.MathUtils.lerp(0.82, 0.58, delta * 0.8),
        THREE.MathUtils.lerp(0.95, 0.16, delta)
      );
    } else {
      // Cool sinking downdraft: cyan -> deep cobalt-indigo
      const c = -delta;
      _color.setRGB(
        THREE.MathUtils.lerp(0.28, 0.16, c),
        THREE.MathUtils.lerp(0.82, 0.42, c),
        THREE.MathUtils.lerp(0.95, 1.0, c)
      );
    }
    arr[idx] = _color.r;
    arr[idx + 1] = _color.g;
    arr[idx + 2] = _color.b;
  }

  public setConfig(patch: Partial<Physics5DConfig>): void {
    this.config = { ...this.config, ...patch };
    this.orbitalGroup.visible = this.config.enabled;
    this.localGroup.visible = this.config.enabled;
  }

  public setDynamicModulation(waveFrequency: number | null, fifthDimCoupling: number | null): void {
    this.dynamicWaveFreq = waveFrequency;
    this.dynamicFifthDim = fifthDimCoupling;
  }

  public triggerPulse(scaleView: 'GLOBE' | 'CITY', origin: THREE.Vector3): void {
    if (scaleView === 'GLOBE') {
      this.orbitalPulseAge = 0;
      if (origin.lengthSq() > 0.001) {
        this.orbitalPulseDir.copy(origin).normalize();
      }
    } else {
      this.localPulseAge = 0;
      this.localPulseOrigin.copy(origin);
    }
  }

  public update(
    dt: number,
    elapsed: number,
    scaleView: 'GLOBE' | 'CITY',
    focusPos: THREE.Vector3,
    sunDir: THREE.Vector3,
    dayFactor: number,
    weather: WeatherMode,
    cityId: CityId,
    effectDensity = 1.0,
    distantFilamentScale = 1.0
  ): Physics5DMetrics {
    this.orbitalGroup.visible = this.config.enabled;
    this.localGroup.visible = this.config.enabled;

    this.orbitalPulseAge = Math.min(99, this.orbitalPulseAge + dt);
    this.localPulseAge = Math.min(99, this.localPulseAge + dt);

    const gMps2 = EARTH_GRAVITY_MPS2 * this.config.gravityScale;
    const cityThermalBias = getCityDefinition(cityId).climateBiasK;
    const solarHeatK = dayFactor * 11.5 - (weather === 'STORM' ? 7.0 : weather === 'RAIN' ? 3.5 : 0);
    const effectiveTempK = THREE.MathUtils.clamp(
      this.config.ambientTempKelvin + cityThermalBias + solarHeatK,
      245,
      368
    );

    const focusHeightM = Math.max(0, scaleView === 'CITY' ? focusPos.y * 2.5 : 0);
    const scaleHeight = (SPECIFIC_GAS_CONSTANT_AIR * effectiveTempK) / Math.max(1.5, gMps2);
    const pressureAtAlt = STANDARD_PRESSURE_PA * Math.exp(-focusHeightM / Math.max(500, scaleHeight));
    const airDensity = pressureAtAlt / (SPECIFIC_GAS_CONSTANT_AIR * effectiveTempK);

    const rawWaveFreq = this.dynamicWaveFreq ?? this.config.waveFrequency;
    const rawFifthDim = this.dynamicFifthDim ?? this.config.fifthDimCoupling;
    this.smoothedWaveFreq = this.waveFreqSmoother.update(rawWaveFreq);
    this.smoothedFifthDim = this.fifthDimSmoother.update(rawFifthDim);
    const activeWaveFreq = this.smoothedWaveFreq;
    const activeFifthDim = this.smoothedFifthDim;

    // Compute local Rayleigh-Bénard thermal updraft & 5D wave potential at focus
    const cellSignal =
      Math.sin(focusPos.x * 0.045 + elapsed * 0.25) * Math.cos(focusPos.z * 0.045 - elapsed * 0.2) +
      0.5 * Math.cos((focusPos.x + focusPos.z) * 0.03 + activeFifthDim * 2.5);
    const plumeDeltaT = (effectiveTempK - 288) * 0.45 + cellSignal * (8.5 + dayFactor * 10);
    const thermalUpdraftMps =
      THERMAL_EXPANSION_BETA * plumeDeltaT * gMps2 * 0.14 +
      (weather === 'STORM' ? 1.15 : 0.0) * Math.sin(elapsed * 1.4);

    const pulseEnergy =
      (this.localPulseAge < 4.5 ? Math.exp(-this.localPulseAge * 0.7) * 0.65 : 0) +
      (this.orbitalPulseAge < 4.5 ? Math.exp(-this.orbitalPulseAge * 0.7) * 0.65 : 0);

    const waveEnergyDensity = THREE.MathUtils.clamp(
      0.22 + activeFifthDim * 0.45 + activeWaveFreq * 0.12 + pulseEnergy,
      0,
      1.5
    );
    const entropyIndex = THREE.MathUtils.clamp(
      ((effectiveTempK - 250) / 110) * 0.55 +
        (weather === 'STORM' ? 0.25 : weather === 'RAIN' ? 0.12 : 0) +
        activeFifthDim * 0.2,
      0.05,
      1.2
    );

    this.metrics = {
      gravityMps2: gMps2,
      temperatureK: effectiveTempK,
      airDensityKgM3: airDensity,
      entropyIndex,
      thermalUpdraftMps,
      waveEnergyDensity,
    };

    const thermalNorm = THREE.MathUtils.clamp((effectiveTempK - 255) / 100, 0, 1);

    const rawDensity = THREE.MathUtils.clamp(effectDensity, 0.45, 1.0);
    const rawDistantScale = THREE.MathUtils.clamp(distantFilamentScale, 0.4, 1.0);
    this.smoothedFilamentDensity = this.filamentDensitySmoother.update(rawDensity);
    this.smoothedDistantFilamentDensity = this.distantFilamentSmoother.update(rawDistantScale);
    const density = this.smoothedFilamentDensity;
    const distantDensity = this.smoothedDistantFilamentDensity;
    if (scaleView === 'GLOBE') {
      this.updateOrbitalSimulation(dt, elapsed, sunDir, thermalNorm, density, distantDensity);
    } else {
      this.updateLocalSimulation(dt, elapsed, focusPos, effectiveTempK, thermalNorm, dayFactor, weather, density, distantDensity);
    }

    return this.metrics;
  }

  private updateOrbitalSimulation(
    dt: number,
    elapsed: number,
    sunDir: THREE.Vector3,
    thermalNorm: number,
    density = 1.0,
    distantDensity = 1.0
  ): void {
    const activeWaveFreq = this.smoothedWaveFreq;
    const activeFifthDim = this.smoothedFifthDim;
    const u = this.orbitalWaveMat.uniforms;
    u.uTime.value = elapsed;
    (u.uSunDir.value as THREE.Vector3).copy(sunDir);
    u.uFifthDim.value = activeFifthDim;
    u.uGravityScale.value = this.config.gravityScale;
    u.uThermalNorm.value = thermalNorm;
    u.uWaveFreq.value = activeWaveFreq;
    (u.uPulseDir.value as THREE.Vector3).copy(this.orbitalPulseDir);
    u.uPulseAge.value = this.orbitalPulseAge;

    const fu = this.orbitalFilamentMat.uniforms;
    fu.uTime.value = elapsed;
    fu.uWaveFreq.value = activeWaveFreq;
    fu.uFifthDim.value = activeFifthDim;
    fu.uPulseAge.value = this.orbitalPulseAge;
    fu.uFilamentAlpha.value = 0.26 + density * 0.24;

    const ofu = this.orbitalOuterFilamentMat.uniforms;
    ofu.uTime.value = elapsed;
    ofu.uWaveFreq.value = activeWaveFreq;
    ofu.uFifthDim.value = activeFifthDim;
    ofu.uPulseAge.value = this.orbitalPulseAge;
    const outerAlphaScale = THREE.MathUtils.clamp((distantDensity - 0.35) / 0.65, 0.0, 1.0);
    ofu.uFilamentAlpha.value = (0.24 + density * 0.22) * outerAlphaScale;

    const activeOrbFilaments = Math.max(2, Math.round(this.orbitalFilamentMeshes.length * density * (0.72 + 0.28 * distantDensity)));
    for (let i = 0; i < this.orbitalFilamentMeshes.length; i++) {
      const outerVisible = i < 4 || outerAlphaScale > 0.06;
      this.orbitalFilamentMeshes[i].visible = i < activeOrbFilaments && outerVisible;
    }

    if (!this.config.enabled) return;

    const mu = 5200 * this.config.gravityScale;
    const minR = this.planetRadius + 2.0;
    const maxR = this.planetRadius + 13.0;
    const pulseActive = this.orbitalPulseAge < 4.5;
    const pulseFront = this.orbitalPulseAge * 1.15;

    const activeOrbitalCount = Math.max(180, Math.round(this.orbitalCount * density));
    this.orbitalPoints.geometry.setDrawRange(0, activeOrbitalCount);

    for (let i = 0; i < activeOrbitalCount; i++) {
      const idx = i * 3;
      const px = this.orbitalPos[idx];
      const py = this.orbitalPos[idx + 1];
      const pz = this.orbitalPos[idx + 2];

      const rSq = px * px + py * py + pz * pz;
      const r = Math.sqrt(rSq) || 1;
      const invR = 1 / r;
      const nx = px * invR;
      const ny = py * invR;
      const nz = pz * invR;

      // Central gravitational pull + orbital shell restoring spring
      const gravMag = -mu / Math.max(4000, rSq);
      const targetR =
        this.planetRadius +
        4.6 +
        Math.sin(this.orbitalPhase5D[i] + elapsed * activeWaveFreq) *
          (1.2 + activeFifthDim * 2.2);
      const radialRestore = (targetR - r) * (0.9 + this.config.gravityScale * 0.6);

      // Solar thermodynamic heating / nocturnal cooling
      const sunDot = nx * sunDir.x + ny * sunDir.y + nz * sunDir.z;
      const targetTemp = this.config.ambientTempKelvin + sunDot * 34;
      this.orbitalTemp[i] += (targetTemp - this.orbitalTemp[i]) * Math.min(1, dt * 1.8);
      const thermalLift = ((this.orbitalTemp[i] - this.config.ambientTempKelvin) / 34) * 1.4;

      let ax = nx * (gravMag * 0.04 + radialRestore + thermalLift);
      let ay = ny * (gravMag * 0.04 + radialRestore + thermalLift);
      let az = nz * (gravMag * 0.04 + radialRestore + thermalLift);

      // 5D shockwave radial expansion impulse
      if (pulseActive) {
        const ang = Math.acos(
          THREE.MathUtils.clamp(
            nx * this.orbitalPulseDir.x + ny * this.orbitalPulseDir.y + nz * this.orbitalPulseDir.z,
            -1,
            1
          )
        );
        const distDiff = Math.abs(ang - pulseFront);
        if (distDiff < 0.25) {
          const kick = (1 - distDiff / 0.25) * 14 * Math.exp(-this.orbitalPulseAge * 0.5);
          ax += nx * kick;
          ay += ny * kick;
          az += nz * kick;
        }
      }

      // Tangential angular drive to keep stable orbits
      const tx = -pz * invR;
      const tz = px * invR;
      const orbitDrive = 0.65 * Math.sqrt(this.config.gravityScale);
      ax += tx * orbitDrive;
      az += tz * orbitDrive;

      this.orbitalVel[idx] = (this.orbitalVel[idx] + ax * dt) * 0.996;
      this.orbitalVel[idx + 1] = (this.orbitalVel[idx + 1] + ay * dt) * 0.996;
      this.orbitalVel[idx + 2] = (this.orbitalVel[idx + 2] + az * dt) * 0.996;

      let nxPos = px + this.orbitalVel[idx] * dt;
      let nyPos = py + this.orbitalVel[idx + 1] * dt;
      let nzPos = pz + this.orbitalVel[idx + 2] * dt;

      const newR = Math.hypot(nxPos, nyPos, nzPos);
      if (newR < minR || newR > maxR) {
        const clampedR = THREE.MathUtils.clamp(newR, minR, maxR);
        const scale = clampedR / (newR || 1);
        nxPos *= scale;
        nyPos *= scale;
        nzPos *= scale;
      }

      this.orbitalPos[idx] = nxPos;
      this.orbitalPos[idx + 1] = nyPos;
      this.orbitalPos[idx + 2] = nzPos;
      this.writeThermoColor(this.orbitalCol, idx, this.orbitalTemp[i], this.config.ambientTempKelvin);
    }

    this.orbitalPoints.geometry.attributes.position.needsUpdate = true;
    this.orbitalPoints.geometry.attributes.color.needsUpdate = true;
  }

  private updateLocalSimulation(
    dt: number,
    elapsed: number,
    focusPos: THREE.Vector3,
    effectiveTempK: number,
    thermalNorm: number,
    dayFactor: number,
    weather: WeatherMode,
    density = 1.0,
    distantDensity = 1.0
  ): void {
    const activeWaveFreq = this.smoothedWaveFreq;
    const activeFifthDim = this.smoothedFifthDim;
    const u = this.localWaveMat.uniforms;
    u.uTime.value = elapsed;
    u.uFifthDim.value = activeFifthDim;
    u.uGravityScale.value = this.config.gravityScale;
    u.uThermalNorm.value = thermalNorm;
    u.uWaveFreq.value = activeWaveFreq;
    (u.uFocusPos.value as THREE.Vector3).copy(focusPos);
    (u.uPulseOrigin.value as THREE.Vector3).copy(this.localPulseOrigin);
    u.uPulseAge.value = this.localPulseAge;
    u.uWeatherStorm.value = weather === 'STORM' ? 1 : weather === 'RAIN' ? 0.5 : 0;

    const lfu = this.localFilamentMat.uniforms;
    lfu.uTime.value = elapsed;
    lfu.uWaveFreq.value = activeWaveFreq;
    lfu.uFifthDim.value = activeFifthDim;
    lfu.uPulseAge.value = this.localPulseAge;
    lfu.uFilamentAlpha.value = 0.2 + density * 0.22;

    const olfu = this.localOuterFilamentMat.uniforms;
    olfu.uTime.value = elapsed;
    olfu.uWaveFreq.value = activeWaveFreq;
    olfu.uFifthDim.value = activeFifthDim;
    olfu.uPulseAge.value = this.localPulseAge;
    const outerAlphaScale = THREE.MathUtils.clamp((distantDensity - 0.35) / 0.65, 0.0, 1.0);
    olfu.uFilamentAlpha.value = (0.18 + density * 0.2) * outerAlphaScale;

    const activeLocFilaments = Math.max(2, Math.round(this.localFilamentMeshes.length * density * (0.72 + 0.28 * distantDensity)));
    for (let i = 0; i < this.localFilamentMeshes.length; i++) {
      const outerVisible = i < 4 || outerAlphaScale > 0.06;
      this.localFilamentMeshes[i].visible = i < activeLocFilaments && outerVisible;
    }

    if (!this.config.enabled) return;

    const gAccel = -2.4 * this.config.gravityScale;
    const stormWindX = weather === 'STORM' ? 6.5 : weather === 'RAIN' ? 2.8 : 0.8;
    const pulseActive = this.localPulseAge < 4.5;
    const pulseFront = this.localPulseAge * 34;

    const activeLocalCount = Math.max(240, Math.round(this.localCount * density));
    this.localPoints.geometry.setDrawRange(0, activeLocalCount);

    for (let i = 0; i < activeLocalCount; i++) {
      const idx = i * 3;
      let px = this.localPos[idx];
      let py = this.localPos[idx + 1];
      let pz = this.localPos[idx + 2];

      // 1. Thermodynamic heat exchange (warm urban asphalt floor vs cool upper atmosphere)
      const altitudeCooling = py * 0.48;
      const urbanPlume =
        Math.sin(px * 0.065 + elapsed * 0.35) * Math.cos(pz * 0.065 - elapsed * 0.28) * (14 + dayFactor * 14);
      const focusWarmth = Math.exp(-((px - focusPos.x) ** 2 + (pz - focusPos.z) ** 2) * 0.004) * 14;
      const localTargetT = effectiveTempK + urbanPlume + focusWarmth - altitudeCooling;
      this.localTemp[i] += (localTargetT - this.localTemp[i]) * Math.min(1, dt * 1.6);

      // 2. Boussinesq thermal buoyancy + gravity
      const deltaT = this.localTemp[i] - effectiveTempK;
      const buoyancy = gAccel * -1 * THERMAL_EXPANSION_BETA * deltaT * 18.0;

      // 3. Central civic gravity well + 5D curl vorticity
      const rHoriz = Math.hypot(px, pz) + 0.001;
      const gravPull = (-1.6 * this.config.gravityScale) / (1 + rHoriz * 0.08);
      const curlAngle = this.localPhase5D[i] + elapsed * activeWaveFreq * 1.1 + py * 0.09;
      const vorticity = 0.85 + activeFifthDim * 2.4;

      let ax = (px / rHoriz) * gravPull + Math.cos(curlAngle) * vorticity + stormWindX;
      let ay = gAccel * 0.18 + buoyancy + Math.sin(elapsed * activeWaveFreq + this.localPhase5D[i]) * activeFifthDim * 1.4;
      let az = (pz / rHoriz) * gravPull + Math.sin(curlAngle) * vorticity;

      // 4. Active 5D Gravito-Thermal Wave Pulse impulse
      if (pulseActive) {
        const dx = px - this.localPulseOrigin.x;
        const dz = pz - this.localPulseOrigin.z;
        const d = Math.hypot(dx, dz) + 0.001;
        const diff = Math.abs(d - pulseFront);
        if (diff < 12) {
          const strength = (1 - diff / 12) * 28 * Math.exp(-this.localPulseAge * 0.45);
          ax += (dx / d) * strength;
          ay += strength * 0.65;
          az += (dz / d) * strength;
          this.localTemp[i] += strength * 0.45 * dt;
        }
      }

      this.localVel[idx] = (this.localVel[idx] + ax * dt) * 0.96;
      this.localVel[idx + 1] = (this.localVel[idx + 1] + ay * dt) * 0.96;
      this.localVel[idx + 2] = (this.localVel[idx + 2] + az * dt) * 0.96;

      px += this.localVel[idx] * dt;
      py += this.localVel[idx + 1] * dt;
      pz += this.localVel[idx + 2] * dt;

      // Ground thermal rebound or out-of-bounds respawn
      if (py < 0.35) {
        py = 0.38;
        this.localVel[idx + 1] = Math.abs(this.localVel[idx + 1]) * 0.35 + 0.6;
        this.localTemp[i] = effectiveTempK + 18 + Math.random() * 14;
      }

      if (py > 68 || Math.abs(px) > 122 || Math.abs(pz) > 122) {
        this.respawnLocalParticle(i);
      } else {
        this.localPos[idx] = px;
        this.localPos[idx + 1] = py;
        this.localPos[idx + 2] = pz;
        this.writeThermoColor(this.localCol, idx, this.localTemp[i], effectiveTempK);
      }
    }

    this.localPoints.geometry.attributes.position.needsUpdate = true;
    this.localPoints.geometry.attributes.color.needsUpdate = true;
  }

  public dispose(): void {
    this.orbitalWaveMesh.geometry.dispose();
    this.orbitalWaveMat.dispose();
    this.orbitalPoints.geometry.dispose();
    (this.orbitalPoints.material as THREE.Material).dispose();

    this.localWaveMesh.geometry.dispose();
    this.localWaveMat.dispose();
    this.localPoints.geometry.dispose();
    (this.localPoints.material as THREE.Material).dispose();

    for (const m of this.orbitalFilamentMeshes) {
      m.geometry.dispose();
    }
    this.orbitalFilamentMat.dispose();

    for (const m of this.localFilamentMeshes) {
      m.geometry.dispose();
    }
    this.localFilamentMat.dispose();

    this.glowTex.dispose();
  }
}
