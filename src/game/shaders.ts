import * as THREE from 'three';

export interface AnimeStyleController {
  uniform: { value: number };
  setAnimeMode: (enabled: boolean) => void;
}

export function createAnimeStyleController(): AnimeStyleController {
  const uniform = { value: 0 };
  return {
    uniform,
    setAnimeMode: (enabled: boolean) => {
      uniform.value = enabled ? 1.0 : 0.0;
    },
  };
}

/**
 * Attaches live Realistic PBR <-> Anime Cel-Shading + Rim Lighting toggle to any MeshStandardMaterial.
 * Also supports optional vertex wind sway so foliage keeps wind animation alongside anime cel shading.
 */
export function attachPbrAndAnimeShader(
  mat: THREE.MeshStandardMaterial,
  animeUniform: { value: number },
  windAmplitude = 0,
): void {
  mat.customProgramCacheKey = () =>
    windAmplitude > 0 ? `pbr_anime_wind_${windAmplitude.toFixed(2)}` : 'pbr_anime_std';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAnimeMode = animeUniform;
    shader.uniforms.uWindTime = { value: 0 };
    mat.userData.windShader = shader;

    if (windAmplitude > 0) {
      shader.vertexShader =
        'uniform float uWindTime;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          float swayMask = clamp((position.y - 1.2) * 0.18, 0.0, 1.0);
          transformed.x += sin(uWindTime * 1.6 + position.y * 0.7) * ${windAmplitude.toFixed(3)} * swayMask;
          transformed.z += cos(uWindTime * 1.3 + position.x * 0.9) * ${(windAmplitude * 0.65).toFixed(3)} * swayMask;
          `,
        );
    }

    shader.fragmentShader =
      'uniform float uAnimeMode;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        if (uAnimeMode > 0.5) {
          float lum = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
          // Stepped 3-band anime cel ramp blended with PBR lighting
          float celStep = lum < 0.16 ? 0.14 : (lum < 0.44 ? 0.42 : (lum < 0.78 ? 0.82 : 1.08));
          vec3 celTint = outgoingLight * (celStep / max(lum, 0.045));
          // Crisp Fresnel rim light for anime edge readability
          float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.2);
          celTint += vec3(0.20, 0.24, 0.30) * rim * (0.35 + lum);
          // Boost colorful vibrance
          float avg = (celTint.r + celTint.g + celTint.b) / 3.0;
          celTint = mix(vec3(avg), celTint, 1.24);
          outgoingLight = mix(outgoingLight, celTint, 0.86);
        }
        #include <opaque_fragment>
        `,
      );
  };
}

/**
 * Volumetric God-Ray / Flashlight Light Beam ShaderMaterial (soft Fresnel edge + distance falloff)
 */
export function createVolumetricConeMaterial(
  colorHex: string,
  baseOpacity = 0.14,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: baseOpacity },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec3 viewDir = normalize(vViewPos);
        float edge = pow(abs(dot(normalize(vNormalView), viewDir)), 1.55);
        float axial = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.05, 1.0 - vUv.y);
        float shimmer = 0.88 + 0.12 * sin(vUv.x * 18.0 + uTime * 2.2);
        float alpha = uOpacity * edge * axial * shimmer;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}
