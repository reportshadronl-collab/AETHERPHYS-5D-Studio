import * as THREE from 'three';
import { CITY_BLOCK_SLAB_SIZE, CITY_COASTLINE_OFFSET, type BuildingFootprint } from './CityWorldBuilder';
import { getSharedAwningStripeTexture, getSharedShopSignTexture } from './PbrTextureLibrary';
import type { ViewCullingContext } from './RenderCullingAndPool';
import type {
  CityDefinition,
  RegionBiomeId,
  StreetPointOfInterest,
  WeatherMode,
} from './types';

const REGIONAL_SHOP_SIGNS: Record<
  RegionBiomeId,
  Array<{ title: string; sub: string; bg: string; accent: string }>
> = {
  mediterranean: [
    { title: 'CAFÉ CENTRAL', sub: 'TERRAZA · DESAYUNOS', bg: '#1e1b18', accent: '#f59e0b' },
    { title: 'LIBRERÍA MAYOR', sub: 'ARTE Y LITERATURA', bg: '#16232e', accent: '#38bdf8' },
    { title: 'MERCADO SOLAR', sub: 'PRODUCTO LOCAL', bg: '#261a16', accent: '#fb7185' },
  ],
  europe_north: [
    { title: 'BISTRO NORD', sub: 'CAFÉ Y BOULANGERIE', bg: '#18202c', accent: '#fbbf24' },
    { title: 'GALERÍA CANAL', sub: 'DISEÑO Y LIBROS', bg: '#132229', accent: '#38bdf8' },
    { title: 'TALLER BICI', sub: 'MOVILIDAD URBANA', bg: '#1c241e', accent: '#34d399' },
  ],
  latin_tropical: [
    { title: 'CAFÉ ORIGEN', sub: 'CACAO Y TUESTE', bg: '#1f1b14', accent: '#fbbf24' },
    { title: 'BRISA TROPICAL', sub: 'MÚSICA Y TERRAZA', bg: '#10252b', accent: '#2dd4bf' },
    { title: 'BISTRÓ COSTERO', sub: 'COCINA DEL MAR', bg: '#271718', accent: '#fb923c' },
  ],
  latin_andean: [
    { title: 'CAFÉ ALTIPLANO', sub: 'AROMA DE MONTAÑA', bg: '#211a16', accent: '#f59e0b' },
    { title: 'CASA CULTURAL', sub: 'MÚSICA Y ARTESANÍA', bg: '#16242a', accent: '#38bdf8' },
    { title: 'MERCADO VERDE', sub: 'FRUTA Y FLORES', bg: '#1b2619', accent: '#4ade80' },
  ],
  north_america: [
    { title: 'METRO ROASTERY', sub: 'ESPRESSO BAR', bg: '#171923', accent: '#f59e0b' },
    { title: 'AVENUE BOOKS', sub: 'OPEN UNTIL MIDNIGHT', bg: '#11221c', accent: '#34d399' },
    { title: 'VELVET JAZZ CLUB', sub: 'LIVE ACOUSTIC', bg: '#1e1628', accent: '#60a5fa' },
  ],
  east_asia: [
    { title: 'KISSA ROASTERY', sub: 'COFFEE & VINYL', bg: '#111827', accent: '#38bdf8' },
    { title: 'RAMEN BAR 24H', sub: 'ARTESANAL NOCTURNO', bg: '#1f1625', accent: '#f472b6' },
    { title: 'GALERÍA SKYLINE', sub: 'ARQUITECTURA Y LUZ', bg: '#0f1d24', accent: '#34d399' },
  ],
  southeast_asia: [
    { title: 'CANOPY TEA', sub: 'BOTANICAL LOUNGE', bg: '#10241d', accent: '#34d399' },
    { title: 'NIGHT MARKET', sub: 'STREET KITCHEN', bg: '#22171d', accent: '#fb923c' },
    { title: 'MARINA DESIGN', sub: 'STUDIO & CAFÉ', bg: '#12202b', accent: '#2dd4bf' },
  ],
  middle_east_arid: [
    { title: 'OASIS COFFEE', sub: 'CARDAMOMO & TUESTE', bg: '#241c14', accent: '#fbbf24' },
    { title: 'BAZAR DEL SOL', sub: 'TEXTIL Y ESPECIAS', bg: '#271a16', accent: '#f59e0b' },
    { title: 'GALERÍA HORIZON', sub: 'ARQUITECTURA SOLAR', bg: '#15212b', accent: '#38bdf8' },
  ],
  africa_savanna: [
    { title: 'SAVANNA ROAST', sub: 'CAFÉ DE ALTURA', bg: '#231b14', accent: '#f59e0b' },
    { title: 'ATELIER SOL', sub: 'ARTE Y MÚSICA', bg: '#18241d', accent: '#34d399' },
    { title: 'MERCADO CÍVICO', sub: 'ARTESANÍA LOCAL', bg: '#261816', accent: '#fb7185' },
  ],
  oceania_coastal: [
    { title: 'HARBOUR BREW', sub: 'FLAT WHITE & BAKERY', bg: '#132028', accent: '#38bdf8' },
    { title: 'SURF & BOOKS', sub: 'COASTAL EDITION', bg: '#11241f', accent: '#2dd4bf' },
    { title: 'QUAY BISTRO', sub: 'OCEAN TERRACE', bg: '#1c1d28', accent: '#fbbf24' },
  ],
};

function getRegionalShopSigns(city: CityDefinition) {
  const base = REGIONAL_SHOP_SIGNS[city.regionBiome] ?? REGIONAL_SHOP_SIGNS.mediterranean;
  const cityBadge = city.name.toUpperCase().slice(0, 14);
  return [
    { ...base[0], title: `${base[0].title.split(' ')[0]} ${cityBadge}` },
    base[1],
    base[2],
  ];
}

function buildCityPois(city: CityDefinition): StreetPointOfInterest[] {
  const [dCore, dEast, dNorth, dSouth, dWest] = city.districtNames;
  const styleLabel =
    city.facadeStyle === 'modern'
      ? 'Muro Cortina Contemporáneo'
      : city.facadeStyle === 'metro'
        ? 'Art Déco y Rascacielos de Acero'
        : city.facadeStyle === 'tropical'
          ? 'Arquitectura Costera y Tropical'
          : 'Beaux-Arts y Fachada Histórica';

  const facadeMat =
    city.facadeStyle === 'modern'
      ? 'Vidrio estructural, aluminio anodizado y rótulos LED'
      : city.facadeStyle === 'metro'
        ? 'Granito, acero remachado y terracota'
        : city.facadeStyle === 'tropical'
          ? 'Estuco cálido, madera noble y celosías ventiladas'
          : 'Piedra caliza, hierro forjado y teja tradicional';

  const landmarkLookAt =
    city.landmarkArchetype === 'tower' || city.landmarkArchetype === 'bridge_tower'
      ? { lx: -18, ly: 52, lz: -18, px: 12, pz: 12 }
      : { lx: 0, ly: 8.5, lz: -10, px: 16, pz: 12 };

  const coastOrParkPoi: StreetPointOfInterest =
    city.coastSide === 'south'
      ? {
          id: `${city.id}_coast`,
          name: `Paseo Marítimo · ${dSouth}`,
          category: 'Frente Costero',
          district: dSouth,
          architecturalStyle: 'Bulevar Marítimo',
          facadeMaterial: 'Paseo de piedra clara y barandilla costera',
          streetWidthMeters: 28,
          x: 24,
          z: CITY_COASTLINE_OFFSET - 14,
          lookAtX: 24,
          lookAtY: 2.5,
          lookAtZ: CITY_COASTLINE_OFFSET + 90,
          description: `Borde costero en ${city.name} con brisa marina, tráfico naval y avistamiento de cetáceos.`,
        }
      : city.coastSide === 'east'
        ? {
            id: `${city.id}_coast`,
            name: `Frente de la Bahía · ${dEast}`,
            category: 'Frente Costero',
            district: dEast,
            architecturalStyle: 'Paseo Marítimo Moderno',
            facadeMaterial: 'Tarima costera, escollera y acero inoxidable',
            streetWidthMeters: 28,
            x: CITY_COASTLINE_OFFSET - 14,
            z: 24,
            lookAtX: CITY_COASTLINE_OFFSET + 90,
            lookAtY: 2.5,
            lookAtZ: 24,
            description: `Mirador portuario hacia los barcos de ${city.name} y la línea del horizonte marítimo.`,
          }
        : city.coastSide === 'west'
          ? {
              id: `${city.id}_coast`,
              name: `Muelle Fluvial · ${dWest}`,
              category: 'Frente Fluvial',
              district: dWest,
              architecturalStyle: 'Parque Lineal Portuario',
              facadeMaterial: 'Acero corten, madera tratada y granito',
              streetWidthMeters: 28,
              x: -(CITY_COASTLINE_OFFSET - 14),
              z: -115,
              lookAtX: -375,
              lookAtY: 22,
              lookAtZ: -152,
              description: `Vista privilegiada del borde de agua occidental de ${city.name}, puente colgante y aves marinas.`,
            }
          : {
              id: `${city.id}_park`,
              name: `Paseo del Estanque · ${dEast}`,
              category: 'Parque Urbano',
              district: dEast,
              architecturalStyle: 'Jardín Paisajista Cívico',
              facadeMaterial: 'Adoquín de granito y lámina de agua reflectante',
              streetWidthMeters: 26,
              x: 12,
              z: -102,
              lookAtX: 38,
              lookAtY: 2.0,
              lookAtZ: -114,
              description: `Gran parque arbolado en ${city.name} con estanque, bancos peatonales y fauna local.`,
            };

  const damLook =
    city.coastSide === 'east'
      ? { px: -292, pz: 205, lx: -330, lz: 228 }
      : city.coastSide === 'west' || city.coastSide === 'south'
        ? { px: 292, pz: -205, lx: 330, lz: -228 }
        : { px: -292, pz: -205, lx: -330, lz: -228 };

  return [
    {
      id: `${city.id}_plaza`,
      name: `Hito Cívico · ${city.landmarkName}`,
      category: 'Plaza Monumental',
      district: dCore,
      architecturalStyle: styleLabel,
      facadeMaterial: facadeMat,
      streetWidthMeters: 52,
      x: landmarkLookAt.px,
      z: landmarkLookAt.pz,
      lookAtX: landmarkLookAt.lx,
      lookAtY: landmarkLookAt.ly,
      lookAtZ: landmarkLookAt.lz,
      description: `Gran plaza cívica de ${city.name} rodeada de amplias avenidas, peatones y torres emblemáticas.`,
    },
    {
      id: `${city.id}_cafe`,
      name: `Bulevar Comercial · ${dCore}`,
      category: 'Comercio y Terraza',
      district: dCore,
      architecturalStyle: styleLabel,
      facadeMaterial: facadeMat,
      streetWidthMeters: 16,
      x: 12,
      z: 32,
      lookAtX: 38,
      lookAtY: 7.5,
      lookAtZ: 38,
      description: `Tramo comercial con soportales, balcones, toldos de cafeterías, rótulos locales y pasos de cebra.`,
    },
    coastOrParkPoi,
    {
      id: `${city.id}_viaduct`,
      name: `Estación ${city.transitModes[0] ?? 'Central'} · ${dNorth}`,
      category: 'Movilidad y Tránsito',
      district: dNorth,
      architecturalStyle: 'Infraestructura Ferroviaria Urbana',
      facadeMaterial: 'Hormigón pretensado, acero y vidrio templado',
      streetWidthMeters: 18,
      x: -24,
      z: -56,
      lookAtX: 0,
      lookAtY: 8.2,
      lookAtZ: -76,
      description: `Intercambiador de ${city.transitModes.join(', ')} junto al viaducto ferroviario.`,
    },
    {
      id: `${city.id}_gallery`,
      name: `Paseo Cultural · ${dSouth}`,
      category: 'Cultura de Barrio',
      district: dSouth,
      architecturalStyle: styleLabel,
      facadeMaterial: facadeMat,
      streetWidthMeters: 16,
      x: -14,
      z: 48,
      lookAtX: -38,
      lookAtY: 6.5,
      lookAtZ: 38,
      description: `Avenida amplia con terrazas verdes, farolas curvas y adoquín húmedo nocturno en ${dSouth}.`,
    },
    {
      id: `${city.id}_dam`,
      name: `Presa y Reserva · ${dWest}`,
      category: 'Infraestructura Hídrica',
      district: dWest,
      architecturalStyle: 'Ingeniería Hidráulica',
      facadeMaterial: 'Hormigón armado y aliviadero escalonado',
      streetWidthMeters: 22,
      x: damLook.px,
      z: damLook.pz,
      lookAtX: damLook.lx,
      lookAtY: 7,
      lookAtZ: damLook.lz,
      description: `Embalse de abastecimiento civil en ${city.name} donde recargan agua los hidroaviones.`,
    },
  ];
}

const _defaultFocus = new THREE.Vector3(0, 0, 0);

export class StreetLevelDetailLayer {
  public readonly root = new THREE.Group();
  public readonly pois: StreetPointOfInterest[];
  private disposables: Array<{ dispose: () => void }> = [];

  private lodChunks: Array<{
    centerX: number;
    centerZ: number;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    group: THREE.Group;
  }> = [];
  private greenLensMat!: THREE.MeshStandardMaterial;
  private amberLensMat!: THREE.MeshStandardMaterial;
  private redLensMat!: THREE.MeshStandardMaterial;
  private puddleMat!: THREE.MeshPhysicalMaterial;
  private signMats: THREE.MeshStandardMaterial[] = [];
  private shelterLightMat!: THREE.MeshStandardMaterial;
  private poiRings: Array<{ id: string; mesh: THREE.Mesh }> = [];
  private inspectedId: string | null = null;

  constructor(
    city: CityDefinition,
    footprints: BuildingFootprint[],
    sidewalkBlocks: Array<{ x: number; z: number }>,
    isSoftwareGl: boolean,
    maxAnisotropy: number
  ) {
    this.pois = buildCityPois(city);
    this.buildFacadeEnhancements(city, footprints, isSoftwareGl, maxAnisotropy);
    this.buildStreetFurniture(city, sidewalkBlocks, isSoftwareGl, maxAnisotropy);
    this.buildTrafficLights(city);
    this.buildWetReflectionPuddles(city);
    this.buildPoiMarkers();
  }

  private getOrCreateChunk(x: number, z: number): THREE.Group {
    const cx = Math.round(x / 152) * 152;
    const cz = Math.round(z / 152) * 152;
    for (let i = 0; i < this.lodChunks.length; i++) {
      if (this.lodChunks[i].centerX === cx && this.lodChunks[i].centerZ === cz) {
        return this.lodChunks[i].group;
      }
    }
    const group = new THREE.Group();
    this.root.add(group);
    this.lodChunks.push({
      centerX: cx,
      centerZ: cz,
      minX: cx - 78,
      maxX: cx + 78,
      minZ: cz - 78,
      maxZ: cz + 78,
      group,
    });
    return group;
  }

  private buildFacadeEnhancements(
    city: CityDefinition,
    footprints: BuildingFootprint[],
    isSoftwareGl: boolean,
    maxAnisotropy: number
  ): void {
    const balconyDeckGeo = new THREE.BoxGeometry(2.6, 0.18, 1.05);
    const balconyRailGeo = new THREE.BoxGeometry(2.6, 0.56, 0.07);
    const balconyMat = new THREE.MeshStandardMaterial({
      color: city.facadeStyle === 'modern' || city.facadeStyle === 'metro' ? 0x334155 : 0x1e293b,
      roughness: 0.42,
      metalness: 0.65,
    });
    const balconyGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x93c5fd,
      roughness: 0.12,
      metalness: 0.2,
      transparent: true,
      opacity: 0.55,
      clearcoat: 1.0,
    });

    const awTex = getSharedAwningStripeTexture(maxAnisotropy);
    const awShape = new THREE.Shape();
    awShape.moveTo(0, 0.65);
    awShape.quadraticCurveTo(1.0, 0.48, 1.55, 0);
    awShape.lineTo(1.55, -0.2);
    awShape.lineTo(0, 0.42);
    awShape.closePath();
    const awGeo = new THREE.ExtrudeGeometry(awShape, { depth: 1, bevelEnabled: false });
    awGeo.translate(0, 0, -0.5);
    awGeo.rotateY(Math.PI / 2);

    const awMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: awTex,
      roughness: 0.78,
      metalness: 0.05,
    });

    const planterGeo = new THREE.BoxGeometry(1, 0.5, 1);
    const planterMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.85 });
    const bushGeo = new THREE.IcosahedronGeometry(0.55, 1);
    const bushMat = new THREE.MeshStandardMaterial({ color: city.palette.foliage, roughness: 0.8 });

    this.disposables.push(
      balconyDeckGeo,
      balconyRailGeo,
      balconyMat,
      balconyGlassMat,
      awGeo,
      awMat,
      planterGeo,
      planterMat,
      bushGeo,
      bushMat
    );

    const awningColors = [
      city.palette.facadeAccent,
      0xb91c1c,
      0x0f766e,
      city.palette.facadeSecondary,
      0xb45309,
    ];

    // Partition LOD0 facade accessories into spatial chunks within ±340m of downtown
    const byChunk = new Map<
      string,
      {
        cx: number;
        cz: number;
        balconies: Array<{ x: number; y: number; z: number; rotY: number }>;
        awnings: Array<{ x: number; y: number; z: number; rotY: number; w: number; color: number }>;
        terraces: Array<{ x: number; y: number; z: number; sx: number; sz: number }>;
      }
    >();

    for (let i = 0; i < footprints.length; i++) {
      const b = footprints[i];
      if (Math.hypot(b.x, b.z) > 350) continue;

      const cx = Math.round(b.x / 152) * 152;
      const cz = Math.round(b.z / 152) * 152;
      const key = `${cx}_${cz}`;
      if (!byChunk.has(key)) {
        byChunk.set(key, { cx, cz, balconies: [], awnings: [], terraces: [] });
      }
      const bucket = byChunk.get(key)!;

      // Vary balcony cadence organically rather than stamping identical balconies on every floor
      const floors = Math.min(5, Math.max(1, Math.floor((b.h - 6) / 6.5)));
      const skipBalcony = city.facadeStyle === 'modern' && i % 3 === 0;
      if (!skipBalcony) {
        for (let f = 1; f <= floors; f++) {
          if ((i + f) % 4 === 0) continue;
          const y = 6.2 + f * 4.5;
          if (y > b.h - 2.0) break;
          bucket.balconies.push({ x: b.x, y, z: b.z + b.d * 0.5 + 0.48, rotY: 0 });
          if (i % 2 === 0) {
            bucket.balconies.push({ x: b.x + b.w * 0.5 + 0.48, y, z: b.z, rotY: Math.PI / 2 });
          }
        }
      }

      const awColor = awningColors[i % awningColors.length];
      if (i % 5 !== 0) {
        bucket.awnings.push({
          x: b.x,
          y: 4.1,
          z: b.z + b.d * 0.51 + 0.78,
          rotY: 0,
          w: Math.max(4.8, b.w * (0.48 + (i % 3) * 0.1)),
          color: awColor,
        });
      }
      if (i % 2 === 1) {
        bucket.awnings.push({
          x: b.x - b.w * 0.51 - 0.78,
          y: 4.1,
          z: b.z,
          rotY: -Math.PI / 2,
          w: Math.max(4.8, b.d * (0.48 + (i % 2) * 0.12)),
          color: awningColors[(i + 2) % awningColors.length],
        });
      }

      if (i % 2 === 0) {
        bucket.terraces.push({
          x: b.x - b.w * 0.22,
          y: b.h + 0.45,
          z: b.z + b.d * 0.22,
          sx: Math.max(1.8, b.w * 0.24),
          sz: Math.max(1.6, b.d * 0.22),
        });
      }
    }

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const railMat =
      city.facadeStyle === 'modern' || city.facadeStyle === 'metro' ? balconyGlassMat : balconyMat;

    for (const bucket of byChunk.values()) {
      const chunkGroup = this.getOrCreateChunk(bucket.cx, bucket.cz);

      if (bucket.balconies.length > 0) {
        const balcDeckInst = new THREE.InstancedMesh(balconyDeckGeo, balconyMat, bucket.balconies.length);
        const balcRailInst = new THREE.InstancedMesh(balconyRailGeo, railMat, bucket.balconies.length);
        balcDeckInst.castShadow = !isSoftwareGl;

        for (let i = 0; i < bucket.balconies.length; i++) {
          const e = bucket.balconies[i];
          dummy.position.set(e.x, e.y, e.z);
          dummy.rotation.set(0, e.rotY, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          balcDeckInst.setMatrixAt(i, dummy.matrix);

          const railOffX = Math.sin(e.rotY) * 0.46;
          const railOffZ = Math.cos(e.rotY) * 0.46;
          dummy.position.set(e.x + railOffX, e.y + 0.36, e.z + railOffZ);
          dummy.updateMatrix();
          balcRailInst.setMatrixAt(i, dummy.matrix);
        }
        balcDeckInst.instanceMatrix.needsUpdate = true;
        balcRailInst.instanceMatrix.needsUpdate = true;
        balcDeckInst.computeBoundingSphere();
        balcRailInst.computeBoundingSphere();
        chunkGroup.add(balcDeckInst, balcRailInst);
      }

      if (bucket.awnings.length > 0) {
        const awInst = new THREE.InstancedMesh(awGeo, awMat, bucket.awnings.length);
        awInst.castShadow = !isSoftwareGl;
        for (let i = 0; i < bucket.awnings.length; i++) {
          const a = bucket.awnings[i];
          dummy.position.set(a.x, a.y - 0.3, a.z);
          dummy.rotation.set(0, a.rotY, 0);
          dummy.scale.set(a.w, 1, 1);
          dummy.updateMatrix();
          awInst.setMatrixAt(i, dummy.matrix);
          col.setHex(a.color);
          awInst.setColorAt(i, col);
        }
        awInst.instanceMatrix.needsUpdate = true;
        if (awInst.instanceColor) awInst.instanceColor.needsUpdate = true;
        awInst.computeBoundingSphere();
        chunkGroup.add(awInst);
      }

      if (bucket.terraces.length > 0) {
        const planterInst = new THREE.InstancedMesh(planterGeo, planterMat, bucket.terraces.length);
        const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bucket.terraces.length * 2);
        for (let i = 0; i < bucket.terraces.length; i++) {
          const t = bucket.terraces[i];
          dummy.position.set(t.x, t.y, t.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(t.sx, 1, t.sz);
          dummy.updateMatrix();
          planterInst.setMatrixAt(i, dummy.matrix);
          for (let k = 0; k < 2; k++) {
            dummy.position.set(t.x + (k === 0 ? -0.45 : 0.45), t.y + 0.45, t.z);
            dummy.scale.setScalar(0.9 + k * 0.2);
            dummy.updateMatrix();
            bushInst.setMatrixAt(i * 2 + k, dummy.matrix);
          }
        }
        planterInst.instanceMatrix.needsUpdate = true;
        bushInst.instanceMatrix.needsUpdate = true;
        planterInst.computeBoundingSphere();
        bushInst.computeBoundingSphere();
        chunkGroup.add(planterInst, bushInst);
      }
    }

    // Illuminated Commercial Shop Signs on prominent downtown storefronts
    const signs = getRegionalShopSigns(city);
    const signGeo = new THREE.BoxGeometry(5.2, 1.15, 0.16);
    this.disposables.push(signGeo);

    const signTargets = footprints.filter((b) => Math.hypot(b.x, b.z) < 165).slice(0, 14);
    for (let i = 0; i < signTargets.length; i++) {
      const b = signTargets[i];
      const def = signs[i % signs.length];
      const tex = getSharedShopSignTexture(def.title, def.sub, def.bg, def.accent, maxAnisotropy);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissive: 0xffffff,
        emissiveMap: tex,
        emissiveIntensity: 0.65,
        roughness: 0.35,
      });
      this.signMats.push(mat);
      this.disposables.push(mat);

      const signMesh = new THREE.Mesh(signGeo, mat);
      signMesh.position.set(b.x, 4.75, b.z + b.d * 0.515);
      this.getOrCreateChunk(b.x, b.z).add(signMesh);
    }
  }

  private buildStreetFurniture(
    city: CityDefinition,
    sidewalkBlocks: Array<{ x: number; z: number }>,
    isSoftwareGl: boolean,
    maxAnisotropy: number
  ): void {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    // 1. Granite Sidewalk Curb Rims partitioned per 152m spatial chunk for strict frustum culling
    const curbBarGeo = new THREE.BoxGeometry(CITY_BLOCK_SLAB_SIZE + 0.35, 0.24, 0.38);
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.72,
      metalness: 0.08,
    });
    this.disposables.push(curbBarGeo, curbMat);

    const halfSlab = CITY_BLOCK_SLAB_SIZE * 0.5;
    const curbsByChunk = new Map<string, { cx: number; cz: number; items: Array<{ x: number; z: number; ry: number }> }>();
    for (let i = 0; i < sidewalkBlocks.length; i++) {
      const sb = sidewalkBlocks[i];
      const cx = Math.round(sb.x / 152) * 152;
      const cz = Math.round(sb.z / 152) * 152;
      const key = `${cx}_${cz}`;
      if (!curbsByChunk.has(key)) {
        curbsByChunk.set(key, { cx, cz, items: [] });
      }
      const bucket = curbsByChunk.get(key)!.items;
      bucket.push(
        { x: sb.x, z: sb.z + halfSlab, ry: 0 },
        { x: sb.x, z: sb.z - halfSlab, ry: 0 },
        { x: sb.x + halfSlab, z: sb.z, ry: Math.PI / 2 },
        { x: sb.x - halfSlab, z: sb.z, ry: Math.PI / 2 }
      );
    }
    for (const bucket of curbsByChunk.values()) {
      const curbInst = new THREE.InstancedMesh(curbBarGeo, curbMat, bucket.items.length);
      curbInst.receiveShadow = !isSoftwareGl;
      for (let i = 0; i < bucket.items.length; i++) {
        const it = bucket.items[i];
        dummy.position.set(it.x, 0.08, it.z);
        dummy.rotation.set(0, it.ry, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        curbInst.setMatrixAt(i, dummy.matrix);
      }
      curbInst.instanceMatrix.needsUpdate = true;
      curbInst.computeBoundingSphere();
      this.getOrCreateChunk(bucket.cx, bucket.cz).add(curbInst);
    }

    // 2. Wooden & Cast-Iron Park Benches + Sidewalk Bistro Café Tables partitioned per spatial chunk
    const benchTransforms: Array<{ x: number; z: number; rotY: number }> = [];
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2 + 0.15;
      benchTransforms.push({
        x: Math.cos(ang) * 22.5,
        z: Math.sin(ang) * 22.5,
        rotY: -ang + Math.PI / 2,
      });
    }
    for (const s of [-114, -38, 38, 114]) {
      benchTransforms.push({ x: s - 6, z: 9.8, rotY: 0 });
      benchTransforms.push({ x: s + 6, z: -9.8, rotY: Math.PI });
      benchTransforms.push({ x: 9.8, z: s, rotY: Math.PI / 2 });
    }

    const seatGeo = new THREE.BoxGeometry(1.9, 0.09, 0.58);
    const backGeo = new THREE.BoxGeometry(1.9, 0.44, 0.08);
    const legGeo = new THREE.BoxGeometry(0.1, 0.42, 0.54);
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.72 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.8 });
    this.disposables.push(seatGeo, backGeo, legGeo, woodMat, ironMat);

    const benchesByChunk = new Map<string, { cx: number; cz: number; items: typeof benchTransforms }>();
    for (const b of benchTransforms) {
      const cx = Math.round(b.x / 152) * 152;
      const cz = Math.round(b.z / 152) * 152;
      const key = `${cx}_${cz}`;
      if (!benchesByChunk.has(key)) benchesByChunk.set(key, { cx, cz, items: [] });
      benchesByChunk.get(key)!.items.push(b);
    }

    for (const bucket of benchesByChunk.values()) {
      const list = bucket.items;
      const seatInst = new THREE.InstancedMesh(seatGeo, woodMat, list.length);
      const backInst = new THREE.InstancedMesh(backGeo, woodMat, list.length);
      const legInst = new THREE.InstancedMesh(legGeo, ironMat, list.length * 2);

      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        const sinY = Math.sin(b.rotY);
        const cosY = Math.cos(b.rotY);

        dummy.position.set(b.x, 0.56, b.z);
        dummy.rotation.set(0, b.rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        seatInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(b.x - sinY * 0.24, 0.82, b.z - cosY * 0.24);
        dummy.rotation.set(-0.14, b.rotY, 0, 'YXZ');
        dummy.updateMatrix();
        backInst.setMatrixAt(i, dummy.matrix);

        for (let side = 0; side < 2; side++) {
          const lx = side === 0 ? -0.78 : 0.78;
          dummy.position.set(b.x + lx * cosY, 0.36, b.z - lx * sinY);
          dummy.rotation.set(0, b.rotY, 0);
          dummy.updateMatrix();
          legInst.setMatrixAt(i * 2 + side, dummy.matrix);
        }
      }
      for (const inst of [seatInst, backInst, legInst]) {
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
      }
      this.getOrCreateChunk(bucket.cx, bucket.cz).add(seatInst, backInst, legInst);
    }

    // Sidewalk Bistro Café Tables & Colored Parasols along commercial strips
    const tableTopGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.07, 12);
    const poleSlimGeo = new THREE.CylinderGeometry(0.04, 0.04, 2.35, 6);
    const parasolGeo = new THREE.ConeGeometry(1.45, 0.65, 8);
    const tableMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.15 });
    const parasolMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
    this.disposables.push(tableTopGeo, poleSlimGeo, parasolGeo, tableMat, parasolMat);

    const cafeCoords: Array<{ x: number; z: number; color: number }> = [
      { x: 11.2, z: 26, color: city.palette.facadeAccent },
      { x: 11.2, z: 31, color: 0xb91c1c },
      { x: 11.2, z: 36, color: city.palette.facadeAccent },
      { x: -11.2, z: 32, color: 0x0f766e },
      { x: -11.2, z: 37, color: 0xb45309 },
      { x: 34, z: 11.2, color: city.palette.facadeAccent },
      { x: 39, z: 11.2, color: 0x1d4ed8 },
      { x: -36, z: -11.2, color: 0x0f766e },
      { x: -41, z: -11.2, color: city.palette.facadeAccent },
      { x: 64, z: -64, color: 0xb91c1c },
      { x: 64, z: -59, color: city.palette.facadeAccent },
    ];
    const cafeByChunk = new Map<string, { cx: number; cz: number; items: typeof cafeCoords }>();
    for (const c of cafeCoords) {
      const cx = Math.round(c.x / 152) * 152;
      const cz = Math.round(c.z / 152) * 152;
      const key = `${cx}_${cz}`;
      if (!cafeByChunk.has(key)) cafeByChunk.set(key, { cx, cz, items: [] });
      cafeByChunk.get(key)!.items.push(c);
    }
    for (const bucket of cafeByChunk.values()) {
      const list = bucket.items;
      const tInst = new THREE.InstancedMesh(tableTopGeo, tableMat, list.length);
      const pInst = new THREE.InstancedMesh(poleSlimGeo, ironMat, list.length);
      const uInst = new THREE.InstancedMesh(parasolGeo, parasolMat, list.length);
      uInst.castShadow = !isSoftwareGl;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        dummy.position.set(c.x, 0.92, c.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        tInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(c.x, 1.34, c.z);
        dummy.updateMatrix();
        pInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(c.x, 2.52, c.z);
        dummy.rotation.set(0, i * 0.6, 0);
        dummy.updateMatrix();
        uInst.setMatrixAt(i, dummy.matrix);
        col.setHex(c.color);
        uInst.setColorAt(i, col);
      }
      tInst.instanceMatrix.needsUpdate = true;
      pInst.instanceMatrix.needsUpdate = true;
      uInst.instanceMatrix.needsUpdate = true;
      if (uInst.instanceColor) uInst.instanceColor.needsUpdate = true;
      tInst.computeBoundingSphere();
      pInst.computeBoundingSphere();
      uInst.computeBoundingSphere();
      this.getOrCreateChunk(bucket.cx, bucket.cz).add(tInst, pInst, uInst);
    }

    // 3. Pedestrian Bollards & Litter Bins partitioned per 152m spatial chunk
    const bollardGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.9, 10);
    const binGeo = new THREE.CylinderGeometry(0.24, 0.2, 0.84, 10);
    const binMat = new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.55, metalness: 0.35 });
    this.disposables.push(bollardGeo, binGeo, binMat);

    const crossByChunk = new Map<string, { cx: number; cz: number; coords: Array<{ x: number; z: number }> }>();
    for (const rx of [-152, -76, 0, 76, 152]) {
      for (const rz of [-152, -76, 0, 76, 152]) {
        if (rx === 0 && rz === 0) continue;
        const cx = Math.round(rx / 152) * 152;
        const cz = Math.round(rz / 152) * 152;
        const key = `${cx}_${cz}`;
        if (!crossByChunk.has(key)) crossByChunk.set(key, { cx, cz, coords: [] });
        crossByChunk.get(key)!.coords.push(
          { x: rx + 8.8, z: rz + 8.8 },
          { x: rx - 8.8, z: rz + 8.8 },
          { x: rx + 8.8, z: rz - 8.8 },
          { x: rx - 8.8, z: rz - 8.8 }
        );
      }
    }

    for (const bucket of crossByChunk.values()) {
      const list = bucket.coords;
      const bollardInst = new THREE.InstancedMesh(bollardGeo, ironMat, list.length);
      const binCount = Math.ceil(list.length / 2);
      const binInst = new THREE.InstancedMesh(binGeo, binMat, Math.max(1, binCount));
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        dummy.position.set(c.x, 0.6, c.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        bollardInst.setMatrixAt(i, dummy.matrix);
        if (i % 2 === 0) {
          dummy.position.set(c.x + 0.7, 0.58, c.z + 0.5);
          dummy.updateMatrix();
          binInst.setMatrixAt(i / 2, dummy.matrix);
        }
      }
      bollardInst.instanceMatrix.needsUpdate = true;
      binInst.instanceMatrix.needsUpdate = true;
      bollardInst.computeBoundingSphere();
      binInst.computeBoundingSphere();
      this.getOrCreateChunk(bucket.cx, bucket.cz).add(bollardInst, binInst);
    }

    // 4. Glass Transit / Bus Shelters with Illuminated City Map Kiosks
    const shelterCoords = [
      { x: -24, z: -65.5, rotY: 0 },
      { x: 26, z: 9.8, rotY: Math.PI },
      { x: -9.8, z: 34, rotY: Math.PI / 2 },
      { x: 76, z: 65.5, rotY: 0 },
    ];
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.25 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.42,
      roughness: 0.1,
      clearcoat: 1.0,
    });
    const mapTex = getSharedShopSignTexture(
      `METRO · ${city.name.toUpperCase()}`,
      city.landmarkName.toUpperCase(),
      '#0f172a',
      '#38bdf8',
      maxAnisotropy
    );
    this.shelterLightMat = new THREE.MeshStandardMaterial({
      map: mapTex,
      emissive: 0xffffff,
      emissiveMap: mapTex,
      emissiveIntensity: 0.85,
      roughness: 0.3,
    });
    this.disposables.push(frameMat, glassMat, this.shelterLightMat);

    const roofGeo = new THREE.BoxGeometry(4.6, 0.14, 1.7);
    const postGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.6, 8);
    const backGlassGeo = new THREE.BoxGeometry(4.2, 2.3, 0.06);
    const kioskGeo = new THREE.BoxGeometry(0.95, 2.1, 0.22);
    this.disposables.push(roofGeo, postGeo, backGlassGeo, kioskGeo);

    for (const sc of shelterCoords) {
      const sg = new THREE.Group();
      sg.position.set(sc.x, 0.17, sc.z);
      sg.rotation.y = sc.rotY;

      const roof = new THREE.Mesh(roofGeo, frameMat);
      roof.position.set(0, 2.65, 0);
      sg.add(roof);

      for (const px of [-2.0, 0, 2.0]) {
        const post = new THREE.Mesh(postGeo, frameMat);
        post.position.set(px, 1.3, -0.6);
        sg.add(post);
      }

      const back = new THREE.Mesh(backGlassGeo, glassMat);
      back.position.set(0, 1.25, -0.58);
      sg.add(back);

      const kiosk = new THREE.Mesh(kioskGeo, this.shelterLightMat);
      kiosk.position.set(1.6, 1.15, -0.32);
      sg.add(kiosk);

      this.getOrCreateChunk(sc.x, sc.z).add(sg);
    }
  }

  private buildTrafficLights(city: CityDefinition): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.3 });
    this.redLensMat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0xef4444,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    this.amberLensMat = new THREE.MeshStandardMaterial({
      color: 0x78350f,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.1,
      roughness: 0.2,
    });
    this.greenLensMat = new THREE.MeshStandardMaterial({
      color: 0x14532d,
      emissive: 0x22c55e,
      emissiveIntensity: 0.1,
      roughness: 0.2,
    });
    const postGeo = new THREE.CylinderGeometry(0.09, 0.12, 5.2, 8);
    const armGeo = new THREE.BoxGeometry(3.6, 0.12, 0.12);
    const boxGeo = new THREE.BoxGeometry(0.36, 0.95, 0.3);
    const lensGeo = new THREE.SphereGeometry(0.095, 8, 8);

    this.disposables.push(
      poleMat,
      this.redLensMat,
      this.amberLensMat,
      this.greenLensMat,
      postGeo,
      armGeo,
      boxGeo,
      lensGeo
    );

    const intersections = [
      { x: -76, z: -76 },
      { x: 76, z: -76 },
      { x: -76, z: 76 },
      { x: 76, z: 76 },
      { x: -152, z: 0 },
      { x: 152, z: 0 },
      { x: 0, z: 152 },
      { x: 0, z: -152 },
    ];

    for (const inter of intersections) {
      if (city.coastSide === 'south' && inter.z > 250) continue;
      if (city.coastSide === 'east' && inter.x > 250) continue;
      if (city.coastSide === 'west' && inter.x < -250) continue;

      const g = new THREE.Group();
      g.position.set(inter.x - 8.6, 0.16, inter.z - 8.6);

      const post = new THREE.Mesh(postGeo, poleMat);
      post.position.y = 2.6;
      g.add(post);

      const arm = new THREE.Mesh(armGeo, poleMat);
      arm.position.set(1.7, 5.0, 0);
      g.add(arm);

      const housing = new THREE.Mesh(boxGeo, poleMat);
      housing.position.set(3.2, 4.75, 0);
      g.add(housing);

      const red = new THREE.Mesh(lensGeo, this.redLensMat);
      red.position.set(3.2, 5.05, 0.15);
      const amber = new THREE.Mesh(lensGeo, this.amberLensMat);
      amber.position.set(3.2, 4.75, 0.15);
      const green = new THREE.Mesh(lensGeo, this.greenLensMat);
      green.position.set(3.2, 4.45, 0.15);
      g.add(red, amber, green);

      this.getOrCreateChunk(inter.x, inter.z).add(g);
    }
  }

  private buildWetReflectionPuddles(city: CityDefinition): void {
    const puddleGeo = new THREE.CircleGeometry(3.4, 16);
    puddleGeo.rotateX(-Math.PI / 2);
    this.puddleMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      roughness: 0.04,
      metalness: 0.35,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.15,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    this.disposables.push(puddleGeo, this.puddleMat);

    const positions = [
      [18, 4.2],
      [-28, -4.5],
      [62, 4.8],
      [-68, 72],
      [74, -44],
      [34, 79],
      [-42, 26],
      [120, -6],
    ];
    for (let i = 0; i < positions.length; i++) {
      const [px, pz] = positions[i];
      if (city.coastSide === 'south' && pz > 260) continue;
      const puddle = new THREE.Mesh(puddleGeo, this.puddleMat);
      puddle.position.set(px, 0.025, pz);
      puddle.scale.set(1.1 + (i % 3) * 0.35, 1, 0.75 + (i % 2) * 0.25);
      puddle.rotation.y = i * 0.7;
      this.getOrCreateChunk(px, pz).add(puddle);
    }
  }

  private buildPoiMarkers(): void {
    const ringGeo = new THREE.RingGeometry(1.2, 1.65, 24);
    ringGeo.rotateX(-Math.PI / 2);
    this.disposables.push(ringGeo);

    for (const poi of this.pois) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.position.set(poi.x, 0.22, poi.z);
      this.root.add(mesh);
      this.poiRings.push({ id: poi.id, mesh });
      this.disposables.push(mat);
    }
  }

  public setInspectedPoi(poiId: string | null): void {
    this.inspectedId = poiId;
  }

  public getNearestPoi(pos: THREE.Vector3, maxDist = 28): StreetPointOfInterest | null {
    let best: StreetPointOfInterest | null = null;
    let bestDist = maxDist;
    for (let i = 0; i < this.pois.length; i++) {
      const p = this.pois[i];
      const d = Math.hypot(pos.x - p.x, pos.z - p.z);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  public update(
    elapsed: number,
    nightFactor: number,
    weather: WeatherMode,
    focusPos: THREE.Vector3 = _defaultFocus,
    cullCtx?: ViewCullingContext
  ): void {
    let visibleElements = 0;

    // Spatial LOD0 + strict camera frustum & skyline occlusion culling beyond 290m
    for (let i = 0; i < this.lodChunks.length; i++) {
      const c = this.lodChunks[i];
      const vis =
        Math.hypot(c.centerX - focusPos.x, c.centerZ - focusPos.z) <= 290 &&
        (!cullCtx || cullCtx.isBoxVisible(c.minX, 0, c.minZ, c.maxX, 45, c.maxZ, true, 320));
      c.group.visible = vis;
      if (vis) visibleElements += 1;
    }

    // Traffic light 10-second cycle
    const phase = elapsed % 10;
    const isGreen = phase < 4.5;
    const isAmber = phase >= 4.5 && phase < 6.0;
    const isRed = phase >= 6.0;
    this.greenLensMat.emissiveIntensity = isGreen ? 2.4 : 0.08;
    this.amberLensMat.emissiveIntensity = isAmber ? 2.4 : 0.08;
    this.redLensMat.emissiveIntensity = isRed ? 2.4 : 0.08;

    // Illuminated signs & shelter panels at dusk/night
    const signIntensity = THREE.MathUtils.lerp(0.45, 1.9, nightFactor);
    for (let i = 0; i < this.signMats.length; i++) {
      this.signMats[i].emissiveIntensity = signIntensity;
    }
    this.shelterLightMat.emissiveIntensity = THREE.MathUtils.lerp(0.5, 1.8, nightFactor);

    // Wet puddles reflect city lights during rain/storm
    const targetPuddleOpacity =
      weather === 'STORM' ? 0.78 : weather === 'RAIN' ? 0.62 : 0.14;
    this.puddleMat.opacity = THREE.MathUtils.lerp(this.puddleMat.opacity, targetPuddleOpacity, 0.08);

    // Pulse street-level POI ground survey rings strictly when visible in frustum
    for (let i = 0; i < this.poiRings.length; i++) {
      const r = this.poiRings[i];
      const vis =
        !cullCtx ||
        cullCtx.isPointVisible(r.mesh.position.x, 0.22, r.mesh.position.z, 2.5, 340, true);
      r.mesh.visible = vis;
      if (!vis) continue;
      visibleElements += 1;
      const active = r.id === this.inspectedId;
      const mat = r.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(active ? 0x34d399 : 0x38bdf8);
      mat.opacity = active ? 0.85 : 0.35 + Math.sin(elapsed * 2.5 + i) * 0.12;
      r.mesh.scale.setScalar(active ? 1.32 : 1.0 + Math.sin(elapsed * 2.5 + i) * 0.08);
    }

    cullCtx?.recordElements(visibleElements, this.lodChunks.length + this.poiRings.length);
  }

  public dispose(): void {
    for (let i = 0; i < this.disposables.length; i++) {
      this.disposables[i].dispose();
    }
  }
}
