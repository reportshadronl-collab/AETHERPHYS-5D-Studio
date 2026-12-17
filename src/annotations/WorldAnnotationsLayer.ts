import * as THREE from 'three';
import type {
  AnnotationDistanceMeasurement,
  AnnotationToolMode,
  CityId,
  PolygonOverlayStyle,
  WorldAnnotation,
} from '../engine/types';

function createPolygonStyleTexture(style: PolygonOverlayStyle): THREE.CanvasTexture | null {
  if (style === 'TINT') return null;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  if (style === 'ORTHO') {
    ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.34)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= size; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, size - 20, size - 20);
  } else if (style === 'CONTOUR') {
    ctx.fillStyle = 'rgba(16, 185, 129, 0.12)';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(110, 231, 183, 0.62)';
    ctx.lineWidth = 1.6;
    for (const r of [24, 48, 72, 96, 118]) {
      ctx.beginPath();
      ctx.ellipse(128, 128, r, r * 0.84, 0.35, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (style === 'CLIP') {
    // Inverted cartographic cutout vignette framing interior tileset inspection area
    const grad = ctx.createRadialGradient(128, 128, 52, 128, 128, 128);
    grad.addColorStop(0, 'rgba(2, 6, 23, 0.04)');
    grad.addColorStop(0.72, 'rgba(15, 23, 42, 0.45)');
    grad.addColorStop(0.95, 'rgba(250, 204, 21, 0.72)');
    grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class WorldAnnotationsLayer {
  public readonly root = new THREE.Group();
  private annotations: WorldAnnotation[] = [];
  private pendingRoutePts: Array<{ x: number; y: number; z: number }> = [];
  private toolMode: AnnotationToolMode = 'NONE';
  private meshGroup = new THREE.Group();
  private nearbyBeaconGroup = new THREE.Group();
  private animatedPins: THREE.Object3D[] = [];
  private nearbyAnimatedGems: THREE.Object3D[] = [];
  private disposables: Array<{ dispose: () => void }> = [];
  private nearbyDisposables: Array<{ dispose: () => void }> = [];
  private styleTextures: Partial<Record<PolygonOverlayStyle, THREE.CanvasTexture>> = {};
  private lastMeasurement: AnnotationDistanceMeasurement | null = null;
  private activeCityId: CityId = 'madrid';

  constructor() {
    this.root.add(this.meshGroup, this.nearbyBeaconGroup);
  }

  private getStyleTexture(style: PolygonOverlayStyle): THREE.CanvasTexture | null {
    if (style === 'TINT') return null;
    if (!this.styleTextures[style]) {
      const tex = createPolygonStyleTexture(style);
      if (tex) this.styleTextures[style] = tex;
    }
    return this.styleTextures[style] ?? null;
  }

  public setToolMode(mode: AnnotationToolMode): void {
    this.toolMode = mode;
    this.pendingRoutePts = [];
    this.rebuildMeshes();
  }

  public getToolMode(): AnnotationToolMode {
    return this.toolMode;
  }

  public getPendingPointsCount(): number {
    return this.pendingRoutePts.length;
  }

  public getAnnotations(): WorldAnnotation[] {
    return [...this.annotations];
  }

  public getLastMeasurement(): AnnotationDistanceMeasurement | null {
    return this.lastMeasurement;
  }

  public replaceAnnotations(list: WorldAnnotation[]): void {
    this.annotations = list.map((a) => ({ ...a, points: a.points.map((p) => ({ ...p })) }));
    this.pendingRoutePts = [];
    this.rebuildMeshes();
  }

  public addTerrainClick(
    point: THREE.Vector3,
    cityId: CityId
  ): { created: WorldAnnotation | null } {
    const pt = { x: Number(point.x.toFixed(1)), y: 0.3, z: Number(point.z.toFixed(1)) };
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    if (this.toolMode === 'MARKER') {
      const count = this.annotations.filter((a) => a.kind === 'marker').length + 1;
      const item: WorldAnnotation = {
        id: `ann_${Date.now()}_${count}`,
        kind: 'marker',
        label: `Pin #${count}`,
        cityId,
        points: [pt],
        color: '#38bdf8',
        createdAt: ts,
      };
      this.annotations = [item, ...this.annotations];
      this.rebuildMeshes();
      return { created: item };
    }

    if (this.toolMode === 'AREA') {
      const count = this.annotations.filter((a) => a.kind === 'area').length + 1;
      const item: WorldAnnotation = {
        id: `ann_${Date.now()}_${count}`,
        kind: 'area',
        label: `Polígono #${count}`,
        cityId,
        points: [pt],
        color: '#34d399',
        polygonStyle: 'ORTHO',
        createdAt: ts,
      };
      this.annotations = [item, ...this.annotations];
      this.rebuildMeshes();
      return { created: item };
    }

    if (this.toolMode === 'MEASURE') {
      this.pendingRoutePts.push(pt);
      if (this.pendingRoutePts.length >= 2) {
        const a = this.pendingRoutePts[0];
        const b = this.pendingRoutePts[1];
        const distMeters = Math.round(Math.hypot(b.x - a.x, b.z - a.z));
        const count = this.annotations.filter((ann) => ann.kind === 'measure').length + 1;
        const item: WorldAnnotation = {
          id: `ann_${Date.now()}_m${count}`,
          kind: 'measure',
          label: `Medición ${distMeters} m`,
          cityId,
          points: [a, b],
          color: '#22d3ee',
          createdAt: ts,
          distanceMeters: distMeters,
        };
        this.annotations = [item, ...this.annotations];
        this.lastMeasurement = {
          id: item.id,
          fromLabel: `Punto A (${a.x}, ${a.z})`,
          toLabel: `Punto B (${b.x}, ${b.z})`,
          distanceMeters: distMeters,
        };
        this.pendingRoutePts = [];
        this.rebuildMeshes();
        return { created: item };
      }
      this.rebuildMeshes();
      return { created: null };
    }

    if (this.toolMode === 'ROUTE') {
      this.pendingRoutePts.push(pt);
      if (this.pendingRoutePts.length >= 3) {
        return { created: this.finishPendingRoute(cityId) };
      }
      this.rebuildMeshes();
    }

    return { created: null };
  }

  public addNamedAnnotation(
    kind: WorldAnnotation['kind'],
    cityId: CityId,
    points: Array<{ x: number; y: number; z: number }>,
    label: string,
    color = '#38bdf8',
    polygonStyle: PolygonOverlayStyle = 'ORTHO'
  ): WorldAnnotation {
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const distMeters =
      points.length >= 2
        ? Math.round(Math.hypot(points[points.length - 1].x - points[0].x, points[points.length - 1].z - points[0].z))
        : undefined;
    const item: WorldAnnotation = {
      id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      kind,
      label: label.trim() || 'Anotación 3D',
      cityId,
      points,
      color,
      polygonStyle: kind === 'area' ? polygonStyle : undefined,
      createdAt: ts,
      distanceMeters: distMeters,
    };
    this.annotations = [item, ...this.annotations];
    if (kind === 'measure' && distMeters !== undefined) {
      this.lastMeasurement = {
        id: item.id,
        fromLabel: 'Origen',
        toLabel: 'Destino',
        distanceMeters: distMeters,
      };
    }
    this.rebuildMeshes();
    return item;
  }

  public renameAnnotation(id: string, nextLabel: string): void {
    const clean = nextLabel.trim();
    if (!clean) return;
    this.annotations = this.annotations.map((a) => (a.id === id ? { ...a, label: clean } : a));
  }

  public recolorAnnotation(id: string, color: string): void {
    this.annotations = this.annotations.map((a) => (a.id === id ? { ...a, color } : a));
    this.rebuildMeshes();
  }

  public setAnnotationPolygonStyle(id: string, polygonStyle: PolygonOverlayStyle): void {
    this.annotations = this.annotations.map((a) =>
      a.id === id && a.kind === 'area' ? { ...a, polygonStyle } : a
    );
    this.rebuildMeshes();
  }

  public finishPendingRoute(cityId: CityId): WorldAnnotation | null {
    if (this.pendingRoutePts.length < 2) return null;
    const count = this.annotations.filter((a) => a.kind === 'route').length + 1;
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const item: WorldAnnotation = {
      id: `ann_${Date.now()}_${count}`,
      kind: 'route',
      label: `Línea #${count}`,
      cityId,
      points: [...this.pendingRoutePts],
      color: '#fbbf24',
      createdAt: ts,
    };
    this.annotations = [item, ...this.annotations];
    this.pendingRoutePts = [];
    this.rebuildMeshes();
    return item;
  }

  public deleteAnnotation(id: string): void {
    this.annotations = this.annotations.filter((a) => a.id !== id);
    if (this.lastMeasurement?.id === id) {
      this.lastMeasurement = null;
    }
    this.rebuildMeshes();
  }

  public clearAll(cityId?: CityId): void {
    if (cityId) {
      this.annotations = this.annotations.filter((a) => a.cityId !== cityId);
    } else {
      this.annotations = [];
    }
    this.pendingRoutePts = [];
    this.lastMeasurement = null;
    this.rebuildMeshes();
  }

  public getFocusTarget(id: string, out = new THREE.Vector3()): THREE.Vector3 | null {
    const ann = this.annotations.find((a) => a.id === id);
    if (!ann || ann.points.length === 0) return null;
    const p = ann.points[0];
    return out.set(p.x, p.y, p.z);
  }

  public setActiveCity(cityId: CityId): void {
    this.activeCityId = cityId;
    this.clearNearbyQueryBeacons();
    this.rebuildMeshes();
  }

  public clearNearbyQueryBeacons(): void {
    while (this.nearbyBeaconGroup.children.length > 0) {
      this.nearbyBeaconGroup.remove(this.nearbyBeaconGroup.children[0]);
    }
    this.nearbyAnimatedGems = [];
    for (let i = 0; i < this.nearbyDisposables.length; i++) {
      this.nearbyDisposables[i].dispose();
    }
    this.nearbyDisposables = [];
  }

  public setNearbyQueryBeacons(
    cityId: CityId,
    items: Array<{ label: string; x: number; z: number }>
  ): void {
    this.clearNearbyQueryBeacons();
    if (cityId !== this.activeCityId || items.length === 0) return;

    const ringGeo = new THREE.RingGeometry(1.8, 2.6, 24).rotateX(-Math.PI / 2);
    const beamGeo = new THREE.CylinderGeometry(0.14, 0.24, 14, 8);
    const gemGeo = new THREE.OctahedronGeometry(0.85, 0);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const gemMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.1,
      roughness: 0.22,
    });
    this.nearbyDisposables.push(ringGeo, beamGeo, gemGeo, ringMat, beamMat, gemMat);

    for (const item of items.slice(0, 6)) {
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(item.x, 0.34, item.z);

      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(item.x, 7.2, item.z);

      const gem = new THREE.Mesh(gemGeo, gemMat);
      gem.position.set(item.x, 15.0, item.z);
      gem.userData.label = item.label;
      this.nearbyAnimatedGems.push(gem);

      this.nearbyBeaconGroup.add(ring, beam, gem);
    }
  }

  private clearMeshes(): void {
    while (this.meshGroup.children.length > 0) {
      this.meshGroup.remove(this.meshGroup.children[0]);
    }
    this.animatedPins = [];
    for (let i = 0; i < this.disposables.length; i++) {
      this.disposables[i].dispose();
    }
    this.disposables = [];
  }

  private rebuildMeshes(): void {
    this.clearMeshes();

    const cityAnns = this.annotations.filter((a) => a.cityId === this.activeCityId);

    for (const ann of cityAnns) {
      const col = new THREE.Color(ann.color);

      if (ann.kind === 'marker' && ann.points[0]) {
        const p = ann.points[0];
        const ringGeo = new THREE.RingGeometry(0.95, 1.35, 24).rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(p.x, 0.25, p.z);

        const stemGeo = new THREE.CylinderGeometry(0.12, 0.12, 4.4, 8);
        const stemMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.75 });
        const stem = new THREE.Mesh(stemGeo, stemMat);
        stem.position.set(p.x, 2.4, p.z);

        const gemGeo = new THREE.OctahedronGeometry(0.65, 0);
        const gemMat = new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.95,
          roughness: 0.28,
        });
        const gem = new THREE.Mesh(gemGeo, gemMat);
        gem.position.set(p.x, 5.2, p.z);
        this.animatedPins.push(gem);

        this.meshGroup.add(ring, stem, gem);
        this.disposables.push(ringGeo, ringMat, stemGeo, stemMat, gemGeo, gemMat);
      } else if (ann.kind === 'area' && ann.points[0]) {
        const style: PolygonOverlayStyle = ann.polygonStyle ?? 'ORTHO';
        const styleTex = this.getStyleTexture(style);

        if (ann.points.length >= 3) {
          // Multi-vertex cartographic polygon boundary (ACesiumCartographicPolygon analog)
          const shape = new THREE.Shape();
          shape.moveTo(ann.points[0].x, -ann.points[0].z);
          for (let i = 1; i < ann.points.length; i++) {
            shape.lineTo(ann.points[i].x, -ann.points[i].z);
          }
          shape.closePath();

          const fillGeo = new THREE.ShapeGeometry(shape);
          fillGeo.rotateX(-Math.PI / 2);
          const fillMat = new THREE.MeshBasicMaterial({
            color: style === 'CLIP' ? 0x0f172a : col,
            map: styleTex ?? null,
            transparent: true,
            opacity: style === 'CLIP' ? 0.52 : style === 'TINT' ? 0.26 : 0.62,
            side: THREE.DoubleSide,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          });
          const fillMesh = new THREE.Mesh(fillGeo, fillMat);
          fillMesh.position.y = 0.28;

          const borderPts = [...ann.points, ann.points[0]].map((v) => new THREE.Vector3(v.x, 0.34, v.z));
          const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPts);
          const borderMat = new THREE.LineBasicMaterial({ color: style === 'CLIP' ? 0xfacc15 : col });
          const borderLine = new THREE.Line(borderGeo, borderMat);

          this.meshGroup.add(fillMesh, borderLine);
          this.disposables.push(fillGeo, fillMat, borderGeo, borderMat);
        } else {
          // Cartographic octagonal zone centered at click
          const p = ann.points[0];
          const discGeo = new THREE.PlaneGeometry(25, 25);
          discGeo.rotateX(-Math.PI / 2);
          const discMat = new THREE.MeshBasicMaterial({
            color: style === 'TINT' ? col : 0xffffff,
            map: styleTex ?? null,
            transparent: true,
            opacity: style === 'TINT' ? 0.28 : style === 'CLIP' ? 0.68 : 0.72,
            side: THREE.DoubleSide,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          });
          const disc = new THREE.Mesh(discGeo, discMat);
          disc.position.set(p.x, 0.28, p.z);

          const borderGeo = new THREE.RingGeometry(12.2, 12.9, 8).rotateX(-Math.PI / 2);
          const borderMat = new THREE.MeshBasicMaterial({
            color: style === 'CLIP' ? 0xfacc15 : col,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          const border = new THREE.Mesh(borderGeo, borderMat);
          border.position.set(p.x, 0.31, p.z);
          border.rotation.y = Math.PI / 8;

          this.meshGroup.add(disc, border);
          this.disposables.push(discGeo, discMat, borderGeo, borderMat);
        }
      } else if ((ann.kind === 'route' || ann.kind === 'measure') && ann.points.length >= 2) {
        const vecs: THREE.Vector3[] = [];
        for (const pt of ann.points) {
          const v = new THREE.Vector3(pt.x, ann.kind === 'measure' ? 1.15 : 0.75, pt.z);
          if (vecs.length === 0 || vecs[vecs.length - 1].distanceToSquared(v) > 0.04) {
            vecs.push(v);
          }
        }
        if (vecs.length >= 2) {
          const curve = new THREE.CatmullRomCurve3(vecs);
          const tubeGeo = new THREE.TubeGeometry(curve, 36, ann.kind === 'measure' ? 0.22 : 0.32, 8, false);
          const tubeMat = new THREE.MeshBasicMaterial({ color: col });
          this.meshGroup.add(new THREE.Mesh(tubeGeo, tubeMat));
          this.disposables.push(tubeGeo, tubeMat);

          const postGeo = new THREE.CylinderGeometry(0.22, 0.22, ann.kind === 'measure' ? 3.2 : 2.2, 8);
          this.disposables.push(postGeo);
          for (const v of vecs) {
            const post = new THREE.Mesh(postGeo, tubeMat);
            post.position.set(v.x, ann.kind === 'measure' ? 1.6 : 1.1, v.z);
            this.meshGroup.add(post);
          }
        }
      }
    }

    // Pending route / measure nodes while user clicks points
    if (this.pendingRoutePts.length > 0) {
      const pGeo = new THREE.SphereGeometry(0.55, 10, 10);
      const pMat = new THREE.MeshBasicMaterial({
        color: this.toolMode === 'MEASURE' ? 0x22d3ee : 0xfbbf24,
      });
      this.disposables.push(pGeo, pMat);
      for (const pt of this.pendingRoutePts) {
        const m = new THREE.Mesh(pGeo, pMat);
        m.position.set(pt.x, 1.0, pt.z);
        this.meshGroup.add(m);
      }
    }
  }

  public update(elapsed: number): void {
    for (let i = 0; i < this.animatedPins.length; i++) {
      const gem = this.animatedPins[i];
      gem.rotation.y = elapsed * 1.8 + i;
      gem.position.y = 5.2 + Math.sin(elapsed * 2.6 + i) * 0.32;
    }
    for (let i = 0; i < this.nearbyAnimatedGems.length; i++) {
      const gem = this.nearbyAnimatedGems[i];
      gem.rotation.y = -elapsed * 2.2 + i * 0.7;
      gem.position.y = 15.0 + Math.sin(elapsed * 3.1 + i) * 0.55;
    }
  }

  public dispose(): void {
    this.clearMeshes();
    this.clearNearbyQueryBeacons();
    for (const tex of Object.values(this.styleTextures)) {
      tex?.dispose();
    }
    this.styleTextures = {};
  }
}

