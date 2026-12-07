import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { injectCausticsMaterial } from './caustics.js';
import { TANK_BACK_Z, TANK_FRONT_Z } from './waterVolume.js';

/**
 * Deterministic sand dune height offset relative to floorBaseY.
 */
export function getSandDuneHeight(x, z) {
  const depthSlope = THREE.MathUtils.clamp((TANK_FRONT_Z - z) * 0.048, 0, 0.30);
  return (
    depthSlope +
    Math.sin(x * 0.32 + 0.4) * 0.11 +
    Math.cos(x * 0.78 - z * 0.42) * 0.065 +
    Math.sin(z * 0.9 + x * 0.25) * 0.045 -
    Math.exp(-Math.pow((x + 2.8) * 0.24, 2)) * 0.05 +
    Math.exp(-Math.pow((x - 3.9) * 0.26, 2)) * 0.08
  );
}

/**
 * Generates warm golden-tan rippled seabed sand textures (color + normal).
 */
function createSandTextures(size = 1024, maxAnisotropy = 16) {
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const nCtx = normalCanvas.getContext('2d');
  const nImg = nCtx.createImageData(size, size);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  const cImg = cCtx.createImageData(size, size);

  const heights = new Float32Array(size * size);
  const tau = Math.PI * 2;

  for (let y = 0; y < size; y++) {
    const v = (y / size) * tau;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * tau;
      const ripple =
        Math.sin(u * 5 + Math.sin(v * 2) * 0.85) * 0.60 +
        Math.sin(u * 9 - v * 2) * 0.22;
      const grain = Math.sin(u * 41 + v * 31) * Math.cos(u * 23 - v * 37) * 0.14;
      // Natural scattered tiny river pebbles & mineral flecks embedded in rippled sand
      const pebbleField = Math.sin(u * 17 + Math.cos(v * 13)) * Math.cos(v * 19 - Math.sin(u * 11));
      const pebbleBump = pebbleField > 0.72 ? (pebbleField - 0.72) * 1.45 : 0.0;
      heights[y * size + x] = ripple + grain + pebbleBump;

      const idx = (y * size + x) * 4;
      const shade = 0.80 + ripple * 0.13 + grain * 0.14 - pebbleBump * 0.22;
      const mineralTint = pebbleBump > 0.05 ? 0.82 : 1.0;
      // Warm wet golden-ochre underwater sand with subtle dark pebble minerals
      cImg.data[idx] = Math.min(255, Math.max(0, Math.round(192 * shade * mineralTint)));
      cImg.data[idx + 1] = Math.min(255, Math.max(0, Math.round(166 * shade * mineralTint)));
      cImg.data[idx + 2] = Math.min(255, Math.max(0, Math.round(114 * shade * mineralTint)));
      cImg.data[idx + 3] = 255;
    }
  }

  const strength = 2.25;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const idx = (y * size + x) * 4;
      nImg.data[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  cCtx.putImageData(cImg, 0, 0);

  const floorAniso = Math.min(maxAnisotropy, 8);
  const normalTex = new THREE.CanvasTexture(normalCanvas);
  normalTex.wrapS = THREE.RepeatWrapping;
  normalTex.wrapT = THREE.RepeatWrapping;
  normalTex.anisotropy = floorAniso;
  normalTex.generateMipmaps = true;
  normalTex.minFilter = THREE.LinearMipmapLinearFilter;
  normalTex.magFilter = THREE.LinearFilter;
  normalTex.repeat.set(8, 3.5);

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.RepeatWrapping;
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.anisotropy = floorAniso;
  colorTex.generateMipmaps = true;
  colorTex.minFilter = THREE.LinearMipmapLinearFilter;
  colorTex.magFilter = THREE.LinearFilter;
  colorTex.repeat.set(8, 3.5);

  return { normalTex, colorTex };
}

/**
 * Smooth dark wet-looking half-buried rock boulder with base vertex AO.
 */
function createRockGeometry(radius, seed) {
  const raw = new THREE.IcosahedronGeometry(radius, 3);
  const geo = mergeVertices(raw, 1e-4);
  raw.dispose();

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = v.clone().normalize();
    const bump =
      Math.sin(n.x * 3.1 + seed) * 0.14 +
      Math.cos(n.y * 4.2 + seed * 1.7) * 0.11 +
      Math.sin(n.z * 4.8 - seed * 0.8) * 0.1 +
      Math.cos(n.x * 7.5 + n.z * 6.2 + seed) * 0.04;
    v.multiplyScalar(1 + bump);
    v.y *= 0.60;
    if (v.y < -radius * 0.15) {
      v.y = -radius * 0.15 + (v.y + radius * 0.15) * 0.35;
    }
    pos.setXYZ(i, v.x, v.y, v.z);

    const ao = THREE.MathUtils.clamp(0.42 + ((v.y / radius) + 0.32) * 0.68, 0.30, 1.0);
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao;
    colors[i * 3 + 2] = ao;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Tapered wavy seaweed ribbon blade geometry (pivot at base y = 0).
 */
function createSeaweedBladeGeometry(segments = 16) {
  const geo = new THREE.PlaneGeometry(0.17, 1.0, 2, segments);
  geo.translate(0, 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const stemPinch = THREE.MathUtils.smoothstep(y, 0.0, 0.22);
    const tipTaper = Math.sin(Math.pow(y, 0.72) * Math.PI * 0.94 + 0.12);
    const widthProfile = 0.18 + stemPinch * tipTaper * 0.98;
    const edgeWave = Math.sin(y * 15.0) * 0.017 * stemPinch * (1.0 - y * 0.45);
    pos.setX(i, x * widthProfile + edgeWave);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the Loop 4 floor ecosystem:
 * - Warm rippled golden sand bed + warm packed-sand cross-section front edge
 * - 8 dark wet-looking boulders half-buried in sand
 * - 3 depth layers of seaweed (small back, mid, large soft-blurred foreground)
 */
export function createFloorDecor(scene, waveSim, framing, maxAnisotropy = 16) {
  const group = new THREE.Group();
  group.name = 'floor-decor';
  group.position.y = framing.floorY;

  const spanWidth = 48;
  const floorDepth = TANK_FRONT_Z - TANK_BACK_Z + 0.8;
  const centerZ = (TANK_FRONT_Z + TANK_BACK_Z) * 0.5;

  // 1. Warm Rippled Sand Bed + Warm Cross-Section Sand Lip
  const { normalTex: sandNormal, colorTex: sandColor } = createSandTextures(1024, maxAnisotropy);
  const sandGeo = new THREE.PlaneGeometry(spanWidth, floorDepth, 112, 28);
  sandGeo.rotateX(-Math.PI * 0.5);
  const sandPos = sandGeo.attributes.position;
  for (let i = 0; i < sandPos.count; i++) {
    const x = sandPos.getX(i);
    const z = sandPos.getZ(i) + centerZ;
    sandPos.setZ(i, z);
    sandPos.setY(i, getSandDuneHeight(x, z));
  }
  sandGeo.computeVertexNormals();

  const sandMat = new THREE.MeshStandardMaterial({
    map: sandColor,
    normalMap: sandNormal,
    normalScale: new THREE.Vector2(1.45, 1.45),
    color: new THREE.Color('#9e956f'), // warm sunlit golden-olive underwater sand
    roughness: 0.88,
    metalness: 0.02,
  });
  injectCausticsMaterial(sandMat, waveSim, { intensity: 0.52, scale: 0.55 });

  const sandMesh = new THREE.Mesh(sandGeo, sandMat);
  sandMesh.receiveShadow = true;
  sandMesh.renderOrder = -26;
  group.add(sandMesh);

  // Warm golden-earth cross-section skirt extending cleanly to bottom viewport edge
  const skirtGeo = new THREE.PlaneGeometry(spanWidth, 2.5, 160, 8);
  const skirtPos = skirtGeo.attributes.position;
  const skirtUvs = skirtGeo.attributes.uv;
  for (let i = 0; i < skirtPos.count; i++) {
    const x = skirtPos.getX(i);
    const v = skirtUvs.getY(i); // 0 bottom .. 1 top
    const topY = getSandDuneHeight(x, TANK_FRONT_Z);
    skirtPos.setY(i, THREE.MathUtils.lerp(-2.8, topY, v));
    skirtPos.setZ(i, TANK_FRONT_Z);
  }
  skirtGeo.computeVertexNormals();

  const skirtMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: waveSim.uniforms.uTime,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWp;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWp = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWp;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        // Warm packed golden sand cross-section blending seamlessly with the sunlit top sand edge
        vec3 topSand = vec3(0.55, 0.52, 0.37);
        vec3 midSand = vec3(0.41, 0.38, 0.26);
        vec3 deepSand = vec3(0.24, 0.22, 0.15);
        float depth = smoothstep(1.0, 0.65, vUv.y);
        vec3 col = mix(topSand, midSand, smoothstep(1.0, 0.86, vUv.y));
        col = mix(col, deepSand, depth);

        // Fine subtle sand grain & soft sediment blending
        float grain = (hash12(gl_FragCoord.xy * 0.55) - 0.5) * 0.036;
        float strata = sin(vWp.x * 0.5 + vWp.y * 4.5) * 0.008;
        float topRim = smoothstep(0.92, 1.0, vUv.y) * 0.05;
        col += grain + strata + topRim;

        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.renderOrder = -25;
  group.add(skirtMesh);

  // 2. 8 Dark Wet-Looking Half-Buried Rocks
  const rockSpecs = [
    { x: -7.6, z: -0.9, r: 0.78, seed: 1.1, rotY: 0.5 },
    { x: -5.4, z: 0.3, r: 0.52, seed: 2.6, rotY: 1.8 },
    { x: -3.2, z: -1.4, r: 0.64, seed: 3.9, rotY: 2.7 },
    { x: -1.4, z: 0.45, r: 0.46, seed: 4.8, rotY: 0.9 },
    { x: 0.8, z: -1.35, r: 0.72, seed: 5.7, rotY: 1.3 },
    { x: 2.9, z: 0.35, r: 0.45, seed: 7.4, rotY: 3.2 },
    { x: 5.1, z: -0.85, r: 0.82, seed: 8.8, rotY: 1.1 },
    { x: 7.3, z: 0.25, r: 0.58, seed: 10.2, rotY: 2.1 },
  ];

  const rockMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#161f21'),
    vertexColors: true,
    roughness: 0.22, // glossy wet underwater stone sheen
    metalness: 0.16,
  });
  injectCausticsMaterial(rockMat, waveSim, { intensity: 0.42, scale: 0.54 });

  const rockObstacles = [];
  const rockMeshes = [];

  for (const spec of rockSpecs) {
    const geo = createRockGeometry(spec.r, spec.seed);
    const mesh = new THREE.Mesh(geo, rockMat);
    const sandY = getSandDuneHeight(spec.x, spec.z);
    // Half-buried cleanly in the sand
    mesh.position.set(spec.x, sandY + spec.r * 0.10, spec.z);
    mesh.rotation.y = spec.rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.renderOrder = -16;
    group.add(mesh);
    rockMeshes.push(mesh);
    rockObstacles.push({ x: spec.x, z: spec.z, radius: spec.r * 1.1 });
  }

  // 3. Seaweed across 3 Depth Layers (back small, mid crisp, foreground large soft-blurred)
  const layerConfigs = [
    // Back small layer
    { x: -7.8, z: -2.6, count: 9, spread: 0.85, hMin: 0.75, hMax: 1.45, wMin: 0.55, wMax: 0.85, layer: 0 },
    { x: -3.8, z: -2.5, count: 10, spread: 0.9, hMin: 0.7, hMax: 1.35, wMin: 0.55, wMax: 0.85, layer: 0 },
    { x: 1.8, z: -2.5, count: 10, spread: 0.9, hMin: 0.75, hMax: 1.4, wMin: 0.55, wMax: 0.85, layer: 0 },
    { x: 6.8, z: -2.6, count: 9, spread: 0.85, hMin: 0.75, hMax: 1.5, wMin: 0.55, wMax: 0.85, layer: 0 },
    // Mid lush layer
    { x: -6.4, z: -0.7, count: 12, spread: 0.78, hMin: 1.1, hMax: 2.25, wMin: 0.75, wMax: 1.25, layer: 1 },
    { x: -2.1, z: -1.6, count: 11, spread: 0.72, hMin: 1.0, hMax: 2.05, wMin: 0.75, wMax: 1.2, layer: 1 },
    { x: 2.2, z: -1.5, count: 11, spread: 0.75, hMin: 1.0, hMax: 2.0, wMin: 0.75, wMax: 1.2, layer: 1 },
    { x: 5.5, z: -0.5, count: 12, spread: 0.8, hMin: 1.15, hMax: 2.35, wMin: 0.78, wMax: 1.25, layer: 1 },
    // Foreground big & soft-blurred corner framing blades
    { x: -8.3, z: 1.65, count: 7, spread: 0.75, hMin: 1.9, hMax: 3.15, wMin: 1.35, wMax: 1.9, layer: 2 },
    { x: 8.2, z: 1.65, count: 7, spread: 0.75, hMin: 1.85, hMax: 3.05, wMin: 1.35, wMax: 1.9, layer: 2 },
  ];

  const totalBlades = layerConfigs.reduce((acc, c) => acc + c.count, 0);
  const bladeGeo = createSeaweedBladeGeometry(16);

  const aPhase = new Float32Array(totalBlades);
  const aSwayAmp = new Float32Array(totalBlades);
  const aTint = new Float32Array(totalBlades);
  const aLayer = new Float32Array(totalBlades);

  const seaweedMat = new THREE.ShaderMaterial({
    transparent: false,
    depthWrite: true,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: waveSim.uniforms.uTime,
      uWaveAmp: waveSim.uniforms.uWaveAmp,
      uSloshTilt: waveSim.uniforms.uSloshTilt,
      uBaseColor: { value: new THREE.Color('#092c21') },
      uMidColor: { value: new THREE.Color('#196d49') },
      uTipColor: { value: new THREE.Color('#34a86c') },
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aSwayAmp;
      attribute float aTint;
      attribute float aLayer;

      uniform float uTime;
      uniform float uWaveAmp;
      uniform float uSloshTilt;

      varying float vHeight;
      varying float vTint;
      varying float vLayer;
      varying vec2 vUv;
      varying vec3 vNormalView;

      void main() {
        vHeight = clamp(position.y, 0.0, 1.0);
        vTint = aTint;
        vLayer = aLayer;
        vUv = uv;

        vec3 pos = position;
        float bendFactor = vHeight * vHeight;

        float current = sin(uTime * 1.35 + aPhase + vHeight * 2.8) * 0.24
                      + cos(uTime * 2.15 + aPhase * 1.7 - vHeight * 1.6) * 0.08;
        float sloshPush = -uSloshTilt * 1.85;
        float swayX = (current * aSwayAmp * (0.75 + 0.42 * clamp(uWaveAmp, 0.2, 2.2)) + sloshPush) * bendFactor;
        float swayZ = cos(uTime * 1.05 + aPhase * 0.8 + vHeight * 2.1) * 0.11 * aSwayAmp * bendFactor;

        pos.x += swayX;
        pos.z += swayZ;

        vec4 worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);
        vNormalView = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uMidColor;
      uniform vec3 uTipColor;

      varying float vHeight;
      varying float vTint;
      varying float vLayer;
      varying vec2 vUv;
      varying vec3 vNormalView;

      void main() {
        vec3 baseTone = mix(uBaseColor, uMidColor, smoothstep(0.05, 0.55, vHeight));
        vec3 col = mix(baseTone, uTipColor, smoothstep(0.45, 0.98, vHeight));
        col *= mix(0.76, 1.24, vTint);

        // Far back layer darker/bluer; foreground layer darkened deeper emerald-green (no blur feathering)
        if (vLayer < 0.5) {
          col = mix(col * 0.78, vec3(0.03, 0.17, 0.19), 0.46);
        } else if (vLayer > 1.5) {
          col = mix(col * 0.74, vec3(0.02, 0.14, 0.10), 0.24);
        }

        float topLit = 0.60 + 0.40 * abs(vNormalView.z);
        col = col * topLit + vec3(0.05, 0.18, 0.12) * smoothstep(0.55, 1.0, vHeight) * 0.18;

        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });

  const seaweedMesh = new THREE.InstancedMesh(bladeGeo, seaweedMat, totalBlades);
  seaweedMesh.frustumCulled = false;
  seaweedMesh.renderOrder = -6;

  const dummy = new THREE.Object3D();
  let idx = 0;

  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (const cluster of layerConfigs) {
    for (let i = 0; i < cluster.count; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * cluster.spread;
      const bx = cluster.x + Math.cos(angle) * dist;
      const bz = cluster.z + Math.sin(angle) * dist * 0.45;
      const by = getSandDuneHeight(bx, bz) - 0.16;

      const h = cluster.hMin + rand() * (cluster.hMax - cluster.hMin);
      const w = cluster.wMin + rand() * (cluster.wMax - cluster.wMin);

      dummy.position.set(bx, by, bz);
      dummy.rotation.set(
        (rand() - 0.5) * 0.12,
        (rand() - 0.5) * 0.9,
        (rand() - 0.5) * 0.18
      );
      dummy.scale.set(w, h, 1);
      dummy.updateMatrix();
      seaweedMesh.setMatrixAt(idx, dummy.matrix);

      aPhase[idx] = rand() * Math.PI * 2;
      aSwayAmp[idx] = 0.75 + rand() * 0.65;
      aTint[idx] = rand();
      aLayer[idx] = cluster.layer;
      idx++;
    }
  }

  bladeGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(aPhase, 1));
  bladeGeo.setAttribute('aSwayAmp', new THREE.InstancedBufferAttribute(aSwayAmp, 1));
  bladeGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(aTint, 1));
  bladeGeo.setAttribute('aLayer', new THREE.InstancedBufferAttribute(aLayer, 1));
  seaweedMesh.instanceMatrix.needsUpdate = true;

  group.add(seaweedMesh);
  scene.add(group);

  function setFloorY(floorY) {
    group.position.y = floorY;
  }

  function getWorldSandY(x, z) {
    return group.position.y + getSandDuneHeight(x, z);
  }

  return {
    group,
    sandMesh,
    rockMeshes,
    rockObstacles,
    seaweedMesh,
    setFloorY,
    getWorldSandY,
  };
}
