import * as THREE from 'three';
import { WAVE_GLSL_SNIPPET } from './waveSimulation.js';

export const TANK_FRONT_Z = 2.4;
export const TANK_BACK_Z = -4.2;

/**
 * Creates the translucent teal water volume (both back depth wall and front
 * cross-section glass-tank curtain) with smooth depth-fog falloff and zero banding.
 */
export function createWaterVolume(scene, waveSim, framing) {
  const group = new THREE.Group();
  group.name = 'water-volume';

  const spanWidth = 34;
  const maxFloorDepth = 15.0;
  const maxWaterHeight = 16.0;

  // 1. Back depth backdrop (opaque so Three.js physical transmission refracts the real water gradient)
  const backGeo = new THREE.PlaneGeometry(spanWidth, maxWaterHeight, 128, 1);
  // Shift pivot so vUv.y = 0 at bottom (-maxFloorDepth) and vUv.y = 1 at top (driven by wave height)
  const backMat = new THREE.ShaderMaterial({
    transparent: false,
    depthWrite: true,
    uniforms: {
      ...waveSim.uniforms,
      uFloorY: { value: framing.floorY },
      uSurfaceColor: { value: new THREE.Color('#137073') },
      uMidColor: { value: new THREE.Color('#083c44') },
      uDeepColor: { value: new THREE.Color('#03171e') },
      uBackZ: { value: TANK_BACK_Z },
    },
    vertexShader: /* glsl */ `
      ${WAVE_GLSL_SNIPPET}
      uniform float uFloorY;
      uniform float uBackZ;
      varying float vWorldY;
      varying float vWaveY;
      varying vec2 vWorldXZ;

      void main() {
        float x = position.x;
        float waveY = evalWaveHeight(vec2(x, uBackZ));
        float y = mix(uFloorY - 2.5, waveY, uv.y);
        vWorldY = y;
        vWaveY = waveY;
        vWorldXZ = vec2(x, uBackZ);

        vec4 worldPos = modelMatrix * vec4(x, y, uBackZ, 1.0);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFloorY;
      uniform float uTime;
      uniform vec3 uSurfaceColor;
      uniform vec3 uMidColor;
      uniform vec3 uDeepColor;
      varying float vWorldY;
      varying float vWaveY;
      varying vec2 vWorldXZ;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        float depthFrac = clamp((vWaveY - vWorldY) / max(vWaveY - uFloorY, 0.5), 0.0, 1.0);

        vec3 col = mix(uSurfaceColor, uMidColor, smoothstep(0.0, 0.48, depthFrac));
        col = mix(col, uDeepColor, smoothstep(0.42, 1.0, depthFrac));

        // Subtle overhead sunlit scattering cone
        float centerLight = exp(-pow(vWorldXZ.x * 0.14, 2.0)) * (1.0 - depthFrac * 0.85);
        col += vec3(0.03, 0.13, 0.14) * centerLight;

        // Soft underwater volumetric shimmer
        float shimmer = sin(vWorldXZ.x * 0.85 + uTime * 0.7) * cos(vWorldY * 0.9 - uTime * 0.45);
        col += vec3(0.008, 0.024, 0.026) * shimmer * (1.0 - depthFrac);

        // Triangular dithering to prevent any 8-bit gradient banding
        float dither = (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
        col += dither;

        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });

  const backMesh = new THREE.Mesh(backGeo, backMat);
  backMesh.renderOrder = -20;
  group.add(backMesh);

  // 2. Front cross-section curtain (in front of submerged objects, giving authentic underwater absorption + bright rim edge)
  const frontGeo = new THREE.PlaneGeometry(spanWidth, maxWaterHeight, 180, 1);
  const frontMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      ...waveSim.uniforms,
      uFloorY: { value: framing.floorY },
      uFrontZ: { value: TANK_FRONT_Z },
      uTintTop: { value: new THREE.Color('#1a989b') },
      uTintDeep: { value: new THREE.Color('#04242c') },
      uRimColor: { value: new THREE.Color('#a7f3eb') },
      uFoamColor: { value: new THREE.Color('#e6fffd') },
    },
    vertexShader: /* glsl */ `
      ${WAVE_GLSL_SNIPPET}
      uniform float uFloorY;
      uniform float uFrontZ;
      varying float vWorldY;
      varying float vWaveY;
      varying vec2 vWorldXZ;

      void main() {
        float x = position.x;
        float waveY = evalWaveHeight(vec2(x, uFrontZ));
        float y = mix(uFloorY - 2.5, waveY, uv.y);
        vWorldY = y;
        vWaveY = waveY;
        vWorldXZ = vec2(x, uFrontZ);

        vec4 worldPos = modelMatrix * vec4(x, y, uFrontZ, 1.0);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFloorY;
      uniform float uTime;
      uniform float uWaveAmp;
      uniform vec3 uTintTop;
      uniform vec3 uTintDeep;
      uniform vec3 uRimColor;
      uniform vec3 uFoamColor;
      varying float vWorldY;
      varying float vWaveY;
      varying vec2 vWorldXZ;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        float distBelow = max(vWaveY - vWorldY, 0.0);
        float depthFrac = clamp(distBelow / max(vWaveY - uFloorY, 0.5), 0.0, 1.0);

        // Depth-based teal absorption over submerged scene elements
        vec3 tint = mix(uTintTop, uTintDeep, smoothstep(0.04, 0.9, depthFrac));
        float alpha = mix(0.11, 0.36, pow(depthFrac, 0.85));

        // Delicate, organic meniscus + bright white-cyan rim + thin foam along front waterline
        float foamNoise = 0.55 + 0.45 * sin(vWorldXZ.x * 4.3 + uTime * 2.2) * cos(vWorldXZ.x * 9.1 - uTime * 1.6);
        float crispLine = exp(-distBelow * 74.0) * (0.68 + 0.32 * foamNoise);
        float subRim = exp(-distBelow * 16.5);
        float underGlow = exp(-distBelow * 4.5);

        // Subtle refracted hero-text shimmer just beneath the surface waves in the center span
        float centerSpan = exp(-pow(vWorldXZ.x * 0.24, 2.0));
        float heroRefract = pow(0.5 + 0.5 * sin(vWorldXZ.x * 6.8 + uTime * 2.8), 2.5)
                          * exp(-distBelow * 5.8) * centerSpan * 0.14;

        // Subtle subsurface vertical scatter streaks near top edge
        float streak = (0.5 + 0.5 * sin(vWorldXZ.x * 2.6 + uTime * 1.2)) * exp(-distBelow * 2.1);

        vec3 col = tint + vec3(0.025, 0.10, 0.105) * streak + vec3(0.65, 0.96, 0.98) * heroRefract;
        col = mix(col, uRimColor, clamp(subRim * 0.62 + underGlow * 0.18, 0.0, 1.0));
        col = mix(col, uFoamColor, clamp(crispLine * 0.92, 0.0, 1.0));
        alpha = max(alpha, crispLine * 0.92 + subRim * 0.34 + heroRefract * 0.6);

        float dither = (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
        col += dither;

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
        #include <colorspace_fragment>
      }
    `,
  });

  const frontMesh = new THREE.Mesh(frontGeo, frontMat);
  frontMesh.renderOrder = 25;
  group.add(frontMesh);

  scene.add(group);

  function setFloorY(floorY) {
    backMat.uniforms.uFloorY.value = floorY;
    frontMat.uniforms.uFloorY.value = floorY;
  }

  return {
    group,
    backMesh,
    frontMesh,
    setFloorY,
  };
}
