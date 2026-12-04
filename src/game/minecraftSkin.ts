import * as THREE from 'three';
import type { TerrainSampler } from './noise';
import { attachPbrAndAnimeShader, createVolumetricConeMaterial } from './shaders';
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

  // Head base (0, 0, 8, 8, 8)
  speckle(0, 8, 32, 8, palette.skinTone, 0.05);
  speckle(8, 0, 8, 8, palette.hair, 0.1);
  fill(16, 0, 8, 8, palette.skinTone);
  speckle(24, 8, 8, 8, palette.hair, 0.1);
  fill(0, 8, 8, 3, palette.hair);
  fill(16, 8, 8, 3, palette.hair);
  fill(8, 8, 8, 2, palette.hair);
  // Crisp asymmetric eyes & nose/mouth shading
  fill(9, 11, 2, 1, '#ffffff');
  fill(10, 11, 1, 1, palette.eyes);
  fill(13, 11, 2, 1, '#ffffff');
  fill(13, 11, 1, 1, palette.eyes);
  fill(11, 13, 2, 1, '#a97155');
  fill(10, 14, 4, 1, 'rgba(90,48,32,0.28)');

  // Hat / Hood 2nd layer (32, 0)
  if (palette.hatColor) {
    speckle(40, 0, 8, 8, palette.hatColor, 0.1);
    fill(32, 8, 8, 4, palette.hatColor);
    fill(48, 8, 8, 4, palette.hatColor);
    fill(56, 8, 8, 6, palette.hatColor);
    fill(40, 8, 8, 2, palette.hatColor);
    fill(40, 9, 8, 1, palette.shirtAccent);
  }

  // Torso base (16, 16)
  speckle(16, 20, 24, 12, palette.shirt, 0.08);
  fill(20, 16, 8, 4, palette.shirt);
  fill(28, 16, 8, 4, palette.pants);
  fill(20, 29, 8, 2, '#2d241e');
  fill(23, 29, 2, 2, palette.shirtAccent);

  // Jacket 2nd layer (16, 32) — alpine vest, collar, & expedition pack straps
  fill(20, 36, 3, 10, palette.jacket);
  fill(25, 36, 3, 10, palette.jacket);
  fill(22, 36, 1, 9, palette.shirtAccent);
  fill(25, 36, 1, 9, palette.shirtAccent);
  fill(16, 36, 4, 10, palette.jacket);
  fill(28, 36, 4, 10, palette.jacket);
  fill(32, 37, 8, 8, palette.jacket);
  fill(33, 38, 6, 5, palette.hatColor ?? palette.shirtAccent);
  fill(34, 37, 1, 11, '#261d17');
  fill(37, 37, 1, 11, '#261d17');

  // Legs base: Right (0,16) & Left (16,48) + Pants 2nd layer cuffs/knee-guards: Right (0,32) & Left (0,48)
  const drawLeg = (ox: number, oy: number, overOx: number, overOy: number) => {
    speckle(ox, oy + 4, 16, 12, palette.pants, 0.08);
    fill(ox + 4, oy, 4, 4, palette.pants);
    fill(ox + 8, oy, 4, 4, palette.boots);
    speckle(ox, oy + 13, 16, 3, palette.boots, 0.12);

    // Knee pad & boot cuff overlay
    fill(overOx + 4, overOy + 8, 4, 2, palette.jacket);
    fill(overOx, overOy + 12, 16, 2, palette.boots);
    fill(overOx + 4, overOy + 12, 4, 1, palette.shirtAccent);
  };
  drawLeg(0, 16, 0, 32);
  drawLeg(16, 48, 0, 48);

  // Arms base: Right (40,16) & Left (32,48) + Sleeves 2nd layer: Right (40,32) & Left (48,48)
  const drawArm = (ox: number, oy: number, overOx: number, overOy: number) => {
    speckle(ox, oy + 4, 16, 8, palette.shirt, 0.08);
    fill(ox + 4, oy, 4, 4, palette.shirt);
    speckle(ox, oy + 12, 16, 4, palette.skinTone, 0.05);
    fill(ox + 8, oy, 4, 4, palette.skinTone);

    // Rolled sleeve + cuff overlay
    speckle(overOx, overOy + 4, 16, 6, palette.jacket, 0.07);
    fill(overOx + 4, overOy, 4, 4, palette.jacket);
    fill(overOx, overOy + 10, 16, 1, palette.shirtAccent);
  };
  drawArm(40, 16, 40, 32);
  drawArm(32, 48, 48, 48);

  return canvas;
}

/**
 * Maps a Minecraft 64x64 pixel-art box region onto a Three.js BoxGeometry.
 * Fixed face orientations so Front (-Z), Back (+Z), Left (+X), Right (-X),
 * Top (+Y), and Bottom (-Y) match authentic Minecraft skin templates.
 */
export function applyMinecraftBoxUVs(
  geo: THREE.BoxGeometry,
  u: number,
  v: number,
  w: number,
  h: number,
  d: number,
  texW = 64,
  texH = 64,
): void {
  const setFace = (
    faceIdx: number,
    px: number,
    py: number,
    pw: number,
    ph: number,
    flipU = false,
    flipV = false,
  ) => {
    const uA = px / texW;
    const uB = (px + pw) / texW;
    const vTop = 1 - py / texH;
    const vBot = 1 - (py + ph) / texH;

    const u0 = flipU ? uB : uA;
    const u1 = flipU ? uA : uB;
    const v1 = flipV ? vBot : vTop;
    const v0 = flipV ? vTop : vBot;

    const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
    const base = faceIdx * 4;
    uvAttr.setXY(base + 0, u0, v1);
    uvAttr.setXY(base + 1, u1, v1);
    uvAttr.setXY(base + 2, u0, v0);
    uvAttr.setXY(base + 3, u1, v0);
  };

  // Three.js BoxGeometry faces: 0=+X(char left), 1=-X(char right), 2=+Y(top), 3=-Y(bottom), 4=+Z(back), 5=-Z(front)
  setFace(0, u + d + w, v + d, d, h); // +X: Character Left
  setFace(1, u, v + d, d, h); // -X: Character Right
  setFace(2, u + d, v, w, d, false, true); // +Y: Top (front edge is -Z -> bottom of top tile)
  setFace(3, u + d + w, v, w, d, false, true); // -Y: Bottom
  setFace(4, u + d + w + d, v + d, w, h); // +Z: Back
  setFace(5, u + d, v + d, w, h); // -Z: Front (Character looks down -Z)

  geo.attributes.uv.needsUpdate = true;
}

/**
 * Maps upper (segment=0) or lower (segment=1) half of a vertical 12px limb onto a 6px sub-box
 * so elbows and knees bend seamlessly with zero UV distortion or texture breaks.
 */
function applyLimbSegmentUVs(
  geo: THREE.BoxGeometry,
  u: number,
  v: number,
  w: number,
  d: number,
  segment: 'upper' | 'lower',
  segH = 6,
  totalH = 12,
  texW = 64,
  texH = 64,
): void {
  const vOff = segment === 'upper' ? 0 : totalH - segH;
  const setFace = (
    faceIdx: number,
    px: number,
    py: number,
    pw: number,
    ph: number,
    flipU = false,
    flipV = false,
  ) => {
    const uA = px / texW;
    const uB = (px + pw) / texW;
    const vTop = 1 - py / texH;
    const vBot = 1 - (py + ph) / texH;
    const u0 = flipU ? uB : uA;
    const u1 = flipU ? uA : uB;
    const v1 = flipV ? vBot : vTop;
    const v0 = flipV ? vTop : vBot;
    const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
    const base = faceIdx * 4;
    uvAttr.setXY(base + 0, u0, v1);
    uvAttr.setXY(base + 1, u1, v1);
    uvAttr.setXY(base + 2, u0, v0);
    uvAttr.setXY(base + 3, u1, v0);
  };

  setFace(0, u + d + w, v + d + vOff, d, segH);
  setFace(1, u, v + d + vOff, d, segH);
  if (segment === 'upper') {
    setFace(2, u + d, v, w, d, false, true);
    setFace(3, u + d, v + d + vOff + segH - 1, w, 1);
  } else {
    setFace(2, u + d, v + d + vOff, w, 1);
    setFace(3, u + d + w, v, w, d, false, true);
  }
  setFace(4, u + d + w + d, v + d + vOff, w, segH);
  setFace(5, u + d, v + d + vOff, w, segH);

  geo.attributes.uv.needsUpdate = true;
}

export interface FootIkContext {
  enabled: boolean;
  sampler: TerrainSampler;
  grounded: boolean;
  inWater: boolean;
  verticalVel?: number;
  yawVel?: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  yaw: number;
}

export interface FootIkResult {
  leftOffset: number;
  rightOffset: number;
}

export interface MinecraftCharacterRig {
  group: THREE.Group;
  bodyRoot: THREE.Group;
  chestPivot: THREE.Group;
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
  animate: (
    dt: number,
    elapsed: number,
    moving: boolean,
    sprinting: boolean,
    pitch: number,
    flashlightOn: boolean,
    volumetricEnabled?: boolean,
    footIk?: FootIkContext,
  ) => FootIkResult;
  dispose: () => void;
}

/**
 * Helper to create properly UV-mapped Right Arm + Sleeve geometry for 1st-person viewmodel
 */
export function createFirstPersonRightArmMeshes(
  baseMat: THREE.Material,
  overlayMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const baseGeo = new THREE.BoxGeometry(0.18, 0.54, 0.18);
  applyMinecraftBoxUVs(baseGeo, 40, 16, 4, 12, 4);
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  g.add(baseMesh);

  const sleeveGeo = new THREE.BoxGeometry(0.194, 0.556, 0.194);
  applyMinecraftBoxUVs(sleeveGeo, 40, 32, 4, 12, 4);
  const sleeveMesh = new THREE.Mesh(sleeveGeo, overlayMat);
  g.add(sleeveMesh);
  return g;
}

export function createMinecraftCharacter(
  initialSkinId: BuiltinSkinId,
  customSkinUrl: string | null,
  contactShadowTex: THREE.Texture,
  isSoftwareGl: boolean,
  animeUniform: { value: number },
  nameplateText?: string,
): MinecraftCharacterRig {
  const group = new THREE.Group();
  const bodyRoot = new THREE.Group();
  group.add(bodyRoot);

  const px = 0.058;
  const overlayPad = 0.52 * px;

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
  attachPbrAndAnimeShader(material, animeUniform);

  const overlayMaterial = new THREE.MeshStandardMaterial({
    map: skinTexture,
    transparent: true,
    alphaTest: 0.25,
    roughness: 0.72,
    metalness: 0.05,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  attachPbrAndAnimeShader(overlayMaterial, animeUniform);

  // Chest / Upper-Body Pivot at pelvis (y = 12 * px) so torso leans & breathes naturally
  const chestPivot = new THREE.Group();
  chestPivot.position.set(0, 12 * px, 0);
  bodyRoot.add(chestPivot);

  // 1. Head + Hat Overlay (relative to chestPivot: +12 * px above pelvis = 24 * px total)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 12 * px, 0);

  const headGeo = new THREE.BoxGeometry(8 * px, 8 * px, 8 * px);
  headGeo.translate(0, 4 * px, 0);
  applyMinecraftBoxUVs(headGeo, 0, 0, 8, 8, 8);
  const headMesh = new THREE.Mesh(headGeo, material);
  headMesh.castShadow = !isSoftwareGl;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);

  const hatGeo = new THREE.BoxGeometry(8 * px + overlayPad * 1.4, 8 * px + overlayPad * 1.4, 8 * px + overlayPad * 1.4);
  hatGeo.translate(0, 4 * px, 0);
  applyMinecraftBoxUVs(hatGeo, 32, 0, 8, 8, 8);
  const hatMesh = new THREE.Mesh(hatGeo, overlayMaterial);
  headPivot.add(hatMesh);
  chestPivot.add(headPivot);

  // 2. Torso + Jacket 2nd Layer
  const torsoGeo = new THREE.BoxGeometry(8 * px, 12 * px, 4 * px);
  torsoGeo.translate(0, 6 * px, 0);
  applyMinecraftBoxUVs(torsoGeo, 16, 16, 8, 12, 4);
  const bodyMesh = new THREE.Mesh(torsoGeo, material);
  bodyMesh.castShadow = !isSoftwareGl;
  bodyMesh.receiveShadow = true;
  chestPivot.add(bodyMesh);

  const jacketGeo = new THREE.BoxGeometry(8 * px + overlayPad, 12 * px + overlayPad, 4 * px + overlayPad);
  jacketGeo.translate(0, 6 * px, 0);
  applyMinecraftBoxUVs(jacketGeo, 16, 32, 8, 12, 4);
  const jacketMesh = new THREE.Mesh(jacketGeo, overlayMaterial);
  chestPivot.add(jacketMesh);

  // Helper to build articulated 2-segment (upper + elbow/knee lower) limbs with 2nd-layer sleeves/pants
  const buildArticulatedLimb = (
    uBase: number,
    vBase: number,
    uOver: number,
    vOver: number,
    wPx: number,
    dPx: number,
  ) => {
    const upperPivot = new THREE.Group();

    const upGeo = new THREE.BoxGeometry(wPx * px, 6 * px, dPx * px);
    upGeo.translate(0, -3 * px, 0);
    applyLimbSegmentUVs(upGeo, uBase, vBase, wPx, dPx, 'upper');
    const upMesh = new THREE.Mesh(upGeo, material);
    upMesh.castShadow = !isSoftwareGl;
    upMesh.receiveShadow = true;
    upperPivot.add(upMesh);

    const upOverGeo = new THREE.BoxGeometry(wPx * px + overlayPad, 6 * px + overlayPad * 0.4, dPx * px + overlayPad);
    upOverGeo.translate(0, -3 * px, 0);
    applyLimbSegmentUVs(upOverGeo, uOver, vOver, wPx, dPx, 'upper');
    upperPivot.add(new THREE.Mesh(upOverGeo, overlayMaterial));

    const lowerPivot = new THREE.Group();
    lowerPivot.position.set(0, -6 * px, 0);

    const lowGeo = new THREE.BoxGeometry(wPx * px, 6 * px, dPx * px);
    lowGeo.translate(0, -3 * px, 0);
    applyLimbSegmentUVs(lowGeo, uBase, vBase, wPx, dPx, 'lower');
    const lowMesh = new THREE.Mesh(lowGeo, material);
    lowMesh.castShadow = !isSoftwareGl;
    lowMesh.receiveShadow = true;
    lowerPivot.add(lowMesh);

    const lowOverGeo = new THREE.BoxGeometry(wPx * px + overlayPad, 6 * px + overlayPad * 0.4, dPx * px + overlayPad);
    lowOverGeo.translate(0, -3 * px, 0);
    applyLimbSegmentUVs(lowOverGeo, uOver, vOver, wPx, dPx, 'lower');
    lowerPivot.add(new THREE.Mesh(lowOverGeo, overlayMaterial));

    upperPivot.add(lowerPivot);
    return { upperPivot, lowerPivot };
  };

  // 3. Articulated Arms + Tactical Flashlight on Right Forearm
  const rightArm = buildArticulatedLimb(40, 16, 40, 32, 4, 4);
  const rightArmPivot = rightArm.upperPivot;
  const rightElbowPivot = rightArm.lowerPivot;
  rightArmPivot.position.set(-6 * px, 10 * px, 0);
  chestPivot.add(rightArmPivot);

  const torchMat = new THREE.MeshStandardMaterial({ color: '#27272a', metalness: 0.85, roughness: 0.25 });
  const torchBody = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.24, 8), torchMat);
  torchBody.rotation.x = Math.PI / 2;
  torchBody.position.set(0, -5.2 * px, -0.14);
  rightElbowPivot.add(torchBody);

  const lensMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#fde047',
    emissiveIntensity: 0,
    roughness: 0.1,
  });
  const flashlightLens = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.02, 8), lensMat);
  flashlightLens.rotation.x = Math.PI / 2;
  flashlightLens.position.set(0, -5.2 * px, -0.26);
  rightElbowPivot.add(flashlightLens);

  const beamGeo = new THREE.ConeGeometry(1.25, 8.2, 16, 1, true);
  beamGeo.translate(0, -4.1, 0);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = createVolumetricConeMaterial('#fef3c7', 0.15);
  const flashlightCone = new THREE.Mesh(beamGeo, beamMat);
  flashlightCone.position.set(0, -5.2 * px, -0.26);
  flashlightCone.visible = false;
  rightElbowPivot.add(flashlightCone);

  const leftArm = buildArticulatedLimb(32, 48, 48, 48, 4, 4);
  const leftArmPivot = leftArm.upperPivot;
  const leftElbowPivot = leftArm.lowerPivot;
  leftArmPivot.position.set(6 * px, 10 * px, 0);
  chestPivot.add(leftArmPivot);

  // 4. Articulated Legs (Hip + Knee + Pant overlays)
  const rightLeg = buildArticulatedLimb(0, 16, 0, 32, 4, 4);
  const rightLegPivot = rightLeg.upperPivot;
  const rightKneePivot = rightLeg.lowerPivot;
  rightLegPivot.position.set(-2 * px, 12 * px, 0);
  bodyRoot.add(rightLegPivot);

  const leftLeg = buildArticulatedLimb(16, 48, 0, 48, 4, 4);
  const leftLegPivot = leftLeg.upperPivot;
  const leftKneePivot = leftLeg.lowerPivot;
  leftLegPivot.position.set(2 * px, 12 * px, 0);
  bodyRoot.add(leftLegPivot);

  // 5. Ground Contact Shadow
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

  const applyNewTexture = (tex: THREE.Texture) => {
    activeTex.dispose();
    activeTex = tex;
    material.map = tex;
    material.needsUpdate = true;
    overlayMaterial.map = tex;
    overlayMaterial.needsUpdate = true;
  };

  const setSkinFromPalette = (id: BuiltinSkinId) => {
    const pal = BUILTIN_SKINS.find((s) => s.id === id) ?? BUILTIN_SKINS[0];
    const nextCanvas = generateBuiltinSkinCanvas(pal);
    const tex = new THREE.CanvasTexture(nextCanvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    applyNewTexture(tex);
  };

  const setSkinFromDataUrl = (dataUrl: string) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, 64, img.height === 32 ? 32 : 64);

      if (img.height === 32) {
        // Legacy 64x32 skin conversion -> mirror right leg & arm onto 64x64 left slots
        const mirrorRect = (sx: number, sy: number, sw: number, sh: number, dx: number, dy: number) => {
          ctx.save();
          ctx.translate(dx + sw, dy);
          ctx.scale(-1, 1);
          ctx.drawImage(c, sx, sy, sw, sh, 0, 0, sw, sh);
          ctx.restore();
        };
        // Right Leg -> Left Leg
        mirrorRect(4, 16, 4, 4, 20, 48);
        mirrorRect(8, 16, 4, 4, 24, 48);
        mirrorRect(0, 20, 4, 12, 24, 52);
        mirrorRect(4, 20, 4, 12, 20, 52);
        mirrorRect(8, 20, 4, 12, 16, 52);
        mirrorRect(12, 20, 4, 12, 28, 52);
        // Right Arm -> Left Arm
        mirrorRect(44, 16, 4, 4, 36, 48);
        mirrorRect(48, 16, 4, 4, 40, 48);
        mirrorRect(40, 20, 4, 12, 40, 52);
        mirrorRect(44, 20, 4, 12, 36, 52);
        mirrorRect(48, 20, 4, 12, 32, 52);
        mirrorRect(52, 20, 4, 12, 44, 52);
      }

      const tex = new THREE.CanvasTexture(c);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      applyNewTexture(tex);
    };
    img.src = dataUrl;
  };

  if (customSkinUrl) {
    setSkinFromDataUrl(customSkinUrl);
  }

  let walkPhase = 0;
  let ikPelvisOffset = 0;
  let ikLeftOffset = 0;
  let ikRightOffset = 0;
  let wasAirborne = false;
  let landingSquash = 0;
  let swimBlend = 0;
  let moveBlend = 0;

  const animate = (
    dt: number,
    elapsed: number,
    moving: boolean,
    sprinting: boolean,
    pitch: number,
    flashlightOn: boolean,
    volumetricEnabled = true,
    footIk?: FootIkContext,
  ): FootIkResult => {
    const inWater = footIk?.inWater ?? false;
    const grounded = footIk?.grounded ?? true;
    const vVel = footIk?.verticalVel ?? 0;
    const yawVel = footIk?.yawVel ?? 0;

    if (!grounded && !inWater) {
      wasAirborne = true;
    } else if (wasAirborne && grounded && !inWater) {
      wasAirborne = false;
      landingSquash = Math.min(0.24, Math.max(0.08, Math.abs(vVel) * 0.015));
    }
    landingSquash = THREE.MathUtils.damp(landingSquash, 0, 14, dt);

    moveBlend = THREE.MathUtils.damp(moveBlend, moving ? 1 : 0, 10, dt);
    swimBlend = THREE.MathUtils.damp(swimBlend, inWater ? 1 : 0, 7.5, dt);

    if (moving || inWater) {
      const rate = inWater ? (moving ? 6.8 : 3.2) : sprinting ? 14.2 : 9.2;
      walkPhase += dt * rate;
    } else {
      // Smoothly settle stride phase toward nearest zero-crossing so legs rest evenly
      const mod = walkPhase % (Math.PI * 2);
      const nearestZero = mod > Math.PI ? walkPhase + (Math.PI * 2 - mod) : walkPhase - mod;
      walkPhase = THREE.MathUtils.damp(walkPhase, nearestZero, 9, dt);
    }

    const strideAmp = (sprinting ? 0.78 : 0.54) * moveBlend;
    const swing = Math.sin(walkPhase) * strideAmp;
    const swingPrev = Math.sin(walkPhase - 0.55) * strideAmp;
    const breathe = Math.sin(elapsed * 2.0);
    const idleArm = breathe * 0.045;

    // Ground-Adaptive Foot IK Solver (also drives smooth knee flexion on steep slopes)
    let targetPelvisOffset = 0;
    let targetLeftHipLift = 0;
    let targetRightHipLift = 0;
    let ikSlopePitchBias = 0;

    if (footIk && footIk.enabled && grounded && !inWater) {
      const cosY = Math.cos(footIk.yaw);
      const sinY = Math.sin(footIk.yaw);
      const hipHalf = 2.4 * px;
      const rightFootX = footIk.worldX - cosY * hipHalf;
      const rightFootZ = footIk.worldZ + sinY * hipHalf;
      const leftFootX = footIk.worldX + cosY * hipHalf;
      const leftFootZ = footIk.worldZ - sinY * hipHalf;

      const leftDelta = THREE.MathUtils.clamp(
        footIk.sampler.getHeight(leftFootX, leftFootZ) - footIk.worldY,
        -0.36,
        0.36,
      );
      const rightDelta = THREE.MathUtils.clamp(
        footIk.sampler.getHeight(rightFootX, rightFootZ) - footIk.worldY,
        -0.36,
        0.36,
      );

      const minFoot = Math.min(leftDelta, rightDelta);
      targetPelvisOffset = minFoot * 0.85;
      targetLeftHipLift = Math.max(0, leftDelta - minFoot);
      targetRightHipLift = Math.max(0, rightDelta - minFoot);
      ikSlopePitchBias = (leftDelta - rightDelta) * 0.45;
    }

    ikPelvisOffset = THREE.MathUtils.damp(ikPelvisOffset, targetPelvisOffset, 15, dt);
    ikLeftOffset = THREE.MathUtils.damp(ikLeftOffset, targetLeftHipLift, 16, dt);
    ikRightOffset = THREE.MathUtils.damp(ikRightOffset, targetRightHipLift, 16, dt);

    // Fluid vertical stride bounce + landing compression + swim buoy float
    const strideBounce = Math.abs(Math.sin(walkPhase)) * (sprinting ? 0.068 : 0.032) * moveBlend * (1 - swimBlend);
    const swimBob = Math.sin(elapsed * 2.6) * 0.06 * swimBlend;
    bodyRoot.position.y = ikPelvisOffset + strideBounce - landingSquash * 0.35 + swimBob;

    // Horizontal swim body tilt + slight turning roll
    const targetBodyPitch = inWater
      ? -(moving ? 0.88 - Math.max(-0.45, Math.min(0.45, pitch * 0.45)) : 0.18)
      : 0;
    bodyRoot.rotation.x = THREE.MathUtils.damp(bodyRoot.rotation.x, targetBodyPitch, 8, dt);
    bodyRoot.rotation.z = THREE.MathUtils.damp(
      bodyRoot.rotation.z,
      ikSlopePitchBias * 0.25 + THREE.MathUtils.clamp(yawVel * 0.06, -0.16, 0.16),
      12,
      dt,
    );

    // Chest lean, twist & breathing micro-motion
    const targetChestPitch = inWater
      ? 0.08
      : !grounded
        ? THREE.MathUtils.clamp(-vVel * 0.02, -0.22, 0.24)
        : (sprinting ? -0.18 : -0.06) * moveBlend - landingSquash * 0.55;
    const targetChestYaw = swing * 0.14 * (1 - swimBlend);
    chestPivot.rotation.x = THREE.MathUtils.damp(chestPivot.rotation.x, targetChestPitch, 11, dt);
    chestPivot.rotation.y = THREE.MathUtils.damp(chestPivot.rotation.y, targetChestYaw, 12, dt);
    chestPivot.position.y = 12 * px + breathe * 0.008 * (1 - moveBlend);

    // Legs & Knees (walk/sprint + airborne tuck + IK bend + underwater flutter kick)
    leftLegPivot.position.y = 12 * px + ikLeftOffset;
    rightLegPivot.position.y = 12 * px + ikRightOffset;

    const airFactor = grounded || inWater ? 0 : 1;
    const flutterL = Math.sin(walkPhase * 1.45) * (moving ? 0.48 : 0.24);
    const flutterR = -flutterL;

    const landHipL = swing + ikLeftOffset * 1.35 + airFactor * 0.42 + landingSquash * 0.85;
    const landHipR = -swing + ikRightOffset * 1.35 - airFactor * 0.28 + landingSquash * 0.85;
    const targetHipL = THREE.MathUtils.lerp(landHipL, flutterL, swimBlend);
    const targetHipR = THREE.MathUtils.lerp(landHipR, flutterR, swimBlend);

    leftLegPivot.rotation.x = THREE.MathUtils.damp(leftLegPivot.rotation.x, targetHipL, 14, dt);
    rightLegPivot.rotation.x = THREE.MathUtils.damp(rightLegPivot.rotation.x, targetHipR, 14, dt);

    // Bend knees naturally on swing-back, airborne tuck, landing squash, & slope Foot IK!
    const kneeWalkL = Math.max(0, -Math.sin(walkPhase - 0.35)) * (sprinting ? 0.72 : 0.46) * moveBlend;
    const kneeWalkR = Math.max(0, Math.sin(walkPhase - 0.35)) * (sprinting ? 0.72 : 0.46) * moveBlend;
    const targetKneeL = THREE.MathUtils.lerp(
      -(kneeWalkL + ikLeftOffset * 1.7 + airFactor * 0.65 + landingSquash * 1.5),
      -Math.max(0.08, flutterL * 0.75 + 0.25),
      swimBlend,
    );
    const targetKneeR = THREE.MathUtils.lerp(
      -(kneeWalkR + ikRightOffset * 1.7 + airFactor * 0.35 + landingSquash * 1.5),
      -Math.max(0.08, flutterR * 0.75 + 0.25),
      swimBlend,
    );
    leftKneePivot.rotation.x = THREE.MathUtils.damp(leftKneePivot.rotation.x, targetKneeL, 15, dt);
    rightKneePivot.rotation.x = THREE.MathUtils.damp(rightKneePivot.rotation.x, targetKneeR, 15, dt);

    // Arms & Elbows (fluid walk swing + underwater breaststroke/paddle + airborne + flashlight aim)
    const swimArmL = Math.sin(walkPhase) * 0.85 + 0.65;
    const swimArmR = -Math.sin(walkPhase) * 0.85 + 0.65;
    const swimSpreadL = (Math.cos(walkPhase) * 0.5 + 0.5) * 0.55;
    const swimSpreadR = -(Math.cos(walkPhase) * 0.5 + 0.5) * 0.55;

    const targetLeftShoulderX = THREE.MathUtils.lerp(
      -swingPrev * 0.92 + idleArm + airFactor * 0.45,
      swimArmL,
      swimBlend,
    );
    const targetLeftShoulderZ = THREE.MathUtils.lerp(
      0.06 + airFactor * 0.35 + (sprinting ? 0.08 : 0),
      swimSpreadL,
      swimBlend,
    );
    leftArmPivot.rotation.x = THREE.MathUtils.damp(leftArmPivot.rotation.x, targetLeftShoulderX, 13, dt);
    leftArmPivot.rotation.z = THREE.MathUtils.damp(leftArmPivot.rotation.z, targetLeftShoulderZ, 11, dt);

    const targetLeftElbowX = THREE.MathUtils.lerp(
      0.16 + Math.max(0, -swingPrev) * 0.52 + (sprinting ? 0.48 : 0.08) * moveBlend,
      0.42 + Math.cos(walkPhase) * 0.35,
      swimBlend,
    );
    leftElbowPivot.rotation.x = THREE.MathUtils.damp(leftElbowPivot.rotation.x, targetLeftElbowX, 14, dt);

    // Right arm aims physical flashlight accurately toward player pitch or swings smoothly
    const targetRightShoulderX = flashlightOn
      ? Math.PI * 0.42 + pitch * 0.85 - bodyRoot.rotation.x * 0.75 + breathe * 0.02
      : THREE.MathUtils.lerp(
          swingPrev * 0.92 - idleArm + airFactor * 0.52,
          swimArmR,
          swimBlend,
        );
    const targetRightShoulderZ = flashlightOn
      ? -0.08
      : THREE.MathUtils.lerp(-0.06 - airFactor * 0.35 - (sprinting ? 0.08 : 0), swimSpreadR, swimBlend);
    rightArmPivot.rotation.x = THREE.MathUtils.damp(rightArmPivot.rotation.x, targetRightShoulderX, 15, dt);
    rightArmPivot.rotation.z = THREE.MathUtils.damp(rightArmPivot.rotation.z, targetRightShoulderZ, 12, dt);

    const targetRightElbowX = flashlightOn
      ? 0.14 + Math.sin(walkPhase) * 0.04 * moveBlend
      : THREE.MathUtils.lerp(
          0.16 + Math.max(0, swingPrev) * 0.52 + (sprinting ? 0.48 : 0.08) * moveBlend,
          0.42 - Math.cos(walkPhase) * 0.35,
          swimBlend,
        );
    rightElbowPivot.rotation.x = THREE.MathUtils.damp(rightElbowPivot.rotation.x, targetRightElbowX, 15, dt);

    // Head tracks pitch + gentle idle glance + counteracts swim torso tilt
    const idleLookYaw = Math.sin(elapsed * 0.55) * 0.06 * (1 - moveBlend);
    headPivot.rotation.x = THREE.MathUtils.damp(
      headPivot.rotation.x,
      pitch * 0.72 - bodyRoot.rotation.x * 0.55,
      15,
      dt,
    );
    headPivot.rotation.y = THREE.MathUtils.damp(
      headPivot.rotation.y,
      idleLookYaw + THREE.MathUtils.clamp(yawVel * 0.12, -0.35, 0.35),
      12,
      dt,
    );

    // Volumetric Flashlight Cone & Lens glow
    flashlightCone.visible = flashlightOn && volumetricEnabled;
    beamMat.uniforms.uTime.value = elapsed;
    beamMat.uniforms.uOpacity.value = flashlightOn && volumetricEnabled ? 0.14 : 0;
    (flashlightLens.material as THREE.MeshStandardMaterial).emissiveIntensity = flashlightOn ? 3.5 : 0;

    return { leftOffset: ikLeftOffset, rightOffset: ikRightOffset };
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
    bodyRoot,
    chestPivot,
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
