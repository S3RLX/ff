import * as THREE from 'three';
import type { CloudQuality } from './types';

export interface AtmosphereState {
  sunDirection: THREE.Vector3;
  sunElevation: number;
  horizonColor: THREE.Color;
  auroraGlow: number;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunColor;
  uniform float uSunElevation;
  uniform float uAuroraStrength;
  uniform float uTime;

  varying vec3 vWorldDir;

  float hash31(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm2(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = rot * p * 2.05;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float y = clamp(dir.y, -0.2, 1.0);

    // Rayleigh-like vertical sky gradient
    float horizonFactor = pow(1.0 - clamp(y, 0.0, 1.0), 2.35);
    vec3 sky = mix(uZenithColor, uHorizonColor, horizonFactor);

    // Warm/cool azimuthal scattering around the sun
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float mieGlow = pow(sunDot, 7.0) * 0.44 + pow(sunDot, 48.0) * 0.55;
    float twilightBoost = smoothstep(-0.18, 0.28, uSunElevation) * (1.0 - smoothstep(0.28, 0.72, uSunElevation) * 0.55);
    sky += uSunColor * mieGlow * twilightBoost * (0.45 + 0.55 * horizonFactor);

    // Crisp sun disc
    float sunDisc = smoothstep(0.99935, 0.99985, sunDot);
    float sunVisible = smoothstep(-0.04, 0.04, uSunElevation) * smoothstep(-0.02, 0.06, dir.y);
    sky += uSunColor * sunDisc * 3.8 * sunVisible;

    // Night starfield + Milky Way shimmer
    float nightAmount = smoothstep(0.16, -0.10, uSunElevation);
    if (nightAmount > 0.01 && dir.y > 0.02) {
      vec3 starGrid = floor(dir * 270.0);
      float h = hash31(starGrid);
      if (h > 0.993) {
        vec3 cellCenter = normalize(starGrid + 0.5);
        float d = length(dir - cellCenter) * 270.0;
        float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + h * 120.0);
        float star = smoothstep(0.45, 0.05, d) * twinkle * smoothstep(0.02, 0.22, dir.y);
        sky += vec3(0.85, 0.92, 1.0) * star * nightAmount * 1.45;
      }
    }

    // Aurora Borealis Shimmering Curtains (visible at dusk, night, dawn, and faintly on twilight ridges)
    float auroraVis = uAuroraStrength * smoothstep(0.28, -0.06, uSunElevation) * smoothstep(0.04, 0.24, dir.y);
    if (auroraVis > 0.01) {
      vec2 skyUv = dir.xz / (dir.y + 0.28);
      float t = uTime * 0.14;

      float wave1 = fbm2(skyUv * 1.35 + vec2(t, -t * 0.5));
      float wave2 = fbm2(skyUv * 2.6 - vec2(t * 0.7, t * 0.4) + wave1 * 1.4);

      // Curtain ribbons aligned with sweeping northern arcs
      float ribbon1 = exp(-abs(sin(skyUv.x * 1.7 + wave1 * 3.6 + t * 0.9)) * 7.5);
      float ribbon2 = exp(-abs(cos(skyUv.y * 1.4 - wave2 * 3.1 - t * 0.6)) * 8.5);
      float streaks = 0.65 + 0.35 * vnoise(vec2(skyUv.x * 18.0 + wave1 * 6.0, t * 2.2));

      float curtain = (ribbon1 * 0.8 + ribbon2 * 0.65) * streaks * smoothstep(0.95, 0.18, dir.y);

      vec3 emerald = vec3(0.14, 0.96, 0.66);
      vec3 cyan = vec3(0.22, 0.78, 0.98);
      vec3 violet = vec3(0.66, 0.34, 0.96);

      vec3 auroraCol = mix(emerald, cyan, clamp(wave2 * 1.3, 0.0, 1.0));
      auroraCol = mix(auroraCol, violet, smoothstep(0.32, 0.75, dir.y) * 0.68);

      sky += auroraCol * curtain * auroraVis * 1.35;
    }

    // Smoothly clamp below horizon to fog horizon color
    float belowHorizon = smoothstep(0.0, -0.08, dir.y);
    sky = mix(sky, uHorizonColor, belowHorizon);

    gl_FragColor = vec4(sky, 1.0);
  }
`;

const CLOUD_VERTEX_SHADER = /* glsl */ `
  varying vec3 vRayDir;
  void main() {
    vRayDir = normalize(position);
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const CLOUD_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyAmbient;
  uniform vec3 uHorizonColor;
  uniform vec3 uCameraPos;
  uniform float uTime;
  uniform float uCoverage;
  uniform float uSunElevation;
  uniform float uAuroraGlow;
  uniform float uSteps;

  varying vec3 vRayDir;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise3D(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(
        mix(hash(i + vec3(0, 0, 0)), hash(i + vec3(1, 0, 0)), f.x),
        mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x),
        f.y
      ),
      mix(
        mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
        mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x),
        f.y
      ),
      f.z
    );
  }

  float fbmClouds(vec3 p) {
    float v = 0.0;
    float a = 0.52;
    vec3 shift = vec3(100.0);
    for (int i = 0; i < 4; i++) {
      v += a * noise3D(p);
      p = p * 2.04 + shift;
      a *= 0.48;
    }
    return v;
  }

  float cloudDensity(vec3 p, float heightFrac) {
    vec3 wind = vec3(uTime * 11.0, 0.0, uTime * 4.5);
    vec3 q = (p + wind) * 0.00145;
    float base = fbmClouds(q);
    float detail = noise3D(q * 3.2 - wind * 0.002) * 0.25;
    float n = base * 0.85 + detail * 0.28;

    float heightMask = smoothstep(0.0, 0.22, heightFrac) * smoothstep(1.0, 0.38, heightFrac);
    float threshold = mix(0.68, 0.34, uCoverage);
    float d = smoothstep(threshold, threshold + 0.26, n * (0.72 + 0.38 * heightMask));
    return d * heightMask;
  }

  float henyeyGreenstein(float cosTheta, float g) {
    float g2 = g * g;
    return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(0.05, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
  }

  void main() {
    vec3 rd = normalize(vRayDir);
    if (rd.y < 0.015) discard;

    float baseH = 260.0;
    float topH = 510.0;
    float roY = max(uCameraPos.y, 0.0);
    if (roY >= topH) discard;

    float tStart = max(0.0, (baseH - roY) / max(rd.y, 0.04));
    float tEnd = min(4600.0, (topH - roY) / max(rd.y, 0.04));
    if (tEnd <= tStart) discard;

    int steps = int(uSteps);
    float dt = (tEnd - tStart) / float(steps);
    vec3 sunDir = normalize(uSunDir);
    float cosTheta = dot(rd, sunDir);
    float phase = mix(henyeyGreenstein(cosTheta, 0.62), henyeyGreenstein(cosTheta, -0.25), 0.32);

    float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    float t = tStart + dt * dither;

    float transmittance = 1.0;
    vec3 accumLight = vec3(0.0);

    float dayFactor = smoothstep(-0.08, 0.22, uSunElevation);
    vec3 directSun = uSunColor * (1.15 + 1.1 * phase) * dayFactor;
    vec3 auroraTint = vec3(0.16, 0.72, 0.56) * uAuroraGlow * 0.32;
    vec3 ambientCloud = mix(uSkyAmbient * 0.55, uHorizonColor * 0.85, 0.35) + auroraTint;

    for (int i = 0; i < 24; i++) {
      if (i >= steps || transmittance < 0.03) break;
      vec3 pos = vec3(uCameraPos.x, roY, uCameraPos.z) + rd * t;
      float hFrac = clamp((pos.y - baseH) / (topH - baseH), 0.0, 1.0);

      float dens = cloudDensity(pos, hFrac);
      if (dens > 0.002) {
        float shadowSample1 = cloudDensity(pos + sunDir * 55.0, clamp(hFrac + 0.16, 0.0, 1.0));
        float shadowSample2 = cloudDensity(pos + sunDir * 130.0, clamp(hFrac + 0.36, 0.0, 1.0));
        float lightTrans = exp(-(shadowSample1 * 1.35 + shadowSample2 * 0.95));

        float ao = mix(0.45, 1.0, hFrac);
        vec3 sampleCol = ambientCloud * ao + directSun * lightTrans;

        float stepAlpha = 1.0 - exp(-dens * dt * 0.0115);
        accumLight += transmittance * sampleCol * stepAlpha;
        transmittance *= (1.0 - stepAlpha);
      }
      t += dt;
    }

    float alpha = 1.0 - transmittance;
    if (alpha < 0.005) discard;

    float horizonFade = smoothstep(0.015, 0.18, rd.y);
    vec3 finalCol = mix(uHorizonColor, accumLight / max(alpha, 0.001), 0.72 + 0.28 * horizonFade);

    gl_FragColor = vec4(finalCol, alpha * horizonFade);
  }
`;

export class SkyAndCloudsSystem {
  private skyMesh: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private cloudMesh: THREE.Mesh;
  private cloudMat: THREE.ShaderMaterial;
  private horizonRidgeMesh: THREE.Mesh;
  private horizonRidgeMat: THREE.MeshStandardMaterial;

  public readonly sunLight: THREE.DirectionalLight;
  public readonly moonLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly fog: THREE.FogExp2;

  private sunDir = new THREE.Vector3(0.5, 0.35, -0.75).normalize();
  private horizonColor = new THREE.Color('#c8dce8');
  private zenithColor = new THREE.Color('#2c649e');
  private sunColor = new THREE.Color('#fff2d6');
  private skyAmbientColor = new THREE.Color('#7da5c9');

  private auroraEnabled = true;
  private auroraIntensity = 1.35;
  private readonly shadowBounds = 68;
  private readonly isSoftwareGl: boolean;

  constructor(scene: THREE.Scene, isSoftwareGl: boolean) {
    this.isSoftwareGl = isSoftwareGl;

    // Atmospheric Sky Dome with Aurora Borealis
    const skyGeo = new THREE.SphereGeometry(1850, 36, 24);
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: this.sunDir.clone() },
        uZenithColor: { value: this.zenithColor.clone() },
        uHorizonColor: { value: this.horizonColor.clone() },
        uSunColor: { value: this.sunColor.clone() },
        uSunElevation: { value: 0.35 },
        uAuroraStrength: { value: 1.35 },
        uTime: { value: 0 },
      },
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -3;
    scene.add(this.skyMesh);

    // Volumetric Cloud Layer
    const cloudGeo = new THREE.SphereGeometry(1480, 32, 16);
    this.cloudMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: this.sunDir.clone() },
        uSunColor: { value: this.sunColor.clone() },
        uSkyAmbient: { value: this.skyAmbientColor.clone() },
        uHorizonColor: { value: this.horizonColor.clone() },
        uCameraPos: { value: new THREE.Vector3() },
        uTime: { value: 0 },
        uCoverage: { value: 0.48 },
        uSunElevation: { value: 0.35 },
        uAuroraGlow: { value: 0.5 },
        uSteps: { value: isSoftwareGl ? 10 : 18 },
      },
      vertexShader: CLOUD_VERTEX_SHADER,
      fragmentShader: CLOUD_FRAGMENT_SHADER,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    this.cloudMesh = new THREE.Mesh(cloudGeo, this.cloudMat);
    this.cloudMesh.frustumCulled = false;
    this.cloudMesh.renderOrder = -2;
    scene.add(this.cloudMesh);

    // Distant Panoramic Alpine Horizon Mountain Range Ring (gives dramatic vistas beyond chunk radius)
    const ridgeGeo = this.createDistantHorizonRingGeo();
    this.horizonRidgeMat = new THREE.MeshStandardMaterial({
      color: '#465763',
      roughness: 0.95,
      metalness: 0.0,
      vertexColors: true,
      fog: true,
    });
    this.horizonRidgeMesh = new THREE.Mesh(ridgeGeo, this.horizonRidgeMat);
    this.horizonRidgeMesh.frustumCulled = false;
    scene.add(this.horizonRidgeMesh);

    // Primary Sun Directional Light
    this.sunLight = new THREE.DirectionalLight('#fff2d6', 2.4);
    this.sunLight.castShadow = !isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    this.sunLight.shadow.camera.left = -this.shadowBounds;
    this.sunLight.shadow.camera.right = this.shadowBounds;
    this.sunLight.shadow.camera.top = this.shadowBounds;
    this.sunLight.shadow.camera.bottom = -this.shadowBounds;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.035;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // Cool Rim / Moonlight
    this.moonLight = new THREE.DirectionalLight('#7ea6db', 0.45);
    this.moonLight.castShadow = false;
    scene.add(this.moonLight);

    // Warm/cool contrast hemisphere fill
    this.hemiLight = new THREE.HemisphereLight('#8cb8de', '#2d3b27', 0.85);
    scene.add(this.hemiLight);

    this.fog = new THREE.FogExp2('#c8dce8', 0.004);
    scene.fog = this.fog;
    scene.background = this.horizonColor;
  }

  private createDistantHorizonRingGeo(): THREE.BufferGeometry {
    const radialSegs = 96;
    const innerR = 440;
    const outerR = 760;
    const geo = new THREE.RingGeometry(innerR, outerR, radialSegs, 3);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const rockCol = new THREE.Color('#53616c');
    const snowCol = new THREE.Color('#dce6ef');
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const angle = Math.atan2(z, x);

      const t = Math.max(0, Math.min(1, (r - innerR) / (outerR - innerR)));
      const arch = Math.sin(t * Math.PI);
      const peakNoise =
        Math.abs(Math.sin(angle * 7.0 + 0.4)) * 0.55 +
        Math.abs(Math.cos(angle * 13.0 - 1.1)) * 0.35 +
        Math.sin(angle * 23.0) * 0.15;
      const y = -12 + arch * (42 + peakNoise * 95);
      pos.setY(i, y);

      const snowMix = Math.max(0, Math.min(1, (y - 45) / 55));
      c.copy(rockCol).lerp(snowCol, snowMix);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }

  public setCloudSettings(quality: CloudQuality, coverage: number): void {
    if (quality === 'off') {
      this.cloudMesh.visible = false;
    } else {
      this.cloudMesh.visible = true;
      const steps = this.isSoftwareGl
        ? quality === 'high'
          ? 12
          : 8
        : quality === 'high'
          ? 22
          : 12;
      this.cloudMat.uniforms.uSteps.value = steps;
    }
    this.cloudMat.uniforms.uCoverage.value = coverage;
  }

  public setAuroraSettings(enabled: boolean, intensity: number): void {
    this.auroraEnabled = enabled;
    this.auroraIntensity = intensity;
  }

  public setShadowsEnabled(enabled: boolean): void {
    this.sunLight.castShadow = !this.isSoftwareGl && enabled;
  }

  public update(
    elapsed: number,
    timeNormalized: number,
    fogMultiplier: number,
    playerPos: THREE.Vector3,
    cameraPos: THREE.Vector3,
  ): AtmosphereState {
    const angle = (timeNormalized - 0.25) * Math.PI * 2.0;
    const elev = Math.sin(angle);
    const horiz = Math.cos(angle);

    this.sunDir.set(horiz * 0.86, elev, -0.51).normalize();

    if (elev > 0.22) {
      const noonT = Math.min(1, (elev - 0.22) / 0.65);
      this.zenithColor.set('#3b79b8').lerp(new THREE.Color('#1d5696'), noonT);
      this.horizonColor.set('#d9ccb8').lerp(new THREE.Color('#bad6eb'), noonT);
      this.sunColor.set('#ffd49e').lerp(new THREE.Color('#fff7e6'), noonT);
      this.skyAmbientColor.set('#8db4d6').lerp(new THREE.Color('#9ec4e8'), noonT);
      this.sunLight.intensity = 2.0 + noonT * 0.9;
      this.hemiLight.intensity = 0.78 + noonT * 0.28;
      this.moonLight.intensity = 0.08;
    } else if (elev > -0.06) {
      const t = (elev + 0.06) / 0.28;
      this.zenithColor.set('#111c2c').lerp(new THREE.Color('#3b79b8'), t);
      this.horizonColor.set('#4c3d54').lerp(new THREE.Color('#ebb181'), Math.sin(t * Math.PI * 0.72));
      if (t > 0.55) {
        this.horizonColor.lerp(new THREE.Color('#d9ccb8'), (t - 0.55) / 0.45);
      }
      this.sunColor.set('#ff6c38').lerp(new THREE.Color('#ffd094'), t);
      this.skyAmbientColor.set('#3f4f6e').lerp(new THREE.Color('#8db4d6'), t);
      this.sunLight.intensity = 0.25 + t * 1.85;
      this.hemiLight.intensity = 0.42 + t * 0.38;
      this.moonLight.intensity = (1 - t) * 0.52;
    } else {
      const nightT = Math.min(1, (-0.06 - elev) / 0.35);
      this.zenithColor.set('#111c2c').lerp(new THREE.Color('#060c18'), nightT);
      this.horizonColor.set('#222b3e').lerp(new THREE.Color('#0f1b2b'), nightT);
      this.sunColor.set('#ff6c38').lerp(new THREE.Color('#7ca3d6'), nightT);
      this.skyAmbientColor.set('#314968');
      this.sunLight.intensity = 0.05;
      this.hemiLight.intensity = 0.38;
      this.moonLight.intensity = 0.68;
    }

    const auroraStrength = this.auroraEnabled ? this.auroraIntensity : 0;
    const auroraGlow = auroraStrength * Math.max(0, Math.min(1, (0.22 - elev) / 0.34));

    this.skyMesh.position.set(cameraPos.x, cameraPos.y * 0.2, cameraPos.z);
    this.cloudMesh.position.set(cameraPos.x, 0, cameraPos.z);
    this.horizonRidgeMesh.position.set(playerPos.x, 0, playerPos.z);

    this.skyMat.uniforms.uSunDir.value.copy(this.sunDir);
    this.skyMat.uniforms.uZenithColor.value.copy(this.zenithColor);
    this.skyMat.uniforms.uHorizonColor.value.copy(this.horizonColor);
    this.skyMat.uniforms.uSunColor.value.copy(this.sunColor);
    this.skyMat.uniforms.uSunElevation.value = elev;
    this.skyMat.uniforms.uAuroraStrength.value = auroraStrength;
    this.skyMat.uniforms.uTime.value = elapsed;

    this.cloudMat.uniforms.uSunDir.value.copy(this.sunDir);
    this.cloudMat.uniforms.uSunColor.value.copy(this.sunColor);
    this.cloudMat.uniforms.uSkyAmbient.value.copy(this.skyAmbientColor);
    this.cloudMat.uniforms.uHorizonColor.value.copy(this.horizonColor);
    this.cloudMat.uniforms.uCameraPos.value.copy(cameraPos);
    this.cloudMat.uniforms.uTime.value = elapsed;
    this.cloudMat.uniforms.uSunElevation.value = elev;
    this.cloudMat.uniforms.uAuroraGlow.value = auroraGlow;

    const snap = 2.0;
    const snapX = Math.round(playerPos.x / snap) * snap;
    const snapZ = Math.round(playerPos.z / snap) * snap;
    if (elev > -0.04) {
      this.sunLight.position.set(
        snapX + this.sunDir.x * 130,
        playerPos.y + Math.max(0.18, this.sunDir.y) * 130,
        snapZ + this.sunDir.z * 130,
      );
      this.sunLight.target.position.set(snapX, playerPos.y, snapZ);
      this.sunLight.target.updateMatrixWorld();
      this.sunLight.color.copy(this.sunColor);
    }
    this.moonLight.position.set(-this.sunDir.x * 100, Math.abs(this.sunDir.y) * 60 + 40, -this.sunDir.z * 100);

    this.hemiLight.color.copy(this.skyAmbientColor);
    this.hemiLight.groundColor.copy(this.horizonColor).multiplyScalar(0.35);

    this.fog.color.copy(this.horizonColor);
    this.fog.density = 0.0036 * fogMultiplier;

    return {
      sunDirection: this.sunDir,
      sunElevation: elev,
      horizonColor: this.horizonColor,
      auroraGlow,
    };
  }

  public dispose(): void {
    this.skyMesh.geometry.dispose();
    this.skyMat.dispose();
    this.cloudMesh.geometry.dispose();
    this.cloudMat.dispose();
    this.horizonRidgeMesh.geometry.dispose();
    this.horizonRidgeMat.dispose();
  }
}
