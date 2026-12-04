import * as THREE from 'three';

export interface ProceduralTextureSet {
  terrainAlbedo: THREE.CanvasTexture;
  terrainNormal: THREE.CanvasTexture;
  terrainRoughness: THREE.CanvasTexture;
  barkAlbedo: THREE.CanvasTexture;
  barkNormal: THREE.CanvasTexture;
  rockAlbedo: THREE.CanvasTexture;
  rockNormal: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  waterCaustics: THREE.CanvasTexture;
  flashlightCookie: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  moteSprite: THREE.CanvasTexture;
  fireSprite: THREE.CanvasTexture;
  smokeSprite: THREE.CanvasTexture;
  dispose: () => void;
}

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function tileableValueNoise(x: number, y: number, period: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;

  const a = hash2d(x0, y0);
  const b = hash2d(x1, y0);
  const c = hash2d(x0, y1);
  const d = hash2d(x1, y1);

  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function configureTexture(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  maxAnisotropy: number,
  repeat = 1,
): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a seamless tangent-space RGB Normal Map canvas from a [0..1] tileable heightfield buffer
 */
function buildNormalMapFromHeightfield(
  heights: Float32Array,
  size: number,
  strength: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const mask = size - 1;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = heights[y * size + ((x + size - 1) & mask)];
      const hR = heights[y * size + ((x + 1) & mask)];
      const hD = heights[((y + size - 1) & mask) * size + x];
      const hU = heights[((y + 1) & mask) * size + x];
      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const len = Math.sqrt(dx * dx + dy * dy + 1.0);
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.floor(((dx / len) * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.floor(((dy / len) * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.floor(((1.0 / len) * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const SIZE = 256;

  // 1. Terrain Albedo + PBR Normal Map + Roughness Map
  const terrainCanvas = document.createElement('canvas');
  terrainCanvas.width = SIZE;
  terrainCanvas.height = SIZE;
  const tCtx = terrainCanvas.getContext('2d')!;
  const tImg = tCtx.createImageData(SIZE, SIZE);

  const terrainRoughCanvas = document.createElement('canvas');
  terrainRoughCanvas.width = SIZE;
  terrainRoughCanvas.height = SIZE;
  const trCtx = terrainRoughCanvas.getContext('2d')!;
  const trImg = trCtx.createImageData(SIZE, SIZE);

  const terrainH = new Float32Array(SIZE * SIZE);

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const idx = (y * SIZE + x) * 4;
      const n1 = tileableValueNoise(x / 16, y / 16, 16);
      const n2 = tileableValueNoise(x / 8, y / 8, 32);
      const n3 = tileableValueNoise(x / 3, y / 3, 85);
      const micro = hash2d(x, y) * 0.14;
      const val = Math.floor(175 + (n1 * 0.45 + n2 * 0.35 + n3 * 0.2 - 0.5) * 72 + micro * 28);
      const clamped = Math.max(120, Math.min(255, val));
      tImg.data[idx] = clamped;
      tImg.data[idx + 1] = clamped;
      tImg.data[idx + 2] = clamped;
      tImg.data[idx + 3] = 255;

      const h = n2 * 0.55 + n3 * 0.3 + micro;
      terrainH[y * SIZE + x] = h;

      const rough = Math.max(150, Math.min(248, Math.floor(190 + (1 - h) * 58)));
      trImg.data[idx] = rough;
      trImg.data[idx + 1] = rough;
      trImg.data[idx + 2] = rough;
      trImg.data[idx + 3] = 255;
    }
  }
  tCtx.putImageData(tImg, 0, 0);
  trCtx.putImageData(trImg, 0, 0);

  const terrainAlbedo = configureTexture(new THREE.CanvasTexture(terrainCanvas), true, maxAniso, 8);
  const terrainNormal = configureTexture(
    new THREE.CanvasTexture(buildNormalMapFromHeightfield(terrainH, SIZE, 3.2)),
    false,
    maxAniso,
    8,
  );
  const terrainRoughness = configureTexture(new THREE.CanvasTexture(terrainRoughCanvas), false, maxAniso, 8);

  // 2. Pine Bark Albedo + Tangent-Space Normal Map
  const barkCanvas = document.createElement('canvas');
  barkCanvas.width = SIZE;
  barkCanvas.height = SIZE;
  const bCtx = barkCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(SIZE, SIZE);
  const barkH = new Float32Array(SIZE * SIZE);

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const idx = (y * SIZE + x) * 4;
      const streak = tileableValueNoise(x / 6, y / 28, 42);
      const ridge = tileableValueNoise(x / 3, y / 12, 85);
      const fissure = Math.pow(streak, 1.8) * 0.65 + ridge * 0.35;
      bImg.data[idx] = Math.floor(62 + fissure * 56);
      bImg.data[idx + 1] = Math.floor(44 + fissure * 40);
      bImg.data[idx + 2] = Math.floor(34 + fissure * 28);
      bImg.data[idx + 3] = 255;
      barkH[y * SIZE + x] = fissure;
    }
  }
  bCtx.putImageData(bImg, 0, 0);

  const barkAlbedo = configureTexture(new THREE.CanvasTexture(barkCanvas), true, maxAniso, 2);
  const barkNormal = configureTexture(
    new THREE.CanvasTexture(buildNormalMapFromHeightfield(barkH, SIZE, 4.2)),
    false,
    maxAniso,
    2,
  );

  // 3. Granite Rock Albedo + Tangent-Space Normal Map
  const rockCanvas = document.createElement('canvas');
  rockCanvas.width = SIZE;
  rockCanvas.height = SIZE;
  const rCtx = rockCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(SIZE, SIZE);
  const rockH = new Float32Array(SIZE * SIZE);

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const idx = (y * SIZE + x) * 4;
      const n1 = tileableValueNoise(x / 20, y / 20, 12);
      const n2 = tileableValueNoise(x / 7, y / 7, 36);
      const speckle = hash2d(x, y) * 0.18;
      const g = n1 * 0.5 + n2 * 0.35 + speckle;
      rImg.data[idx] = Math.floor(110 + g * 85);
      rImg.data[idx + 1] = Math.floor(113 + g * 84);
      rImg.data[idx + 2] = Math.floor(116 + g * 82);
      rImg.data[idx + 3] = 255;
      rockH[y * SIZE + x] = g;
    }
  }
  rCtx.putImageData(rImg, 0, 0);

  const rockAlbedo = configureTexture(new THREE.CanvasTexture(rockCanvas), true, maxAniso, 2);
  const rockNormal = configureTexture(
    new THREE.CanvasTexture(buildNormalMapFromHeightfield(rockH, SIZE, 3.8)),
    false,
    maxAniso,
    2,
  );

  // 4. Water Normal / Ripple Map
  const waterH = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      waterH[y * SIZE + x] =
        tileableValueNoise(x / 16, y / 16, 16) * 0.6 +
        tileableValueNoise(x / 8, y / 8, 32) * 0.4;
    }
  }
  const waterNormal = configureTexture(
    new THREE.CanvasTexture(buildNormalMapFromHeightfield(waterH, SIZE, 2.5)),
    false,
    maxAniso,
    6,
  );

  // 4b. Seamless Voronoi-like Water Caustics Texture
  const causticCanvas = document.createElement('canvas');
  causticCanvas.width = SIZE;
  causticCanvas.height = SIZE;
  const cCtx = causticCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(SIZE, SIZE);
  const cellCount = 26;
  const ptsX = new Float32Array(cellCount);
  const ptsY = new Float32Array(cellCount);
  for (let i = 0; i < cellCount; i++) {
    ptsX[i] = hash2d(i * 1.7 + 3, 9.1);
    ptsY[i] = hash2d(4.3, i * 2.3 + 7);
  }
  for (let y = 0; y < SIZE; y++) {
    const py = y / SIZE;
    for (let x = 0; x < SIZE; x++) {
      const px = x / SIZE;
      let d1 = 10;
      let d2 = 10;
      for (let i = 0; i < cellCount; i++) {
        let dx = Math.abs(px - ptsX[i]);
        let dy = Math.abs(py - ptsY[i]);
        if (dx > 0.5) dx = 1 - dx;
        if (dy > 0.5) dy = 1 - dy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < d1) {
          d2 = d1;
          d1 = dist;
        } else if (dist < d2) {
          d2 = dist;
        }
      }
      const edge = Math.max(0, 1 - (d2 - d1) * 14.5);
      const web = Math.pow(edge, 2.2) * 0.92 + Math.pow(Math.max(0, 1 - d1 * 6.0), 3.0) * 0.14;
      const val = Math.min(255, Math.floor(web * 255));
      const idx = (y * SIZE + x) * 4;
      cImg.data[idx] = Math.floor(val * 0.72);
      cImg.data[idx + 1] = Math.floor(val * 0.96);
      cImg.data[idx + 2] = val;
      cImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  const waterCaustics = configureTexture(new THREE.CanvasTexture(causticCanvas), false, maxAniso, 1);

  // 4c. Tactical Flashlight Collimated Lens Cookie Texture
  const flashCanvas = document.createElement('canvas');
  flashCanvas.width = 256;
  flashCanvas.height = 256;
  const flCtx = flashCanvas.getContext('2d')!;
  flCtx.fillStyle = '#000000';
  flCtx.fillRect(0, 0, 256, 256);
  const flGrad = flCtx.createRadialGradient(128, 128, 2, 128, 128, 122);
  flGrad.addColorStop(0, 'rgba(255, 252, 240, 1)');
  flGrad.addColorStop(0.24, 'rgba(255, 246, 218, 0.96)');
  flGrad.addColorStop(0.42, 'rgba(255, 232, 188, 0.45)');
  flGrad.addColorStop(0.56, 'rgba(255, 224, 175, 0.54)');
  flGrad.addColorStop(0.78, 'rgba(220, 215, 195, 0.18)');
  flGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  flCtx.fillStyle = flGrad;
  flCtx.fillRect(0, 0, 256, 256);
  const flashlightCookie = new THREE.CanvasTexture(flashCanvas);
  flashlightCookie.colorSpace = THREE.SRGBColorSpace;
  flashlightCookie.needsUpdate = true;

  // 5. Soft Radial Contact Shadow Texture
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sCtx = shadowCanvas.getContext('2d')!;
  const grad = sCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(6, 10, 8, 0.72)');
  grad.addColorStop(0.55, 'rgba(6, 10, 8, 0.28)');
  grad.addColorStop(1, 'rgba(6, 10, 8, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  contactShadow.needsUpdate = true;

  // 6. Dust / Snow / Firefly Mote Sprite
  const moteCanvas = document.createElement('canvas');
  moteCanvas.width = 64;
  moteCanvas.height = 64;
  const mCtx = moteCanvas.getContext('2d')!;
  const mGrad = mCtx.createRadialGradient(32, 32, 0, 32, 32, 30);
  mGrad.addColorStop(0, 'rgba(255, 250, 230, 1)');
  mGrad.addColorStop(0.35, 'rgba(255, 232, 175, 0.55)');
  mGrad.addColorStop(1, 'rgba(255, 220, 140, 0)');
  mCtx.fillStyle = mGrad;
  mCtx.fillRect(0, 0, 64, 64);
  const moteSprite = new THREE.CanvasTexture(moteCanvas);
  moteSprite.colorSpace = THREE.SRGBColorSpace;
  moteSprite.needsUpdate = true;

  // 7. Wildfire Flame Sprite
  const fireCanvas = document.createElement('canvas');
  fireCanvas.width = 64;
  fireCanvas.height = 64;
  const fCtx = fireCanvas.getContext('2d')!;
  const fGrad = fCtx.createRadialGradient(32, 36, 2, 32, 32, 30);
  fGrad.addColorStop(0, 'rgba(255, 245, 190, 1)');
  fGrad.addColorStop(0.38, 'rgba(255, 140, 28, 0.92)');
  fGrad.addColorStop(0.75, 'rgba(220, 48, 12, 0.48)');
  fGrad.addColorStop(1, 'rgba(120, 15, 0, 0)');
  fCtx.fillStyle = fGrad;
  fCtx.fillRect(0, 0, 64, 64);
  const fireSprite = new THREE.CanvasTexture(fireCanvas);
  fireSprite.colorSpace = THREE.SRGBColorSpace;
  fireSprite.needsUpdate = true;

  // 8. Rising Smoke Puff Sprite
  const smokeCanvas = document.createElement('canvas');
  smokeCanvas.width = 64;
  smokeCanvas.height = 64;
  const smCtx = smokeCanvas.getContext('2d')!;
  const smGrad = smCtx.createRadialGradient(32, 32, 3, 32, 32, 30);
  smGrad.addColorStop(0, 'rgba(40, 44, 48, 0.72)');
  smGrad.addColorStop(0.5, 'rgba(30, 32, 35, 0.36)');
  smGrad.addColorStop(1, 'rgba(20, 22, 24, 0)');
  smCtx.fillStyle = smGrad;
  smCtx.fillRect(0, 0, 64, 64);
  const smokeSprite = new THREE.CanvasTexture(smokeCanvas);
  smokeSprite.colorSpace = THREE.SRGBColorSpace;
  smokeSprite.needsUpdate = true;

  return {
    terrainAlbedo,
    terrainNormal,
    terrainRoughness,
    barkAlbedo,
    barkNormal,
    rockAlbedo,
    rockNormal,
    waterNormal,
    waterCaustics,
    flashlightCookie,
    contactShadow,
    moteSprite,
    fireSprite,
    smokeSprite,
    dispose: () => {
      terrainAlbedo.dispose();
      terrainNormal.dispose();
      terrainRoughness.dispose();
      barkAlbedo.dispose();
      barkNormal.dispose();
      rockAlbedo.dispose();
      rockNormal.dispose();
      waterNormal.dispose();
      waterCaustics.dispose();
      flashlightCookie.dispose();
      contactShadow.dispose();
      moteSprite.dispose();
      fireSprite.dispose();
      smokeSprite.dispose();
    },
  };
}
