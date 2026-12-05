import * as THREE from 'three';

/**
 * Monitors browser window movement (window.screenX / screenY) and mobile
 * DeviceMotion accelerometer events, converting filtered acceleration into
 * water slosh impulses and horizontal forces on all floating bodies.
 */
export function createWindowShakeController(waveSim, physics, options = {}) {
  let initialized = false;
  let prevScreenX = window.screenX ?? window.screenLeft ?? 0;
  let prevScreenY = window.screenY ?? window.screenTop ?? 0;

  let smoothVelX = 0;
  let smoothVelY = 0;
  let prevSmoothVelX = 0;
  let prevSmoothVelY = 0;
  let smoothAccelX = 0;
  let smoothAccelY = 0;

  // Synthetic shake pulse (triggered by "Shake window" button or devicemotion)
  let simShakeTimer = 0;
  let simShakeIntensity = 0;
  let motionRippleCooldown = 0;

  // Low-pass gravity estimate for devicemotion fallback when linear acceleration isn't isolated
  let gravX = 0;
  let gravY = 0;
  let hasDeviceMotion = false;
  let deviceMotionAccelX = 0;
  let deviceMotionAccelY = 0;

  function onDeviceMotion(e) {
    hasDeviceMotion = true;
    const acc = e.acceleration;
    if (acc && (acc.x !== null || acc.y !== null)) {
      deviceMotionAccelX = THREE.MathUtils.clamp((acc.x || 0) * 1.6, -18, 18);
      deviceMotionAccelY = THREE.MathUtils.clamp((acc.y || 0) * 1.4, -18, 18);
      return;
    }
    const raw = e.accelerationIncludingGravity;
    if (raw) {
      gravX = gravX * 0.85 + (raw.x || 0) * 0.15;
      gravY = gravY * 0.85 + (raw.y || 0) * 0.15;
      deviceMotionAccelX = THREE.MathUtils.clamp(((raw.x || 0) - gravX) * 1.5, -18, 18);
      deviceMotionAccelY = THREE.MathUtils.clamp(((raw.y || 0) - gravY) * 1.3, -18, 18);
    }
  }

  window.addEventListener('devicemotion', onDeviceMotion, { passive: true });

  async function requestMotionPermissionIfNeeded() {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      try {
        await DeviceMotionEvent.requestPermission();
      } catch {
        // user declined or non-gesture context
      }
    }
  }

  /**
   * Simulates shaking the browser window back and forth for ~0.65 seconds.
   */
  function simulateShake(intensity = 1.0) {
    simShakeTimer = 0.65;
    simShakeIntensity = THREE.MathUtils.clamp(intensity, 0.3, 1.6);
  }

  function step(dt, reducedMotion = false) {
    const sx = window.screenX ?? window.screenLeft ?? 0;
    const sy = window.screenY ?? window.screenTop ?? 0;

    if (!initialized) {
      prevScreenX = sx;
      prevScreenY = sy;
      initialized = true;
      return { accelX: 0, accelY: 0, sloshActive: false };
    }

    const dx = sx - prevScreenX;
    const dy = sy - prevScreenY;
    prevScreenX = sx;
    prevScreenY = sy;

    // Guard against abrupt jumps (tab restore, monitor snap, display sleep)
    const saneDelta = Math.abs(dx) < 380 && Math.abs(dy) < 380;
    const rawVelX = saneDelta ? dx / Math.max(dt, 0.008) : 0;
    const rawVelY = saneDelta ? dy / Math.max(dt, 0.008) : 0;

    // Exponential low-pass filter on velocity
    const velAlpha = 1 - Math.exp(-16 * dt);
    smoothVelX += (rawVelX - smoothVelX) * velAlpha;
    smoothVelY += (rawVelY - smoothVelY) * velAlpha;

    // Differentiate to pixel acceleration and normalize to world slosh units
    const instAccX = (smoothVelX - prevSmoothVelX) / Math.max(dt, 0.008);
    const instAccY = (smoothVelY - prevSmoothVelY) / Math.max(dt, 0.008);
    prevSmoothVelX = smoothVelX;
    prevSmoothVelY = smoothVelY;

    const accAlpha = 1 - Math.exp(-12 * dt);
    smoothAccelX += (instAccX * 0.0014 - smoothAccelX) * accAlpha;
    smoothAccelY += (instAccY * 0.0012 - smoothAccelY) * accAlpha;

    let combinedX = THREE.MathUtils.clamp(smoothAccelX, -14, 14);
    let combinedY = THREE.MathUtils.clamp(smoothAccelY, -14, 14);

    if (hasDeviceMotion) {
      combinedX += deviceMotionAccelX * 0.55;
      combinedY += deviceMotionAccelY * 0.45;
      deviceMotionAccelX *= Math.exp(-6 * dt);
      deviceMotionAccelY *= Math.exp(-6 * dt);
    }

    // Add simulated shake wave when button clicked
    if (simShakeTimer > 0) {
      simShakeTimer = Math.max(0, simShakeTimer - dt);
      const decay = simShakeTimer / 0.65;
      const osc = Math.sin((0.65 - simShakeTimer) * 24.0) * 11.5 * simShakeIntensity * decay;
      combinedX += osc;
      combinedY += Math.cos((0.65 - simShakeTimer) * 18.0) * 3.5 * simShakeIntensity * decay;
    }

    if (reducedMotion) {
      combinedX *= 0.15;
      combinedY *= 0.15;
    }

    // Apply deadzone so tiny OS subpixel jitter never stirs idle water
    const mag = Math.hypot(combinedX, combinedY);
    motionRippleCooldown = Math.max(0, motionRippleCooldown - dt);

    if (mag > 0.45) {
      // Negative screen acceleration pushes water inside tank in opposite inertial direction
      const inertialX = THREE.MathUtils.clamp(-combinedX, -14, 14);
      waveSim.applySloshImpulse(inertialX * dt * 10.5);
      physics.applySloshForce(inertialX * dt * 22.0);

      if (Math.abs(combinedY) > 2.2 && motionRippleCooldown <= 0) {
        waveSim.addRipple((Math.random() - 0.5) * 3.0, 0, THREE.MathUtils.clamp(Math.abs(combinedY) * 0.04, 0.15, 0.45));
        motionRippleCooldown = 0.24;
      }
      options.onShake?.(mag);
    }

    return {
      accelX: combinedX,
      accelY: combinedY,
      sloshActive: mag > 0.45,
    };
  }

  return {
    step,
    simulateShake,
    requestMotionPermissionIfNeeded,
    dispose() {
      window.removeEventListener('devicemotion', onDeviceMotion);
    },
  };
}
