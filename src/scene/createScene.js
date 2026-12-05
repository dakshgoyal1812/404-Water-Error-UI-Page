import * as THREE from 'three';
import { computeCrossSectionFraming, getCappedDPR, getDprFloor } from '../utils/device.js';

/**
 * Creates the core Three.js renderer, scene, cross-section camera,
 * atmospheric dark backdrop, and calibrated lighting rig.
 */
export function createSceneContext(canvas, initialWaterLevel = 0.45) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  });

  renderer.setPixelRatio(getCappedDPR(window.innerWidth));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Full-resolution transmission on desktop keeps 4-0-4 and glass slabs crystal sharp
  if ('transmissionResolutionScale' in renderer) {
    renderer.transmissionResolutionScale = window.innerWidth <= 768 ? 0.75 : 1.0;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b0c0e');

  const framing = computeCrossSectionFraming(
    window.innerWidth,
    window.innerHeight,
    initialWaterLevel
  );

  const camera = new THREE.PerspectiveCamera(
    framing.fovDeg,
    framing.aspect,
    0.5,
    120
  );
  camera.position.set(0, framing.camY, framing.camZ);
  camera.lookAt(0, framing.targetY, 0);

  // Subtle dark studio backdrop plane behind the tank so upper air blends smoothly into #0b0c0e
  const backdropGeo = new THREE.PlaneGeometry(2, 2);
  const backdropMat = new THREE.ShaderMaterial({
    depthWrite: false,
    depthTest: true,
    uniforms: {
      uTopColor: { value: new THREE.Color('#0b0c0e') },
      uMidColor: { value: new THREE.Color('#0d1015') },
      uGlowColor: { value: new THREE.Color('#10232b') },
      uWaterRatio: { value: initialWaterLevel },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.9999, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uGlowColor;
      uniform float uWaterRatio;
      varying vec2 vUv;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        float y = vUv.y;
        vec3 col = mix(uMidColor, uTopColor, smoothstep(0.32, 0.92, y));
        // Subtle atmospheric depth glow near the waterline horizon
        float horizonGlow = exp(-pow((y - uWaterRatio) * 4.5, 2.0));
        float centerMask = exp(-pow((vUv.x - 0.5) * 1.65, 2.0));
        col = mix(col, uGlowColor, horizonGlow * centerMask * 0.42);
        col += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const backdropMesh = new THREE.Mesh(backdropGeo, backdropMat);
  backdropMesh.frustumCulled = false;
  // Render after opaque sand/water-back/fish/seaweed so early-Z skips hidden lower-half pixels
  backdropMesh.renderOrder = -2;
  scene.add(backdropMesh);

  // Studio + underwater overhead lighting rig
  const hemiLight = new THREE.HemisphereLight('#bfe9f7', '#081b21', 0.72);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#e6f8ff', 2.2);
  keyLight.position.set(2.5, 11.5, 6.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 28;
  keyLight.shadow.camera.left = -9;
  keyLight.shadow.camera.right = 9;
  keyLight.shadow.camera.top = 7;
  keyLight.shadow.camera.bottom = -7;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight('#5eead4', 1.15);
  rimLight.position.set(-4.5, 4.5, -5.0);
  scene.add(rimLight);

  const state = {
    waterLevel: initialWaterLevel,
    framing,
    width: window.innerWidth,
    height: window.innerHeight,
    baseDpr: getCappedDPR(window.innerWidth),
    dprScale: 1.0,
    dpr: getCappedDPR(window.innerWidth),
  };

  function setAdaptiveDprScale(scale) {
    // Resolution is last-resort only; hard floor of 1.5 desktop / 1.25 mobile never violated
    const floor = getDprFloor(state.width);
    const clampedScale = THREE.MathUtils.clamp(scale, 0.85, 1.0);
    const nextDpr = Number(Math.max(floor, state.baseDpr * clampedScale).toFixed(2));
    if (Math.abs(nextDpr - state.dpr) < 0.01 && Math.abs(clampedScale - state.dprScale) < 0.01) {
      return false;
    }
    state.dprScale = clampedScale;
    state.dpr = nextDpr;
    renderer.setPixelRatio(state.dpr);
    renderer.setSize(state.width, state.height, false);
    return true;
  }

  function resize(width = window.innerWidth, height = window.innerHeight, waterLevel = state.waterLevel) {
    const newW = Math.max(width, 1);
    const newH = Math.max(height, 1);
    if (Math.abs(newW - state.width) > 40 || Math.abs(newH - state.height) > 40) {
      state.dprScale = 1.0;
    }
    state.width = newW;
    state.height = newH;
    state.waterLevel = waterLevel;
    state.baseDpr = getCappedDPR(state.width);
    const floor = getDprFloor(state.width);
    state.dpr = Number(Math.max(floor, state.baseDpr * state.dprScale).toFixed(2));

    if ('transmissionResolutionScale' in renderer) {
      renderer.transmissionResolutionScale = state.width <= 768 ? 0.75 : 1.0;
    }

    state.framing = computeCrossSectionFraming(state.width, state.height, waterLevel);

    renderer.setPixelRatio(state.dpr);
    renderer.setSize(state.width, state.height, false);

    camera.fov = state.framing.fovDeg;
    camera.aspect = state.framing.aspect;
    camera.position.set(0, state.framing.camY, state.framing.camZ);
    camera.lookAt(0, state.framing.targetY, 0);
    camera.updateProjectionMatrix();

    backdropMat.uniforms.uWaterRatio.value = waterLevel;
    return state.framing;
  }

  resize(window.innerWidth, window.innerHeight, initialWaterLevel);

  return {
    renderer,
    scene,
    camera,
    backdropMat,
    lights: { hemiLight, keyLight, rimLight },
    state,
    resize,
    setAdaptiveDprScale,
  };
}
