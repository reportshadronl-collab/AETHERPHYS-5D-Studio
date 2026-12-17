import * as THREE from 'three';
import { CITY_COASTLINE_OFFSET } from './CityWorldBuilder';
import { createCommuterTrain } from './ProceduralModels';
import type { ViewCullingContext } from './RenderCullingAndPool';
import type {
  AirQualityLevel,
  AirQualityMetrics,
  CityDefinition,
  DirectionsRouteState,
  NeighborhoodZone,
  PublicViewpoint3D,
  RouteWaypoint,
  WorldLayersConfig,
} from './types';

export const AIR_QUALITY_PRESETS: Record<AirQualityLevel, AirQualityMetrics> = {
  GOOD: {
    level: 'GOOD',
    aqi: 18,
    pm25: 4.2,
    visibilityKm: 28,
    label: 'Aire Puro',
  },
  MODERATE: {
    level: 'MODERATE',
    aqi: 64,
    pm25: 18.6,
    visibilityKm: 14,
    label: 'Bruma Urbana',
  },
  HAZY: {
    level: 'HAZY',
    aqi: 124,
    pm25: 42.5,
    visibilityKm: 6.5,
    label: 'Calima / Densa',
  },
};

function getCityWaypoints(city: CityDefinition): RouteWaypoint[] {
  const coastWaypoint: RouteWaypoint =
    city.coastSide === 'south'
      ? { id: 'waterfront', label: 'Malecón / Puerto', x: 0, z: CITY_COASTLINE_OFFSET - 14 }
      : city.coastSide === 'east'
        ? { id: 'waterfront', label: 'Bahía y Puerto', x: CITY_COASTLINE_OFFSET - 14, z: 0 }
        : city.coastSide === 'west'
          ? { id: 'waterfront', label: 'Muelle del Río', x: -(CITY_COASTLINE_OFFSET - 14), z: 0 }
          : { id: 'waterfront', label: 'Estanque del Parque', x: 38, z: -114 };

  const damCoord =
    city.coastSide === 'east'
      ? { x: -315, z: 228 }
      : city.coastSide === 'west' || city.coastSide === 'south'
        ? { x: 315, z: -228 }
        : { x: -315, z: -228 };

  return [
    { id: 'plaza', label: 'Plaza Cívica', x: 0, z: 0 },
    { id: 'station', label: 'Estación Central', x: 0, z: -76 },
    { id: 'market', label: 'Distrito Comercial', x: 76, z: 76 },
    coastWaypoint,
    { id: 'dam', label: 'Presa y Reserva', x: damCoord.x, z: damCoord.z },
    { id: 'datacenter', label: 'Campus de Datos', x: 114, z: -114 },
  ];
}

function getCityNeighborhoods(city: CityDefinition): NeighborhoodZone[] {
  const [c, e, n, s, w] = city.districtNames;
  return [
    { id: 'nb_core', name: c, vibe: 'Centro cívico y rascacielos', centerX: 0, centerZ: 0, radius: 110, colorHex: 0x38bdf8 },
    { id: 'nb_east', name: e, vibe: 'Bulevares y parques urbanos', centerX: 190, centerZ: -76, radius: 185, colorHex: 0x34d399 },
    { id: 'nb_north', name: n, vibe: 'Eje ferroviario y estaciones', centerX: 0, centerZ: -210, radius: 180, colorHex: 0xfbbf24 },
    { id: 'nb_south', name: s, vibe: 'Avenidas amplias y terrazas', centerX: 40, centerZ: 190, radius: 185, colorHex: 0xfb7185 },
    { id: 'nb_west', name: w, vibe: 'Embalse, bosque y reserva', centerX: -260, centerZ: -140, radius: 220, colorHex: 0xa78bfa },
  ];
}

function getCityViewpoints(city: CityDefinition): PublicViewpoint3D[] {
  const coastVp: PublicViewpoint3D =
    city.coastSide === 'south'
      ? {
          id: 'vp_coast',
          name: 'Mirador del Malecón',
          district: 'Frente Marítimo',
          x: 34,
          y: 11.5,
          z: CITY_COASTLINE_OFFSET - 14,
          lookAtX: 0,
          lookAtY: 2,
          lookAtZ: CITY_COASTLINE_OFFSET + 140,
          description: 'Vista panorámica hacia barcos mercantes, olas y paso de ballenas.',
        }
      : city.coastSide === 'east'
        ? {
            id: 'vp_coast',
            name: 'Mirador de la Bahía',
            district: 'Frente Marítimo',
            x: CITY_COASTLINE_OFFSET - 14,
            y: 12.5,
            z: 34,
            lookAtX: CITY_COASTLINE_OFFSET + 140,
            lookAtY: 2.5,
            lookAtZ: 0,
            description: 'Cámara costera sobre el puerto, tráfico marítimo y fauna marina.',
          }
        : city.coastSide === 'west'
          ? {
              id: 'vp_coast',
              name: 'Mirador del Puente Colgante',
              district: 'West Side',
              x: -(CITY_COASTLINE_OFFSET - 14),
              y: 15.0,
              z: -95,
              lookAtX: -375,
              lookAtY: 24,
              lookAtZ: -152,
              description: 'Panorámica del puente colgante y la navegación fluvial.',
            }
          : {
              id: 'vp_coast',
              name: 'Mirador del Estanque',
              district: 'Parque del Retiro',
              x: 12,
              y: 10.5,
              z: -94,
              lookAtX: 38,
              lookAtY: 2.0,
              lookAtZ: -114,
              description: 'Vista serena sobre el estanque, arboledas y fauna del parque.',
            };

  const damVp =
    city.coastSide === 'east'
      ? { x: -292, y: 18.0, z: 204, lx: -330, ly: 6.5, lz: 228 }
      : city.coastSide === 'west' || city.coastSide === 'south'
        ? { x: 292, y: 18.0, z: -204, lx: 330, ly: 6.5, lz: -228 }
        : { x: -292, y: 18.0, z: -204, lx: -330, ly: 6.5, lz: -228 };

  return [
    {
      id: 'vp_plaza',
      name: 'Cámara Plaza Cívica',
      district: 'Centro',
      x: -22,
      y: 10.5,
      z: 22,
      lookAtX: 0,
      lookAtY: 4.5,
      lookAtZ: -8,
      description: 'Cobertura elevada de la rotonda central, cafés y peatones.',
    },
    {
      id: 'vp_transit',
      name: 'Mirador Estación Ferroviaria',
      district: 'Corredor Norte',
      x: 42,
      y: 13.5,
      z: -52,
      lookAtX: 0,
      lookAtY: 8.2,
      lookAtZ: -76,
      description: 'Seguimiento del tren de cercanías y tráfico de la avenida.',
    },
    {
      id: 'vp_avenue',
      name: 'Cruce Bulevar Comercial',
      district: 'Distrito Comercial',
      x: 64,
      y: 11.2,
      z: 64,
      lookAtX: 76,
      lookAtY: 4.0,
      lookAtZ: 76,
      description: 'Cruce con semáforos activos, toldos y bicicletas públicas.',
    },
    coastVp,
    {
      id: 'vp_dam',
      name: 'Torre de Observación Presa',
      district: 'Sierra / Reserva',
      x: damVp.x,
      y: damVp.y,
      z: damVp.z,
      lookAtX: damVp.lx,
      lookAtY: damVp.ly,
      lookAtZ: damVp.lz,
      description: 'Vigilancia hidrológica del aliviadero y recarga de hidroaviones.',
    },
  ];
}

export class CityMobilityAndViewpoints {
  public readonly root = new THREE.Group();
  private transitGroup = new THREE.Group();
  private routeGroup = new THREE.Group();
  private viewpointsGroup = new THREE.Group();
  private datacenterGroup = new THREE.Group();
  private airHazePoints!: THREE.Points;

  private disposables: Array<{ dispose: () => void }> = [];

  // Multi-type animated trains
  private urbanTram!: THREE.Group;
  private urbanCurve!: THREE.CatmullRomCurve3;
  private urbanT = 0;

  private regionalTrain!: THREE.Group;
  private regionalPos = -320;
  private regionalMaxZ = 320;

  private highSpeedTrain!: THREE.Group;
  private highSpeedZ = 152;
  private highSpeedPos = -420;

  // A -> B Directions
  public readonly waypoints: RouteWaypoint[];
  public readonly neighborhoods: NeighborhoodZone[];
  public readonly viewpoints: PublicViewpoint3D[];

  private originId = 'plaza';
  private destinationId = 'waterfront';
  private routeCurve: THREE.CatmullRomCurve3 | null = null;
  private routeMesh: THREE.Mesh | null = null;
  private routePulseMesh!: THREE.Mesh;
  private markerA!: THREE.Group;
  private markerB!: THREE.Group;
  private routeDistanceMeters = 0;
  private routeFollowActive = false;
  private routeProgress = 0;
  private routePulsePhase = 0;

  // Viewpoints (3D Viewshed coverage + frustums + clickable masts)
  private fovCones: THREE.Mesh[] = [];
  private viewshedSectors: THREE.Mesh[] = [];
  private viewshedArcs: THREE.Mesh[] = [];
  private viewpointHitMeshes: THREE.Mesh[] = [];
  private activeViewpointId: string | null = null;

  // Air quality
  private airQualityLevel: AirQualityLevel = 'GOOD';
  private airPositions!: Float32Array;

  constructor(city: CityDefinition, isSoftwareGl: boolean) {
    this.waypoints = getCityWaypoints(city);
    this.neighborhoods = getCityNeighborhoods(city);
    this.viewpoints = getCityViewpoints(city);
    this.highSpeedZ = city.coastSide === 'south' || !city.hasCoastline ? -152 : 152;
    this.regionalMaxZ = city.coastSide === 'south' || !city.hasCoastline ? 275 : 420;

    this.root.add(this.transitGroup, this.routeGroup, this.viewpointsGroup, this.datacenterGroup);

    this.buildTransitLines(city, isSoftwareGl);
    this.buildRouteVisuals();
    this.rebuildDirectionsRoute();
    this.buildViewpoints();
    this.buildLocalDatacenter();
    this.buildAirQualityParticles();
  }

  private buildTransitLines(city: CityDefinition, isSoftwareGl: boolean): void {
    // 1. Ground-level Urban Tram / Light Rail Loop along ±76m inner boulevards
    const loopLimit = 76;
    this.urbanCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-76, 0.22, -76),
        new THREE.Vector3(76, 0.22, -76),
        new THREE.Vector3(76, 0.22, loopLimit),
        new THREE.Vector3(-76, 0.22, loopLimit),
      ],
      true,
      'catmullrom',
      0.16
    );
    const tramTrackGeo = new THREE.TubeGeometry(this.urbanCurve, 112, 0.22, 6, true);
    const tramTrackMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
    });
    this.transitGroup.add(new THREE.Mesh(tramTrackGeo, tramTrackMat));
    this.disposables.push(tramTrackGeo, tramTrackMat);

    this.urbanTram = createCommuterTrain('urban');
    this.urbanTram.scale.setScalar(0.85);
    this.transitGroup.add(this.urbanTram);

    // 2. North-South Regional Commuter Line along x = -76
    const regLen = city.coastSide === 'south' || !city.hasCoastline ? 720 : 920;
    const regCenterZ = city.coastSide === 'south' || !city.hasCoastline ? -80 : 0;
    const regTrackGeo = new THREE.BoxGeometry(2.2, 0.16, regLen);
    const regTrackMat = new THREE.MeshStandardMaterial({
      color: 0x059669,
      emissive: 0x10b981,
      emissiveIntensity: 0.45,
      roughness: 0.5,
    });
    const regTrack = new THREE.Mesh(regTrackGeo, regTrackMat);
    regTrack.position.set(-76, 0.09, regCenterZ);
    this.transitGroup.add(regTrack);
    this.disposables.push(regTrackGeo, regTrackMat);

    this.regionalTrain = createCommuterTrain('regional');
    this.regionalTrain.position.set(-76, 0.16, -320);
    this.transitGroup.add(this.regionalTrain);

    // 3. Elevated High-Speed Intercity Express Viaduct (AVE / Shinkansen)
    const hsDeckGeo = new THREE.BoxGeometry(960, 0.85, 4.4);
    const hsDeckMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.68, metalness: 0.25 });
    const hsDeck = new THREE.Mesh(hsDeckGeo, hsDeckMat);
    hsDeck.position.set(0, 11.4, this.highSpeedZ);
    hsDeck.castShadow = !isSoftwareGl;
    this.transitGroup.add(hsDeck);

    const hsTrailGeo = new THREE.BoxGeometry(960, 0.14, 0.45);
    const hsTrailMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.72 });
    const hsTrail = new THREE.Mesh(hsTrailGeo, hsTrailMat);
    hsTrail.position.set(0, 11.86, this.highSpeedZ);
    this.transitGroup.add(hsTrail);

    const hsPillarGeo = new THREE.CylinderGeometry(0.65, 0.85, 11.4, 10);
    for (let px = -418; px <= 418; px += 76) {
      const pil = new THREE.Mesh(hsPillarGeo, hsDeckMat);
      pil.position.set(px, 5.7, this.highSpeedZ);
      this.transitGroup.add(pil);
    }

    const hallGeo = new THREE.CylinderGeometry(4.8, 4.8, 24, 14, 1, true, 0, Math.PI);
    hallGeo.rotateZ(Math.PI / 2);
    const hallMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.35,
      roughness: 0.12,
      side: THREE.DoubleSide,
    });
    const hall = new THREE.Mesh(hallGeo, hallMat);
    hall.position.set(0, 11.85, this.highSpeedZ);
    this.transitGroup.add(hall);

    this.highSpeedTrain = createCommuterTrain('high_speed');
    this.highSpeedTrain.rotation.y = Math.PI / 2;
    this.highSpeedTrain.position.set(-420, 11.88, this.highSpeedZ);
    this.transitGroup.add(this.highSpeedTrain);

    this.disposables.push(hsDeckGeo, hsDeckMat, hsTrailGeo, hsTrailMat, hsPillarGeo, hallGeo, hallMat);
  }

  private buildRouteVisuals(): void {
    const pulseGeo = new THREE.SphereGeometry(1.1, 12, 12);
    const pulseMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
    this.routePulseMesh = new THREE.Mesh(pulseGeo, pulseMat);
    this.routeGroup.add(this.routePulseMesh);
    this.disposables.push(pulseGeo, pulseMat);

    const makeEndpoint = (color: number): THREE.Group => {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.8, 2.5, 24).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
      );
      ring.position.y = 0.25;
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.28, 16, 8),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.65 })
      );
      beam.position.y = 8.2;
      g.add(ring, beam);
      return g;
    };

    this.markerA = makeEndpoint(0x38bdf8);
    this.markerB = makeEndpoint(0x10b981);
    this.routeGroup.add(this.markerA, this.markerB);
  }

  private rebuildDirectionsRoute(): void {
    if (this.routeMesh) {
      this.routeGroup.remove(this.routeMesh);
      this.routeMesh.geometry.dispose();
      (this.routeMesh.material as THREE.Material).dispose();
      this.routeMesh = null;
    }

    const orig = this.waypoints.find((w) => w.id === this.originId) ?? this.waypoints[0];
    const dest = this.waypoints.find((w) => w.id === this.destinationId) ?? this.waypoints[1];
    if (!orig || !dest || orig.id === dest.id) {
      this.routeCurve = null;
      this.routeDistanceMeters = 0;
      this.markerA.visible = false;
      this.markerB.visible = false;
      this.routePulseMesh.visible = false;
      return;
    }

    const dx = dest.x - orig.x;
    const dz = dest.z - orig.z;
    let pts: THREE.Vector3[];
    if (Math.abs(dx) < 2.0 || Math.abs(dz) < 2.0) {
      const len = Math.max(1, Math.hypot(dx, dz));
      const perpX = (-dz / len) * 2.4;
      const perpZ = (dx / len) * 2.4;
      pts = [
        new THREE.Vector3(orig.x, 0.65, orig.z),
        new THREE.Vector3(orig.x + dx * 0.33 + perpX, 0.65, orig.z + dz * 0.33 + perpZ),
        new THREE.Vector3(orig.x + dx * 0.66 + perpX, 0.65, orig.z + dz * 0.66 + perpZ),
        new THREE.Vector3(dest.x, 0.65, dest.z),
      ];
    } else {
      const midX = orig.x;
      const midZ = dest.z;
      pts = [
        new THREE.Vector3(orig.x, 0.65, orig.z),
        new THREE.Vector3((orig.x + midX) * 0.5, 0.65, (orig.z + midZ) * 0.5),
        new THREE.Vector3(midX, 0.65, midZ),
        new THREE.Vector3((midX + dest.x) * 0.5, 0.65, (midZ + dest.z) * 0.5),
        new THREE.Vector3(dest.x, 0.65, dest.z),
      ];
    }
    this.routeCurve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.25);

    const geo = new THREE.TubeGeometry(this.routeCurve, 72, 0.42, 8, false);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.85,
    });
    this.routeMesh = new THREE.Mesh(geo, mat);
    this.routeGroup.add(this.routeMesh);

    this.markerA.position.set(orig.x, 0, orig.z);
    this.markerB.position.set(dest.x, 0, dest.z);
    this.markerA.visible = true;
    this.markerB.visible = true;
    this.routePulseMesh.visible = true;

    // 1:1 true metric route distance
    this.routeDistanceMeters = Math.round(this.routeCurve.getLength());
    this.routeProgress = 0;
  }

  public setRouteEndpoints(originId: string, destinationId: string): void {
    this.originId = originId;
    this.destinationId = destinationId;
    this.routeFollowActive = false;
    this.rebuildDirectionsRoute();
  }

  public setRouteFollow(active: boolean): void {
    if (!this.routeCurve) return;
    this.routeFollowActive = active;
    if (active) {
      this.routeProgress = 0;
    }
  }

  public getDirectionsState(): DirectionsRouteState {
    return {
      active: Boolean(this.routeCurve),
      originId: this.originId,
      destinationId: this.destinationId,
      followActive: this.routeFollowActive,
      progressPct: Math.round(this.routeProgress * 100),
      distanceMeters: this.routeDistanceMeters,
      estimatedMinutes: Math.max(1, Math.round(this.routeDistanceMeters / 85)),
      waypoints: this.waypoints,
    };
  }

  public sampleRouteFollowFrame(dt: number, outCamPos: THREE.Vector3, outLookAt: THREE.Vector3): boolean {
    if (!this.routeFollowActive || !this.routeCurve) return false;
    this.routeProgress += dt * 0.065;
    if (this.routeProgress >= 1) {
      this.routeProgress = 1;
      this.routeFollowActive = false;
      return false;
    }

    const u = THREE.MathUtils.clamp(this.routeProgress, 0, 0.99);
    const uAhead = THREE.MathUtils.clamp(u + 0.06, 0, 1);
    const pt = this.routeCurve.getPointAt(u);
    const ahead = this.routeCurve.getPointAt(uAhead);
    const dir = ahead.clone().sub(pt);
    if (dir.lengthSq() < 0.0001) dir.set(0, 0, 1);
    else dir.normalize();

    outCamPos.set(pt.x - dir.x * 16, 9.5, pt.z - dir.z * 16);
    outLookAt.set(ahead.x, 3.0, ahead.z);
    return true;
  }

  private buildViewpoints(): void {
    const mastMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.3 });
    const housingMat = new THREE.MeshPhysicalMaterial({ color: 0xf1f5f9, roughness: 0.25, clearcoat: 0.8 });
    const lensMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.6,
    });
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const sectorMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const arcMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const rayMat = new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitGeo = new THREE.SphereGeometry(4.2, 8, 8);

    const sectorRadius = 56;
    const sectorSpan = 0.92;
    const sectorGeo = new THREE.CircleGeometry(sectorRadius, 28, -sectorSpan / 2, sectorSpan);
    sectorGeo.rotateX(-Math.PI / 2);
    const arcGeo = new THREE.RingGeometry(sectorRadius - 0.9, sectorRadius, 28, 1, -sectorSpan / 2, sectorSpan);
    arcGeo.rotateX(-Math.PI / 2);

    this.disposables.push(mastMat, housingMat, lensMat, coneMat, sectorMat, arcMat, rayMat, hitMat, hitGeo, sectorGeo, arcGeo);

    for (const vp of this.viewpoints) {
      const g = new THREE.Group();
      const mastH = Math.max(2, vp.y - 0.17);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, mastH, 8), mastMat);
      pole.position.set(vp.x, mastH * 0.5 + 0.17, vp.z);
      g.add(pole);

      const bearing = Math.atan2(vp.lookAtX - vp.x, vp.lookAtZ - vp.z);
      const sectorGroup = new THREE.Group();
      sectorGroup.position.set(vp.x, 0.24, vp.z);
      sectorGroup.rotation.y = bearing - Math.PI / 2;

      const sectorMesh = new THREE.Mesh(sectorGeo, sectorMat.clone());
      const arcMesh = new THREE.Mesh(arcGeo, arcMat.clone());
      arcMesh.position.y = 0.02;
      sectorGroup.add(sectorMesh, arcMesh);
      g.add(sectorGroup);
      this.viewshedSectors.push(sectorMesh);
      this.viewshedArcs.push(arcMesh);
      this.disposables.push(sectorMesh.material as THREE.Material, arcMesh.material as THREE.Material);

      const leftYaw = bearing - sectorSpan * 0.5;
      const rightYaw = bearing + sectorSpan * 0.5;
      const rayGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(vp.x, vp.y, vp.z),
        new THREE.Vector3(vp.x + Math.sin(leftYaw) * sectorRadius, 0.25, vp.z + Math.cos(leftYaw) * sectorRadius),
        new THREE.Vector3(vp.x, vp.y, vp.z),
        new THREE.Vector3(vp.x + Math.sin(rightYaw) * sectorRadius, 0.25, vp.z + Math.cos(rightYaw) * sectorRadius),
      ]);
      const rayLines = new THREE.LineSegments(rayGeo, rayMat);
      g.add(rayLines);
      this.disposables.push(rayGeo);

      const head = new THREE.Group();
      head.position.set(vp.x, vp.y, vp.z);
      head.lookAt(vp.lookAtX, vp.lookAtY, vp.lookAtZ);

      const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.9), housingMat);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.3, 10).rotateX(Math.PI / 2), lensMat);
      lens.position.z = 0.52;

      const fovConeGeo = new THREE.ConeGeometry(10.5, 36, 16, 1, true);
      fovConeGeo.rotateX(-Math.PI / 2);
      fovConeGeo.translate(0, 0, 18.6);
      const fovCone = new THREE.Mesh(fovConeGeo, coneMat.clone());
      this.fovCones.push(fovCone);
      this.disposables.push(fovConeGeo, fovCone.material as THREE.Material);

      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.userData.viewpointId = vp.id;
      this.viewpointHitMeshes.push(hitMesh);

      head.add(camBody, lens, fovCone, hitMesh);
      g.add(head);
      this.viewpointsGroup.add(g);
    }
  }

  private buildLocalDatacenter(): void {
    const cx = 114;
    const cz = -114;
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.72 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.5,
    });
    const solarMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f294a,
      roughness: 0.18,
      metalness: 0.65,
      clearcoat: 0.9,
    });

    const hall = new THREE.Mesh(new THREE.BoxGeometry(34, 9.5, 24), baseMat);
    hall.position.set(cx, 4.9, cz);
    this.datacenterGroup.add(hall);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(34.4, 0.5, 24.4), glowMat);
    stripe.position.set(cx, 8.2, cz);
    this.datacenterGroup.add(stripe);

    for (let i = -1; i <= 1; i++) {
      const chiller = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.8, 2.8, 12), baseMat);
      chiller.position.set(cx + i * 8.5, 11.0, cz - 5.5);
      const solar = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.2, 8.0), solarMat);
      solar.position.set(cx + i * 8.5, 10.0, cz + 5.0);
      solar.rotation.x = 0.25;
      this.datacenterGroup.add(chiller, solar);
    }

    this.disposables.push(baseMat, glowMat, solarMat, hall.geometry, stripe.geometry);
  }

  private buildAirQualityParticles(): void {
    const count = 480;
    this.airPositions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.airPositions[i * 3] = (Math.random() - 0.5) * 620;
      this.airPositions[i * 3 + 1] = 1.0 + Math.random() * 68;
      this.airPositions[i * 3 + 2] = (Math.random() - 0.5) * 620;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.airPositions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xe2e8f0,
      size: 0.55,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
    });
    this.airHazePoints = new THREE.Points(geo, mat);
    this.root.add(this.airHazePoints);
    this.disposables.push(geo, mat);
  }

  public setAirQuality(level: AirQualityLevel): void {
    this.airQualityLevel = level;
  }

  public getAirQualityMetrics(): AirQualityMetrics {
    return AIR_QUALITY_PRESETS[this.airQualityLevel];
  }

  public setActiveViewpoint(id: string | null): void {
    this.activeViewpointId = id;
  }

  public getActiveViewpointId(): string | null {
    return this.activeViewpointId;
  }

  public getNearestViewpoint(pos: THREE.Vector3, maxDist = 42): PublicViewpoint3D | null {
    let best: PublicViewpoint3D | null = null;
    let bestD = maxDist;
    for (let i = 0; i < this.viewpoints.length; i++) {
      const vp = this.viewpoints[i];
      const d = Math.hypot(pos.x - vp.x, pos.z - vp.z);
      if (d < bestD) {
        bestD = d;
        best = vp;
      }
    }
    return best;
  }

  public pickViewpoint(raycaster: THREE.Raycaster): string | null {
    if (!this.viewpointsGroup.visible || this.viewpointHitMeshes.length === 0) return null;
    const hits = raycaster.intersectObjects(this.viewpointHitMeshes, false);
    if (hits.length > 0) {
      return (hits[0].object.userData.viewpointId as string | undefined) ?? null;
    }
    return null;
  }

  public getNeighborhoodAt(pos: THREE.Vector3): NeighborhoodZone {
    let best = this.neighborhoods[0];
    let bestDist = Infinity;
    for (let i = 0; i < this.neighborhoods.length; i++) {
      const nb = this.neighborhoods[i];
      const d = Math.hypot(pos.x - nb.centerX, pos.z - nb.centerZ);
      if (d < bestDist) {
        bestDist = d;
        best = nb;
      }
    }
    return best;
  }

  public applyLayers(layers: WorldLayersConfig): void {
    this.viewpointsGroup.visible = layers.viewpoints;
    this.datacenterGroup.visible = layers.datacenters;
  }

  public update(dt: number, elapsed: number, windStrength: number, cullCtx?: ViewCullingContext): void {
    const safeDt = Number.isFinite(dt) ? dt : 0;
    const wrap01 = (v: number): number => {
      if (!Number.isFinite(v)) return 0;
      const w = ((v % 1) + 1) % 1;
      return THREE.MathUtils.clamp(w, 0, 0.9999);
    };

    let visibleElements = 0;
    let totalLatentElements = 0;

    // 1. Urban Tram loop (always advance in memory; cull GPU mesh when outside frustum)
    this.urbanT = wrap01(this.urbanT + safeDt * 0.024);
    const tramPos = this.urbanCurve.getPointAt(this.urbanT);
    totalLatentElements += 1;
    const tramVis = !cullCtx || cullCtx.isPointVisible(tramPos.x, tramPos.y + 1.5, tramPos.z, 18, 720, true);
    this.urbanTram.visible = tramVis;
    if (tramVis) {
      const tramLook = this.urbanCurve.getPointAt(wrap01(this.urbanT + 0.015));
      this.urbanTram.position.copy(tramPos);
      this.urbanTram.lookAt(tramLook);
      visibleElements += 1;
    }

    // 2. Regional Commuter Train along x = -76
    this.regionalPos += safeDt * 28;
    if (this.regionalPos > this.regionalMaxZ) this.regionalPos = -420;
    if (this.regionalPos < -420) this.regionalPos = this.regionalMaxZ;
    totalLatentElements += 1;
    const regVis = !cullCtx || cullCtx.isPointVisible(-76, 1.5, this.regionalPos, 24, 780, true);
    this.regionalTrain.visible = regVis;
    if (regVis) {
      this.regionalTrain.position.set(-76, 0.16, this.regionalPos);
      visibleElements += 1;
    }

    // 3. High-Speed Express Train
    this.highSpeedPos += safeDt * 72;
    if (this.highSpeedPos > 450) this.highSpeedPos = -450;
    if (this.highSpeedPos < -450) this.highSpeedPos = 450;
    totalLatentElements += 1;
    const hsVis = !cullCtx || cullCtx.isPointVisible(this.highSpeedPos, 12.2, this.highSpeedZ, 26, 860, true);
    this.highSpeedTrain.visible = hsVis;
    if (hsVis) {
      this.highSpeedTrain.position.set(this.highSpeedPos, 11.88, this.highSpeedZ);
      visibleElements += 1;
    }

    // 4. Route pulse bead
    if (this.routeCurve) {
      this.routePulsePhase = wrap01(this.routePulsePhase + safeDt * 0.25);
      const p = this.routeCurve.getPointAt(this.routePulsePhase);
      this.routePulseMesh.position.copy(p);
      this.routePulseMesh.visible = !cullCtx || cullCtx.isPointVisible(p.x, p.y, p.z, 6, 850, false);
    }

    // 5. Viewpoint FOV cone & ground Viewshed coverage shimmer (frustum-culled)
    if (this.viewpointsGroup.visible) {
      for (let i = 0; i < this.fovCones.length; i++) {
        const vp = this.viewpoints[i];
        totalLatentElements += 1;
        const vis = !cullCtx || !vp || cullCtx.isPointVisible(vp.x, vp.y, vp.z, 26, 720, true);
        if (this.fovCones[i]) this.fovCones[i].visible = vis;
        if (this.viewshedSectors[i]) this.viewshedSectors[i].visible = vis;
        if (this.viewshedArcs[i]) this.viewshedArcs[i].visible = vis;
        if (!vis) continue;

        visibleElements += 1;
        const isSelected = vp?.id === this.activeViewpointId;
        const pulse = Math.sin(elapsed * 2 + i) * 0.025;
        const mat = this.fovCones[i].material as THREE.MeshBasicMaterial;
        mat.color.setHex(isSelected ? 0x34d399 : 0x38bdf8);
        mat.opacity = isSelected ? 0.25 : 0.11 + pulse;

        if (this.viewshedSectors[i]) {
          const sMat = this.viewshedSectors[i].material as THREE.MeshBasicMaterial;
          sMat.color.setHex(isSelected ? 0x34d399 : 0x38bdf8);
          sMat.opacity = isSelected ? 0.22 : 0.09 + pulse * 0.7;
        }
        if (this.viewshedArcs[i]) {
          const aMat = this.viewshedArcs[i].material as THREE.MeshBasicMaterial;
          aMat.color.setHex(isSelected ? 0x6ee7b7 : 0x7dd3fc);
          aMat.opacity = isSelected ? 0.85 : 0.45 + pulse;
        }
      }
    }

    // 6. Air quality micro-aerosol haze drift
    const mat = this.airHazePoints.material as THREE.PointsMaterial;
    if (this.airQualityLevel === 'GOOD') {
      mat.opacity = 0.05;
      mat.color.setHex(0xe0f2fe);
      mat.size = 0.35;
    } else if (this.airQualityLevel === 'MODERATE') {
      mat.opacity = 0.2;
      mat.color.setHex(0xfef3c7);
      mat.size = 0.55;
    } else {
      mat.opacity = 0.42;
      mat.color.setHex(0xd6a87c);
      mat.size = 0.8;
    }

    const drift = (1.1 + windStrength) * safeDt;
    for (let i = 0; i < this.airPositions.length; i += 3) {
      this.airPositions[i] += drift;
      if (this.airPositions[i] > 310) this.airPositions[i] = -310;
      if (this.airPositions[i] < -310) this.airPositions[i] = 310;
    }
    this.airHazePoints.geometry.attributes.position.needsUpdate = true;

    cullCtx?.recordElements(visibleElements, totalLatentElements);
  }

  public dispose(): void {
    for (let i = 0; i < this.disposables.length; i++) {
      this.disposables[i].dispose();
    }
  }
}
