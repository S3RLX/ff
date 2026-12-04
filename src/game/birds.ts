import * as THREE from 'three';
import type { TerrainSampler } from './noise';

interface BirdUnit {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  centerX: number;
  centerZ: number;
  radius: number;
  angularSpeed: number;
  angle: number;
  baseAlt: number;
  flapOffset: number;
  flapSpeed: number;
}

export class AlpineBirdFlock {
  private group = new THREE.Group();
  private birds: BirdUnit[] = [];
  private bodyGeo: THREE.BufferGeometry;
  private wingGeo: THREE.BufferGeometry;
  private beakGeo: THREE.BufferGeometry;
  private bodyMat: THREE.MeshStandardMaterial;
  private wingMat: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene) {
    this.bodyGeo = new THREE.ConeGeometry(0.11, 0.56, 6);
    this.bodyGeo.rotateX(Math.PI / 2);

    this.beakGeo = new THREE.ConeGeometry(0.045, 0.16, 4);
    this.beakGeo.rotateX(Math.PI / 2);

    // Wing pivots at inner edge
    this.wingGeo = new THREE.BoxGeometry(0.62, 0.025, 0.24);
    this.wingGeo.translate(0.31, 0, 0);

    this.bodyMat = new THREE.MeshStandardMaterial({ color: '#272c30', roughness: 0.75 });
    this.wingMat = new THREE.MeshStandardMaterial({ color: '#3b4248', roughness: 0.7 });

    const flockCenters = [
      { x: 18, z: -12, count: 6, r: 28 },
      { x: -34, z: 24, count: 6, r: 34 },
      { x: 48, z: 42, count: 6, r: 38 },
      { x: -20, z: -48, count: 5, r: 32 },
    ];

    let idx = 0;
    for (const flock of flockCenters) {
      for (let i = 0; i < flock.count; i++) {
        const birdGroup = new THREE.Group();

        const body = new THREE.Mesh(this.bodyGeo, this.bodyMat);
        birdGroup.add(body);

        const beak = new THREE.Mesh(this.beakGeo, this.wingMat);
        beak.position.set(0, 0, 0.32);
        birdGroup.add(beak);

        const leftWing = new THREE.Mesh(this.wingGeo, this.wingMat);
        leftWing.position.set(0.05, 0.02, 0);
        birdGroup.add(leftWing);

        const rightWing = new THREE.Mesh(this.wingGeo, this.wingMat);
        rightWing.scale.x = -1;
        rightWing.position.set(-0.05, 0.02, 0);
        birdGroup.add(rightWing);

        const scale = 0.85 + (idx % 4) * 0.14;
        birdGroup.scale.setScalar(scale);

        this.group.add(birdGroup);
        this.birds.push({
          group: birdGroup,
          leftWing,
          rightWing,
          centerX: flock.x,
          centerZ: flock.z,
          radius: flock.r + (i - 2) * 3.5,
          angularSpeed: (0.22 + (idx % 5) * 0.03) * (idx % 2 === 0 ? 1 : -1),
          angle: (i / flock.count) * Math.PI * 2,
          baseAlt: 24 + (idx % 6) * 4.5,
          flapOffset: idx * 1.15,
          flapSpeed: 7.5 + (idx % 3) * 1.4,
        });
        idx++;
      }
    }

    scene.add(this.group);
  }

  public update(dt: number, elapsed: number, playerX: number, playerZ: number, sampler: TerrainSampler): void {
    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];

      // Keep flocks roughly anchored around player's region so birds are always visible as you roam infinitely
      if (Math.hypot(b.centerX - playerX, b.centerZ - playerZ) > 150) {
        b.centerX = playerX + (Math.sin(i * 1.7) * 55);
        b.centerZ = playerZ + (Math.cos(i * 2.3) * 55);
      }

      b.angle += b.angularSpeed * dt;
      const x = b.centerX + Math.cos(b.angle) * b.radius;
      const z = b.centerZ + Math.sin(b.angle) * b.radius;
      const ground = sampler.getHeight(x, z);
      const y = Math.max(ground + 12, b.baseAlt) + Math.sin(elapsed * 0.9 + b.flapOffset) * 1.8;

      b.group.position.set(x, y, z);

      // Face tangent direction + slight bank into turn
      const dirSign = b.angularSpeed >= 0 ? 1 : -1;
      const heading = -b.angle + (dirSign > 0 ? 0 : Math.PI);
      b.group.rotation.set(0, heading, dirSign * 0.24);

      // Alternate between active wing-flapping and thermal gliding
      const glideCycle = Math.sin(elapsed * 0.55 + b.flapOffset);
      const flapAmp = glideCycle > 0.2 ? 0.12 : 0.62;
      const flap = Math.sin(elapsed * b.flapSpeed + b.flapOffset) * flapAmp;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
    }
  }

  public dispose(): void {
    this.bodyGeo.dispose();
    this.wingGeo.dispose();
    this.beakGeo.dispose();
    this.bodyMat.dispose();
    this.wingMat.dispose();
  }
}
