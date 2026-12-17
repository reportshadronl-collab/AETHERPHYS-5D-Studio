import * as THREE from 'three';

export interface PbrMapSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  metalnessMap?: THREE.Texture;
  emissiveMap?: THREE.Texture;
  dispose: () => void;
}

function hash2(x: number, y: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

function createNormalFromHeight(
  heightData: Float32Array,
  w: number,
  h: number,
  strength: number,
  maxAnisotropy: number
): THREE.DataTexture {
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const ym = (y - 1 + h) % h;
    const yp = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;

      const hL = heightData[y * w + xm];
      const hR = heightData[y * w + xp];
      const hU = heightData[ym * w + x];
      const hD = heightData[yp * w + x];

      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      rgba[idx] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      rgba[idx + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      rgba[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      rgba[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(rgba, w, h, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.needsUpdate = true;
  return tex;
}

function configureCanvasTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.needsUpdate = true;
  return tex;
}

export function createSidewalkPbr(maxAnisotropy: number): PbrMapSet {
  const size = 256;
  const aCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  aCanvas.width = rCanvas.width = size;
  aCanvas.height = rCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;

  const height = new Float32Array(size * size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  const cols = 8;
  const rows = 8;
  const tileW = size / cols;
  const tileH = size / rows;

  for (let y = 0; y < size; y++) {
    const rowIdx = Math.floor(y / tileH);
    const localY = y % tileH;
    const stagger = (rowIdx % 2) * (tileW * 0.5);
    for (let x = 0; x < size; x++) {
      const sx = (x + stagger) % size;
      const colIdx = Math.floor(sx / tileW);
      const localX = sx % tileW;

      const isGrout = localX < 2 || localY < 2 || localX > tileW - 1.5 || localY > tileH - 1.5;
      const stoneVar = hash2(colIdx + rowIdx * 13, rowIdx * 7);
      const grain = hash2(x * 0.7, y * 0.7) * 14 - 7;

      const idx = (y * size + x) * 4;
      if (isGrout) {
        aImg.data[idx] = 68;
        aImg.data[idx + 1] = 72;
        aImg.data[idx + 2] = 78;
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = 235;
        height[y * size + x] = 0.15;
      } else {
        const base = 118 + stoneVar * 26 + grain;
        aImg.data[idx] = Math.min(255, Math.max(0, base + 4));
        aImg.data[idx + 1] = Math.min(255, Math.max(0, base + 2));
        aImg.data[idx + 2] = Math.min(255, Math.max(0, base - 2));
        const rough = Math.round(168 + stoneVar * 40);
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rough;
        height[y * size + x] = 0.8 + stoneVar * 0.15 + grain * 0.004;
      }
      aImg.data[idx + 3] = rImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = configureCanvasTex(aCanvas, true, maxAnisotropy, 16, 16);
  const roughnessMap = configureCanvasTex(rCanvas, false, maxAnisotropy, 16, 16);
  const normalMap = createNormalFromHeight(height, size, size, 3.2, maxAnisotropy);
  normalMap.repeat.set(16, 16);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

export function createAsphaltPbr(maxAnisotropy: number): PbrMapSet {
  const size = 256;
  const aCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  aCanvas.width = rCanvas.width = size;
  aCanvas.height = rCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;

  const height = new Float32Array(size * size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const u = xOrYNorm(y, size);
    for (let x = 0; x < size; x++) {
      const v = xOrYNorm(x, size);
      const speckle = hash2(x, y);
      const coarse = hash2(Math.floor(x / 3), Math.floor(y / 3));

      // Subtle dual-wheel tire track polish grooves along normalized lane offsets
      const trackA = Math.exp(-Math.pow((v - 0.34) * 9.0, 2));
      const trackB = Math.exp(-Math.pow((v - 0.66) * 9.0, 2));
      const tireWear = Math.min(1, trackA + trackB);
      const tarCrack = hash2(Math.floor(x / 18), Math.floor(y / 14)) > 0.94 && (u * 7) % 1 < 0.14 ? 1 : 0;

      const val = Math.max(16, 36 + speckle * 20 + coarse * 10 - tireWear * 9 - tarCrack * 14);
      const idx = (y * size + x) * 4;
      aImg.data[idx] = val;
      aImg.data[idx + 1] = val + 2;
      aImg.data[idx + 2] = val + 5;
      aImg.data[idx + 3] = 255;

      // Tire ruts are noticeably smoother (polished aggregate), shoulders stay matte ~0.88
      const roughFloat = (198 + speckle * 46) * (1 - tireWear * 0.28) * (tarCrack ? 0.55 : 1.0);
      const rough = Math.max(70, Math.min(248, Math.round(roughFloat)));
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      height[y * size + x] = (speckle * 0.65 + coarse * 0.35) * (1 - tireWear * 0.35);
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = configureCanvasTex(aCanvas, true, maxAnisotropy, 12, 12);
  const roughnessMap = configureCanvasTex(rCanvas, false, maxAnisotropy, 12, 12);
  const normalMap = createNormalFromHeight(height, size, size, 2.5, maxAnisotropy);
  normalMap.repeat.set(12, 12);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

function xOrYNorm(coord: number, size: number): number {
  return coord / size;
}

export type FacadeStyle = 'classic' | 'modern' | 'tropical' | 'metro';

export function createFacadePbr(
  style: FacadeStyle,
  glowHex: number,
  maxAnisotropy: number
): PbrMapSet {
  const w = 512;
  const h = 512;
  const aCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  const mCanvas = document.createElement('canvas');
  const eCanvas = document.createElement('canvas');
  aCanvas.width = rCanvas.width = mCanvas.width = eCanvas.width = w;
  aCanvas.height = rCanvas.height = mCanvas.height = eCanvas.height = h;

  const aCtx = aCanvas.getContext('2d', { willReadFrequently: true })!;
  const rCtx = rCanvas.getContext('2d')!;
  const mCtx = mCanvas.getContext('2d')!;
  const eCtx = eCanvas.getContext('2d')!;
  const height = new Float32Array(w * h);

  const glowColor = new THREE.Color(glowHex);

  const wallBase =
    style === 'classic'
      ? '#d8c5a8'
      : style === 'tropical'
        ? '#e4d2b8'
        : style === 'modern'
          ? '#6e8199'
          : '#7d6b61';

  const trimBase =
    style === 'classic'
      ? '#b8a082'
      : style === 'tropical'
        ? '#c79f79'
        : style === 'modern'
          ? '#334155'
          : '#4b5563';

  aCtx.fillStyle = wallBase;
  aCtx.fillRect(0, 0, w, h);

  // Matte stone / architectural concrete walls: high roughness (~0.82-0.90), zero metalness (0.0)
  rCtx.fillStyle = style === 'modern' ? '#b8b8b8' : '#e4e4e4';
  rCtx.fillRect(0, 0, w, h);

  mCtx.fillStyle = '#000000';
  mCtx.fillRect(0, 0, w, h);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  height.fill(0.85);

  const cols = style === 'modern' ? 8 : style === 'metro' ? 7 : 6;
  const rows = style === 'modern' ? 12 : 10;
  const cellW = w / cols;
  const cellH = h / rows;

  // Vertical architectural pilasters (stone/concrete/anodized ribs between window bays)
  for (let c = 0; c <= cols; c++) {
    const px = Math.floor(c * cellW);
    aCtx.fillStyle = trimBase;
    aCtx.fillRect(px - (style === 'modern' ? 2 : 4), 0, style === 'modern' ? 4 : 8, h);
    rCtx.fillStyle = style === 'modern' ? '#7a7a7a' : '#dcdcdc';
    rCtx.fillRect(px - 3, 0, 6, h);
    mCtx.fillStyle = style === 'modern' ? '#585858' : '#000000';
    mCtx.fillRect(px - 3, 0, 6, h);
  }

  for (let r = 0; r < rows; r++) {
    const floorY = r * cellH;
    // Horizontal cornice / spandrel band per floor (extra ornate on classic/metro)
    const bandH = style === 'modern' ? 8 : style === 'metro' ? 10 : 9;
    aCtx.fillStyle = trimBase;
    aCtx.fillRect(0, floorY, w, bandH);
    if (style === 'classic' || style === 'tropical') {
      aCtx.fillStyle = 'rgba(255,255,255,0.14)';
      aCtx.fillRect(0, floorY + bandH, w, 2);
    }
    rCtx.fillStyle = style === 'modern' ? '#7a7a7a' : '#dedede';
    rCtx.fillRect(0, floorY, w, bandH);
    mCtx.fillStyle = style === 'modern' ? '#404040' : '#000000';
    mCtx.fillRect(0, floorY, w, bandH);

    for (let c = 0; c < cols; c++) {
      const cellX = c * cellW;
      const padX = style === 'modern' ? 3 : style === 'metro' ? 7 : 10;
      const padTop = style === 'modern' ? 9 : 11;
      const padBottom = style === 'modern' ? 4 : 8;

      const winX = Math.floor(cellX + padX);
      const winY = Math.floor(floorY + padTop);
      const winW = Math.floor(cellW - padX * 2);
      const winH = Math.floor(cellH - padTop - padBottom);

      // Window frame shadow & recessed glass
      aCtx.fillStyle = style === 'modern' ? '#1a2636' : '#263140';
      aCtx.fillRect(winX - 2, winY - 2, winW + 4, winH + 4);

      const tint = hash2(c + r * 11, style.length * 7);
      const glassGrad = aCtx.createLinearGradient(winX, winY, winX + winW * 0.35, winY + winH);
      if (style === 'modern') {
        glassGrad.addColorStop(0, tint > 0.55 ? '#6d99bf' : tint > 0.25 ? '#4c759c' : '#3a5d80');
        glassGrad.addColorStop(0.55, '#243c59');
        glassGrad.addColorStop(1, '#142336');
      } else if (style === 'metro') {
        glassGrad.addColorStop(0, tint > 0.5 ? '#4f6d8a' : '#3a526b');
        glassGrad.addColorStop(1, '#182433');
      } else {
        glassGrad.addColorStop(0, tint > 0.6 ? '#39526b' : '#293d52');
        glassGrad.addColorStop(1, '#131d29');
      }
      aCtx.fillStyle = glassGrad;
      aCtx.fillRect(winX, winY, winW, winH);

      // Mullion divider & shutter accent inside window
      aCtx.fillStyle = trimBase;
      aCtx.fillRect(winX + winW * 0.48, winY, 2, winH);
      if (style !== 'modern') {
        aCtx.fillRect(winX, winY + winH * 0.48, winW, 2);
        // Subtle window sill relief
        aCtx.fillStyle = '#e2d7c5';
        aCtx.fillRect(winX - 2, winY + winH, winW + 4, 3);
      }

      // Mirror-smooth reflective curtain-wall glass (roughness ~0.05, metalness ~0.90) vs matte stone (0.0)
      rCtx.fillStyle = '#0d0d0d'; // 13/255 ≈ 0.051 roughness
      rCtx.fillRect(winX, winY, winW, winH);
      mCtx.fillStyle = '#e6e6e6'; // 230/255 ≈ 0.90 metalness
      mCtx.fillRect(winX, winY, winW, winH);
      // Center mullion bar stays non-metallic & rougher so glass panes separate cleanly
      rCtx.fillStyle = '#888888';
      rCtx.fillRect(winX + winW * 0.48, winY, 2, winH);
      mCtx.fillStyle = '#1a1a1a';
      mCtx.fillRect(winX + winW * 0.48, winY, 2, winH);

      // Recessed height for normal map
      for (let py = winY; py < winY + winH; py++) {
        for (let px = winX; px < winX + winW; px++) {
          if (py >= 0 && py < h && px >= 0 && px < w) {
            height[py * w + px] = 0.18;
          }
        }
      }

      // Warm/cool night window glow (clustered office floors & residential apartments)
      const floorCluster = hash2(r * 2.3, style.length);
      const litRoll = hash2(c * 3.7 + r * 1.9, r * 5.7 + c);
      if (litRoll > (floorCluster > 0.5 ? 0.28 : 0.46)) {
        const lum = 0.48 + litRoll * 0.52;
        const warmShift = tint > 0.65 ? 0.92 : 1.06;
        const cr = Math.min(255, Math.round(glowColor.r * 255 * lum * warmShift));
        const cg = Math.min(255, Math.round(glowColor.g * 255 * lum));
        const cb = Math.min(255, Math.round(glowColor.b * 255 * lum * (2.0 - warmShift)));
        eCtx.fillStyle = `rgb(${cr},${cg},${cb})`;
        eCtx.fillRect(winX + 2, winY + 2, winW - 4, winH - 4);
      }
    }
  }

  // Masonry subtle noise over albedo
  const aImg = aCtx.getImageData(0, 0, w, h);
  for (let i = 0; i < w * h; i++) {
    const x = i % w;
    const y = Math.floor(i / w);
    const n = (hash2(x * 0.5, y * 0.5) - 0.5) * 14;
    const idx = i * 4;
    aImg.data[idx] = Math.min(255, Math.max(0, aImg.data[idx] + n));
    aImg.data[idx + 1] = Math.min(255, Math.max(0, aImg.data[idx + 1] + n));
    aImg.data[idx + 2] = Math.min(255, Math.max(0, aImg.data[idx + 2] + n));
  }
  aCtx.putImageData(aImg, 0, 0);

  const map = configureCanvasTex(aCanvas, true, maxAnisotropy, 1, 2);
  const roughnessMap = configureCanvasTex(rCanvas, false, maxAnisotropy, 1, 2);
  const metalnessMap = configureCanvasTex(mCanvas, false, maxAnisotropy, 1, 2);
  const emissiveMap = configureCanvasTex(eCanvas, true, maxAnisotropy, 1, 2);
  const normalMap = createNormalFromHeight(height, w, h, 3.6, maxAnisotropy);
  normalMap.repeat.set(1, 2);

  return {
    map,
    normalMap,
    roughnessMap,
    metalnessMap,
    emissiveMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      metalnessMap.dispose();
      emissiveMap.dispose();
    },
  };
}

export function createShopfrontPbr(glowHex: number, maxAnisotropy: number): PbrMapSet {
  const w = 512;
  const h = 128;
  const aCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  const mCanvas = document.createElement('canvas');
  const eCanvas = document.createElement('canvas');
  aCanvas.width = rCanvas.width = mCanvas.width = eCanvas.width = w;
  aCanvas.height = rCanvas.height = mCanvas.height = eCanvas.height = h;

  const aCtx = aCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const mCtx = mCanvas.getContext('2d')!;
  const eCtx = eCanvas.getContext('2d')!;
  const height = new Float32Array(w * h);
  height.fill(0.8);

  aCtx.fillStyle = '#3b3532';
  aCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, w, h);
  mCtx.fillStyle = '#000000';
  mCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  const glow = new THREE.Color(glowHex);
  const bays = 4;
  const bayW = w / bays;
  for (let b = 0; b < bays; b++) {
    const bx = b * bayW;
    // Awning stripe
    aCtx.fillStyle = b % 2 === 0 ? '#7c2d12' : '#1e3a5f';
    aCtx.fillRect(bx + 6, 12, bayW - 12, 18);

    // Warm shop display glass (metalness 0.85, roughness 0.05)
    aCtx.fillStyle = '#2d3748';
    aCtx.fillRect(bx + 12, 34, bayW - 24, 78);
    rCtx.fillStyle = '#0d0d0d';
    rCtx.fillRect(bx + 12, 34, bayW - 24, 78);
    mCtx.fillStyle = '#d9d9d9';
    mCtx.fillRect(bx + 12, 34, bayW - 24, 78);

    eCtx.fillStyle = `rgb(${Math.round(glow.r * 240)},${Math.round(glow.g * 210)},${Math.round(glow.b * 150)})`;
    eCtx.fillRect(bx + 16, 38, bayW - 32, 70);

    for (let py = 34; py < 112; py++) {
      for (let px = Math.floor(bx + 12); px < Math.floor(bx + bayW - 12); px++) {
        height[py * w + px] = 0.2;
      }
    }
  }

  const map = configureCanvasTex(aCanvas, true, maxAnisotropy, 1, 1);
  const roughnessMap = configureCanvasTex(rCanvas, false, maxAnisotropy, 1, 1);
  const metalnessMap = configureCanvasTex(mCanvas, false, maxAnisotropy, 1, 1);
  const emissiveMap = configureCanvasTex(eCanvas, true, maxAnisotropy, 1, 1);
  const normalMap = createNormalFromHeight(height, w, h, 3.0, maxAnisotropy);

  return {
    map,
    normalMap,
    roughnessMap,
    metalnessMap,
    emissiveMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      metalnessMap.dispose();
      emissiveMap.dispose();
    },
  };
}

export function createFabricPbr(baseHex: number, maxAnisotropy: number): PbrMapSet {
  const size = 128;
  const aCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  aCanvas.width = rCanvas.width = size;
  aCanvas.height = rCanvas.height = size;

  const aCtx = aCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const height = new Float32Array(size * size);
  const c = new THREE.Color(baseHex);

  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const twill = ((x + y) % 4 < 2 ? 0.08 : -0.05) + (hash2(x, y) - 0.5) * 0.06;
      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.min(255, Math.max(0, Math.round((c.r + twill) * 255)));
      aImg.data[idx + 1] = Math.min(255, Math.max(0, Math.round((c.g + twill) * 255)));
      aImg.data[idx + 2] = Math.min(255, Math.max(0, Math.round((c.b + twill) * 255)));
      aImg.data[idx + 3] = 255;

      const rough = Math.round(195 + twill * 140);
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.min(255, Math.max(120, rough));
      rImg.data[idx + 3] = 255;
      height[y * size + x] = 0.5 + twill * 2.0;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = configureCanvasTex(aCanvas, true, maxAnisotropy, 3, 3);
  const roughnessMap = configureCanvasTex(rCanvas, false, maxAnisotropy, 3, 3);
  const normalMap = createNormalFromHeight(height, size, size, 2.2, maxAnisotropy);
  normalMap.repeat.set(3, 3);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

export function createBarkPbr(maxAnisotropy: number): PbrMapSet {
  const size = 128;
  const aCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  aCanvas.width = rCanvas.width = size;
  aCanvas.height = rCanvas.height = size;

  const aCtx = aCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const height = new Float32Array(size * size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const furrow = Math.sin(x * 0.42 + Math.sin(y * 0.14) * 2.2) * 0.5 + 0.5;
      const grain = hash2(x, Math.floor(y * 0.4));
      const hVal = furrow * 0.7 + grain * 0.3;
      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.round(58 + hVal * 46);
      aImg.data[idx + 1] = Math.round(42 + hVal * 34);
      aImg.data[idx + 2] = Math.round(30 + hVal * 24);
      aImg.data[idx + 3] = 255;

      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = 235;
      rImg.data[idx + 3] = 255;
      height[y * size + x] = hVal;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = configureCanvasTex(aCanvas, true, maxAnisotropy, 2, 3);
  const roughnessMap = configureCanvasTex(rCanvas, false, maxAnisotropy, 2, 3);
  const normalMap = createNormalFromHeight(height, size, size, 3.8, maxAnisotropy);
  normalMap.repeat.set(2, 3);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

export function createOceanNormalMap(maxAnisotropy: number): THREE.DataTexture {
  const size = 256;
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const w1 = Math.sin(u * 3 + v * 2) * 0.35;
      const w2 = Math.cos(u * 5 - v * 4) * 0.25;
      const w3 = Math.sin(u * 9 + v * 7) * 0.12;
      height[y * size + x] = 0.5 + w1 + w2 + w3;
    }
  }
  const tex = createNormalFromHeight(height, size, size, 2.2, maxAnisotropy);
  tex.repeat.set(8, 8);
  return tex;
}

export function createCargoContainerPbr(maxAnisotropy: number): PbrMapSet {
  const size = 128;
  const aCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  aCanvas.width = rCanvas.width = size;
  aCanvas.height = rCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const height = new Float32Array(size * size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const rib = Math.sin((x / size) * Math.PI * 24) * 0.5 + 0.5;
      const idx = (y * size + x) * 4;
      const shade = Math.round(185 + rib * 55);
      aImg.data[idx] = shade;
      aImg.data[idx + 1] = shade;
      aImg.data[idx + 2] = shade;
      aImg.data[idx + 3] = 255;

      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.round(120 + (1 - rib) * 65);
      rImg.data[idx + 3] = 255;
      height[y * size + x] = rib;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = configureCanvasTex(aCanvas, true, maxAnisotropy, 1, 1);
  const roughnessMap = configureCanvasTex(rCanvas, false, maxAnisotropy, 1, 1);
  const normalMap = createNormalFromHeight(height, size, size, 3.0, maxAnisotropy);
  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

export function createParkTurfPbr(maxAnisotropy: number): PbrMapSet {
  const size = 256;
  const aCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  aCanvas.width = rCanvas.width = size;
  aCanvas.height = rCanvas.height = size;

  const aCtx = aCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const height = new Float32Array(size * size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const blade = hash2(x * 1.3, Math.floor(y * 0.5));
      const patch = hash2(Math.floor(x / 6), Math.floor(y / 6));
      const macro = Math.sin(x * 0.05) * Math.cos(y * 0.05) * 0.5 + 0.5;
      const idx = (y * size + x) * 4;
      const tone = 165 + blade * 48 + patch * 24 + macro * 18;
      aImg.data[idx] = Math.min(255, Math.round(tone * 0.88));
      aImg.data[idx + 1] = Math.min(255, Math.round(tone));
      aImg.data[idx + 2] = Math.min(255, Math.round(tone * 0.82));
      aImg.data[idx + 3] = 255;

      const rough = Math.round(188 + (1 - blade) * 52);
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;
      height[y * size + x] = blade * 0.65 + patch * 0.25 + macro * 0.1;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = configureCanvasTex(aCanvas, true, maxAnisotropy, 10, 10);
  const roughnessMap = configureCanvasTex(rCanvas, false, maxAnisotropy, 10, 10);
  const normalMap = createNormalFromHeight(height, size, size, 2.8, maxAnisotropy);
  normalMap.repeat.set(10, 10);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

export function createStoneTrimPbr(maxAnisotropy: number): PbrMapSet {
  const size = 128;
  const aCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  aCanvas.width = rCanvas.width = size;
  aCanvas.height = rCanvas.height = size;

  const aCtx = aCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const height = new Float32Array(size * size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const seamY = y % 32 < 2;
    for (let x = 0; x < size; x++) {
      const seamX = x % 64 < 2;
      const speckle = hash2(x * 0.8, y * 0.8);
      const val = seamX || seamY ? 138 : 196 + speckle * 38;
      const idx = (y * size + x) * 4;
      aImg.data[idx] = aImg.data[idx + 1] = aImg.data[idx + 2] = Math.min(255, Math.round(val));
      aImg.data[idx + 3] = 255;

      const rough = seamX || seamY ? 230 : Math.round(135 + speckle * 55);
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;
      height[y * size + x] = seamX || seamY ? 0.2 : 0.78 + speckle * 0.22;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = configureCanvasTex(aCanvas, true, maxAnisotropy, 3, 1);
  const roughnessMap = configureCanvasTex(rCanvas, false, maxAnisotropy, 3, 1);
  const normalMap = createNormalFromHeight(height, size, size, 3.1, maxAnisotropy);
  normalMap.repeat.set(3, 1);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

export function createRoofSurfacePbr(maxAnisotropy: number): PbrMapSet {
  const size = 128;
  const aCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  aCanvas.width = rCanvas.width = size;
  aCanvas.height = rCanvas.height = size;

  const aCtx = aCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const height = new Float32Array(size * size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const course = Math.floor(y / 16);
    const localY = (y % 16) / 16;
    for (let x = 0; x < size; x++) {
      const ridge = Math.sin((x + course * 8) * 0.39) * 0.5 + 0.5;
      const grain = hash2(x * 0.6, y * 0.6);
      const shade = 170 + ridge * 46 + (1 - localY) * 26 + grain * 14;
      const idx = (y * size + x) * 4;
      aImg.data[idx] = aImg.data[idx + 1] = aImg.data[idx + 2] = Math.min(255, Math.round(shade));
      aImg.data[idx + 3] = 255;

      const rough = Math.round(145 + grain * 55 + localY * 25);
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.min(255, rough);
      rImg.data[idx + 3] = 255;
      height[y * size + x] = ridge * 0.55 + (1 - localY) * 0.35 + grain * 0.1;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = configureCanvasTex(aCanvas, true, maxAnisotropy, 3, 3);
  const roughnessMap = configureCanvasTex(rCanvas, false, maxAnisotropy, 3, 3);
  const normalMap = createNormalFromHeight(height, size, size, 3.4, maxAnisotropy);
  normalMap.repeat.set(3, 3);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

export function createSoftGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 244, 214, 1.0)');
  grad.addColorStop(0.28, 'rgba(255, 214, 150, 0.55)');
  grad.addColorStop(0.65, 'rgba(255, 190, 110, 0.14)');
  grad.addColorStop(1, 'rgba(255, 180, 90, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// Bounded Shared GPU Texture & PBR Cache Pool (zero redundant Canvas/VRAM churn)
// ============================================================================

const sharedPbrMap = new Map<string, { raw: PbrMapSet; view: PbrMapSet }>();
const sharedSingleTexMap = new Map<string, THREE.Texture>();

function wrapSharedPbr(raw: PbrMapSet): PbrMapSet {
  return {
    map: raw.map,
    normalMap: raw.normalMap,
    roughnessMap: raw.roughnessMap,
    emissiveMap: raw.emissiveMap,
    dispose: () => {
      // Retained in bounded GPU texture pool until engine teardown or LRU eviction
    },
  };
}

function getOrCachePbr(key: string, maxEntries: number, factory: () => PbrMapSet): PbrMapSet {
  const existing = sharedPbrMap.get(key);
  if (existing) {
    // Refresh LRU order
    sharedPbrMap.delete(key);
    sharedPbrMap.set(key, existing);
    return existing.view;
  }

  if (sharedPbrMap.size >= maxEntries) {
    const oldestKey = sharedPbrMap.keys().next().value;
    if (oldestKey !== undefined) {
      const oldest = sharedPbrMap.get(oldestKey);
      oldest?.raw.dispose();
      sharedPbrMap.delete(oldestKey);
    }
  }

  const raw = factory();
  const view = wrapSharedPbr(raw);
  sharedPbrMap.set(key, { raw, view });
  return view;
}

function getOrCacheSingleTex<T extends THREE.Texture>(key: string, maxEntries: number, factory: () => T): T {
  const existing = sharedSingleTexMap.get(key);
  if (existing) {
    sharedSingleTexMap.delete(key);
    sharedSingleTexMap.set(key, existing);
    return existing as T;
  }

  if (sharedSingleTexMap.size >= maxEntries) {
    const oldestKey = sharedSingleTexMap.keys().next().value;
    if (oldestKey !== undefined) {
      sharedSingleTexMap.get(oldestKey)?.dispose();
      sharedSingleTexMap.delete(oldestKey);
    }
  }

  const tex = factory();
  sharedSingleTexMap.set(key, tex);
  return tex;
}

export function getSharedSidewalkPbr(maxAnisotropy: number): PbrMapSet {
  return getOrCachePbr('core:sidewalk', 18, () => {
    const pbr = createSidewalkPbr(maxAnisotropy);
    pbr.map.repeat.set(4, 4);
    pbr.normalMap.repeat.set(4, 4);
    pbr.roughnessMap.repeat.set(4, 4);
    return pbr;
  });
}

export function getSharedAsphaltPbr(maxAnisotropy: number): PbrMapSet {
  return getOrCachePbr('core:asphalt', 18, () => {
    const pbr = createAsphaltPbr(maxAnisotropy);
    pbr.map.repeat.set(60, 60);
    pbr.normalMap.repeat.set(60, 60);
    pbr.roughnessMap.repeat.set(60, 60);
    return pbr;
  });
}

export function getSharedParkTurfPbr(maxAnisotropy: number): PbrMapSet {
  return getOrCachePbr('core:parkTurf', 18, () => createParkTurfPbr(maxAnisotropy));
}

export function getSharedStoneTrimPbr(maxAnisotropy: number): PbrMapSet {
  return getOrCachePbr('core:stoneTrim', 18, () => createStoneTrimPbr(maxAnisotropy));
}

export function getSharedRoofSurfacePbr(maxAnisotropy: number): PbrMapSet {
  return getOrCachePbr('core:roofSurface', 18, () => createRoofSurfacePbr(maxAnisotropy));
}

export function getSharedBarkPbr(maxAnisotropy: number): PbrMapSet {
  return getOrCachePbr('core:bark', 18, () => createBarkPbr(maxAnisotropy));
}

export function getSharedFacadePbr(
  style: FacadeStyle,
  glowHex: number,
  maxAnisotropy: number
): PbrMapSet {
  return getOrCachePbr(`facade:${style}:${glowHex}`, 18, () =>
    createFacadePbr(style, glowHex, maxAnisotropy)
  );
}

export function getSharedShopfrontPbr(glowHex: number, maxAnisotropy: number): PbrMapSet {
  return getOrCachePbr(`shop:${glowHex}`, 18, () =>
    createShopfrontPbr(glowHex, maxAnisotropy)
  );
}

export function getSharedOceanNormalMap(maxAnisotropy: number): THREE.DataTexture {
  return getOrCacheSingleTex('single:oceanNormal', 24, () => createOceanNormalMap(maxAnisotropy));
}

export function getSharedSoftGlowTexture(): THREE.CanvasTexture {
  return getOrCacheSingleTex('single:softGlow', 24, () => createSoftGlowTexture());
}

export function getSharedCloudWispTexture(): THREE.CanvasTexture {
  return getOrCacheSingleTex('single:cloudWisp', 24, () => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);

    // Multi-lobe asymmetric cumulus billboard alpha (flat bottom, billowy crown)
    const lobes = [
      { x: 0.5, y: 0.46, r: 0.36, a: 0.44 },
      { x: 0.31, y: 0.54, r: 0.28, a: 0.36 },
      { x: 0.69, y: 0.55, r: 0.27, a: 0.34 },
      { x: 0.42, y: 0.36, r: 0.24, a: 0.30 },
      { x: 0.59, y: 0.40, r: 0.22, a: 0.28 },
    ];
    for (const lb of lobes) {
      const cx = lb.x * size;
      const cy = lb.y * size;
      const rad = lb.r * size;
      const grad = ctx.createRadialGradient(cx, cy - rad * 0.12, rad * 0.08, cx, cy, rad);
      grad.addColorStop(0, `rgba(255, 255, 255, ${lb.a})`);
      grad.addColorStop(0.55, `rgba(244, 248, 255, ${lb.a * 0.55})`);
      grad.addColorStop(1, 'rgba(240, 246, 255, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  });
}

export function getSharedAwningStripeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  return getOrCacheSingleTex('single:awningStripe', 24, () => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const stripes = 8;
    const w = canvas.width / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#f8fafc' : '#94a3b8';
      ctx.fillRect(i * w, 0, w, canvas.height);
    }
    ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.fillRect(0, canvas.height - 16, canvas.width, 16);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(maxAnisotropy, 4);
    tex.needsUpdate = true;
    return tex;
  });
}

export function getSharedShopSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  accentHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const key = `sign:${title}:${subtitle}:${bgHex}:${accentHex}`;
  return getOrCacheSingleTex(key, 24, () => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 112);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 256, 52);

    ctx.fillStyle = accentHex;
    ctx.font = '600 22px sans-serif';
    ctx.fillText(subtitle, 256, 94);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(maxAnisotropy, 4);
    tex.needsUpdate = true;
    return tex;
  });
}

export function getSharedPbrCacheCount(): number {
  let textures = sharedSingleTexMap.size;
  for (const entry of sharedPbrMap.values()) {
    textures += entry.raw.emissiveMap ? 4 : 3;
  }
  return textures;
}

export function disposeAllSharedPbrTextures(): void {
  for (const entry of sharedPbrMap.values()) {
    entry.raw.dispose();
  }
  sharedPbrMap.clear();
  for (const tex of sharedSingleTexMap.values()) {
    tex.dispose();
  }
  sharedSingleTexMap.clear();
}
