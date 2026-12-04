import * as THREE from 'three';
import type { BuiltinSkinId } from './types';

export interface SkinPalette {
  id: BuiltinSkinId;
  label: string;
  skinTone: string;
  hair: string;
  eyes: string;
  shirt: string;
  shirtAccent: string;
  jacket: string;
  pants: string;
  boots: string;
  hatColor?: string;
}

export const BUILTIN_SKINS: SkinPalette[] = [
  {
    id: 'ranger',
    label: 'Alpine Ranger',
    skinTone: '#e0b394',
    hair: '#3a2618',
    eyes: '#1e3a5f',
    shirt: '#c2592c',
    shirtAccent: '#e2a03f',
    jacket: '#3d4f3c',
    pants: '#2b3330',
    boots: '#1c1917',
    hatColor: '#9e4722',
  },
  {
    id: 'alpine_steve',
    label: 'Classic Explorer',
    skinTone: '#d49d7a',
    hair: '#3c2516',
    eyes: '#3b6cd4',
    shirt: '#1494a8',
    shirtAccent: '#0f7382',
    jacket: '#19a3b8',
    pants: '#344191',
    boots: '#52525b',
  },
  {
    id: 'frost_scout',
    label: 'Frost Scout',
    skinTone: '#ebd0bd',
    hair: '#d4d8dd',
    eyes: '#0ea5e9',
    shirt: '#e2e8f0',
    shirtAccent: '#38bdf8',
    jacket: '#334155',
    pants: '#1e293b',
    boots: '#0f172a',
    hatColor: '#cbd5e1',
  },
  {
    id: 'emerald_knight',
    label: 'Emerald Warden',
    skinTone: '#d9ad8b',
    hair: '#1f2937',
    eyes: '#10b981',
    shirt: '#166534',
    shirtAccent: '#fbbf24',
    jacket: '#14532d',
    pants: '#1f2937',
    boots: '#451a03',
    hatColor: '#065f46',
  },
  {
    id: 'shadow_walker',
    label: 'Night Tracker',
    skinTone: '#c89e82',
    hair: '#09090b',
    eyes: '#a855f7',
    shirt: '#27272a',
    shirtAccent: '#7c3aed',
    jacket: '#18181b',
    pants: '#09090b',
    boots: '#18181b',
    hatColor: '#27272a',
  },
];

/**
 * Generates an authentic 64x64 Minecraft-layout skin CanvasTexture
 */
export function generateBuiltinSkinCanvas(palette: SkinPalette): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 64);

  const fill = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };

  // Noise pixel variation helper
  const speckle = (x: number, y: number, w: number, h: number, base: string, alpha = 0.08) => {
    fill(x, y, w, h, base);
    for (let py = y; py < y + h; py++) {
      for (let px = x; px < x + w; px++) {
        if ((px * 7 + py * 13) % 3 === 0) {
          ctx.fillStyle = `rgba(0,0,0,${alpha})`;
          ctx.fillRect(px, py, 1, 1);
        } else if ((px * 11 + py * 5) % 5 === 0) {
          ctx.fillStyle = `rgba(255,255,255,${alpha * 0.8})`;
          ctx.fillRect(px, py, 1, 1);
        }
      }
    }
  };

  // --- HEAD (0,0 -> 32,16) ---
  // Top (8,0,8,8), Bottom (16,0,8,8), Right (0,8,8,8), Front (8,8,8,8), Left (16,8,8,8), Back (24,8,8,8)
  speckle(0, 8, 32, 8, palette.skinTone, 0.05);
  speckle(8, 0, 8, 8, palette.hair, 0.1);
  fill(16, 0, 8, 8, palette.skinTone);
  // Hair sides & back
  speckle(24, 8, 8, 8, palette.hair, 0.1);
  fill(0, 8, 8, 3, palette.hair);
  fill(16, 8, 8, 3, palette.hair);
  fill(8, 8, 8, 2, palette.hair);
  // Face details on Front (8,8,8,8)
  fill(9, 11, 2, 1, '#ffffff');
  fill(10, 11, 1, 1, palette.eyes);
  fill(13, 11, 2, 1, '#ffffff');
  fill(13, 11, 1, 1, palette.eyes);
  fill(11, 13, 2, 1, '#a97155'); // Nose/mouth accent

  // --- HAT / HOOD OVERLAY (32,0 -> 64,16) ---
  if (palette.hatColor) {
    speckle(40, 0, 8, 8, palette.hatColor, 0.1);
    fill(32, 8, 8, 4, palette.hatColor);
    fill(48, 8, 8, 4, palette.hatColor);
    fill(56, 8, 8, 6, palette.hatColor);
    fill(40, 8, 8, 2, palette.hatColor);
    fill(40, 9, 8, 1, palette.shirtAccent); // Hat trim band
  }

  // --- TORSO (16,16 -> 40,32) ---
  // Top (20,16,8,4), Bottom (28,16,8,4), Right (16,20,4,12), Front (20,20,8,12), Left (28,20,4,12), Back (32,20,8,12)
  speckle(16, 20, 24, 12, palette.jacket, 0.08);
  fill(20, 16, 8, 4, palette.jacket);
  fill(28, 16, 8, 4, palette.pants);
  // Shirt V-neck / Backpack straps on Front (20,20,8,12)
  fill(22, 20, 4, 10, palette.shirt);
  fill(21, 20, 1, 12, palette.shirtAccent);
  fill(26, 20, 1, 12, palette.shirtAccent);
  fill(20, 29, 8, 2, '#2d241e'); // Belt
  fill(23, 29, 2, 2, palette.shirtAccent); // Belt buckle

  // --- RIGHT LEG (0,16 -> 16,32) & LEFT LEG (16,48 -> 32,64) ---
  const drawLeg = (ox: number, oy: number) => {
    speckle(ox, oy + 4, 16, 12, palette.pants, 0.08);
    fill(ox + 4, oy, 4, 4, palette.pants);
    fill(ox + 8, oy, 4, 4, palette.boots);
    // Boots bottom 3px
    speckle(ox, oy + 13, 16, 3, palette.boots, 0.12);
  };
  drawLeg(0, 16);
  drawLeg(16, 48);

  // --- RIGHT ARM (40,16 -> 56,32) & LEFT ARM (32,48 -> 48,64) ---
  const drawArm = (ox: number, oy: number) => {
    speckle(ox, oy + 4, 16, 8, palette.jacket, 0.08);
    fill(ox + 4, oy, 4, 4, palette.jacket);
    fill(ox, oy + 11, 16, 1, palette.shirtAccent); // Cuff
    speckle(ox, oy + 12, 16, 4, palette.skinTone, 0.05); // Hand
    fill(ox + 8, oy, 4, 4, palette.skinTone);
  };
  drawArm(40, 16);
  drawArm(32, 48);

  return canvas;
}

/**
 * Applies Minecraft 64x64 pixel UVs to a BoxGeometry.
 * Face order in Three.js BoxGeometry: +X (right), -X (left), +Y (top), -Y (bottom), +Z (front), -Z (back)
 */
function applyMinecraftBoxUVs(
  geo: THREE.BoxGeometry,
  u: number,
  v: number,
  w: number,
  h: number,
  d: number,
  texW = 64,
  texH = 64,
): void {
  const setFace = (faceIdx: number, px: number, py: number, pw: number, ph: number) => {
    const u0 = px / texW;
    const u1 = (px + pw) / texW;
    const v1 = 1 - py / texH;
    const v0 = 1 - (py + ph) / texH;
    const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
    const base = faceIdx * 4;
    // Standard Three.js BoxGeometry UV vertex order per face: TL, TR, BL, BR
    uvAttr.setXY(base + 0, u0, v1);
    uvAttr.setXY(base + 1, u1, v1);
    uvAttr.setXY(base + 2, u0, v0);
    uvAttr.setXY(base + 3, u1, v0);
  };

  // +X (character's left side in local -Z forward space)
  setFace(0, u + d + w, v + d, d, h);
  // -X (character's right side)
  setFace(1, u, v + d, d, h);
  // +Y (top)
  setFace(2, u + d, v, w, d);
  // -Y (bottom)
  setFace(3, u + d + w, v, w, d);
  // +Z (back)
  setFace(4, u + d + w + d, v + d, w, h);
  // -Z (front face looking -Z!)
  setFace(5, u + d, v + d, w, h);

  geo.attributes.uv.needsUpdate = true;
}

export interface MinecraftCharacterRig {
  group: THREE.Group;
  headPivot: THREE.Group;
  bodyMesh: THREE.Mesh;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  flashlightCone: THREE.Mesh;
  flashlightLens: THREE.Mesh;
  skinTexture: THREE.Texture;
  material: THREE.MeshStandardMaterial;
  overlayMaterial: THREE.MeshStandardMaterial;
  nameplateSprite: THREE.Sprite | null;
  setSkinFromPalette: (id: BuiltinSkinId) => void;
  setSkinFromDataUrl: (dataUrl: string) => void;
  setNameplate: (name: string) => void;
  animate: (dt: number, elapsed: number, moving: boolean, sprinting: boolean, pitch: number, flashlightOn: boolean) => void;
  dispose: () => void;
}

export function createMinecraftCharacter(
  initialSkinId: BuiltinSkinId,
  customSkinUrl: string | null,
  contactShadowTex: THREE.Texture,
  isSoftwareGl: boolean,
  nameplateText?: string,
): MinecraftCharacterRig {
  const group = new THREE.Group();

  // Scale: 1 Minecraft pixel = 0.058m -> total character height = 32 * 0.058 = 1.856m
  const px = 0.058;

  const initialPalette = BUILTIN_SKINS.find((s) => s.id === initialSkinId) ?? BUILTIN_SKINS[0];
  const initialCanvas = generateBuiltinSkinCanvas(initialPalette);
  const skinTexture = new THREE.CanvasTexture(initialCanvas);
  skinTexture.magFilter = THREE.NearestFilter;
  skinTexture.minFilter = THREE.NearestFilter;
  skinTexture.generateMipmaps = false;
  skinTexture.colorSpace = THREE.SRGBColorSpace;
  skinTexture.needsUpdate = true;

  const material = new THREE.MeshStandardMaterial({
    map: skinTexture,
    roughness: 0.78,
    metalness: 0.04,
  });

  const overlayMaterial = new THREE.MeshStandardMaterial({
    map: skinTexture,
    transparent: true,
    alphaTest: 0.1,
    roughness: 0.72,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  // 1. Head + Hat Overlay (pivoted at neck y = 24 * px)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 24 * px, 0);

  const headGeo = new THREE.BoxGeometry(8 * px, 8 * px, 8 * px);
  headGeo.translate(0, 4 * px, 0);
  applyMinecraftBoxUVs(headGeo, 0, 0, 8, 8, 8);
  const headMesh = new THREE.Mesh(headGeo, material);
  headMesh.castShadow = !isSoftwareGl;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);

  const hatGeo = new THREE.BoxGeometry(8.7 * px, 8.7 * px, 8.7 * px);
  hatGeo.translate(0, 4 * px, 0);
  applyMinecraftBoxUVs(hatGeo, 32, 0, 8, 8, 8);
  const hatMesh = new THREE.Mesh(hatGeo, overlayMaterial);
  headPivot.add(hatMesh);
  group.add(headPivot);

  // 2. Torso (12..24 * px)
  const torsoGeo = new THREE.BoxGeometry(8 * px, 12 * px, 4 * px);
  applyMinecraftBoxUVs(torsoGeo, 16, 16, 8, 12, 4);
  const bodyMesh = new THREE.Mesh(torsoGeo, material);
  bodyMesh.position.set(0, 18 * px, 0);
  bodyMesh.castShadow = !isSoftwareGl;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  // 3. Arms (pivoted at shoulder y = 24 * px)
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(-6 * px, 22 * px, 0);
  const rArmGeo = new THREE.BoxGeometry(4 * px, 12 * px, 4 * px);
  rArmGeo.translate(0, -4 * px, 0);
  applyMinecraftBoxUVs(rArmGeo, 40, 16, 4, 12, 4);
  const rArmMesh = new THREE.Mesh(rArmGeo, material);
  rArmMesh.castShadow = !isSoftwareGl;
  rightArmPivot.add(rArmMesh);

  // Handheld Tactical Flashlight / Senter on right hand!
  const torchMat = new THREE.MeshStandardMaterial({ color: '#27272a', metalness: 0.85, roughness: 0.25 });
  const torchBody = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.24, 8), torchMat);
  torchBody.rotation.x = Math.PI / 2;
  torchBody.position.set(0, -10.5 * px, -0.14);
  rightArmPivot.add(torchBody);

  const lensMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#fde047',
    emissiveIntensity: 0,
    roughness: 0.1,
  });
  const flashlightLens = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.02, 8), lensMat);
  flashlightLens.rotation.x = Math.PI / 2;
  flashlightLens.position.set(0, -10.5 * px, -0.26);
  rightArmPivot.add(flashlightLens);

  const beamGeo = new THREE.ConeGeometry(1.15, 7.5, 16, 1, true);
  beamGeo.translate(0, -3.75, 0);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#fef3c7',
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const flashlightCone = new THREE.Mesh(beamGeo, beamMat);
  flashlightCone.position.set(0, -10.5 * px, -0.26);
  flashlightCone.visible = false;
  rightArmPivot.add(flashlightCone);
  group.add(rightArmPivot);

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(6 * px, 22 * px, 0);
  const lArmGeo = new THREE.BoxGeometry(4 * px, 12 * px, 4 * px);
  lArmGeo.translate(0, -4 * px, 0);
  applyMinecraftBoxUVs(lArmGeo, 32, 48, 4, 12, 4);
  const lArmMesh = new THREE.Mesh(lArmGeo, material);
  lArmMesh.castShadow = !isSoftwareGl;
  leftArmPivot.add(lArmMesh);
  group.add(leftArmPivot);

  // 4. Legs (pivoted at hip y = 12 * px)
  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(-2 * px, 12 * px, 0);
  const rLegGeo = new THREE.BoxGeometry(4 * px, 12 * px, 4 * px);
  rLegGeo.translate(0, -6 * px, 0);
  applyMinecraftBoxUVs(rLegGeo, 0, 16, 4, 12, 4);
  const rLegMesh = new THREE.Mesh(rLegGeo, material);
  rLegMesh.castShadow = !isSoftwareGl;
  rightLegPivot.add(rLegMesh);
  group.add(rightLegPivot);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(2 * px, 12 * px, 0);
  const lLegGeo = new THREE.BoxGeometry(4 * px, 12 * px, 4 * px);
  lLegGeo.translate(0, -6 * px, 0);
  applyMinecraftBoxUVs(lLegGeo, 16, 48, 4, 12, 4);
  const lLegMesh = new THREE.Mesh(lLegGeo, material);
  lLegMesh.castShadow = !isSoftwareGl;
  leftLegPivot.add(lLegMesh);
  group.add(leftLegPivot);

  // 5. Ground contact shadow
  const shadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 1.15),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.5,
    }),
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.03;
  group.add(shadowMesh);

  // Optional multiplayer floating nameplate
  let nameplateSprite: THREE.Sprite | null = null;
  let nameplateTex: THREE.CanvasTexture | null = null;

  const setNameplate = (text: string) => {
    if (!text) return;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = 'rgba(10, 16, 14, 0.78)';
    ctx.beginPath();
    ctx.roundRect(16, 12, 224, 40, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(226, 160, 63, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text.slice(0, 16), 128, 33);

    if (nameplateTex) nameplateTex.dispose();
    nameplateTex = new THREE.CanvasTexture(c);
    nameplateTex.colorSpace = THREE.SRGBColorSpace;

    if (!nameplateSprite) {
      const spMat = new THREE.SpriteMaterial({ map: nameplateTex, transparent: true, depthTest: false });
      nameplateSprite = new THREE.Sprite(spMat);
      nameplateSprite.position.set(0, 2.32, 0);
      nameplateSprite.scale.set(1.6, 0.4, 1);
      group.add(nameplateSprite);
    } else {
      (nameplateSprite.material as THREE.SpriteMaterial).map = nameplateTex;
      nameplateSprite.material.needsUpdate = true;
    }
  };

  if (nameplateText) {
    setNameplate(nameplateText);
  }

  let activeTex: THREE.Texture = skinTexture;

  const setSkinFromPalette = (id: BuiltinSkinId) => {
    const pal = BUILTIN_SKINS.find((s) => s.id === id) ?? BUILTIN_SKINS[0];
    const nextCanvas = generateBuiltinSkinCanvas(pal);
    const tex = new THREE.CanvasTexture(nextCanvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;

    activeTex.dispose();
    activeTex = tex;
    material.map = tex;
    material.needsUpdate = true;
    overlayMaterial.map = tex;
    overlayMaterial.needsUpdate = true;
  };

  const setSkinFromDataUrl = (dataUrl: string) => {
    const img = new Image();
    img.onload = () => {
      // Normalize both 64x64 and legacy 64x32 Minecraft skins into 64x64 canvas
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, 64, img.height === 32 ? 32 : 64);

      if (img.height === 32) {
        // Mirror right leg & right arm into left leg & left arm slots for legacy 64x32 skins
        ctx.drawImage(c, 0, 16, 16, 16, 16, 48, 16, 16);
        ctx.drawImage(c, 40, 16, 16, 16, 32, 48, 16, 16);
      }

      const tex = new THREE.CanvasTexture(c);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;

      activeTex.dispose();
      activeTex = tex;
      material.map = tex;
      material.needsUpdate = true;
      overlayMaterial.map = tex;
      overlayMaterial.needsUpdate = true;
    };
    img.src = dataUrl;
  };

  if (customSkinUrl) {
    setSkinFromDataUrl(customSkinUrl);
  }

  let walkPhase = 0;

  const animate = (
    dt: number,
    elapsed: number,
    moving: boolean,
    sprinting: boolean,
    pitch: number,
    flashlightOn: boolean,
  ) => {
    if (moving) {
      walkPhase += dt * (sprinting ? 14.5 : 9.2);
    } else {
      walkPhase = THREE.MathUtils.damp(walkPhase, 0, 10, dt);
    }

    const swingAmp = moving ? (sprinting ? 0.78 : 0.52) : 0;
    const swing = Math.sin(walkPhase) * swingAmp;
    const idleArm = Math.sin(elapsed * 1.8) * 0.04;

    leftLegPivot.rotation.x = THREE.MathUtils.damp(leftLegPivot.rotation.x, swing, 14, dt);
    rightLegPivot.rotation.x = THREE.MathUtils.damp(rightLegPivot.rotation.x, -swing, 14, dt);

    const targetRightArm = flashlightOn
      ? Math.PI * 0.44 + pitch * 0.75
      : swing * 0.85 - idleArm;
    rightArmPivot.rotation.x = THREE.MathUtils.damp(rightArmPivot.rotation.x, targetRightArm, 14, dt);
    leftArmPivot.rotation.x = THREE.MathUtils.damp(leftArmPivot.rotation.x, -swing * 0.85 + idleArm, 14, dt);

    headPivot.rotation.x = THREE.MathUtils.damp(headPivot.rotation.x, pitch * 0.65, 16, dt);

    // Flashlight beam cone & lens glow
    flashlightCone.visible = flashlightOn;
    (flashlightCone.material as THREE.MeshBasicMaterial).opacity = flashlightOn ? 0.085 : 0;
    (flashlightLens.material as THREE.MeshStandardMaterial).emissiveIntensity = flashlightOn ? 3.2 : 0;
  };

  const dispose = () => {
    activeTex.dispose();
    material.dispose();
    overlayMaterial.dispose();
    torchMat.dispose();
    lensMat.dispose();
    beamMat.dispose();
    if (nameplateTex) nameplateTex.dispose();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
  };

  return {
    group,
    headPivot,
    bodyMesh,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    flashlightCone,
    flashlightLens,
    skinTexture,
    material,
    overlayMaterial,
    nameplateSprite,
    setSkinFromPalette,
    setSkinFromDataUrl,
    setNameplate,
    animate,
    dispose,
  };
}
