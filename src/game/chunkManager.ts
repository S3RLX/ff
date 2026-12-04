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
import { attachPbrAndAnimeShader } from './shaders';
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

export interface TreeInstanceRecord {
  id: string;
  chunkKey: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  kind: 'pine' | 'birch';
  instanceIndex: number;
  burned: boolean;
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
  trees: TreeInstanceRecord[];
  pineTrunksInst?: THREE.InstancedMesh;
  pineCrownsInst?: THREE.InstancedMesh;
  birchTrunksInst?: THREE.InstancedMesh;
  birchCrownsInst?: THREE.InstancedMesh;
  beacon?: WorldBeacon;
  village?: VillageSpec;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _charredCrown = new THREE.Color('#1d1917');
const _charredTrunk = new THREE.Color('#211a16');
const _normal = { x: 0, y: 1, z: 0 };

export class ChunkManager {
  private scene: THREE.Scene;
  private sampler: TerrainSampler;
  private textures: ProceduralTextureSet;
  private foliage: SharedFoliageAssets;
  private animeUniform: { value: number };
  private isSoftwareGl: boolean;

  private terrainMat: THREE.MeshStandardMaterial;
  private waterMat: THREE.MeshStandardMaterial;
  private crateMat: THREE.MeshStandardMaterial;

  private chunks = new Map<string, ChunkData>();
  private activatedBeaconIds = new Set<string>();
  private burnedTreeIds = new Set<string>();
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
    animeUniform: { value: number },
    isSoftwareGl: boolean,
  ) {
    this.scene = scene;
    this.sampler = sampler;
    this.textures = textures;
    this.foliage = foliage;
    this.animeUniform = animeUniform;
    this.isSoftwareGl = isSoftwareGl;

    // Terrain PBR Material with Tangent-Space Normal Map, Roughness Map, Wet Shoreline, Underwater Caustics & Anime Mode
    this.terrainMat = new THREE.MeshStandardMaterial({
      map: textures.terrainAlbedo,
      normalMap: textures.terrainNormal,
      normalScale: new THREE.Vector2(1.18, 1.18),
      roughnessMap: textures.terrainRoughness,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
    });
    this.terrainMat.customProgramCacheKey = () => 'terrain_pbr_caustics_anime_v2';
    this.terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uAnimeMode = this.animeUniform;
      shader.uniforms.uWaterTime = { value: 0 };
      shader.uniforms.uWaterLevel = { value: WATER_LEVEL };
      shader.uniforms.uCausticsMap = { value: textures.waterCaustics };
      shader.uniforms.uCausticsEnabled = { value: 1.0 };
      shader.uniforms.uSunStrength = { value: 1.0 };
      this.terrainMat.userData.terrainShader = shader;

      shader.vertexShader =
        'varying vec3 vTerrainWorldPos;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          `,
        );

      shader.fragmentShader =
        `
        uniform float uAnimeMode;
        uniform float uWaterTime;
        uniform float uWaterLevel;
        uniform sampler2D uCausticsMap;
        uniform float uCausticsEnabled;
        uniform float uSunStrength;
        varying vec3 vTerrainWorldPos;
        ` +
        shader.fragmentShader
          .replace(
            '#include <color_fragment>',
            `
            #include <color_fragment>
            float shoreDist = vTerrainWorldPos.y - uWaterLevel;
            float wetMask = 1.0 - smoothstep(-0.35, 0.48, shoreDist);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.58, 0.64, 0.66), wetMask * 0.72);
            `,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `
            #include <roughnessmap_fragment>
            float wetGloss = 1.0 - smoothstep(-0.2, 0.42, vTerrainWorldPos.y - uWaterLevel);
            roughnessFactor = mix(roughnessFactor, 0.16, wetGloss * 0.85);
            `,
          )
          .replace(
            '#include <opaque_fragment>',
            `
            float subDepth = uWaterLevel - vTerrainWorldPos.y;
            if (subDepth > 0.02) {
              float absorb = 1.0 - exp(-subDepth * 0.24);
              outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.32, 0.76, 0.84), absorb * 0.82);
              if (uCausticsEnabled > 0.5) {
                vec2 cUv1 = vTerrainWorldPos.xz * 0.145 + vec2(uWaterTime * 0.042, -uWaterTime * 0.031);
                vec2 cUv2 = vTerrainWorldPos.xz * 0.185 + vec2(-uWaterTime * 0.034, uWaterTime * 0.048);
                vec3 c1 = texture2D(uCausticsMap, cUv1).rgb;
                vec3 c2 = texture2D(uCausticsMap, cUv2).rgb;
                float caustic = min(c1.b, c2.b) * 1.85 + (c1.b + c2.b) * 0.22;
                float depthFade = exp(-subDepth * 0.18) * smoothstep(0.02, 0.28, subDepth);
                outgoingLight += vec3(0.45, 0.88, 1.0) * caustic * depthFade * (0.28 + 0.92 * uSunStrength);
              }
            }
            if (uAnimeMode > 0.5) {
              float lum = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
              float celStep = lum < 0.16 ? 0.14 : (lum < 0.44 ? 0.42 : (lum < 0.78 ? 0.82 : 1.08));
              vec3 celTint = outgoingLight * (celStep / max(lum, 0.045));
              float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.2);
              celTint += vec3(0.20, 0.24, 0.30) * rim * (0.35 + lum);
              float avg = (celTint.r + celTint.g + celTint.b) / 3.0;
              celTint = mix(vec3(avg), celTint, 1.24);
              outgoingLight = mix(outgoingLight, celTint, 0.86);
            }
            #include <opaque_fragment>
            `,
          );
    };

    // SEUS-Inspired Flowing River & Alpine Lake Water Shader (Multi-wave Gerstner, Fresnel Reflection, Solar Glint & Underwater Underside)
    this.waterMat = new THREE.MeshStandardMaterial({
      color: '#1b6d7c',
      normalMap: textures.waterNormal,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughness: 0.07,
      metalness: 0.18,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.waterMat.customProgramCacheKey = () => 'seus_water_v2';
    this.waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWaterTime = { value: 0 };
      shader.uniforms.uAnimeMode = this.animeUniform;
      shader.uniforms.uSunDir = { value: new THREE.Vector3(0.4, 0.5, -0.7).normalize() };
      shader.uniforms.uSunColor = { value: new THREE.Color('#fff2d6') };
      shader.uniforms.uHorizonColor = { value: new THREE.Color('#c8dce8') };
      shader.uniforms.uCausticsMap = { value: textures.waterCaustics };
      shader.uniforms.uCausticsEnabled = { value: 1.0 };
      this.waterMat.userData.waterShader = shader;

      shader.vertexShader =
        `
        uniform float uWaterTime;
        varying vec3 vWaterWorldPos;
        varying float vWaveCrest;
        ` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          vec3 wBase = (modelMatrix * vec4(position, 1.0)).xyz;
          float w1 = sin(wBase.x * 0.42 + uWaterTime * 2.2 + wBase.z * 0.25) * 0.055;
          float w2 = cos(wBase.z * 0.58 - uWaterTime * 1.75 + wBase.x * 0.31) * 0.042;
          float w3 = sin((wBase.x - wBase.z) * 0.95 + uWaterTime * 3.1) * 0.018;
          float totalWave = w1 + w2 + w3;
          transformed.y += totalWave;
          vWaveCrest = smoothstep(0.03, 0.105, totalWave);
          vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          `,
        );

      shader.fragmentShader =
        `
        uniform float uWaterTime;
        uniform float uAnimeMode;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uHorizonColor;
        uniform sampler2D uCausticsMap;
        uniform float uCausticsEnabled;
        varying vec3 vWaterWorldPos;
        varying float vWaveCrest;
        ` +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
          vec3 viewVec = normalize(cameraPosition - vWaterWorldPos);
          // Multi-frequency micro-ripple normal perturbation inspired by SEUS
          float rx = sin(vWaterWorldPos.x * 2.4 + uWaterTime * 2.6) * cos(vWaterWorldPos.z * 2.1 - uWaterTime * 1.9);
          float rz = cos(vWaterWorldPos.z * 2.7 + uWaterTime * 2.3) * sin(vWaterWorldPos.x * 1.9 + uWaterTime * 1.6);
          vec3 rippleN = normalize(vec3(rx * 0.18, 1.0, rz * 0.18));
          if (!gl_FrontFacing) rippleN = -rippleN;

          float ndotv = clamp(dot(rippleN, viewVec), 0.0, 1.0);
          float fresnel = pow(1.0 - ndotv, 3.8);

          vec3 skyRefl = mix(uHorizonColor, vec3(0.42, 0.68, 0.92), 0.38);
          vec3 reflDir = reflect(-viewVec, rippleN);
          float sunSpec = pow(max(dot(reflDir, normalize(uSunDir)), 0.0), 140.0) * 2.6;
          float wideGlint = pow(max(dot(reflDir, normalize(uSunDir)), 0.0), 18.0) * 0.25;

          vec3 shallowTint = vec3(0.14, 0.56, 0.62);
          vec3 deepTint = vec3(0.05, 0.24, 0.34);
          vec3 waterBody = mix(shallowTint, deepTint, fresnel * 0.65);

          if (gl_FrontFacing) {
            outgoingLight = mix(outgoingLight * 0.45 + waterBody * 0.55, skyRefl, clamp(fresnel * 0.82, 0.06, 0.88));
            outgoingLight += uSunColor * (sunSpec + wideGlint) * smoothstep(-0.04, 0.18, uSunDir.y);
            // Subtle sunlit surface caustics & crest foam shimmer
            if (uCausticsEnabled > 0.5) {
              vec2 scUv = vWaterWorldPos.xz * 0.14 + vec2(uWaterTime * 0.03, uWaterTime * 0.025);
              float sCaust = texture2D(uCausticsMap, scUv).b;
              outgoingLight += vec3(0.28, 0.72, 0.82) * sCaust * 0.18 * (1.0 - fresnel);
            }
            outgoingLight += vec3(0.75, 0.9, 0.95) * vWaveCrest * 0.12;
          } else {
            // Underwater looking UP at surface -> Snell's window bright refraction!
            float snell = smoothstep(0.22, 0.75, ndotv);
            vec3 snellSky = mix(vec3(0.06, 0.36, 0.48), skyRefl * 0.92 + uSunColor * sunSpec * 0.7, snell);
            outgoingLight = mix(outgoingLight, snellSky, 0.78);
          }

          if (uAnimeMode > 0.5) {
            outgoingLight = mix(outgoingLight, vec3(0.18, 0.68, 0.92), 0.28);
          }
          #include <opaque_fragment>
          `,
        );
    };

    this.crateMat = new THREE.MeshStandardMaterial({
      map: textures.barkAlbedo,
      normalMap: textures.barkNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      color: '#a3774c',
      roughness: 0.78,
      metalness: 0.04,
    });
    attachPbrAndAnimeShader(this.crateMat, this.animeUniform);
  }

  public updateWaterAndTerrainEnvironment(
    elapsed: number,
    sunDir: THREE.Vector3,
    sunElevation: number,
    sunColor: THREE.Color,
    horizonColor: THREE.Color,
    causticsEnabled: boolean,
  ): void {
    const sunStrength = THREE.MathUtils.smoothstep(sunElevation, -0.05, 0.35);
    if (this.terrainMat.userData.terrainShader) {
      const u = this.terrainMat.userData.terrainShader.uniforms;
      u.uWaterTime.value = elapsed;
      u.uCausticsEnabled.value = causticsEnabled ? 1.0 : 0.0;
      u.uSunStrength.value = sunStrength;
    }
    if (this.waterMat.userData.waterShader) {
      const u = this.waterMat.userData.waterShader.uniforms;
      u.uWaterTime.value = elapsed;
      u.uSunDir.value.copy(sunDir);
      u.uSunColor.value.copy(sunColor);
      u.uHorizonColor.value.copy(horizonColor);
      u.uCausticsEnabled.value = causticsEnabled ? 1.0 : 0.0;
    }
  }

  public setSampler(sampler: TerrainSampler): void {
    this.clearAllChunks();
    this.activatedBeaconIds.clear();
    this.burnedTreeIds.clear();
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

    if (this.autoCleanCache) {
      this.cacheCleanupTimer += dt;
      if (this.cacheCleanupTimer >= 3.0) {
        this.cacheCleanupTimer = 0;
        this.purgeUnusedCache(cx, cz);
      }
    }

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
    const trees: TreeInstanceRecord[] = [];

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

    let waterGeo: THREE.BufferGeometry | undefined;
    if (hasWater) {
      waterGeo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, 12, 12);
      waterGeo.rotateX(-Math.PI / 2);
      const waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
      waterMesh.position.y = WATER_LEVEL;
      waterMesh.receiveShadow = true;
      group.add(waterMesh);
    }

    if (village) {
      this.populateVillage(group, key, village, worldOriginX, worldOriginZ, colliders);
    }

    const pineTransforms: Array<{ x: number; y: number; z: number; s: number; rot: number; tint: number; wx: number; wz: number }> = [];
    const birchTransforms: Array<{ x: number; y: number; z: number; s: number; rot: number; tint: number; wx: number; wz: number }> = [];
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
        birchTransforms.push({ x: rx, y: biome.height - 0.12, z: rz, s: scale * 0.92, rot, tint, wx, wz });
      } else {
        pineTransforms.push({ x: rx, y: biome.height - 0.15, z: rz, s: scale, rot, tint, wx, wz });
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

    let pineTrunksInst: THREE.InstancedMesh | undefined;
    let pineCrownsInst: THREE.InstancedMesh | undefined;
    if (pineTransforms.length > 0) {
      pineTrunksInst = new THREE.InstancedMesh(this.foliage.pineTrunkGeo, this.foliage.pineTrunkMat, pineTransforms.length);
      pineCrownsInst = new THREE.InstancedMesh(this.foliage.pineCrownGeo, this.foliage.pineCrownMat, pineTransforms.length);
      pineTrunksInst.castShadow = !this.isSoftwareGl;
      pineTrunksInst.receiveShadow = true;
      pineCrownsInst.castShadow = !this.isSoftwareGl;
      pineCrownsInst.receiveShadow = true;

      for (let i = 0; i < pineTransforms.length; i++) {
        const t = pineTransforms[i];
        const treeId = `${key}:p:${i}`;
        const burned = this.burnedTreeIds.has(treeId);
        _dummy.position.set(t.x, t.y, t.z);
        _dummy.rotation.set(0, t.rot, 0);
        _dummy.scale.set(t.s, t.s * (0.9 + t.tint * 0.28), t.s);
        _dummy.updateMatrix();
        pineTrunksInst.setMatrixAt(i, _dummy.matrix);
        pineCrownsInst.setMatrixAt(i, _dummy.matrix);
        if (burned) {
          pineTrunksInst.setColorAt(i, _charredTrunk);
          pineCrownsInst.setColorAt(i, _charredCrown);
        } else {
          _color.set('#ffffff');
          pineTrunksInst.setColorAt(i, _color);
          _color.setHSL(0.32 + t.tint * 0.05, 0.36 + t.tint * 0.14, 0.18 + t.tint * 0.1);
          pineCrownsInst.setColorAt(i, _color);
        }

        trees.push({
          id: treeId,
          chunkKey: key,
          x: t.wx,
          y: t.y,
          z: t.wz,
          scale: t.s,
          kind: 'pine',
          instanceIndex: i,
          burned,
        });
      }
      pineTrunksInst.instanceMatrix.needsUpdate = true;
      pineCrownsInst.instanceMatrix.needsUpdate = true;
      if (pineTrunksInst.instanceColor) pineTrunksInst.instanceColor.needsUpdate = true;
      if (pineCrownsInst.instanceColor) pineCrownsInst.instanceColor.needsUpdate = true;
      pineTrunksInst.computeBoundingSphere();
      pineCrownsInst.computeBoundingSphere();
      group.add(pineTrunksInst, pineCrownsInst);
    }

    let birchTrunksInst: THREE.InstancedMesh | undefined;
    let birchCrownsInst: THREE.InstancedMesh | undefined;
    if (birchTransforms.length > 0) {
      birchTrunksInst = new THREE.InstancedMesh(this.foliage.birchTrunkGeo, this.foliage.birchTrunkMat, birchTransforms.length);
      birchCrownsInst = new THREE.InstancedMesh(this.foliage.birchCrownGeo, this.foliage.birchCrownMat, birchTransforms.length);
      birchTrunksInst.castShadow = !this.isSoftwareGl;
      birchCrownsInst.castShadow = !this.isSoftwareGl;
      birchCrownsInst.receiveShadow = true;

      for (let i = 0; i < birchTransforms.length; i++) {
        const t = birchTransforms[i];
        const treeId = `${key}:b:${i}`;
        const burned = this.burnedTreeIds.has(treeId);
        _dummy.position.set(t.x, t.y, t.z);
        _dummy.rotation.set(0, t.rot, 0);
        _dummy.scale.setScalar(t.s);
        _dummy.updateMatrix();
        birchTrunksInst.setMatrixAt(i, _dummy.matrix);
        birchCrownsInst.setMatrixAt(i, _dummy.matrix);
        if (burned) {
          birchTrunksInst.setColorAt(i, _charredTrunk);
          birchCrownsInst.setColorAt(i, _charredCrown);
        } else {
          _color.set('#ffffff');
          birchTrunksInst.setColorAt(i, _color);
          _color.setHSL(0.2 + t.tint * 0.11, 0.48, 0.3 + t.tint * 0.12);
          birchCrownsInst.setColorAt(i, _color);
        }

        trees.push({
          id: treeId,
          chunkKey: key,
          x: t.wx,
          y: t.y,
          z: t.wz,
          scale: t.s,
          kind: 'birch',
          instanceIndex: i,
          burned,
        });
      }
      birchTrunksInst.instanceMatrix.needsUpdate = true;
      birchCrownsInst.instanceMatrix.needsUpdate = true;
      if (birchTrunksInst.instanceColor) birchTrunksInst.instanceColor.needsUpdate = true;
      if (birchCrownsInst.instanceColor) birchCrownsInst.instanceColor.needsUpdate = true;
      birchTrunksInst.computeBoundingSphere();
      birchCrownsInst.computeBoundingSphere();
      group.add(birchTrunksInst, birchCrownsInst);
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

    return {
      key,
      cx,
      cz,
      lastTouched: elapsed,
      group,
      terrainGeo,
      waterGeo,
      colliders,
      trees,
      pineTrunksInst,
      pineCrownsInst,
      birchTrunksInst,
      birchCrownsInst,
      beacon,
      village,
    };
  }

  public getLoadedTreesNear(x: number, z: number, radius: number): TreeInstanceRecord[] {
    const out: TreeInstanceRecord[] = [];
    const rSq = radius * radius;
    for (const chunk of this.chunks.values()) {
      for (let i = 0; i < chunk.trees.length; i++) {
        const tree = chunk.trees[i];
        const dx = tree.x - x;
        const dz = tree.z - z;
        if (dx * dx + dz * dz <= rSq) {
          out.push(tree);
        }
      }
    }
    return out;
  }

  public markTreeBurned(tree: TreeInstanceRecord): void {
    if (tree.burned) return;
    tree.burned = true;
    this.burnedTreeIds.add(tree.id);

    const chunk = this.chunks.get(tree.chunkKey);
    if (!chunk) return;

    if (tree.kind === 'pine') {
      if (chunk.pineTrunksInst && chunk.pineTrunksInst.instanceColor) {
        chunk.pineTrunksInst.setColorAt(tree.instanceIndex, _charredTrunk);
        chunk.pineTrunksInst.instanceColor.needsUpdate = true;
      }
      if (chunk.pineCrownsInst && chunk.pineCrownsInst.instanceColor) {
        chunk.pineCrownsInst.setColorAt(tree.instanceIndex, _charredCrown);
        chunk.pineCrownsInst.instanceColor.needsUpdate = true;
      }
    } else {
      if (chunk.birchTrunksInst && chunk.birchTrunksInst.instanceColor) {
        chunk.birchTrunksInst.setColorAt(tree.instanceIndex, _charredTrunk);
        chunk.birchTrunksInst.instanceColor.needsUpdate = true;
      }
      if (chunk.birchCrownsInst && chunk.birchCrownsInst.instanceColor) {
        chunk.birchCrownsInst.setColorAt(tree.instanceIndex, _charredCrown);
        chunk.birchCrownsInst.instanceColor.needsUpdate = true;
      }
    }
  }

  public getTotalBurnedTrees(): number {
    return this.burnedTreeIds.size;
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

    const fire = createCampfire(this.foliage);
    fire.position.set(localCenterX, village.baseHeight - 0.05, localCenterZ);
    group.add(fire);
    colliders.push({ x: village.worldX, z: village.worldZ, radius: 0.95 });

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

    const towerA = -1.25;
    const tx = localCenterX + Math.cos(towerA) * 14.0;
    const tz = localCenterZ + Math.sin(towerA) * 14.0;
    const th = this.sampler.getHeight(originX + tx, originZ + tz);
    const tower = createWatchtower(this.foliage, this.isSoftwareGl);
    tower.position.set(tx, th - 0.08, tz);
    group.add(tower);
    colliders.push({ x: originX + tx, z: originZ + tz, radius: 1.6 });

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
      if (prop.pos.y - prop.radius < WATER_LEVEL) {
        prop.vel.y += 18.0 * dt;
        prop.vel.multiplyScalar(0.95);
      } else {
        prop.vel.y -= 22.0 * dt;
      }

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
