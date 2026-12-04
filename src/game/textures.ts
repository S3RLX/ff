import * as THREE from 'three';

export interface ProceduralTextureSet {
  terrainAlbedo: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  barkAlbedo: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  rockAlbedo: THREE.CanvasTexture;
  rockBump: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  moteSprite: THREE.CanvasTexture;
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

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  // 1. Rich organic soil/grass detail texture (grayscale/neutral so vertex colors drive biome tinting)
  const terrainCanvas = document.createElement('canvas');
  terrainCanvas.width = 256;
  terrainCanvas.height = 256;
  const tCtx = terrainCanvas.getContext('2d')!;
  const tImg = tCtx.createImageData(256, 256);

  const terrainBumpCanvas = document.createElement('canvas');
  terrainBumpCanvas.width = 256;
  terrainBumpCanvas.height = 256;
  const tbCtx = terrainBumpCanvas.getContext('2d')!;
  const tbImg = tbCtx.createImageData(256, 256);

  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const idx = (y * 256 + x) * 4;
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

      const bumpVal = Math.max(0, Math.min(255, Math.floor((n2 * 0.55 + n3 * 0.3 + micro) * 255)));
      tbImg.data[idx] = bumpVal;
      tbImg.data[idx + 1] = bumpVal;
      tbImg.data[idx + 2] = bumpVal;
      tbImg.data[idx + 3] = 255;
    }
  }
  tCtx.putImageData(tImg, 0, 0);
  tbCtx.putImageData(tbImg, 0, 0);

  const terrainAlbedo = configureTexture(new THREE.CanvasTexture(terrainCanvas), true, maxAniso, 8);
  const terrainBump = configureTexture(new THREE.CanvasTexture(terrainBumpCanvas), false, maxAniso, 8);

  // 2. Pine Bark Albedo & Bump
  const barkCanvas = document.createElement('canvas');
  barkCanvas.width = 256;
  barkCanvas.height = 256;
  const bCtx = barkCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(256, 256);

  const barkBumpCanvas = document.createElement('canvas');
  barkBumpCanvas.width = 256;
  barkBumpCanvas.height = 256;
  const bbCtx = barkBumpCanvas.getContext('2d')!;
  const bbImg = bbCtx.createImageData(256, 256);

  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const idx = (y * 256 + x) * 4;
      const streak = tileableValueNoise(x / 6, y / 28, 42);
      const ridge = tileableValueNoise(x / 3, y / 12, 85);
      const fissure = Math.pow(streak, 1.8) * 0.65 + ridge * 0.35;
      bImg.data[idx] = Math.floor(62 + fissure * 56);
      bImg.data[idx + 1] = Math.floor(44 + fissure * 40);
      bImg.data[idx + 2] = Math.floor(34 + fissure * 28);
      bImg.data[idx + 3] = 255;

      const bv = Math.floor(fissure * 255);
      bbImg.data[idx] = bv;
      bbImg.data[idx + 1] = bv;
      bbImg.data[idx + 2] = bv;
      bbImg.data[idx + 3] = 255;
    }
  }
  bCtx.putImageData(bImg, 0, 0);
  bbCtx.putImageData(bbImg, 0, 0);

  const barkAlbedo = configureTexture(new THREE.CanvasTexture(barkCanvas), true, maxAniso, 2);
  const barkBump = configureTexture(new THREE.CanvasTexture(barkBumpCanvas), false, maxAniso, 2);

  // 3. Granite Rock Albedo & Bump
  const rockCanvas = document.createElement('canvas');
  rockCanvas.width = 256;
  rockCanvas.height = 256;
  const rCtx = rockCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(256, 256);

  const rockBumpCanvas = document.createElement('canvas');
  rockBumpCanvas.width = 256;
  rockBumpCanvas.height = 256;
  const rbCtx = rockBumpCanvas.getContext('2d')!;
  const rbImg = rbCtx.createImageData(256, 256);

  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const idx = (y * 256 + x) * 4;
      const n1 = tileableValueNoise(x / 20, y / 20, 12);
      const n2 = tileableValueNoise(x / 7, y / 7, 36);
      const speckle = hash2d(x, y) * 0.18;
      const g = n1 * 0.5 + n2 * 0.35 + speckle;
      rImg.data[idx] = Math.floor(110 + g * 85);
      rImg.data[idx + 1] = Math.floor(113 + g * 84);
      rImg.data[idx + 2] = Math.floor(116 + g * 82);
      rImg.data[idx + 3] = 255;

      const bv = Math.floor(Math.min(255, g * 240));
      rbImg.data[idx] = bv;
      rbImg.data[idx + 1] = bv;
      rbImg.data[idx + 2] = bv;
      rbImg.data[idx + 3] = 255;
    }
  }
  rCtx.putImageData(rImg, 0, 0);
  rbCtx.putImageData(rbImg, 0, 0);

  const rockAlbedo = configureTexture(new THREE.CanvasTexture(rockCanvas), true, maxAniso, 2);
  const rockBump = configureTexture(new THREE.CanvasTexture(rockBumpCanvas), false, maxAniso, 2);

  // 4. Water Normal / Ripple Map (linear)
  const waterCanvas = document.createElement('canvas');
  waterCanvas.width = 256;
  waterCanvas.height = 256;
  const wCtx = waterCanvas.getContext('2d')!;
  const wImg = wCtx.createImageData(256, 256);
  const heights = new Float32Array(256 * 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      heights[y * 256 + x] =
        tileableValueNoise(x / 16, y / 16, 16) * 0.6 +
        tileableValueNoise(x / 8, y / 8, 32) * 0.4;
    }
  }
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const hL = heights[y * 256 + ((x + 255) & 255)];
      const hR = heights[y * 256 + ((x + 1) & 255)];
      const hD = heights[((y + 255) & 255) * 256 + x];
      const hU = heights[((y + 1) & 255) * 256 + x];
      const dx = (hL - hR) * 2.4;
      const dy = (hD - hU) * 2.4;
      const len = Math.sqrt(dx * dx + dy * dy + 1.0);
      const idx = (y * 256 + x) * 4;
      wImg.data[idx] = Math.floor(((dx / len) * 0.5 + 0.5) * 255);
      wImg.data[idx + 1] = Math.floor(((dy / len) * 0.5 + 0.5) * 255);
      wImg.data[idx + 2] = Math.floor(((1.0 / len) * 0.5 + 0.5) * 255);
      wImg.data[idx + 3] = 255;
    }
  }
  wCtx.putImageData(wImg, 0, 0);
  const waterNormal = configureTexture(new THREE.CanvasTexture(waterCanvas), false, maxAniso, 6);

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

  // 6. Dust / Firefly Mote Sprite
  const moteCanvas = document.createElement('canvas');
  moteCanvas.width = 64;
  moteCanvas.height = 64;
  const mCtx = moteCanvas.getContext('2d')!;
  const mGrad = mCtx.createRadialGradient(32, 32, 0, 32, 32, 30);
  mGrad.addColorStop(0, 'rgba(255, 248, 220, 1)');
  mGrad.addColorStop(0.35, 'rgba(255, 232, 175, 0.55)');
  mGrad.addColorStop(1, 'rgba(255, 220, 140, 0)');
  mCtx.fillStyle = mGrad;
  mCtx.fillRect(0, 0, 64, 64);
  const moteSprite = new THREE.CanvasTexture(moteCanvas);
  moteSprite.colorSpace = THREE.SRGBColorSpace;
  moteSprite.needsUpdate = true;

  return {
    terrainAlbedo,
    terrainBump,
    barkAlbedo,
    barkBump,
    rockAlbedo,
    rockBump,
    waterNormal,
    contactShadow,
    moteSprite,
    dispose: () => {
      terrainAlbedo.dispose();
      terrainBump.dispose();
      barkAlbedo.dispose();
      barkBump.dispose();
      rockAlbedo.dispose();
      rockBump.dispose();
      waterNormal.dispose();
      contactShadow.dispose();
      moteSprite.dispose();
    },
  };
}
