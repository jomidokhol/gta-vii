import * as THREE from 'three';

export interface ProceduralTextureSet {
  terrainDetailAlbedo: THREE.CanvasTexture;
  terrainNormal: THREE.CanvasTexture;
  terrainRoughness: THREE.CanvasTexture;
  barkAlbedo: THREE.CanvasTexture;
  barkNormal: THREE.CanvasTexture;
  foliageAlpha: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  waterfallFoam: THREE.CanvasTexture;
  softParticle: THREE.CanvasTexture;
  rainStreak: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  rippleRing: THREE.CanvasTexture;
  godRayBeam: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function hash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function tileNoise(x: number, y: number, period: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((yi % period) + period) % period;
  const y1 = (y0 + 1) % period;
  const a = hash(x0, y0);
  const b = hash(x1, y0);
  const c = hash(x0, y1);
  const d = hash(x1, y1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function heightToNormal(
  heights: Float32Array,
  size: number,
  strength: number,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const all: THREE.Texture[] = [];
  const register = (t: THREE.CanvasTexture, repeatX = 1, repeatY = 1, srgb = false) => {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = Math.min(8, maxAnisotropy);
    t.needsUpdate = true;
    all.push(t);
    return t;
  };

  // 1. Terrain micro-detail heightfield -> albedo grain, normal & roughness maps
  const tSize = 256;
  const tHeights = new Float32Array(tSize * tSize);
  const [tdCanvas, tdCtx] = makeCanvas(tSize, tSize);
  const [trCanvas, trCtx] = makeCanvas(tSize, tSize);
  const tdImg = tdCtx.createImageData(tSize, tSize);
  const trImg = trCtx.createImageData(tSize, tSize);
  for (let y = 0; y < tSize; y++) {
    for (let x = 0; x < tSize; x++) {
      const u = x / tSize;
      const v = y / tSize;
      const h =
        tileNoise(u * 6, v * 6, 6) * 0.48 +
        tileNoise(u * 16, v * 16, 16) * 0.30 +
        tileNoise(u * 40, v * 40, 40) * 0.14 +
        tileNoise(u * 80, v * 80, 80) * 0.08;
      tHeights[y * tSize + x] = h;
      const i = (y * tSize + x) * 4;
      const lum = Math.round(196 + h * 58);
      tdImg.data[i] = lum;
      tdImg.data[i + 1] = lum;
      tdImg.data[i + 2] = Math.round(lum * 0.98);
      tdImg.data[i + 3] = 255;

      const rough = Math.round(188 + (1 - h) * 62);
      trImg.data[i] = rough;
      trImg.data[i + 1] = rough;
      trImg.data[i + 2] = rough;
      trImg.data[i + 3] = 255;
    }
  }
  tdCtx.putImageData(tdImg, 0, 0);
  trCtx.putImageData(trImg, 0, 0);
  const terrainDetailAlbedo = register(new THREE.CanvasTexture(tdCanvas), 18, 18, true);
  const terrainRoughness = register(new THREE.CanvasTexture(trCanvas), 18, 18, false);
  const terrainNormal = heightToNormal(tHeights, tSize, 6.0);
  terrainNormal.repeat.set(18, 18);
  terrainNormal.anisotropy = Math.min(8, maxAnisotropy);
  all.push(terrainNormal);

  // 2. Bark PBR maps
  const bSize = 128;
  const bHeights = new Float32Array(bSize * bSize);
  const [bCanvas, bCtx] = makeCanvas(bSize, bSize);
  const bImg = bCtx.createImageData(bSize, bSize);
  for (let y = 0; y < bSize; y++) {
    for (let x = 0; x < bSize; x++) {
      const u = x / bSize;
      const v = y / bSize;
      const ridge =
        tileNoise(u * 14, v * 3, 14) * 0.65 +
        tileNoise(u * 28, v * 6, 28) * 0.35;
      bHeights[y * bSize + x] = ridge;
      const i = (y * bSize + x) * 4;
      bImg.data[i] = Math.round(62 + ridge * 52);
      bImg.data[i + 1] = Math.round(48 + ridge * 40);
      bImg.data[i + 2] = Math.round(36 + ridge * 30);
      bImg.data[i + 3] = 255;
    }
  }
  bCtx.putImageData(bImg, 0, 0);
  const barkAlbedo = register(new THREE.CanvasTexture(bCanvas), 2, 3, true);
  const barkNormal = heightToNormal(bHeights, bSize, 8.0);
  barkNormal.repeat.set(2, 3);
  all.push(barkNormal);

  // 3. Soft radial foliage sprite
  const [fCanvas, fCtx] = makeCanvas(128, 128);
  fCtx.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2 + hash(i, 3) * 0.3;
    const rad = 20 + hash(i, 7) * 28;
    const cx = 64 + Math.cos(ang) * rad * 0.72;
    const cy = 64 + Math.sin(ang) * rad * 0.72;
    const g = fCtx.createRadialGradient(cx, cy, 2, cx, cy, 24);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.65, 'rgba(220,235,220,0.85)');
    g.addColorStop(1, 'rgba(180,210,180,0)');
    fCtx.fillStyle = g;
    fCtx.beginPath();
    fCtx.arc(cx, cy, 24, 0, Math.PI * 2);
    fCtx.fill();
  }
  const foliageAlpha = new THREE.CanvasTexture(fCanvas);
  foliageAlpha.colorSpace = THREE.SRGBColorSpace;
  all.push(foliageAlpha);

  // 4. Water ripple normal map (seamless animated normals)
  const wSize = 256;
  const wHeights = new Float32Array(wSize * wSize);
  for (let y = 0; y < wSize; y++) {
    for (let x = 0; x < wSize; x++) {
      const u = (x / wSize) * Math.PI * 2;
      const v = (y / wSize) * Math.PI * 2;
      const n =
        Math.sin(u * 3 + v * 2) * 0.28 +
        Math.cos(u * 5 - v * 4) * 0.20 +
        Math.sin(u * 8 + v * 7) * 0.14 +
        tileNoise((x / wSize) * 14, (y / wSize) * 14, 14) * 0.45 +
        tileNoise((x / wSize) * 28, (y / wSize) * 28, 28) * 0.22;
      wHeights[y * wSize + x] = n;
    }
  }
  const waterNormal = heightToNormal(wHeights, wSize, 4.2);
  waterNormal.repeat.set(8, 8);
  waterNormal.anisotropy = Math.min(8, maxAnisotropy);
  all.push(waterNormal);

  // 5. Waterfall vertical streaked foam texture
  const [wfCanvas, wfCtx] = makeCanvas(256, 256);
  wfCtx.fillStyle = 'rgba(220,242,250,0.08)';
  wfCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 160; i++) {
    const x = hash(i, 11) * 256;
    const y = hash(i, 19) * 256;
    const w = 1.5 + hash(i, 23) * 8;
    const h = 40 + hash(i, 29) * 120;
    const alpha = 0.22 + hash(i, 37) * 0.52;
    const grad = wfCtx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.35, `rgba(240,250,255,${alpha})`);
    grad.addColorStop(0.7, `rgba(215,240,252,${alpha * 0.85})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    wfCtx.fillStyle = grad;
    wfCtx.fillRect(x - w / 2, y, w, h);
    // Seamless vertical wrap
    wfCtx.fillRect(x - w / 2, y - 256, w, h);
  }
  const waterfallFoam = register(new THREE.CanvasTexture(wfCanvas), 1, 1, true);

  // 6. Soft glowing particle (mist / snow / pollen / firefly)
  const [pCanvas, pCtx] = makeCanvas(64, 64);
  const pg = pCtx.createRadialGradient(32, 32, 1, 32, 32, 31);
  pg.addColorStop(0, 'rgba(255,255,255,1)');
  pg.addColorStop(0.35, 'rgba(245,250,255,0.65)');
  pg.addColorStop(0.7, 'rgba(220,235,250,0.18)');
  pg.addColorStop(1, 'rgba(255,255,255,0)');
  pCtx.fillStyle = pg;
  pCtx.fillRect(0, 0, 64, 64);
  const softParticle = new THREE.CanvasTexture(pCanvas);
  softParticle.colorSpace = THREE.SRGBColorSpace;
  all.push(softParticle);

  // 7. Rain streak texture
  const [rCanvas, rCtx] = makeCanvas(16, 64);
  const rg = rCtx.createLinearGradient(8, 0, 8, 64);
  rg.addColorStop(0, 'rgba(210,230,255,0)');
  rg.addColorStop(0.4, 'rgba(220,238,255,0.65)');
  rg.addColorStop(0.9, 'rgba(240,248,255,0.92)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  rCtx.fillStyle = rg;
  rCtx.fillRect(6, 0, 4, 64);
  const rainStreak = new THREE.CanvasTexture(rCanvas);
  rainStreak.colorSpace = THREE.SRGBColorSpace;
  all.push(rainStreak);

  // 8. Soft radial contact shadow decal
  const [csCanvas, csCtx] = makeCanvas(128, 128);
  const csg = csCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  csg.addColorStop(0, 'rgba(8,14,20,0.58)');
  csg.addColorStop(0.55, 'rgba(8,14,20,0.22)');
  csg.addColorStop(1, 'rgba(8,14,20,0)');
  csCtx.fillStyle = csg;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csCanvas);
  all.push(contactShadow);

  // 9. Water ripple ring
  const [rpCanvas, rpCtx] = makeCanvas(128, 128);
  const rpg = rpCtx.createRadialGradient(64, 64, 24, 64, 64, 60);
  rpg.addColorStop(0, 'rgba(255,255,255,0)');
  rpg.addColorStop(0.52, 'rgba(230,248,255,0.62)');
  rpg.addColorStop(0.68, 'rgba(255,255,255,0.85)');
  rpg.addColorStop(0.84, 'rgba(210,238,250,0.22)');
  rpg.addColorStop(1, 'rgba(255,255,255,0)');
  rpCtx.fillStyle = rpg;
  rpCtx.fillRect(0, 0, 128, 128);
  const rippleRing = new THREE.CanvasTexture(rpCanvas);
  rippleRing.colorSpace = THREE.SRGBColorSpace;
  all.push(rippleRing);

  // 10. Volumetric god-ray beam sprite
  const [grCanvas, grCtx] = makeCanvas(128, 256);
  const grg = grCtx.createLinearGradient(0, 0, 0, 256);
  grg.addColorStop(0, 'rgba(255,245,220,0)');
  grg.addColorStop(0.18, 'rgba(255,240,210,0.28)');
  grg.addColorStop(0.68, 'rgba(255,232,195,0.12)');
  grg.addColorStop(1, 'rgba(255,228,185,0)');
  grCtx.fillStyle = grg;
  grCtx.fillRect(0, 0, 128, 256);
  // Horizontal soft falloff mask
  grCtx.globalCompositeOperation = 'destination-in';
  const grMask = grCtx.createLinearGradient(0, 0, 128, 0);
  grMask.addColorStop(0, 'rgba(0,0,0,0)');
  grMask.addColorStop(0.5, 'rgba(0,0,0,1)');
  grMask.addColorStop(1, 'rgba(0,0,0,0)');
  grCtx.fillStyle = grMask;
  grCtx.fillRect(0, 0, 128, 256);
  const godRayBeam = new THREE.CanvasTexture(grCanvas);
  godRayBeam.colorSpace = THREE.SRGBColorSpace;
  all.push(godRayBeam);

  return {
    terrainDetailAlbedo,
    terrainNormal,
    terrainRoughness,
    barkAlbedo,
    barkNormal,
    foliageAlpha,
    waterNormal,
    waterfallFoam,
    softParticle,
    rainStreak,
    contactShadow,
    rippleRing,
    godRayBeam,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
