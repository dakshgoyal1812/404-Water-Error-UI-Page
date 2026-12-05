import * as THREE from 'three';

/**
 * Generates a seamless 512x512 crisp ice-crystal micro-facet normal map so any
 * frosted look comes from fine surface micro-facets rather than blurry mipmaps.
 */
function createFrostNormalTexture(size = 512, maxAnisotropy = 16) {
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

  const heights = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    // High-frequency crisp frost sparkle + fine cellular ripple
    const x = i % size;
    const y = (i / size) | 0;
    const cell = Math.sin(x * 0.24) * Math.cos(y * 0.24) * 0.25;
    heights[i] = (rand() - 0.5) * 0.85 + cell;
  }

  const strength = 0.34;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const inv = 1 / Math.hypot(-dx, -dy, 1.0);
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round((1.0 * inv * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.repeat.set(4.5, 4.5);
  tex.needsUpdate = true;
  return tex;
}

let cachedFrostNormal = null;

/**
 * Creates a crisp icy cyan-white glass material without expensive blurry
 * transmission render passes: uses bright environment reflections, strong
 * Fresnel bevel highlights, thickness-based cyan tint, fine frost normal micro-grain,
 * subtle darker contact silhouette edge, clearcoat, and submerged caustic bands.
 */
export function createFrostedGlassMaterial(options = {}) {
  const maxAniso = options.maxAnisotropy ?? 16;
  if (!cachedFrostNormal) {
    cachedFrostNormal = createFrostNormalTexture(512, maxAniso);
  }

  const baseOpacity = options.opacity ?? 0.66;
  const edgeTint = options.edgeTint ?? '#0a333f';
  const rimTint = options.rimTint ?? '#f5feff';
  const innerTint = options.innerTint ?? '#7be2eb';

  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(options.color ?? '#d8f6fb'),
    emissive: new THREE.Color(options.emissive ?? '#39b8c7'),
    emissiveIntensity: options.emissiveIntensity ?? 0.04,
    transmission: 0.0,
    roughness: options.roughness ?? 0.065,
    metalness: 0.0,
    ior: options.ior ?? 1.48,
    reflectivity: 0.98,
    clearcoat: options.clearcoat ?? 1.0,
    clearcoatRoughness: 0.02,
    iridescence: 0.0,
    sheen: 0.0,
    specularIntensity: 1.0,
    specularColor: new THREE.Color('#ffffff'),
    envMapIntensity: options.envMapIntensity ?? 2.65,
    normalMap: options.disableFrostNormal ? null : cachedFrostNormal,
    normalScale: new THREE.Vector2(0.062, 0.062),
    transparent: true,
    opacity: baseOpacity,
    depthWrite: true,
    flatShading: false,
  });

  const waveSim = options.waveSim ?? null;
  const isDigitStyle = options.digitEdgeStyle !== false;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waveSim ? waveSim.uniforms.uTime : { value: 0 };
    shader.uniforms.uBaseWaterY = waveSim ? waveSim.uniforms.uBaseWaterY : { value: 0 };
    shader.uniforms.uEdgeTint = { value: new THREE.Color(edgeTint) };
    shader.uniforms.uRimTint = { value: new THREE.Color(rimTint) };
    shader.uniforms.uInnerTint = { value: new THREE.Color(innerTint) };
    shader.uniforms.uHasCaustics = { value: waveSim ? 1.0 : 0.0 };
    shader.uniforms.uDigitEdge = { value: isDigitStyle ? 1.0 : 0.0 };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vGlassWorldPos;
         varying vec3 vGlassLocalPos;`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vGlassLocalPos = position;
         vGlassWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         uniform float uBaseWaterY;
         uniform vec3 uEdgeTint;
         uniform vec3 uRimTint;
         uniform vec3 uInnerTint;
         uniform float uHasCaustics;
         uniform float uDigitEdge;
         varying vec3 vGlassWorldPos;
         varying vec3 vGlassLocalPos;`
      )
      .replace(
        '#include <tonemapping_fragment>',
        `
         vec3 glassN = normalize(vNormal);
         vec3 glassV = normalize(vViewPosition);
         float ndv = clamp(abs(dot(glassN, glassV)), 0.0, 1.0);

         // Thickness-inspired icy cyan gradient (richer near lower body & beveled sides)
         float depthBand = clamp((uBaseWaterY + 0.45 - vGlassWorldPos.y) * 0.42, 0.0, 1.0);
         float bevelBand = smoothstep(0.92, 0.34, ndv);
         gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.84 + uInnerTint * 0.24, bevelBand * 0.42 + depthBand * 0.26);

         if (uDigitEdge > 0.5) {
           // Bright crisp Fresnel specular ridge along rounded bevel shoulders
           float fresnelRidge = exp(-pow((ndv - 0.42) / 0.19, 2.0));
           float sharpRim = pow(1.0 - ndv, 3.4);
           gl_FragColor.rgb += uRimTint * (fresnelRidge * 0.24 + sharpRim * 0.26);

           // Thin subtle darker contact contour at extreme grazing silhouette so pale glass pops off pale water
           float contactEdge = smoothstep(0.24, 0.03, ndv);
           gl_FragColor.rgb = mix(gl_FragColor.rgb, uEdgeTint, contactEdge * 0.62);
           gl_FragColor.a = clamp(gl_FragColor.a + bevelBand * 0.14 + contactEdge * 0.18, 0.0, 0.96);
         }

         if (uHasCaustics > 0.5) {
           float submergedMask = smoothstep(uBaseWaterY + 0.12, uBaseWaterY - 0.50, vGlassWorldPos.y);
           float cWaveA = sin(vGlassWorldPos.x * 4.2 + vGlassWorldPos.y * 4.8 + uTime * 1.9);
           float cWaveB = cos(vGlassWorldPos.x * 5.6 - vGlassWorldPos.y * 3.4 - uTime * 1.4);
           float causticBand = pow(clamp(0.5 + 0.5 * (cWaveA * 0.6 + cWaveB * 0.4), 0.0, 1.0), 3.4);
           gl_FragColor.rgb += vec3(0.16, 0.40, 0.42) * causticBand * submergedMask;
         }

         #include <tonemapping_fragment>
        `
      );
  };
  mat.customProgramCacheKey = () =>
    `crisp-icy-glass-v2-${Boolean(waveSim)}-${isDigitStyle ? 1 : 0}`;

  return mat;
}
