import * as THREE from 'three';

const MAX_SPLASH_PARTICLES = 180;

/**
 * Pool of ballistic splash droplets (air) and impact bubble bursts (underwater)
 * spawned whenever a rigid body crosses the water surface.
 */
export function createSplashSystem(scene, waveSim) {
  const positions = new Float32Array(MAX_SPLASH_PARTICLES * 3);
  const sizes = new Float32Array(MAX_SPLASH_PARTICLES);
  const alphas = new Float32Array(MAX_SPLASH_PARTICLES);

  const particles = Array.from({ length: MAX_SPLASH_PARTICLES }, () => ({
    active: false,
    x: 0,
    y: -99,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 1,
    size: 1,
    underwater: false,
  }));

  let cursor = 0;
  let mobileScale = 1.0;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uDpr: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uColor: { value: new THREE.Color('#c8fff9') },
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
        gl_PointSize = clamp(aSize * uDpr * (145.0 / max(-mv.z, 1.0)), 1.0, 18.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vAlpha;

      void main() {
        if (vAlpha <= 0.005) discard;
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c) * 2.0;
        if (r > 1.0) discard;
        float rim = pow(smoothstep(1.0, 0.15, r), 1.4);
        float glint = smoothstep(0.38, 0.0, length(c + vec2(0.14, 0.14)));
        vec3 col = mix(vec3(0.48, 0.92, 0.90), vec3(1.0), glint * 0.85);
        gl_FragColor = vec4(col, vAlpha * rim);
        #include <colorspace_fragment>
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 28;
  scene.add(points);

  function spawnSplash(x, y, z, strength = 1.0) {
    const count = Math.round(THREE.MathUtils.clamp(14 + strength * 16, 10, 32) * mobileScale);
    for (let i = 0; i < count; i++) {
      const p = particles[cursor];
      cursor = (cursor + 1) % MAX_SPLASH_PARTICLES;

      const isAirDrop = i < count * 0.65;
      const spreadX = (Math.random() - 0.5) * (0.9 + strength * 0.65);
      const spreadZ = (Math.random() - 0.5) * 0.7;

      p.active = true;
      p.x = x + spreadX * 0.55;
      p.y = y + (isAirDrop ? 0.05 : -0.12);
      p.z = z + spreadZ * 0.4;
      p.underwater = !isAirDrop;

      if (isAirDrop) {
        p.vx = spreadX * (1.8 + Math.random() * 1.4);
        p.vy = (1.6 + Math.random() * 2.4) * THREE.MathUtils.clamp(strength, 0.55, 1.8);
        p.vz = spreadZ * 1.3;
        p.maxLife = 0.55 + Math.random() * 0.45;
        p.size = 0.65 + Math.random() * 0.75;
      } else {
        p.vx = spreadX * 0.9;
        p.vy = -(0.5 + Math.random() * 0.9) * THREE.MathUtils.clamp(strength, 0.5, 1.4);
        p.vz = spreadZ * 0.7;
        p.maxLife = 0.8 + Math.random() * 0.65;
        p.size = 0.55 + Math.random() * 0.65;
      }
      p.life = 0;
    }
  }

  function step(dt, gravity = 9.81) {
    for (let i = 0; i < MAX_SPLASH_PARTICLES; i++) {
      const p = particles[i];
      if (!p.active) {
        positions[i * 3 + 1] = -99;
        alphas[i] = 0;
        sizes[i] = 0;
        continue;
      }

      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        alphas[i] = 0;
        continue;
      }

      if (p.underwater) {
        // Entrained bubbles decelerate and rise back toward the surface
        p.vx *= Math.exp(-3.4 * dt);
        p.vz *= Math.exp(-3.4 * dt);
        p.vy += (2.4 - p.vy * 2.2) * dt;
        const surfY = waveSim.getHeightAt(p.x, p.z);
        if (p.y > surfY) p.active = false;
      } else {
        p.vy -= gravity * 0.82 * dt;
        p.vx *= Math.exp(-0.6 * dt);
        p.vz *= Math.exp(-0.6 * dt);
        const surfY = waveSim.getHeightAt(p.x, p.z);
        if (p.vy < 0 && p.y < surfY - 0.04) {
          p.active = false;
          continue;
        }
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const t = p.life / p.maxLife;
      positions[i * 3] = p.x;
      positions[i * 3 + 1] = p.y;
      positions[i * 3 + 2] = p.z;
      sizes[i] = p.size * (1.0 - t * 0.35);
      alphas[i] = Math.sin(t * Math.PI) * (p.underwater ? 0.55 : 0.85);
    }

    geo.attributes.position.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }

  function setDpr(dpr) {
    mat.uniforms.uDpr.value = dpr;
  }

  function setQualityScale(scale) {
    mobileScale = THREE.MathUtils.clamp(scale, 0.3, 1.0);
  }

  return {
    points,
    spawnSplash,
    step,
    setDpr,
    setQualityScale,
  };
}
