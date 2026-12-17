import * as THREE from 'three';
import { getSharedCloudWispTexture } from './PbrTextureLibrary';
import { SceneObjectPool, type ViewCullingContext } from './RenderCullingAndPool';
import { getCityDefinition, type CityId, type GameMode, type RegionBiomeId, type WeatherMode } from './types';

interface CloudLobeOffset {
  ox: number;
  oy: number;
  oz: number;
  sx: number;
  sy: number;
  sz: number;
  yaw: number;
  tilt: number;
  shade: number;
}

interface CloudBankSeed {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  lobes: CloudLobeOffset[];
  wisps: Array<{ ox: number; oy: number; oz: number; scaleX: number; scaleY: number }>;
}

const MAX_POOLED_CLOUD_LOBES = 68;
const MAX_POOLED_CLOUD_WISPS = 36;

export class WeatherSystem {
  public group = new THREE.Group();
  private cloudInst: THREE.InstancedMesh;
  private cloudMat: THREE.MeshStandardMaterial;
  private cloudBanks: CloudBankSeed[] = [];

  private wispMat: THREE.SpriteMaterial;
  private wispPool: SceneObjectPool<THREE.Sprite>;

  private rainPoints: THREE.Points;
  private rainMat: THREE.PointsMaterial;
  private rainPositions: Float32Array;
  private rainCount = 1600;

  private windPoints: THREE.Points;
  private windMat: THREE.PointsMaterial;
  private windPositions: Float32Array;
  private windCount = 350;

  public lightningFlash = 0;
  private nextLightningTimer = 4.5;
  private boltPool: Array<{ line: THREE.Line; mat: THREE.LineBasicMaterial; positions: Float32Array }> = [];
  private boltAnchor = new THREE.Vector3();
  private dummy = new THREE.Object3D();
  private lobeColor = new THREE.Color();

  constructor() {
    // Organic multi-bank cumulus / stratocumulus formations (no identical puffs in concentric rows)
    const puffGeo = new THREE.IcosahedronGeometry(7.2, 2);
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.0,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    });

    this.cloudInst = new THREE.InstancedMesh(puffGeo, this.cloudMat, MAX_POOLED_CLOUD_LOBES);
    this.cloudInst.frustumCulled = false;

    const wispTex = getSharedCloudWispTexture();
    this.wispMat = new THREE.SpriteMaterial({
      map: wispTex,
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const wispSprites: THREE.Sprite[] = [];
    for (let i = 0; i < MAX_POOLED_CLOUD_WISPS; i++) {
      const sp = new THREE.Sprite(this.wispMat);
      sp.visible = false;
      this.group.add(sp);
      wispSprites.push(sp);
    }
    this.wispPool = new SceneObjectPool<THREE.Sprite>(wispSprites);

    // Deterministic organic sky lanes via golden-angle phyllotaxis + anisotropic wind-shear offsets
    let seed = 9137;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const bankCount = 22;
    const goldenAngle = 2.39996323;
    for (let i = 0; i < bankCount; i++) {
      const t = (i + 0.5) / bankCount;
      const dist = 78 + Math.sqrt(t) * 430 + (rand() - 0.5) * 48;
      const theta = i * goldenAngle + (rand() - 0.5) * 0.42;
      const altTier = i % 3 === 0 ? 136 : i % 3 === 1 ? 108 : 92;
      const baseAlt = altTier + (rand() - 0.5) * 22;
      const lobeCount = 2 + (i % 3); // 2, 3, or 4 irregular lobes per cloud bank

      const lobes: CloudLobeOffset[] = [];
      for (let l = 0; l < lobeCount; l++) {
        const isBaseSlab = l === 0;
        const spread = isBaseSlab ? 4.0 : 12.0 + rand() * 11.0;
        const ang = l * 2.1 + rand() * 1.4;
        lobes.push({
          ox: isBaseSlab ? 0 : Math.cos(ang) * spread,
          oy: isBaseSlab ? -2.2 : 1.5 + rand() * 5.2,
          oz: isBaseSlab ? 0 : Math.sin(ang) * spread * 0.72,
          sx: isBaseSlab ? 2.4 + rand() * 1.4 : 1.15 + rand() * 1.15,
          sy: isBaseSlab ? 0.36 + rand() * 0.14 : 0.52 + rand() * 0.42,
          sz: isBaseSlab ? 1.5 + rand() * 0.9 : 0.95 + rand() * 0.85,
          yaw: rand() * Math.PI,
          tilt: (rand() - 0.5) * 0.22,
          shade: isBaseSlab ? 0.86 : 0.95 + rand() * 0.05,
        });
      }

      const wisps = [
        {
          ox: (rand() - 0.5) * 14,
          oy: 0.8 + rand() * 3.2,
          oz: (rand() - 0.5) * 10,
          scaleX: 46 + rand() * 28,
          scaleY: 18 + rand() * 11,
        },
        {
          ox: (rand() - 0.5) * 20,
          oy: -1.4 + rand() * 2.5,
          oz: (rand() - 0.5) * 14,
          scaleX: 38 + rand() * 24,
          scaleY: 14 + rand() * 9,
        },
      ];

      const speed = 1.6 + rand() * 2.1;
      const windAngle = 0.22 + (rand() - 0.5) * 0.18;
      this.cloudBanks.push({
        x: Math.cos(theta) * dist,
        y: baseAlt,
        z: Math.sin(theta) * dist,
        vx: Math.cos(windAngle) * speed,
        vz: Math.sin(windAngle) * speed,
        radius: 38,
        lobes,
        wisps,
      });
    }
    this.group.add(this.cloudInst);

    // Rain particle curtain
    this.rainPositions = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainPositions[i * 3] = (Math.random() - 0.5) * 140;
      this.rainPositions[i * 3 + 1] = Math.random() * 75;
      this.rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 140;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE.PointsMaterial({
      color: 0xcbe4ff,
      size: 0.36,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(rainGeo, this.rainMat);
    this.rainPoints.frustumCulled = false;
    this.group.add(this.rainPoints);

    // Wind atmospheric motes
    this.windPositions = new Float32Array(this.windCount * 3);
    for (let i = 0; i < this.windCount; i++) {
      this.windPositions[i * 3] = (Math.random() - 0.5) * 120;
      this.windPositions[i * 3 + 1] = 1 + Math.random() * 28;
      this.windPositions[i * 3 + 2] = (Math.random() - 0.5) * 120;
    }
    const windGeo = new THREE.BufferGeometry();
    windGeo.setAttribute('position', new THREE.BufferAttribute(this.windPositions, 3));
    this.windMat = new THREE.PointsMaterial({
      color: 0xe2e8f0,
      size: 0.22,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    });
    this.windPoints = new THREE.Points(windGeo, this.windMat);
    this.windPoints.frustumCulled = false;
    this.group.add(this.windPoints);

    // Pooled 3D Storm Lightning Bolts (7 vertices per jagged discharge, reused with zero runtime GC)
    for (let b = 0; b < 2; b++) {
      const positions = new Float32Array(7 * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      this.group.add(line);
      this.boltPool.push({ line, mat, positions });
    }
  }

  public update(
    dt: number,
    weather: WeatherMode,
    nightFactor: number,
    focusCenter: THREE.Vector3,
    cullCtx?: ViewCullingContext,
    cameraForward?: THREE.Vector3,
    weatherIntensityOverride?: number,
    effectDensity = 1.0
  ): void {
    const density = THREE.MathUtils.clamp(effectDensity, 0.45, 1.0);
    const wxIntensity =
      typeof weatherIntensityOverride === 'number'
        ? THREE.MathUtils.clamp(weatherIntensityOverride, 0, 1)
        : weather === 'STORM'
          ? 1.0
          : weather === 'RAIN'
            ? 0.55
            : 0.0;

    const cloudDarkness = THREE.MathUtils.lerp(0.96, 0.36, wxIntensity);
    const nightDim = THREE.MathUtils.lerp(1.0, 0.26, nightFactor);
    const baseVal = cloudDarkness * nightDim;

    this.cloudMat.opacity = THREE.MathUtils.lerp(0.56, 0.9, wxIntensity);
    this.wispMat.color.setRGB(baseVal, baseVal * 1.02, Math.min(1, baseVal * 1.06));
    this.wispMat.opacity = THREE.MathUtils.lerp(0.36, 0.66, wxIntensity);

    const windMult = THREE.MathUtils.lerp(0.75, 3.8, wxIntensity);
    const scaleXZ = THREE.MathUtils.lerp(0.9, 1.46, wxIntensity);
    const scaleY = THREE.MathUtils.lerp(0.92, 1.38, wxIntensity);

    this.wispPool.beginFrame();
    let activeLobeSlot = 0;
    let visibleBanks = 0;

    for (let b = 0; b < this.cloudBanks.length; b++) {
      const bank = this.cloudBanks[b];
      bank.x += bank.vx * windMult * dt;
      bank.z += bank.vz * windMult * dt;
      if (bank.x > 540) bank.x -= 1080;
      if (bank.x < -540) bank.x += 1080;
      if (bank.z > 540) bank.z -= 1080;
      if (bank.z < -540) bank.z += 1080;

      if (cullCtx && !cullCtx.isPointVisible(bank.x, bank.y, bank.z, bank.radius, 980, false)) {
        continue;
      }

      visibleBanks += 1;
      for (let l = 0; l < bank.lobes.length; l++) {
        if (activeLobeSlot >= MAX_POOLED_CLOUD_LOBES) break;
        const lobe = bank.lobes[l];
        this.dummy.position.set(
          bank.x + lobe.ox * scaleXZ,
          bank.y + lobe.oy * scaleY,
          bank.z + lobe.oz * scaleXZ
        );
        this.dummy.rotation.set(lobe.tilt, lobe.yaw, 0, 'YXZ');
        this.dummy.scale.set(lobe.sx * scaleXZ, lobe.sy * scaleY, lobe.sz * scaleXZ);
        this.dummy.updateMatrix();
        this.cloudInst.setMatrixAt(activeLobeSlot, this.dummy.matrix);

        const cVal = baseVal * lobe.shade;
        this.lobeColor.setRGB(cVal, cVal * 1.01, Math.min(1, cVal * 1.05));
        this.cloudInst.setColorAt(activeLobeSlot, this.lobeColor);
        activeLobeSlot += 1;
      }

      const wispStep = density < 0.72 ? 2 : 1;
      for (let w = 0; w < bank.wisps.length; w += wispStep) {
        const sp = this.wispPool.acquire();
        if (!sp) break;
        const wSpec = bank.wisps[w];
        sp.position.set(
          bank.x + wSpec.ox * scaleXZ,
          bank.y + wSpec.oy * scaleY,
          bank.z + wSpec.oz * scaleXZ
        );
        sp.scale.set(wSpec.scaleX * scaleXZ, wSpec.scaleY * scaleY, 1);
      }
    }

    this.wispPool.endFrame();
    this.cloudInst.count = activeLobeSlot;
    if (activeLobeSlot > 0) {
      this.cloudInst.instanceMatrix.needsUpdate = true;
      if (this.cloudInst.instanceColor) this.cloudInst.instanceColor.needsUpdate = true;
    }
    cullCtx?.recordElements(visibleBanks, this.cloudBanks.length);

    // Rain simulation anchored ahead of camera frustum & ramped gradually
    const rainTargetOpacity = THREE.MathUtils.clamp(wxIntensity * 0.74, 0, 0.74);
    this.rainMat.opacity = THREE.MathUtils.lerp(this.rainMat.opacity, rainTargetOpacity, Math.min(1, dt * 3.5));
    this.rainPoints.visible = this.rainMat.opacity > 0.015;

    const fwdX = cameraForward ? cameraForward.x : 0;
    const fwdZ = cameraForward ? cameraForward.z : 0;
    const rainAnchorX = focusCenter.x + fwdX * 22;
    const rainAnchorZ = focusCenter.z + fwdZ * 22;

    const activeRainCount = Math.max(120, Math.round(this.rainCount * density));
    this.rainPoints.geometry.setDrawRange(0, activeRainCount);

    if (this.rainPoints.visible) {
      const fallSpeed = THREE.MathUtils.lerp(36, 58, wxIntensity);
      const windDrift = THREE.MathUtils.lerp(3, 16, wxIntensity);
      for (let i = 0; i < activeRainCount; i++) {
        const idx = i * 3;
        this.rainPositions[idx] += windDrift * dt;
        this.rainPositions[idx + 1] -= fallSpeed * dt;

        const outOfBounds =
          this.rainPositions[idx + 1] < 0 ||
          Math.abs(this.rainPositions[idx] - rainAnchorX) > 68 ||
          Math.abs(this.rainPositions[idx + 2] - rainAnchorZ) > 68;
        if (outOfBounds) {
          this.rainPositions[idx] = rainAnchorX + (Math.random() - 0.5) * 116;
          this.rainPositions[idx + 1] = this.rainPositions[idx + 1] < 0 ? 64 + Math.random() * 14 : Math.random() * 68;
          this.rainPositions[idx + 2] = rainAnchorZ + (Math.random() - 0.5) * 116;
        }
      }
      this.rainPoints.geometry.attributes.position.needsUpdate = true;
    }

    // Wind motes
    const activeWindCount = Math.max(80, Math.round(this.windCount * density));
    this.windPoints.geometry.setDrawRange(0, activeWindCount);
    for (let i = 0; i < activeWindCount; i++) {
      const idx = i * 3;
      this.windPositions[idx] += 4.5 * windMult * dt;
      this.windPositions[idx + 1] += Math.sin(this.windPositions[idx] * 0.15) * 0.6 * dt;
      if (this.windPositions[idx] > rainAnchorX + 65) {
        this.windPositions[idx] = rainAnchorX - 65;
        this.windPositions[idx + 2] = rainAnchorZ + (Math.random() - 0.5) * 120;
      }
    }
    this.windPoints.geometry.attributes.position.needsUpdate = true;

    // Storm lightning pulses + jagged sky-to-ground cloud bolts inside frustum
    if (weather === 'STORM' || wxIntensity > 0.72) {
      this.nextLightningTimer -= dt;
      if (this.nextLightningTimer <= 0) {
        this.lightningFlash = 1.0;
        this.nextLightningTimer = 2.6 + Math.random() * 4.8;

        const baseAngle = Math.random() * Math.PI * 2;
        const dist = 65 + Math.random() * 140;
        const bx = focusCenter.x + Math.cos(baseAngle) * dist;
        const bz = focusCenter.z + Math.sin(baseAngle) * dist;
        this.boltAnchor.set(bx, 58, bz);

        const inView = !cullCtx || cullCtx.isPointVisible(bx, 52, bz, 48, 860, false);
        for (let b = 0; b < this.boltPool.length; b++) {
          const bolt = this.boltPool[b];
          if (!inView && b > 0) {
            bolt.line.visible = false;
            continue;
          }
          const ox = bx + (b === 1 ? (Math.random() - 0.5) * 32 : 0);
          const oz = bz + (b === 1 ? (Math.random() - 0.5) * 32 : 0);
          const topY = 96 + Math.random() * 18;
          const botY = 4 + Math.random() * 14;
          for (let v = 0; v < 7; v++) {
            const t = v / 6;
            const jitter = v === 0 || v === 6 ? 0 : (Math.random() - 0.5) * 14;
            bolt.positions[v * 3] = ox + jitter;
            bolt.positions[v * 3 + 1] = THREE.MathUtils.lerp(topY, botY, t);
            bolt.positions[v * 3 + 2] = oz + (v === 0 || v === 6 ? 0 : (Math.random() - 0.5) * 14);
          }
          bolt.line.geometry.attributes.position.needsUpdate = true;
          bolt.line.visible = true;
        }
      }
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.5);
    for (let b = 0; b < this.boltPool.length; b++) {
      const bolt = this.boltPool[b];
      if (this.lightningFlash > 0.04 && (weather === 'STORM' || wxIntensity > 0.6)) {
        bolt.mat.opacity = Math.min(0.95, this.lightningFlash * 1.1);
      } else {
        bolt.line.visible = false;
        bolt.mat.opacity = 0;
      }
    }
  }

  public dispose(): void {
    this.cloudInst.geometry.dispose();
    this.cloudMat.dispose();
    this.wispMat.dispose();
    this.rainPoints.geometry.dispose();
    this.rainMat.dispose();
    this.windPoints.geometry.dispose();
    this.windMat.dispose();
    for (const b of this.boltPool) {
      b.line.geometry.dispose();
      b.mat.dispose();
    }
  }
}

export class DiegeticAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private radioGain: GainNode | null = null;
  private weatherGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private weatherSource: AudioBufferSourceNode | null = null;

  private stepTimer: number | null = null;
  private stepIndex = 0;

  private enabled = false;
  private currentCity: CityId = 'madrid';
  private currentWeather: WeatherMode = 'CLEAR';
  private currentMode: GameMode = 'ORBITAL';

  public setEnabled(on: boolean): void {
    this.enabled = on;
    if (on) {
      this.ensureInitialized();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0.35, this.ctx.currentTime, 0.15);
      }
    } else if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.12);
    }
  }

  public updateState(city: CityId, weather: WeatherMode, mode: GameMode): void {
    this.currentCity = city;
    this.currentWeather = weather;
    this.currentMode = mode;

    if (!this.ctx || !this.weatherGain || !this.engineGain || !this.radioGain) return;
    const now = this.ctx.currentTime;

    // Weather rain/wind volume
    const weatherLevel =
      mode === 'ORBITAL' ? 0.02 : weather === 'STORM' ? 0.28 : weather === 'RAIN' ? 0.16 : 0.03;
    this.weatherGain.gain.setTargetAtTime(weatherLevel, now, 0.35);

    // Propeller hum in Pilot mode
    const engineLevel = mode === 'PILOT' ? 0.09 : 0.0;
    this.engineGain.gain.setTargetAtTime(engineLevel, now, 0.25);

    // Local radio plays loudest in Pedestrian & Pilot mode
    const radioLevel = mode === 'ORBITAL' ? 0.08 : 0.24;
    this.radioGain.gain.setTargetAtTime(radioLevel, now, 0.3);
  }

  private ensureInitialized(): void {
    if (this.ctx) return;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
    } catch {
      this.ctx = null;
      return;
    }
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0;
    this.masterGain.connect(this.ctx.destination);

    // Warm FM radio filter chain
    const radioFilter = this.ctx.createBiquadFilter();
    radioFilter.type = 'bandpass';
    radioFilter.frequency.value = 950;
    radioFilter.Q.value = 0.7;

    this.radioGain = this.ctx.createGain();
    this.radioGain.gain.value = 0.22;
    radioFilter.connect(this.radioGain);
    this.radioGain.connect(this.masterGain);

    // Ambient weather noise generator
    const bufferSize = this.ctx.sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const out = this.noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      out[i] = (lastOut + 0.04 * white) / 1.04;
      lastOut = out[i];
    }

    const weatherFilter = this.ctx.createBiquadFilter();
    weatherFilter.type = 'lowpass';
    weatherFilter.frequency.value = 1200;

    this.weatherGain = this.ctx.createGain();
    this.weatherGain.gain.value = 0.03;

    this.weatherSource = this.ctx.createBufferSource();
    this.weatherSource.buffer = this.noiseBuffer;
    this.weatherSource.loop = true;
    this.weatherSource.connect(weatherFilter);
    weatherFilter.connect(this.weatherGain);
    this.weatherGain.connect(this.masterGain);
    this.weatherSource.start();

    // Gentle aircraft prop hum
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 72;
    const engFilter = this.ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 180;
    this.engineOsc.connect(engFilter);
    engFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);
    this.engineOsc.start();

    // Regional-flavored melodic radio sequencer across all global biomes
    const biomeScales: Record<RegionBiomeId, number[]> = {
      mediterranean: [220, 261.63, 293.66, 329.63, 392, 440],
      europe_north: [196, 233.08, 261.63, 311.13, 349.23, 392],
      latin_tropical: [246.94, 293.66, 329.63, 369.99, 440, 493.88],
      latin_andean: [220, 261.63, 293.66, 349.23, 392, 440],
      north_america: [196, 233.08, 261.63, 293.66, 349.23, 392],
      east_asia: [261.63, 293.66, 329.63, 392, 440, 523.25],
      southeast_asia: [246.94, 277.18, 329.63, 369.99, 440, 493.88],
      middle_east_arid: [220, 233.08, 277.18, 293.66, 349.23, 440],
      africa_savanna: [246.94, 293.66, 329.63, 392, 440, 493.88],
      oceania_coastal: [261.63, 293.66, 349.23, 392, 440, 523.25],
    };

    this.stepTimer = window.setInterval(() => {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      const biome = getCityDefinition(this.currentCity).regionBiome;
      const scale = biomeScales[biome] ?? biomeScales.mediterranean;
      const pattern = [0, 2, 4, 3, 5, 2, 1, 4];
      const freq = scale[pattern[this.stepIndex % pattern.length]];
      this.stepIndex++;

      const osc = this.ctx.createOscillator();
      const noteGain = this.ctx.createGain();
      osc.type = biome === 'east_asia' || biome === 'europe_north' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);

      noteGain.gain.setValueAtTime(0.001, this.ctx.currentTime);
      noteGain.gain.exponentialRampToValueAtTime(0.18, this.ctx.currentTime + 0.04);
      noteGain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.42);

      osc.connect(noteGain);
      noteGain.connect(radioFilter);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.45);
    }, 360);

    this.updateState(this.currentCity, this.currentWeather, this.currentMode);
  }

  public dispose(): void {
    if (this.stepTimer !== null) {
      window.clearInterval(this.stepTimer);
      this.stepTimer = null;
    }
    try {
      this.weatherSource?.stop();
      this.engineOsc?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore audio teardown errors
    }
    this.ctx = null;
  }
}
