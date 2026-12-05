import * as THREE from 'three';

function createFrostNormalTexture(size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);

  let s = 1337;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };

  for (let i = 0; i < size * size; i++) {
    const nx = (rand() - 0.5) * 0.14;
    const ny = (rand() - 0.5) * 0.14;
    const idx = i * 4;
    img.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
    img.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
    img.data[idx + 2] = 255;
    img.data[idx + 3] = 255;
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

let cachedFrostNormal = null;

/**
 * Creates pale icy cyan-white frosted physical glass material with bright rim
 * highlights, subtle inner glow, visible background refraction, and optional
 * underwater caustic shimmer across the submerged front faces.
 */
export function createFrostedGlassMaterial(options = {}) {
  if (!cachedFrostNormal) {
    cachedFrostNormal = createFrostNormalTexture(128);
  }

  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(options.color ?? '#def9fc'),
    emissive: new THREE.Color(options.emissive ?? '#7ee5ee'),
    emissiveIntensity: options.emissiveIntensity ?? 0.13,
    attenuationColor: new THREE.Color(options.attenuationColor ?? '#9ef4f6'),
    attenuationDistance: options.attenuationDistance ?? 2.6,
    transmission: options.transmission ?? 0.68,
    thickness: options.thickness ?? 1.15,
    ior: options.ior ?? 1.45,
    roughness: options.roughness ?? 0.12,
    metalness: 0.0,
    clearcoat: options.clearcoat ?? 1.0,
    clearcoatRoughness: 0.04,
    iridescence: 0.14,
    iridescenceIOR: 1.3,
    sheen: options.sheen ?? 0.48,
    sheenRoughness: 0.25,
    sheenColor: new THREE.Color('#eefcff'),
    specularIntensity: 1.0,
    specularColor: new THREE.Color('#ffffff'),
    envMapIntensity: options.envMapIntensity ?? 2.1,
    normalMap: options.disableFrostNormal ? null : cachedFrostNormal,
    normalScale: new THREE.Vector2(0.025, 0.025),
    transparent: false,
  });

  // Inject subtle animated caustic light bands over the submerged portion of the glass
  if (options.waveSim) {
    const waveSim = options.waveSim;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = waveSim.uniforms.uTime;
      shader.uniforms.uBaseWaterY = waveSim.uniforms.uBaseWaterY;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vGlassWorldPos;`
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>\nvGlassWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;
           uniform float uBaseWaterY;
           varying vec3 vGlassWorldPos;`
        )
        .replace(
          '#include <tonemapping_fragment>',
          `
          float submergedMask = smoothstep(uBaseWaterY + 0.15, uBaseWaterY - 0.55, vGlassWorldPos.y);
          float cWaveA = sin(vGlassWorldPos.x * 3.8 + vGlassWorldPos.y * 4.4 + uTime * 1.9);
          float cWaveB = cos(vGlassWorldPos.x * 5.2 - vGlassWorldPos.y * 3.1 - uTime * 1.4);
          float causticBand = pow(clamp(0.5 + 0.5 * (cWaveA * 0.6 + cWaveB * 0.4), 0.0, 1.0), 3.0);
          gl_FragColor.rgb += vec3(0.18, 0.42, 0.44) * causticBand * submergedMask;
          #include <tonemapping_fragment>
          `
        );
    };
    mat.customProgramCacheKey = () => 'icy-glass-caustic-v1';
  }

  return mat;
}
