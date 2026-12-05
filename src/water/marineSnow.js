import * as THREE from 'three';

const MAX_SNOW = 96;

/**
 * Suspended underwater "marine snow" specks drifting slowly with subtle water currents
 * and slosh impulses, clipped cleanly inside [floorY, waveY].
 */
export function createMarineSnow(scene, waveSim, floorDecor, initialFraming) {
  const positions = new Float32Array(MAX_SNOW * 3);
  const sizes = new Float32Array(MAX_SNOW);
  const alphas = new Float32Array(MAX_SNOW);

  const specks = Array.from({ length: MAX_SNOW }, () => ({
    x: (Math.random() - 0.5) * 18,
    y: initialFraming.floorY + 0.5 + Math.random() * 3.5,
    z: -2.6 + Math.random() * 4.4,
    phase: Math.random() * Math.PI * 2,
    driftX: (Math.random() - 0.5) * 0.14,
    driftY: 0.03 + Math.random() * 0.06,
    size: 0.45 + Math.random() * 0.65,
  }));

  let activeCount = MAX_SNOW;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uDpr: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
      uTime: waveSim.uniforms.uTime,
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;
      uniform float uDpr;
      varying float vAlpha;

      void main() {
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uDpr * (92.0 / max(-mv.z, 1.0)), 1.0, 5.5);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.004) discard;
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c) * 2.0;
        if (r > 1.0) discard;
        float soft = smoothstep(1.0, 0.0, r);
        gl_FragColor = vec4(0.76, 0.96, 0.96, vAlpha * soft);
        #include <colorspace_fragment>
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 12;
  scene.add(points);

  function setCount(n) {
    activeCount = THREE.MathUtils.clamp(n, 20, MAX_SNOW);
  }

  function setDpr(dpr) {
    mat.uniforms.uDpr.value = dpr;
  }

  function step(dt, framing, time, reducedMotion = false) {
    const halfW = framing.worldWidth * 0.52;
    const motion = reducedMotion ? 0.25 : 1.0;

    for (let i = 0; i < MAX_SNOW; i++) {
      if (i >= activeCount) {
        alphas[i] = 0;
        continue;
      }
      const s = specks[i];
      s.x += (s.driftX + Math.sin(time * 0.65 + s.phase) * 0.06 - waveSim.state.sloshAngle * 0.4) * motion * dt;
      s.y += (s.driftY + Math.cos(time * 0.48 + s.phase) * 0.03) * motion * dt;

      const surfY = waveSim.getHeightAt(s.x, s.z) - 0.14;
      const sandY = floorDecor.getWorldSandY(s.x, s.z) + 0.18;

      if (s.x < -halfW) s.x = halfW;
      if (s.x > halfW) s.x = -halfW;
      if (s.y > surfY) s.y = sandY + Math.random() * 0.35;
      if (s.y < sandY) s.y = sandY + 0.15;

      positions[i * 3] = s.x;
      positions[i * 3 + 1] = s.y;
      positions[i * 3 + 2] = s.z;
      sizes[i] = s.size;
      const pulse = 0.6 + 0.4 * Math.sin(time * 1.4 + s.phase);
      alphas[i] = 0.26 * pulse;
    }

    geo.attributes.position.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }

  return {
    points,
    setCount,
    setDpr,
    step,
  };
}
