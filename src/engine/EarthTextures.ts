import * as THREE from 'three';

export interface EarthTextureBundle {
  albedoMap: THREE.CanvasTexture;
  streetsMap: THREE.CanvasTexture;
  topoNightMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  displacementMap: THREE.CanvasTexture;
  nightMap: THREE.CanvasTexture;
  cloudMap: THREE.CanvasTexture;
  dispose: () => void;
}

function hash2(x: number, y: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

function valueNoise2D(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, octaves = 5): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * valueNoise2D(x * freq, y * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return value;
}

interface LandBlob {
  lon: number;
  lat: number;
  rx: number;
  ry: number;
  rot?: number;
  elev?: number;
}

const CONTINENT_BLOBS: LandBlob[] = [
  { lon: -105, lat: 46, rx: 32, ry: 18, rot: -0.2, elev: 0.72 },
  { lon: -85, lat: 39, rx: 18, ry: 14, rot: 0.1, elev: 0.6 },
  { lon: -125, lat: 57, rx: 22, ry: 12, rot: -0.3, elev: 0.85 },
  { lon: -102, lat: 24, rx: 11, ry: 10, rot: -0.5, elev: 0.68 },
  { lon: -42, lat: 72, rx: 18, ry: 10, rot: 0.2, elev: 0.85 },
  { lon: -78, lat: 22, rx: 7, ry: 2.2, rot: -0.25, elev: 0.45 },
  { lon: -70.5, lat: 19.0, rx: 4.5, ry: 2.2, rot: -0.1, elev: 0.55 },
  { lon: -61, lat: -8, rx: 19, ry: 18, rot: -0.15, elev: 0.65 },
  { lon: -48, lat: -14, rx: 14, ry: 14, rot: 0.1, elev: 0.6 },
  { lon: -66, lat: -34, rx: 9, ry: 18, rot: 0.15, elev: 0.84 },
  { lon: -4, lat: 40.5, rx: 7.5, ry: 4.8, rot: 0.05, elev: 0.7 },
  { lon: 14, lat: 50, rx: 20, ry: 11, rot: 0.1, elev: 0.65 },
  { lon: 16, lat: 63, rx: 13, ry: 8, rot: 0.4, elev: 0.72 },
  { lon: -2, lat: 54, rx: 4.5, ry: 4.5, rot: 0, elev: 0.52 },
  { lon: 14, lat: 18, rx: 27, ry: 16, rot: 0.05, elev: 0.66 },
  { lon: 25, lat: -4, rx: 17, ry: 18, rot: 0.1, elev: 0.72 },
  { lon: 24, lat: -24, rx: 11, ry: 12, rot: 0.0, elev: 0.7 },
  { lon: 47, lat: -19, rx: 3.8, ry: 6.5, rot: 0.25, elev: 0.55 },
  { lon: 50, lat: 26, rx: 14, ry: 11, rot: -0.2, elev: 0.68 },
  { lon: 68, lat: 57, rx: 38, ry: 14, rot: 0.05, elev: 0.65 },
  { lon: 105, lat: 58, rx: 36, ry: 14, rot: -0.05, elev: 0.72 },
  { lon: 92, lat: 35, rx: 25, ry: 14, rot: -0.1, elev: 0.98 },
  { lon: 79, lat: 20, rx: 10, ry: 12, rot: 0.0, elev: 0.62 },
  { lon: 112, lat: 29, rx: 15, ry: 12, rot: 0.2, elev: 0.66 },
  { lon: 103, lat: 13, rx: 8, ry: 10, rot: -0.2, elev: 0.55 },
  { lon: 138.5, lat: 36.2, rx: 4.6, ry: 6.8, rot: 0.55, elev: 0.74 },
  { lon: 114, lat: -1, rx: 15, ry: 4.5, rot: -0.1, elev: 0.52 },
  { lon: 134, lat: -25, rx: 19, ry: 12, rot: 0.05, elev: 0.62 },
  { lon: 172, lat: -42, rx: 3.5, ry: 5.5, rot: 0.4, elev: 0.64 },
  { lon: 0, lat: -83, rx: 185, ry: 11, rot: 0, elev: 0.88 },
];

const URBAN_HUBS = [
  { lon: -3.7, lat: 40.4, radius: 4.5, power: 1.0 },
  { lon: 2.3, lat: 48.8, radius: 5.0, power: 0.95 },
  { lon: -0.1, lat: 51.5, radius: 4.5, power: 0.95 },
  { lon: 12.5, lat: 41.9, radius: 4.5, power: 0.85 },
  { lon: 10.0, lat: 51.0, radius: 6.5, power: 0.9 },
  { lon: -74.0, lat: 40.7, radius: 6.2, power: 1.0 },
  { lon: -87.6, lat: 41.8, radius: 5.0, power: 0.85 },
  { lon: -118.2, lat: 34.0, radius: 5.0, power: 0.9 },
  { lon: -99.1, lat: 19.4, radius: 4.2, power: 0.85 },
  { lon: -69.9, lat: 18.5, radius: 3.4, power: 0.92 },
  { lon: -46.6, lat: -23.5, radius: 5.5, power: 0.9 },
  { lon: -58.4, lat: -34.6, radius: 4.2, power: 0.85 },
  { lon: 31.2, lat: 30.0, radius: 4.5, power: 0.9 },
  { lon: 55.3, lat: 25.2, radius: 4.0, power: 0.85 },
  { lon: 77.2, lat: 28.6, radius: 7.5, power: 0.9 },
  { lon: 121.4, lat: 31.2, radius: 8.5, power: 0.95 },
  { lon: 114.1, lat: 22.3, radius: 6.0, power: 0.95 },
  { lon: 139.65, lat: 35.67, radius: 5.8, power: 1.0 },
  { lon: 127.0, lat: 37.5, radius: 4.2, power: 0.9 },
  { lon: 151.2, lat: -33.8, radius: 3.5, power: 0.8 },
];

function evaluateLandMask(lon: number, lat: number): { mask: number; elevation: number } {
  let maxVal = 0;
  let elev = 0;

  for (let i = 0; i < CONTINENT_BLOBS.length; i++) {
    const b = CONTINENT_BLOBS[i];
    let dx = lon - b.lon;
    if (dx > 180) dx -= 360;
    if (dx < -180) dx += 360;
    const dy = lat - b.lat;

    const rot = b.rot ?? 0;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const rx = (dx * cosR - dy * sinR) / b.rx;
    const ry = (dx * sinR + dy * cosR) / b.ry;
    const d2 = rx * rx + ry * ry;
    if (d2 < 1.9) {
      const falloff = Math.exp(-d2 * 1.45);
      if (falloff > maxVal) {
        maxVal = falloff;
        elev = (b.elev ?? 0.6) * falloff;
      }
    }
  }

  const nx = (lon + 180) * 0.06;
  const ny = (lat + 90) * 0.06;
  const coastNoise = fbm(nx, ny, 5);
  const detailNoise = fbm(nx * 3.1 + 11.3, ny * 3.1 + 5.7, 3);
  const ridgeNoise = 1 - Math.abs(fbm(nx * 2.2 + 4.1, ny * 2.2 + 9.2, 3) * 2 - 1);
  const combined = maxVal + (coastNoise - 0.48) * 0.44 + (detailNoise - 0.5) * 0.14;

  return {
    mask: combined,
    elevation: Math.max(0, elev + (ridgeNoise - 0.35) * 0.38),
  };
}

export function createEarthTextures(maxAnisotropy: number): EarthTextureBundle {
  const width = 1536;
  const height = 768;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const albedoCtx = albedoCanvas.getContext('2d')!;
  const albedoImg = albedoCtx.createImageData(width, height);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(width, height);

  const dispCanvas = document.createElement('canvas');
  dispCanvas.width = width;
  dispCanvas.height = height;
  const dispCtx = dispCanvas.getContext('2d')!;
  const dispImg = dispCtx.createImageData(width, height);

  const nightCanvas = document.createElement('canvas');
  nightCanvas.width = width;
  nightCanvas.height = height;
  const nightCtx = nightCanvas.getContext('2d')!;
  const nightImg = nightCtx.createImageData(width, height);

  const streetsCanvas = document.createElement('canvas');
  streetsCanvas.width = width;
  streetsCanvas.height = height;
  const streetsCtx = streetsCanvas.getContext('2d')!;
  const streetsImg = streetsCtx.createImageData(width, height);

  const topoCanvas = document.createElement('canvas');
  topoCanvas.width = width;
  topoCanvas.height = height;
  const topoCtx = topoCanvas.getContext('2d')!;
  const topoImg = topoCtx.createImageData(width, height);

  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = width;
  cloudCanvas.height = height;
  const cloudCtx = cloudCanvas.getContext('2d')!;
  const cloudImg = cloudCtx.createImageData(width, height);

  const elevGrid = new Float32Array(width * height);

  const aData = albedoImg.data;
  const sData = streetsImg.data;
  const tData = topoImg.data;
  const rData = roughImg.data;
  const dData = dispImg.data;
  const nData = nightImg.data;
  const cData = cloudImg.data;

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    const lat = 90 - v * 180;
    const absLat = Math.abs(lat);

    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);
      const lon = u * 360 - 180;
      const idx = (y * width + x) * 4;

      const { mask, elevation } = evaluateLandMask(lon, lat);
      const isLand = mask > 0.44;
      const micro = fbm((lon + 180) * 0.16, (lat + 90) * 0.16, 4);

      let r = 8;
      let g = 34;
      let b = 74;
      let roughnessVal = 36;
      let elevNorm = 0.04;

      if (!isLand) {
        const shelf = Math.max(0, Math.min(1, (mask - 0.16) / 0.28));
        const abyssal = fbm((lon + 180) * 0.08, (lat + 90) * 0.08, 3);
        r = Math.round(7 + shelf * 22 + abyssal * 10);
        g = Math.round(31 + shelf * 74 + abyssal * 20);
        b = Math.round(70 + shelf * 68 + abyssal * 24);
        roughnessVal = Math.round(30 + micro * 16);
        elevNorm = 0.03 + shelf * 0.04;
      } else {
        const landStrength = Math.min(1, (mask - 0.44) * 3.0);
        const aridity =
          Math.exp(-Math.pow((absLat - 24) / 13, 2)) *
          (lon > -20 && lon < 68 ? 1.0 : 0.55) *
          (0.62 + micro * 0.55);
        const polarSnow = Math.max(0, Math.min(1, (absLat - 63) / 14 + (elevation - 0.78) * 2.2));

        let lr = 38 + micro * 32;
        let lg = 82 + micro * 42;
        let lb = 42 + micro * 24;

        const desertBlend = Math.max(0, Math.min(1, aridity - 0.25));
        lr = lr * (1 - desertBlend) + (186 + micro * 28) * desertBlend;
        lg = lg * (1 - desertBlend) + (149 + micro * 24) * desertBlend;
        lb = lb * (1 - desertBlend) + (98 + micro * 18) * desertBlend;

        const rockBlend = Math.max(0, Math.min(1, (elevation - 0.54) * 2.8));
        lr = lr * (1 - rockBlend) + (122 + micro * 22) * rockBlend;
        lg = lg * (1 - rockBlend) + (113 + micro * 20) * rockBlend;
        lb = lb * (1 - rockBlend) + (104 + micro * 18) * rockBlend;

        lr = lr * (1 - polarSnow) + 238 * polarSnow;
        lg = lg * (1 - polarSnow) + 244 * polarSnow;
        lb = lb * (1 - polarSnow) + 250 * polarSnow;

        const coastRim = Math.max(0, 1 - landStrength * 1.8);
        r = Math.round(lr * (1 - coastRim * 0.25) + 158 * coastRim * 0.25);
        g = Math.round(lg * (1 - coastRim * 0.25) + 148 * coastRim * 0.25);
        b = Math.round(lb * (1 - coastRim * 0.25) + 114 * coastRim * 0.25);

        roughnessVal = Math.round(215 + micro * 28 - polarSnow * 45);
        elevNorm = Math.min(1, 0.18 + landStrength * 0.22 + elevation * 0.55 + micro * 0.08);
      }

      elevGrid[y * width + x] = elevNorm;
      const dispByte = Math.round(elevNorm * 255);

      aData[idx] = r;
      aData[idx + 1] = g;
      aData[idx + 2] = b;
      aData[idx + 3] = 255;

      // OSM_STREETS cartographic map (crisp slate ocean, muted terrain, arterial road grid)
      if (!isLand) {
        sData[idx] = 28;
        sData[idx + 1] = 68;
        sData[idx + 2] = 104;
        sData[idx + 3] = 255;
      } else {
        const roadGrid =
          Math.abs(Math.sin(lon * 2.4 + micro * 1.8)) > 0.965 ||
          Math.abs(Math.sin(lat * 2.8 - micro * 1.6)) > 0.965;
        const coastLine = mask < 0.47;
        if (coastLine) {
          sData[idx] = 72;
          sData[idx + 1] = 116;
          sData[idx + 2] = 148;
        } else if (roadGrid && absLat < 66) {
          sData[idx] = 214;
          sData[idx + 1] = 166;
          sData[idx + 2] = 92;
        } else {
          sData[idx] = Math.round(138 + elevNorm * 28);
          sData[idx + 1] = Math.round(146 + elevNorm * 24);
          sData[idx + 2] = Math.round(138 + elevNorm * 20);
        }
        sData[idx + 3] = 255;
      }

      // TOPO_NIGHT hypsometric contour map (dark bathymetry + contour elevation bands)
      if (!isLand) {
        const shelfBand = Math.abs((mask * 12) % 1) < 0.09 ? 18 : 0;
        tData[idx] = 10 + shelfBand;
        tData[idx + 1] = 24 + shelfBand;
        tData[idx + 2] = 44 + shelfBand;
        tData[idx + 3] = 255;
      } else {
        const contour = Math.abs((elevNorm * 16) % 1) < 0.1;
        const isCoast = mask < 0.465;
        if (isCoast) {
          tData[idx] = 56;
          tData[idx + 1] = 189;
          tData[idx + 2] = 248;
        } else if (contour) {
          tData[idx] = 52;
          tData[idx + 1] = 211;
          tData[idx + 2] = 153;
        } else {
          tData[idx] = Math.round(18 + elevNorm * 42);
          tData[idx + 1] = Math.round(30 + elevNorm * 58);
          tData[idx + 2] = Math.round(36 + elevNorm * 48);
        }
        tData[idx + 3] = 255;
      }

      rData[idx] = rData[idx + 1] = rData[idx + 2] = roughnessVal;
      rData[idx + 3] = 255;

      dData[idx] = dData[idx + 1] = dData[idx + 2] = dispByte;
      dData[idx + 3] = 255;

      let cityGlow = 0;
      if (isLand && absLat < 64) {
        for (let h = 0; h < URBAN_HUBS.length; h++) {
          const hub = URBAN_HUBS[h];
          let dLon = lon - hub.lon;
          if (dLon > 180) dLon -= 360;
          if (dLon < -180) dLon += 360;
          const dLat = lat - hub.lat;
          const distSq = dLon * dLon + dLat * dLat;
          const rSq = hub.radius * hub.radius;
          if (distSq < rSq * 2.5) {
            const radial = Math.exp(-distSq / (rSq * 0.65)) * hub.power;
            const clusterNoise = hash2(Math.floor(lon * 3.0), Math.floor(lat * 3.0));
            const fineStreets = hash2(Math.floor(lon * 8.0), Math.floor(lat * 8.0));
            const sparkle = clusterNoise > 0.28 ? 0.35 + fineStreets * 0.85 : 0.12;
            cityGlow = Math.max(cityGlow, radial * sparkle);
          }
        }
      }
      const glowClamped = Math.min(1, cityGlow * 1.35);
      nData[idx] = Math.round(255 * glowClamped);
      nData[idx + 1] = Math.round(196 * glowClamped);
      nData[idx + 2] = Math.round(112 * glowClamped);
      nData[idx + 3] = 255;

      const swirlX = (lon + 180) * 0.048 + Math.sin(lat * 0.075) * 1.6;
      const swirlY = (lat + 90) * 0.068;
      const cloudN = fbm(swirlX, swirlY, 5);
      const cloudAlpha = Math.max(0, Math.min(1, (cloudN - 0.46) * 2.9));
      cData[idx] = 235;
      cData[idx + 1] = 240;
      cData[idx + 2] = 248;
      cData[idx + 3] = Math.round(cloudAlpha * 210);
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  streetsCtx.putImageData(streetsImg, 0, 0);
  topoCtx.putImageData(topoImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  dispCtx.putImageData(dispImg, 0, 0);
  nightCtx.putImageData(nightImg, 0, 0);
  cloudCtx.putImageData(cloudImg, 0, 0);

  // Compute crisp Tangent-Space Topographic Normal Map via Sobel filter
  const normRgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const ym = Math.max(0, y - 1);
    const yp = Math.min(height - 1, y + 1);
    for (let x = 0; x < width; x++) {
      const xm = (x - 1 + width) % width;
      const xp = (x + 1) % width;
      const dx = (elevGrid[y * width + xm] - elevGrid[y * width + xp]) * 7.5;
      const dy = (elevGrid[ym * width + x] - elevGrid[yp * width + x]) * 7.5;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz);
      const idx = (y * width + x) * 4;
      normRgba[idx] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      normRgba[idx + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      normRgba[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      normRgba[idx + 3] = 255;
    }
  }
  const normalMap = new THREE.DataTexture(normRgba, width, height, THREE.RGBAFormat);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = Math.min(maxAnisotropy, 8);
  normalMap.needsUpdate = true;

  const configureTex = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = Math.min(maxAnisotropy, 8);
    tex.needsUpdate = true;
    return tex;
  };

  const albedoMap = configureTex(albedoCanvas, true);
  const streetsMap = configureTex(streetsCanvas, true);
  const topoNightMap = configureTex(topoCanvas, true);
  const roughnessMap = configureCanvasTexHelper(roughCanvas, false, maxAnisotropy);
  const displacementMap = configureTex(dispCanvas, false);
  const nightMap = configureTex(nightCanvas, true);
  const cloudMap = configureTex(cloudCanvas, true);

  return {
    albedoMap,
    streetsMap,
    topoNightMap,
    roughnessMap,
    normalMap,
    displacementMap,
    nightMap,
    cloudMap,
    dispose: () => {
      albedoMap.dispose();
      streetsMap.dispose();
      topoNightMap.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
      displacementMap.dispose();
      nightMap.dispose();
      cloudMap.dispose();
    },
  };
}

function configureCanvasTexHelper(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.needsUpdate = true;
  return tex;
}
