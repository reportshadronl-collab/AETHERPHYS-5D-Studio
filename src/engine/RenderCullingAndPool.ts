import * as THREE from 'three';
import type { RenderCullingStats } from './types';

interface SkylineOccluder {
  azimuth: number;
  halfAngle: number;
  minDist: number;
  topSlope: number;
}

const _projScreenMatrix = new THREE.Matrix4();
const _vec = new THREE.Vector3();
const _sphere = new THREE.Sphere();
const _box = new THREE.Box3();

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Zero-GC camera view-frustum, Cesium ellipsoid horizon occlusion,
 * Screen-Space Error (SSE), and foreground urban skyline occluder.
 * Inspired by Cesium for Unreal (Cesium3DTileset / TilesetViewUpdate).
 */
export class ViewCullingContext {
  public readonly frustum = new THREE.Frustum();
  public readonly cameraPos = new THREE.Vector3();
  public readonly cameraForward = new THREE.Vector3();

  public scaleView: 'GLOBE' | 'CITY' = 'GLOBE';
  public planetRadius = 100;
  public viewportHeightPx = 720;
  public fovRad = THREE.MathUtils.degToRad(45);
  public sseBudgetPx = 16;
  public resolutionScale = 1.0;
  public distanceScale = 1.0;
  public streamingAction: 0 | 1 | 2 = 0;
  public preloadFactor = 0.0;
  public stepDownFactor = 0.0;
  public horizonDistanceScale = 1.0;
  public distantLodBias = 1.0;

  private skylineOccluders: SkylineOccluder[] = [];
  private visibleCount = 0;
  private latentCount = 0;
  private culledCount = 0;
  private pooledVehiclesActive = 0;
  private pooledVehiclesCapacity = 0;
  private pooledNpcsActive = 0;
  private pooledNpcsCapacity = 0;
  private cachedTextures = 0;

  public beginFrame(
    camera: THREE.PerspectiveCamera,
    planetRadius: number,
    scaleView: 'GLOBE' | 'CITY',
    viewportHeightPx: number,
    cachedTextureCount: number
  ): void {
    camera.updateMatrixWorld();
    _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(_projScreenMatrix);
    this.cameraPos.copy(camera.position);
    camera.getWorldDirection(this.cameraForward);

    this.planetRadius = planetRadius;
    this.scaleView = scaleView;
    this.viewportHeightPx = Math.max(240, viewportHeightPx);
    this.fovRad = THREE.MathUtils.degToRad(camera.fov);

    this.skylineOccluders.length = 0;
    this.visibleCount = 0;
    this.latentCount = 0;
    this.culledCount = 0;
    this.pooledVehiclesActive = 0;
    this.pooledVehiclesCapacity = 0;
    this.pooledNpcsActive = 0;
    this.pooledNpcsCapacity = 0;
    this.cachedTextures = cachedTextureCount;
  }

  /**
   * Registers tall foreground urban massing to occlude low objects/chunks hidden behind skyscrapers.
   */
  public buildSkylineOccluders(
    footprints: ReadonlyArray<{ x: number; z: number; w: number; d: number; h: number }>
  ): void {
    if (this.scaleView !== 'CITY' || this.cameraPos.y > 58) return;

    const camX = this.cameraPos.x;
    const camY = this.cameraPos.y;
    const camZ = this.cameraPos.z;
    const fwdX = this.cameraForward.x;
    const fwdZ = this.cameraForward.z;

    for (let i = 0; i < footprints.length; i++) {
      const b = footprints[i];
      if (b.h < 34) continue;

      const dx = b.x - camX;
      const dz = b.z - camZ;
      const dist = Math.hypot(dx, dz);
      if (dist < 22 || dist > 235) continue;

      // Must be broadly ahead of camera
      if (dx * fwdX + dz * fwdZ <= 0) continue;

      const minHalfExt = Math.min(b.w, b.d) * 0.44;
      const halfAngle = Math.atan2(minHalfExt, dist);
      if (halfAngle < 0.04) continue;

      const topSlope = (b.h - camY) / dist;
      if (topSlope < -0.05) continue;

      this.skylineOccluders.push({
        azimuth: Math.atan2(dx, dz),
        halfAngle: Math.min(0.45, halfAngle * 0.9),
        minDist: dist + Math.max(b.w, b.d) * 0.52,
        topSlope,
      });
      if (this.skylineOccluders.length >= 24) break;
    }
  }

  /**
   * Cesium-style Ellipsoid Horizon Culling:
   * Returns true if worldPos is occluded behind the curved planetary horizon from cameraPos.
   */
  public isOccludedByPlanetHorizon(worldPos: THREE.Vector3, marginRadius = 0): boolean {
    if (this.scaleView !== 'GLOBE') return false;

    const cx = this.cameraPos.x;
    const cy = this.cameraPos.y;
    const cz = this.cameraPos.z;
    const vx = worldPos.x - cx;
    const vy = worldPos.y - cy;
    const vz = worldPos.z - cz;

    const vLenSq = vx * vx + vy * vy + vz * vz;
    if (vLenSq < 1e-6) return false;
    const vLen = Math.sqrt(vLenSq);
    const invLen = 1 / vLen;

    const dirX = vx * invLen;
    const dirY = vy * invLen;
    const dirZ = vz * invLen;

    // Closest approach of segment [C -> P] to planet center (0,0,0)
    const tClosest = -(cx * dirX + cy * dirY + cz * dirZ);
    if (tClosest <= 0 || tClosest >= vLen) {
      return false;
    }

    const camLenSq = cx * cx + cy * cy + cz * cz;
    const closestDistSq = camLenSq - tClosest * tClosest;
    const effectiveR = Math.max(10, this.planetRadius - marginRadius);
    return closestDistSq < effectiveR * effectiveR;
  }

  /**
   * Checks if a world point/box in CITY view sits completely behind a foreground skyscraper occluder.
   */
  public isOccludedBySkyline(wx: number, topY: number, wz: number, radius = 0): boolean {
    if (this.scaleView !== 'CITY' || this.skylineOccluders.length === 0) return false;
    const dx = wx - this.cameraPos.x;
    const dz = wz - this.cameraPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 40) return false;

    const az = Math.atan2(dx, dz);
    const objHalfAngle = Math.atan2(radius, dist);
    const objSlope = (topY - this.cameraPos.y) / dist;

    for (let i = 0; i < this.skylineOccluders.length; i++) {
      const occ = this.skylineOccluders[i];
      if (dist <= occ.minDist + radius) continue;
      if (objSlope > occ.topSlope - 0.02) continue;
      const dAz = Math.abs(normalizeAngle(az - occ.azimuth));
      if (dAz + objHalfAngle < occ.halfAngle) {
        return true;
      }
    }
    return false;
  }

  public isPointVisible(
    wx: number,
    wy: number,
    wz: number,
    boundingRadius = 2.0,
    maxDistance = Infinity,
    checkSkylineOcclusion = true
  ): boolean {
    const dx = wx - this.cameraPos.x;
    const dy = wy - this.cameraPos.y;
    const dz = wz - this.cameraPos.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    const scaledMax =
      maxDistance < Infinity && this.scaleView === 'CITY'
        ? maxDistance * this.distanceScale
        : maxDistance;
    if (scaledMax < Infinity && distSq > scaledMax * scaledMax) return false;

    _vec.set(wx, wy, wz);
    _sphere.set(_vec, boundingRadius);
    if (!this.frustum.intersectsSphere(_sphere)) return false;

    if (this.scaleView === 'GLOBE' && this.isOccludedByPlanetHorizon(_vec, 0)) {
      return false;
    }

    if (
      checkSkylineOcclusion &&
      this.scaleView === 'CITY' &&
      this.isOccludedBySkyline(wx, wy + boundingRadius, wz, boundingRadius)
    ) {
      return false;
    }

    return true;
  }

  public isSphereVisible(
    pos: THREE.Vector3,
    boundingRadius: number,
    horizonCull = true,
    maxDistance = Infinity,
    horizonMargin = 0
  ): boolean {
    const scaledMax =
      maxDistance < Infinity && this.scaleView === 'CITY'
        ? maxDistance * this.distanceScale
        : maxDistance;
    if (scaledMax < Infinity && pos.distanceToSquared(this.cameraPos) > scaledMax * scaledMax) {
      return false;
    }
    _sphere.set(pos, boundingRadius);
    if (!this.frustum.intersectsSphere(_sphere)) {
      return false;
    }
    if (horizonCull && this.scaleView === 'GLOBE' && this.isOccludedByPlanetHorizon(pos, horizonMargin)) {
      return false;
    }
    if (this.scaleView === 'CITY' && this.isOccludedBySkyline(pos.x, pos.y + boundingRadius, pos.z, boundingRadius)) {
      return false;
    }
    return true;
  }

  public isBoxVisible(
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
    checkSkylineOcclusion = false,
    maxDistance = Infinity
  ): boolean {
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const rad = Math.hypot((maxX - minX) * 0.5, (maxZ - minZ) * 0.5);
    const scaledMax =
      maxDistance < Infinity && this.scaleView === 'CITY'
        ? maxDistance * this.distanceScale
        : maxDistance;
    if (scaledMax < Infinity) {
      const dx = cx - this.cameraPos.x;
      const dy = cy - this.cameraPos.y;
      const dz = cz - this.cameraPos.z;
      const limit = scaledMax + rad;
      if (dx * dx + dy * dy + dz * dz > limit * limit) {
        return false;
      }
    }
    _box.min.set(minX, minY, minZ);
    _box.max.set(maxX, maxY, maxZ);
    if (!this.frustum.intersectsBox(_box)) {
      return false;
    }
    if (checkSkylineOcclusion && this.scaleView === 'CITY' && this.skylineOccluders.length > 0) {
      if (this.isOccludedBySkyline(cx, maxY, cz, rad)) {
        return false;
      }
    }
    return true;
  }

  /**
   * Computes Cesium-equivalent Screen-Space Error (SSE) in pixels for an LOD geometric error.
   */
  public computeScreenSpaceErrorPx(geometricErrorMeters: number, distanceMeters: number): number {
    const denom = 2 * Math.max(1, distanceMeters) * Math.tan(this.fovRad * 0.5);
    return (geometricErrorMeters * this.viewportHeightPx) / denom;
  }

  public recordElements(visible: number, totalLatent: number): void {
    const clampedVis = Math.max(0, Math.min(visible, totalLatent));
    this.visibleCount += clampedVis;
    this.latentCount += Math.max(0, totalLatent);
    this.culledCount += Math.max(0, totalLatent - clampedVis);
  }

  public recordVehiclePool(active: number, capacity: number): void {
    this.pooledVehiclesActive += active;
    this.pooledVehiclesCapacity += capacity;
  }

  public recordNpcPool(active: number, capacity: number): void {
    this.pooledNpcsActive += active;
    this.pooledNpcsCapacity += capacity;
  }

  public getStatsSnapshot(): RenderCullingStats {
    const efficiencyPct =
      this.latentCount > 0 ? Math.round((this.culledCount / this.latentCount) * 100) : 0;
    return {
      visibleElements: this.visibleCount,
      latentElements: this.latentCount,
      culledElements: this.culledCount,
      efficiencyPct,
      pooledVehiclesActive: this.pooledVehiclesActive,
      pooledVehiclesCapacity: this.pooledVehiclesCapacity,
      pooledNpcsActive: this.pooledNpcsActive,
      pooledNpcsCapacity: this.pooledNpcsCapacity,
      cachedTextures: this.cachedTextures,
      sseBudgetPx: this.sseBudgetPx,
      resolutionScale: Number(this.resolutionScale.toFixed(2)),
      cullingDistanceScale: Number(this.distanceScale.toFixed(2)),
    };
  }
}

/**
 * Reusable fixed-capacity Object Pool for Three.js Object3D / Sprite slots.
 * Keeps hidden slots suspended with visible = false and zero reallocations.
 */
export class SceneObjectPool<T extends THREE.Object3D> {
  private readonly items: T[];
  private activeCursor = 0;

  constructor(items: T[]) {
    this.items = items;
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].visible = false;
    }
  }

  public get capacity(): number {
    return this.items.length;
  }

  public get activeCount(): number {
    return this.activeCursor;
  }

  public beginFrame(): void {
    this.activeCursor = 0;
  }

  public acquire(): T | null {
    if (this.activeCursor >= this.items.length) return null;
    const item = this.items[this.activeCursor++];
    item.visible = true;
    return item;
  }

  public endFrame(): void {
    for (let i = this.activeCursor; i < this.items.length; i++) {
      this.items[i].visible = false;
    }
  }
}
