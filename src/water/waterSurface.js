import * as THREE from 'three';
import { WAVE_GLSL_SNIPPET } from './waveSimulation.js';
import { TANK_BACK_Z, TANK_FRONT_Z } from './waterVolume.js';
import { createWaterNormalTexture } from '../utils/textures.js';

/**
 * Creates the photorealistic 3D top water surface:
 * - Three high-detail flowing capillary + directional chop normal octaves
 * - Real Snell refraction sampling the live underwater scene
 * - Physical Schlick Fresnel (IOR 1.333) transitioning from clear refracted view
 *   to high-contrast dark trough / bright sky & GGX sun-glitter reflections
 */
export function createWaterSurface(scene, waveSim, maxAnisotropy = 16) {
  const width = 46;
  const depth = TANK_FRONT_Z - TANK_BACK_Z;
  const centerZ = (TANK_FRONT_Z + TANK_BACK_Z) * 0.5;

  const geo = new THREE.PlaneGeometry(width, depth, 160, 48);
  geo.rotateX(-Math.PI * 0.5);

  const normalMap = createWaterNormalTexture(512, maxAnisotropy);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: true,
    side: THREE.DoubleSide,
    uniforms: {
      ...waveSim.uniforms,
      uNormalMap: { value: normalMap },
      uRefractMap: { value: null },
      uHasRefract: { value: 0.0 },
      uResolution: { value: new THREE.Vector2(1998, 1065) },
      uFrontZ: { value: TANK_FRONT_Z },
      uBackZ: { value: TANK_BACK_Z },
      uMeniscusColor: { value: new THREE.Color('#ecfffe') },
    },
    vertexShader: /* glsl */ `
      ${WAVE_GLSL_SNIPPET}
      varying vec3 vWorldPos;
      varying vec3 vWaveNormal;
      varying float vWaveHeight;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 pos = position;
        pos.z += ${centerZ.toFixed(3)};

        float h = evalWaveHeight(pos.xz);
        pos.y = h;
        vWaveHeight = h - uBaseWaterY;

        float eps = 0.06;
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
      uniform sampler2D uRefractMap;
      uniform float uHasRefract;
      uniform vec2 uResolution;
      uniform vec3 uMeniscusColor;

      varying vec3 vWorldPos;
      varying vec3 vWaveNormal;
      varying float vWaveHeight;
      varying vec2 vUv;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      // High-contrast physical sky & dark trough reflection matching realistic creek/ocean water
      vec3 evalSkyReflection(vec3 R, vec3 sunDir) {
        float up = clamp(R.y, 0.0, 1.0);
        vec3 lowHorizon = vec3(0.14, 0.34, 0.42);
        vec3 midSky = vec3(0.032, 0.095, 0.14);
        vec3 zenith = vec3(0.006, 0.014, 0.022);

        vec3 sky = mix(lowHorizon, midSky, smoothstep(0.0, 0.22, up));
        sky = mix(sky, zenith, smoothstep(0.14, 0.62, up));

        // Crisp sky-cloud reflection bands across wave normals for sharp light/dark facet contrast
        float cloudStreak = 0.5 + 0.5 * sin(R.x * 6.5 + R.z * 3.8) * cos(R.x * 3.2 - R.z * 5.1);
        sky += vec3(0.11, 0.24, 0.29) * cloudStreak * smoothstep(0.02, 0.28, up) * (1.0 - smoothstep(0.24, 0.65, up));

        // Broad sunlit horizon reflection & sharp sun disc glint
        float sunDot = max(dot(R, sunDir), 0.0);
        sky += vec3(0.85, 0.94, 0.96) * pow(sunDot, 16.0) * 0.42;
        sky += vec3(2.4, 2.35, 2.15) * pow(sunDot, 180.0) * 1.5;
        return sky;
      }

      float ggxSpec(vec3 N, vec3 V, vec3 L, float roughness) {
        vec3 H = normalize(L + V);
        float ndh = max(dot(N, H), 0.0);
        float ndv = max(dot(N, V), 0.001);
        float ndl = max(dot(N, L), 0.001);
        float a = roughness * roughness;
        float a2 = a * a;
        float d = ndh * ndh * (a2 - 1.0) + 1.0;
        float D = a2 / (3.14159265 * d * d);
        float k = (roughness + 1.0);
        k = (k * k) * 0.125;
        float G = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));
        return D * G / (4.0 * ndv * ndl);
      }

      void main() {
        // Multi-scale crisp river ripples (tighter spatial frequencies for realistic scale)
        vec2 uvA = vWorldPos.xz * vec2(0.52, 0.85) + vec2(-uTime * 0.068, uTime * 0.016);
        vec2 uvB = vWorldPos.xz * vec2(1.05, 1.48) + vec2(-uTime * 0.095, -uTime * 0.028);
        vec2 uvC = vWorldPos.xz * vec2(2.15, 2.75) + vec2(-uTime * 0.042, uTime * 0.052);

        vec3 nA = texture2D(uNormalMap, uvA).xyz * 2.0 - 1.0;
        vec3 nB = texture2D(uNormalMap, uvB).xyz * 2.0 - 1.0;
        vec3 nC = texture2D(uNormalMap, uvC).xyz * 2.0 - 1.0;

        vec2 rippleSlope = nA.xy * 0.48 + nB.xy * 0.36 + nC.xy * 0.24;
        vec3 N = normalize(vWaveNormal + vec3(rippleSlope.x, 0.0, rippleSlope.y) * 0.86);
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Angled overhead sunlight direction creating sparkling highlights across ripples toward camera
        vec3 L = normalize(vec3(0.18, 0.44, -0.88));
        vec3 R = reflect(-V, N);
        R.y = abs(R.y);

        // Physical Schlick Fresnel (IOR 1.333)
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float F0 = 0.0204;
        float fresnel = F0 + (1.0 - F0) * pow(1.0 - ndv, 4.0);
        fresnel = clamp(fresnel * 0.85 + 0.04, 0.05, 0.92);

        float zFrac = clamp((vWorldPos.z - uBackZ) / max(uFrontZ - uBackZ, 0.01), 0.0, 1.0);
        float backFade = smoothstep(0.0, 0.36, zFrac);

        // Snell refraction sampling live underwater scene
        vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
        vec2 refractOffset = vec2(N.x * 0.036, N.z * 0.022) * (0.4 + 0.6 * zFrac);
        vec2 refractUv = clamp(screenUv + refractOffset, vec2(0.001), vec2(0.999));

        vec3 refractCol = uHasRefract > 0.5
          ? texture2D(uRefractMap, refractUv).rgb
          : vec3(0.02, 0.12, 0.14);

        vec3 depthTint = mix(vec3(0.20, 0.52, 0.58), vec3(0.76, 0.94, 0.95), zFrac * 0.8 + 0.1);
        refractCol *= depthTint;

        // Translucent emerald-aqua subsurface scattering inside backlit wave crests
        float crestMask = clamp(vWaveHeight * 5.8 + 0.22, 0.0, 1.0);
        float sss = pow(clamp(dot(V, -L + N * 0.45), 0.0, 1.0), 3.4) * crestMask;
        refractCol += vec3(0.025, 0.22, 0.20) * sss * backFade;

        // High-contrast sky reflection + crisp pinpoint sun glints across ripple crests
        vec3 reflCol = evalSkyReflection(R, L);
        float glint = ggxSpec(N, V, L, 0.024);
        float glintB = ggxSpec(N, V, normalize(vec3(-0.32, 0.48, -0.82)), 0.030);
        float warmSheen = ggxSpec(N, V, L, 0.13);
        reflCol += vec3(1.6, 1.56, 1.42) * glint * 0.65
                 + vec3(1.1, 1.35, 1.42) * glintB * 0.32
                 + vec3(0.35, 0.68, 0.72) * warmSheen * 0.16;

        vec3 col = mix(refractCol, reflCol, fresnel);

        // Crisp subtle front glass meniscus & steep ripple micro-foam
        float frontProximity = smoothstep(0.96, 1.0, zFrac);
        float foamNoise = 0.5 + 0.5 * sin(vWorldPos.x * 8.2 + uTime * 2.5 + nA.x * 4.5);
        float steepCrest = smoothstep(0.13, 0.30, 1.0 - vWaveNormal.y) * smoothstep(0.42, 0.88, foamNoise);
        float frontFoam = frontProximity * smoothstep(0.38, 0.90, foamNoise) * 0.36;
        float foam = clamp(frontFoam + steepCrest * 0.22 * clamp(uWaveAmp, 0.3, 1.8), 0.0, 0.65);
        col = mix(col, uMeniscusColor, foam);

        float alpha = mix(0.0, 1.0, backFade);
        alpha = max(alpha, frontFoam * 0.85);

        float dither = (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
        col += dither;

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 22;
  scene.add(mesh);

  function setRefractTexture(tex) {
    mat.uniforms.uRefractMap.value = tex;
    mat.uniforms.uHasRefract.value = tex ? 1.0 : 0.0;
  }

  function setResolution(w, h) {
    mat.uniforms.uResolution.value.set(Math.max(w, 1), Math.max(h, 1));
  }

  return {
    mesh,
    normalMap,
    material: mat,
    setRefractTexture,
    setResolution,
  };
}
