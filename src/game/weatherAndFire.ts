import * as THREE from 'three';
import type { ChunkManager, TreeInstanceRecord } from './chunkManager';
import type { TerrainSampler } from './noise';
import type { ProceduralTextureSet } from './textures';
import type { WeatherPreset } from './types';

interface ActiveTreeFire {
  tree: TreeInstanceRecord;
  life: number;
  maxLife: number;
  spreadTimer: number;
}

export interface WeatherAndFireState {
  activeWeather: 'clear' | 'rain' | 'storm' | 'snow';
  weatherLabel: string;
  stormFactor: number;
  rainIntensity: number;
  lightningFlash: number;
  activeFires: number;
  lightningStrikesTotal: number;
  activeParticles: number;
}

export interface WeatherFireCallbacks {
  onLogEvent: (category: 'weather' | 'fire', message: string) => void;
  onThunderSound: (distanceNorm: number) => void;
}

const MAX_ACTIVE_FIRES = 14;
const PARTICLES_PER_FIRE = 14;
const SMOKE_PER_FIRE = 8;

export class WeatherAndFireSystem {
  private scene: THREE.Scene;
  private rainLines: THREE.LineSegments;
  private rainMat: THREE.LineBasicMaterial;
  private rainCount: number;
  private rainPositions: Float32Array;

  private snowPoints: THREE.Points;
  private snowMat: THREE.PointsMaterial;
  private snowCount: number;
  private snowPositions: Float32Array;

  // Jagged 3D Lightning bolt geometry
  private boltLines: THREE.LineSegments;
  private boltMat: THREE.LineBasicMaterial;
  private boltSegments = 24;
  private boltPositions: Float32Array;
  private boltTimer = 0;

  // Wildfire particle buffers (flames + smoke)
  private flamePoints: THREE.Points;
  private flamePositions: Float32Array;
  private smokePoints: THREE.Points;
  private smokePositions: Float32Array;
  private fireLights: THREE.PointLight[] = [];

  private activeFires: ActiveTreeFire[] = [];
  private preset: WeatherPreset = 'auto';
  private autoWeatherState: 'clear' | 'rain' | 'storm' | 'snow' = 'clear';
  private autoWeatherTimer = 26;
  private stormFactor = 0;
  private rainIntensity = 0;
  private snowIntensity = 0;
  private lightningTimer = 6.5;
  private lightningFlash = 0;
  private lightningStrikesTotal = 0;

  constructor(
    scene: THREE.Scene,
    textures: ProceduralTextureSet,
    isSoftwareGl: boolean,
  ) {
    this.scene = scene;

    // 1. Slanted Rain Streak Particle System
    this.rainCount = isSoftwareGl ? 240 : 1200;
    this.rainPositions = new Float32Array(this.rainCount * 6);
    for (let i = 0; i < this.rainCount; i++) {
      const rx = (Math.random() - 0.5) * 64;
      const ry = Math.random() * 34;
      const rz = (Math.random() - 0.5) * 64;
      this.rainPositions[i * 6] = rx;
      this.rainPositions[i * 6 + 1] = ry;
      this.rainPositions[i * 6 + 2] = rz;
      this.rainPositions[i * 6 + 3] = rx - 0.14;
      this.rainPositions[i * 6 + 4] = ry - 1.25;
      this.rainPositions[i * 6 + 5] = rz - 0.08;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: '#a8cbe8',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    scene.add(this.rainLines);

    // 2. Alpine Snowfall Particle System
    this.snowCount = isSoftwareGl ? 180 : 800;
    this.snowPositions = new Float32Array(this.snowCount * 3);
    for (let i = 0; i < this.snowCount; i++) {
      this.snowPositions[i * 3] = (Math.random() - 0.5) * 60;
      this.snowPositions[i * 3 + 1] = Math.random() * 28;
      this.snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    this.snowMat = new THREE.PointsMaterial({
      map: textures.moteSprite,
      color: '#f1f5f9',
      size: 0.28,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.snowPoints = new THREE.Points(snowGeo, this.snowMat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;
    scene.add(this.snowPoints);

    // 3. Random Jagged 3D Lightning Bolt
    this.boltPositions = new Float32Array(this.boltSegments * 6);
    const boltGeo = new THREE.BufferGeometry();
    boltGeo.setAttribute('position', new THREE.BufferAttribute(this.boltPositions, 3));
    this.boltMat = new THREE.LineBasicMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.boltLines = new THREE.LineSegments(boltGeo, this.boltMat);
    this.boltLines.frustumCulled = false;
    this.boltLines.visible = false;
    scene.add(this.boltLines);

    // 4. Pooled Burning Tree Flame & Smoke Buffers
    const maxFlameVerts = MAX_ACTIVE_FIRES * PARTICLES_PER_FIRE;
    this.flamePositions = new Float32Array(maxFlameVerts * 3);
    const flameGeo = new THREE.BufferGeometry();
    flameGeo.setAttribute('position', new THREE.BufferAttribute(this.flamePositions, 3));
    this.flamePoints = new THREE.Points(
      flameGeo,
      new THREE.PointsMaterial({
        map: textures.fireSprite,
        size: 1.55,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.flamePoints.frustumCulled = false;
    this.flamePoints.visible = false;
    scene.add(this.flamePoints);

    const maxSmokeVerts = MAX_ACTIVE_FIRES * SMOKE_PER_FIRE;
    this.smokePositions = new Float32Array(maxSmokeVerts * 3);
    const smokeGeo = new THREE.BufferGeometry();
    smokeGeo.setAttribute('position', new THREE.BufferAttribute(this.smokePositions, 3));
    this.smokePoints = new THREE.Points(
      smokeGeo,
      new THREE.PointsMaterial({
        map: textures.smokeSprite,
        size: 2.6,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      }),
    );
    this.smokePoints.frustumCulled = false;
    this.smokePoints.visible = false;
    scene.add(this.smokePoints);

    // 3 Pooled PointLights for nearest burning trees
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight('#ff7b24', 0, 26, 1.7);
      scene.add(l);
      this.fireLights.push(l);
    }
  }

  public setWeatherPreset(preset: WeatherPreset): void {
    this.preset = preset;
    if (preset === 'storm') {
      this.lightningTimer = Math.min(this.lightningTimer, 2.5);
    }
  }

  public clearFires(): void {
    this.activeFires = [];
    this.flamePoints.visible = false;
    this.smokePoints.visible = false;
    for (const l of this.fireLights) l.intensity = 0;
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    sampler: TerrainSampler,
    chunkManager: ChunkManager,
    callbacks: WeatherFireCallbacks,
  ): WeatherAndFireState {
    // 1. Determine current active weather mode
    let targetWeather: 'clear' | 'rain' | 'storm' | 'snow' = 'clear';
    if (this.preset === 'auto') {
      this.autoWeatherTimer -= dt;
      if (this.autoWeatherTimer <= 0) {
        const states: Array<'clear' | 'rain' | 'storm' | 'snow'> = [
          'clear',
          'rain',
          'storm',
          'clear',
          'snow',
        ];
        const nextIdx = (states.indexOf(this.autoWeatherState) + 1) % states.length;
        this.autoWeatherState = states[nextIdx];
        this.autoWeatherTimer = this.autoWeatherState === 'storm' ? 28 : 34;
        const labels = {
          clear: 'Langit cerah kembali',
          rain: 'Hujan turun di kawasan hutan',
          storm: 'Badai petir mendekat!',
          snow: 'Hujan salju turun di pegunungan',
        };
        callbacks.onLogEvent('weather', labels[this.autoWeatherState]);
      }
      targetWeather = this.autoWeatherState;
    } else {
      targetWeather = this.preset;
    }

    // High-altitude peaks turn rain into snow naturally
    const inAlpineSnowZone = playerPos.y > 31;
    const effectiveWeather =
      inAlpineSnowZone && (targetWeather === 'rain' || targetWeather === 'storm')
        ? 'snow'
        : targetWeather;

    const targetRain =
      effectiveWeather === 'storm' ? 1.0 : effectiveWeather === 'rain' ? 0.65 : 0;
    const targetSnow = effectiveWeather === 'snow' ? 1.0 : 0;
    const targetStorm =
      targetWeather === 'storm' ? 1.0 : targetWeather === 'rain' ? 0.55 : targetWeather === 'snow' ? 0.45 : 0;

    this.rainIntensity = THREE.MathUtils.damp(this.rainIntensity, targetRain, 1.4, dt);
    this.snowIntensity = THREE.MathUtils.damp(this.snowIntensity, targetSnow, 1.4, dt);
    this.stormFactor = THREE.MathUtils.damp(this.stormFactor, targetStorm, 1.1, dt);

    // 2. Update Rain Streaks around player
    if (this.rainIntensity > 0.02) {
      this.rainLines.visible = true;
      this.rainMat.opacity = Math.min(0.62, this.rainIntensity * 0.58);
      const pos = this.rainLines.geometry.attributes.position as THREE.BufferAttribute;
      const fallSpeed = 28 + this.rainIntensity * 12;
      const windX = -3.4;
      const windZ = -1.8;

      for (let i = 0; i < this.rainCount; i++) {
        let x = this.rainPositions[i * 6] + windX * dt;
        let y = this.rainPositions[i * 6 + 1] - fallSpeed * dt;
        let z = this.rainPositions[i * 6 + 2] + windZ * dt;

        if (y < playerPos.y - 4) {
          y = playerPos.y + 22 + Math.random() * 14;
          x = playerPos.x + (Math.random() - 0.5) * 62;
          z = playerPos.z + (Math.random() - 0.5) * 62;
        }
        if (x - playerPos.x > 32) x -= 64;
        if (x - playerPos.x < -32) x += 64;
        if (z - playerPos.z > 32) z -= 64;
        if (z - playerPos.z < -32) z += 64;

        this.rainPositions[i * 6] = x;
        this.rainPositions[i * 6 + 1] = y;
        this.rainPositions[i * 6 + 2] = z;
        this.rainPositions[i * 6 + 3] = x - 0.16;
        this.rainPositions[i * 6 + 4] = y - 1.35;
        this.rainPositions[i * 6 + 5] = z - 0.08;
      }
      pos.needsUpdate = true;
    } else {
      this.rainLines.visible = false;
    }

    // 3. Update Snowflakes around player
    if (this.snowIntensity > 0.02) {
      this.snowPoints.visible = true;
      this.snowMat.opacity = Math.min(0.85, this.snowIntensity * 0.8);
      const pos = this.snowPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < this.snowCount; i++) {
        let x = this.snowPositions[i * 3] + Math.sin(elapsed * 0.9 + i) * 1.4 * dt;
        let y = this.snowPositions[i * 3 + 1] - 3.6 * dt;
        let z = this.snowPositions[i * 3 + 2] + Math.cos(elapsed * 0.8 + i * 0.5) * 1.1 * dt;

        if (y < playerPos.y - 3) {
          y = playerPos.y + 20 + Math.random() * 10;
          x = playerPos.x + (Math.random() - 0.5) * 58;
          z = playerPos.z + (Math.random() - 0.5) * 58;
        }
        if (x - playerPos.x > 30) x -= 60;
        if (x - playerPos.x < -30) x += 60;
        if (z - playerPos.z > 30) z -= 60;
        if (z - playerPos.z < -30) z += 60;

        this.snowPositions[i * 3] = x;
        this.snowPositions[i * 3 + 1] = y;
        this.snowPositions[i * 3 + 2] = z;
      }
      pos.needsUpdate = true;
    } else {
      this.snowPoints.visible = false;
    }

    // 4. Random Lightning Strikes -> Ignite Trees
    if (targetWeather === 'storm' || (targetWeather === 'rain' && Math.random() < 0.004)) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = targetWeather === 'storm' ? 4.2 + Math.random() * 6.0 : 12 + Math.random() * 10;
        this.triggerLightningStrike(playerPos, sampler, chunkManager, callbacks);
      }
    }

    if (this.boltTimer > 0) {
      this.boltTimer -= dt;
      this.boltMat.opacity = Math.max(0, Math.min(1, this.boltTimer / 0.18));
      if (this.boltTimer <= 0) {
        this.boltLines.visible = false;
      }
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.6);

    // 5. Wildfire Tick & Random Neighbor Tree Spread
    this.updateFires(dt, elapsed, chunkManager, callbacks);

    const weatherLabels: Record<typeof effectiveWeather, string> = {
      clear: 'Clear Alpine',
      rain: 'Mountain Rain',
      storm: 'Thunderstorm',
      snow: 'Alpine Snowfall',
    };

    const activeParticles =
      (this.rainLines.visible ? this.rainCount : 0) +
      (this.snowPoints.visible ? this.snowCount : 0) +
      this.activeFires.length * (PARTICLES_PER_FIRE + SMOKE_PER_FIRE);

    return {
      activeWeather: effectiveWeather,
      weatherLabel: weatherLabels[effectiveWeather],
      stormFactor: this.stormFactor,
      rainIntensity: this.rainIntensity,
      lightningFlash: this.lightningFlash,
      activeFires: this.activeFires.length,
      lightningStrikesTotal: this.lightningStrikesTotal,
      activeParticles,
    };
  }

  private triggerLightningStrike(
    playerPos: THREE.Vector3,
    sampler: TerrainSampler,
    chunkManager: ChunkManager,
    callbacks: WeatherFireCallbacks,
  ): void {
    // Prefer picking a real loaded tree around player (within 75m)
    const nearbyTrees = chunkManager.getLoadedTreesNear(playerPos.x, playerPos.z, 76);
    const unburnedTrees = nearbyTrees.filter((t) => !t.burned);

    let strikeX: number;
    let strikeY: number;
    let strikeZ: number;
    let targetTree: TreeInstanceRecord | null = null;

    if (unburnedTrees.length > 0 && Math.random() < 0.85) {
      targetTree = unburnedTrees[Math.floor(Math.random() * unburnedTrees.length)];
      strikeX = targetTree.x;
      strikeY = targetTree.y + 4.8 * targetTree.scale;
      strikeZ = targetTree.z;
    } else {
      const ang = Math.random() * Math.PI * 2;
      const dist = 16 + Math.random() * 54;
      strikeX = playerPos.x + Math.cos(ang) * dist;
      strikeZ = playerPos.z + Math.sin(ang) * dist;
      strikeY = sampler.getHeight(strikeX, strikeZ);
    }

    // Build jagged 3D lightning bolt path down from cloud layer (+95m)
    const skyY = strikeY + 95;
    let curX = strikeX + (Math.random() - 0.5) * 22;
    let curY = skyY;
    let curZ = strikeZ + (Math.random() - 0.5) * 22;

    const mainSteps = 16;
    for (let i = 0; i < this.boltSegments; i++) {
      if (i < mainSteps) {
        const t = (i + 1) / mainSteps;
        const nextX = THREE.MathUtils.lerp(curX, strikeX, t) + (i < mainSteps - 1 ? (Math.random() - 0.5) * 5.2 : 0);
        const nextY = THREE.MathUtils.lerp(skyY, strikeY, t);
        const nextZ = THREE.MathUtils.lerp(curZ, strikeZ, t) + (i < mainSteps - 1 ? (Math.random() - 0.5) * 5.2 : 0);

        this.boltPositions[i * 6] = curX;
        this.boltPositions[i * 6 + 1] = curY;
        this.boltPositions[i * 6 + 2] = curZ;
        this.boltPositions[i * 6 + 3] = nextX;
        this.boltPositions[i * 6 + 4] = nextY;
        this.boltPositions[i * 6 + 5] = nextZ;
        curX = nextX;
        curY = nextY;
        curZ = nextZ;
      } else {
        // Fork branch segments from mid-bolt
        const branchBase = Math.floor(Math.random() * 10);
        const bx = this.boltPositions[branchBase * 6 + 3];
        const by = this.boltPositions[branchBase * 6 + 4];
        const bz = this.boltPositions[branchBase * 6 + 5];
        this.boltPositions[i * 6] = bx;
        this.boltPositions[i * 6 + 1] = by;
        this.boltPositions[i * 6 + 2] = bz;
        this.boltPositions[i * 6 + 3] = bx + (Math.random() - 0.5) * 14;
        this.boltPositions[i * 6 + 4] = by - 5 - Math.random() * 12;
        this.boltPositions[i * 6 + 5] = bz + (Math.random() - 0.5) * 14;
      }
    }

    (this.boltLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.boltLines.visible = true;
    this.boltTimer = 0.24;
    this.lightningFlash = 1.0;
    this.lightningStrikesTotal++;

    const dist = Math.hypot(strikeX - playerPos.x, strikeZ - playerPos.z);
    callbacks.onThunderSound(Math.min(1, dist / 80));

    if (targetTree) {
      this.igniteTree(targetTree, chunkManager, callbacks, 'Petir menyambar pohon! Api mulai menyala');
    } else {
      callbacks.onLogEvent('weather', `Petir menyambar jarak ${Math.round(dist)}m`);
    }
  }

  private igniteTree(
    tree: TreeInstanceRecord,
    chunkManager: ChunkManager,
    callbacks: WeatherFireCallbacks,
    reason?: string,
  ): void {
    if (tree.burned || this.activeFires.length >= MAX_ACTIVE_FIRES) return;
    chunkManager.markTreeBurned(tree);
    this.activeFires.push({
      tree,
      life: 16 + Math.random() * 10,
      maxLife: 24,
      spreadTimer: 2.2 + Math.random() * 2.5,
    });
    if (reason) {
      callbacks.onLogEvent('fire', reason);
    }
  }

  private updateFires(
    dt: number,
    elapsed: number,
    chunkManager: ChunkManager,
    callbacks: WeatherFireCallbacks,
  ): void {
    if (this.activeFires.length === 0) {
      this.flamePoints.visible = false;
      this.smokePoints.visible = false;
      for (const l of this.fireLights) l.intensity = 0;
      return;
    }

    // Rain slowly dampens active fires, but intense storms still spark initial blazes
    const decayRate = 1.0 + this.rainIntensity * 0.85;

    for (let i = this.activeFires.length - 1; i >= 0; i--) {
      const fire = this.activeFires[i];
      fire.life -= dt * decayRate;
      fire.spreadTimer -= dt;

      // Random fire spread to adjacent unburned trees
      if (fire.spreadTimer <= 0 && this.activeFires.length < MAX_ACTIVE_FIRES) {
        fire.spreadTimer = 2.6 + Math.random() * 3.0;
        const spreadChance = Math.max(0.18, 0.72 - this.rainIntensity * 0.42);
        if (Math.random() < spreadChance) {
          const candidates = chunkManager
            .getLoadedTreesNear(fire.tree.x, fire.tree.z, 13.5)
            .filter((t) => !t.burned);
          if (candidates.length > 0) {
            const victim = candidates[Math.floor(Math.random() * candidates.length)];
            this.igniteTree(victim, chunkManager, callbacks, 'Api merembet ke pohon sekitar!');
          }
        }
      }

      if (fire.life <= 0) {
        this.activeFires.splice(i, 1);
      }
    }

    if (this.activeFires.length === 0) {
      this.flamePoints.visible = false;
      this.smokePoints.visible = false;
      for (const l of this.fireLights) l.intensity = 0;
      return;
    }

    // Populate flame & smoke particles for active burning trees
    this.flamePoints.visible = true;
    this.smokePoints.visible = true;

    const totalFlameSlots = MAX_ACTIVE_FIRES * PARTICLES_PER_FIRE;
    const totalSmokeSlots = MAX_ACTIVE_FIRES * SMOKE_PER_FIRE;

    for (let fIdx = 0; fIdx < MAX_ACTIVE_FIRES; fIdx++) {
      const fire = this.activeFires[fIdx];
      for (let p = 0; p < PARTICLES_PER_FIRE; p++) {
        const idx = (fIdx * PARTICLES_PER_FIRE + p) * 3;
        if (!fire) {
          this.flamePositions[idx] = 0;
          this.flamePositions[idx + 1] = -9999;
          this.flamePositions[idx + 2] = 0;
          continue;
        }
        const phase = (elapsed * 1.9 + p * 0.37 + fIdx * 1.1) % 1.0;
        const ang = p * 2.4 + elapsed * 2.5;
        const radius = (0.35 + (1 - phase) * 0.85) * fire.tree.scale;
        this.flamePositions[idx] = fire.tree.x + Math.cos(ang) * radius;
        this.flamePositions[idx + 1] = fire.tree.y + (1.2 + phase * 4.8) * fire.tree.scale;
        this.flamePositions[idx + 2] = fire.tree.z + Math.sin(ang) * radius;
      }

      for (let s = 0; s < SMOKE_PER_FIRE; s++) {
        const idx = (fIdx * SMOKE_PER_FIRE + s) * 3;
        if (!fire) {
          this.smokePositions[idx] = 0;
          this.smokePositions[idx + 1] = -9999;
          this.smokePositions[idx + 2] = 0;
          continue;
        }
        const phase = (elapsed * 0.45 + s * 0.25 + fIdx * 0.7) % 1.0;
        const drift = phase * 3.8;
        this.smokePositions[idx] = fire.tree.x - drift * 0.65 + Math.sin(elapsed + s) * 0.5;
        this.smokePositions[idx + 1] = fire.tree.y + 4.4 * fire.tree.scale + phase * 8.5;
        this.smokePositions[idx + 2] = fire.tree.z - drift * 0.3 + Math.cos(elapsed + s) * 0.5;
      }
    }

    if (this.flamePositions.length / 3 === totalFlameSlots) {
      (this.flamePoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
    if (this.smokePositions.length / 3 === totalSmokeSlots) {
      (this.smokePoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // Update up to 3 warm flickering PointLights on active burning trees
    for (let i = 0; i < this.fireLights.length; i++) {
      const light = this.fireLights[i];
      const fire = this.activeFires[i];
      if (!fire) {
        light.intensity = 0;
      } else {
        light.position.set(fire.tree.x, fire.tree.y + 3.2 * fire.tree.scale, fire.tree.z);
        light.intensity = 3.8 + Math.sin(elapsed * 18.0 + i * 2.1) * 1.4;
      }
    }
  }

  public dispose(): void {
    this.scene.remove(this.rainLines, this.snowPoints, this.boltLines, this.flamePoints, this.smokePoints);
    this.rainLines.geometry.dispose();
    this.rainMat.dispose();
    this.snowPoints.geometry.dispose();
    this.snowMat.dispose();
    this.boltLines.geometry.dispose();
    this.boltMat.dispose();
    this.flamePoints.geometry.dispose();
    (this.flamePoints.material as THREE.Material).dispose();
    this.smokePoints.geometry.dispose();
    (this.smokePoints.material as THREE.Material).dispose();
    for (const l of this.fireLights) {
      this.scene.remove(l);
    }
  }
}
