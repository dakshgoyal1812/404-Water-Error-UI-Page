import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Species 1: Rounded oval Blue Tang reef fish (+X forward).
 */
function createTangGeometry() {
  const body = new THREE.SphereGeometry(0.11, 18, 12);
  body.scale(1.42, 0.92, 0.36);
  const pos = body.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const taper = x < 0 ? 1.0 + x * 2.4 : 1.0 - x * 0.45;
    pos.setY(i, y * Math.max(taper, 0.25));
  }
  body.computeVertexNormals();

  const tail = new THREE.Shape();
  tail.moveTo(-0.11, 0.01);
  tail.lineTo(-0.26, 0.105);
  tail.lineTo(-0.21, 0);
  tail.lineTo(-0.26, -0.105);
  tail.lineTo(-0.11, -0.01);
  tail.closePath();
  const tailGeo = new THREE.ExtrudeGeometry(tail, { depth: 0.012, bevelEnabled: false });
  tailGeo.translate(0, 0, -0.006);

  const dorsal = new THREE.Shape();
  dorsal.moveTo(0.055, 0.068);
  dorsal.lineTo(-0.08, 0.135);
  dorsal.lineTo(-0.11, 0.048);
  dorsal.closePath();
  const dorsalGeo = new THREE.ExtrudeGeometry(dorsal, { depth: 0.01, bevelEnabled: false });
  dorsalGeo.translate(0, 0, -0.005);

  const parts = [body.toNonIndexed(), tailGeo.toNonIndexed(), dorsalGeo.toNonIndexed()];
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  body.dispose();
  tailGeo.dispose();
  dorsalGeo.dispose();

  merged.computeVertexNormals();
  return merged;
}

/**
 * Species 2: Striped Angelfish with smooth diamond disc & crisp vertical fins.
 */
function createAngelfishGeometry() {
  const disc = new THREE.SphereGeometry(0.14, 18, 12);
  disc.scale(1.05, 1.25, 0.26);

  const fins = new THREE.Shape();
  fins.moveTo(0.06, 0.12);
  fins.lineTo(-0.14, 0.31);
  fins.lineTo(-0.11, 0.08);
  fins.lineTo(-0.26, 0.09);
  fins.lineTo(-0.20, 0.0);
  fins.lineTo(-0.26, -0.09);
  fins.lineTo(-0.11, -0.08);
  fins.lineTo(-0.15, -0.30);
  fins.lineTo(0.05, -0.12);
  fins.closePath();

  const finsGeo = new THREE.ExtrudeGeometry(fins, { depth: 0.012, bevelEnabled: false });
  finsGeo.translate(0, 0, -0.006);

  const parts = [disc.toNonIndexed(), finsGeo.toNonIndexed()];
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  disc.dispose();
  finsGeo.dispose();

  merged.computeVertexNormals();
  return merged;
}

/**
 * Species 3: Tiny sleek silver minnow (+X forward).
 */
function createSilverGeometry() {
  const body = new THREE.SphereGeometry(0.08, 16, 10);
  body.scale(1.8, 0.58, 0.34);

  const tail = new THREE.Shape();
  tail.moveTo(-0.10, 0.01);
  tail.lineTo(-0.21, 0.065);
  tail.lineTo(-0.16, 0);
  tail.lineTo(-0.21, -0.065);
  tail.lineTo(-0.10, -0.01);
  tail.closePath();
  const tailGeo = new THREE.ExtrudeGeometry(tail, { depth: 0.008, bevelEnabled: false });
  tailGeo.translate(0, 0, -0.004);

  const parts = [body.toNonIndexed(), tailGeo.toNonIndexed()];
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  body.dispose();
  tailGeo.dispose();

  merged.computeVertexNormals();
  return merged;
}

/**
 * Attaches spine S-curve undulation, fin flutter, razor-sharp fragment markings & eyes,
 * surface caustic flicker, and light crisp depth tinting to each species InstancedMesh.
 */
function buildSpeciesMaterial(waveSim, speciesKey) {
  const speciesId = speciesKey === 'tang' ? 0 : speciesKey === 'angel' ? 1 : 2;
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    roughness: speciesKey === 'silver' ? 0.22 : 0.32,
    metalness: speciesKey === 'silver' ? 0.46 : 0.08,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waveSim.uniforms.uTime;
    shader.uniforms.uBaseWaterY = waveSim.uniforms.uBaseWaterY;
    shader.uniforms.uSpeciesId = { value: speciesId };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute float aSwimPhase;
         attribute float aSwimFreq;
         attribute float aSwimAmp;
         uniform float uTime;
         varying float vFishDepth;
         varying vec3 vFishWorldPos;
         varying vec3 vFishLocalPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vFishLocalPos = position;
         // Spine S-curve undulation traveling head (+X) -> tail (-X) via continuous phase
         float bodyWeight = clamp((0.10 - transformed.x) / 0.36, 0.0, 1.0);
         float finFlutter = abs(transformed.y) > 0.09 ? 1.35 : 1.0;
         float sCurve = sin(aSwimPhase + transformed.x * 13.5);
         transformed.z += sCurve * aSwimAmp * bodyWeight * bodyWeight * finFlutter;`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vec4 fishWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
         vFishWorldPos = fishWp.xyz;
         vFishDepth = clamp((-fishWp.z + 1.2) / 3.8, 0.0, 1.0);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         uniform float uBaseWaterY;
         uniform float uSpeciesId;
         varying float vFishDepth;
         varying vec3 vFishWorldPos;
         varying vec3 vFishLocalPos;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         vec3 spCol = vec3(1.0);
         if (uSpeciesId < 0.5) {
           // Blue Tang (linear RGB values): vibrant cobalt/sky body, navy dorsal palette patch, golden tail
           float fwX = max(fwidth(vFishLocalPos.x), 0.002);
           float fwY = max(fwidth(vFishLocalPos.y), 0.002);
           float tailMask = 1.0 - smoothstep(-0.155 - fwX, -0.135 + fwX, vFishLocalPos.x);
           float dorsalMask = smoothstep(0.052 - fwY, 0.068 + fwY, vFishLocalPos.y) * smoothstep(-0.08, 0.06, vFishLocalPos.x);
           float bellyGrad = smoothstep(0.06, -0.08, vFishLocalPos.y);
           vec3 royal = mix(vec3(0.020, 0.125, 0.84), vec3(0.045, 0.44, 0.94), bellyGrad * 0.55);
           spCol = mix(royal, vec3(0.006, 0.012, 0.042), dorsalMask * 0.88);
           spCol = mix(spCol, vec3(0.95, 0.58, 0.008), tailMask);

           float eyeD = length((vFishLocalPos.xy - vec2(0.094, 0.022)) * vec2(1.0, 1.05));
           float fwE = max(fwidth(eyeD), 0.0015);
           float eyeRing = 1.0 - smoothstep(0.017 - fwE, 0.017 + fwE, eyeD);
           float glintD = length(vFishLocalPos.xy - vec2(0.099, 0.027));
           float eyeGlint = 1.0 - smoothstep(0.0055, 0.0085, glintD);
           spCol = mix(spCol, vec3(0.003, 0.005, 0.012), eyeRing * step(0.01, abs(vFishLocalPos.z)));
           spCol = mix(spCol, vec3(0.96, 0.99, 1.0), eyeGlint * eyeRing * step(0.01, abs(vFishLocalPos.z)));
         } else if (uSpeciesId < 1.5) {
           // Angelfish (linear RGB): anti-aliased dark charcoal vertical stripes & bright silver-pearl sheen
           float stripePhase = sin(vFishLocalPos.x * 38.0 + 0.6);
           float fwS = max(fwidth(stripePhase), 0.04);
           float stripeMask = smoothstep(0.08 - fwS, 0.08 + fwS, stripePhase);
           spCol = mix(vec3(0.72, 0.78, 0.86), vec3(0.010, 0.015, 0.025), stripeMask);

           float eyeD = length(vFishLocalPos.xy - vec2(0.088, 0.026));
           float fwE = max(fwidth(eyeD), 0.0015);
           float eyeRing = 1.0 - smoothstep(0.018 - fwE, 0.018 + fwE, eyeD);
           float glintD = length(vFishLocalPos.xy - vec2(0.093, 0.031));
           float eyeGlint = 1.0 - smoothstep(0.0055, 0.0085, glintD);
           spCol = mix(spCol, vec3(0.003, 0.005, 0.010), eyeRing * step(0.008, abs(vFishLocalPos.z)));
           spCol = mix(spCol, vec3(1.0), eyeGlint * eyeRing * step(0.008, abs(vFishLocalPos.z)));
         } else {
           // Silver minnow (linear RGB): crisp pearl belly, steel-slate back, sharp eye
           float fwY = max(fwidth(vFishLocalPos.y), 0.002);
           float backMask = smoothstep(-0.015 - fwY, 0.028 + fwY, vFishLocalPos.y);
           spCol = mix(vec3(0.86, 0.91, 0.96), vec3(0.24, 0.34, 0.46), backMask);

           float eyeD = length(vFishLocalPos.xy - vec2(0.102, 0.010));
           float fwE = max(fwidth(eyeD), 0.0015);
           float eyeRing = 1.0 - smoothstep(0.012 - fwE, 0.012 + fwE, eyeD);
           spCol = mix(spCol, vec3(0.006, 0.010, 0.020), eyeRing * step(0.006, abs(vFishLocalPos.z)));
         }
         diffuseColor.rgb *= spCol;
        `
      )
      .replace(
        '#include <tonemapping_fragment>',
        `
         // Light crisp depth blue-teal tint (preserves clean outlines without blur)
         vec3 deepBlue = vec3(0.04, 0.24, 0.34);
         gl_FragColor.rgb = mix(gl_FragColor.rgb, deepBlue, vFishDepth * 0.34);

         float nearSurf = smoothstep(uBaseWaterY - 1.5, uBaseWaterY - 0.1, vFishWorldPos.y);
         float shimmer = pow(0.5 + 0.5 * sin(vFishWorldPos.x * 4.5 + uTime * 2.4 + vFishWorldPos.z * 3.1), 3.0);
         gl_FragColor.rgb += vec3(0.10, 0.32, 0.34) * shimmer * nearSurf * (1.0 - vFishDepth * 0.6);
         #include <tonemapping_fragment>
        `
      );
  };
  mat.customProgramCacheKey = () => `fish-steer-crisp-v4-${speciesKey}`;
  return mat;
}

/**
 * Multi-species, multi-school steering fish system with limited turn rate,
 * roll banking, pitch, burst-and-glide speed profiles, obstacle whisker probes,
 * noise wander, current push from sloshes/shakes, and depth cues.
 */
export function createFishSchool(scene, waveSim, floorDecor, floatingObjects, initialFraming) {
  const MAX_TANG = 18;
  const MAX_ANGEL = 3;
  const MAX_SILVER = 10;

  const speciesSpecs = [
    { key: 'tang', maxCount: MAX_TANG, geo: createTangGeometry(), mat: buildSpeciesMaterial(waveSim, 'tang') },
    { key: 'angel', maxCount: MAX_ANGEL, geo: createAngelfishGeometry(), mat: buildSpeciesMaterial(waveSim, 'angel') },
    { key: 'silver', maxCount: MAX_SILVER, geo: createSilverGeometry(), mat: buildSpeciesMaterial(waveSim, 'silver') },
  ];

  const meshes = {};
  const swimAttrs = {};

  for (const sp of speciesSpecs) {
    const aPhase = new Float32Array(sp.maxCount);
    const aFreq = new Float32Array(sp.maxCount);
    const aAmp = new Float32Array(sp.maxCount);
    sp.geo.setAttribute('aSwimPhase', new THREE.InstancedBufferAttribute(aPhase, 1));
    sp.geo.setAttribute('aSwimFreq', new THREE.InstancedBufferAttribute(aFreq, 1));
    sp.geo.setAttribute('aSwimAmp', new THREE.InstancedBufferAttribute(aAmp, 1));

    const inst = new THREE.InstancedMesh(sp.geo, sp.mat, sp.maxCount);
    inst.frustumCulled = false;
    inst.renderOrder = -8;
    scene.add(inst);

    meshes[sp.key] = inst;
    swimAttrs[sp.key] = { aPhase, aFreq, aAmp, maxCount: sp.maxCount, activeCount: sp.maxCount };
  }

  // Build individual fish agents across 3 schools at distinct depths + 5 loners
  const agents = [];
  const personalities = ['shy', 'bold', 'lazy'];
  const schoolCenters = [
    { x: -3.2, yFrac: 0.34, z: -0.6 }, // School 0: upper-left/mid blue tangs
    { x: 2.6, yFrac: 0.62, z: -1.1 },  // School 1: mid-deep right tangs
    { x: -0.4, yFrac: 0.45, z: -0.9 }, // School 2: silver minnows center
  ];

  let speciesIndices = { tang: 0, angel: 0, silver: 0 };

  function spawnAgent(species, groupId, isLoner) {
    const idx = speciesIndices[species]++;
    const personality = personalities[(idx + groupId) % 3];
    const center = groupId >= 0 ? schoolCenters[groupId] : { x: (Math.random() - 0.5) * 10, yFrac: 0.25 + Math.random() * 0.55, z: -1.8 + Math.random() * 2.4 };

    const startX = center.x + (Math.random() - 0.5) * 2.2;
    const startY = THREE.MathUtils.lerp(initialFraming.floorY + 0.8, -0.4, center.yFrac) + (Math.random() - 0.5) * 0.7;
    const startZ = THREE.MathUtils.clamp(center.z + (Math.random() - 0.5) * 1.1, -2.1, 0.8);

    const sizeMult =
      species === 'silver'
        ? 0.6 + Math.random() * 0.25
        : species === 'angel'
          ? 1.05 + Math.random() * 0.32
          : 0.78 + Math.random() * 0.52;

    const baseMaxSpeed =
      species === 'silver'
        ? 2.2 + Math.random() * 0.6
        : species === 'angel'
          ? 1.2 + Math.random() * 0.35
          : 1.55 + Math.random() * 0.55;

    const heading = new THREE.Vector3(Math.random() > 0.5 ? 1 : -1, (Math.random() - 0.5) * 0.15, (Math.random() - 0.5) * 0.2).normalize();

    agents.push({
      species,
      localIndex: idx,
      groupId,
      isLoner,
      personality,
      pos: new THREE.Vector3(startX, startY, startZ),
      heading,
      speed: baseMaxSpeed * 0.7,
      baseSpeed: baseMaxSpeed,
      maxTurnRate: species === 'angel' ? 1.65 : species === 'silver' ? 2.85 : 2.15,
      prefDepthFrac: THREE.MathUtils.clamp(center.yFrac + (Math.random() - 0.5) * 0.12, 0.15, 0.82),
      scale: sizeMult,
      phase: Math.random() * Math.PI * 2,
      swimPhase: Math.random() * Math.PI * 2,
      wanderSeed: Math.random() * 100,
      burstTimer: Math.random() * 3.0,
      fleeTimer: 0,
      roll: 0,
      prevYaw: Math.atan2(heading.z, heading.x),
      prevPos: new THREE.Vector3(startX, startY, startZ),
      prevQuat: new THREE.Quaternion(),
      currQuat: new THREE.Quaternion(),
    });

    swimAttrs[species].aPhase[idx] = Math.random() * Math.PI * 2;
    swimAttrs[species].aFreq[idx] = 7.5;
    swimAttrs[species].aAmp[idx] = 0.04;
  }

  // School 0: 7 tangs, School 1: 7 tangs, School 2: 9 silvers, plus 4 tang loners + 3 angelfish loners + 1 silver loner
  for (let i = 0; i < 7; i++) spawnAgent('tang', 0, false);
  for (let i = 0; i < 7; i++) spawnAgent('tang', 1, false);
  for (let i = 0; i < 9; i++) spawnAgent('silver', 2, false);
  for (let i = 0; i < 4; i++) spawnAgent('tang', -1, true);
  for (let i = 0; i < 3; i++) spawnAgent('angel', -1, true);
  spawnAgent('silver', -1, true);

  for (const sp of speciesSpecs) {
    sp.geo.attributes.aSwimPhase.needsUpdate = true;
    sp.geo.attributes.aSwimFreq.needsUpdate = true;
    sp.geo.attributes.aSwimAmp.needsUpdate = true;
  }

  // Precompute obstacle radii for whisker probing
  const obstacleMeta = floatingObjects.map((item) => {
    const src = item.colliderMesh ?? item.mesh;
    src.geometry.computeBoundingBox();
    const b = src.geometry.boundingBox;
    return {
      item,
      rx: (b.max.x - b.min.x) * 0.56 + 0.34,
      ry: (b.max.y - b.min.y) * 0.56 + 0.32,
      rz: (b.max.z - b.min.z) * 0.56 + 0.45,
    };
  });

  // Zero-allocation scratch variables
  const desired = new THREE.Vector3();
  const sep = new THREE.Vector3();
  const ali = new THREE.Vector3();
  const coh = new THREE.Vector3();
  const diff = new THREE.Vector3();
  const probe = new THREE.Vector3();
  const probeLeft = new THREE.Vector3();
  const probeRight = new THREE.Vector3();
  const toOther = new THREE.Vector3();
  const rightVec = new THREE.Vector3();
  const orthoUp = new THREE.Vector3();
  const upWorld = new THREE.Vector3(0, 1, 0);
  const lookMat = new THREE.Matrix4();
  const rollQuat = new THREE.Quaternion();
  const qTarget = new THREE.Quaternion();
  const dummy = new THREE.Object3D();

  /** Build right-handed (det = +1) orientation with +X snout forward, +Y dorsal up, +Z right. */
  function setFishQuaternion(heading, roll, outQuat) {
    rightVec.crossVectors(heading, upWorld);
    if (rightVec.lengthSq() < 1e-4) rightVec.set(0, 0, 1);
    rightVec.normalize();
    orthoUp.crossVectors(rightVec, heading).normalize();
    lookMat.makeBasis(heading, orthoUp, rightVec);
    outQuat.setFromRotationMatrix(lookMat);
    if (roll !== 0) {
      rollQuat.setFromAxisAngle(heading, roll);
      outQuat.premultiply(rollQuat);
    }
  }

  for (let i = 0; i < agents.length; i++) {
    setFishQuaternion(agents[i].heading, 0, agents[i].currQuat);
    agents[i].prevQuat.copy(agents[i].currQuat);
  }

  let splashPulse = null;
  let currentSurgeX = 0;
  let simClock = 0;
  let mobileScale = 1.0;

  function fleeFromPoint(x, y) {
    splashPulse = { x, y, timer: 2.4 };
  }

  function applyWaterCurrent(impulseX) {
    currentSurgeX = THREE.MathUtils.clamp(currentSurgeX + impulseX, -4.5, 4.5);
  }

  function setQualityRatio(ratio) {
    mobileScale = THREE.MathUtils.clamp(ratio, 0.35, 1.0);
    for (const sp of speciesSpecs) {
      const target = Math.max(1, Math.round(sp.maxCount * mobileScale));
      swimAttrs[sp.key].activeCount = target;
      meshes[sp.key].count = target;
    }
  }

  // Kept for backward-compatible API calls from main.js
  function setCount(count) {
    setQualityRatio(count / 24);
  }

  function checkWhiskerPenalty(pt, outPush) {
    let hit = false;
    for (let k = 0; k < obstacleMeta.length; k++) {
      const obs = obstacleMeta[k];
      const op = obs.item.mesh.position;
      const dx = (pt.x - op.x) / obs.rx;
      const dy = (pt.y - op.y) / obs.ry;
      const dz = (pt.z - op.z) / obs.rz;
      const d = Math.hypot(dx, dy, dz);
      if (d < 1.25 && d > 0.001) {
        const w = (1.25 - d) * 3.8;
        outPush.x += (dx / d) * w;
        outPush.y += (dy / d) * w;
        outPush.z += (dz / d) * w * 0.7;
        hit = true;
      }
    }
    const rocks = floorDecor.rockObstacles;
    for (let k = 0; k < rocks.length; k++) {
      const r = rocks[k];
      const rdx = pt.x - r.x;
      const rdz = pt.z - r.z;
      const rDist = Math.hypot(rdx, rdz);
      const rTop = floorDecor.getWorldSandY(r.x, r.z) + r.radius * 0.95;
      if (rDist < r.radius + 0.52 && pt.y < rTop + 0.45) {
        outPush.y += 3.5;
        if (rDist > 0.01) {
          outPush.x += (rdx / rDist) * 2.2;
          outPush.z += (rdz / rDist) * 2.2;
        }
        hit = true;
      }
    }
    return hit;
  }

  function step(dt, framing, pointerWorld, reducedMotion = false, crabState = null) {
    simClock += dt;
    currentSurgeX *= Math.exp(-1.5 * dt);

    if (splashPulse) {
      splashPulse.timer -= dt;
      if (splashPulse.timer <= 0) splashPulse = null;
    }

    const motionScale = reducedMotion ? 0.35 : 1.0;
    const minX = framing.left + 0.65;
    const maxX = framing.right - 0.65;
    const minZ = -2.2;
    const maxZ = 1.25;

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      const spAttr = swimAttrs[a.species];
      if (a.localIndex >= spAttr.activeCount) continue;

      a.prevPos.copy(a.pos);
      a.prevQuat.copy(a.currQuat);

      desired.copy(a.heading).multiplyScalar(1.2);

      // 1. Noise-based wander so fish curve organically and never swim rigidly straight
      const wA = Math.sin(simClock * 0.85 + a.wanderSeed) * 0.65 + Math.cos(simClock * 0.37 + a.phase) * 0.45;
      const wB = Math.cos(simClock * 0.72 + a.wanderSeed * 1.4) * 0.35;
      desired.x += Math.cos(wA * 2.1) * 0.45;
      desired.y += wB * 0.38;
      desired.z += Math.sin(wA * 1.7) * 0.42;

      // 2. Limited-vision-cone separation, alignment, cohesion
      sep.set(0, 0, 0);
      ali.set(0, 0, 0);
      coh.set(0, 0, 0);
      let sepN = 0;
      let flockN = 0;

      for (let j = 0; j < agents.length; j++) {
        if (i === j) continue;
        const b = agents[j];
        if (b.localIndex >= swimAttrs[b.species].activeCount) continue;

        diff.subVectors(a.pos, b.pos);
        const d = diff.length();
        if (d < 0.0001) continue;

        if (d < 0.78) {
          sep.addScaledVector(diff, 1.0 / (d * d));
          sepN++;
        }

        // Vision cone check + same-species/group preference (loners mostly ignore schooling)
        if (!a.isLoner && d < 2.35 && (b.species === a.species || b.groupId === a.groupId)) {
          toOther.copy(diff).multiplyScalar(-1 / d);
          if (a.heading.dot(toOther) > -0.35) {
            ali.add(b.heading);
            coh.add(b.pos);
            flockN++;
          }
        }
      }

      if (sepN > 0) {
        sep.divideScalar(sepN).normalize().multiplyScalar(2.4);
        desired.add(sep);
      }
      if (flockN > 0) {
        ali.divideScalar(flockN).normalize().multiplyScalar(1.25);
        coh.divideScalar(flockN).sub(a.pos).normalize().multiplyScalar(0.95);
        desired.add(ali).add(coh);
      }

      // 3. Soft depth band + soft wall boundary anticipation (turn early, never bounce)
      const surfY = waveSim.getHeightAt(a.pos.x, a.pos.z) - 0.30;
      const sandY = floorDecor.getWorldSandY(a.pos.x, a.pos.z) + 0.48;
      const spanY = Math.max(surfY - sandY, 0.5);
      const targetY = surfY - a.prefDepthFrac * spanY;
      desired.y += (targetY - a.pos.y) * 0.95;

      const margin = 1.4;
      if (a.pos.x < minX + margin) desired.x += ((minX + margin - a.pos.x) / margin) * 3.4;
      if (a.pos.x > maxX - margin) desired.x -= ((a.pos.x - (maxX - margin)) / margin) * 3.4;
      if (a.pos.z < minZ + 0.75) desired.z += ((minZ + 0.75 - a.pos.z) / 0.75) * 2.8;
      if (a.pos.z > maxZ - 0.65) desired.z -= ((a.pos.z - (maxZ - 0.65)) / 0.65) * 2.8;
      if (a.pos.y > surfY - 0.35) desired.y -= ((a.pos.y - (surfY - 0.35)) / 0.35) * 4.5;
      if (a.pos.y < sandY + 0.35) desired.y += ((sandY + 0.35 - a.pos.y) / 0.35) * 4.5;

      // 4. Whisker look-ahead obstacle avoidance (digits, rocks, crab)
      probe.copy(a.pos).addScaledVector(a.heading, 1.05);
      rightVec.crossVectors(a.heading, upWorld);
      if (rightVec.lengthSq() < 1e-4) rightVec.set(0, 0, 1);
      rightVec.normalize();
      probeLeft.copy(a.pos).addScaledVector(a.heading, 0.78).addScaledVector(rightVec, -0.38);
      probeRight.copy(a.pos).addScaledVector(a.heading, 0.78).addScaledVector(rightVec, 0.38);

      checkWhiskerPenalty(probe, desired);
      checkWhiskerPenalty(probeLeft, desired);
      checkWhiskerPenalty(probeRight, desired);

      if (crabState) {
        const cdx = a.pos.x - crabState.x;
        const cdy = a.pos.y - (floorDecor.getWorldSandY(crabState.x, crabState.z) + 0.2);
        const cd = Math.hypot(cdx, cdy);
        if (cd < 1.15 && cd > 0.01) {
          desired.x += (cdx / cd) * 2.8;
          desired.y += 2.2;
        }
      }

      // 5. Flee from pointer & splashes (shy fish scatter stronger, recover over 2-3s)
      const shyMult = a.personality === 'shy' ? 1.45 : a.personality === 'lazy' ? 0.72 : 1.0;
      if (pointerWorld?.active) {
        const pdx = a.pos.x - pointerWorld.x;
        const pdy = a.pos.y - pointerWorld.y;
        const pd = Math.hypot(pdx, pdy);
        if (pd < 2.2 && pd > 0.01) {
          const panic = (1 - pd / 2.2) * 5.8 * shyMult;
          desired.x += (pdx / pd) * panic;
          desired.y += (pdy / pd) * panic;
          a.fleeTimer = Math.max(a.fleeTimer, 1.8);
        }
      }

      if (splashPulse) {
        const sdx = a.pos.x - splashPulse.x;
        const sdy = a.pos.y - splashPulse.y;
        const sd = Math.hypot(sdx, sdy);
        if (sd < 3.2 && sd > 0.01) {
          const panic = (1 - sd / 3.2) * 5.2 * (splashPulse.timer / 2.4) * shyMult;
          desired.x += (sdx / sd) * panic;
          desired.y += (sdy / sd) * panic;
          a.fleeTimer = Math.max(a.fleeTimer, 2.2);
        }
      }

      a.fleeTimer = Math.max(0, a.fleeTimer - dt);

      // 6. Burst-and-glide speed variation + current flow steering (never push tail-first)
      desired.x += currentSurgeX * 0.42;
      a.burstTimer += dt;
      const glideCycle = 0.55 + 0.45 * Math.sin(a.burstTimer * 1.45 + a.phase);
      const lazyFactor = a.personality === 'lazy' ? 0.72 : a.personality === 'bold' ? 1.14 : 0.96;
      const fleeBoost = a.fleeTimer > 0 ? 1.55 : 1.0;
      const targetSpeed = a.baseSpeed * (0.52 + 0.62 * glideCycle) * lazyFactor * fleeBoost * motionScale;
      a.speed += (targetSpeed - a.speed) * Math.min(1, dt * 3.4);

      // 7. Smooth limited-rate heading turn with anti-180-snap lateral bias
      if (desired.lengthSq() > 1e-5) {
        desired.normalize();
        const dot = THREE.MathUtils.clamp(a.heading.dot(desired), -1, 1);
        if (dot < -0.92) {
          rightVec.crossVectors(a.heading, upWorld);
          if (rightVec.lengthSq() < 1e-4) rightVec.set(0, 0, 1);
          rightVec.normalize();
          desired.addScaledVector(rightVec, a.localIndex % 2 === 0 ? 0.55 : -0.55).normalize();
        }
        const clampedDot = THREE.MathUtils.clamp(a.heading.dot(desired), -1, 1);
        const angle = Math.acos(clampedDot);
        const maxTurn = a.maxTurnRate * (a.fleeTimer > 0 ? 1.45 : 1.0) * dt;
        if (angle > 0.001) {
          const t = Math.min(1, maxTurn / angle);
          a.heading.lerp(desired, t).normalize();
        }
      }

      // Move strictly forward along snout (+X) heading
      a.pos.addScaledVector(a.heading, a.speed * dt);

      // Softly glide along boundaries (slide tangent, never snap 180° opposite frame displacement)
      const hardTop = waveSim.getHeightAt(a.pos.x, a.pos.z) - 0.24;
      const hardBottom = floorDecor.getWorldSandY(a.pos.x, a.pos.z) + 0.32;
      const topLimit = Math.max(hardTop, hardBottom + 0.25);
      const axisBounds = [
        ['x', minX, maxX],
        ['y', hardBottom, topLimit],
        ['z', minZ, maxZ],
      ];
      for (let b = 0; b < axisBounds.length; b++) {
        const [axis, lo, hi] = axisBounds[b];
        if (a.pos[axis] < lo) {
          a.pos[axis] = lo;
          if (a.heading[axis] < 0) a.heading[axis] = 0;
          if (a.heading.lengthSq() > 1e-4) a.heading.normalize();
          else a.heading.set(1, 0, 0);
        } else if (a.pos[axis] > hi) {
          a.pos[axis] = hi;
          if (a.heading[axis] > 0) a.heading[axis] = 0;
          if (a.heading.lengthSq() > 1e-4) a.heading.normalize();
          else a.heading.set(-1, 0, 0);
        }
      }

      for (let k = 0; k < obstacleMeta.length; k++) {
        const obs = obstacleMeta[k];
        const op = obs.item.mesh.position;
        const dx = (a.pos.x - op.x) / obs.rx;
        const dy = (a.pos.y - op.y) / obs.ry;
        const dz = (a.pos.z - op.z) / obs.rz;
        const ellipDist = Math.hypot(dx, dy, dz);
        if (ellipDist < 1.03 && ellipDist > 0.0001) {
          const sc = 1.03 / ellipDist;
          a.pos.x = op.x + dx * sc * obs.rx;
          a.pos.y = op.y + dy * sc * obs.ry;
          a.pos.z = op.z + dz * sc * obs.rz;
          diff.set(dx / obs.rx, dy / obs.ry, dz / obs.rz).normalize();
          const hDot = a.heading.dot(diff);
          if (hDot < 0) {
            a.heading.addScaledVector(diff, -hDot);
            if (a.heading.lengthSq() > 1e-4) a.heading.normalize();
          }
        }
      }

      // Keep swimming pitch naturally horizontal (max ~31 deg climb/dive) to avoid gimbal belly-flips
      if (Math.abs(a.heading.y) > 0.52) {
        a.heading.y = Math.sign(a.heading.y) * 0.52;
        const xzLen = Math.hypot(a.heading.x, a.heading.z);
        if (xzLen > 1e-4) {
          const xzScale = Math.sqrt(1 - 0.52 * 0.52) / xzLen;
          a.heading.x *= xzScale;
          a.heading.z *= xzScale;
        } else {
          a.heading.set(Math.sqrt(1 - 0.52 * 0.52), a.heading.y, 0);
        }
      }

      // 8. Right-handed orientation (det = +1) with roll banking into turns
      const yaw = Math.atan2(a.heading.z, a.heading.x);
      let dYaw = yaw - a.prevYaw;
      if (dYaw > Math.PI) dYaw -= Math.PI * 2;
      if (dYaw < -Math.PI) dYaw += Math.PI * 2;
      a.prevYaw = yaw;
      const targetRoll = THREE.MathUtils.clamp((dYaw / Math.max(dt, 0.008)) * 0.12, -0.38, 0.38);
      a.roll += (targetRoll - a.roll) * Math.min(1, dt * 6.0);

      setFishQuaternion(a.heading, a.roll, a.currQuat);

      // Accumulate smooth phase so speed bursts never glitch or reverse tail wave
      a.swimPhase = (a.swimPhase + dt * (5.0 + a.speed * 4.4)) % (Math.PI * 200);
      spAttr.aPhase[a.localIndex] = a.swimPhase;
      spAttr.aFreq[a.localIndex] = 4.5 + a.speed * 4.2;
      spAttr.aAmp[a.localIndex] = 0.025 + Math.min(a.speed * 0.022, 0.055);
    }

    for (const sp of speciesSpecs) {
      sp.geo.attributes.aSwimPhase.needsUpdate = true;
      sp.geo.attributes.aSwimFreq.needsUpdate = true;
      sp.geo.attributes.aSwimAmp.needsUpdate = true;
    }
  }

  /**
   * Zero-allocation render interpolation across fixed 60Hz fish updates.
   */
  function interpolateRender(alpha) {
    const t = THREE.MathUtils.clamp(alpha, 0, 1);
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (a.localIndex >= swimAttrs[a.species].activeCount) continue;
      dummy.position.lerpVectors(a.prevPos, a.pos, t);
      dummy.quaternion.slerpQuaternions(a.prevQuat, a.currQuat, t);
      dummy.scale.setScalar(a.scale);
      dummy.updateMatrix();
      meshes[a.species].setMatrixAt(a.localIndex, dummy.matrix);
    }
    for (let i = 0; i < speciesSpecs.length; i++) {
      meshes[speciesSpecs[i].key].instanceMatrix.needsUpdate = true;
    }
  }

  function getTotalCount() {
    let total = 0;
    for (const sp of speciesSpecs) total += swimAttrs[sp.key].activeCount;
    return total;
  }

  function getDebugSample() {
    return agents
      .filter((a) => a.localIndex < swimAttrs[a.species].activeCount)
      .filter((a) => a.species === 'tang' || a.species === 'angel')
      .sort((a, b) => b.pos.z - a.pos.z)
      .slice(0, 4)
      .map((a) => ({ species: a.species, x: a.pos.x, y: a.pos.y, z: a.pos.z }));
  }

  return {
    meshes,
    agents,
    fleeFromPoint,
    applyWaterCurrent,
    setQualityRatio,
    setCount,
    getTotalCount,
    getDebugSample,
    step,
    interpolateRender,
  };
}
