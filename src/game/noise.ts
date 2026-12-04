export const WATER_LEVEL = -4.5;
export const CHUNK_SIZE = 64;

export interface BiomeSample {
  height: number;
  slope: number;
  moisture: number;
  forestDensity: number;
  riverFactor: number;
  biomeName: string;
}

export interface VillageSpec {
  cx: number;
  cz: number;
  worldX: number;
  worldZ: number;
  baseHeight: number;
  radius: number;
  name: string;
}

const VILLAGE_NAMES = [
  'Pinebrook',
  'Timberhollow',
  'Frostwatch',
  'Cedarhaven',
  'Alderford',
  'Silvercreek',
  'Oakridge',
  'Mistvale',
];

export class TerrainSampler {
  private perm: Uint8Array;
  public readonly seed: number;
  private villageCache = new Map<string, VillageSpec | null>();

  constructor(seed: number) {
    this.seed = seed | 0;
    this.perm = new Uint8Array(512);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;

    let s = (this.seed ^ 0x9e3779b9) >>> 0;
    for (let i = 255; i > 0; i--) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const j = s % (i + 1);
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) {
      this.perm[i] = p[i & 255];
    }
  }

  private fade(t: number): number {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  private lerp(a: number, b: number, t: number): number {
    return a + t * (b - a);
  }

  private grad2(hash: number, x: number, y: number): number {
    const h = hash & 7;
    const u = h < 4 ? x : y;
    const v = h < 4 ? y : x;
    return ((h & 1) !== 0 ? -u : u) + ((h & 2) !== 0 ? -2.0 * v : 2.0 * v);
  }

  public noise2D(x: number, y: number): number {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = this.fade(xf);
    const v = this.fade(yf);

    const aa = this.perm[this.perm[X] + Y];
    const ab = this.perm[this.perm[X] + Y + 1];
    const ba = this.perm[this.perm[X + 1] + Y];
    const bb = this.perm[this.perm[X + 1] + Y + 1];

    const x1 = this.lerp(this.grad2(aa, xf, yf), this.grad2(ba, xf - 1, yf), u);
    const x2 = this.lerp(
      this.grad2(ab, xf, yf - 1),
      this.grad2(bb, xf - 1, yf - 1),
      u,
    );
    return this.lerp(x1, x2, v) * 0.45;
  }

  public fbm2D(x: number, y: number, octaves = 5, lacunarity = 2.05, gain = 0.5): number {
    let sum = 0;
    let amp = 0.5;
    let freq = 1.0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.noise2D(x * freq, y * freq);
      norm += amp;
      freq *= lacunarity;
      amp *= gain;
    }
    return sum / (norm || 1);
  }

  public ridged2D(x: number, y: number, octaves = 4): number {
    let sum = 0;
    let amp = 0.5;
    let freq = 1.0;
    let weight = 1.0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      let n = 1.0 - Math.abs(this.noise2D(x * freq, y * freq));
      n = n * n * weight;
      weight = Math.max(0.0, Math.min(1.0, n * 1.6));
      sum += n * amp;
      norm += amp;
      freq *= 2.12;
      amp *= 0.48;
    }
    return sum / (norm || 1);
  }

  public hash2(ix: number, iz: number, salt = 0): number {
    let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(this.seed + salt, 1442695041);
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  /**
   * Continuous meandering river channel factor in [0, 1].
   * 1.0 = center of river channel, 0.0 = outside riverbank.
   */
  public getRiverFactor(x: number, z: number): number {
    const warpX = this.fbm2D(x * 0.0022 + 5.7, z * 0.0022 - 9.1, 3) * 48.0;
    const warpZ = this.fbm2D(x * 0.0022 - 14.3, z * 0.0022 + 3.4, 3) * 48.0;
    const riverNoise = this.fbm2D((x + warpX) * 0.0017 + 71.2, (z + warpZ) * 0.0017 - 33.8, 3);
    const absR = Math.abs(riverNoise);

    // Channel width ~12-18m
    if (absR > 0.048) return 0;
    const t = 1.0 - absR / 0.048;
    return t * t * (3 - 2 * t);
  }

  /** Raw terrain height before village plateau flattening */
  private getRawBaseHeight(x: number, z: number): number {
    const warpX = this.fbm2D(x * 0.0028 + 11.3, z * 0.0028 - 4.7, 3) * 32.0;
    const warpZ = this.fbm2D(x * 0.0028 - 8.1, z * 0.0028 + 19.2, 3) * 32.0;
    const wx = x + warpX;
    const wz = z + warpZ;

    const rangeMaskRaw = this.fbm2D(wx * 0.0022 + 3.1, wz * 0.0022 + 7.4, 3) * 0.5 + 0.5;
    const mountainMask = Math.pow(Math.max(0, Math.min(1, (rangeMaskRaw - 0.36) / 0.52)), 1.55);

    const ridge = this.ridged2D(wx * 0.0046, wz * 0.0046, 5);
    const alpinePeaks = ridge * 78.0 * mountainMask;

    const hills = this.fbm2D(wx * 0.0075 + 21.0, wz * 0.0075 - 13.0, 4) * 14.5;
    const detail = this.fbm2D(x * 0.032, z * 0.032, 3) * 2.1;

    const basinNoise = this.fbm2D(x * 0.0045 - 31.0, z * 0.0045 + 17.0, 2);
    const lakeCarve = basinNoise < -0.27 ? (-0.27 - basinNoise) * 34.0 : 0.0;

    // Gentle spawn clearing around (0, 0)
    const distOrigin = Math.hypot(x, z);
    const spawnBlend = Math.min(1, Math.max(0, (distOrigin - 20) / 52));
    const rawH = 3.6 + hills + alpinePeaks + detail - lakeCarve;
    const spawnValleyH = 4.0 + detail * 0.4 + Math.sin(x * 0.04) * 0.55;
    let h = spawnValleyH * (1 - spawnBlend) + rawH * spawnBlend;

    // Carve realistic meandering river valley down to WATER_LEVEL - 1.55
    const river = this.getRiverFactor(x, z);
    if (river > 0.001) {
      // Only carve valleys/foothills up to moderate altitude (rivers cut canyons through foothills!)
      const riverBed = WATER_LEVEL - 1.65;
      const bankSlope = Math.min(1, river * 1.15);
      h = h * (1 - bankSlope) + Math.min(h, riverBed) * bankSlope;
    }

    return h;
  }

  /**
   * Deterministic procedural village site per chunk (cached for fast terrain queries)
   */
  public getVillageForChunk(cx: number, cz: number): VillageSpec | null {
    const key = `${cx},${cz}`;
    if (this.villageCache.has(key)) {
      return this.villageCache.get(key) ?? null;
    }

    const isStarterVillage = cx === 1 && cz === 0;
    if (!isStarterVillage) {
      // Keep origin chunk clear and space villages out across a 3x3 macro grid
      if (Math.abs(cx) <= 1 && Math.abs(cz) <= 1) {
        this.villageCache.set(key, null);
        return null;
      }
      // Deterministic sparse placement (~14% of eligible chunks, one per 2x2 sector)
      const cellRoll = this.hash2(Math.floor(cx / 2), Math.floor(cz / 2), 401);
      const subMatch = (cx & 1) === (Math.floor(cellRoll * 2) & 1) && (cz & 1) === (Math.floor(cellRoll * 4) & 1);
      const spawnRoll = this.hash2(cx, cz, 402);
      if (!subMatch || spawnRoll < 0.58) {
        this.villageCache.set(key, null);
        return null;
      }
    }

    const worldX = cx * CHUNK_SIZE + (isStarterVillage ? -6 : (this.hash2(cx, cz, 403) - 0.5) * 16);
    const worldZ = cz * CHUNK_SIZE + (isStarterVillage ? 8 : (this.hash2(cx, cz, 404) - 0.5) * 16);

    // Reject if inside a river or too high/underwater
    const river = this.getRiverFactor(worldX, worldZ);
    const centerH = this.getRawBaseHeight(worldX, worldZ);
    if (river > 0.08 || centerH < WATER_LEVEL + 2.2 || centerH > 19.5) {
      this.villageCache.set(key, null);
      return null;
    }

    // Check surrounding terrain slope roughly
    const hE = this.getRawBaseHeight(worldX + 14, worldZ);
    const hW = this.getRawBaseHeight(worldX - 14, worldZ);
    const hN = this.getRawBaseHeight(worldX, worldZ - 14);
    const hS = this.getRawBaseHeight(worldX, worldZ + 14);
    const spread = Math.max(Math.abs(hE - hW), Math.abs(hN - hS));
    if (!isStarterVillage && spread > 9.0) {
      this.villageCache.set(key, null);
      return null;
    }

    const nameIdx = Math.floor(this.hash2(cx, cz, 405) * VILLAGE_NAMES.length) % VILLAGE_NAMES.length;
    const spec: VillageSpec = {
      cx,
      cz,
      worldX,
      worldZ,
      baseHeight: Math.max(WATER_LEVEL + 2.5, centerH),
      radius: 22,
      name: isStarterVillage ? 'Pinebrook' : VILLAGE_NAMES[nameIdx],
    };
    this.villageCache.set(key, spec);
    return spec;
  }

  public getHeight(x: number, z: number): number {
    let h = this.getRawBaseHeight(x, z);

    // Gently flatten terrain pad for nearby auto-generated village
    const cx = Math.floor((x + CHUNK_SIZE * 0.5) / CHUNK_SIZE);
    const cz = Math.floor((z + CHUNK_SIZE * 0.5) / CHUNK_SIZE);

    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const v = this.getVillageForChunk(cx + dx, cz + dz);
        if (!v) continue;
        const dist = Math.hypot(x - v.worldX, z - v.worldZ);
        if (dist < v.radius + 10) {
          const t = Math.max(0, Math.min(1, 1 - (dist - (v.radius - 4)) / 14));
          const smooth = t * t * (3 - 2 * t);
          h = h * (1 - smooth) + v.baseHeight * smooth;
        }
      }
    }

    return h;
  }

  public isNearVillage(x: number, z: number, extraMargin = 4): boolean {
    const cx = Math.floor((x + CHUNK_SIZE * 0.5) / CHUNK_SIZE);
    const cz = Math.floor((z + CHUNK_SIZE * 0.5) / CHUNK_SIZE);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const v = this.getVillageForChunk(cx + dx, cz + dz);
        if (v && Math.hypot(x - v.worldX, z - v.worldZ) < v.radius + extraMargin) {
          return true;
        }
      }
    }
    return false;
  }

  public getSlope(x: number, z: number): number {
    const eps = 1.0;
    const hL = this.getHeight(x - eps, z);
    const hR = this.getHeight(x + eps, z);
    const hD = this.getHeight(x, z - eps);
    const hU = this.getHeight(x, z + eps);
    const dx = (hR - hL) / (2 * eps);
    const dz = (hU - hD) / (2 * eps);
    return Math.sqrt(dx * dx + dz * dz);
  }

  public getNormal(x: number, z: number, out: { x: number; y: number; z: number }): void {
    const eps = 0.8;
    const hL = this.getHeight(x - eps, z);
    const hR = this.getHeight(x + eps, z);
    const hD = this.getHeight(x, z - eps);
    const hU = this.getHeight(x, z + eps);
    const nx = hL - hR;
    const ny = 2.0 * eps;
    const nz = hD - hU;
    const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
    out.x = nx * invLen;
    out.y = ny * invLen;
    out.z = nz * invLen;
  }

  public sampleBiome(x: number, z: number): BiomeSample {
    const height = this.getHeight(x, z);
    const slope = this.getSlope(x, z);
    const riverFactor = this.getRiverFactor(x, z);
    const moisture = this.fbm2D(x * 0.005 + 42.0, z * 0.005 - 18.0, 3) * 0.5 + 0.5;
    const groveNoise = this.fbm2D(x * 0.016 - 9.0, z * 0.016 + 24.0, 3) * 0.5 + 0.5;

    let biomeName = 'Pine Valley';
    if (this.isNearVillage(x, z, -2)) {
      biomeName = 'Alpine Village';
    } else if (riverFactor > 0.25 && height <= WATER_LEVEL + 0.4) {
      biomeName = 'Mountain River';
    } else if (height < WATER_LEVEL + 0.5) {
      biomeName = 'Alpine Lake';
    } else if (height > 44) {
      biomeName = 'Glacial Summit';
    } else if (height > 29 || slope > 0.82) {
      biomeName = 'Granite Ridge';
    } else if (height > 17) {
      biomeName = 'Subalpine Timberline';
    } else if (moisture > 0.56) {
      biomeName = 'Emerald Moss Forest';
    }

    const altFactor =
      height < WATER_LEVEL + 0.8 || riverFactor > 0.12
        ? 0
        : height > 32
          ? 0
          : 1 - Math.max(0, (height - 20) / 14);
    const slopeFactor = slope > 0.68 ? 0 : 1 - Math.max(0, (slope - 0.35) / 0.35);
    const forestDensity = Math.max(0, Math.min(1, altFactor * slopeFactor * (0.42 + groveNoise * 0.85)));

    return { height, slope, moisture, forestDensity, riverFactor, biomeName };
  }
}
