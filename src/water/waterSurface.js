import * as THREE from 'three';
import { WAVE_GLSL_SNIPPET } from './waveSimulation.js';
import { TANK_BACK_Z, TANK_FRONT_Z } from './waterVolume.js';
import { createWaterNormalTexture } from '../utils/textures.js';

/**
 * Creates the 3D animated water surface mesh stretching from the front cross-section
 * glass line to the back wall, with layered waves, scrolling dual-octave normal maps,
 * bright Fresnel rim lighting, and a soft foam edge.
 */
export function createWaterSurface(scene, waveSim, maxAnisotropy = 16) {
  const width = 34;
  const depth = TANK_FRONT_Z - TANK_BACK_Z;
  const centerZ = (TANK_FRONT_Z + TANK_BACK_Z) * 0.5;

  const geo = new THREE.PlaneGeometry(width, depth, 144, 42);
  geo.rotateX(-Math.PI * 0.5);

  const normalMap = createWaterNormalTexture(512, maxAnisotropy);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      ...waveSim.uniforms,
      uNormalMap: { value: normalMap },
      uFrontZ: { value: TANK_FRONT_Z },
      uBackZ: { value: TANK_BACK_Z },
      uDeepSurfaceColor: { value: new THREE.Color('#0c4f57') },
      uShallowSurfaceColor: { value: new THREE.Color('#22a6a6') },
      uRimColor: { value: new THREE.Color('#99f6ea') },
      uFoamColor: { value: new THREE.Color('#ecfffd') },
      uSkyReflectColor: { value: new THREE.Color('#13242c') },
    },
    vertexShader: /* glsl */ `
      ${WAVE_GLSL_SNIPPET}
      varying vec3 vWorldPos;
      varying vec3 vWaveNormal;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 pos = position;
        // Shift Z into [TANK_BACK_Z, TANK_FRONT_Z]
        pos.z += ${centerZ.toFixed(3)};

        float h = evalWaveHeight(pos.xz);
        pos.y = h;

        // Analytical/central-difference surface normal from wave simulation
        float eps = 0.08;
        float hx = evalWaveHeight(pos.xz + vec2(eps, 0.0)) - evalWaveHeight(pos.xz - vec2(eps, 0.0));
        float hz = evalWaveHeight(pos.xz + vec2(0.0, eps)) - evalWaveHeight(pos.xz - vec2(0.0, eps));
        vWaveNormal = normalize(vec3(-hx / (2.0 * eps), 1.0, -hz / (2.0 * eps)));

        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uWaveAmp;
      uniform float uFrontZ;
      uniform float uBackZ;
      uniform sampler2D uNormalMap;
      uniform vec3 uDeepSurfaceColor;
      uniform vec3 uShallowSurfaceColor;
      uniform vec3 uRimColor;
      uniform vec3 uFoamColor;
      uniform vec3 uSkyReflectColor;

      varying vec3 vWorldPos;
      varying vec3 vWaveNormal;
      varying vec2 vUv;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        // Two scrolling normal-map layers for lively surface micro-ripples
        vec2 uvA = vWorldPos.xz * vec2(0.26, 0.34) + vec2(uTime * 0.048, uTime * 0.022);
        vec2 uvB = vWorldPos.xz * vec2(0.47, 0.56) - vec2(uTime * 0.036, -uTime * 0.041);
        vec3 nA = texture2D(uNormalMap, uvA).xyz * 2.0 - 1.0;
        vec3 nB = texture2D(uNormalMap, uvB).xyz * 2.0 - 1.0;

        vec3 microNormal = normalize(vec3((nA.x + nB.x) * 0.44, 1.0, (nA.y + nB.y) * 0.44));
        vec3 N = normalize(vWaveNormal + vec3(microNormal.x, 0.0, microNormal.z) * 0.56);
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Fresnel grazing highlight
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 3.6);

        // Specular glints from overhead directional key light
        vec3 L = normalize(vec3(0.22, 0.85, 0.46));
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 140.0);
        float softSpec = pow(max(dot(N, H), 0.0), 22.0);

        // Darken far rear edge so the back of the surface blends naturally into #0b0c0e darkness
        float zFrac = clamp((vWorldPos.z - uBackZ) / max(uFrontZ - uBackZ, 0.01), 0.0, 1.0);
        float backFade = smoothstep(0.0, 0.42, zFrac);

        vec3 baseWater = mix(vec3(0.018, 0.075, 0.095), uShallowSurfaceColor, zFrac * 0.65 + 0.1);
        // Subsurface teal-aqua scatter on wave slopes facing the camera
        float sss = pow(clamp(1.0 - N.y, 0.0, 1.0), 0.8) * 0.5 + max(N.z, 0.0) * 0.35;
        vec3 col = mix(baseWater, uSkyReflectColor, fresnel * 0.45);
        col += vec3(0.05, 0.28, 0.29) * sss * backFade;

        // Bright white-cyan Fresnel rim concentrated toward front/mid surface
        float frontProximity = smoothstep(0.74, 1.0, zFrac);
        col += uRimColor * (fresnel * 0.65 * backFade + softSpec * 0.32 * backFade + frontProximity * 0.46);
        col += vec3(0.92, 1.0, 1.0) * spec * 1.6 * backFade;

        // Soft organic foam line along front edge and wave crests
        float foamNoise = 0.5 + 0.5 * sin(vWorldPos.x * 5.8 + uTime * 2.4 + nA.x * 3.6);
        float crest = smoothstep(0.045, 0.16, (1.0 - vWaveNormal.y) * 26.0);
        float frontFoam = smoothstep(0.948, 1.0, zFrac) * smoothstep(0.28, 0.84, foamNoise);
        float foam = clamp(frontFoam * 0.78 + crest * foamNoise * 0.28 * clamp(uWaveAmp, 0.4, 1.8) * backFade, 0.0, 1.0);
        col = mix(col, uFoamColor, foam);

        float alpha = mix(0.32, 0.84, backFade * (0.45 + fresnel * 0.4 + frontProximity * 0.25));
        alpha = max(alpha, foam * 0.9);

        float dither = (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
        col += dither;

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 22;
  scene.add(mesh);

  return {
    mesh,
    normalMap,
    material: mat,
  };
}
