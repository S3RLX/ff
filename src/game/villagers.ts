import * as THREE from 'three';
import type { TerrainSampler, VillageSpec } from './noise';
import { attachPbrAndAnimeShader } from './shaders';

export type VillagerRole = 'Blacksmith' | 'Herbalist' | 'Woodcutter' | 'Elder' | 'Scout';

interface RoleConfig {
  role: VillagerRole;
  robeColor: string;
  apronColor: string;
  hatColor: string;
  names: string[];
  dialogues: string[];
}

const ROLE_CONFIGS: RoleConfig[] = [
  {
    role: 'Blacksmith',
    robeColor: '#3f3530',
    apronColor: '#1f1c1a',
    hatColor: '#78716c',
    names: ['Bram', 'Korgan', 'Torin', 'Doran'],
    dialogues: [
      'Tempaannya kuat! Senter taktis sangat membantu saat kabut turun di lembah.',
      'Batu granit di punggung bukit memantulkan cahaya suar lebih jauh di malam hari.',
      'Kalau badai petir datang, jauhi pohon pinus tinggi agar tidak tersambar.',
    ],
  },
  {
    role: 'Herbalist',
    robeColor: '#1f5c43',
    apronColor: '#6ee7b7',
    hatColor: '#14532d',
    names: ['Sera', 'Lyra', 'Mira', 'Elara'],
    dialogues: [
      'Lumut hijau di hutan lembap menyala pelan saat malam dan aurora muncul.',
      'Air sungai pegunungan jernih sekali—coba menyelam untuk melihat caustics dasar sungai!',
      'Angin pegunungan berubah di setiap bioma, perhatikan kabutnya.',
    ],
  },
  {
    role: 'Woodcutter',
    robeColor: '#7c2d12',
    apronColor: '#d97706',
    hatColor: '#92400e',
    names: ['Toren', 'Garrick', 'Alden', 'Rowan'],
    dialogues: [
      'Kayu cemara di sekitar sini sangat padat; hati-hati bila kilat memicu api hutan.',
      'Pondok kami dibangun merata di dataran aman jauh dari arus sungai deras.',
      'Suar survei biasanya berdiri di punggung bukit terbuka di luar desa.',
    ],
  },
  {
    role: 'Elder',
    robeColor: '#312e81',
    apronColor: '#fbbf24',
    hatColor: '#4338ca',
    names: ['Kael', 'Oren', 'Vaelen', 'Cedric'],
    dialogues: [
      'Nyalakan seluruh 6 Ridge Beacon untuk memulihkan jaringan pemandu lembah.',
      'Aurora di langit malam adalah penanda jalur lama para penjelajah puncak.',
      'Setiap desa di Rimbara siap menyambutmu di dekat api unggun hangat.',
    ],
  },
];

interface VillagerEntity {
  id: string;
  villageKey: string;
  villageName: string;
  name: string;
  role: VillagerRole;
  dialogues: string[];
  dialogueIndex: number;
  group: THREE.Group;
  bodyRoot: THREE.Group;
  headPivot: THREE.Group;
  armsPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  homeX: number;
  homeZ: number;
  pos: THREE.Vector3;
  yaw: number;
  targetX: number;
  targetZ: number;
  waitTimer: number;
  walkPhase: number;
  speed: number;
  mats: THREE.Material[];
  geos: THREE.BufferGeometry[];
  badgeTex: THREE.CanvasTexture;
}

export interface NearbyVillagerInfo {
  id: string;
  name: string;
  role: VillagerRole;
  villageName: string;
  distance: number;
}

export class VillagerManager {
  private scene: THREE.Scene;
  private contactShadowTex: THREE.Texture;
  private animeUniform: { value: number };
  private isSoftwareGl: boolean;
  private villagersByVillage = new Map<string, VillagerEntity[]>();
  private allVillagers: VillagerEntity[] = [];

  constructor(
    scene: THREE.Scene,
    contactShadowTex: THREE.Texture,
    animeUniform: { value: number },
    isSoftwareGl: boolean,
  ) {
    this.scene = scene;
    this.contactShadowTex = contactShadowTex;
    this.animeUniform = animeUniform;
    this.isSoftwareGl = isSoftwareGl;
  }

  public syncVillages(villages: VillageSpec[], sampler: TerrainSampler): void {
    const activeKeys = new Set<string>();
    for (let i = 0; i < villages.length; i++) {
      const v = villages[i];
      const vKey = `${v.cx},${v.cz}`;
      activeKeys.add(vKey);
      if (!this.villagersByVillage.has(vKey)) {
        this.spawnVillagersForVillage(vKey, v, sampler);
      }
    }

    // Cleanup villagers whose village chunk was unloaded
    for (const [key, list] of this.villagersByVillage.entries()) {
      if (!activeKeys.has(key)) {
        for (const ent of list) {
          this.disposeVillager(ent);
        }
        this.villagersByVillage.delete(key);
      }
    }
    this.rebuildFlatList();
  }

  private rebuildFlatList(): void {
    this.allVillagers.length = 0;
    for (const list of this.villagersByVillage.values()) {
      for (const v of list) this.allVillagers.push(v);
    }
  }

  private spawnVillagersForVillage(
    villageKey: string,
    village: VillageSpec,
    sampler: TerrainSampler,
  ): void {
    const spawned: VillagerEntity[] = [];
    const count = 4;

    for (let i = 0; i < count; i++) {
      const cfg = ROLE_CONFIGS[i % ROLE_CONFIGS.length];
      const nameRoll = Math.floor(sampler.hash2(village.cx + i, village.cz - i, 701) * cfg.names.length);
      const name = cfg.names[nameRoll % cfg.names.length];

      const angle = (i / count) * Math.PI * 2 + sampler.hash2(village.cx, village.cz, 705 + i) * 0.7;
      const dist = 4.2 + sampler.hash2(village.cx + i, village.cz, 710 + i) * 6.5;
      const wx = village.worldX + Math.cos(angle) * dist;
      const wz = village.worldZ + Math.sin(angle) * dist;
      const wy = sampler.getHeight(wx, wz);

      const ent = this.createVillagerModel(
        `${villageKey}:v:${i}`,
        villageKey,
        village.name,
        name,
        cfg,
        village.worldX,
        village.worldZ,
        wx,
        wy,
        wz,
        sampler.hash2(village.cx + i, village.cz + i, 720) * Math.PI * 2,
      );
      this.scene.add(ent.group);
      spawned.push(ent);
    }

    this.villagersByVillage.set(villageKey, spawned);
  }

  private createVillagerModel(
    id: string,
    villageKey: string,
    villageName: string,
    name: string,
    cfg: RoleConfig,
    homeX: number,
    homeZ: number,
    wx: number,
    wy: number,
    wz: number,
    initialYaw: number,
  ): VillagerEntity {
    const px = 0.056;
    const group = new THREE.Group();
    const bodyRoot = new THREE.Group();
    group.add(bodyRoot);

    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];

    const makeMat = (color: string, rough = 0.82) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.04 });
      attachPbrAndAnimeShader(m, this.animeUniform);
      mats.push(m);
      return m;
    };

    const skinMat = makeMat('#dba887', 0.76);
    const noseMat = makeMat('#c78d69', 0.78);
    const eyeWhiteMat = makeMat('#f8fafc', 0.5);
    const eyePupilMat = makeMat('#1e3a2f', 0.35);
    const browMat = makeMat('#3a2618', 0.9);
    const robeMat = makeMat(cfg.robeColor, 0.85);
    const apronMat = makeMat(cfg.apronColor, 0.78);
    const hatMat = makeMat(cfg.hatColor, 0.88);
    const bootMat = makeMat('#1c1917', 0.9);

    // Tall Villager Head (8x10x8 pixels) + Prominent Nose + Brow + Eyes
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 24 * px, 0);

    const headGeo = new THREE.BoxGeometry(8 * px, 9.5 * px, 8 * px);
    headGeo.translate(0, 4.75 * px, 0);
    geos.push(headGeo);
    const headMesh = new THREE.Mesh(headGeo, skinMat);
    headMesh.castShadow = !this.isSoftwareGl;
    headMesh.receiveShadow = true;
    headPivot.add(headMesh);

    const noseGeo = new THREE.BoxGeometry(2 * px, 3.6 * px, 2.2 * px);
    geos.push(noseGeo);
    const noseMesh = new THREE.Mesh(noseGeo, noseMat);
    noseMesh.position.set(0, 2.5 * px, -4.8 * px);
    noseMesh.castShadow = !this.isSoftwareGl;
    headPivot.add(noseMesh);

    const browGeo = new THREE.BoxGeometry(6.6 * px, 1.0 * px, 0.6 * px);
    geos.push(browGeo);
    const browMesh = new THREE.Mesh(browGeo, browMat);
    browMesh.position.set(0, 5.4 * px, -4.1 * px);
    headPivot.add(browMesh);

    const ewGeo = new THREE.BoxGeometry(1.7 * px, 1.1 * px, 0.3 * px);
    const epGeo = new THREE.BoxGeometry(0.9 * px, 1.0 * px, 0.35 * px);
    geos.push(ewGeo, epGeo);
    for (const side of [-1, 1]) {
      const ew = new THREE.Mesh(ewGeo, eyeWhiteMat);
      ew.position.set(side * 2.1 * px, 4.2 * px, -4.02 * px);
      const ep = new THREE.Mesh(epGeo, eyePupilMat);
      ep.position.set(side * 1.9 * px, 4.2 * px, -4.06 * px);
      headPivot.add(ew, ep);
    }

    // Role headwear
    if (cfg.role === 'Woodcutter' || cfg.role === 'Blacksmith') {
      const brimGeo = new THREE.BoxGeometry(11.5 * px, 0.9 * px, 11.5 * px);
      const crownGeo = new THREE.BoxGeometry(8.5 * px, 2.6 * px, 8.5 * px);
      geos.push(brimGeo, crownGeo);
      const brim = new THREE.Mesh(brimGeo, hatMat);
      brim.position.set(0, 8.6 * px, 0);
      const crown = new THREE.Mesh(crownGeo, hatMat);
      crown.position.set(0, 9.9 * px, 0);
      headPivot.add(brim, crown);
    } else {
      const hoodGeo = new THREE.BoxGeometry(8.6 * px, 3.6 * px, 8.6 * px);
      geos.push(hoodGeo);
      const hood = new THREE.Mesh(hoodGeo, hatMat);
      hood.position.set(0, 8.2 * px, 0.2 * px);
      headPivot.add(hood);
    }
    bodyRoot.add(headPivot);

    // Villager Robe Torso + Apron
    const torsoGeo = new THREE.BoxGeometry(8.4 * px, 13 * px, 5.2 * px);
    geos.push(torsoGeo);
    const torsoMesh = new THREE.Mesh(torsoGeo, robeMat);
    torsoMesh.position.set(0, 17.5 * px, 0);
    torsoMesh.castShadow = !this.isSoftwareGl;
    torsoMesh.receiveShadow = true;
    bodyRoot.add(torsoMesh);

    const apronGeo = new THREE.BoxGeometry(7.2 * px, 10.5 * px, 0.6 * px);
    geos.push(apronGeo);
    const apronMesh = new THREE.Mesh(apronGeo, apronMat);
    apronMesh.position.set(0, 16.5 * px, -2.7 * px);
    bodyRoot.add(apronMesh);

    // Folded / Interactive Villager Arms
    const armsPivot = new THREE.Group();
    armsPivot.position.set(0, 21 * px, -1.6 * px);
    const sleeveGeo = new THREE.BoxGeometry(3.4 * px, 7.5 * px, 3.4 * px);
    const muffGeo = new THREE.BoxGeometry(7.5 * px, 3.4 * px, 3.4 * px);
    geos.push(sleeveGeo, muffGeo);
    for (const side of [-1, 1]) {
      const sleeve = new THREE.Mesh(sleeveGeo, robeMat);
      sleeve.position.set(side * 5.6 * px, -2.2 * px, 0);
      sleeve.rotation.x = -0.7;
      sleeve.castShadow = !this.isSoftwareGl;
      armsPivot.add(sleeve);
    }
    const muff = new THREE.Mesh(muffGeo, apronMat);
    muff.position.set(0, -4.4 * px, -2.1 * px);
    muff.rotation.x = -0.7;
    armsPivot.add(muff);
    bodyRoot.add(armsPivot);

    // Legs
    const legGeo = new THREE.BoxGeometry(3.8 * px, 11 * px, 3.8 * px);
    legGeo.translate(0, -5.5 * px, 0);
    geos.push(legGeo);

    const leftLegPivot = new THREE.Group();
    leftLegPivot.position.set(2.1 * px, 11 * px, 0);
    const lLeg = new THREE.Mesh(legGeo, bootMat);
    lLeg.castShadow = !this.isSoftwareGl;
    leftLegPivot.add(lLeg);
    bodyRoot.add(leftLegPivot);

    const rightLegPivot = new THREE.Group();
    rightLegPivot.position.set(-2.1 * px, 11 * px, 0);
    const rLeg = new THREE.Mesh(legGeo, bootMat);
    rLeg.castShadow = !this.isSoftwareGl;
    rightLegPivot.add(rLeg);
    bodyRoot.add(rightLegPivot);

    // Contact shadow
    const shadowGeo = new THREE.PlaneGeometry(1.05, 1.05);
    geos.push(shadowGeo);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.48,
    });
    mats.push(shadowMat);
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.03;
    group.add(shadowMesh);

    // Name + Role Sprite Badge
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = 'rgba(10, 16, 14, 0.78)';
    ctx.beginPath();
    ctx.roundRect(14, 12, 228, 40, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.52)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${name} · ${cfg.role}`, 128, 33);

    const badgeTex = new THREE.CanvasTexture(c);
    badgeTex.colorSpace = THREE.SRGBColorSpace;
    const spMat = new THREE.SpriteMaterial({ map: badgeTex, transparent: true, depthTest: false });
    mats.push(spMat);
    const badge = new THREE.Sprite(spMat);
    badge.position.set(0, 2.34, 0);
    badge.scale.set(1.65, 0.4, 1);
    group.add(badge);

    group.position.set(wx, wy, wz);
    group.rotation.y = initialYaw;

    return {
      id,
      villageKey,
      villageName,
      name,
      role: cfg.role,
      dialogues: cfg.dialogues,
      dialogueIndex: 0,
      group,
      bodyRoot,
      headPivot,
      armsPivot,
      leftLegPivot,
      rightLegPivot,
      homeX,
      homeZ,
      pos: group.position,
      yaw: initialYaw,
      targetX: wx,
      targetZ: wz,
      waitTimer: 1.5 + Math.random() * 2.5,
      walkPhase: Math.random() * 6.28,
      speed: 1.45 + Math.random() * 0.45,
      mats,
      geos,
      badgeTex,
    };
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    sampler: TerrainSampler,
    isNightOrDusk: boolean,
  ): void {
    for (let i = 0; i < this.allVillagers.length; i++) {
      const v = this.allVillagers[i];
      const distToPlayerSq =
        (v.pos.x - playerPos.x) * (v.pos.x - playerPos.x) +
        (v.pos.z - playerPos.z) * (v.pos.z - playerPos.z);

      // Show badge only within 28m so landscape stays serene
      const badge = v.group.children[v.group.children.length - 1];
      if (badge) {
        badge.visible = distToPlayerSq < 28 * 28;
      }

      if (distToPlayerSq < 5.5 * 5.5) {
        // Turn smoothly to greet nearby player
        const desiredYaw = Math.atan2(v.pos.x - playerPos.x, v.pos.z - playerPos.z);
        const diff = ((desiredYaw - v.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        v.yaw += diff * (1 - Math.exp(-6.0 * dt));
        v.walkPhase = THREE.MathUtils.damp(v.walkPhase, 0, 8, dt);
        v.headPivot.rotation.x = THREE.MathUtils.damp(
          v.headPivot.rotation.x,
          Math.sin(elapsed * 3.0 + i) * 0.06,
          8,
          dt,
        );
        v.armsPivot.rotation.x = THREE.MathUtils.damp(
          v.armsPivot.rotation.x,
          Math.sin(elapsed * 4.2) * 0.08,
          8,
          dt,
        );
      } else {
        const dx = v.targetX - v.pos.x;
        const dz = v.targetZ - v.pos.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 0.65 || v.waitTimer > 0) {
          v.waitTimer -= dt;
          v.walkPhase = THREE.MathUtils.damp(v.walkPhase, 0, 8, dt);
          if (v.waitTimer <= 0) {
            // Pick a new patrol point around village square or campfire at night
            const minR = isNightOrDusk ? 2.4 : 2.8;
            const maxR = isNightOrDusk ? 7.2 : 15.5;
            const a = Math.random() * Math.PI * 2;
            const r = minR + Math.random() * (maxR - minR);
            v.targetX = v.homeX + Math.cos(a) * r;
            v.targetZ = v.homeZ + Math.sin(a) * r;
          }
        } else {
          const step = Math.min(dist, v.speed * dt);
          v.pos.x += (dx / dist) * step;
          v.pos.z += (dz / dist) * step;
          const desiredYaw = Math.atan2(-dx, -dz);
          const diff = ((desiredYaw - v.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          v.yaw += diff * (1 - Math.exp(-7.0 * dt));

          v.walkPhase += dt * 7.2;
          if (Math.hypot(v.targetX - v.pos.x, v.targetZ - v.pos.z) < 0.7) {
            v.waitTimer = 2.0 + Math.random() * 4.0;
          }
        }
        v.headPivot.rotation.x = THREE.MathUtils.damp(
          v.headPivot.rotation.x,
          Math.sin(elapsed * 1.1 + i * 2) * 0.05,
          6,
          dt,
        );
        v.armsPivot.rotation.x = THREE.MathUtils.damp(v.armsPivot.rotation.x, 0, 8, dt);
      }

      const groundY = sampler.getHeight(v.pos.x, v.pos.z);
      v.pos.y = THREE.MathUtils.damp(v.pos.y, groundY, 16, dt);
      v.group.rotation.y = v.yaw;

      const legSwing = Math.sin(v.walkPhase) * 0.42;
      v.leftLegPivot.rotation.x = THREE.MathUtils.damp(v.leftLegPivot.rotation.x, legSwing, 12, dt);
      v.rightLegPivot.rotation.x = THREE.MathUtils.damp(v.rightLegPivot.rotation.x, -legSwing, 12, dt);
      v.bodyRoot.position.y = Math.abs(Math.sin(v.walkPhase)) * 0.028;
    }
  }

  public getNearestVillager(playerPos: THREE.Vector3, maxDist = 4.6): NearbyVillagerInfo | null {
    let best: VillagerEntity | null = null;
    let bestDistSq = maxDist * maxDist;

    for (let i = 0; i < this.allVillagers.length; i++) {
      const v = this.allVillagers[i];
      const dSq =
        (v.pos.x - playerPos.x) * (v.pos.x - playerPos.x) +
        (v.pos.z - playerPos.z) * (v.pos.z - playerPos.z);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = v;
      }
    }

    if (!best) return null;
    return {
      id: best.id,
      name: best.name,
      role: best.role,
      villageName: best.villageName,
      distance: Math.sqrt(bestDistSq),
    };
  }

  public talkToVillager(id: string): { speaker: string; role: VillagerRole; line: string } | null {
    const v = this.allVillagers.find((ent) => ent.id === id);
    if (!v) return null;
    const line = v.dialogues[v.dialogueIndex % v.dialogues.length];
    v.dialogueIndex++;
    v.waitTimer = 3.5;
    return { speaker: v.name, role: v.role, line };
  }

  public getVillagerCount(): number {
    return this.allVillagers.length;
  }

  private disposeVillager(v: VillagerEntity): void {
    this.scene.remove(v.group);
    for (const g of v.geos) g.dispose();
    for (const m of v.mats) m.dispose();
    v.badgeTex.dispose();
  }

  public dispose(): void {
    for (const v of this.allVillagers) {
      this.disposeVillager(v);
    }
    this.allVillagers.length = 0;
    this.villagersByVillage.clear();
  }
}
