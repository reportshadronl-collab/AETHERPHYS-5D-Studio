import * as THREE from 'three';

export interface ProceduralTexturePack {
  limestoneColor: THREE.CanvasTexture;
  limestoneNormal: THREE.CanvasTexture;
  limestoneRoughness: THREE.CanvasTexture;
  hullColor: THREE.CanvasTexture;
  solarCellColor: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  sprayPuff: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function finishTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeat = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (repeat !== 1) tex.repeat.set(repeat, repeat);
  tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

function heightFieldToNormalCanvas(heights: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const i = (y * size + x) * 4;
      d[i] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTexturePack {
  const rand = seededRand(4217);

  // 1. Limestone / Coastal Sandstone layered albedo, normal & roughness
  const stoneSize = 256;
  const [sc, sctx] = makeCanvas(stoneSize);
  const [rc, rctx] = makeCanvas(stoneSize);
  const hField = new Float32Array(stoneSize * stoneSize);

  const sImg = sctx.createImageData(stoneSize, stoneSize);
  const rImg = rctx.createImageData(stoneSize, stoneSize);
  for (let y = 0; y < stoneSize; y++) {
    const strata = Math.sin((y / stoneSize) * Math.PI * 16) * 0.5 + 0.5;
    for (let x = 0; x < stoneSize; x++) {
      const nx = x / stoneSize;
      const ny = y / stoneSize;
      const wave =
        Math.sin(nx * Math.PI * 8 + strata * 1.4) * 0.35 +
        Math.cos(ny * Math.PI * 14 - nx * Math.PI * 6) * 0.35 +
        Math.sin((nx + ny) * Math.PI * 22) * 0.15 +
        (rand() - 0.5) * 0.25;
      const h = THREE.MathUtils.clamp(0.5 + wave * 0.35 + (strata - 0.5) * 0.2, 0, 1);
      hField[y * stoneSize + x] = h;

      const idx = (y * stoneSize + x) * 4;
      const shade = 212 + Math.round((h - 0.5) * 58);
      sImg.data[idx] = Math.min(255, shade + 8);
      sImg.data[idx + 1] = Math.min(255, shade);
      sImg.data[idx + 2] = Math.max(0, shade - 14);
      sImg.data[idx + 3] = 255;

      const rough = THREE.MathUtils.clamp(Math.round(205 - (h - 0.5) * 55), 145, 245);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;
    }
  }
  sctx.putImageData(sImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);
  const nCanvas = heightFieldToNormalCanvas(hField, stoneSize, 2.4);

  const limestoneColor = finishTexture(sc, true, maxAnisotropy, 10);
  const limestoneNormal = finishTexture(nCanvas, false, maxAnisotropy, 10);
  const limestoneRoughness = finishTexture(rc, false, maxAnisotropy, 10);

  // 2. Hero porcelain-ivory hull livery texture
  const [hc, hctx] = makeCanvas(256);
  const hg = hctx.createLinearGradient(0, 0, 0, 256);
  hg.addColorStop(0, '#f7f4ec');
  hg.addColorStop(0.52, '#ebe4d6');
  hg.addColorStop(1, '#dcd2be');
  hctx.fillStyle = hg;
  hctx.fillRect(0, 0, 256, 256);
  hctx.strokeStyle = 'rgba(130, 114, 92, 0.25)';
  hctx.lineWidth = 2;
  hctx.beginPath();
  hctx.moveTo(0, 72);
  hctx.lineTo(256, 72);
  hctx.moveTo(0, 184);
  hctx.lineTo(256, 184);
  hctx.stroke();
  hctx.fillStyle = '#cf4a33';
  hctx.fillRect(0, 116, 256, 20);
  hctx.fillStyle = '#c89b46';
  hctx.fillRect(0, 138, 256, 5);
  const hullColor = finishTexture(hc, true, maxAnisotropy);

  // 3. Solar cell wing inlay pattern (deep Aegean sapphire with gold busbars)
  const [solC, solCtx] = makeCanvas(256);
  solCtx.fillStyle = '#0f2744';
  solCtx.fillRect(0, 0, 256, 256);
  solCtx.strokeStyle = '#1d4f80';
  solCtx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 32) {
    solCtx.beginPath();
    solCtx.moveTo(i, 0);
    solCtx.lineTo(i, 256);
    solCtx.stroke();
    solCtx.beginPath();
    solCtx.moveTo(0, i);
    solCtx.lineTo(256, i);
    solCtx.stroke();
  }
  solCtx.strokeStyle = '#d4a64a';
  solCtx.lineWidth = 2.5;
  for (let i = 16; i < 256; i += 64) {
    solCtx.beginPath();
    solCtx.moveTo(i, 0);
    solCtx.lineTo(i, 256);
    solCtx.stroke();
  }
  const solarCellColor = finishTexture(solC, true, maxAnisotropy);

  // 4. Soft radial contact shadow decal
  const [shc, shctx] = makeCanvas(128);
  const shg = shctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  shg.addColorStop(0, 'rgba(7, 22, 36, 0.56)');
  shg.addColorStop(0.55, 'rgba(7, 22, 36, 0.24)');
  shg.addColorStop(1, 'rgba(7, 22, 36, 0)');
  shctx.fillStyle = shg;
  shctx.fillRect(0, 0, 128, 128);
  const contactShadow = finishTexture(shc, true, maxAnisotropy);
  contactShadow.wrapS = THREE.ClampToEdgeWrapping;
  contactShadow.wrapT = THREE.ClampToEdgeWrapping;

  // 5. Soft spray / mist puff sprite
  const [pc, pctx] = makeCanvas(64);
  const pg = pctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  pg.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
  pg.addColorStop(0.45, 'rgba(235, 250, 255, 0.55)');
  pg.addColorStop(1, 'rgba(255, 255, 255, 0)');
  pctx.fillStyle = pg;
  pctx.fillRect(0, 0, 64, 64);
  const sprayPuff = finishTexture(pc, true, maxAnisotropy);
  sprayPuff.wrapS = THREE.ClampToEdgeWrapping;
  sprayPuff.wrapT = THREE.ClampToEdgeWrapping;

  return {
    limestoneColor,
    limestoneNormal,
    limestoneRoughness,
    hullColor,
    solarCellColor,
    contactShadow,
    sprayPuff,
    dispose: () => {
      limestoneColor.dispose();
      limestoneNormal.dispose();
      limestoneRoughness.dispose();
      hullColor.dispose();
      solarCellColor.dispose();
      contactShadow.dispose();
      sprayPuff.dispose();
    },
  };
}
