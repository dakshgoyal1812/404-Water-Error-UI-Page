import * as THREE from 'three';

const MAX_BUBBLES = 96;

/**
 * Rising translucent bubbles spawned from floor vents, seaweed beds, and
 * user-triggered bursts; each bubble wobbles upward and pops at the waterline.
 */
export function createBubbleSystem(scene, waveSim, floorDecor, floatingObjects) {
  const positions = new Float32Array(MAX_BUBBLES * 3);
  const sizes = new Float32Array(MAX_BUBBLES);
  const alphas = new Float32Array(MAX_BUBBLES);

  const bubbles = Array.from({ length: MAX_BUBBLES }, () => ({
    active: false,
    x: 0,
    y: -99,
    z: 0,
    vy: 1.0,
    size: 0.7,
    wobblePhase: Math.random() * Math.PI * 2,
    wobbleFreq: 2.5 + Math.random() * 2.5,
  }));

  let cursor = 0;
  let spawnTimer = 0;
  let maxAllowed = MAX_BUBBLES;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uDpr: { value: Math.min(window.devicePixelRatio || 1, 2) },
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
        gl_PointSize = clamp(aSize * uDpr * (190.0 / max(-mv.z, 1.0)), 2.0, 22.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;

      void main() {
        if (vAlpha <= 0.005) discard;
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c) * 2.0;
        if (r > 1.0) discard;

        // Hollow translucent ring + glossy highlight dot like a real air bubble
        float shell = smoothstep(0.45, 0.88, r) * (1.0 - smoothstep(0.88, 1.0, r));
        float glint = smoothstep(0.32, 0.02, length(c + vec2(0.16, 0.16)));
        float fill = (1.0 - r * r) * 0.14;

        vec3 col = mix(vec3(0.42, 0.92, 0.94), vec3(1.0), clamp(shell * 0.55 + glint, 0.0, 1.0));
        float alpha = clamp((shell * 0.72 + glint * 0.9 + fill) * vAlpha, 0.0, 0.92);
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 24;
  scene.add(points);

  function spawnOne(x, y, z, sizeScale = 1.0) {
    const b = bubbles[cursor];
    cursor = (cursor + 1) % maxAllowed;
    b.active = true;
    b.x = x;
    b.y = y;
    b.z = z;
    b.vy = 0.75 + Math.random() * 0.85;
    b.size = (0.45 + Math.random() * 0.75) * sizeScale;
    b.wobblePhase = Math.random() * Math.PI * 2;
    b.wobbleFreq = 2.4 + Math.random() * 2.6;
  }

  function spawnBurst(count = 22, framing) {
    const halfSpan = framing ? Math.min(framing.right - 0.8, 6.2) : 5.5;
    for (let i = 0; i < count; i++) {
      const bx = (Math.random() - 0.5) * 2 * halfSpan;
      const bz = -1.6 + Math.random() * 2.6;
      const by = floorDecor.getWorldSandY(bx, bz) + 0.08 + Math.random() * 0.35;
      spawnOne(bx, by, bz, 0.8 + Math.random() * 0.5);
    }
  }

  function setMaxCount(n) {
    maxAllowed = THREE.MathUtils.clamp(n, 16, MAX_BUBBLES);
  }

  function setDpr(dpr) {
    mat.uniforms.uDpr.value = dpr;
  }

  function step(dt, framing, time, reducedMotion = false) {
    spawnTimer += dt;
    const spawnInterval = reducedMotion ? 0.55 : 0.24;
    if (spawnTimer >= spawnInterval) {
      spawnTimer = 0;
      const halfSpan = Math.min(framing.right - 0.8, 6.0);
      const rx = (Math.random() - 0.5) * 2 * halfSpan;
      const rz = -1.5 + Math.random() * 2.4;
      const ry = floorDecor.getWorldSandY(rx, rz) + 0.08;
      spawnOne(rx, ry, rz, 0.85);

      // Occasional trailing bubble from submerged floating objects
      if (Math.random() < 0.35 && floatingObjects.length > 0) {
        const obj = floatingObjects[Math.floor(Math.random() * floatingObjects.length)];
        const surfY = waveSim.getHeightAt(obj.mesh.position.x, obj.mesh.position.z);
        if (obj.mesh.position.y < surfY - 0.15) {
          spawnOne(
            obj.mesh.position.x + (Math.random() - 0.5) * 0.7,
            obj.mesh.position.y - 0.35,
            obj.mesh.position.z,
            0.7
          );
        }
      }
    }

    for (let i = 0; i < MAX_BUBBLES; i++) {
      const b = bubbles[i];
      if (!b.active || i >= maxAllowed) {
        positions[i * 3 + 1] = -99;
        alphas[i] = 0;
        sizes[i] = 0;
        continue;
      }

      const surfY = waveSim.getHeightAt(b.x, b.z);
      b.y += b.vy * (reducedMotion ? 0.45 : 1.0) * dt;
      b.x += Math.sin(time * b.wobbleFreq + b.wobblePhase) * 0.22 * dt;

      if (b.y >= surfY - 0.02) {
        b.active = false;
        alphas[i] = 0;
        continue;
      }

      const distToTop = surfY - b.y;
      positions[i * 3] = b.x;
      positions[i * 3 + 1] = b.y;
      positions[i * 3 + 2] = b.z;
      sizes[i] = b.size * (1.0 + Math.max(0, 1.0 - distToTop * 0.3) * 0.22);
      alphas[i] = Math.min(1.0, distToTop * 3.0) * 0.88;
    }

    geo.attributes.position.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }

  return {
    points,
    spawnBurst,
    setMaxCount,
    setDpr,
    step,
  };
}
