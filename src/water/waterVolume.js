import * as THREE from 'three';
import { WAVE_GLSL_SNIPPET } from './waveSimulation.js';

export const TANK_FRONT_Z = 2.4;
export const TANK_BACK_Z = -4.2;

/**
 * Creates the photorealistic water volume:
 * - backMesh: deep ocean-teal depth wall behind the tank
 * - frontMesh: cross-section curtain with crisp optical waterline refraction near the
 *   meniscus, physical depth absorption over native MSAA submerged geometry, and
 *   sharp wave-crest rim highlights.
 */
export function createWaterVolume(scene, waveSim, framing) {
  const group = new THREE.Group();
  group.name = 'water-volume';

  const spanWidth = 46;
  const maxWaterHeight = 16.0;

  // 1. Back depth backdrop (deep oceanic blue-teal depth gradient)
  const backGeo = new THREE.PlaneGeometry(spanWidth, maxWaterHeight, 128, 1);
  const backMat = new THREE.ShaderMaterial({
    transparent: false,
    depthWrite: true,
    toneMapped: true,
    uniforms: {
      ...waveSim.uniforms,
      uFloorY: { value: framing.floorY },
      uSurfaceColor: { value: new THREE.Color('#0c4f5a') },
      uMidColor: { value: new THREE.Color('#052c36') },
      uDeepColor: { value: new THREE.Color('#011016') },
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

        vec3 col = mix(uSurfaceColor, uMidColor, smoothstep(0.0, 0.45, depthFrac));
        col = mix(col, uDeepColor, smoothstep(0.38, 1.0, depthFrac));

        float centerLight = exp(-pow(vWorldXZ.x * 0.15, 2.0)) * (1.0 - depthFrac * 0.88);
        col += vec3(0.015, 0.075, 0.088) * centerLight;

        float shimmer = sin(vWorldXZ.x * 0.95 + uTime * 0.75) * cos(vWorldY * 1.1 - uTime * 0.5);
        col += vec3(0.005, 0.016, 0.020) * shimmer * (1.0 - depthFrac);

        float dither = (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
        col += dither;

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const backMesh = new THREE.Mesh(backGeo, backMat);
  backMesh.renderOrder = -20;
  group.add(backMesh);

  // 2. Front cross-section curtain (clean Beer-Lambert translucent depth tint over native 4x MSAA scene,
  // with crisp Snell waterline refraction ONLY in the top ~0.12m meniscus wave band)
  const frontGeo = new THREE.PlaneGeometry(spanWidth, maxWaterHeight, 180, 1);
  const frontMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: true,
    uniforms: {
      ...waveSim.uniforms,
      uFloorY: { value: framing.floorY },
      uFrontZ: { value: TANK_FRONT_Z },
      uRefractMap: { value: null },
      uHasRefract: { value: 0.0 },
      uResolution: { value: new THREE.Vector2(1998, 1065) },
      uTintTop: { value: new THREE.Color('#0e6b74') },
      uTintDeep: { value: new THREE.Color('#021a22') },
      uRimColor: { value: new THREE.Color('#bff7f2') },
      uMeniscusColor: { value: new THREE.Color('#f0ffff') },
    },
    vertexShader: /* glsl */ `
      ${WAVE_GLSL_SNIPPET}
      uniform float uFloorY;
      uniform float uFrontZ;
      varying float vWorldY;
      varying float vWaveY;
      varying float vSlopeX;
      varying vec2 vWorldXZ;

      void main() {
        float x = position.x;
        float waveY = evalWaveHeight(vec2(x, uFrontZ));
        float eps = 0.06;
        float hR = evalWaveHeight(vec2(x + eps, uFrontZ));
        float hL = evalWaveHeight(vec2(x - eps, uFrontZ));
        vSlopeX = (hR - hL) / (2.0 * eps);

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
      uniform sampler2D uRefractMap;
      uniform float uHasRefract;
      uniform vec2 uResolution;
      uniform vec3 uTintTop;
      uniform vec3 uTintDeep;
      uniform vec3 uRimColor;
      uniform vec3 uMeniscusColor;

      varying float vWorldY;
      varying float vWaveY;
      varying float vSlopeX;
      varying vec2 vWorldXZ;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        float distBelow = max(vWaveY - vWorldY, 0.0);
        float depthFrac = clamp(distBelow / max(vWaveY - uFloorY, 0.5), 0.0, 1.0);

        // Crystal clear near surface, gradually deepening into marine teal below (preserves MSAA text!)
        vec3 depthTint = mix(uTintTop, uTintDeep, smoothstep(0.05, 0.92, depthFrac));
        float veilAlpha = mix(0.025, 0.19, pow(depthFrac, 0.92));

        // Optical wave meniscus refraction confined strictly to the thin top waterline (0..0.10m)
        float meniscusMask = exp(-distBelow * 22.0);
        vec3 baseCol = depthTint;
        float outAlpha = veilAlpha;

        if (uHasRefract > 0.5 && meniscusMask > 0.05) {
          vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
          float waveBend = sin(vWorldXZ.x * 5.6 + uTime * 2.4) * 0.0022 + vSlopeX * 0.010;
          vec2 refractUv = clamp(screenUv + vec2(waveBend * meniscusMask, -meniscusMask * 0.0032), vec2(0.001), vec2(0.999));
          vec3 refracted = texture2D(uRefractMap, refractUv).rgb * vec3(0.84, 0.96, 0.96);
          baseCol = mix(baseCol, refracted, meniscusMask * 0.55);
          outAlpha = mix(outAlpha, 0.82, meniscusMask * 0.55);
        }

        // Crisp organic meniscus highlight & wave slope glints
        float microRipple = 0.55 + 0.45 * sin(vWorldXZ.x * 6.8 + uTime * 2.5) * cos(vWorldXZ.x * 13.5 - uTime * 1.9);
        float meniscusLine = exp(-distBelow * 125.0) * (0.72 + 0.28 * microRipple);
        float subEdge = exp(-distBelow * 32.0);
        float slopeSparkle = pow(clamp(abs(vSlopeX) * 2.4, 0.0, 1.0), 1.8) * subEdge;

        float centerSpan = exp(-pow(vWorldXZ.x * 0.24, 2.0));
        float caustBand = pow(0.5 + 0.5 * sin(vWorldXZ.x * 7.2 + uTime * 2.7), 2.8)
                        * exp(-distBelow * 11.0) * centerSpan * 0.07;

        baseCol += vec3(0.45, 0.90, 0.92) * (subEdge * 0.10 + slopeSparkle * 0.20 + caustBand);
        baseCol = mix(baseCol, uRimColor, clamp(subEdge * 0.36, 0.0, 1.0));
        baseCol = mix(baseCol, uMeniscusColor, clamp(meniscusLine * 0.88, 0.0, 1.0));
        outAlpha = max(outAlpha, meniscusLine * 0.85 + subEdge * 0.18);

        float dither = (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
        baseCol += dither;

        gl_FragColor = vec4(baseCol, clamp(outAlpha, 0.0, 0.96));
        #include <tonemapping_fragment>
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

  function setRefractTexture(tex) {
    frontMat.uniforms.uRefractMap.value = tex;
    frontMat.uniforms.uHasRefract.value = tex ? 1.0 : 0.0;
  }

  function setResolution(w, h) {
    frontMat.uniforms.uResolution.value.set(Math.max(w, 1), Math.max(h, 1));
  }

  return {
    group,
    backMesh,
    frontMesh,
    setFloorY,
    setRefractTexture,
    setResolution,
  };
}
