import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SolsticioAudio } from './audio';
import { createSkyAndOcean, type SkyAndOceanBundle } from './skyAndOcean';
import { createSolSkiffRig, ParticlePool, type SolSkiffRig } from './solSkiff';
import {
  getNearestZoneName,
  samplePlayableSurfaceHeight,
  sampleTerrainNormal,
  UPDRAFT_DEFS,
  WORLD_PLAY_RADIUS,
} from './terrain';
import { createProceduralTextures, type ProceduralTexturePack } from './textures';
import type {
  CompassTarget,
  CraftSurface,
  GameMode,
  GamePhase,
  GameSnapshot,
  HudToast,
  SavedRecords,
} from './types';
import { buildArchipelagoWorld, type WorldBundle } from './worldBuilder';

const STORAGE_KEY = 'solsticio_records_v1';

// Module-scope reusable scratch objects (zero GC allocations per frame)
const _camDesired = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _lookDesired = new THREE.Vector3();
const _normalTmp = { x: 0, y: 1, z: 0 };

function loadRecords(): SavedRecords {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { bestScore: 0, bestTimeSec: null, muted: false };
    const parsed = JSON.parse(raw) as Partial<SavedRecords>;
    return {
      bestScore: typeof parsed.bestScore === 'number' && Number.isFinite(parsed.bestScore) ? parsed.bestScore : 0,
      bestTimeSec:
        typeof parsed.bestTimeSec === 'number' && Number.isFinite(parsed.bestTimeSec) ? parsed.bestTimeSec : null,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { bestScore: 0, bestTimeSec: null, muted: false };
  }
}

function saveRecords(records: SavedRecords): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class SolsticioEngine {
  private readonly container: HTMLElement;
  private readonly onSnapshot: (snap: GameSnapshot) => void;
  private readonly isSoftwareGl: boolean;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private textures!: ProceduralTexturePack;
  private skyOcean!: SkyAndOceanBundle;
  private world!: WorldBundle;
  private skiff!: SolSkiffRig;
  private particles!: ParticlePool;
  private audio = new SolsticioAudio();

  private phase: GamePhase = 'menu';
  private mode: GameMode = 'adventure';
  private records: SavedRecords = loadRecords();
  private newRecord = false;
  private webglError: string | null = null;

  // Craft physics state
  private posX = 0;
  private posY = 2.0;
  private posZ = 158;
  private velX = 0;
  private velY = 0;
  private velZ = -6;
  private yaw = 0; // 0 faces -Z (toward Central Lighthouse)
  private pitch = 0;
  private roll = 0;
  private boostEnergy = 100;
  private boosting = false;
  private wasBoosting = false;
  private airborne = false;
  private wasAirborne = false;
  private surface: CraftSurface = 'water';
  private wingSpread = 0.25;
  private cameraShake = 0;
  private wakeTimer = 0;
  private jumpCooldown = 0;
  private hasMoved = false;

  // Score & progression state
  private score = 0;
  private combo = 1;
  private maxCombo = 1;
  private comboTimer = 0;
  private elapsedSec = 0;
  private nextRingIdx = 0;
  private zoneName = 'Bahía del Alba';
  private lastZoneToast = '';
  private toast: HudToast | null = null;
  private toastTimer = 0;
  private toastSeq = 1;
  private activeUpdraftToastCd = 0;

  // Smooth camera state
  private camPos = new THREE.Vector3(0, 14, 185);
  private camLook = new THREE.Vector3(0, 4, 140);
  private smoothFov = 58;

  // Loop & input
  private keys = new Set<string>();
  private touchKeys = new Set<string>();
  private frameId = 0;
  private isTimeoutId = false;
  private lastNow = performance.now();
  private timeSec = 0;
  private snapshotAccum = 0;
  private disposed = false;

  constructor(container: HTMLElement, onSnapshot: (snap: GameSnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.audio.setMuted(this.records.muted);
    this.isSoftwareGl = detectSoftwareWebGL();

    this.initScene();
    this.bindEvents();
    this.emitSnapshot();
    this.scheduleNextFrame();
  }

  private initScene(): void {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !this.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = renderer;

    this.container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xa7d7f0, 0.00145);
    scene.background = new THREE.Color(0xa7d7f0);
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(58, width / height, 0.4, 2400);
    camera.position.copy(this.camPos);
    this.camera = camera;

    // Procedural Studio IBL (RoomEnvironment) so brass, glass canopy & ivory hull gleam realistically
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = this.envTarget.texture;
    scene.environmentIntensity = 0.7;
    pmrem.dispose();

    // Warm sunlit key + cool sky/ground hemisphere
    const hemi = new THREE.HemisphereLight(0x8fd0ff, 0x9b825d, 0.92);
    scene.add(hemi);
    this.hemiLight = hemi;

    const sun = new THREE.DirectionalLight(0xfff3d6, 2.35);
    sun.position.set(-140, 180, -160);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 420;
    sun.shadow.camera.left = -110;
    sun.shadow.camera.right = 110;
    sun.shadow.camera.top = 110;
    sun.shadow.camera.bottom = -110;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    scene.add(sun);
    scene.add(sun.target);
    this.sunLight = sun;

    // Build textures, sky/ocean, archipelago, hero craft, and particle pool
    this.textures = createProceduralTextures(renderer.capabilities.getMaxAnisotropy());
    this.skyOcean = createSkyAndOcean();
    scene.add(this.skyOcean.group);

    this.world = buildArchipelagoWorld(this.textures);
    scene.add(this.world.group);

    this.skiff = createSolSkiffRig(this.textures);
    this.skiff.root.position.set(this.posX, this.posY, this.posZ);
    scene.add(this.skiff.root);
    scene.add(this.skiff.contactShadow);

    this.particles = new ParticlePool(scene);

    // Subtle bloom on GPU only (skips multi-pass cost on software WebGL)
    if (!this.isSoftwareGl) {
      const composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.24, 0.45, 0.92);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.bloomPass = bloom;
      renderer.compile(scene, camera);
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  private onResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer?.setSize(width, height);
    this.bloomPass?.resolution.set(width, height);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    this.audio.unlock();
    this.keys.add(e.code);

    if (!e.repeat) {
      if (e.code === 'KeyM') {
        this.toggleMute();
      } else if ((e.code === 'Escape' || e.code === 'KeyP') && (this.phase === 'playing' || this.phase === 'paused')) {
        this.togglePause();
      } else if (e.code === 'KeyR' && (this.phase === 'playing' || this.phase === 'paused' || this.phase === 'victory')) {
        this.startMode(this.mode);
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.touchKeys.clear();
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.webglError = 'Se interrumpió el contexto gráfico WebGL.';
    this.emitSnapshot();
  };

  private onContextRestored = (): void => {
    this.webglError = null;
    this.emitSnapshot();
  };

  private isPressed(code: string): boolean {
    return this.keys.has(code) || this.touchKeys.has(code);
  }

  public setTouchInput(code: string, active: boolean): void {
    this.audio.unlock();
    if (active) this.touchKeys.add(code);
    else this.touchKeys.delete(code);
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.records.muted = !this.records.muted;
    this.audio.setMuted(this.records.muted);
    saveRecords(this.records);
    this.emitSnapshot();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.keys.clear();
      this.touchKeys.clear();
      this.emitSnapshot();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.lastNow = performance.now();
      this.emitSnapshot();
    }
  }

  public returnToMenu(): void {
    this.phase = 'menu';
    this.resetWorldAndCraft();
    this.emitSnapshot();
  }

  public startMode(mode: GameMode): void {
    this.audio.unlock();
    this.mode = mode;
    this.resetWorldAndCraft();
    this.phase = 'playing';
    this.lastNow = performance.now();
    this.showToast(
      mode === 'adventure' ? 'Archipiélago del Solsticio' : 'Contrarreloj Costera',
      mode === 'adventure' ? 'Enciende los 3 faros solares' : 'Cruza los 12 aros lo más rápido posible',
      'gold'
    );
    this.emitSnapshot();
  }

  private resetWorldAndCraft(): void {
    this.posX = 0;
    this.posY = 2.0;
    this.posZ = 158;
    this.velX = 0;
    this.velY = 0;
    this.velZ = -10;
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.boostEnergy = 100;
    this.boosting = false;
    this.wasBoosting = false;
    this.airborne = false;
    this.wasAirborne = false;
    this.surface = 'water';
    this.wingSpread = 0.22;
    this.cameraShake = 0;
    this.jumpCooldown = 0;
    this.hasMoved = false;

    this.score = 0;
    this.combo = 1;
    this.maxCombo = 1;
    this.comboTimer = 0;
    this.elapsedSec = 0;
    this.nextRingIdx = 0;
    this.newRecord = false;
    this.zoneName = 'Bahía del Alba';
    this.lastZoneToast = 'Bahía del Alba';
    this.toast = null;
    this.toastTimer = 0;

    for (const b of this.world.beacons) {
      b.lit = false;
      b.lightLerp = 0;
    }
    for (const r of this.world.rings) {
      r.cleared = false;
      r.flash = 0;
    }
    for (const rel of this.world.relics) {
      rel.collected = false;
      rel.group.visible = true;
    }
  }

  private showToast(title: string, detail: string, accent: HudToast['accent']): void {
    this.toast = { id: this.toastSeq++, title, detail, accent };
    this.toastTimer = 2.5;
  }

  private addScore(points: number, bumpCombo = true): void {
    if (bumpCombo) {
      this.combo = Math.min(8, this.combo + 1);
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.comboTimer = 6.0;
    }
    this.score += Math.round(points * this.combo);
  }

  private stepSimulation(dt: number): void {
    this.timeSec += dt;

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toast = null;
    }
    if (this.activeUpdraftToastCd > 0) this.activeUpdraftToastCd -= dt;

    const litCount = this.world.beacons.reduce((acc, b) => acc + (b.lit ? 1 : 0), 0);
    const moodTarget =
      this.phase === 'menu'
        ? 0.35 + Math.sin(this.timeSec * 0.08) * 0.35
        : this.mode === 'adventure'
          ? litCount
          : Math.min(2.6, (this.nextRingIdx / Math.max(1, this.world.rings.length)) * 2.6);

    if (this.phase === 'playing') {
      this.elapsedSec += dt;
      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) this.combo = 1;
      }
      this.updateCraftPhysics(dt);
      this.checkGameplayInteractions(dt);
    } else if (this.phase === 'menu') {
      // Gentle hover idle for craft at spawn lagoon during title flyover
      const surf = samplePlayableSurfaceHeight(this.posX, this.posZ, this.timeSec);
      this.posY = surf.y + 1.85 + Math.sin(this.timeSec * 2.1) * 0.25;
      this.skiff.root.position.set(this.posX, this.posY, this.posZ);
      this.skiff.root.rotation.set(0, Math.sin(this.timeSec * 0.4) * 0.08, Math.sin(this.timeSec * 1.1) * 0.04);
      this.skiff.updateVisuals(dt, this.timeSec, 0.25, 0.15, 0, Math.sin(this.timeSec * 1.1) * 0.04, surf.y, this.posY);
    } else if (this.phase === 'victory') {
      // Celebratory auto-circle soar above Central Lighthouse!
      const ang = this.timeSec * 0.28;
      this.posX = Math.cos(ang) * 92;
      this.posZ = -12 + Math.sin(ang) * 92;
      this.posY = 38 + Math.sin(this.timeSec * 1.2) * 3.5;
      this.yaw = Math.atan2(-(-Math.sin(ang)), -Math.cos(ang));
      this.skiff.root.position.set(this.posX, this.posY, this.posZ);
      this.skiff.root.rotation.set(0, this.yaw, 0);
      this.skiff.updateVisuals(dt, this.timeSec, 1.0, 0.5, 0.04, -0.26, 0, this.posY);
    }

    this.updateCamera(dt);

    // Sync lighting, fog, clouds, ocean & world
    this.skyOcean.update(this.timeSec, dt, moodTarget, this.camera.position);
    this.hemiLight.color.copy(this.skyOcean.mood.hemiSky);
    this.hemiLight.groundColor.copy(this.skyOcean.mood.hemiGround);
    this.hemiLight.intensity = this.skyOcean.mood.hemiIntensity;
    this.sunLight.color.copy(this.skyOcean.mood.sunColor);
    this.sunLight.intensity = this.skyOcean.mood.sunIntensity;
    this.sunLight.position.set(
      this.posX + this.skyOcean.mood.sunDir.x * 160,
      Math.max(45, this.skyOcean.mood.sunDir.y * 190),
      this.posZ + this.skyOcean.mood.sunDir.z * 160
    );
    this.sunLight.target.position.set(this.posX, 0, this.posZ);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.skyOcean.mood.fogColor);
      this.scene.fog.density = this.skyOcean.mood.fogDensity;
    }
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.skyOcean.mood.horizon);
    }

    const activeRingIdx = this.mode === 'timetrial' && this.nextRingIdx < this.world.rings.length ? this.nextRingIdx : null;
    this.world.update(this.timeSec, dt, activeRingIdx);
    this.particles.update(dt);

    const speedMps = Math.hypot(this.velX, this.velZ);
    const surfNow = samplePlayableSurfaceHeight(this.posX, this.posZ, this.timeSec);
    this.audio.updateContinuous(speedMps / 64, Math.max(0, this.posY - surfNow.y), this.boosting, this.phase === 'playing', litCount);
  }

  private updateCraftPhysics(dt: number): void {
    const fwdIn = (this.isPressed('KeyW') || this.isPressed('ArrowUp') ? 1 : 0) -
      (this.isPressed('KeyS') || this.isPressed('ArrowDown') ? 1 : 0);
    const steerIn = (this.isPressed('KeyA') || this.isPressed('ArrowLeft') ? 1 : 0) -
      (this.isPressed('KeyD') || this.isPressed('ArrowRight') ? 1 : 0);
    const jumpHeld = this.isPressed('Space');
    const boostHeld = this.isPressed('ShiftLeft') || this.isPressed('ShiftRight');

    if (fwdIn !== 0 || steerIn !== 0 || jumpHeld || boostHeld) {
      this.hasMoved = true;
    }

    // Boost logic
    this.boosting = boostHeld && this.boostEnergy > 4 && fwdIn >= 0;
    if (this.boosting) {
      this.boostEnergy = Math.max(0, this.boostEnergy - 34 * dt);
      if (!this.wasBoosting) {
        this.audio.playBoostBurst();
        this.cameraShake = Math.max(this.cameraShake, 0.25);
      }
    } else {
      const recharge = this.airborne ? 11 : 15;
      this.boostEnergy = Math.min(100, this.boostEnergy + recharge * dt);
    }
    this.wasBoosting = this.boosting;

    // Heading & carving turn rate (yaw = 0 faces -Z)
    const speedMag = Math.hypot(this.velX, this.velZ);
    const turnStrength = this.airborne ? 2.05 : 2.55;
    const speedScale = THREE.MathUtils.clamp(0.55 + speedMag / 50, 0.55, 1.15);
    this.yaw += steerIn * turnStrength * speedScale * dt;

    // Soft natural wind current curving craft smoothly back inside archipelago radius
    const distFromCenter = Math.hypot(this.posX, this.posZ);
    if (distFromCenter > WORLD_PLAY_RADIUS) {
      const toCenterYaw = Math.atan2(this.posX, this.posZ);
      let diff = toCenterYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * 2.2 * dt;
    }

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);

    // Forward acceleration & crisp lateral carving grip
    const maxSpeed = this.boosting ? 68 : this.airborne ? 54 : 46;
    const accel = this.boosting ? 56 : fwdIn > 0 ? 34 : fwdIn < 0 ? 22 : 0;

    if (fwdIn > 0 || this.boosting) {
      this.velX += fwdX * accel * dt;
      this.velZ += fwdZ * accel * dt;
    } else if (fwdIn < 0) {
      this.velX -= fwdX * accel * dt;
      this.velZ -= fwdZ * accel * dt;
    }

    // Decompose into forward/lateral to give joyful water-carving drift!
    const curFwd = this.velX * fwdX + this.velZ * fwdZ;
    const rightX = -fwdZ;
    const rightZ = fwdX;
    const curLat = this.velX * rightX + this.velZ * rightZ;

    const latGrip = this.airborne ? 3.2 : 5.2;
    const nextLat = THREE.MathUtils.damp(curLat, 0, latGrip, dt);
    const dragRate = fwdIn === 0 && !this.boosting ? (this.airborne ? 0.35 : 1.05) : 0.25;
    const nextFwd = THREE.MathUtils.clamp(
      THREE.MathUtils.damp(curFwd, 0, dragRate, dt),
      -16,
      maxSpeed
    );

    this.velX = fwdX * nextFwd + rightX * nextLat;
    this.velZ = fwdZ * nextFwd + rightZ * nextLat;

    // Surface evaluation & vertical hover/glide dynamics
    this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
    const surf = samplePlayableSurfaceHeight(this.posX, this.posZ, this.timeSec);
    const hoverTargetY = surf.y + 1.55;

    // Check thermal updraft columns!
    let inUpdraft = false;
    for (let i = 0; i < UPDRAFT_DEFS.length; i++) {
      const u = UPDRAFT_DEFS[i];
      const d = Math.hypot(this.posX - u.x, this.posZ - u.z);
      if (d <= u.radius && this.posY < u.height + 12) {
        inUpdraft = true;
        this.velY += u.liftStrength * dt;
        this.boostEnergy = Math.min(100, this.boostEnergy + 28 * dt);
        if (this.activeUpdraftToastCd <= 0) {
          this.activeUpdraftToastCd = 5.0;
          this.showToast('Corriente Térmica', 'Aprovecha el impulso hacia el cielo', 'aqua');
        }
        break;
      }
    }

    const distAbove = this.posY - hoverTargetY;
    this.wasAirborne = this.airborne;
    this.airborne = distAbove > 1.35 || this.velY > 3.5;

    if (!this.airborne && !inUpdraft) {
      // Smooth spring hover cushion riding waves and launch ramps
      const springK = 36;
      const dampC = 9.5;
      this.velY += ((hoverTargetY - this.posY) * springK - this.velY * dampC) * dt;

      // Launch upward naturally when speeding off a stone ramp!
      sampleTerrainNormal(this.posX, this.posZ, _normalTmp);
      const slopeFwd = -(_normalTmp.x * fwdX + _normalTmp.z * fwdZ);
      if (slopeFwd > 0.14 && nextFwd > 14 && this.jumpCooldown <= 0) {
        this.velY = Math.max(this.velY, slopeFwd * nextFwd * 0.92);
      }
    } else {
      // Graceful wing-extended gliding physics
      const gravity = jumpHeld && this.velY < 0 ? 7.2 : 13.8;
      this.velY -= gravity * dt;
      if (jumpHeld && nextFwd > 16) {
        // Gentle solar-wing lift proportional to forward speed
        this.velY += Math.min(6.4, nextFwd * 0.12) * dt;
      }
      this.velY = THREE.MathUtils.clamp(this.velY, -24, 34);
    }

    if (jumpHeld && !this.airborne && this.jumpCooldown <= 0) {
      this.velY = Math.max(15.5, 13.5 + nextFwd * 0.14);
      this.jumpCooldown = 0.45;
      this.audio.playJump();
      this.particles.burst(this.posX, surf.y + 0.5, this.posZ, 10, 7, surf.isWater ? 0xe6fbff : 0xf4dfb3, 0.65);
    }

    // Integrate position
    this.posX += this.velX * dt;
    this.posY += this.velY * dt;
    this.posZ += this.velZ * dt;

    // Prevent ever clipping underground or underwater
    const nextSurf = samplePlayableSurfaceHeight(this.posX, this.posZ, this.timeSec);
    const minY = nextSurf.y + 0.85;
    if (this.posY < minY) {
      const impactVy = -this.velY;
      this.posY = minY;
      this.velY = Math.max(0, this.velY * -0.18);
      if (this.wasAirborne && impactVy > 6) {
        this.cameraShake = Math.max(this.cameraShake, Math.min(0.42, impactVy * 0.02));
        if (nextSurf.isWater) {
          this.audio.playWaterSplash(Math.min(1, impactVy / 18));
          this.particles.burst(this.posX, nextSurf.y + 0.4, this.posZ, 18, 9 + impactVy * 0.3, 0xeefaff, 0.9);
          // Reward dramatic dive back onto water with boost refill!
          this.boostEnergy = Math.min(100, this.boostEnergy + 14);
        } else {
          this.particles.burst(this.posX, nextSurf.y + 0.4, this.posZ, 10, 6, 0xecd2a0, 0.7);
        }
      }
    }

    // Determine surface label
    this.surface = this.airborne ? 'air' : nextSurf.isWater ? 'water' : nextSurf.isSand ? 'sand' : 'land';

    // Expressive craft pitch, roll & folding solar wings
    const targetRoll = THREE.MathUtils.clamp(steerIn * (this.airborne ? 0.56 : 0.42) + nextLat * -0.02, -0.68, 0.68);
    const targetPitch = this.airborne
      ? THREE.MathUtils.clamp(this.velY * 0.022, -0.45, 0.48)
      : THREE.MathUtils.clamp(fwdIn * 0.05 + (this.boosting ? 0.06 : 0), -0.15, 0.2);
    this.roll = THREE.MathUtils.damp(this.roll, targetRoll, 9.0, dt);
    this.pitch = THREE.MathUtils.damp(this.pitch, targetPitch, 7.5, dt);
    this.wingSpread = THREE.MathUtils.damp(
      this.wingSpread,
      this.airborne || jumpHeld ? 1.0 : this.boosting ? 0.1 : 0.24,
      6.5,
      dt
    );

    this.skiff.root.position.set(this.posX, this.posY, this.posZ);
    this.skiff.root.rotation.set(0, this.yaw, 0);
    this.skiff.updateVisuals(
      dt,
      this.timeSec,
      this.wingSpread,
      this.boosting ? 1.0 : Math.min(0.45, nextFwd / 95),
      this.pitch,
      this.roll,
      nextSurf.y,
      this.posY
    );

    // Emit twin wake / spray / contrail particles (zero GC)
    this.wakeTimer += dt;
    if (this.wakeTimer >= 0.032 && speedMag > 5) {
      this.wakeTimer = 0;
      const trailHex = this.boosting
        ? 0xffcf7a
        : this.surface === 'water'
          ? 0xe8fbff
          : this.surface === 'sand'
            ? 0xecd4a6
            : this.airborne
              ? 0xf6fdff
              : 0xdccbb0;
      const podOff = this.airborne ? 3.2 : 1.55;
      const backX = -fwdX * 2.0;
      const backZ = -fwdZ * 2.0;
      for (const s of [-1, 1]) {
        this.particles.spawn(
          this.posX + backX + rightX * podOff * s,
          this.posY - (this.airborne ? 0.0 : 0.5),
          this.posZ + backZ + rightZ * podOff * s,
          (Math.random() - 0.5) * 1.6,
          this.surface === 'water' ? 2.2 + Math.random() * 1.5 : 0.5,
          (Math.random() - 0.5) * 1.6,
          this.boosting ? 0.48 : 0.4,
          this.boosting ? 0.65 : this.surface === 'water' ? 0.72 : 0.42,
          trailHex
        );
      }
    }

    // Track named zone transitions
    const zName = getNearestZoneName(this.posX, this.posZ);
    this.zoneName = zName;
    if (zName !== 'Mar del Solsticio' && zName !== this.lastZoneToast) {
      this.lastZoneToast = zName;
      this.showToast(zName, 'Archipiélago del Solsticio', 'aqua');
    }
  }

  private checkGameplayInteractions(_dt: number): void {
    // 1. Solar Rings
    for (let i = 0; i < this.world.rings.length; i++) {
      const r = this.world.rings[i];
      if (this.mode === 'timetrial' && i !== this.nextRingIdx) continue;
      if (this.mode === 'adventure' && r.cleared) continue;

      const d = Math.hypot(this.posX - r.x, this.posY - r.y, this.posZ - r.z);
      if (d <= r.radius + 2.6) {
        r.cleared = true;
        r.flash = 1.0;
        this.boostEnergy = Math.min(100, this.boostEnergy + 36);
        this.addScore(150, true);
        this.audio.playRingChime(this.combo);
        this.particles.burst(r.x, r.y, r.z, 22, 13, 0xffd269, 0.85);
        this.cameraShake = Math.max(this.cameraShake, 0.22);

        if (this.mode === 'timetrial') {
          this.nextRingIdx++;
          if (this.nextRingIdx >= this.world.rings.length) {
            this.finishRun();
          } else if (r.label) {
            this.showToast(r.label, `Aro ${this.nextRingIdx}/${this.world.rings.length}`, 'gold');
          }
        } else if (r.label) {
          this.showToast(r.label, `+${150 * this.combo} pts · Turbo recargado`, 'gold');
        }
      }
    }

    // 2. Solar Relics
    for (let i = 0; i < this.world.relics.length; i++) {
      const rel = this.world.relics[i];
      if (rel.collected) continue;
      const d = Math.hypot(this.posX - rel.x, this.posY - rel.baseY, this.posZ - rel.z);
      if (d <= 5.2) {
        rel.collected = true;
        rel.group.visible = false;
        this.boostEnergy = 100;
        this.addScore(250, true);
        this.audio.playRelicPickup();
        this.particles.burst(rel.x, rel.baseY, rel.z, 18, 11, 0x4ef0e0, 0.72);
        const found = this.world.relics.filter((q) => q.collected).length;
        this.showToast('Reliquia Solar', `${found}/${this.world.relics.length} · Turbo al 100%`, 'aqua');
      }
    }

    // 3. Lighthouses / Beacons (Adventure win condition + atmospheric shift!)
    if (this.mode === 'adventure') {
      for (let i = 0; i < this.world.beacons.length; i++) {
        const b = this.world.beacons[i];
        if (b.lit) continue;
        const dXZ = Math.hypot(this.posX - b.x, this.posZ - b.z);
        const dY = Math.abs(this.posY - (b.topY - 4));
        // Forgiving capture cylinder around the lighthouse tower so flying near OR skimming past lights it!
        if (dXZ <= 28 && (dY <= 44 || this.posY >= b.baseY - 4)) {
          b.lit = true;
          this.boostEnergy = 100;
          this.addScore(500, true);
          this.audio.playBeaconIgnite();
          this.particles.burst(b.x, b.topY, b.z, 32, 18, b.accentHex, 1.15);
          this.cameraShake = Math.max(this.cameraShake, 0.35);

          const litCount = this.world.beacons.filter((q) => q.lit).length;
          this.showToast(`${b.name} encendido`, `Faro ${litCount}/3 · El cielo cambia`, 'coral');
          if (litCount >= this.world.beacons.length) {
            this.finishRun();
          }
        }
      }
    }
  }

  private finishRun(): void {
    this.phase = 'victory';
    this.audio.playVictoryFanfare();
    let isRecord = false;
    if (this.score > this.records.bestScore) {
      this.records.bestScore = this.score;
      isRecord = true;
    }
    if (this.mode === 'timetrial') {
      if (this.records.bestTimeSec === null || this.elapsedSec < this.records.bestTimeSec) {
        this.records.bestTimeSec = this.elapsedSec;
        isRecord = true;
      }
    }
    this.newRecord = isRecord;
    saveRecords(this.records);
    this.emitSnapshot();
  }

  private updateCamera(dt: number): void {
    if (this.phase === 'menu') {
      const a = this.timeSec * 0.16 + 0.45;
      _camDesired.set(Math.sin(a) * 142, 46 + Math.sin(a * 0.9) * 12, -18 + Math.cos(a) * 142);
      _lookDesired.set(0, 20, -12);
      const k = 1 - Math.exp(-2.2 * dt);
      this.camPos.lerp(_camDesired, k);
      this.camLook.lerp(_lookDesired, k);
      this.smoothFov = THREE.MathUtils.damp(this.smoothFov, 52, 3.0, dt);
    } else if (this.phase === 'victory') {
      const a = this.timeSec * 0.24;
      _camDesired.set(Math.cos(a) * 155, 62, -12 + Math.sin(a) * 155);
      _lookDesired.set(0, 24, -12);
      const k = 1 - Math.exp(-2.5 * dt);
      this.camPos.lerp(_camDesired, k);
      this.camLook.lerp(_lookDesired, k);
      this.smoothFov = THREE.MathUtils.damp(this.smoothFov, 54, 3.0, dt);
    } else {
      const speedRatio = THREE.MathUtils.clamp(Math.hypot(this.velX, this.velZ) / 62, 0, 1);
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const backDist = 11.5 + speedRatio * 3.8 + (this.boosting ? 1.8 : 0);
      const upDist = this.airborne ? 4.4 : 4.1 + speedRatio * 0.6;

      _camDesired.set(
        this.posX - fwdX * backDist,
        this.posY + upDist,
        this.posZ - fwdZ * backDist
      );
      const surfAtCam = samplePlayableSurfaceHeight(_camDesired.x, _camDesired.z, this.timeSec);
      if (_camDesired.y < surfAtCam.y + 1.8) _camDesired.y = surfAtCam.y + 1.8;

      _lookDesired.set(
        this.posX + fwdX * (8 + speedRatio * 6),
        this.posY + 1.4,
        this.posZ + fwdZ * (8 + speedRatio * 6)
      );

      const posLerp = 1 - Math.exp(-7.5 * dt);
      const lookLerp = 1 - Math.exp(-10.5 * dt);
      this.camPos.lerp(_camDesired, posLerp);
      this.camLook.lerp(_lookDesired, lookLerp);

      const targetFov = 58 + speedRatio * 12 + (this.boosting ? 7 : 0);
      this.smoothFov = THREE.MathUtils.damp(this.smoothFov, targetFov, 6.0, dt);
    }

    this.cameraShake = Math.max(0, this.cameraShake - dt * 1.6);
    const sx = this.cameraShake > 0.01 ? Math.sin(this.timeSec * 47) * this.cameraShake : 0;
    const sy = this.cameraShake > 0.01 ? Math.cos(this.timeSec * 53) * this.cameraShake * 0.7 : 0;

    _camTarget.copy(this.camPos);
    _camTarget.x += sx;
    _camTarget.y += sy;
    this.camera.position.copy(_camTarget);
    this.camera.lookAt(this.camLook);
    if (this.phase === 'playing') {
      this.camera.rotateZ(this.roll * 0.14);
    }

    if (Math.abs(this.camera.fov - this.smoothFov) > 0.05) {
      this.camera.fov = this.smoothFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private buildCompassTargets(): CompassTarget[] {
    const out: CompassTarget[] = [];
    const headingDeg = ((-(this.yaw * 180)) / Math.PI + 360) % 360;

    const pushTarget = (id: string, label: string, kind: CompassTarget['kind'], tx: number, tz: number) => {
      const dx = tx - this.posX;
      const dz = tz - this.posZ;
      const dist = Math.round(Math.hypot(dx, dz));
      // Bearing where 0 = North (-Z), 90 = East (+X)
      const bearing = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
      let rel = bearing - headingDeg;
      while (rel > 180) rel -= 360;
      while (rel < -180) rel += 360;
      out.push({ id, label, kind, angleDeg: rel, distanceM: dist });
    };

    if (this.mode === 'adventure') {
      for (const b of this.world.beacons) {
        if (!b.lit) pushTarget(b.id, b.name, 'beacon', b.x, b.z);
      }
    } else if (this.nextRingIdx < this.world.rings.length) {
      const r = this.world.rings[this.nextRingIdx];
      pushTarget(`ring_${r.id}`, `Aro ${this.nextRingIdx + 1}`, 'ring', r.x, r.z);
    }
    return out;
  }

  private emitSnapshot(): void {
    const speedMps = Math.hypot(this.velX, this.velZ);
    const surf = samplePlayableSurfaceHeight(this.posX, this.posZ, this.timeSec);
    const headingDeg = Math.round(((-(this.yaw * 180)) / Math.PI + 360) % 360);

    this.onSnapshot({
      phase: this.phase,
      mode: this.mode,
      speedKmh: Math.round(speedMps * 3.6),
      altitudeM: Math.max(0, Math.round(this.posY - surf.y)),
      headingDeg,
      boostPct: Math.round(this.boostEnergy),
      boosting: this.boosting,
      airborne: this.airborne,
      surface: this.surface,
      zoneName: this.zoneName,
      score: this.score,
      combo: this.combo,
      comboTimerPct: Math.round(Math.min(1, this.comboTimer / 6) * 100),
      maxCombo: this.maxCombo,
      beaconsLit: this.world.beacons.filter((b) => b.lit).length,
      totalBeacons: this.world.beacons.length,
      ringsCleared:
        this.mode === 'timetrial'
          ? this.nextRingIdx
          : this.world.rings.filter((r) => r.cleared).length,
      totalRings: this.world.rings.length,
      relicsFound: this.world.relics.filter((r) => r.collected).length,
      totalRelics: this.world.relics.length,
      elapsedSec: this.elapsedSec,
      bestScore: this.records.bestScore,
      bestTimeSec: this.records.bestTimeSec,
      newRecord: this.newRecord,
      muted: this.records.muted,
      hasMoved: this.hasMoved,
      compassTargets: this.buildCompassTargets(),
      toast: this.toast,
      webglError: this.webglError,
    });
  }

  private renderFrame(): void {
    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.ALREADY_SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.isTimeoutId = true;
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.isTimeoutId = true;
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.isTimeoutId = true;
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.isTimeoutId = true;
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.isTimeoutId = false;
      this.frameId = window.requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastNow) * 0.001));
    this.lastNow = now;

    if (this.phase !== 'paused') {
      this.stepSimulation(dt);
    }
    this.renderFrame();

    this.snapshotAccum += dt;
    if (this.snapshotAccum >= 0.085) {
      this.snapshotAccum = 0;
      this.emitSnapshot();
    }

    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.disposed = true;
    if (this.isTimeoutId) window.clearTimeout(this.frameId);
    else window.cancelAnimationFrame(this.frameId);

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.renderer?.domElement?.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer?.domElement?.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.audio.dispose();
    this.skyOcean?.dispose();
    this.world?.dispose();
    this.particles?.dispose();
    this.textures?.dispose();
    this.envTarget?.dispose();
    this.composer?.dispose();
    this.renderer?.dispose();
    if (this.renderer?.domElement?.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
