import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

const ATMOSPHERIC_POST_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uSunScreenPos: { value: new THREE.Vector2(0.5, 0.5) },
    uSunVisible: { value: 0.0 },
    uSunColor: { value: new THREE.Color('#fff2d6') },
    uGodRaysEnabled: { value: 1.0 },
    uLensFlareEnabled: { value: 1.0 },
    uAnimeMode: { value: 0.0 },
    uUnderwater: { value: 0.0 },
    uUnderwaterDepth: { value: 0.0 },
    uUnderwaterFxEnabled: { value: 1.0 },
    uTime: { value: 0.0 },
    uAspect: { value: 1.77 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uSunScreenPos;
    uniform float uSunVisible;
    uniform vec3 uSunColor;
    uniform float uGodRaysEnabled;
    uniform float uLensFlareEnabled;
    uniform float uAnimeMode;
    uniform float uUnderwater;
    uniform float uUnderwaterDepth;
    uniform float uUnderwaterFxEnabled;
    uniform float uTime;
    uniform float uAspect;
    varying vec2 vUv;

    void main() {
      float uwMix = uUnderwater * uUnderwaterFxEnabled;

      // 0. Underwater Liquid Refraction Wave Distortion
      vec2 sampleUv = vUv;
      if (uwMix > 0.005) {
        float wX = sin(vUv.y * 22.0 + uTime * 3.1) * 0.0042 + sin(vUv.y * 45.0 - uTime * 4.7) * 0.0018;
        float wY = cos(vUv.x * 18.0 + uTime * 2.5) * 0.0032;
        sampleUv = clamp(vUv + vec2(wX, wY) * uwMix, vec2(0.002), vec2(0.998));
      }

      vec4 baseTex = texture2D(tDiffuse, sampleUv);
      vec3 col = baseTex.rgb;

      if (uwMix > 0.005) {
        // Chromatic lens dispersion near screen edges under water
        vec2 radial = sampleUv - vec2(0.5);
        float disp = length(radial) * 0.0065 * uwMix;
        float rC = texture2D(tDiffuse, clamp(sampleUv - radial * disp, vec2(0.002), vec2(0.998))).r;
        float bC = texture2D(tDiffuse, clamp(sampleUv + radial * disp, vec2(0.002), vec2(0.998))).b;
        col.r = mix(col.r, rC, 0.75 * uwMix);
        col.b = mix(col.b, bC, 0.75 * uwMix);

        // Beer-Lambert underwater light absorption (red absorbs fastest -> lush alpine cyan/cobalt)
        float depthAtten = clamp(0.35 + uUnderwaterDepth * 0.14, 0.35, 1.0);
        vec3 uwTint = vec3(0.28, 0.82, 0.92) * (1.0 - depthAtten * 0.25);
        vec3 absorbed = col * uwTint;
        absorbed = mix(absorbed, vec3(0.04, 0.26, 0.36), clamp(0.14 + uUnderwaterDepth * 0.045, 0.14, 0.42));

        // Descending underwater volumetric caustic sun shafts from surface
        float rayAng = sampleUv.x * 14.0 + sampleUv.y * 3.2 - uTime * 0.75;
        float rays1 = pow(0.5 + 0.5 * sin(rayAng + sin(sampleUv.y * 6.0 + uTime)), 3.2);
        float rays2 = pow(0.5 + 0.5 * cos(sampleUv.x * 23.0 - sampleUv.y * 4.5 + uTime * 1.1), 4.0);
        float topMask = smoothstep(0.15, 0.98, sampleUv.y);
        vec3 uwShafts = vec3(0.38, 0.86, 0.96) * (rays1 * 0.13 + rays2 * 0.08) * topMask * max(0.25, uSunVisible * 0.8 + 0.4);
        col = mix(col, absorbed + uwShafts, uwMix);
      }

      if (uSunVisible > 0.01) {
        vec2 delta = (vUv - uSunScreenPos);
        vec2 aspectDelta = vec2(delta.x * uAspect, delta.y);

        // 1. Screen-space Volumetric God Rays (radial light-shaft scattering)
        if (uGodRaysEnabled > 0.5) {
          vec2 rayUv = sampleUv;
          vec2 stepVec = (uSunScreenPos - sampleUv) / 14.0 * 0.72;
          float illuminationDecay = 1.0;
          vec3 rayAccum = vec3(0.0);
          for (int i = 0; i < 14; i++) {
            rayUv += stepVec;
            vec3 s = texture2D(tDiffuse, clamp(rayUv, vec2(0.001), vec2(0.999))).rgb;
            float bright = max(0.0, dot(s, vec3(0.299, 0.587, 0.114)) - 0.66);
            rayAccum += s * bright * illuminationDecay;
            illuminationDecay *= 0.88;
          }
          float centerWeight = exp(-length(aspectDelta) * 1.15);
          col += rayAccum * 0.055 * uSunVisible * (0.45 + 0.55 * centerWeight) * (1.0 - uwMix * 0.65);
        }

        // 2. Optical Anamorphic Lens Flare & Chromatic Aperture Ghosts (suppressed underwater)
        if (uLensFlareEnabled > 0.5 && uwMix < 0.5) {
          float sunDist = length(aspectDelta);
          float halo = exp(-sunDist * 7.5) * 0.24 + exp(-abs(delta.y) * 58.0) * exp(-abs(delta.x) * 3.8) * 0.16;

          vec2 invDir = vec2(0.5) - uSunScreenPos;
          vec2 g1Pos = uSunScreenPos + invDir * 0.65;
          vec2 g2Pos = uSunScreenPos + invDir * 1.35;
          vec2 g3Pos = uSunScreenPos + invDir * 1.85;

          float g1 = smoothstep(0.085, 0.015, length((vUv - g1Pos) * vec2(uAspect, 1.0)));
          float g2 = smoothstep(0.14, 0.02, length((vUv - g2Pos) * vec2(uAspect, 1.0)));
          float g3 = smoothstep(0.055, 0.01, length((vUv - g3Pos) * vec2(uAspect, 1.0)));

          vec3 flareCol = uSunColor * halo
            + vec3(0.35, 0.78, 1.0) * g1 * 0.075
            + vec3(1.0, 0.72, 0.35) * g2 * 0.055
            + vec3(0.65, 0.95, 0.65) * g3 * 0.065;

          col += flareCol * uSunVisible * (1.0 - uwMix);
        }
      }

      // 3. Photorealistic Optical Vignette & Filmic Color Balance (or Anime Palette Boost)
      float vigDist = length((vUv - 0.5) * vec2(1.15, 0.95));
      float vignette = smoothstep(0.95, 0.35, vigDist);
      col *= mix(0.86 - uwMix * 0.14, 1.0, vignette);

      if (uAnimeMode > 0.5) {
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(vec3(luma), col, 1.18);
      } else {
        // Subtle photoreal S-curve contrast polish without blowing highlights
        col = mix(col, smoothstep(0.0, 1.0, col), 0.14);
      }

      gl_FragColor = vec4(col, baseTex.a);
    }
  `,
};

export interface PostProcessConfig {
  ssaoEnabled: boolean;
  bloomEnabled: boolean;
  godRaysEnabled: boolean;
  lensFlareEnabled: boolean;
  underwaterFxEnabled: boolean;
  animeMode: boolean;
}

const _projVec = new THREE.Vector3();
const _camDir = new THREE.Vector3();

export class PostProcessPipeline {
  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;
  private composer: EffectComposer | null = null;
  private ssaoPass: SSAOPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private atmosphericPass: ShaderPass | null = null;
  private outputPass: OutputPass | null = null;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    isSoftwareGl: boolean,
  ) {
    this.renderer = renderer;
    this.isSoftwareGl = isSoftwareGl;

    if (isSoftwareGl) {
      // Strictly skip heavy multi-pass EffectComposer on software WebGL per Three.js runtime guard
      return;
    }

    const composer = new EffectComposer(renderer);
    composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    composer.setSize(width, height);

    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    // SSAO Pass (Ambient Occlusion in crevices, cabins, and pine undergrowth)
    const ssaoPass = new SSAOPass(scene, camera, width, height);
    ssaoPass.kernelRadius = 6.5;
    ssaoPass.minDistance = 0.002;
    ssaoPass.maxDistance = 0.14;
    ssaoPass.output = SSAOPass.OUTPUT.Default;
    composer.addPass(ssaoPass);

    // Neo Bloom Pass (Aurora, lanterns, beacons, wildfire & sun specular bloom)
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.34, // strength
      0.55, // radius
      0.84, // threshold
    );
    composer.addPass(bloomPass);

    // Custom God Rays + Optical Lens Flare + Underwater Shader + Anime Grade Pass
    const atmosphericPass = new ShaderPass(ATMOSPHERIC_POST_SHADER);
    atmosphericPass.uniforms.uAspect.value = width / Math.max(1, height);
    composer.addPass(atmosphericPass);

    // Tone Mapping & sRGB Output Pass
    const outputPass = new OutputPass();
    composer.addPass(outputPass);

    this.composer = composer;
    this.ssaoPass = ssaoPass;
    this.bloomPass = bloomPass;
    this.atmosphericPass = atmosphericPass;
    this.outputPass = outputPass;
  }

  public setConfig(config: PostProcessConfig): void {
    if (!this.composer || !this.ssaoPass || !this.bloomPass || !this.atmosphericPass) return;
    this.ssaoPass.enabled = config.ssaoEnabled;
    this.bloomPass.enabled = config.bloomEnabled;
    this.bloomPass.strength = config.animeMode ? 0.42 : 0.34;
    this.atmosphericPass.uniforms.uGodRaysEnabled.value = config.godRaysEnabled ? 1.0 : 0.0;
    this.atmosphericPass.uniforms.uLensFlareEnabled.value = config.lensFlareEnabled ? 1.0 : 0.0;
    this.atmosphericPass.uniforms.uUnderwaterFxEnabled.value = config.underwaterFxEnabled ? 1.0 : 0.0;
    this.atmosphericPass.uniforms.uAnimeMode.value = config.animeMode ? 1.0 : 0.0;
  }

  public updateSunScreen(
    camera: THREE.PerspectiveCamera,
    sunDir: THREE.Vector3,
    sunElevation: number,
    sunColor: THREE.Color,
    weatherDampening: number,
    elapsed = 0,
    underwaterMix = 0,
    underwaterDepth = 0,
  ): void {
    if (!this.atmosphericPass) return;
    camera.getWorldDirection(_camDir);
    const dot = _camDir.dot(sunDir);

    _projVec.copy(camera.position).addScaledVector(sunDir, 400).project(camera);
    const sx = _projVec.x * 0.5 + 0.5;
    const sy = _projVec.y * 0.5 + 0.5;

    this.atmosphericPass.uniforms.uSunScreenPos.value.set(sx, sy);
    this.atmosphericPass.uniforms.uSunColor.value.copy(sunColor);

    const elevVis = THREE.MathUtils.smoothstep(sunElevation, -0.02, 0.16);
    const frontVis = THREE.MathUtils.smoothstep(dot, 0.15, 0.72);
    this.atmosphericPass.uniforms.uSunVisible.value = elevVis * frontVis * weatherDampening;
    this.atmosphericPass.uniforms.uTime.value = elapsed;
    this.atmosphericPass.uniforms.uUnderwater.value = underwaterMix;
    this.atmosphericPass.uniforms.uUnderwaterDepth.value = underwaterDepth;
  }

  public resize(width: number, height: number): void {
    if (!this.composer || !this.atmosphericPass) return;
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.composer.setSize(width, height);
    this.atmosphericPass.uniforms.uAspect.value = width / Math.max(1, height);
  }

  public render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    if (this.isSoftwareGl || !this.composer) {
      this.renderer.render(scene, camera);
    } else {
      this.composer.render();
    }
  }

  public dispose(): void {
    this.ssaoPass?.dispose();
    this.bloomPass?.dispose();
    this.outputPass?.dispose();
    this.composer?.dispose();
  }
}
