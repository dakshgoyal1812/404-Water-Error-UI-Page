import * as THREE from 'three';

export const MAX_RIPPLES = 8;

/**
 * Shared wave & slosh state used by water shaders, physics buoyancy, and splash triggers.
 * Keeping the wave formula identical between GLSL and JS ensures seamless alignment
 * at the cross-section waterline and accurate object buoyancy.
 */
export function createWaveSimulation(initialWaterLevel = 0.45) {
  const ripples = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, -999, 0));
  let rippleCursor = 0;

  const uniforms = {
    uTime: { value: 0 },
    uWaveAmp: { value: 1.0 },
    uBaseWaterY: { value: 0.0 },
    uSloshTilt: { value: 0.0 },
    uSloshPhase: { value: 0.0 },
    uSloshAmp: { value: 0.0 },
    uRipples: { value: ripples },
  };

  const state = {
    waterLevel: initialWaterLevel,
    waveAmplitude: 1.0,
    worldHeight: 10.0,
    reducedMotion: false,
    sloshVel: 0,
    sloshAngle: 0,
    sloshBoost: 0,
  };

  function setFraming(framing, waterLevel = state.waterLevel) {
    state.worldHeight = framing.worldHeight;
    state.waterLevel = waterLevel;
    uniforms.uBaseWaterY.value = (waterLevel - 0.45) * framing.worldHeight;
  }

  function setWaterLevel(level) {
    state.waterLevel = THREE.MathUtils.clamp(level, 0.2, 0.72);
    uniforms.uBaseWaterY.value = (state.waterLevel - 0.45) * state.worldHeight;
  }

  function setWaveAmplitude(amp) {
    state.waveAmplitude = THREE.MathUtils.clamp(amp, 0.0, 2.5);
  }

  function setReducedMotion(enabled) {
    state.reducedMotion = !!enabled;
  }

  function addRipple(x, z = 0, strength = 0.35) {
    if (state.reducedMotion) strength *= 0.25;
    const clamped = THREE.MathUtils.clamp(strength, 0.05, 0.85);
    ripples[rippleCursor].set(x, z, uniforms.uTime.value, clamped);
    rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
  }

  function applySloshImpulse(horizontalAccel) {
    if (state.reducedMotion) return;
    state.sloshVel += THREE.MathUtils.clamp(horizontalAccel, -16, 16) * 0.075;
    state.sloshBoost = Math.min(state.sloshBoost + Math.abs(horizontalAccel) * 0.075, 1.5);
  }

  function step(dt) {
    uniforms.uTime.value += dt;

    // Damped spring oscillator for water slosh tilt
    const stiffness = 11.5;
    const damping = 1.65;
    const accel = -stiffness * state.sloshAngle - damping * state.sloshVel;
    state.sloshVel += accel * dt;
    state.sloshAngle = THREE.MathUtils.clamp(state.sloshAngle + state.sloshVel * dt, -0.35, 0.35);
    state.sloshBoost = Math.max(0, state.sloshBoost - dt * 0.58);

    const motionScale = state.reducedMotion ? 0.22 : 1.0;
    uniforms.uWaveAmp.value = (state.waveAmplitude + state.sloshBoost) * motionScale;
    uniforms.uSloshTilt.value = state.sloshAngle * motionScale;
    uniforms.uSloshAmp.value = state.sloshBoost * motionScale;
  }

  /**
   * Mirrors the GLSL wave height equation at (x, z).
   */
  function getHeightAt(x, z = 0) {
    const t = uniforms.uTime.value;
    const amp = uniforms.uWaveAmp.value;
    const base = uniforms.uBaseWaterY.value;

    let h =
      Math.sin(x * 0.78 + z * 0.28 + t * 1.38) * 0.056 +
      Math.sin(x * 1.48 - z * 0.62 - t * 1.85) * 0.032 +
      Math.cos(x * 2.45 + z * 1.05 + t * 2.40) * 0.016 +
      Math.sin(x * 3.70 - z * 1.75 + t * 3.10) * 0.008 +
      Math.sin(x * 0.36 - t * 0.82) * 0.042;

    h *= amp;

    // Traveling splash ripples
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const r = ripples[i];
      const age = t - r.z;
      if (age >= 0 && age < 4.5 && r.w > 0.001) {
        const dist = Math.hypot(x - r.x, z - r.y);
        const radius = age * 3.1;
        const env = Math.exp(-Math.pow((dist - radius) * 0.85, 2.0)) * Math.exp(-age * 1.25);
        h += Math.cos((dist - radius) * 3.6) * env * r.w * 0.34;
      }
    }

    // Slosh tilt across the tank width
    h += uniforms.uSloshTilt.value * x * 0.22;

    return base + h;
  }

  return {
    uniforms,
    state,
    setFraming,
    setWaterLevel,
    setWaveAmplitude,
    setReducedMotion,
    addRipple,
    applySloshImpulse,
    step,
    getHeightAt,
  };
}

/**
 * Shared GLSL snippet matching `getHeightAt` in JS.
 */
export const WAVE_GLSL_SNIPPET = /* glsl */ `
  uniform float uTime;
  uniform float uWaveAmp;
  uniform float uBaseWaterY;
  uniform float uSloshTilt;
  uniform vec4 uRipples[${MAX_RIPPLES}];

  float evalWaveHeight(vec2 xz) {
    float x = xz.x;
    float z = xz.y;
    float t = uTime;

    float h =
      sin(x * 0.78 + z * 0.28 + t * 1.38) * 0.056 +
      sin(x * 1.48 - z * 0.62 - t * 1.85) * 0.032 +
      cos(x * 2.45 + z * 1.05 + t * 2.40) * 0.016 +
      sin(x * 3.70 - z * 1.75 + t * 3.10) * 0.008 +
      sin(x * 0.36 - t * 0.82) * 0.042;

    h *= uWaveAmp;

    for (int i = 0; i < ${MAX_RIPPLES}; i++) {
      vec4 r = uRipples[i];
      float age = t - r.z;
      if (age >= 0.0 && age < 4.5 && r.w > 0.001) {
        float dist = length(xz - r.xy);
        float radius = age * 3.1;
        float env = exp(-pow((dist - radius) * 0.85, 2.0)) * exp(-age * 1.25);
        h += cos((dist - radius) * 3.6) * env * r.w * 0.34;
      }
    }

    h += uSloshTilt * x * 0.22;
    return uBaseWaterY + h;
  }
`;
