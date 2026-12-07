import * as THREE from 'three';

/**
 * Creates subtle underwater volumetric light shafts ("god-rays") descending
 * from the animated water surface toward the sand bed.
 */
export function createGodRays(scene, waveSim, framing) {
  const group = new THREE.Group();
  group.name = 'god-rays';

  const rayConfigs = [
    { x: -5.2, z: -2.0, width: 2.2, tilt: 0.16, phase: 0.3, strength: 0.75 },
    { x: -2.1, z: -1.3, width: 2.8, tilt: 0.14, phase: 1.7, strength: 1.0 },
    { x: 0.8, z: -2.4, width: 3.1, tilt: 0.13, phase: 3.1, strength: 0.9 },
    { x: 3.6, z: -1.6, width: 2.4, tilt: 0.15, phase: 4.5, strength: 0.82 },
    { x: 6.1, z: -2.2, width: 2.0, tilt: 0.17, phase: 5.4, strength: 0.65 },
  ];

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: waveSim.uniforms.uTime,
      uBaseWaterY: waveSim.uniforms.uBaseWaterY,
      uFloorY: { value: framing.floorY },
      uRayColor: { value: new THREE.Color('#66e8dc') },
      uOpacityScale: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aStrength;
      attribute float aTilt;

      uniform float uTime;
      uniform float uBaseWaterY;
      uniform float uFloorY;

      varying vec2 vUv;
      varying float vStrength;
      varying float vPhase;

      void main() {
        vUv = uv;
        vStrength = aStrength;
        vPhase = aPhase;

        vec3 pos = position;
        float waterHeight = max(uBaseWaterY - uFloorY + 0.35, 1.0);
        // Stretch ray from surface (uv.y = 1) down to floor (uv.y = 0)
        float worldY = mix(uFloorY + 0.15, uBaseWaterY - 0.04, uv.y);
        pos.y = worldY;

        // Widen slightly as beam descends + slant subtly with sunlight angle
        float descend = 1.0 - uv.y;
        pos.x *= 1.0 + descend * 0.65;
        pos.x += descend * waterHeight * aTilt;
        pos.x += sin(uTime * 0.55 + aPhase) * 0.25 * descend;

        vec4 worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uRayColor;
      uniform float uOpacityScale;

      varying vec2 vUv;
      varying float vStrength;
      varying float vPhase;

      void main() {
        // Soft horizontal bell falloff so beam edges are completely invisible
        float horiz = sin(vUv.x * 3.14159265);
        horiz = pow(max(horiz, 0.0), 2.4);

        // Internal shimmering light curtains
        float curtain = 0.65 + 0.35 * sin(vUv.x * 11.0 + uTime * 0.85 + vPhase);

        // Smooth vertical fade near water surface and floor
        float topFade = smoothstep(1.0, 0.82, vUv.y);
        float bottomFade = pow(smoothstep(0.0, 0.78, vUv.y), 1.35);

        float alpha = horiz * curtain * topFade * bottomFade * vStrength * 0.095 * uOpacityScale;
        gl_FragColor = vec4(uRayColor, alpha);
        #include <colorspace_fragment>
      }
    `,
  });

  const geo = new THREE.PlaneGeometry(1, 1, 1, 1);
  // Shift geometry y from [-0.5, 0.5] to [0, 1] so uv.y matches
  geo.translate(0, 0.5, 0);

  const count = rayConfigs.length;
  const instanced = new THREE.InstancedMesh(geo, mat, count);
  instanced.frustumCulled = false;
  instanced.renderOrder = 26;

  const aPhase = new Float32Array(count);
  const aStrength = new Float32Array(count);
  const aTilt = new Float32Array(count);
  const dummy = new THREE.Object3D();

  rayConfigs.forEach((cfg, i) => {
    dummy.position.set(cfg.x, 0, cfg.z);
    dummy.scale.set(cfg.width, 1, 1);
    dummy.updateMatrix();
    instanced.setMatrixAt(i, dummy.matrix);

    aPhase[i] = cfg.phase;
    aStrength[i] = cfg.strength;
    aTilt[i] = cfg.tilt;
  });

  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(aPhase, 1));
  geo.setAttribute('aStrength', new THREE.InstancedBufferAttribute(aStrength, 1));
  geo.setAttribute('aTilt', new THREE.InstancedBufferAttribute(aTilt, 1));
  instanced.instanceMatrix.needsUpdate = true;

  group.add(instanced);
  scene.add(group);

  function setFloorY(floorY) {
    mat.uniforms.uFloorY.value = floorY;
  }

  function setEnabled(enabled) {
    group.visible = !!enabled;
  }

  return {
    group,
    instanced,
    material: mat,
    setFloorY,
    setEnabled,
  };
}
