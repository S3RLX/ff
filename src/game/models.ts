import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ProceduralTextureSet } from './textures';

export interface SharedFoliageAssets {
  pineTrunkGeo: THREE.BufferGeometry;
  pineCrownGeo: THREE.BufferGeometry;
  birchTrunkGeo: THREE.BufferGeometry;
  birchCrownGeo: THREE.BufferGeometry;
  boulderGeo: THREE.BufferGeometry;
  fernGeo: THREE.BufferGeometry;

  pineTrunkMat: THREE.MeshStandardMaterial;
  pineCrownMat: THREE.MeshStandardMaterial;
  birchTrunkMat: THREE.MeshStandardMaterial;
  birchCrownMat: THREE.MeshStandardMaterial;
  boulderMat: THREE.MeshStandardMaterial;
  fernMat: THREE.MeshStandardMaterial;

  cabinTimberMat: THREE.MeshStandardMaterial;
  cabinRoofMat: THREE.MeshStandardMaterial;
  cabinStoneMat: THREE.MeshStandardMaterial;
  cabinWindowMat: THREE.MeshStandardMaterial;

  updateWindShader: (elapsed: number) => void;
  dispose: () => void;
}

function displaceGeometry(
  geo: THREE.BufferGeometry,
  amount: number,
  seedOffset = 0,
): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      Math.sin(x * 3.1 + y * 2.7 + seedOffset) *
      Math.cos(z * 3.3 - y * 1.9 + seedOffset * 0.5);
    pos.setXYZ(i, x + n * amount, y + n * amount * 0.4, z + n * amount);
  }
  geo.computeVertexNormals();
  return geo;
}

function ensureNonIndexedUniform(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
}

function attachWindSway(mat: THREE.MeshStandardMaterial, amplitude: number): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = { value: 0 };
    mat.userData.windShader = shader;
    shader.vertexShader =
      'uniform float uWindTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float swayMask = clamp((position.y - 1.2) * 0.18, 0.0, 1.0);
        transformed.x += sin(uWindTime * 1.6 + position.y * 0.7) * ${amplitude.toFixed(3)} * swayMask;
        transformed.z += cos(uWindTime * 1.3 + position.x * 0.9) * ${(amplitude * 0.65).toFixed(3)} * swayMask;
        `,
      );
  };
}

export function createSharedFoliageAssets(textures: ProceduralTextureSet): SharedFoliageAssets {
  // 1. Composite Pine Trunk
  const trunkMain = new THREE.CylinderGeometry(0.14, 0.34, 4.6, 7, 1);
  trunkMain.translate(0, 2.3, 0);
  const root1 = new THREE.CylinderGeometry(0.08, 0.24, 0.9, 5);
  root1.rotateZ(0.35);
  root1.translate(-0.18, 0.35, 0);
  const root2 = new THREE.CylinderGeometry(0.08, 0.24, 0.9, 5);
  root2.rotateZ(-0.32);
  root2.rotateY(2.1);
  root2.translate(0.15, 0.35, 0.12);
  const pineTrunkGeo = mergeGeometries([
    ensureNonIndexedUniform(trunkMain),
    ensureNonIndexedUniform(root1),
    ensureNonIndexedUniform(root2),
  ]);
  trunkMain.dispose();
  root1.dispose();
  root2.dispose();

  // 2. Composite Pine Foliage (4 layered organic bough cones)
  const tiers: THREE.BufferGeometry[] = [];
  const tierSpecs = [
    { r: 2.05, h: 2.4, y: 2.6, segs: 8, disp: 0.14 },
    { r: 1.72, h: 2.3, y: 3.9, segs: 8, disp: 0.12 },
    { r: 1.32, h: 2.1, y: 5.15, segs: 7, disp: 0.1 },
    { r: 0.85, h: 1.9, y: 6.35, segs: 7, disp: 0.06 },
  ];
  for (let i = 0; i < tierSpecs.length; i++) {
    const spec = tierSpecs[i];
    const cone = new THREE.ConeGeometry(spec.r, spec.h, spec.segs, 2);
    cone.rotateY(i * 0.7);
    cone.translate(0, spec.y, 0);
    displaceGeometry(cone, spec.disp, i * 3.1);
    tiers.push(ensureNonIndexedUniform(cone));
    cone.dispose();
  }
  const pineCrownGeo = mergeGeometries(tiers);
  tiers.forEach((t) => t.dispose());

  // 3. Composite Birch Trunk + Forks
  const bTrunk = new THREE.CylinderGeometry(0.13, 0.26, 3.2, 7);
  bTrunk.translate(0, 1.6, 0);
  const bBranch1 = new THREE.CylinderGeometry(0.06, 0.12, 1.5, 5);
  bBranch1.rotateZ(0.55);
  bBranch1.translate(-0.42, 2.9, 0.1);
  const bBranch2 = new THREE.CylinderGeometry(0.06, 0.11, 1.4, 5);
  bBranch2.rotateZ(-0.48);
  bBranch2.rotateY(1.4);
  bBranch2.translate(0.32, 3.0, -0.2);
  const birchTrunkGeo = mergeGeometries([
    ensureNonIndexedUniform(bTrunk),
    ensureNonIndexedUniform(bBranch1),
    ensureNonIndexedUniform(bBranch2),
  ]);
  bTrunk.dispose();
  bBranch1.dispose();
  bBranch2.dispose();

  // 4. Composite Birch Canopy
  const bBlobs: THREE.BufferGeometry[] = [];
  const blobSpecs = [
    { r: 1.45, x: 0, y: 4.1, z: 0 },
    { r: 1.1, x: -0.9, y: 3.6, z: 0.35 },
    { r: 1.05, x: 0.8, y: 3.7, z: -0.4 },
    { r: 0.9, x: 0.1, y: 4.9, z: 0.25 },
  ];
  for (let i = 0; i < blobSpecs.length; i++) {
    const s = blobSpecs[i];
    const ico = new THREE.IcosahedronGeometry(s.r, 1);
    ico.scale(1.15, 0.85, 1.15);
    ico.translate(s.x, s.y, s.z);
    displaceGeometry(ico, 0.14, i * 5.2);
    bBlobs.push(ensureNonIndexedUniform(ico));
    ico.dispose();
  }
  const birchCrownGeo = mergeGeometries(bBlobs);
  bBlobs.forEach((b) => b.dispose());

  // 5. Composite Granite Boulder Cluster
  const mainRock = new THREE.DodecahedronGeometry(1.1, 1);
  mainRock.scale(1.25, 0.78, 1.05);
  mainRock.translate(0, 0.42, 0);
  displaceGeometry(mainRock, 0.16, 1.7);
  const sideRock = new THREE.DodecahedronGeometry(0.58, 1);
  sideRock.scale(1.1, 0.7, 0.95);
  sideRock.translate(0.92, 0.22, 0.45);
  displaceGeometry(sideRock, 0.09, 4.3);
  const boulderGeo = mergeGeometries([
    ensureNonIndexedUniform(mainRock),
    ensureNonIndexedUniform(sideRock),
  ]);
  mainRock.dispose();
  sideRock.dispose();

  // 6. Undergrowth Fern / Alpine Grass Tuft
  const blades: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const blade = new THREE.ConeGeometry(0.28, 0.95, 3, 1);
    blade.scale(1.0, 1.0, 0.18);
    blade.rotateX(0.45);
    blade.rotateY((i / 5) * Math.PI * 2);
    blade.translate(Math.sin((i / 5) * Math.PI * 2) * 0.16, 0.36, Math.cos((i / 5) * Math.PI * 2) * 0.16);
    blades.push(ensureNonIndexedUniform(blade));
    blade.dispose();
  }
  const fernGeo = mergeGeometries(blades);
  blades.forEach((b) => b.dispose());

  const pineTrunkMat = new THREE.MeshStandardMaterial({
    map: textures.barkAlbedo,
    bumpMap: textures.barkBump,
    bumpScale: 0.06,
    color: '#6b5344',
    roughness: 0.92,
    metalness: 0.0,
  });

  const pineCrownMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.64,
    metalness: 0.02,
  });
  attachWindSway(pineCrownMat, 0.12);

  const birchTrunkMat = new THREE.MeshStandardMaterial({
    map: textures.barkAlbedo,
    bumpMap: textures.barkBump,
    bumpScale: 0.04,
    color: '#cbbca8',
    roughness: 0.85,
    metalness: 0.0,
  });

  const birchCrownMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.6,
    metalness: 0.02,
  });
  attachWindSway(birchCrownMat, 0.15);

  const boulderMat = new THREE.MeshStandardMaterial({
    map: textures.rockAlbedo,
    bumpMap: textures.rockBump,
    bumpScale: 0.08,
    color: '#959a9c',
    roughness: 0.88,
    metalness: 0.05,
  });

  const fernMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.56,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  // Village shared materials
  const cabinTimberMat = new THREE.MeshStandardMaterial({
    map: textures.barkAlbedo,
    bumpMap: textures.barkBump,
    bumpScale: 0.05,
    color: '#8f6949',
    roughness: 0.84,
    metalness: 0.02,
  });

  const cabinRoofMat = new THREE.MeshStandardMaterial({
    map: textures.rockAlbedo,
    color: '#344149',
    roughness: 0.68,
    metalness: 0.08,
  });

  const cabinStoneMat = new THREE.MeshStandardMaterial({
    map: textures.rockAlbedo,
    bumpMap: textures.rockBump,
    bumpScale: 0.06,
    color: '#73787d',
    roughness: 0.9,
    metalness: 0.02,
  });

  const cabinWindowMat = new THREE.MeshStandardMaterial({
    color: '#fde68a',
    emissive: '#f59e0b',
    emissiveIntensity: 1.5,
    roughness: 0.25,
    metalness: 0.1,
  });

  const updateWindShader = (elapsed: number) => {
    if (pineCrownMat.userData.windShader) {
      pineCrownMat.userData.windShader.uniforms.uWindTime.value = elapsed;
    }
    if (birchCrownMat.userData.windShader) {
      birchCrownMat.userData.windShader.uniforms.uWindTime.value = elapsed;
    }
  };

  return {
    pineTrunkGeo,
    pineCrownGeo,
    birchTrunkGeo,
    birchCrownGeo,
    boulderGeo,
    fernGeo,
    pineTrunkMat,
    pineCrownMat,
    birchTrunkMat,
    birchCrownMat,
    boulderMat,
    fernMat,
    cabinTimberMat,
    cabinRoofMat,
    cabinStoneMat,
    cabinWindowMat,
    updateWindShader,
    dispose: () => {
      pineTrunkGeo.dispose();
      pineCrownGeo.dispose();
      birchTrunkGeo.dispose();
      birchCrownGeo.dispose();
      boulderGeo.dispose();
      fernGeo.dispose();
      pineTrunkMat.dispose();
      pineCrownMat.dispose();
      birchTrunkMat.dispose();
      birchCrownMat.dispose();
      boulderMat.dispose();
      fernMat.dispose();
      cabinTimberMat.dispose();
      cabinRoofMat.dispose();
      cabinStoneMat.dispose();
      cabinWindowMat.dispose();
    },
  };
}

/**
 * Composite 7-part Timber Alpine Cabin (grounded bottom-center at y=0)
 */
export function createAlpineCabin(
  assets: SharedFoliageAssets,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
  scale = 1.0,
): THREE.Group {
  const cabin = new THREE.Group();

  // 1. Stone foundation plinth
  const base = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.6, 4.4), assets.cabinStoneMat);
  base.position.y = 0.3;
  base.castShadow = !isSoftwareGl;
  base.receiveShadow = true;
  cabin.add(base);

  // 2. Timber cabin walls
  const walls = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.7, 4.0), assets.cabinTimberMat);
  walls.position.y = 1.95;
  walls.castShadow = !isSoftwareGl;
  walls.receiveShadow = true;
  cabin.add(walls);

  // 3. Pitched A-Frame roof (4-sided prism rotated 45 deg or two sloped eaves)
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.1, 2.25, 4), assets.cabinRoofMat);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.06, 1.0, 0.94);
  roof.position.y = 4.4;
  roof.castShadow = !isSoftwareGl;
  roof.receiveShadow = true;
  cabin.add(roof);

  // 4. Stone Chimney
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.68, 2.4, 0.68), assets.cabinStoneMat);
  chimney.position.set(1.35, 4.2, -0.75);
  chimney.castShadow = !isSoftwareGl;
  cabin.add(chimney);

  // 5. Timber Front Porch Deck & Door
  const porch = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 1.2), assets.cabinTimberMat);
  porch.position.set(0, 0.32, 2.55);
  porch.receiveShadow = true;
  cabin.add(porch);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.85, 0.12), assets.cabinRoofMat);
  door.position.set(0, 1.48, 2.02);
  cabin.add(door);

  // 6. Warm Glowing Windows (front + sides)
  const winGeo = new THREE.BoxGeometry(0.76, 0.76, 0.12);
  const win1 = new THREE.Mesh(winGeo, assets.cabinWindowMat);
  win1.position.set(-1.35, 2.0, 2.01);
  const win2 = new THREE.Mesh(winGeo, assets.cabinWindowMat);
  win2.position.set(1.35, 2.0, 2.01);
  const winSideL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.76, 0.9), assets.cabinWindowMat);
  winSideL.position.set(-2.41, 2.0, 0);
  const winSideR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.76, 0.9), assets.cabinWindowMat);
  winSideR.position.set(2.41, 2.0, 0);
  cabin.add(win1, win2, winSideL, winSideR);

  // 7. Contact Shadow Plane
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 6.4),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.45,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  cabin.add(shadow);

  cabin.scale.setScalar(scale);
  return cabin;
}

/**
 * Composite 5-part Alpine Village Watchtower (grounded at y=0)
 */
export function createWatchtower(
  assets: SharedFoliageAssets,
  isSoftwareGl: boolean,
): THREE.Group {
  const tower = new THREE.Group();
  const postGeo = new THREE.CylinderGeometry(0.14, 0.18, 5.2, 6);
  const offsets = [
    [-1.1, -1.1],
    [1.1, -1.1],
    [-1.1, 1.1],
    [1.1, 1.1],
  ];
  for (const [ox, oz] of offsets) {
    const post = new THREE.Mesh(postGeo, assets.cabinTimberMat);
    post.position.set(ox, 2.6, oz);
    post.castShadow = !isSoftwareGl;
    tower.add(post);
  }

  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.25, 3.0), assets.cabinTimberMat);
  deck.position.y = 3.5;
  deck.castShadow = !isSoftwareGl;
  deck.receiveShadow = true;
  tower.add(deck);

  const rail = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.75, 2.85), assets.cabinStoneMat);
  rail.position.y = 4.0;
  rail.scale.set(1, 1, 1);
  // Make rail hollow-looking via frame bars instead of solid block
  rail.visible = false;
  tower.add(rail);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.5, 1.45, 4), assets.cabinRoofMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 5.95;
  roof.castShadow = !isSoftwareGl;
  tower.add(roof);

  const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.32), assets.cabinWindowMat);
  lantern.position.y = 4.65;
  tower.add(lantern);

  return tower;
}

/**
 * Composite Village Campfire Pit with warm light
 */
export function createCampfire(assets: SharedFoliageAssets): THREE.Group {
  const fire = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), assets.cabinStoneMat);
    stone.position.set(Math.cos(a) * 0.85, 0.14, Math.sin(a) * 0.85);
    fire.add(stone);
  }
  const logGeo = new THREE.CylinderGeometry(0.08, 0.09, 1.1, 5);
  for (let i = 0; i < 3; i++) {
    const log = new THREE.Mesh(logGeo, assets.cabinTimberMat);
    log.rotation.z = Math.PI / 2 - 0.18;
    log.rotation.y = (i / 3) * Math.PI;
    log.position.y = 0.16;
    fire.add(log);
  }
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.32, 0.75, 6),
    new THREE.MeshBasicMaterial({ color: '#fb923c' }),
  );
  flame.position.y = 0.42;
  fire.add(flame);

  const light = new THREE.PointLight('#fb923c', 3.4, 18, 1.8);
  light.position.y = 0.9;
  fire.add(light);

  return fire;
}

export interface BeaconModel {
  group: THREE.Group;
  crystalMesh: THREE.Mesh;
  crystalMat: THREE.MeshStandardMaterial;
  haloLight: THREE.PointLight;
  beamMesh: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
}

export function createSurveyBeaconModel(
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
): BeaconModel {
  const group = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.rockAlbedo,
    bumpMap: textures.rockBump,
    bumpScale: 0.05,
    color: '#7f8488',
    roughness: 0.88,
    metalness: 0.04,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: '#c89b4b',
    roughness: 0.28,
    metalness: 0.88,
  });

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 0.42, 8), stoneMat);
  plinth.position.y = 0.21;
  plinth.castShadow = !isSoftwareGl;
  plinth.receiveShadow = true;
  group.add(plinth);

  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.76, 1.45, 6), stoneMat);
  pillar.position.y = 1.12;
  pillar.castShadow = !isSoftwareGl;
  pillar.receiveShadow = true;
  group.add(pillar);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.16, 12), brassMat);
  collar.position.y = 1.92;
  group.add(collar);

  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 6), brassMat);
    strut.position.set(Math.cos(angle) * 0.44, 2.45, Math.sin(angle) * 0.44);
    group.add(strut);
  }

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.66, 0.52, 8), brassMat);
  cap.position.y = 3.16;
  cap.castShadow = !isSoftwareGl;
  group.add(cap);

  const crystalMat = new THREE.MeshStandardMaterial({
    color: '#4fc3f7',
    emissive: '#0ea5e9',
    emissiveIntensity: 1.4,
    roughness: 0.15,
    metalness: 0.15,
  });
  const crystalMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), crystalMat);
  crystalMesh.position.y = 2.45;
  group.add(crystalMesh);

  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 3.8),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.04;
  group.add(contactShadow);

  const beamMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.15,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const beamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.65, 30, 12, 1, true), beamMat);
  beamMesh.position.y = 17.5;
  group.add(beamMesh);

  const haloLight = new THREE.PointLight('#38bdf8', 2.6, 18, 1.8);
  haloLight.position.y = 2.55;
  group.add(haloLight);

  return { group, crystalMesh, crystalMat, haloLight, beamMesh, beamMat };
}
