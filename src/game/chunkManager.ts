import * as THREE from 'three';
import { CHUNK_SIZE, TerrainSampler, WATER_LEVEL, type VillageSpec } from './noise';
import {
  createAlpineCabin,
  createCampfire,
  createSurveyBeaconModel,
  createWatchtower,
  type BeaconModel,
  type SharedFoliageAssets,
} from './models';
import type { ProceduralTextureSet } from './textures';
import type { GraphicsQuality } from './types';

export interface CircleCollider {
  x: number;
  z: number;
  radius: number;
}

export interface WorldBeacon {
  id: string;
  x: number;
  y: number;
  z: number;
  activated: boolean;
  model: BeaconModel;
}

export interface DynamicPhysicsProp {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  radius: number;
  mass: number;
  chunkKey: string;
}

interface ChunkData {
  key: string;
  cx: number;
  cz: number;
  lastTouched: number;
  group: THREE.Group;
  terrainGeo: THREE.BufferGeometry;
  waterGeo?: THREE.BufferGeometry;
  colliders: CircleCollider[];
  beacon?: WorldBeacon;
  village?: VillageSpec;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _normal = { x: 0, y: 1, z: 0 };

export class ChunkManager {
  private scene: THREE.Scene;
  private sampler: TerrainSampler;
  private textures: ProceduralTextureSet;
  private foliage: SharedFoliageAssets;
  private isSoftwareGl: boolean;

  private terrainMat: THREE.MeshStandardMaterial;
  private waterMat: THREE.MeshStandardMaterial;
  private crateMat: THREE.MeshStandardMaterial;

  private chunks = new Map<string, ChunkData>();
  private activatedBeaconIds = new Set<string>();
  private generationQueue: Array<{ cx: number; cz: number; distSq: number }> = [];
  private dynamicProps: DynamicPhysicsProp[] = [];
  private lastCenterCx = Number.NaN;
  private lastCenterCz = Number.NaN;

  private chunkRadius = 3;
  private terrainSegments = 36;
  private foliageScale = 1.0;
  private autoCleanCache = true;
  private totalDisposedChunks = 0;
  private cacheCleanupTimer = 0;

  constructor(
    scene: THREE.Scene,
    sampler: TerrainSampler,
    textures: ProceduralTextureSet,
    foliage: SharedFoliageAssets,
    isSoftwareGl: boolean,
  ) {
    this.scene = scene;
    this.sampler = sampler;
    this.textures = textures;
    this.foliage = foliage;
    this.isSoftwareGl = isSoftwareGl;

    // Terrain PBR Material with wet shoreline darkening & micro-slope contrast shader
    this.terrainMat = new THREE.MeshStandardMaterial({
      map: textures.terrainAlbedo,
      bumpMap: textures.terrainBump,
      bumpScale: 0.14,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
    });

    // Flowing River & Lake PBR Shader
    this.waterMat = new THREE.MeshStandardMaterial({
      color: '#195666',
      normalMap: textures.waterNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.11,
      metalness: 0.28,
      transparent: true,
      opacity: 0.84,
    });
    this.waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWaterTime = { value: 0 };
      this.waterMat.userData.waterShader = shader;
      shader.vertexShader =
        'uniform float uWaterTime;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          float wave = sin(position.x * 0.45 + uWaterTime * 2.1) * cos(position.z * 0.42 - uWaterTime * 1.7) * 0.06;
          transformed.y += wave;
          `,
        );
    };

    this.crateMat = new THREE.MeshStandardMaterial({
      map: textures.barkAlbedo,
      color: '#a3774c',
      roughness: 0.78,
      metalness: 0.04,
    });
  }

  public setSampler(sampler: TerrainSampler): void {
    this.clearAllChunks();
    this.activatedBeaconIds.clear();
    this.sampler = sampler;
    this.lastCenterCx = Number.NaN;
    this.lastCenterCz = Number.NaN;
  }

  public setAutoCleanCache(enabled: boolean): void {
    this.autoCleanCache = enabled;
  }

  public setQualityAndRadius(quality: GraphicsQuality, chunkRadius: number): void {
    const newSegs =
      quality === 'low' ? 20 : quality === 'medium' ? 28 : quality === 'high' ? 36 : 44;
    const newFoliageScale =
      quality === 'low' ? 0.55 : quality === 'medium' ? 0.8 : quality === 'high' ? 1.0 : 1.25;

    const qualityChanged = newSegs !== this.terrainSegments || newFoliageScale !== this.foliageScale;
    this.terrainSegments = newSegs;
    this.foliageScale = newFoliageScale;
    this.chunkRadius = chunkRadius;

    if (qualityChanged) {
      this.clearAllChunks();
    }
    this.lastCenterCx = Number.NaN;
    this.lastCenterCz = Number.NaN;
  }

  public syncActivatedBeacons(ids: string[]): void {
    for (const id of ids) {
      this.activatedBeaconIds.add(id);
      const chunk = this.chunks.get(id);
      if (chunk?.beacon && !chunk.beacon.activated) {
        chunk.beacon.activated = true;
        this.applyBeaconLitVisual(chunk.beacon);
      }
    }
  }

  public update(dt: number, playerX: number, playerZ: number, elapsed: number, immediateWarmup = false): void {
    this.textures.waterNormal.offset.set(elapsed * 0.045, elapsed * 0.032);
    if (this.waterMat.userData.waterShader) {
      this.waterMat.userData.waterShader.uniforms.uWaterTime.value = elapsed;
    }
    this.foliage.updateWindShader(elapsed);

    const cx = Math.floor((playerX + CHUNK_SIZE * 0.5) / CHUNK_SIZE);
    const cz = Math.floor((playerZ + CHUNK_SIZE * 0.5) / CHUNK_SIZE);

    if (cx !== this.lastCenterCx || cz !== this.lastCenterCz) {
      this.lastCenterCx = cx;
      this.lastCenterCz = cz;
      this.refreshChunkSet(cx, cz, elapsed);
    }

    const budget = immediateWarmup ? this.generationQueue.length : 2;
    for (let i = 0; i < budget && this.generationQueue.length > 0; i++) {
      const next = this.generationQueue.shift()!;
      const key = `${next.cx},${next.cz}`;
      if (!this.chunks.has(key)) {
        const chunk = this.buildChunk(next.cx, next.cz, elapsed);
        this.chunks.set(key, chunk);
        this.scene.add(chunk.group);
      }
    }

    // Periodic Auto Cache Removal (frees GPU geometry & inactive distant chunks beyond keepRadius)
    if (this.autoCleanCache) {
      this.cacheCleanupTimer += dt;
      if (this.cacheCleanupTimer >= 3.0) {
        this.cacheCleanupTimer = 0;
        this.purgeUnusedCache(cx, cz);
      }
    }

    // Animate beacon crystals
    for (const chunk of this.chunks.values()) {
      const dx = Math.abs(chunk.cx - cx);
      const dz = Math.abs(chunk.cz - cz);
      if (dx <= this.chunkRadius && dz <= this.chunkRadius) {
        chunk.lastTouched = elapsed;
      }
      if (chunk.beacon) {
        const b = chunk.beacon;
        b.model.crystalMesh.rotation.y = elapsed * (b.activated ? 1.8 : 0.9);
        b.model.crystalMesh.position.y = 2.45 + Math.sin(elapsed * 2.2) * 0.08;
      }
    }
  }

  public purgeUnusedCache(centerCx?: number, centerCz?: number): number {
    const cx = centerCx ?? this.lastCenterCx;
    const cz = centerCz ?? this.lastCenterCz;
    if (!Number.isFinite(cx) || !Number.isFinite(cz)) return 0;

    let removed = 0;
    const strictRadius = this.chunkRadius + 1;
    for (const [key, chunk] of this.chunks.entries()) {
      const dx = Math.abs(chunk.cx - cx);
      const dz = Math.abs(chunk.cz - cz);
      if (dx > strictRadius || dz > strictRadius) {
        this.disposeChunk(chunk);
        this.chunks.delete(key);
        removed++;
      }
    }
    return removed;
  }

  private refreshChunkSet(centerCx: number, centerCz: number, elapsed: number): void {
    const keepRadius = this.chunkRadius;
    const unloadRadius = this.autoCleanCache ? keepRadius + 1 : keepRadius + 3;

    for (const [key, chunk] of this.chunks.entries()) {
      const dx = Math.abs(chunk.cx - centerCx);
      const dz = Math.abs(chunk.cz - centerCz);
      if (dx > unloadRadius || dz > unloadRadius) {
        this.disposeChunk(chunk);
        this.chunks.delete(key);
      } else if (dx <= keepRadius && dz <= keepRadius) {
        chunk.lastTouched = elapsed;
      }
    }

    const pending: Array<{ cx: number; cz: number; distSq: number }> = [];
    for (let dz = -keepRadius; dz <= keepRadius; dz++) {
      for (let dx = -keepRadius; dx <= keepRadius; dx++) {
        const targetCx = centerCx + dx;
        const targetCz = centerCz + dz;
        const key = `${targetCx},${targetCz}`;
        if (!this.chunks.has(key)) {
          pending.push({ cx: targetCx, cz: targetCz, distSq: dx * dx + dz * dz });
        }
      }
    }
    pending.sort((a, b) => a.distSq - b.distSq);
    this.generationQueue = pending;
  }

  private buildChunk(cx: number, cz: number, elapsed: number): ChunkData {
    const key = `${cx},${cz}`;
    const group = new THREE.Group();
    const worldOriginX = cx * CHUNK_SIZE;
    const worldOriginZ = cz * CHUNK_SIZE;
    group.position.set(worldOriginX, 0, worldOriginZ);

    const segs = this.terrainSegments;
    const terrainGeo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, segs, segs);
    terrainGeo.rotateX(-Math.PI / 2);

    const pos = terrainGeo.attributes.position;
    const norm = terrainGeo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);

    let hasWater = false;
    const colliders: CircleCollider[] = [];

    const colSand = new THREE.Color('#6b6352');
    const colRiverPebble = new THREE.Color('#4f5759');
    const colMoss = new THREE.Color('#2f4d28');
    const colMeadow = new THREE.Color('#4d6b34');
    const colVillageGrass = new THREE.Color('#5a7039');
    const colRock = new THREE.Color('#6c7175');
    const colSnow = new THREE.Color('#e8eff5');
    const tmpCol = new THREE.Color();

    const village = this.sampler.getVillageForChunk(cx, cz) ?? undefined;

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wx = worldOriginX + lx;
      const wz = worldOriginZ + lz;

      const h = this.sampler.getHeight(wx, wz);
      pos.setY(i, h);
      if (h < WATER_LEVEL + 0.45) hasWater = true;

      this.sampler.getNormal(wx, wz, _normal);
      norm.setXYZ(i, _normal.x, _normal.y, _normal.z);

      const slope = 1.0 - _normal.y;
      const moisture = this.sampler.fbm2D(wx * 0.008 + 12, wz * 0.008 - 7, 2) * 0.5 + 0.5;
      const river = this.sampler.getRiverFactor(wx, wz);

      tmpCol.copy(colMoss).lerp(colMeadow, moisture);

      if (this.sampler.isNearVillage(wx, wz, 0)) {
        tmpCol.lerp(colVillageGrass, 0.65);
      }

      if (river > 0.05) {
        tmpCol.lerp(colRiverPebble, Math.min(1, river * 1.3));
      } else if (h < WATER_LEVEL + 1.35) {
        const shoreT = Math.max(0, Math.min(1, (WATER_LEVEL + 1.35 - h) / 2.2));
        tmpCol.lerp(colSand, shoreT);
      }

      const rockStart = h > 24 ? 0.14 : 0.24;
      if (slope > rockStart) {
        const rockT = Math.min(1, (slope - rockStart) / 0.22);
        tmpCol.lerp(colRock, rockT);
      }

      if (h > 29 && slope < 0.42) {
        const altT = Math.min(1, (h - 29) / 11);
        const slopeSnow = 1.0 - Math.max(0, (slope - 0.18) / 0.24);
        tmpCol.lerp(colSnow, altT * slopeSnow * 0.94);
      }

      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }

    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeBoundingSphere();

    const terrainMesh = new THREE.Mesh(terrainGeo, this.terrainMat);
    terrainMesh.receiveShadow = true;
    terrainMesh.castShadow = !this.isSoftwareGl;
    group.add(terrainMesh);

    // River & Lake Water Plane
    let waterGeo: THREE.BufferGeometry | undefined;
    if (hasWater) {
      waterGeo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, 12, 12);
      waterGeo.rotateX(-Math.PI / 2);
      const waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
      waterMesh.position.y = WATER_LEVEL;
      waterMesh.receiveShadow = true;
      group.add(waterMesh);
    }

    // Procedural Auto-Generated Alpine Village (cabins, watchtower, campfire, physics crates)
    if (village) {
      this.populateVillage(group, key, village, worldOriginX, worldOriginZ, colliders);
    }

    // Procedural Trees, Boulders, and Ferns
    const pineTransforms: Array<{ x: number; y: number; z: number; s: number; rot: number; tint: number }> = [];
    const birchTransforms: Array<{ x: number; y: number; z: number; s: number; rot: number; tint: number }> = [];
    const boulderTransforms: Array<{ x: number; y: number; z: number; s: number; rot: number; tint: number }> = [];
    const fernTransforms: Array<{ x: number; y: number; z: number; s: number; rot: number; tint: number }> = [];

    const maxTrees = Math.round(52 * this.foliageScale);
    for (let i = 0; i < maxTrees; i++) {
      const rx = (this.sampler.hash2(cx * 97 + i, cz * 53, 1) - 0.5) * (CHUNK_SIZE - 4);
      const rz = (this.sampler.hash2(cx * 41, cz * 89 + i, 2) - 0.5) * (CHUNK_SIZE - 4);
      const wx = worldOriginX + rx;
      const wz = worldOriginZ + rz;

      if (wx * wx + wz * wz < 42) continue;
      if (this.sampler.isNearVillage(wx, wz, 2)) continue;

      const biome = this.sampler.sampleBiome(wx, wz);
      const treeRoll = this.sampler.hash2(cx * 31 + i, cz * 17 + i, 3);
      if (treeRoll > biome.forestDensity * 0.92) continue;

      const scale = 0.78 + this.sampler.hash2(cx + i, cz - i, 4) * 0.65;
      const rot = this.sampler.hash2(cx - i, cz + i, 5) * Math.PI * 2;
      const tint = this.sampler.hash2(cx + i * 2, cz + i * 3, 6);

      if (biome.height < 14 && biome.moisture > 0.52 && tint > 0.72) {
        birchTransforms.push({ x: rx, y: biome.height - 0.12, z: rz, s: scale * 0.92, rot, tint });
      } else {
        pineTransforms.push({ x: rx, y: biome.height - 0.15, z: rz, s: scale, rot, tint });
      }
      colliders.push({ x: wx, z: wz, radius: 0.48 * scale });
    }

    const maxBoulders = Math.round(14 * this.foliageScale);
    for (let i = 0; i < maxBoulders; i++) {
      const rx = (this.sampler.hash2(cx * 61 + i, cz * 29, 11) - 0.5) * (CHUNK_SIZE - 4);
      const rz = (this.sampler.hash2(cx * 19, cz * 73 + i, 12) - 0.5) * (CHUNK_SIZE - 4);
      const wx = worldOriginX + rx;
      const wz = worldOriginZ + rz;
      if (wx * wx + wz * wz < 36) continue;
      if (this.sampler.isNearVillage(wx, wz, 1)) continue;

      const h = this.sampler.getHeight(wx, wz);
      const slope = this.sampler.getSlope(wx, wz);
      if (h < WATER_LEVEL - 0.6 || slope > 1.1) continue;

      const roll = this.sampler.hash2(cx + i, cz + i, 13);
      if (roll > (h > 22 ? 0.72 : 0.42)) continue;

      const scale = 0.55 + this.sampler.hash2(cx * 3 + i, cz * 5, 14) * 1.15;
      const rot = this.sampler.hash2(cx, cz + i * 7, 15) * Math.PI * 2;
      boulderTransforms.push({ x: rx, y: h - 0.18, z: rz, s: scale, rot, tint: roll });
      colliders.push({ x: wx, z: wz, radius: 1.05 * scale });
    }

    const maxFerns = Math.round(70 * this.foliageScale);
    for (let i = 0; i < maxFerns; i++) {
      const rx = (this.sampler.hash2(cx * 13 + i, cz * 47, 21) - 0.5) * (CHUNK_SIZE - 2);
      const rz = (this.sampler.hash2(cx * 67, cz * 23 + i, 22) - 0.5) * (CHUNK_SIZE - 2);
      const wx = worldOriginX + rx;
      const wz = worldOriginZ + rz;
      if (this.sampler.isNearVillage(wx, wz, -2)) continue;

      const h = this.sampler.getHeight(wx, wz);
      const slope = this.sampler.getSlope(wx, wz);
      if (h < WATER_LEVEL + 0.5 || h > 25 || slope > 0.65) continue;

      const scale = 0.65 + this.sampler.hash2(cx + i, cz, 23) * 0.7;
      const rot = this.sampler.hash2(cx, cz + i, 24) * Math.PI * 2;
      const tint = this.sampler.hash2(cx + i, cz - i, 25);
      fernTransforms.push({ x: rx, y: h - 0.06, z: rz, s: scale, rot, tint });
    }

    if (pineTransforms.length > 0) {
      const trunks = new THREE.InstancedMesh(this.foliage.pineTrunkGeo, this.foliage.pineTrunkMat, pineTransforms.length);
      const crowns = new THREE.InstancedMesh(this.foliage.pineCrownGeo, this.foliage.pineCrownMat, pineTransforms.length);
      trunks.castShadow = !this.isSoftwareGl;
      trunks.receiveShadow = true;
      crowns.castShadow = !this.isSoftwareGl;
      crowns.receiveShadow = true;

      for (let i = 0; i < pineTransforms.length; i++) {
        const t = pineTransforms[i];
        _dummy.position.set(t.x, t.y, t.z);
        _dummy.rotation.set(0, t.rot, 0);
        _dummy.scale.set(t.s, t.s * (0.9 + t.tint * 0.28), t.s);
        _dummy.updateMatrix();
        trunks.setMatrixAt(i, _dummy.matrix);
        crowns.setMatrixAt(i, _dummy.matrix);
        _color.setHSL(0.32 + t.tint * 0.05, 0.36 + t.tint * 0.14, 0.18 + t.tint * 0.1);
        crowns.setColorAt(i, _color);
      }
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
      trunks.computeBoundingSphere();
      crowns.computeBoundingSphere();
      group.add(trunks, crowns);
    }

    if (birchTransforms.length > 0) {
      const trunks = new THREE.InstancedMesh(this.foliage.birchTrunkGeo, this.foliage.birchTrunkMat, birchTransforms.length);
      const crowns = new THREE.InstancedMesh(this.foliage.birchCrownGeo, this.foliage.birchCrownMat, birchTransforms.length);
      trunks.castShadow = !this.isSoftwareGl;
      crowns.castShadow = !this.isSoftwareGl;
      crowns.receiveShadow = true;

      for (let i = 0; i < birchTransforms.length; i++) {
        const t = birchTransforms[i];
        _dummy.position.set(t.x, t.y, t.z);
        _dummy.rotation.set(0, t.rot, 0);
        _dummy.scale.setScalar(t.s);
        _dummy.updateMatrix();
        trunks.setMatrixAt(i, _dummy.matrix);
        crowns.setMatrixAt(i, _dummy.matrix);
        _color.setHSL(0.2 + t.tint * 0.11, 0.48, 0.3 + t.tint * 0.12);
        crowns.setColorAt(i, _color);
      }
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
      trunks.computeBoundingSphere();
      crowns.computeBoundingSphere();
      group.add(trunks, crowns);
    }

    if (boulderTransforms.length > 0) {
      const rocks = new THREE.InstancedMesh(this.foliage.boulderGeo, this.foliage.boulderMat, boulderTransforms.length);
      rocks.castShadow = !this.isSoftwareGl;
      rocks.receiveShadow = true;
      for (let i = 0; i < boulderTransforms.length; i++) {
        const b = boulderTransforms[i];
        _dummy.position.set(b.x, b.y, b.z);
        _dummy.rotation.set((b.tint - 0.5) * 0.2, b.rot, (b.tint - 0.5) * 0.15);
        _dummy.scale.setScalar(b.s);
        _dummy.updateMatrix();
        rocks.setMatrixAt(i, _dummy.matrix);
        _color.setScalar(0.75 + b.tint * 0.32);
        rocks.setColorAt(i, _color);
      }
      rocks.instanceMatrix.needsUpdate = true;
      if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
      rocks.computeBoundingSphere();
      group.add(rocks);
    }

    if (fernTransforms.length > 0) {
      const ferns = new THREE.InstancedMesh(this.foliage.fernGeo, this.foliage.fernMat, fernTransforms.length);
      ferns.receiveShadow = true;
      for (let i = 0; i < fernTransforms.length; i++) {
        const f = fernTransforms[i];
        _dummy.position.set(f.x, f.y, f.z);
        _dummy.rotation.set(0, f.rot, 0);
        _dummy.scale.setScalar(f.s);
        _dummy.updateMatrix();
        ferns.setMatrixAt(i, _dummy.matrix);
        _color.setHSL(0.28 + f.tint * 0.06, 0.44, 0.25 + f.tint * 0.12);
        ferns.setColorAt(i, _color);
      }
      ferns.instanceMatrix.needsUpdate = true;
      if (ferns.instanceColor) ferns.instanceColor.needsUpdate = true;
      ferns.computeBoundingSphere();
      group.add(ferns);
    }

    // Procedural Ancient Ridge Survey Beacon
    let beacon: WorldBeacon | undefined;
    const isStarterBeaconChunk = cx === 0 && cz === -1;
    const beaconHash = this.sampler.hash2(cx, cz, 99);
    const shouldSpawnBeacon =
      !village && (isStarterBeaconChunk || (Math.abs(cx) + Math.abs(cz) > 0 && beaconHash > 0.82));

    if (shouldSpawnBeacon) {
      const bx = isStarterBeaconChunk ? 4 : (this.sampler.hash2(cx, cz, 101) - 0.5) * (CHUNK_SIZE * 0.55);
      const bz = isStarterBeaconChunk ? 12 : (this.sampler.hash2(cx, cz, 102) - 0.5) * (CHUNK_SIZE * 0.55);
      const wx = worldOriginX + bx;
      const wz = worldOriginZ + bz;
      const bh = this.sampler.getHeight(wx, wz);
      const bSlope = this.sampler.getSlope(wx, wz);

      if (bh > WATER_LEVEL + 1.0 && bSlope < 0.72) {
        const model = createSurveyBeaconModel(this.textures, this.isSoftwareGl);
        model.group.position.set(bx, bh - 0.08, bz);
        group.add(model.group);

        const activated = this.activatedBeaconIds.has(key);
        beacon = { id: key, x: wx, y: bh, z: wz, activated, model };
        if (activated) this.applyBeaconLitVisual(beacon);
        colliders.push({ x: wx, z: wz, radius: 1.25 });
      }
    }

    return { key, cx, cz, lastTouched: elapsed, group, terrainGeo, waterGeo, colliders, beacon, village };
  }

  private populateVillage(
    group: THREE.Group,
    chunkKey: string,
    village: VillageSpec,
    originX: number,
    originZ: number,
    colliders: CircleCollider[],
  ): void {
    const localCenterX = village.worldX - originX;
    const localCenterZ = village.worldZ - originZ;

    // 1. Central Campfire Gathering Ring
    const fire = createCampfire(this.foliage);
    fire.position.set(localCenterX, village.baseHeight - 0.05, localCenterZ);
    group.add(fire);
    colliders.push({ x: village.worldX, z: village.worldZ, radius: 0.95 });

    // 2. Three Timber Cabins facing inward toward campfire
    const cabinAngles = [0.35, 2.35, 4.4];
    for (let i = 0; i < cabinAngles.length; i++) {
      const a = cabinAngles[i];
      const dist = 10.8 + (i % 2) * 2.2;
      const lx = localCenterX + Math.cos(a) * dist;
      const lz = localCenterZ + Math.sin(a) * dist;
      const wx = originX + lx;
      const wz = originZ + lz;
      const h = this.sampler.getHeight(wx, wz);

      const cabin = createAlpineCabin(this.foliage, this.textures, this.isSoftwareGl, i === 0 ? 1.08 : 0.95);
      cabin.position.set(lx, h - 0.1, lz);
      cabin.lookAt(localCenterX, h - 0.1, localCenterZ);
      group.add(cabin);
      colliders.push({ x: wx, z: wz, radius: 3.1 });
    }

    // 3. Lookout Watchtower
    const towerA = -1.25;
    const tx = localCenterX + Math.cos(towerA) * 14.0;
    const tz = localCenterZ + Math.sin(towerA) * 14.0;
    const th = this.sampler.getHeight(originX + tx, originZ + tz);
    const tower = createWatchtower(this.foliage, this.isSoftwareGl);
    tower.position.set(tx, th - 0.08, tz);
    group.add(tower);
    colliders.push({ x: originX + tx, z: originZ + tz, radius: 1.6 });

    // 4. Two interactive physics wooden crates near the plaza that roll & collide
    for (let i = 0; i < 2; i++) {
      const px = village.worldX + (i === 0 ? 4.2 : -4.5);
      const pz = village.worldZ + (i === 0 ? -3.4 : 3.8);
      const py = this.sampler.getHeight(px, pz) + 0.45;
      const crateMesh = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 0.85), this.crateMat);
      crateMesh.castShadow = !this.isSoftwareGl;
      crateMesh.receiveShadow = true;
      crateMesh.position.set(px, py, pz);
      this.scene.add(crateMesh);
      this.dynamicProps.push({
        mesh: crateMesh,
        pos: crateMesh.position,
        vel: new THREE.Vector3(),
        radius: 0.55,
        mass: 1.0,
        chunkKey,
      });
    }
  }

  public stepPhysicsProps(dt: number, playerPos: THREE.Vector3, playerVel: THREE.Vector3): void {
    for (let i = 0; i < this.dynamicProps.length; i++) {
      const prop = this.dynamicProps[i];
      // Gravity & water buoyancy
      if (prop.pos.y - prop.radius < WATER_LEVEL) {
        prop.vel.y += 18.0 * dt;
        prop.vel.multiplyScalar(0.95);
      } else {
        prop.vel.y -= 22.0 * dt;
      }

      // Player push impulse
      const dx = prop.pos.x - playerPos.x;
      const dz = prop.pos.z - playerPos.z;
      const dy = prop.pos.y - (playerPos.y + 0.8);
      const minD = prop.radius + 0.55;
      const distSq = dx * dx + dz * dz;
      if (distSq < minD * minD && Math.abs(dy) < 1.5 && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = minD - dist;
        prop.pos.x += nx * overlap;
        prop.pos.z += nz * overlap;
        const pushSpeed = Math.max(2.5, Math.hypot(playerVel.x, playerVel.z) * 1.15);
        prop.vel.x += nx * pushSpeed;
        prop.vel.z += nz * pushSpeed;
        prop.vel.y += 1.1;
      }

      prop.pos.addScaledVector(prop.vel, dt);

      // Ground bounce & friction + slope rolling
      const gH = this.sampler.getHeight(prop.pos.x, prop.pos.z);
      if (prop.pos.y - prop.radius <= gH) {
        prop.pos.y = gH + prop.radius;
        if (prop.vel.y < -2.0) {
          prop.vel.y = -prop.vel.y * 0.25;
        } else {
          prop.vel.y = 0;
        }
        prop.vel.x *= Math.exp(-5.0 * dt);
        prop.vel.z *= Math.exp(-5.0 * dt);

        this.sampler.getNormal(prop.pos.x, prop.pos.z, _normal);
        if (1 - _normal.y > 0.22) {
          prop.vel.x += _normal.x * 12 * dt;
          prop.vel.z += _normal.z * 12 * dt;
        }
      }

      // Visual tumble rotation proportional to horizontal velocity
      prop.mesh.rotation.z -= prop.vel.x * dt * 1.4;
      prop.mesh.rotation.x += prop.vel.z * dt * 1.4;
    }
  }

  public activateBeacon(beacon: WorldBeacon): boolean {
    if (beacon.activated) return false;
    beacon.activated = true;
    this.activatedBeaconIds.add(beacon.id);
    this.applyBeaconLitVisual(beacon);
    return true;
  }

  private applyBeaconLitVisual(beacon: WorldBeacon): void {
    beacon.model.crystalMat.color.set('#fbbf24');
    beacon.model.crystalMat.emissive.set('#f59e0b');
    beacon.model.crystalMat.emissiveIntensity = 2.6;
    beacon.model.haloLight.color.set('#fbbf24');
    beacon.model.haloLight.intensity = 4.2;
    beacon.model.beamMat.color.set('#fbbf24');
    beacon.model.beamMat.opacity = 0.24;
  }

  public getActivatedCount(): number {
    return this.activatedBeaconIds.size;
  }

  public getActiveChunkCount(): number {
    return this.chunks.size;
  }

  public getDisposedChunkCount(): number {
    return this.totalDisposedChunks;
  }

  public getNearbyColliders(x: number, z: number): CircleCollider[] {
    const cx = Math.floor((x + CHUNK_SIZE * 0.5) / CHUNK_SIZE);
    const cz = Math.floor((z + CHUNK_SIZE * 0.5) / CHUNK_SIZE);
    const result: CircleCollider[] = [];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const chunk = this.chunks.get(`${cx + dx},${cz + dz}`);
        if (chunk) {
          for (let i = 0; i < chunk.colliders.length; i++) {
            result.push(chunk.colliders[i]);
          }
        }
      }
    }
    return result;
  }

  public getLoadedBeacons(): WorldBeacon[] {
    const beacons: WorldBeacon[] = [];
    for (const chunk of this.chunks.values()) {
      if (chunk.beacon) beacons.push(chunk.beacon);
    }
    return beacons;
  }

  public getLoadedVillages(): VillageSpec[] {
    const villages: VillageSpec[] = [];
    for (const chunk of this.chunks.values()) {
      if (chunk.village) villages.push(chunk.village);
    }
    return villages;
  }

  private disposeChunk(chunk: ChunkData): void {
    this.scene.remove(chunk.group);
    chunk.terrainGeo.dispose();
    if (chunk.waterGeo) chunk.waterGeo.dispose();

    // Remove dynamic physics props belonging to this chunk
    for (let i = this.dynamicProps.length - 1; i >= 0; i--) {
      if (this.dynamicProps[i].chunkKey === chunk.key) {
        this.scene.remove(this.dynamicProps[i].mesh);
        this.dynamicProps[i].mesh.geometry.dispose();
        this.dynamicProps.splice(i, 1);
      }
    }

    if (chunk.beacon) {
      chunk.beacon.model.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }
    this.totalDisposedChunks++;
  }

  public clearAllChunks(): void {
    for (const chunk of this.chunks.values()) {
      this.disposeChunk(chunk);
    }
    this.chunks.clear();
    this.generationQueue = [];
  }

  public dispose(): void {
    this.clearAllChunks();
    this.terrainMat.dispose();
    this.waterMat.dispose();
    this.crateMat.dispose();
  }
}
