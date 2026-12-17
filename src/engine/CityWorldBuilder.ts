import * as THREE from 'three';
import {
  applyHeightFogToMaterial,
  injectHeightFogShader,
  type HeightFogUniforms,
} from './Atmosphere4DSystem';
import {
  getSharedAsphaltPbr,
  getSharedBarkPbr,
  getSharedFacadePbr,
  getSharedOceanNormalMap,
  getSharedParkTurfPbr,
  getSharedRoofSurfacePbr,
  getSharedShopfrontPbr,
  getSharedSidewalkPbr,
  getSharedSoftGlowTexture,
  getSharedStoneTrimPbr,
  type FacadeStyle,
} from './PbrTextureLibrary';
import { SceneObjectPool, type ViewCullingContext } from './RenderCullingAndPool';
import {
  createCommercialAirliner,
  createCommuterTrain,
  createCruiseShip,
  createDetailedCarGeometries,
  createExecutiveJet,
  createOceanVessel,
  createRescueHelicopter,
  type RescueHelicopterRig,
} from './ProceduralModels';
import type { CityDefinition, MapStyleMode, WeatherMode } from './types';

export interface BuildingCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface TrafficCar {
  axis: 'x' | 'z';
  laneCoord: number;
  pos: number;
  dir: 1 | -1;
  speed: number;
  wheelAngle: number;
  color: THREE.Color;
}

interface CityFlyover {
  id: string;
  kind: 'airliner' | 'jet' | 'helicopter';
  label: string;
  mesh: THREE.Group;
  heliRig?: RescueHelicopterRig;
  centerX: number;
  centerZ: number;
  radius: number;
  altitude: number;
  angle: number;
  speed: number;
  trail?: THREE.Line;
  trailPts: THREE.Vector3[];
  worldPos: THREE.Vector3;
}

export interface AerialFleetTrackItem {
  id: string;
  kind: 'airliner' | 'jet' | 'helicopter';
  label: string;
  pos: THREE.Vector3;
}

export interface BuildingFootprint {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
}

export interface BuiltCityWorld {
  root: THREE.Group;
  colliders: BuildingCollider[];
  footprints: BuildingFootprint[];
  sidewalkBlocks: Array<{ x: number; z: number }>;
  aerialFleet: AerialFleetTrackItem[];
  shipCounts: { cargo: number; cruise: number };
  setMapStyle: (style: MapStyleMode) => void;
  update: (
    dt: number,
    elapsed: number,
    nightFactor: number,
    weather: WeatherMode,
    windStrength: number,
    focusPos?: THREE.Vector3,
    cullCtx?: ViewCullingContext,
    weatherLightBoost?: number,
    smoothSwell?: number,
    envSkyColor?: THREE.Color,
    sunWorldDir?: THREE.Vector3,
    sunLightColor?: THREE.Color,
    boatPos?: THREE.Vector3,
    boatActive?: boolean,
    boatForward?: THREE.Vector3,
    boatSpeed?: number,
    precipitationLevel?: number,
    waterTessellationTier?: 0 | 1 | 2
  ) => void;
  dispose: () => void;
}

// Shared 1:1 Metropolitan Scale Constants (1 unit = 1 meter)
export const CITY_ROAD_AXIS_COORDS = [-456, -380, -304, -228, -152, -76, 0, 76, 152, 228, 304, 380, 456];
export const CITY_BLOCK_CENTERS = [-418, -342, -266, -190, -114, -38, 38, 114, 190, 266, 342, 418];
export const CITY_AVENUE_WIDTH = 16.0;
export const CITY_BLOCK_SLAB_SIZE = 58.0;
export const CITY_PLAZA_RADIUS = 26.5;
export const CITY_COASTLINE_OFFSET = 304;
export const CITY_INLAND_RIVER_Z = 385;

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const _dummy = new THREE.Object3D();
const _wheelDummy = new THREE.Object3D();
const _headDummy = new THREE.Object3D();
const _tailDummy = new THREE.Object3D();
const _color = new THREE.Color();
const _defaultFocus = new THREE.Vector3(0, 0, 0);
const _defaultBoatFwd = new THREE.Vector3(0, 0, 1);

/**
 * Analytical 4-component Gerstner-profile ocean wave sampler synced 1:1 with the GPU ocean vertex shader.
 * Returns world Y wave height offset at (worldX, worldZ) and optionally writes the surface normal into outNormal.
 */
export function sampleOceanWaveHeight(
  worldX: number,
  worldZ: number,
  elapsed: number,
  swell: number,
  outNormal?: THREE.Vector3
): number {
  const s = Math.max(0.15, swell);
  // 4 wave octaves matching applyAaaWaterShader GLSL constants verbatim
  const p1 = (worldX * 0.86 + worldZ * 0.51) * 0.062 + elapsed * 1.65;
  const p2 = (worldX * -0.42 + worldZ * 0.91) * 0.105 + elapsed * 2.15;
  const p3 = (worldX * 0.95 + worldZ * -0.31) * 0.185 + elapsed * 2.85;
  const p4 = (worldX * 0.15 + worldZ * 0.988) * 0.29 - elapsed * 3.55;

  const a1 = 0.34 * s;
  const a2 = 0.2 * s;
  const a3 = 0.11 * s;
  const a4 = 0.055 * s;

  const h =
    Math.sin(p1) * a1 +
    Math.sin(p2) * a2 +
    Math.sin(p3) * a3 +
    Math.sin(p4) * a4;

  if (outNormal) {
    const c1 = Math.cos(p1) * a1 * 0.062;
    const c2 = Math.cos(p2) * a2 * 0.105;
    const c3 = Math.cos(p3) * a3 * 0.185;
    const c4 = Math.cos(p4) * a4 * 0.29;
    const dhdx = c1 * 0.86 + c2 * -0.42 + c3 * 0.95 + c4 * 0.15;
    const dhdz = c1 * 0.51 + c2 * 0.91 + c3 * -0.31 + c4 * 0.988;
    outNormal.set(-dhdx, 1.0, -dhdz).normalize();
  }

  return h;
}

function hashCityId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 100000 + 101;
}

function isBlockInWaterZone(city: CityDefinition, cx: number, cz: number): boolean {
  if (city.hasCoastline) {
    if (city.coastSide === 'south' && cz > 280) return true;
    if (city.coastSide === 'east' && cx > 280) return true;
    if (city.coastSide === 'west' && cx < -280) return true;
  } else {
    if (cz > 280) return true;
  }
  return false;
}

function isGreenParkBlock(city: CityDefinition, cx: number, cz: number): boolean {
  if (!city.hasCoastline && cx === 38 && cz === -114) return true;
  if (cx === -114 && cz === 114) return true;
  if (cx === 190 && cz === -190) return true;
  if (cx === -190 && cz === -190) return true;
  return false;
}

function isSpecialZoneBlock(city: CityDefinition, cx: number, cz: number): boolean {
  // Datacenter Campus at (114, -114)
  if (cx === 114 && cz === -114) return true;
  // Flood / Wildfire / Dam suburban reserve zones
  if (city.coastSide === 'east') {
    if (cx < -290 && Math.abs(cz + 228) < 60) return true;
    if (cx < -290 && Math.abs(cz - 228) < 60) return true;
    if (cx > 230 && Math.abs(cz + 152) < 60) return true;
  } else if (city.coastSide === 'west') {
    if (cx > 290 && Math.abs(cz - 228) < 60) return true;
    if (cx > 290 && Math.abs(cz + 228) < 60) return true;
    if (cx < -230 && Math.abs(cz - 152) < 60) return true;
  } else if (city.coastSide === 'south') {
    if (cx < -290 && Math.abs(cz + 228) < 60) return true;
    if (cx > 290 && Math.abs(cz + 228) < 60) return true;
    if (Math.abs(cx + 152) < 60 && cz > 230) return true;
  } else {
    if (cx > 290 && Math.abs(cz + 228) < 60) return true;
    if (cx < -290 && Math.abs(cz + 228) < 60) return true;
    if (Math.abs(cx + 228) < 60 && cz > 230) return true;
  }
  return false;
}

export function buildCityWorld(
  city: CityDefinition,
  isSoftwareGl: boolean,
  maxAnisotropy: number,
  heightFogUniforms?: HeightFogUniforms
): BuiltCityWorld {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const colliders: BuildingCollider[] = [];

  const citySeed = hashCityId(city.id);
  const rand = seededRand(citySeed);
  const facadeStyle: FacadeStyle = city.facadeStyle;

  // Shared GPU-Cached PBR Texture Sets (reused across city loads with bounded memory)
  const asphaltPbr = getSharedAsphaltPbr(maxAnisotropy);
  const sidewalkPbr = getSharedSidewalkPbr(maxAnisotropy);
  const parkTurfPbr = getSharedParkTurfPbr(maxAnisotropy);
  const stoneTrimPbr = getSharedStoneTrimPbr(maxAnisotropy);
  const roofSurfacePbr = getSharedRoofSurfacePbr(maxAnisotropy);
  const facadePbr = getSharedFacadePbr(facadeStyle, city.palette.windowGlow, maxAnisotropy);
  const shopPbr = getSharedShopfrontPbr(city.palette.windowGlow, maxAnisotropy);
  const barkPbr = getSharedBarkPbr(maxAnisotropy);
  const glowTex = getSharedSoftGlowTexture();

  // Shared dynamic AAA wet-puddle, tire-rut, & live vehicle/signal/lamp reflection uniforms
  const wetTimeUniform = { value: 0 };
  const rainWetnessUniform = { value: 0 };
  const lampGlowUniform = { value: 0 };
  const trafficSignalPhaseUniform = { value: 0 };
  const roadSkyColUniform = { value: new THREE.Color(0x7aa3cc) };
  const carLightPositions: THREE.Vector3[] = Array.from({ length: 8 }, () => new THREE.Vector3(9999, 0, 9999));
  const carLightColors: THREE.Vector3[] = Array.from({ length: 8 }, () => new THREE.Vector3(0, 0, 0));
  const carLightPosUniform = { value: carLightPositions };
  const carLightColUniform = { value: carLightColors };

  const applyWetSurfacePbr = (mat: THREE.MeshPhysicalMaterial, cacheTag: string, puddleStrength: number) => {
    mat.customProgramCacheKey = () => `tv_wet_v2_${cacheTag}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWetTime = wetTimeUniform;
      shader.uniforms.uRainWetness = rainWetnessUniform;
      shader.uniforms.uLampGlow = lampGlowUniform;
      shader.uniforms.uTrafficSignalPhase = trafficSignalPhaseUniform;
      shader.uniforms.uRoadSkyCol = roadSkyColUniform;
      shader.uniforms.uCarLightPos = carLightPosUniform;
      shader.uniforms.uCarLightCol = carLightColUniform;
      shader.uniforms.uPuddleStrength = { value: puddleStrength };

      shader.vertexShader =
        `varying vec3 vWetWorldPos;\n` +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `#include <project_vertex>
           #ifdef USE_INSTANCING
             vec4 tvWetW = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
           #else
             vec4 tvWetW = modelMatrix * vec4(transformed, 1.0);
           #endif
           vWetWorldPos = tvWetW.xyz;`
        );

      shader.fragmentShader =
        `uniform float uWetTime;
         uniform float uRainWetness;
         uniform float uLampGlow;
         uniform float uTrafficSignalPhase;
         uniform vec3 uRoadSkyCol;
         uniform vec3 uCarLightPos[8];
         uniform vec3 uCarLightCol[8];
         uniform float uPuddleStrength;
         varying vec3 vWetWorldPos;\n` +
        shader.fragmentShader
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
             float tvAxisDx = abs(mod(vWetWorldPos.x + 38.0, 76.0) - 38.0);
             float tvAxisDz = abs(mod(vWetWorldPos.z + 38.0, 76.0) - 38.0);
             float tvLaneDist = min(tvAxisDx, tvAxisDz);
             float tvInRoad = 1.0 - smoothstep(7.2, 8.2, tvLaneDist);
             float tvRutMask = (smoothstep(1.35, 0.25, abs(tvLaneDist - 2.3)) + smoothstep(1.35, 0.25, abs(tvLaneDist - 5.1))) * tvInRoad;
             float tvN1 = sin(vWetWorldPos.x * 0.14 + sin(vWetWorldPos.z * 0.11) * 1.65) * cos(vWetWorldPos.z * 0.16 - cos(vWetWorldPos.x * 0.09) * 1.45);
             float tvN2 = sin(vWetWorldPos.x * 0.43 + vWetWorldPos.z * 0.37) * cos(vWetWorldPos.z * 0.47 - vWetWorldPos.x * 0.31) * 0.38;
             float tvPuddleMask = smoothstep(-0.12 - tvRutMask * 0.22, 0.44, tvN1 + tvN2);
             float tvPuddle = tvPuddleMask * clamp(uRainWetness * uPuddleStrength, 0.0, 1.0);
             // Darken wet aggregate & wheel wear grooves organically
             diffuseColor.rgb *= mix(1.0, 0.84, tvRutMask * 0.55);
             diffuseColor.rgb *= mix(1.0, 0.44, clamp(uRainWetness * 0.42 + tvPuddle * 0.58, 0.0, 0.86));`
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
             // Dry asphalt: 0.85 aggregate down to ~0.58 worn tire ruts -> Wet rain/storm: 0.08 -> Mirror puddles: 0.032
             float tvDryRough = mix(0.85, 0.56, tvRutMask * 0.72);
             float tvWetFilmRough = mix(0.22, 0.08, smoothstep(0.18, 0.92, uRainWetness));
             float tvGroundRough = mix(tvDryRough, tvWetFilmRough, smoothstep(0.05, 0.88, uRainWetness));
             roughnessFactor = mix(tvGroundRough * clamp(roughnessFactor * 1.15, 0.72, 1.12), 0.032, tvPuddle);`
          )
          .replace(
            '#include <normal_fragment_maps>',
            `vec3 tvGeoNormal = normal;\n#include <normal_fragment_maps>\n` +
              `vec2 tvDropUvA = fract(vWetWorldPos.xz * 0.38) - 0.5;
               vec2 tvDropUvB = fract(vWetWorldPos.xz * 0.57 + vec2(0.37, 0.71)) - 0.5;
               float tvDropDistA = length(tvDropUvA);
               float tvDropDistB = length(tvDropUvB);
               float tvRipA = sin(tvDropDistA * 34.0 - uWetTime * 11.5) * exp(-tvDropDistA * 6.5);
               float tvRipB = sin(tvDropDistB * 38.0 - uWetTime * 13.0 + 1.9) * exp(-tvDropDistB * 7.0);
               float tvRip = (tvRipA + tvRipB * 0.8) * smoothstep(0.22, 0.95, uRainWetness);
               vec3 tvPuddleFlatN = normalize(tvGeoNormal + vec3(tvRip * 0.045, 0.0, tvRip * 0.045));
               normal = normalize(mix(normal, tvPuddleFlatN, tvPuddle * 0.92));`
          )
          .replace(
            '#include <opaque_fragment>',
            `float tvWetSpec = max(tvPuddle, uRainWetness * uPuddleStrength * 0.25);
             if (tvWetSpec > 0.02) {
               vec3 tvViewD = normalize(vViewPosition);
               float tvFres = 0.03 + 0.97 * pow(1.0 - clamp(dot(normal, tvViewD), 0.0, 1.0), 3.6);
               // Sky gradient reflection inside puddles & wet asphalt film
               outgoingLight = mix(outgoingLight, uRoadSkyCol * (0.68 + 0.42 * tvFres), clamp(tvPuddle * tvFres * 0.78, 0.0, 0.82));

               if (uLampGlow > 0.02) {
                 // 38m streetlamps anisotropic reflection streaks
                 vec2 tvLampCell = mod(vWetWorldPos.xz + 19.0, 38.0) - 19.0;
                 float tvLampDist = length(tvLampCell * vec2(1.0, 0.45));
                 float tvLampPool = exp(-tvLampDist * 0.14);
                 // Intersection traffic lights (red / amber / green signal cycle at 76m crossings)
                 vec2 tvCrossCell = mod(vWetWorldPos.xz + 38.0, 76.0) - 38.0;
                 float tvCrossDist = length(tvCrossCell);
                 float tvCrossPool = exp(-tvCrossDist * 0.11) * step(max(abs(tvCrossCell.x), abs(tvCrossCell.y)), 13.5);
                 vec3 tvSigCol = uTrafficSignalPhase < 0.44
                   ? vec3(0.18, 0.96, 0.48)
                   : (uTrafficSignalPhase < 0.54 ? vec3(1.0, 0.72, 0.14) : vec3(1.0, 0.24, 0.18));
                 outgoingLight += (vec3(1.0, 0.76, 0.42) * tvLampPool * 0.75 + tvSigCol * tvCrossPool * 0.65) * tvFres * tvWetSpec * uLampGlow;

                 // Real-time vehicle headlights/taillights reflected on slick asphalt & puddles
                 vec3 tvCarRefl = vec3(0.0);
                 for (int ci = 0; ci < 8; ci++) {
                   vec3 cPos = uCarLightPos[ci];
                   vec2 cDelta = vWetWorldPos.xz - cPos.xz;
                   float cDistSq = dot(cDelta, cDelta);
                   tvCarRefl += uCarLightCol[ci] * exp(-cDistSq * 0.0085);
                 }
                 outgoingLight += tvCarRefl * (0.28 + 1.35 * tvFres) * (0.32 + 0.68 * tvPuddle) * tvWetSpec;
               }
             }
             #include <opaque_fragment>`
          );

      if (heightFogUniforms) {
        injectHeightFogShader(shader, heightFogUniforms);
      }
    };
  };

  // 1. Vast Metropolitan Terrain Base (4.2 km x 4.2 km)
  const terrainGeo = new THREE.PlaneGeometry(4200, 4200);
  const terrainMat = new THREE.MeshStandardMaterial({
    color: city.palette.ground,
    map: asphaltPbr.map,
    normalMap: asphaltPbr.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: asphaltPbr.roughnessMap,
    roughness: 0.92,
    metalness: 0.04,
  });
  if (heightFogUniforms) {
    applyHeightFogToMaterial(terrainMat, heightFogUniforms, 'terrain');
  }
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.rotation.x = -Math.PI / 2;
  terrainMesh.position.y = -0.05;
  terrainMesh.receiveShadow = !isSoftwareGl;
  root.add(terrainMesh);
  disposables.push(terrainGeo, terrainMat);

  // Subtle cartographic/topographic grid overlay toggled by Map Stack style
  const topoGrid = new THREE.GridHelper(1200, 48, 0x38bdf8, 0x1e293b);
  topoGrid.position.y = 0.08;
  topoGrid.visible = false;
  root.add(topoGrid);

  // 2. Wide 1:1 Multi-Lane Asphalt Avenues & Crosswalks (PBR + Wet Puddle Storm Reflections)
  const roadMat = new THREE.MeshPhysicalMaterial({
    color: 0x9aa4b2,
    map: asphaltPbr.map,
    normalMap: asphaltPbr.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: asphaltPbr.roughnessMap,
    roughness: 1.0,
    metalness: 0.08,
    clearcoat: 0.0,
    clearcoatRoughness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  applyWetSurfacePbr(roadMat, 'road', 1.0);
  disposables.push(roadMat);

  const roadLen = 1040;
  const hRoadGeo = new THREE.PlaneGeometry(roadLen, CITY_AVENUE_WIDTH);
  const vRoadGeo = new THREE.PlaneGeometry(CITY_AVENUE_WIDTH, roadLen);
  disposables.push(hRoadGeo, vRoadGeo);

  for (let i = 0; i < CITY_ROAD_AXIS_COORDS.length; i++) {
    const pos = CITY_ROAD_AXIS_COORDS[i];
    if (city.hasCoastline) {
      if (city.coastSide === 'south' && pos > 290) continue;
      if (city.coastSide === 'east' && pos > 290) continue;
      if (city.coastSide === 'west' && pos < -290) continue;
    } else if (pos > 290) {
      continue;
    }

    const hr = new THREE.Mesh(hRoadGeo, roadMat);
    hr.rotation.x = -Math.PI / 2;
    hr.position.set(0, 0.0, pos);
    hr.receiveShadow = !isSoftwareGl;
    root.add(hr);

    const vr = new THREE.Mesh(vRoadGeo, roadMat);
    vr.rotation.x = -Math.PI / 2;
    vr.position.set(pos, 0.004, 0);
    vr.receiveShadow = !isSoftwareGl;
    root.add(vr);
  }

  // Painted Crosswalk Zebra Stripes & Avenue Center Dashes (InstancedMesh)
  const stripeGeo = new THREE.PlaneGeometry(0.55, 2.8);
  stripeGeo.rotateX(-Math.PI / 2);
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.7,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  disposables.push(stripeGeo, stripeMat);

  const stripeTransforms: Array<{ x: number; z: number; rotY: number }> = [];
  for (const rx of CITY_ROAD_AXIS_COORDS) {
    if (Math.abs(rx) > 304) continue;
    for (const rz of CITY_ROAD_AXIS_COORDS) {
      if (Math.abs(rz) > 304) continue;
      if (city.coastSide === 'south' && rz > 260) continue;
      if (city.coastSide === 'east' && rx > 260) continue;
      if (city.coastSide === 'west' && rx < -260) continue;
      if (!city.hasCoastline && rz > 260) continue;

      for (let s = -5.6; s <= 5.6; s += 1.4) {
        stripeTransforms.push({ x: rx + s, z: rz + 9.2, rotY: 0 });
        stripeTransforms.push({ x: rx + 9.2, z: rz + s, rotY: Math.PI / 2 });
      }
    }
  }
  // Avenue dashed lane dividers
  for (const r of CITY_ROAD_AXIS_COORDS) {
    if (Math.abs(r) > 304) continue;
    for (let t = -320; t <= 320; t += 14) {
      if (Math.abs(t % 76) < 12) continue;
      if (!city.hasCoastline && (r > 260 || t > 260)) continue;
      if (city.coastSide === 'south' && (r > 260 || t > 260)) continue;
      if (city.coastSide === 'east' && (r > 260 || t > 260)) continue;
      if (city.coastSide === 'west' && (r < -260 || t < -260)) continue;
      stripeTransforms.push({ x: t, z: r, rotY: Math.PI / 2 });
      stripeTransforms.push({ x: r, z: t, rotY: 0 });
    }
  }

  const stripeInst = new THREE.InstancedMesh(stripeGeo, stripeMat, Math.max(1, stripeTransforms.length));
  for (let i = 0; i < stripeTransforms.length; i++) {
    _dummy.position.set(stripeTransforms[i].x, 0.015, stripeTransforms[i].z);
    _dummy.rotation.set(0, stripeTransforms[i].rotY, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    stripeInst.setMatrixAt(i, _dummy.matrix);
  }
  stripeInst.instanceMatrix.needsUpdate = true;
  stripeInst.computeBoundingSphere();
  root.add(stripeInst);

  // Raised Cobblestone Sidewalk Blocks (58m x 58m) + Dedicated Urban Parks (full procedural PBR)
  const sidewalkMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbe2ea,
    map: sidewalkPbr.map,
    normalMap: sidewalkPbr.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: sidewalkPbr.roughnessMap,
    roughness: 0.85,
    metalness: 0.04,
    clearcoat: 0.0,
    clearcoatRoughness: 0.12,
  });
  applyWetSurfacePbr(sidewalkMat, 'sidewalk', 0.72);
  const blockSlabGeo = new THREE.BoxGeometry(CITY_BLOCK_SLAB_SIZE, 0.18, CITY_BLOCK_SLAB_SIZE);
  const parkMat = new THREE.MeshStandardMaterial({
    color: city.palette.foliage,
    map: parkTurfPbr.map,
    normalMap: parkTurfPbr.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: parkTurfPbr.roughnessMap,
    roughness: 0.92,
    metalness: 0.02,
  });
  if (heightFogUniforms) {
    applyHeightFogToMaterial(parkMat, heightFogUniforms, 'park');
  }
  const parkPadGeo = new THREE.BoxGeometry(CITY_BLOCK_SLAB_SIZE - 4.0, 0.22, CITY_BLOCK_SLAB_SIZE - 4.0);
  disposables.push(sidewalkMat, blockSlabGeo, parkMat, parkPadGeo);

  const sidewalkTransforms: Array<{ x: number; z: number }> = [];
  const parkTransforms: Array<{ x: number; z: number }> = [];
  for (const cx of CITY_BLOCK_CENTERS) {
    for (const cz of CITY_BLOCK_CENTERS) {
      if (isBlockInWaterZone(city, cx, cz)) continue;
      sidewalkTransforms.push({ x: cx, z: cz });
      if (isGreenParkBlock(city, cx, cz)) {
        parkTransforms.push({ x: cx, z: cz });
      }
    }
  }

  const sidewalkInst = new THREE.InstancedMesh(blockSlabGeo, sidewalkMat, Math.max(1, sidewalkTransforms.length));
  sidewalkInst.receiveShadow = !isSoftwareGl;
  for (let i = 0; i < sidewalkTransforms.length; i++) {
    _dummy.position.set(sidewalkTransforms[i].x, 0.08, sidewalkTransforms[i].z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    sidewalkInst.setMatrixAt(i, _dummy.matrix);
  }
  sidewalkInst.instanceMatrix.needsUpdate = true;
  sidewalkInst.computeBoundingSphere();
  root.add(sidewalkInst);

  if (parkTransforms.length > 0) {
    const parkInst = new THREE.InstancedMesh(parkPadGeo, parkMat, parkTransforms.length);
    parkInst.receiveShadow = !isSoftwareGl;
    for (let i = 0; i < parkTransforms.length; i++) {
      _dummy.position.set(parkTransforms[i].x, 0.14, parkTransforms[i].z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      parkInst.setMatrixAt(i, _dummy.matrix);
    }
    parkInst.instanceMatrix.needsUpdate = true;
    parkInst.computeBoundingSphere();
    root.add(parkInst);
  }

  // Grand Central Walkable Civic Plaza
  const plazaGeo = new THREE.CylinderGeometry(CITY_PLAZA_RADIUS, CITY_PLAZA_RADIUS + 1.2, 0.24, 36);
  const plaza = new THREE.Mesh(plazaGeo, sidewalkMat);
  plaza.position.set(0, 0.09, 0);
  plaza.receiveShadow = !isSoftwareGl;
  root.add(plaza);
  disposables.push(plazaGeo);

  // 3. Reflective Fresnel Gerstner Ocean / Navigable River with SSS, Shoreline Foam & Kelvin Wake
  const oceanNormal = getSharedOceanNormalMap(maxAnisotropy);

  const waterUniformTime = { value: 0 };
  const waterUniformSwell = { value: 0.48 };
  const waterSkyColUniform = { value: new THREE.Color(0x7aa3cc) };
  const waterSunViewDirUniform = { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() };
  const waterSunColUniform = { value: new THREE.Color(0xfff1d6) };
  const waterNightUniform = { value: 0 };
  const boatPosUniform = { value: new THREE.Vector3(0, 0, 385) };
  const boatFwdUniform = { value: new THREE.Vector3(0, 0, 1) };
  const boatSpeedUniform = { value: 0.0 };
  const boatActiveUniform = { value: 0.0 };
  const vessels: Array<{ mesh: THREE.Group; baseX: number; baseZ: number; dir: number; speed: number }> = [];

  const applyAaaWaterShader = (
    mat: THREE.MeshPhysicalMaterial,
    isCoastal: boolean,
    coastSide: CityDefinition['coastSide'],
    waveAmp: number
  ) => {
    const axisMode = coastSide === 'south' ? 0 : coastSide === 'east' ? 1 : -1;
    mat.customProgramCacheKey = () => `tv_water_v2_${isCoastal ? 'coast' : 'river'}_${axisMode}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWaveTime = waterUniformTime;
      shader.uniforms.uWaveSwell = waterUniformSwell;
      shader.uniforms.uWaterSkyCol = waterSkyColUniform;
      shader.uniforms.uWaterSunDir = waterSunViewDirUniform;
      shader.uniforms.uWaterSunCol = waterSunColUniform;
      shader.uniforms.uWaterNight = waterNightUniform;
      shader.uniforms.uBoatPos = boatPosUniform;
      shader.uniforms.uBoatFwd = boatFwdUniform;
      shader.uniforms.uBoatSpeed = boatSpeedUniform;
      shader.uniforms.uBoatActive = boatActiveUniform;
      shader.uniforms.uIsCoastal = { value: isCoastal ? 1.0 : 0.0 };
      shader.uniforms.uCoastAxis = { value: axisMode };
      shader.uniforms.uCoastCoord = { value: CITY_COASTLINE_OFFSET };
      shader.uniforms.uRiverZ = { value: CITY_INLAND_RIVER_Z };

      shader.vertexShader =
        `uniform float uWaveTime;\nuniform float uWaveSwell;\nvarying vec3 vWaterWorldPos;\nvarying float vWaterWaveH;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec4 tvBaseW = modelMatrix * vec4(transformed, 1.0);
           float tvSwell = max(0.15, uWaveSwell) * ${waveAmp.toFixed(2)};
           float p1 = (tvBaseW.x * 0.86 + tvBaseW.z * 0.51) * 0.062 + uWaveTime * 1.65;
           float p2 = (tvBaseW.x * -0.42 + tvBaseW.z * 0.91) * 0.105 + uWaveTime * 2.15;
           float p3 = (tvBaseW.x * 0.95 + tvBaseW.z * -0.31) * 0.185 + uWaveTime * 2.85;
           float p4 = (tvBaseW.x * 0.15 + tvBaseW.z * 0.988) * 0.29 - uWaveTime * 3.55;
           float wH = (sin(p1) * 0.34 + sin(p2) * 0.20 + sin(p3) * 0.11 + sin(p4) * 0.055) * tvSwell;
           // Gerstner horizontal steepness pinch
           transformed.x += (cos(p1) * 0.86 * 0.16 + cos(p2) * -0.42 * 0.10) * tvSwell;
           transformed.y -= (cos(p1) * 0.51 * 0.16 + cos(p2) * 0.91 * 0.10) * tvSwell;
           transformed.z += wH;
           vWaterWaveH = wH;
           vec4 tvWaterW = modelMatrix * vec4(transformed, 1.0);
           vWaterWorldPos = tvWaterW.xyz;`
        );

      shader.fragmentShader =
        `uniform float uWaveTime;
         uniform float uWaveSwell;
         uniform vec3 uWaterSkyCol;
         uniform vec3 uWaterSunDir;
         uniform vec3 uWaterSunCol;
         uniform float uWaterNight;
         uniform vec3 uBoatPos;
         uniform vec3 uBoatFwd;
         uniform float uBoatSpeed;
         uniform float uBoatActive;
         uniform float uIsCoastal;
         uniform float uCoastAxis;
         uniform float uCoastCoord;
         uniform float uRiverZ;
         varying vec3 vWaterWorldPos;
         varying float vWaterWaveH;\n` +
        shader.fragmentShader
          .replace(
            '#include <normal_fragment_maps>',
            `vec2 tvUv1 = vNormalMapUv * 1.25 + vec2(uWaveTime * 0.036, uWaveTime * 0.022);
             vec2 tvUv2 = vNormalMapUv * 2.35 - vec2(uWaveTime * 0.028, uWaveTime * 0.044);
             vec2 tvUv3 = vNormalMapUv * 5.20 + vec2(uWaveTime * 0.052, -uWaveTime * 0.039);
             vec3 tvMapN1 = texture2D(normalMap, tvUv1).xyz * 2.0 - 1.0;
             vec3 tvMapN2 = texture2D(normalMap, tvUv2).xyz * 2.0 - 1.0;
             vec3 tvMapN3 = texture2D(normalMap, tvUv3).xyz * 2.0 - 1.0;
             vec3 mapN = normalize(vec3((tvMapN1.xy + tvMapN2.xy * 0.72 + tvMapN3.xy * 0.42) * normalScale, 1.0));
             normal = normalize(tbn * mapN);`
          )
          .replace(
            '#include <opaque_fragment>',
            `vec3 tvWView = normalize(vViewPosition);
             float tvNdv = clamp(dot(normal, tvWView), 0.0, 1.0);
             float tvFresnel = 0.02 + 0.98 * pow(1.0 - tvNdv, 4.6);

             float tvShoreDist = 999.0;
             float tvSkylineDir = 0.0;
             if (uIsCoastal > 0.5) {
               if (uCoastAxis < 0.5 && uCoastAxis > -0.5) {
                 tvShoreDist = abs(vWaterWorldPos.z - uCoastCoord);
                 tvSkylineDir = smoothstep(0.45, -0.35, tvWView.z);
               } else if (uCoastAxis > 0.5) {
                 tvShoreDist = abs(vWaterWorldPos.x - uCoastCoord);
                 tvSkylineDir = smoothstep(0.45, -0.35, tvWView.x);
               } else {
                 tvShoreDist = abs(vWaterWorldPos.x + uCoastCoord);
                 tvSkylineDir = smoothstep(-0.45, 0.35, tvWView.x);
               }
             } else {
               tvShoreDist = abs(abs(vWaterWorldPos.z - uRiverZ) - 90.0);
               tvSkylineDir = 0.35;
             }

             // Subsurface Scattering (SSS): shallow turquoise transmission vs deep ocean cobalt
             float tvShallowFactor = smoothstep(95.0, 8.0, tvShoreDist);
             vec3 tvSunWorldDir = normalize(uWaterSunDir);
             vec3 tvSunView = normalize((viewMatrix * vec4(tvSunWorldDir, 0.0)).xyz);
             float tvBacklitCrest = pow(clamp(dot(-tvWView, tvSunView) * 0.5 + 0.5, 0.0, 1.0), 3.0) * smoothstep(-0.04, 0.42, vWaterWaveH);
             vec3 tvDeepTint = mix(vec3(0.015, 0.13, 0.27), vec3(0.05, 0.46, 0.52), tvShallowFactor * 0.65);
             vec3 tvSssColor = mix(vec3(0.04, 0.52, 0.58), vec3(0.16, 0.78, 0.74), tvShallowFactor);
             outgoingLight = mix(outgoingLight, tvDeepTint, 0.38);
             outgoingLight += tvSssColor * (tvBacklitCrest * 0.42 + tvShallowFactor * 0.18) * (0.25 + 0.75 * max(tvSunWorldDir.y, 0.12));

             // Horizon sky & subtle coastal skyline silhouette reflection via Fresnel
             float tvTowerBand = sin(vWaterWorldPos.x * 0.055 + vWaterWorldPos.z * 0.042) * cos(vWaterWorldPos.x * 0.029);
             vec3 tvSkylineTint = mix(vec3(0.14, 0.19, 0.28), vec3(0.95, 0.74, 0.42), clamp(uWaterNight * (0.35 + 0.65 * step(0.15, tvTowerBand)), 0.0, 1.0));
             vec3 tvHorizonRefl = mix(uWaterSkyCol * (0.7 + 0.48 * tvFresnel), tvSkylineTint, tvSkylineDir * smoothstep(260.0, 15.0, tvShoreDist) * 0.42);
             outgoingLight = mix(outgoingLight, tvHorizonRefl, clamp(tvFresnel * 0.84, 0.0, 0.90));

             // Sun/Moon crisp specular glitter on animated capillary wavelets
             vec3 tvHalf = normalize(tvWView + tvSunView);
             float tvSpecGlint = pow(max(dot(normal, tvHalf), 0.0), 160.0);
             outgoingLight += uWaterSunCol * tvSpecGlint * (1.05 + uWaveSwell * 0.42);

             // Shoreline breaking surf & physical Kelvin V-wake behind boat
             float tvSurfBand = sin(tvShoreDist * 0.78 - uWaveTime * 2.8 + sin(vWaterWorldPos.x * 0.08 + vWaterWorldPos.z * 0.08) * 1.9);
             float tvFoam = smoothstep(16.0 + uWaveSwell * 4.5, 1.0, tvShoreDist) * (0.45 + 0.55 * smoothstep(-0.1, 0.72, tvSurfBand));
             if (uBoatActive > 0.5 && abs(uBoatSpeed) > 0.6) {
               vec2 tvFwd = normalize(uBoatFwd.xz + vec2(0.0001));
               vec2 tvRight = vec2(-tvFwd.y, tvFwd.x);
               vec2 tvRel = vWaterWorldPos.xz - uBoatPos.xz;
               float tvAlong = dot(tvRel, tvFwd);
               float tvAcross = abs(dot(tvRel, tvRight));
               float tvWakeDist = -tvAlong;
               if (tvWakeDist > -2.8 && tvWakeDist < 54.0) {
                 float tvSpeedFac = clamp(abs(uBoatSpeed) / 22.0, 0.15, 1.2);
                 // ~19.47 deg Kelvin V-envelope + stern prop froth
                 float tvConeHalfW = 0.65 + max(0.0, tvWakeDist) * 0.34;
                 float tvArmEdge = exp(-pow((tvAcross - tvConeHalfW) / (0.65 + max(0.0, tvWakeDist) * 0.06), 2.0));
                 float tvPropTrail = exp(-pow(tvAcross / (0.72 + max(0.0, tvWakeDist) * 0.03), 2.0));
                 float tvFadeLen = smoothstep(54.0, 3.0, max(0.0, tvWakeDist));
                 float tvChurn = 0.55 + 0.45 * sin(tvWakeDist * 1.9 - uWaveTime * 11.0 + tvAcross * 2.2);
                 float tvKelvinWake = max(tvArmEdge * 0.92, tvPropTrail * 0.78) * tvFadeLen * tvSpeedFac * tvChurn;
                 tvFoam = max(tvFoam, tvKelvinWake);
               }
             }
             outgoingLight = mix(outgoingLight, vec3(0.88, 0.95, 0.99), clamp(tvFoam * 0.80, 0.0, 0.88));
             #include <opaque_fragment>`
          );

      if (heightFogUniforms) {
        injectHeightFogShader(shader, heightFogUniforms);
      }
    };
  };

  let cargoShipCount = 0;
  let cruiseShipCount = 0;
  let waterMeshRef: THREE.Mesh | null = null;
  let waterGeos: [THREE.PlaneGeometry, THREE.PlaneGeometry, THREE.PlaneGeometry] | null = null;
  let appliedWaterTier: 0 | 1 | 2 = isSoftwareGl ? 0 : 2;

  if (city.hasCoastline) {
    const isSouth = city.coastSide === 'south';
    const wSize = isSouth ? 2600 : 1800;
    const hSize = isSouth ? 1800 : 2600;
    const geoLow = new THREE.PlaneGeometry(wSize, hSize, 36, 36);
    const geoMed = new THREE.PlaneGeometry(wSize, hSize, 64, 64);
    const geoHigh = new THREE.PlaneGeometry(wSize, hSize, 112, 112);
    waterGeos = [geoLow, geoMed, geoHigh];

    const waterMat = new THREE.MeshPhysicalMaterial({
      color: city.palette.water,
      normalMap: oceanNormal,
      normalScale: new THREE.Vector2(0.92, 0.92),
      roughness: 0.08,
      metalness: 0.18,
      clearcoat: 0.98,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.55,
    });
    applyAaaWaterShader(waterMat, true, city.coastSide, 1.0);

    const waterMesh = new THREE.Mesh(waterGeos[appliedWaterTier], waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    if (city.coastSide === 'south') {
      waterMesh.position.set(0, -0.32, CITY_COASTLINE_OFFSET + 900);
    } else if (city.coastSide === 'east') {
      waterMesh.position.set(CITY_COASTLINE_OFFSET + 900, -0.32, 0);
    } else {
      waterMesh.position.set(-(CITY_COASTLINE_OFFSET + 900), -0.32, 0);
    }
    waterMesh.receiveShadow = !isSoftwareGl;
    root.add(waterMesh);
    waterMeshRef = waterMesh;
    disposables.push(geoLow, geoMed, geoHigh, waterMat);

    // Coastal Sea Wall Promenade along shoreline
    const seawallGeo = new THREE.BoxGeometry(isSouth ? 960 : 6.0, 1.4, isSouth ? 6.0 : 960);
    const seawall = new THREE.Mesh(seawallGeo, sidewalkMat);
    if (isSouth) {
      seawall.position.set(0, 0.35, CITY_COASTLINE_OFFSET + 2);
    } else if (city.coastSide === 'east') {
      seawall.position.set(CITY_COASTLINE_OFFSET + 2, 0.35, 0);
    } else {
      seawall.position.set(-(CITY_COASTLINE_OFFSET + 2), 0.35, 0);
    }
    root.add(seawall);
    disposables.push(seawallGeo);

    const totalCoastalShips = city.skylineTier === 'highrise' ? 6 : city.skylineTier === 'midrise' ? 4 : 3;
    for (let i = 0; i < totalCoastalShips; i++) {
      const isCruise = i % 2 === 1;
      if (isCruise) cruiseShipCount += 1;
      else cargoShipCount += 1;
      const vessel = isCruise
        ? createCruiseShip(3.1 + (i % 2) * 0.6)
        : createOceanVessel(3.0 + (i % 2) * 0.8, maxAnisotropy);
      const offset = 370 + i * 52;
      const along = -260 + i * 110;
      let vx = 0;
      let vz = 0;
      if (city.coastSide === 'south') {
        vx = along;
        vz = offset;
        vessel.rotation.y = i % 2 === 0 ? Math.PI / 2 : -Math.PI / 2;
      } else if (city.coastSide === 'east') {
        vx = offset;
        vz = along;
        vessel.rotation.y = i % 2 === 0 ? 0 : Math.PI;
      } else {
        vx = -offset;
        vz = along;
        vessel.rotation.y = i % 2 === 0 ? 0 : Math.PI;
      }
      vessel.position.set(vx, -0.26, vz);
      root.add(vessel);
      vessels.push({
        mesh: vessel,
        baseX: vx,
        baseZ: vz,
        dir: i % 2 === 0 ? 1 : -1,
        speed: isCruise ? 5.2 + i * 0.9 : 6.8 + i * 1.2,
      });
    }
  } else {
    // Inland cities: Grand Reflecting Park Lake + Navigable Urban River Channel
    const pondGeo = new THREE.PlaneGeometry(40, 28);
    const pondMat = new THREE.MeshPhysicalMaterial({
      color: city.palette.water,
      normalMap: oceanNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.06,
      metalness: 0.22,
      clearcoat: 1.0,
      envMapIntensity: 1.35,
    });
    applyAaaWaterShader(pondMat, false, city.coastSide, 0.0);
    const pond = new THREE.Mesh(pondGeo, pondMat);
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(38, 0.27, -114);
    root.add(pond);
    disposables.push(pondGeo, pondMat);

    const riverGeo = new THREE.PlaneGeometry(2400, 180, 64, 16);
    const riverMat = new THREE.MeshPhysicalMaterial({
      color: city.palette.water,
      normalMap: oceanNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.09,
      metalness: 0.22,
      clearcoat: 0.95,
      clearcoatRoughness: 0.07,
      envMapIntensity: 1.35,
    });
    applyAaaWaterShader(riverMat, false, city.coastSide, 0.58);
    const river = new THREE.Mesh(riverGeo, riverMat);
    river.rotation.x = -Math.PI / 2;
    river.position.set(0, -0.26, CITY_INLAND_RIVER_Z);
    river.receiveShadow = !isSoftwareGl;
    root.add(river);
    disposables.push(riverGeo, riverMat);
  }

  // 4. 3-Tier LOD Metropolitan Architecture with Composite Masonry/Glass PBR + Interior Mapping Parallax
  const windowGlowUniform = { value: 0.25 };
  const interiorRoomGlowCol = new THREE.Color(city.palette.windowGlow);

  const applyInteriorMappingShader = (
    mat: THREE.MeshPhysicalMaterial,
    cacheTag: string,
    skyColUniform: { value: THREE.Color },
    sunDirUniform: { value: THREE.Vector3 },
    sunColUniform: { value: THREE.Color }
  ) => {
    mat.customProgramCacheKey = () => `tv_facade_interior_${cacheTag}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uIntSkyCol = skyColUniform;
      shader.uniforms.uIntSunDir = sunDirUniform;
      shader.uniforms.uIntSunCol = sunColUniform;
      shader.uniforms.uIntNightGlow = windowGlowUniform;
      shader.uniforms.uIntWarmCol = { value: interiorRoomGlowCol };

      shader.vertexShader =
        `varying vec3 vIntWorldPos;\nvarying vec3 vIntWorldNormal;\n` +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `#include <project_vertex>
           #ifdef USE_INSTANCING
             mat4 tvMMat = modelMatrix * instanceMatrix;
           #else
             mat4 tvMMat = modelMatrix;
           #endif
           vIntWorldPos = (tvMMat * vec4(transformed, 1.0)).xyz;
           vIntWorldNormal = normalize(mat3(tvMMat) * objectNormal);`
        );

      shader.fragmentShader =
        `uniform vec3 uIntSkyCol;
         uniform vec3 uIntSunDir;
         uniform vec3 uIntSunCol;
         uniform float uIntNightGlow;
         uniform vec3 uIntWarmCol;
         varying vec3 vIntWorldPos;
         varying vec3 vIntWorldNormal;\n` +
        shader.fragmentShader
          .replace(
            '#include <opaque_fragment>',
            `float tvGlassMask = smoothstep(0.32, 0.78, metalnessFactor);
             if (tvGlassMask > 0.02 && abs(vIntWorldNormal.y) < 0.65) {
               // Procedural 3D Interior Mapping raycast inside 3.4m x 3.3m x 3.4m room bays
               vec3 tvCellSize = vec3(3.4, 3.3, 3.4);
               vec3 tvCellIdx = floor(vIntWorldPos / tvCellSize);
               vec3 tvRoomU = fract(vIntWorldPos / tvCellSize);
               vec3 tvWorldRay = normalize(vIntWorldPos - cameraPosition);
               vec3 tvSafeRay = tvWorldRay + (step(0.0, tvWorldRay) * 2.0 - 1.0) * 0.0005;
               vec3 tvInvRay = 1.0 / tvSafeRay;
               vec3 tvPlanes = (step(0.0, tvWorldRay) - tvRoomU) * tvInvRay;
               float tvHitT = min(tvPlanes.x, min(tvPlanes.y, tvPlanes.z));
               vec3 tvHitPos = tvRoomU + tvWorldRay * tvHitT;

               float tvRoomHash = fract(sin(dot(tvCellIdx, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
               float tvFloorOcc = step(0.34, tvRoomHash);
               float tvIsCeiling = step(0.92, tvHitPos.y);
               float tvCeilingLamp = tvIsCeiling * smoothstep(0.32, 0.12, abs(tvHitPos.x - 0.5)) * smoothstep(0.32, 0.12, abs(tvHitPos.z - 0.5));
               vec3 tvIntAlbedo = mix(vec3(0.08, 0.12, 0.18), vec3(0.18, 0.22, 0.28), smoothstep(0.1, 0.9, tvHitPos.y));
               vec3 tvWarmOffice = mix(uIntWarmCol, vec3(0.75, 0.88, 1.0), step(0.74, tvRoomHash));
               float tvBlindBand = 0.82 + 0.18 * sin(tvRoomU.y * 28.0);
               vec3 tvRoomGlow = (tvIntAlbedo * 0.35 + tvWarmOffice * (0.28 + 0.95 * tvCeilingLamp) * tvFloorOcc) * tvBlindBand;

               // Schlick Fresnel sky & solar reflection on architectural curtain-wall glazing
               vec3 tvViewD = normalize(vViewPosition);
               float tvNdv = clamp(dot(normal, tvViewD), 0.0, 1.0);
               float tvFres = 0.04 + 0.96 * pow(1.0 - tvNdv, 4.4);
               vec3 tvSunView = normalize((viewMatrix * vec4(normalize(uIntSunDir), 0.0)).xyz);
               vec3 tvHalf = normalize(tvViewD + tvSunView);
               float tvSunGlint = pow(max(dot(normal, tvHalf), 0.0), 96.0);

               vec3 tvSkyRefl = uIntSkyCol * (0.58 + 0.62 * tvFres) + uIntSunCol * tvSunGlint * 1.15;
               float tvNightLift = mix(0.28, 1.18, uIntNightGlow);
               outgoingLight = mix(outgoingLight, tvRoomGlow * tvNightLift + tvSkyRefl * clamp(tvFres * 0.88, 0.15, 0.95), tvGlassMask * 0.82);
             }
             #include <opaque_fragment>`
          );

      if (heightFogUniforms) {
        injectHeightFogShader(shader, heightFogUniforms);
      }
    };
  };

  const podiumGeo = new THREE.BoxGeometry(1, 1, 1);
  podiumGeo.translate(0, 0.5, 0);
  const podiumMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: shopPbr.map,
    normalMap: shopPbr.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: shopPbr.roughnessMap,
    metalnessMap: shopPbr.metalnessMap ?? null,
    emissive: new THREE.Color(city.palette.windowGlow),
    emissiveMap: shopPbr.emissiveMap,
    emissiveIntensity: 0.65,
    roughness: 1.0,
    metalness: 1.0,
    clearcoat: 0.16,
    clearcoatRoughness: 0.22,
    envMapIntensity: 1.18,
  });

  const shaftGeo = new THREE.BoxGeometry(1, 1, 1);
  shaftGeo.translate(0, 0.5, 0);
  const shaftMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: facadePbr.map,
    normalMap: facadePbr.normalMap,
    normalScale: new THREE.Vector2(1.32, 1.32),
    roughnessMap: facadePbr.roughnessMap,
    metalnessMap: facadePbr.metalnessMap ?? null,
    emissive: new THREE.Color(city.palette.windowGlow),
    emissiveMap: facadePbr.emissiveMap,
    emissiveIntensity: 0.25,
    roughness: 1.0,
    metalness: 1.0,
    clearcoat: facadeStyle === 'modern' ? 0.58 : 0.12,
    clearcoatRoughness: 0.14,
    envMapIntensity: facadeStyle === 'modern' ? 1.55 : 1.05,
  });

  // High-gloss curtain-wall glass cylinder/setback material for modern towers & atriums
  const cylGeo = new THREE.CylinderGeometry(0.5, 0.52, 1, 12);
  cylGeo.translate(0, 0.5, 0);
  const glassTowerMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: facadePbr.map,
    normalMap: facadePbr.normalMap,
    normalScale: new THREE.Vector2(0.88, 0.88),
    roughnessMap: facadePbr.roughnessMap,
    metalnessMap: facadePbr.metalnessMap ?? null,
    emissive: new THREE.Color(city.palette.windowGlow),
    emissiveMap: facadePbr.emissiveMap,
    emissiveIntensity: 0.28,
    roughness: 0.92,
    metalness: 1.0,
    clearcoat: 0.96,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.78,
  });

  // Pitched hip roof (terracotta / slate / anodized metal with procedural roof PBR)
  const pitchedRoofGeo = new THREE.ConeGeometry(0.76, 1, 4);
  pitchedRoofGeo.rotateY(Math.PI / 4);
  pitchedRoofGeo.translate(0, 0.5, 0);
  const roofColor =
    city.regionBiome === 'mediterranean' ||
    city.regionBiome === 'latin_tropical' ||
    city.regionBiome === 'latin_andean'
      ? 0x9c4d36
      : city.regionBiome === 'middle_east_arid' || city.regionBiome === 'africa_savanna'
        ? 0xc49c74
        : city.facadeStyle === 'modern'
          ? 0x2a3b4e
          : 0x3b4656;
  const roofMat = new THREE.MeshStandardMaterial({
    color: roofColor,
    map: roofSurfacePbr.map,
    normalMap: roofSurfacePbr.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: roofSurfacePbr.roughnessMap,
    roughness: city.facadeStyle === 'modern' ? 0.34 : 0.76,
    metalness: city.facadeStyle === 'modern' ? 0.56 : 0.1,
  });

  // Lightweight LOD2 Periphery material with facade PBR normals, roughness & metalnessMap contrast
  const lod2Mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: facadePbr.map,
    normalMap: facadePbr.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: facadePbr.roughnessMap,
    metalnessMap: facadePbr.metalnessMap ?? null,
    emissive: new THREE.Color(city.palette.windowGlow),
    emissiveMap: facadePbr.emissiveMap,
    emissiveIntensity: 0.22,
    roughness: 1.0,
    metalness: 0.92,
    envMapIntensity: 1.25,
  });

  const corniceGeo = new THREE.BoxGeometry(1.05, 0.85, 1.05);
  const corniceMat = new THREE.MeshStandardMaterial({
    color: facadeStyle === 'modern' ? 0x334155 : city.palette.facadeSecondary,
    map: stoneTrimPbr.map,
    normalMap: stoneTrimPbr.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: stoneTrimPbr.roughnessMap,
    roughness: 0.56,
    metalness: facadeStyle === 'modern' ? 0.68 : 0.14,
  });

  const hvacGeo = new THREE.BoxGeometry(2.8, 1.35, 2.4);
  const hvacMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    normalMap: stoneTrimPbr.normalMap,
    roughnessMap: stoneTrimPbr.roughnessMap,
    roughness: 0.44,
    metalness: 0.74,
  });

  applyInteriorMappingShader(shaftMat, 'shaft', waterSkyColUniform, waterSunViewDirUniform, waterSunColUniform);
  applyInteriorMappingShader(glassTowerMat, 'glass', waterSkyColUniform, waterSunViewDirUniform, waterSunColUniform);

  if (heightFogUniforms) {
    applyHeightFogToMaterial(podiumMat, heightFogUniforms, 'podium');
    applyHeightFogToMaterial(roofMat, heightFogUniforms, 'roof');
    applyHeightFogToMaterial(lod2Mat, heightFogUniforms, 'lod2');
    applyHeightFogToMaterial(corniceMat, heightFogUniforms, 'cornice');
    applyHeightFogToMaterial(hvacMat, heightFogUniforms, 'hvac');
  }

  const antennaGeo = new THREE.CylinderGeometry(0.08, 0.22, 9.5, 6);
  antennaGeo.translate(0, 4.75, 0);

  const aoSkirtGeo = new THREE.PlaneGeometry(1.18, 1.18);
  aoSkirtGeo.rotateX(-Math.PI / 2);
  const aoSkirtMat = new THREE.MeshBasicMaterial({
    color: 0x05080f,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  disposables.push(
    podiumGeo,
    podiumMat,
    shaftGeo,
    shaftMat,
    cylGeo,
    glassTowerMat,
    pitchedRoofGeo,
    roofMat,
    lod2Mat,
    corniceGeo,
    corniceMat,
    hvacGeo,
    hvacMat,
    antennaGeo,
    aoSkirtGeo,
    aoSkirtMat
  );

  type BuildingArchetype =
    | 'stepped_tower'
    | 'terraced_midrise'
    | 'pitched_historic'
    | 'cylindrical_tower';

  interface BuildingSpec {
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    rotY: number;
    archetype: BuildingArchetype;
    tint: THREE.Color;
    roofTint: THREE.Color;
    hasSpire: boolean;
    chunkKey: string;
  }

  const chunkSpecs = new Map<string, { centerX: number; centerZ: number; specs: BuildingSpec[] }>();
  const allFootprints: BuildingFootprint[] = [];
  const lod2Specs: Array<{ x: number; z: number; w: number; d: number; h: number; rotY: number; tint: THREE.Color }> = [];
  const pocketPlazaSpots: Array<{ x: number; z: number }> = [];

  // City-specific masonry/glass color palette swatches blended per neighborhood
  const primaryCol = new THREE.Color(city.palette.facadePrimary);
  const secondaryCol = new THREE.Color(city.palette.facadeSecondary);
  const accentCol = new THREE.Color(city.palette.facadeAccent);
  const whiteCol = new THREE.Color(0xf8fafc);

  const pickDistrictTint = (zone: 'core' | 'east' | 'north' | 'south' | 'west', r1: number, r2: number): THREE.Color => {
    const col = new THREE.Color();
    if (city.facadeStyle === 'modern') {
      const glassBase = zone === 'core' || zone === 'east' ? 0xbcd4ea : 0xd0deeb;
      col.setHex(glassBase).lerp(primaryCol, 0.32 + r1 * 0.25);
    } else if (city.facadeStyle === 'tropical') {
      col.copy(r1 < 0.45 ? primaryCol : r1 < 0.8 ? secondaryCol : accentCol).lerp(whiteCol, 0.16);
    } else if (city.facadeStyle === 'metro') {
      col.copy(zone === 'south' || zone === 'west' ? secondaryCol : primaryCol).lerp(whiteCol, 0.12);
    } else {
      col.copy(r1 < 0.55 ? primaryCol : secondaryCol).lerp(whiteCol, 0.15);
    }
    col.offsetHSL((r2 - 0.5) * 0.035, (r1 - 0.5) * 0.06, (r2 - 0.5) * 0.1);
    return col;
  };

  // Partition core city into 152m x 152m spatial LOD chunks with 6 distinct organic urban block templates
  for (let bx = 0; bx < CITY_BLOCK_CENTERS.length; bx++) {
    for (let bz = 0; bz < CITY_BLOCK_CENTERS.length; bz++) {
      const cx = CITY_BLOCK_CENTERS[bx];
      const cz = CITY_BLOCK_CENTERS[bz];

      if (isBlockInWaterZone(city, cx, cz)) continue;
      if (isGreenParkBlock(city, cx, cz)) continue;
      if (isSpecialZoneBlock(city, cx, cz)) continue;

      const distBlock = Math.hypot(cx, cz);
      const isOuterMidBlock = distBlock > 395;

      const zone: 'core' | 'east' | 'north' | 'south' | 'west' =
        distBlock < 125
          ? 'core'
          : cx > 90
            ? 'east'
            : cz < -90
              ? 'north'
              : cz > 90
                ? 'south'
                : 'west';

      // 6 distinct architectural lot arrangements per block (breaks square-grid monotony)
      const patternIdx = Math.floor(rand() * 6);
      const lots: Array<{ ox: number; oz: number; w: number; d: number; rotY: number; hBoost: number }> = [];
      if (patternIdx === 0) {
        // 4 perimeter lots framing an interior shaded courtyard
        lots.push(
          { ox: -15.5, oz: -15.0, w: 17 + rand() * 5, d: 16 + rand() * 5, rotY: 0, hBoost: 1.05 },
          { ox: 15.0, oz: -14.5, w: 16 + rand() * 5, d: 18 + rand() * 5, rotY: 0, hBoost: 0.92 },
          { ox: -14.5, oz: 15.5, w: 18 + rand() * 5, d: 15 + rand() * 5, rotY: 0, hBoost: 0.88 },
          { ox: 15.5, oz: 15.0, w: 15 + rand() * 5, d: 17 + rand() * 5, rotY: 0, hBoost: 1.15 }
        );
      } else if (patternIdx === 1) {
        // Twin asymmetrical avenue slabs + sunlit corner pocket plaza
        lots.push(
          { ox: -13.5, oz: 0, w: 20 + rand() * 5, d: 38 + rand() * 8, rotY: 0, hBoost: 1.12 },
          { ox: 14.5, oz: -13.0, w: 19 + rand() * 5, d: 21 + rand() * 5, rotY: 0, hBoost: 0.95 }
        );
        pocketPlazaSpots.push({ x: cx + 14, z: cz + 14 });
      } else if (patternIdx === 2) {
        // Diagonal flagship tower + 2 stepped flanking wings
        lots.push(
          { ox: 0, oz: -14.0, w: 34 + rand() * 8, d: 17 + rand() * 4, rotY: 0, hBoost: 1.0 },
          { ox: -14.0, oz: 14.0, w: 18 + rand() * 5, d: 18 + rand() * 5, rotY: Math.PI * 0.12, hBoost: 1.28 },
          { ox: 14.5, oz: 13.5, w: 17 + rand() * 4, d: 19 + rand() * 5, rotY: 0, hBoost: 0.84 }
        );
      } else if (patternIdx === 3) {
        // 3 staggered rowhouses / shophouses with varied depths
        lots.push(
          { ox: -16.5, oz: -10.0, w: 13 + rand() * 4, d: 26 + rand() * 7, rotY: 0, hBoost: 0.82 },
          { ox: 0.5, oz: 11.0, w: 15 + rand() * 4, d: 24 + rand() * 7, rotY: 0, hBoost: 0.96 },
          { ox: 16.5, oz: -7.0, w: 14 + rand() * 4, d: 28 + rand() * 6, rotY: 0, hBoost: 1.08 }
        );
      } else if (patternIdx === 4) {
        // Landmark corner tower + low-rise annex + green terrace
        lots.push(
          { ox: -11.5, oz: -11.5, w: 23 + rand() * 6, d: 23 + rand() * 6, rotY: rand() > 0.5 ? 0 : Math.PI / 4, hBoost: 1.35 },
          { ox: 15.0, oz: 13.5, w: 18 + rand() * 5, d: 20 + rand() * 6, rotY: 0, hBoost: 0.78 }
        );
        pocketPlazaSpots.push({ x: cx + 14, z: cz - 14 });
      } else {
        // Neighborhood square with 2 opposing pavilions and open tree courtyard
        lots.push(
          { ox: 0, oz: -16.0, w: 36 + rand() * 8, d: 14 + rand() * 4, rotY: 0, hBoost: 0.9 },
          { ox: 0, oz: 16.0, w: 34 + rand() * 8, d: 14 + rand() * 4, rotY: 0, hBoost: 0.95 }
        );
        pocketPlazaSpots.push({ x: cx, z: cz });
      }

      const chunkX = Math.round(cx / 152) * 152;
      const chunkZ = Math.round(cz / 152) * 152;
      const chunkKey = `${chunkX}_${chunkZ}`;
      if (!chunkSpecs.has(chunkKey)) {
        chunkSpecs.set(chunkKey, { centerX: chunkX, centerZ: chunkZ, specs: [] });
      }
      const chunk = chunkSpecs.get(chunkKey)!;

      for (let s = 0; s < lots.length; s++) {
        const lot = lots[s];
        const wx = cx + lot.ox + (rand() - 0.5) * 2.4;
        const wz = cz + lot.oz + (rand() - 0.5) * 2.4;
        const distFromCore = Math.hypot(wx, wz);

        // Keep central Civic Plaza completely open around (0, 0)
        if (distFromCore < CITY_PLAZA_RADIUS + 14) continue;

        let totalH = 18 + rand() * 18;
        if (city.skylineTier === 'highrise') {
          if (zone === 'core' || (zone === 'east' && distFromCore < 240)) {
            totalH = (56 + rand() * 116) * lot.hBoost;
          } else if (zone === 'north' || distFromCore < 310) {
            totalH = (26 + rand() * 54) * lot.hBoost;
          } else {
            totalH = (15 + rand() * 24) * lot.hBoost;
          }
        } else if (city.skylineTier === 'midrise') {
          if (zone === 'core' || (zone === 'east' && distFromCore < 200)) {
            totalH = (24 + rand() * 44) * lot.hBoost;
          } else if (distFromCore < 300) {
            totalH = (15 + rand() * 20) * lot.hBoost;
          } else {
            totalH = (11 + rand() * 13) * lot.hBoost;
          }
        } else {
          totalH = (distFromCore < 175 ? 14 + rand() * 21 : 10 + rand() * 12) * lot.hBoost;
        }
        totalH = Math.min(185, Math.max(9.5, totalH));

        // Choose silhouette archetype authentically from city tier, facade style & local height
        const archRoll = rand();
        let archetype: BuildingArchetype = 'terraced_midrise';
        if (totalH > 62) {
          archetype =
            (city.facadeStyle === 'modern' || city.facadeStyle === 'metro') && archRoll > 0.68
              ? 'cylindrical_tower'
              : 'stepped_tower';
        } else if (totalH < 30 && (city.facadeStyle === 'classic' || city.facadeStyle === 'tropical' || archRoll < 0.42)) {
          archetype = 'pitched_historic';
        } else if (archRoll > 0.72 && city.skylineTier !== 'historic') {
          archetype = 'stepped_tower';
        } else {
          archetype = 'terraced_midrise';
        }

        const r1 = rand();
        const r2 = rand();
        const tint = pickDistrictTint(zone, r1, r2);
        const roofTint = new THREE.Color(roofColor).offsetHSL((r1 - 0.5) * 0.04, 0, (r2 - 0.5) * 0.12);

        if (isOuterMidBlock) {
          lod2Specs.push({ x: wx, z: wz, w: lot.w, d: lot.d, h: totalH, rotY: lot.rotY, tint });
          const halfSpanW = Math.max(lot.w, lot.d) * 0.52;
          colliders.push({
            minX: wx - halfSpanW,
            maxX: wx + halfSpanW,
            minZ: wz - halfSpanW,
            maxZ: wz + halfSpanW,
          });
          allFootprints.push({ x: wx, z: wz, w: lot.w, d: lot.d, h: totalH });
        } else {
          chunk.specs.push({
            x: wx,
            z: wz,
            w: lot.w,
            d: lot.d,
            h: totalH,
            rotY: lot.rotY,
            archetype,
            tint,
            roofTint,
            hasSpire: totalH > 66 || (archetype === 'stepped_tower' && rand() > 0.65),
            chunkKey,
          });
          const halfSpan = (lot.rotY !== 0 ? Math.max(lot.w, lot.d) : lot.w) * 0.52;
          const halfSpanD = (lot.rotY !== 0 ? Math.max(lot.w, lot.d) : lot.d) * 0.52;
          colliders.push({
            minX: wx - halfSpan,
            maxX: wx + halfSpan,
            minZ: wz - halfSpanD,
            maxZ: wz + halfSpanD,
          });
          allFootprints.push({ x: wx, z: wz, w: lot.w, d: lot.d, h: totalH });
        }
      }
    }
  }

  // Generate Outer Metropolitan Periphery Ring (varied silhouettes out to ±880m)
  const allOuterCoords = [-800, -680, -560, -440, -320, -200, -80, 40, 160, 280, 400, 520, 640, 760];
  for (const ox of allOuterCoords) {
    for (const oz of allOuterCoords) {
      if (Math.abs(ox) < 470 && Math.abs(oz) < 470) continue;
      if (city.hasCoastline) {
        if (city.coastSide === 'south' && oz > 270) continue;
        if (city.coastSide === 'east' && ox > 270) continue;
        if (city.coastSide === 'west' && ox < -270) continue;
      } else if (oz > 270 && oz < 495) {
        continue;
      }
      if (rand() < 0.28) continue;
      const w = 18 + rand() * 26;
      const d = 18 + rand() * 26;
      const h =
        city.skylineTier === 'highrise'
          ? 16 + rand() * 44
          : city.skylineTier === 'midrise'
            ? 12 + rand() * 24
            : 9 + rand() * 14;
      const r1 = rand();
      const r2 = rand();
      const tint = pickDistrictTint('west', r1, r2);
      lod2Specs.push({
        x: ox + (rand() - 0.5) * 34,
        z: oz + (rand() - 0.5) * 34,
        w,
        d,
        h,
        rotY: (rand() > 0.7 ? Math.PI * 0.25 : 0),
        tint,
      });
    }
  }

  // Build Spatial Chunks for Core & Mid City (LOD0/LOD1)
  interface BuildingChunkRecord {
    centerX: number;
    centerZ: number;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    maxH: number;
    count: number;
    highGroup: THREE.Group;
    midGroup: THREE.Group;
    lowProxyInst: THREE.InstancedMesh;
  }
  const buildingChunks: BuildingChunkRecord[] = [];

  for (const chunk of chunkSpecs.values()) {
    const count = chunk.specs.length;
    if (count === 0) continue;

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let maxH = 12;

    const highGroup = new THREE.Group();
    const midGroup = new THREE.Group();

    const boxSpecs = chunk.specs.filter((b) => b.archetype !== 'cylindrical_tower');
    const cylSpecs = chunk.specs.filter((b) => b.archetype === 'cylindrical_tower');
    const setbackSpecs = chunk.specs.filter(
      (b) => b.archetype === 'stepped_tower' || b.archetype === 'terraced_midrise'
    );
    const pitchedSpecs = chunk.specs.filter((b) => b.archetype === 'pitched_historic');
    const spireSpecs = chunk.specs.filter((b) => b.hasSpire);

    const podiumInst = new THREE.InstancedMesh(podiumGeo, podiumMat, count);
    const shaftInst = new THREE.InstancedMesh(shaftGeo, shaftMat, Math.max(1, boxSpecs.length));
    const cylInst = cylSpecs.length > 0 ? new THREE.InstancedMesh(cylGeo, glassTowerMat, cylSpecs.length) : null;
    const setbackInst =
      setbackSpecs.length > 0
        ? new THREE.InstancedMesh(
            shaftGeo,
            city.facadeStyle === 'modern' ? glassTowerMat : shaftMat,
            setbackSpecs.length
          )
        : null;
    const pitchedInst =
      pitchedSpecs.length > 0 ? new THREE.InstancedMesh(pitchedRoofGeo, roofMat, pitchedSpecs.length) : null;

    const corniceInst = new THREE.InstancedMesh(corniceGeo, corniceMat, Math.max(1, boxSpecs.length));
    const crownInst = new THREE.InstancedMesh(shaftGeo, corniceMat, Math.max(1, setbackSpecs.length));
    const hvacInst = new THREE.InstancedMesh(hvacGeo, hvacMat, count);
    const aoInst = new THREE.InstancedMesh(aoSkirtGeo, aoSkirtMat, count);
    const lowProxyInst = new THREE.InstancedMesh(shaftGeo, lod2Mat, count);
    const spireInst = new THREE.InstancedMesh(antennaGeo, hvacMat, Math.max(1, spireSpecs.length));

    podiumInst.castShadow = shaftInst.castShadow = corniceInst.castShadow = !isSoftwareGl;
    podiumInst.receiveShadow = shaftInst.receiveShadow = !isSoftwareGl;
    if (cylInst) {
      cylInst.castShadow = !isSoftwareGl;
      cylInst.receiveShadow = !isSoftwareGl;
    }

    let boxIdx = 0;
    let cylIdx = 0;
    let setbackIdx = 0;
    let pitchedIdx = 0;

    for (let i = 0; i < count; i++) {
      const b = chunk.specs[i];
      const rad = Math.hypot(b.w * 0.55, b.d * 0.55);
      minX = Math.min(minX, b.x - rad);
      maxX = Math.max(maxX, b.x + rad);
      minZ = Math.min(minZ, b.z - rad);
      maxZ = Math.max(maxZ, b.z + rad);
      maxH = Math.max(maxH, b.h + 12);

      const podiumH = b.archetype === 'pitched_historic' ? 4.4 : 5.4;
      const remainingH = Math.max(5.5, b.h - podiumH);

      // Ground-floor commercial podium
      _dummy.position.set(b.x, 0.17, b.z);
      _dummy.scale.set(b.w * 1.03, podiumH, b.d * 1.03);
      _dummy.rotation.set(0, b.rotY, 0);
      _dummy.updateMatrix();
      podiumInst.setMatrixAt(i, _dummy.matrix);
      podiumInst.setColorAt(i, b.tint);

      if (b.archetype === 'cylindrical_tower' && cylInst) {
        const dia = Math.min(b.w, b.d) * 0.94;
        _dummy.position.set(b.x, 0.17 + podiumH, b.z);
        _dummy.scale.set(dia, remainingH, dia);
        _dummy.rotation.set(0, b.rotY, 0);
        _dummy.updateMatrix();
        cylInst.setMatrixAt(cylIdx, _dummy.matrix);
        cylInst.setColorAt(cylIdx, b.tint);
        cylIdx++;
      } else {
        const lowerFrac = b.archetype === 'stepped_tower' ? 0.62 : b.archetype === 'terraced_midrise' ? 0.72 : 0.84;
        const mainH = remainingH * lowerFrac;

        _dummy.position.set(b.x, 0.17 + podiumH, b.z);
        _dummy.scale.set(b.w, mainH, b.d);
        _dummy.rotation.set(0, b.rotY, 0);
        _dummy.updateMatrix();
        shaftInst.setMatrixAt(boxIdx, _dummy.matrix);
        shaftInst.setColorAt(boxIdx, b.tint);

        _dummy.position.set(b.x, 0.17 + podiumH + mainH, b.z);
        _dummy.scale.set(b.w, 1, b.d);
        _dummy.rotation.set(0, b.rotY, 0);
        _dummy.updateMatrix();
        corniceInst.setMatrixAt(boxIdx, _dummy.matrix);
        boxIdx++;

        if ((b.archetype === 'stepped_tower' || b.archetype === 'terraced_midrise') && setbackInst) {
          const upperH = remainingH * (1 - lowerFrac);
          const scaleXZ = b.archetype === 'stepped_tower' ? 0.68 : 0.76;
          _dummy.position.set(b.x, 0.17 + podiumH + mainH + 0.35, b.z);
          _dummy.scale.set(b.w * scaleXZ, upperH, b.d * scaleXZ);
          _dummy.rotation.set(0, b.rotY, 0);
          _dummy.updateMatrix();
          setbackInst.setMatrixAt(setbackIdx, _dummy.matrix);
          setbackInst.setColorAt(setbackIdx, b.tint);

          _dummy.position.set(b.x, 0.17 + podiumH + mainH + upperH + 0.35, b.z);
          _dummy.scale.set(b.w * scaleXZ * 0.72, 2.4, b.d * scaleXZ * 0.72);
          _dummy.rotation.set(0, b.rotY, 0);
          _dummy.updateMatrix();
          crownInst.setMatrixAt(setbackIdx, _dummy.matrix);
          setbackIdx++;
        } else if (b.archetype === 'pitched_historic' && pitchedInst) {
          const roofH = Math.max(3.2, Math.min(6.4, remainingH * 0.24));
          _dummy.position.set(b.x, 0.17 + podiumH + mainH + 0.35, b.z);
          _dummy.scale.set(b.w * 1.04, roofH, b.d * 1.04);
          _dummy.rotation.set(0, b.rotY, 0);
          _dummy.updateMatrix();
          pitchedInst.setMatrixAt(pitchedIdx, _dummy.matrix);
          pitchedInst.setColorAt(pitchedIdx, b.roofTint);
          pitchedIdx++;
        }
      }

      _dummy.position.set(b.x + b.w * 0.14, 0.17 + b.h + 0.5, b.z - b.d * 0.12);
      _dummy.rotation.set(0, b.rotY, 0);
      _dummy.scale.setScalar(b.archetype === 'pitched_historic' ? 0.01 : 1);
      _dummy.updateMatrix();
      hvacInst.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(b.x, 0.175, b.z);
      _dummy.rotation.set(0, b.rotY, 0);
      _dummy.scale.set(b.w, 1, b.d);
      _dummy.updateMatrix();
      aoInst.setMatrixAt(i, _dummy.matrix);

      // Single-box LOD2 proxy for far distance
      _dummy.position.set(b.x, 0.17, b.z);
      _dummy.rotation.set(0, b.rotY, 0);
      _dummy.scale.set(b.w, b.h, b.d);
      _dummy.updateMatrix();
      lowProxyInst.setMatrixAt(i, _dummy.matrix);
      lowProxyInst.setColorAt(i, b.tint);
    }

    for (let i = 0; i < spireSpecs.length; i++) {
      const b = spireSpecs[i];
      _dummy.position.set(b.x, 0.17 + b.h + 2.6, b.z);
      _dummy.scale.setScalar(1);
      _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      spireInst.setMatrixAt(i, _dummy.matrix);
    }

    shaftInst.count = boxSpecs.length;
    corniceInst.count = boxSpecs.length;
    crownInst.count = setbackSpecs.length;
    spireInst.count = spireSpecs.length;

    const allChunkInsts: THREE.InstancedMesh[] = [
      podiumInst,
      shaftInst,
      corniceInst,
      crownInst,
      hvacInst,
      aoInst,
      spireInst,
      lowProxyInst,
    ];
    if (cylInst) allChunkInsts.push(cylInst);
    if (setbackInst) allChunkInsts.push(setbackInst);
    if (pitchedInst) allChunkInsts.push(pitchedInst);

    for (const inst of allChunkInsts) {
      if (inst.count === 0) continue;
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
    }

    midGroup.add(podiumInst);
    if (boxSpecs.length > 0) midGroup.add(shaftInst, corniceInst);
    if (cylInst) midGroup.add(cylInst);
    if (setbackInst) midGroup.add(setbackInst);
    if (pitchedInst) midGroup.add(pitchedInst);

    if (setbackSpecs.length > 0) highGroup.add(crownInst);
    highGroup.add(hvacInst, aoInst);
    if (spireSpecs.length > 0) highGroup.add(spireInst);
    lowProxyInst.visible = false;

    root.add(midGroup, highGroup, lowProxyInst);
    buildingChunks.push({
      centerX: chunk.centerX,
      centerZ: chunk.centerZ,
      minX,
      maxX,
      minZ,
      maxZ,
      maxH,
      count,
      highGroup,
      midGroup,
      lowProxyInst,
    });
  }

  // Build Spatial Quadrant Batches for Outer LOD2 Periphery so back-of-camera sectors are strictly frustum-culled
  interface Lod2QuadrantBatch {
    inst: THREE.InstancedMesh;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    maxH: number;
    count: number;
  }
  const lod2Quadrants: Lod2QuadrantBatch[] = [];
  if (lod2Specs.length > 0) {
    const qBuckets: Array<typeof lod2Specs> = [[], [], [], []];
    for (let i = 0; i < lod2Specs.length; i++) {
      const b = lod2Specs[i];
      const qIdx = (b.x >= 0 ? 1 : 0) + (b.z >= 0 ? 2 : 0);
      qBuckets[qIdx].push(b);
    }
    for (let q = 0; q < 4; q++) {
      const list = qBuckets[q];
      if (list.length === 0) continue;
      const inst = new THREE.InstancedMesh(shaftGeo, lod2Mat, list.length);
      inst.castShadow = false;
      inst.receiveShadow = false;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      let maxH = 12;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        minX = Math.min(minX, b.x - b.w * 0.6);
        maxX = Math.max(maxX, b.x + b.w * 0.6);
        minZ = Math.min(minZ, b.z - b.d * 0.6);
        maxZ = Math.max(maxZ, b.z + b.d * 0.6);
        maxH = Math.max(maxH, b.h + 2);
        _dummy.position.set(b.x, 0.17, b.z);
        _dummy.scale.set(b.w, b.h, b.d);
        _dummy.rotation.set(0, b.rotY, 0);
        _dummy.updateMatrix();
        inst.setMatrixAt(i, _dummy.matrix);
        inst.setColorAt(i, b.tint);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      root.add(inst);
      lod2Quadrants.push({ inst, minX, maxX, minZ, maxZ, maxH, count: list.length });
    }
  }

  // 5. Signature City Architectural Landmarks (Scaled for 1:1 Metropolis)
  const landmarkGroup = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: city.palette.facadePrimary,
    normalMap: sidewalkPbr.normalMap,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughness: 0.48,
    metalness: 0.2,
  });
  const copperDomeMat = new THREE.MeshStandardMaterial({
    color: 0x3b7a6c,
    roughness: 0.35,
    metalness: 0.65,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: city.palette.facadeAccent,
    emissive: city.palette.windowGlow,
    emissiveIntensity: 1.1,
    roughness: 0.2,
  });
  disposables.push(stoneMat, copperDomeMat, beaconMat);

  if (city.landmarkArchetype === 'tower' || city.landmarkArchetype === 'bridge_tower') {
    const towerPts = [
      new THREE.Vector2(7.5, 0),
      new THREE.Vector2(5.2, 22),
      new THREE.Vector2(3.1, 64),
      new THREE.Vector2(2.0, 98),
      new THREE.Vector2(5.8, 102),
      new THREE.Vector2(5.8, 108),
      new THREE.Vector2(1.6, 111),
      new THREE.Vector2(0.35, 138),
    ];
    const towerGeo = new THREE.LatheGeometry(towerPts, 18);
    const towerMesh = new THREE.Mesh(towerGeo, stoneMat);
    towerMesh.position.set(-18, 0.18, -18);
    towerMesh.castShadow = !isSoftwareGl;
    landmarkGroup.add(towerMesh);

    const obsRing = new THREE.Mesh(new THREE.TorusGeometry(5.9, 0.65, 10, 24), beaconMat);
    obsRing.rotation.x = Math.PI / 2;
    obsRing.position.set(-18, 105, -18);
    landmarkGroup.add(obsRing);

    colliders.push({ minX: -25.5, maxX: -10.5, minZ: -25.5, maxZ: -10.5 });
    disposables.push(towerGeo, obsRing.geometry);

    if (city.landmarkArchetype === 'bridge_tower' && city.hasCoastline) {
      const bridgeGroup = new THREE.Group();
      const deckGeo = new THREE.BoxGeometry(360, 2.2, 13);
      const pylonGeo = new THREE.BoxGeometry(5.5, 68, 11);
      const deckBridge = new THREE.Mesh(deckGeo, hvacMat);
      deckBridge.position.set(0, 24, 0);
      bridgeGroup.add(deckBridge);
      for (const tx of [-95, 95]) {
        const pylon = new THREE.Mesh(pylonGeo, stoneMat);
        pylon.position.set(tx, 34, 0);
        bridgeGroup.add(pylon);
      }
      const catCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-175, 25, 0),
        new THREE.Vector3(-95, 66, 0),
        new THREE.Vector3(0, 30, 0),
        new THREE.Vector3(95, 66, 0),
        new THREE.Vector3(175, 25, 0),
      ]);
      const cableGeo = new THREE.TubeGeometry(catCurve, 32, 0.55, 6, false);
      bridgeGroup.add(new THREE.Mesh(cableGeo, hvacMat));

      if (city.coastSide === 'west') {
        bridgeGroup.position.set(-375, 0, -152);
      } else if (city.coastSide === 'east') {
        bridgeGroup.position.set(375, 0, -152);
      } else if (city.coastSide === 'south') {
        bridgeGroup.rotation.y = Math.PI / 2;
        bridgeGroup.position.set(152, 0, 375);
      }
      landmarkGroup.add(bridgeGroup);
      disposables.push(deckGeo, pylonGeo, cableGeo);
    }
  } else if (city.landmarkArchetype === 'arch') {
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(7.0, 7.8, 1.0, 24), stoneMat);
    plinth.position.set(0, 0.55, -10);
    plinth.castShadow = !isSoftwareGl;
    landmarkGroup.add(plinth);

    const pierGeo = new THREE.BoxGeometry(3.2, 16.5, 4.0);
    const leftPier = new THREE.Mesh(pierGeo, stoneMat);
    leftPier.position.set(-5.2, 8.8, -10);
    leftPier.castShadow = !isSoftwareGl;
    const rightPier = new THREE.Mesh(pierGeo, stoneMat);
    rightPier.position.set(5.2, 8.8, -10);
    rightPier.castShadow = !isSoftwareGl;

    const entablatureGeo = new THREE.BoxGeometry(15.2, 3.6, 4.4);
    const entablature = new THREE.Mesh(entablatureGeo, stoneMat);
    entablature.position.set(0, 18.2, -10);
    entablature.castShadow = !isSoftwareGl;

    const archCurve = new THREE.TorusGeometry(3.6, 0.65, 10, 20, Math.PI);
    const archTrim = new THREE.Mesh(archCurve, copperDomeMat);
    archTrim.position.set(0, 11.8, -10);

    const crestBeacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 1), beaconMat);
    crestBeacon.position.set(0, 21.0, -10);

    landmarkGroup.add(leftPier, rightPier, entablature, archTrim, crestBeacon);
    colliders.push({ minX: -7.6, maxX: 7.6, minZ: -16.5, maxZ: -3.5 });
    disposables.push(plinth.geometry, pierGeo, entablatureGeo, archCurve, crestBeacon.geometry);
  } else {
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.6, 1.1, 24), stoneMat);
    plinth.position.set(0, 0.6, -10);
    plinth.castShadow = !isSoftwareGl;
    landmarkGroup.add(plinth);

    const cupolaPts = [
      new THREE.Vector2(5.6, 0),
      new THREE.Vector2(5.4, 2.0),
      new THREE.Vector2(3.8, 5.2),
      new THREE.Vector2(1.4, 7.0),
      new THREE.Vector2(0.35, 8.5),
    ];
    const cupolaGeo = new THREE.LatheGeometry(cupolaPts, 20);
    const cupola = new THREE.Mesh(cupolaGeo, copperDomeMat);
    cupola.position.set(0, 6.2, -10);
    cupola.castShadow = !isSoftwareGl;
    landmarkGroup.add(cupola);

    const colGeo = new THREE.CylinderGeometry(0.35, 0.42, 5.4, 10);
    for (let c = 0; c < 10; c++) {
      const ang = (c / 10) * Math.PI * 2;
      const col = new THREE.Mesh(colGeo, stoneMat);
      col.position.set(Math.cos(ang) * 4.8, 3.6, -10 + Math.sin(ang) * 4.8);
      landmarkGroup.add(col);
    }

    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.65, 12, 12), beaconMat);
    lantern.position.set(0, 15.0, -10);
    landmarkGroup.add(lantern);

    colliders.push({ minX: -7.4, maxX: 7.4, minZ: -17.4, maxZ: -2.6 });
    disposables.push(plinth.geometry, cupolaGeo, colGeo, lantern.geometry);
  }
  root.add(landmarkGroup);

  // 6. Biome-Specific Trees (Broadleaf, Palms & Cypress/Conifers) along Boulevards, Parks & Pocket Plazas
  type TreeSpecies = 'broadleaf' | 'palm' | 'conifer';
  const isPalmBiome =
    city.regionBiome === 'latin_tropical' ||
    city.regionBiome === 'southeast_asia' ||
    city.regionBiome === 'middle_east_arid' ||
    city.regionBiome === 'oceania_coastal' ||
    (city.hasCoastline && (city.regionBiome === 'mediterranean' || city.regionBiome === 'africa_savanna'));
  const isConiferBiome =
    city.regionBiome === 'mediterranean' ||
    city.regionBiome === 'europe_north' ||
    city.regionBiome === 'north_america' ||
    city.regionBiome === 'latin_andean';

  const pickTreeSpecies = (r: number): TreeSpecies => {
    if (isPalmBiome && r < 0.52) return 'palm';
    if (isConiferBiome && r > 0.68) return 'conifer';
    return 'broadleaf';
  };

  const treePositions: Array<{ x: number; z: number; scale: number; species: TreeSpecies }> = [];
  for (const r of CITY_ROAD_AXIS_COORDS) {
    if (Math.abs(r) > 228) continue;
    for (let s = -250; s <= 250; s += 38) {
      if (Math.abs(r) < 12 && Math.abs(s) < 30) continue;
      if (city.coastSide === 'south' && r > 220) continue;
      if (city.coastSide === 'east' && s > 220) continue;
      if (city.coastSide === 'west' && s < -220) continue;
      if (!city.hasCoastline && r > 220) continue;
      const jitter = (rand() - 0.5) * 3.5;
      treePositions.push({
        x: s + 9.2 + jitter,
        z: r + 9.2,
        scale: 0.92 + rand() * 0.62,
        species: pickTreeSpecies(rand()),
      });
    }
  }
  // Extra lush trees inside dedicated Green Park blocks & neighborhood Pocket Plazas
  for (const pk of parkTransforms) {
    for (let p = 0; p < 14; p++) {
      const ang = (p / 14) * Math.PI * 2 + rand() * 0.2;
      const rad = 16 + (p % 3) * 5;
      treePositions.push({
        x: pk.x + Math.cos(ang) * rad,
        z: pk.z + Math.sin(ang) * rad,
        scale: 1.05 + rand() * 0.65,
        species: pickTreeSpecies(rand()),
      });
    }
  }
  for (let i = 0; i < pocketPlazaSpots.length; i++) {
    const pp = pocketPlazaSpots[i];
    if (Math.hypot(pp.x, pp.z) < CITY_PLAZA_RADIUS + 18) continue;
    treePositions.push({
      x: pp.x + (rand() - 0.5) * 4,
      z: pp.z + (rand() - 0.5) * 4,
      scale: 0.95 + rand() * 0.45,
      species: pickTreeSpecies(rand()),
    });
  }

  const trunkPts = [
    new THREE.Vector2(0.36, 0),
    new THREE.Vector2(0.25, 1.1),
    new THREE.Vector2(0.18, 2.8),
    new THREE.Vector2(0.13, 3.8),
  ];
  const trunkGeo = new THREE.LatheGeometry(trunkPts, 10);
  const trunkMat = new THREE.MeshStandardMaterial({
    map: barkPbr.map,
    normalMap: barkPbr.normalMap,
    roughnessMap: barkPbr.roughnessMap,
    roughness: 0.92,
  });

  const windTimeUniform = { value: 0 };
  const windStrengthUniform = { value: 0.35 };
  const foliageMat = new THREE.MeshStandardMaterial({
    color: city.palette.foliage,
    normalMap: barkPbr.normalMap,
    normalScale: new THREE.Vector2(0.25, 0.25),
    roughness: 0.82,
    metalness: 0.02,
  });
  foliageMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windTimeUniform;
    shader.uniforms.uWindStrength = windStrengthUniform;
    shader.vertexShader =
      `uniform float uWindTime;\nuniform float uWindStrength;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float swayFactor = max(0.0, (position.y - 2.2) * 0.22);
         transformed.x += sin(uWindTime * 2.3 + position.z * 0.7) * uWindStrength * swayFactor;
         transformed.z += cos(uWindTime * 1.8 + position.x * 0.6) * uWindStrength * 0.55 * swayFactor;`
      );
  };

  const leafLobeGeo = new THREE.IcosahedronGeometry(1.35, 2);
  const coniferGeo = new THREE.ConeGeometry(1.2, 4.6, 8);
  const palmFrondGeo = new THREE.BoxGeometry(0.45, 0.08, 2.4);
  palmFrondGeo.translate(0, 0, 1.15);

  interface TreeQuadrantBatch {
    trunkInst: THREE.InstancedMesh;
    canopyInst: THREE.InstancedMesh;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    count: number;
  }
  const treeQuadrants: TreeQuadrantBatch[] = [];
  const treeBuckets: Array<typeof treePositions> = [[], [], [], []];
  for (let i = 0; i < treePositions.length; i++) {
    const tp = treePositions[i];
    const qIdx = (tp.x >= 0 ? 1 : 0) + (tp.z >= 0 ? 2 : 0);
    treeBuckets[qIdx].push(tp);
  }

  const lobeOffsets = [
    [0, 4.5, 0, 1.45],
    [0.95, 3.8, 0.55, 1.05],
    [-0.9, 3.9, -0.6, 1.1],
  ];

  for (let q = 0; q < 4; q++) {
    const list = treeBuckets[q];
    if (list.length === 0) continue;

    const broadList = list.filter((t) => t.species === 'broadleaf');
    const palmList = list.filter((t) => t.species === 'palm');
    const coniferList = list.filter((t) => t.species === 'conifer');

    const tInst = new THREE.InstancedMesh(trunkGeo, trunkMat, list.length);
    tInst.castShadow = !isSoftwareGl;

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < list.length; i++) {
      const tp = list[i];
      minX = Math.min(minX, tp.x - 4.0);
      maxX = Math.max(maxX, tp.x + 4.0);
      minZ = Math.min(minZ, tp.z - 4.0);
      maxZ = Math.max(maxZ, tp.z + 4.0);
      _dummy.position.set(tp.x, 0.16, tp.z);
      _dummy.scale.set(
        tp.species === 'palm' ? tp.scale * 0.78 : tp.scale,
        tp.species === 'palm' ? tp.scale * 1.48 : tp.scale,
        tp.species === 'palm' ? tp.scale * 0.78 : tp.scale
      );
      _dummy.rotation.set(tp.species === 'palm' ? (rand() - 0.5) * 0.14 : 0, rand() * Math.PI * 2, 0);
      _dummy.updateMatrix();
      tInst.setMatrixAt(i, _dummy.matrix);
    }
    tInst.instanceMatrix.needsUpdate = true;
    tInst.computeBoundingSphere();
    root.add(tInst);

    // Broadleaf canopies
    if (broadList.length > 0) {
      const cInst = new THREE.InstancedMesh(leafLobeGeo, foliageMat, broadList.length * 3);
      cInst.castShadow = !isSoftwareGl;
      for (let i = 0; i < broadList.length; i++) {
        const tp = broadList[i];
        for (let l = 0; l < 3; l++) {
          const [ox, oy, oz, ls] = lobeOffsets[l];
          _dummy.position.set(tp.x + ox * tp.scale, 0.16 + oy * tp.scale, tp.z + oz * tp.scale);
          _dummy.rotation.set(0, rand() * Math.PI, 0);
          _dummy.scale.setScalar(tp.scale * ls);
          _dummy.updateMatrix();
          const idx = i * 3 + l;
          cInst.setMatrixAt(idx, _dummy.matrix);
          _color.setHex(city.palette.foliage).offsetHSL((rand() - 0.5) * 0.06, 0, (rand() - 0.5) * 0.14);
          cInst.setColorAt(idx, _color);
        }
      }
      cInst.instanceMatrix.needsUpdate = true;
      if (cInst.instanceColor) cInst.instanceColor.needsUpdate = true;
      cInst.computeBoundingSphere();
      root.add(cInst);
      treeQuadrants.push({ trunkInst: tInst, canopyInst: cInst, minX, maxX, minZ, maxZ, count: broadList.length });
    }

    // Palm radial crowns
    if (palmList.length > 0) {
      const pInst = new THREE.InstancedMesh(palmFrondGeo, foliageMat, palmList.length * 6);
      pInst.castShadow = !isSoftwareGl;
      for (let i = 0; i < palmList.length; i++) {
        const tp = palmList[i];
        const crownY = 0.16 + 5.55 * tp.scale;
        for (let f = 0; f < 6; f++) {
          const yaw = (f / 6) * Math.PI * 2 + (i % 3) * 0.3;
          _dummy.position.set(tp.x, crownY, tp.z);
          _dummy.rotation.set(0.28 + (f % 2) * 0.12, yaw, 0, 'YXZ');
          _dummy.scale.setScalar(tp.scale * 1.15);
          _dummy.updateMatrix();
          const idx = i * 6 + f;
          pInst.setMatrixAt(idx, _dummy.matrix);
          _color.setHex(city.palette.foliage).offsetHSL(0.02, 0.06, (rand() - 0.5) * 0.1);
          pInst.setColorAt(idx, _color);
        }
      }
      pInst.instanceMatrix.needsUpdate = true;
      if (pInst.instanceColor) pInst.instanceColor.needsUpdate = true;
      pInst.computeBoundingSphere();
      root.add(pInst);
      treeQuadrants.push({ trunkInst: tInst, canopyInst: pInst, minX, maxX, minZ, maxZ, count: palmList.length });
    }

    // Conifer / Mediterranean cypress tiers
    if (coniferList.length > 0) {
      const coInst = new THREE.InstancedMesh(coniferGeo, foliageMat, coniferList.length);
      coInst.castShadow = !isSoftwareGl;
      for (let i = 0; i < coniferList.length; i++) {
        const tp = coniferList[i];
        _dummy.position.set(tp.x, 0.16 + 4.4 * tp.scale, tp.z);
        _dummy.rotation.set(0, rand() * Math.PI, 0);
        _dummy.scale.set(tp.scale * 0.9, tp.scale * 1.25, tp.scale * 0.9);
        _dummy.updateMatrix();
        coInst.setMatrixAt(i, _dummy.matrix);
        _color.setHex(city.palette.foliage).offsetHSL(-0.02, 0.04, -0.06 + (rand() - 0.5) * 0.08);
        coInst.setColorAt(i, _color);
      }
      coInst.instanceMatrix.needsUpdate = true;
      if (coInst.instanceColor) coInst.instanceColor.needsUpdate = true;
      coInst.computeBoundingSphere();
      root.add(coInst);
      treeQuadrants.push({ trunkInst: tInst, canopyInst: coInst, minX, maxX, minZ, maxZ, count: coniferList.length });
    }
  }
  disposables.push(trunkGeo, trunkMat, leafLobeGeo, coniferGeo, palmFrondGeo, foliageMat);

  // 7. Curved Gooseneck Streetlights + Pooled Halo Sprites (Only In-Frustum Spots Acquire Pool Slots)
  const lampCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 4.8, 0),
    new THREE.Vector3(0.5, 5.6, 0),
    new THREE.Vector3(1.25, 5.45, 0),
  ]);
  const lampPostGeo = new THREE.TubeGeometry(lampCurve, 12, 0.09, 7, false);
  const lampPostMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.85,
    roughness: 0.28,
  });
  const bulbGeo = new THREE.SphereGeometry(0.24, 8, 8);
  bulbGeo.translate(1.25, 5.38, 0);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff7ed,
    emissive: 0xffb347,
    emissiveIntensity: 0.3,
  });

  const haloMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xffcf87,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const lampCoords: Array<{ x: number; z: number; rotY: number }> = [];
  for (const axisPos of [-152, -76, 0, 76, 152]) {
    for (let i = -240; i <= 240; i += 40) {
      if (Math.abs(axisPos) < 10 && Math.abs(i) < 26) continue;
      lampCoords.push({ x: i, z: axisPos + 8.6, rotY: Math.PI / 2 });
      lampCoords.push({ x: i, z: axisPos - 8.6, rotY: -Math.PI / 2 });
    }
  }

  const lampPostInst = new THREE.InstancedMesh(lampPostGeo, lampPostMat, Math.max(1, lampCoords.length));
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, Math.max(1, lampCoords.length));
  const haloSpots: Array<{ x: number; y: number; z: number }> = [];

  for (let i = 0; i < lampCoords.length; i++) {
    const lc = lampCoords[i];
    _dummy.position.set(lc.x, 0.16, lc.z);
    _dummy.rotation.set(0, lc.rotY, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    lampPostInst.setMatrixAt(i, _dummy.matrix);
    bulbInst.setMatrixAt(i, _dummy.matrix);

    if (i % 3 === 0) {
      haloSpots.push({
        x: lc.x + Math.cos(lc.rotY) * 1.25,
        y: 5.42,
        z: lc.z - Math.sin(lc.rotY) * 1.25,
      });
    }
  }
  const haloItems: THREE.Sprite[] = [];
  for (let h = 0; h < 36; h++) {
    const sp = new THREE.Sprite(haloMat);
    sp.scale.setScalar(6.5);
    sp.visible = false;
    root.add(sp);
    haloItems.push(sp);
  }
  const haloPool = new SceneObjectPool<THREE.Sprite>(haloItems);

  lampPostInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  lampPostInst.computeBoundingSphere();
  bulbInst.computeBoundingSphere();
  root.add(lampPostInst, bulbInst);
  disposables.push(lampPostGeo, lampPostMat, bulbGeo, bulbMat, haloMat);

  // 8. Elevated Commuter Rail Viaduct along z = -76 + Articulated Train
  const railZ = -76;
  const viaductGeo = new THREE.BoxGeometry(960, 0.85, 4.2);
  const viaductMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    normalMap: sidewalkPbr.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.75,
    metalness: 0.15,
  });
  const viaduct = new THREE.Mesh(viaductGeo, viaductMat);
  viaduct.position.set(0, 7.6, railZ);
  viaduct.castShadow = !isSoftwareGl;
  root.add(viaduct);
  disposables.push(viaductGeo, viaductMat);

  const pillarGeo = new THREE.CylinderGeometry(0.68, 0.88, 7.6, 12);
  for (let px = -418; px <= 418; px += 76) {
    const pillar = new THREE.Mesh(pillarGeo, viaductMat);
    pillar.position.set(px, 3.8, railZ);
    pillar.castShadow = !isSoftwareGl;
    root.add(pillar);
  }
  disposables.push(pillarGeo);

  const train = createCommuterTrain();
  train.rotation.y = Math.PI / 2;
  train.position.set(-420, 8.02, railZ);
  root.add(train);

  // 9. Sculpted Clearcoat Sedans across Wide Metropolitan Avenues (110 active vehicles)
  const carGeos = createDetailedCarGeometries();
  disposables.push(carGeos);

  const activeTrafficAxes = CITY_ROAD_AXIS_COORDS.filter((a) => {
    if (Math.abs(a) > 260) return false;
    if (!city.hasCoastline && a > 250) return false;
    return true;
  });

  const carPalette = [0xf1f5f9, 0x334155, 0x0284c7, 0xb91c1c, 0xd97706, 0x475569];
  const cars: TrafficCar[] = [];
  for (let i = 0; i < 110; i++) {
    const axis = i % 2 === 0 ? 'x' : 'z';
    const roadCenter = activeTrafficAxes[Math.floor(rand() * activeTrafficAxes.length)];
    const dir: 1 | -1 = rand() > 0.5 ? 1 : -1;
    const laneShift = (i % 4 < 2 ? 2.4 : 5.1) * dir;
    cars.push({
      axis,
      laneCoord: roadCenter + laneShift,
      pos: (rand() - 0.5) * 600,
      dir,
      speed: 12 + rand() * 11,
      wheelAngle: rand() * Math.PI * 2,
      color: new THREE.Color(carPalette[Math.floor(rand() * carPalette.length)]),
    });
  }

  const carBodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.22,
    metalness: 0.55,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const carGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    metalness: 0.2,
    clearcoat: 1.0,
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.78,
    metalness: 0.35,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff5d6,
    emissiveIntensity: 0.8,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff3b30,
    emissive: 0xff2d20,
    emissiveIntensity: 0.9,
  });

  const MAX_POOLED_CARS = 64;
  const carBodyInst = new THREE.InstancedMesh(carGeos.bodyGeo, carBodyMat, MAX_POOLED_CARS);
  const carGlassInst = new THREE.InstancedMesh(carGeos.glassGeo, carGlassMat, MAX_POOLED_CARS);
  const wheelInst = new THREE.InstancedMesh(carGeos.wheelGeo, wheelMat, MAX_POOLED_CARS * 4);
  const headGeo = new THREE.BoxGeometry(1.25, 0.16, 0.12);
  const tailGeo = new THREE.BoxGeometry(1.25, 0.14, 0.12);
  const headInst = new THREE.InstancedMesh(headGeo, headMat, MAX_POOLED_CARS);
  const tailInst = new THREE.InstancedMesh(tailGeo, tailMat, MAX_POOLED_CARS);

  carBodyInst.castShadow = !isSoftwareGl;
  for (const inst of [carBodyInst, carGlassInst, wheelInst, headInst, tailInst]) {
    inst.frustumCulled = false;
  }

  for (let i = 0; i < MAX_POOLED_CARS; i++) {
    carBodyInst.setColorAt(i, cars[i % cars.length].color);
  }
  if (carBodyInst.instanceColor) carBodyInst.instanceColor.needsUpdate = true;

  root.add(carBodyInst, carGlassInst, wheelInst, headInst, tailInst);
  disposables.push(carBodyMat, carGlassMat, wheelMat, headMat, tailMat, headGeo, tailGeo);

  // 10. Overhead Civil Aerial Fleet Scaled for Broad Metropolitan Airspace
  const flyovers: CityFlyover[] = [];
  const contrailMat = new THREE.LineBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.45,
  });
  disposables.push(contrailMat);

  const makePreallocatedContrail = () => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(42 * 3), 3));
    geo.setDrawRange(0, 0);
    const line = new THREE.Line(geo, contrailMat);
    line.frustumCulled = false;
    disposables.push(geo);
    return line;
  };

  const airlinerCount = city.skylineTier === 'highrise' ? 3 : city.skylineTier === 'midrise' ? 2 : 1;
  for (let i = 0; i < airlinerCount; i++) {
    const plane = createCommercialAirliner(1.85);
    const trail = makePreallocatedContrail();
    root.add(plane, trail);
    flyovers.push({
      id: `airliner_${i}`,
      kind: 'airliner',
      label: `Vuelo Comercial TV-${204 + i * 18}`,
      mesh: plane,
      centerX: (i - 0.5) * 140,
      centerZ: (i % 2 === 0 ? 1 : -1) * 95,
      radius: 260 + i * 75,
      altitude: 165 + i * 28,
      angle: i * 2.1,
      speed: 0.13 + i * 0.025,
      trail,
      trailPts: [],
      worldPos: new THREE.Vector3(),
    });
  }

  const jetCount = city.skylineTier === 'highrise' ? 2 : 1;
  for (let j = 0; j < jetCount; j++) {
    const jet = createExecutiveJet(1.65);
    const jetTrail = makePreallocatedContrail();
    root.add(jet, jetTrail);
    flyovers.push({
      id: `jet_exec_${j + 1}`,
      kind: 'jet',
      label: `Jet Regional Express EJ-${7 + j * 2}`,
      mesh: jet,
      centerX: j === 0 ? 60 : -80,
      centerZ: j === 0 ? -75 : 85,
      radius: 310 + j * 65,
      altitude: 195 + j * 24,
      angle: 1.1 + j * 2.8,
      speed: 0.21 + j * 0.03,
      trail: jetTrail,
      trailPts: [],
      worldPos: new THREE.Vector3(),
    });
  }

  const heliCount = city.skylineTier === 'historic' && !city.hasCoastline ? 1 : 2;
  for (let h = 0; h < heliCount; h++) {
    const heli = createRescueHelicopter(1.55);
    root.add(heli.group);
    flyovers.push({
      id: `heli_rescue_${h}`,
      kind: 'helicopter',
      label:
        h === 0
          ? 'Helicóptero Rescate Alfa'
          : city.hasCoastline
            ? 'Helicóptero Guardia Costera'
            : 'Helicóptero Tráfico Urbano',
      mesh: heli.group,
      heliRig: heli,
      centerX: h === 0 ? -110 : 125,
      centerZ: h === 0 ? -75 : 110,
      radius: 135 + h * 45,
      altitude: city.skylineTier === 'highrise' ? 115 + h * 18 : 68 + h * 15,
      angle: h * 3.1,
      speed: 0.17 + h * 0.04,
      trailPts: [],
      worldPos: new THREE.Vector3(),
    });
  }

  let trainProgress = -420;

  return {
    root,
    colliders,
    footprints: allFootprints,
    sidewalkBlocks: sidewalkTransforms,
    aerialFleet: flyovers.map((f) => ({ id: f.id, kind: f.kind, label: f.label, pos: f.worldPos })),
    shipCounts: { cargo: cargoShipCount, cruise: cruiseShipCount },
    setMapStyle: (style: MapStyleMode) => {
      if (style === 'OSM_STREETS') {
        terrainMat.color.setHex(0xcbd5e1);
        roadMat.color.setHex(0x64748b);
        topoGrid.visible = true;
      } else if (style === 'TOPO_NIGHT') {
        terrainMat.color.setHex(0x16222c);
        roadMat.color.setHex(0x2d4356);
        topoGrid.visible = true;
      } else {
        terrainMat.color.setHex(city.palette.ground);
        roadMat.color.setHex(0x9aa4b2);
        topoGrid.visible = false;
      }
    },
    update: (
      dt,
      elapsed,
      nightFactor,
      weather,
      windStrength,
      focusPos = _defaultFocus,
      cullCtx,
      weatherLightBoost = 0,
      smoothSwell,
      envSkyColor,
      sunWorldDir,
      sunLightColor,
      boatPos,
      boatActive = false,
      boatForward = _defaultBoatFwd,
      boatSpeed = 0,
      precipitationLevel,
      waterTessellationTier
    ) => {
      const absDt = Math.abs(dt);
      let visibleElements = 0;
      let totalLatentElements = 0;

      // 1. Strict Frustum + Skyline Occlusion + Cesium SSE + LodStreamingController Preload / Step-Down
      const distScale = cullCtx ? cullCtx.distanceScale : 1.0;
      const preloadF = cullCtx ? cullCtx.preloadFactor : 0.0;
      const stepDownF = cullCtx ? cullCtx.stepDownFactor : 0.0;
      const horizonScale = cullCtx ? cullCtx.horizonDistanceScale : 1.0;
      const distantLodBias = cullCtx ? cullCtx.distantLodBias : 1.0;
      const baseHighDist = 300 * distScale * (1.0 - stepDownF * 0.24);
      const baseMidDist = 620 * distScale * (1.0 - stepDownF * 0.20);
      const fwdX = cullCtx ? cullCtx.cameraForward.x : 0;
      const fwdZ = cullCtx ? cullCtx.cameraForward.z : 1;
      const fwdLen = Math.hypot(fwdX, fwdZ) || 1;
      const nFwdX = fwdX / fwdLen;
      const nFwdZ = fwdZ / fwdLen;

      for (let i = 0; i < buildingChunks.length; i++) {
        const ch = buildingChunks[i];
        totalLatentElements += ch.count;
        const inView =
          !cullCtx ||
          cullCtx.isBoxVisible(ch.minX, 0, ch.minZ, ch.maxX, ch.maxH, ch.maxZ, true, 980 * horizonScale);
        if (!inView) {
          ch.highGroup.visible = false;
          ch.midGroup.visible = false;
          ch.lowProxyInst.visible = false;
          continue;
        }
        visibleElements += ch.count;
        const cdx = ch.centerX - focusPos.x;
        const cdz = ch.centerZ - focusPos.z;
        const dist = Math.hypot(cdx, cdz);
        const aheadDot = dist > 1 ? (cdx * nFwdX + cdz * nFwdZ) / dist : 1;
        const aheadPreload = preloadF > 0.05 && aheadDot > 0.25 ? preloadF * Math.min(1, aheadDot) : 0;

        const highDistLimit = baseHighDist * (1.0 + aheadPreload * 0.28);
        const midDistLimit = baseMidDist * (1.0 + aheadPreload * 0.32);
        const sseHigh = (cullCtx ? cullCtx.sseBudgetPx : 16) * distantLodBias * (1.0 - aheadPreload * 0.16);
        const sseMid = sseHigh * 0.44;
        const sse = cullCtx ? cullCtx.computeScreenSpaceErrorPx(28, dist) : 32;
        if (dist <= highDistLimit && sse >= sseHigh) {
          ch.highGroup.visible = true;
          ch.midGroup.visible = true;
          ch.lowProxyInst.visible = false;
        } else if (dist <= midDistLimit && sse >= sseMid) {
          ch.highGroup.visible = false;
          ch.midGroup.visible = true;
          ch.lowProxyInst.visible = false;
        } else {
          ch.highGroup.visible = false;
          ch.midGroup.visible = false;
          ch.lowProxyInst.visible = true;
        }
      }

      // 2. Frustum Culling for Outer Periphery Horizon Tiles & Tree Quadrants
      const horizonMaxDist = 1450 * horizonScale;
      for (let q = 0; q < lod2Quadrants.length; q++) {
        const lq = lod2Quadrants[q];
        totalLatentElements += lq.count;
        const vis =
          !cullCtx || cullCtx.isBoxVisible(lq.minX, 0, lq.minZ, lq.maxX, lq.maxH, lq.maxZ, false, horizonMaxDist);
        lq.inst.visible = vis;
        if (vis) visibleElements += lq.count;
      }
      const treeMaxDist = 560 * (1.0 - stepDownF * 0.22);
      for (let q = 0; q < treeQuadrants.length; q++) {
        const tq = treeQuadrants[q];
        totalLatentElements += tq.count;
        const vis = !cullCtx || cullCtx.isBoxVisible(tq.minX, 0, tq.minZ, tq.maxX, 9, tq.maxZ, true, treeMaxDist);
        tq.trunkInst.visible = vis;
        tq.canopyInst.visible = vis;
        if (vis) visibleElements += tq.count;
      }

      // Adaptive coastal water tessellation LOD driven by FrameTimeSmoother tier
      if (waterMeshRef && waterGeos && typeof waterTessellationTier === 'number') {
        const targetTier: 0 | 1 | 2 = isSoftwareGl ? 0 : waterTessellationTier;
        if (targetTier !== appliedWaterTier) {
          appliedWaterTier = targetTier;
          waterMeshRef.geometry = waterGeos[targetTier];
        }
      }

      // Wet asphalt & cobblestone puddle specular reflections during rain & storm (CityRegionalBrain precipitation)
      const fallbackWetness = weather === 'STORM' ? 1.0 : weather === 'RAIN' ? 0.72 : 0.0;
      const targetWetness =
        typeof precipitationLevel === 'number'
          ? Math.max(fallbackWetness * 0.65, THREE.MathUtils.clamp(precipitationLevel, 0, 1))
          : fallbackWetness;
      const wetStep = Math.min(1, absDt * (targetWetness > rainWetnessUniform.value ? 1.6 : 0.65));
      rainWetnessUniform.value = THREE.MathUtils.lerp(rainWetnessUniform.value, targetWetness, wetStep);
      wetTimeUniform.value = elapsed;
      trafficSignalPhaseUniform.value = (elapsed * 0.085) % 1.0;

      const wetNorm = rainWetnessUniform.value;
      roadMat.clearcoat = THREE.MathUtils.lerp(0.0, 0.96, wetNorm);
      sidewalkMat.clearcoat = THREE.MathUtils.lerp(0.0, 0.78, wetNorm);
      shaftMat.clearcoat = THREE.MathUtils.lerp(facadeStyle === 'modern' ? 0.58 : 0.12, 0.86, wetNorm);
      podiumMat.clearcoat = THREE.MathUtils.lerp(0.16, 0.74, wetNorm);
      roofMat.roughness = THREE.MathUtils.lerp(city.facadeStyle === 'modern' ? 0.34 : 0.76, 0.22, wetNorm);

      // Night & weather-reactive lighting intensity (storm turns on street/car lights without overexposure)
      const wxLight = THREE.MathUtils.clamp(weatherLightBoost, 0, 0.85);
      const lampAndCarFactor = Math.min(1.0, Math.max(nightFactor, wxLight));
      const windowLightFactor = Math.min(1.0, Math.max(nightFactor, wxLight * 0.62));
      lampGlowUniform.value = lampAndCarFactor;
      windowGlowUniform.value = windowLightFactor;
      waterNightUniform.value = lampAndCarFactor;

      shaftMat.emissiveIntensity = THREE.MathUtils.lerp(0.12, 1.62, windowLightFactor);
      glassTowerMat.emissiveIntensity = THREE.MathUtils.lerp(0.14, 1.75, windowLightFactor);
      lod2Mat.emissiveIntensity = THREE.MathUtils.lerp(0.1, 1.42, windowLightFactor);
      podiumMat.emissiveIntensity = THREE.MathUtils.lerp(0.45, 1.55, windowLightFactor);
      bulbMat.emissiveIntensity = THREE.MathUtils.lerp(0.1, 3.1, lampAndCarFactor);
      haloMat.opacity = THREE.MathUtils.lerp(0.0, 0.54, lampAndCarFactor);
      headMat.emissiveIntensity = THREE.MathUtils.lerp(0.45, 3.4, lampAndCarFactor);
      tailMat.emissiveIntensity = THREE.MathUtils.lerp(0.65, 2.9, lampAndCarFactor);
      beaconMat.emissiveIntensity = THREE.MathUtils.lerp(0.55, 2.1, lampAndCarFactor);

      // Pooled Streetlight Halos: acquire pooled sprites ONLY for night/storm in-frustum streetlamps
      haloPool.beginFrame();
      const showHalos = lampAndCarFactor > 0.08;
      if (showHalos) {
        for (let i = 0; i < haloSpots.length; i++) {
          const hs = haloSpots[i];
          if (Math.hypot(hs.x - focusPos.x, hs.z - focusPos.z) > 210) continue;
          if (cullCtx && !cullCtx.isPointVisible(hs.x, hs.y, hs.z, 3.5, 230, true)) continue;
          const sprite = haloPool.acquire();
          if (!sprite) break;
          sprite.position.set(hs.x, hs.y, hs.z);
        }
      }
      haloPool.endFrame();

      const swellVal =
        typeof smoothSwell === 'number'
          ? smoothSwell
          : weather === 'STORM'
            ? 1.35
            : weather === 'RAIN'
              ? 0.78
              : 0.44;
      windTimeUniform.value = elapsed;
      windStrengthUniform.value = windStrength;
      waterUniformTime.value = elapsed;
      waterUniformSwell.value = swellVal;
      if (envSkyColor) {
        waterSkyColUniform.value.copy(envSkyColor);
        roadSkyColUniform.value.copy(envSkyColor);
      }
      if (sunWorldDir) waterSunViewDirUniform.value.copy(sunWorldDir);
      if (sunLightColor) waterSunColUniform.value.copy(sunLightColor);
      if (boatPos) boatPosUniform.value.copy(boatPos);
      boatFwdUniform.value.copy(boatForward);
      boatSpeedUniform.value = boatSpeed;
      boatActiveUniform.value = boatActive ? 1.0 : 0.0;

      // Commuter train along z = -76 (state advances in memory; visual culled outside frustum)
      trainProgress += dt * (city.facadeStyle === 'modern' ? 42 : 34);
      if (trainProgress > 460) trainProgress = -460;
      if (trainProgress < -460) trainProgress = 460;
      totalLatentElements += 1;
      const trainVisible = !cullCtx || cullCtx.isPointVisible(trainProgress, 9.5, railZ, 26, 820, true);
      train.visible = trainVisible;
      if (trainVisible) {
        train.position.x = trainProgress;
        visibleElements += 1;
      }

      // Coastal vessels (state advances in memory; visual culled outside frustum)
      const vesselRollAmp = THREE.MathUtils.lerp(
        0.022,
        0.068,
        THREE.MathUtils.clamp((swellVal - 0.44) / 0.91, 0, 1)
      );
      for (let i = 0; i < vessels.length; i++) {
        const v = vessels[i];
        let vx = v.mesh.position.x;
        let vz = v.mesh.position.z;
        if (city.coastSide === 'south') {
          vx += v.dir * v.speed * dt;
          if (vx > 460) vx = -460;
          if (vx < -460) vx = 460;
        } else {
          vz += v.dir * v.speed * dt;
          if (vz > 460) vz = -460;
          if (vz < -460) vz = 460;
        }
        v.mesh.position.x = vx;
        v.mesh.position.z = vz;
        totalLatentElements += 1;
        const vis = !cullCtx || cullCtx.isPointVisible(vx, 2.5, vz, 28, 980, false);
        v.mesh.visible = vis;
        if (vis) {
          v.mesh.rotation.z = Math.sin(elapsed * 1.4 + i) * vesselRollAmp;
          visibleElements += 1;
        }
      }

      // Cars: 110 simulated traffic entities in memory -> packed dynamically into 64 GPU pool slots!
      const wheelOffsets = [
        [-0.78, 0.28, 1.12],
        [0.78, 0.28, 1.12],
        [-0.78, 0.28, -1.12],
        [0.78, 0.28, -1.12],
      ];

      let activeCarSlot = 0;
      let lightSlot = 0;
      for (let i = 0; i < 8; i++) {
        carLightPositions[i].set(9999, 0, 9999);
        carLightColors[i].set(0, 0, 0);
      }

      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        c.pos += c.dir * c.speed * dt;
        if (c.pos > 315) c.pos = -315;
        if (c.pos < -315) c.pos = 315;
        c.wheelAngle += (c.speed / 0.28) * dt;
        totalLatentElements += 1;

        if (activeCarSlot >= MAX_POOLED_CARS) continue;

        const cx = c.axis === 'x' ? c.pos : c.laneCoord;
        const cz = c.axis === 'z' ? c.pos : c.laneCoord;
        if (cullCtx && !cullCtx.isPointVisible(cx, 1.0, cz, 4.5, 420, true)) {
          continue;
        }

        const slot = activeCarSlot++;
        visibleElements += 1;
        const yaw = c.axis === 'x' ? (c.dir === 1 ? Math.PI / 2 : -Math.PI / 2) : c.dir === 1 ? 0 : Math.PI;

        _dummy.position.set(cx, 0.02, cz);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        carBodyInst.setMatrixAt(slot, _dummy.matrix);
        carBodyInst.setColorAt(slot, c.color);
        carGlassInst.setMatrixAt(slot, _dummy.matrix);

        const sinY = Math.sin(yaw);
        const cosY = Math.cos(yaw);

        // Feed closest visible cars into wet asphalt real-time puddle light uniforms (zero allocation)
        if (lightSlot < 8 && Math.hypot(cx - focusPos.x, cz - focusPos.z) < 135) {
          const isHead = lightSlot % 2 === 0;
          const off = isHead ? 2.1 : -2.1;
          carLightPositions[lightSlot].set(cx + sinY * off, 0.45, cz + cosY * off);
          if (isHead) {
            carLightColors[lightSlot].set(1.0, 0.94, 0.78);
          } else {
            carLightColors[lightSlot].set(1.0, 0.16, 0.12);
          }
          lightSlot += 1;
        }

        for (let w = 0; w < 4; w++) {
          const [lx, ly, lz] = wheelOffsets[w];
          _wheelDummy.position.set(
            cx + lx * cosY + lz * sinY,
            ly,
            cz - lx * sinY + lz * cosY
          );
          _wheelDummy.rotation.set(c.wheelAngle, yaw, 0, 'YXZ');
          _wheelDummy.updateMatrix();
          wheelInst.setMatrixAt(slot * 4 + w, _wheelDummy.matrix);
        }

        _headDummy.position.set(cx + sinY * 1.88, 0.44, cz + cosY * 1.88);
        _headDummy.rotation.set(0, yaw, 0);
        _headDummy.updateMatrix();
        headInst.setMatrixAt(slot, _headDummy.matrix);

        _tailDummy.position.set(cx - sinY * 1.88, 0.48, cz - cosY * 1.88);
        _tailDummy.rotation.set(0, yaw, 0);
        _tailDummy.updateMatrix();
        tailInst.setMatrixAt(slot, _tailDummy.matrix);
      }

      carBodyInst.count = activeCarSlot;
      carGlassInst.count = activeCarSlot;
      wheelInst.count = activeCarSlot * 4;
      headInst.count = activeCarSlot;
      tailInst.count = activeCarSlot;

      if (activeCarSlot > 0) {
        carBodyInst.instanceMatrix.needsUpdate = true;
        if (carBodyInst.instanceColor) carBodyInst.instanceColor.needsUpdate = true;
        carGlassInst.instanceMatrix.needsUpdate = true;
        wheelInst.instanceMatrix.needsUpdate = true;
        headInst.instanceMatrix.needsUpdate = true;
        tailInst.instanceMatrix.needsUpdate = true;
      }
      cullCtx?.recordVehiclePool(activeCarSlot, MAX_POOLED_CARS);

      // Overhead Fleet (state advances in memory; GPU meshes & contrails culled outside frustum)
      for (let i = 0; i < flyovers.length; i++) {
        const f = flyovers[i];
        f.angle += f.speed * dt;
        const x = f.centerX + Math.cos(f.angle) * f.radius;
        const z = f.centerZ + Math.sin(f.angle) * f.radius;
        f.worldPos.set(x, f.altitude, z);
        if (f.trail) {
          f.trailPts.push(new THREE.Vector3(x, f.altitude, z));
          if (f.trailPts.length > 42) f.trailPts.shift();
        }
        totalLatentElements += 1;

        const vis = !cullCtx || cullCtx.isPointVisible(x, f.altitude, z, 28, 980, false);
        f.mesh.visible = vis;
        if (f.trail) f.trail.visible = vis;
        if (!vis) continue;

        visibleElements += 1;
        const nx = f.centerX + Math.cos(f.angle + 0.05) * f.radius;
        const nz = f.centerZ + Math.sin(f.angle + 0.05) * f.radius;
        f.mesh.position.copy(f.worldPos);
        f.mesh.lookAt(nx, f.altitude, nz);

        if (f.heliRig) {
          f.mesh.rotateX(0.08);
          f.heliRig.mainRotor.rotation.y += dt * 26;
          f.heliRig.tailRotor.rotation.x += dt * 38;
        } else {
          f.mesh.rotateZ(-0.22);
        }

        if (f.trail) {
          const posAttr = f.trail.geometry.getAttribute('position') as THREE.BufferAttribute;
          for (let pIdx = 0; pIdx < f.trailPts.length; pIdx++) {
            const pt = f.trailPts[pIdx];
            posAttr.setXYZ(pIdx, pt.x, pt.y, pt.z);
          }
          posAttr.needsUpdate = true;
          f.trail.geometry.setDrawRange(0, f.trailPts.length);
        }
      }

      cullCtx?.recordElements(visibleElements, totalLatentElements);
    },
    dispose: () => {
      for (let i = 0; i < disposables.length; i++) {
        disposables[i].dispose();
      }
    },
  };
}
