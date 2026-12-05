import * as THREE from 'three';

/**
 * Articulated orange sand crab anchored around 22-25% of viewport width:
 * scuttles sideways in short bursts, pauses, waves claws, avoids rocks,
 * and reacts to falling digits or pointer proximity while staying on the sand.
 */
export function createCrab(scene, floorDecor, initialFraming, maxAnisotropy = 16) {
  const root = new THREE.Group();
  root.name = 'orange-crab';
  root.scale.setScalar(1.38);

  const shellMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#dc4e12'),
    roughness: 0.34,
    metalness: 0.06,
    clearcoat: 0.45,
    clearcoatRoughness: 0.16,
  });

  const clawMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#fa7618'),
    roughness: 0.30,
    metalness: 0.05,
    clearcoat: 0.4,
    clearcoatRoughness: 0.18,
  });

  const eyeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#070b10'),
    roughness: 0.08,
    metalness: 0.25,
  });

  // Sculpted carapace body
  const shellGeo = new THREE.SphereGeometry(0.24, 32, 22);
  shellGeo.scale(1.36, 0.56, 1.02);
  const shell = new THREE.Mesh(shellGeo, shellMat);
  shell.position.y = 0.16;
  shell.castShadow = true;
  shell.receiveShadow = true;
  root.add(shell);

  // Two eyestalks + glossy eyes
  [-0.1, 0.1].forEach((ex) => {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.095, 12), clawMat);
    stalk.position.set(ex, 0.27, 0.15);
    stalk.rotation.x = 0.22;
    root.add(stalk);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 12), eyeMat);
    eye.position.set(ex, 0.32, 0.17);
    root.add(eye);
  });

  // Prominent raised left & right pincer arms (matching reference crab pose)
  const claws = [];
  [-1, 1].forEach((side) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.25, 0.17, 0.14);

    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.14, 8, 14), clawMat);
    fore.rotation.z = -side * 0.35;
    fore.position.set(side * 0.07, 0.08, 0.05);
    armPivot.add(fore);

    const pincerBase = new THREE.Mesh(new THREE.SphereGeometry(0.074, 18, 14), clawMat);
    pincerBase.scale.set(0.95, 1.32, 0.85);
    pincerBase.position.set(side * 0.11, 0.19, 0.09);
    armPivot.add(pincerBase);

    const upperJaw = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.12, 14), clawMat);
    upperJaw.rotation.z = side * 0.55;
    upperJaw.position.set(side * 0.08, 0.27, 0.1);
    armPivot.add(upperJaw);

    root.add(armPivot);
    claws.push({ armPivot, upperJaw, side });
  });

  // 8 jointed walking legs (4 per side)
  const legs = [];
  const legZOffsets = [0.09, 0.03, -0.04, -0.11];
  [-1, 1].forEach((side) => {
    legZOffsets.forEach((lz, idx) => {
      const legPivot = new THREE.Group();
      legPivot.position.set(side * 0.22, 0.14, lz);

      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.016, 0.19, 12), shellMat);
      upper.rotation.z = -side * 0.92;
      upper.position.set(side * 0.095, -0.02, 0);
      legPivot.add(upper);

      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.007, 0.20, 12), clawMat);
      tip.rotation.z = side * 0.24;
      tip.position.set(side * 0.185, -0.125, 0);
      legPivot.add(tip);

      root.add(legPivot);
      legs.push({ legPivot, side, idx });
    });
  });

  // Soft contact shadow directly under crab on sand
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const sCtx = shadowCanvas.getContext('2d');
  const sGrad = sCtx.createRadialGradient(128, 128, 16, 128, 128, 120);
  sGrad.addColorStop(0, 'rgba(3, 14, 16, 0.65)');
  sGrad.addColorStop(1, 'rgba(3, 14, 16, 0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 256, 256);
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  shadowTex.colorSpace = THREE.SRGBColorSpace;
  shadowTex.anisotropy = maxAnisotropy;
  shadowTex.generateMipmaps = true;
  shadowTex.minFilter = THREE.LinearMipmapLinearFilter;
  shadowTex.magFilter = THREE.LinearFilter;
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.84, 0.6),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  shadowPlane.rotation.x = -Math.PI * 0.5;
  shadowPlane.position.y = -0.015;
  root.add(shadowPlane);

  scene.add(root);

  // Start around ~23% of viewport width like the reference frame
  const startX = (0.235 - 0.5) * initialFraming.worldWidth;
  const state = {
    x: startX,
    z: 0.72,
    dir: 1,
    speed: 0.85,
    moving: true,
    timer: 1.6,
    walkPhase: 0,
    idleTime: 0,
    startleTimer: 0,
  };

  function placeOnSand() {
    const sandY = floorDecor.getWorldSandY(state.x, state.z);
    const sxL = floorDecor.getWorldSandY(state.x - 0.2, state.z);
    const sxR = floorDecor.getWorldSandY(state.x + 0.2, state.z);
    const szB = floorDecor.getWorldSandY(state.x, state.z - 0.2);
    const szF = floorDecor.getWorldSandY(state.x, state.z + 0.2);

    root.position.set(state.x, sandY + 0.04, state.z);
    root.rotation.z = Math.atan2(sxR - sxL, 0.4) * 0.75;
    root.rotation.x = Math.atan2(szB - szF, 0.4) * 0.75;
  }
  placeOnSand();

  function reactToImpulse(sourceX) {
    state.dir = state.x >= sourceX ? 1 : -1;
    state.moving = true;
    state.startleTimer = 1.4;
    state.timer = 1.4;
    state.speed = 1.75;
  }

  function step(dt, framing, reducedMotion = false, pointerWorld = null) {
    state.idleTime += dt;
    state.timer -= dt;
    state.startleTimer = Math.max(0, state.startleTimer - dt);

    // Home patrol corridor stays around 14%-36% of viewport width (still roams smoothly)
    const homeMinX = Math.max(framing.left + 1.2, (0.14 - 0.5) * framing.worldWidth);
    const homeMaxX = Math.min(framing.right - 1.2, (0.38 - 0.5) * framing.worldWidth);

    // React if pointer swoops down near the crab
    if (pointerWorld?.active && state.startleTimer <= 0) {
      const sandY = floorDecor.getWorldSandY(state.x, state.z);
      const pd = Math.hypot(pointerWorld.x - state.x, pointerWorld.y - sandY);
      if (pd < 1.8) {
        reactToImpulse(pointerWorld.x);
      }
    }

    if (state.timer <= 0) {
      state.moving = !state.moving;
      if (state.moving) {
        state.timer = 0.85 + Math.random() * 1.6;
        if (Math.random() < 0.5) state.dir *= -1;
        state.speed = (0.75 + Math.random() * 0.55) * (reducedMotion ? 0.35 : 1.0);
      } else {
        state.timer = 1.1 + Math.random() * 2.0;
      }
    }

    if (state.moving) {
      let nextX = state.x + state.dir * state.speed * dt;
      let nextZ = state.z + Math.sin(state.idleTime * 0.9) * 0.06 * dt;

      if (nextX < homeMinX) {
        nextX = homeMinX;
        state.dir = 1;
      } else if (nextX > homeMaxX) {
        nextX = homeMaxX;
        state.dir = -1;
      }

      for (const rock of floorDecor.rockObstacles) {
        const dx = nextX - rock.x;
        const dz = nextZ - rock.z;
        const dist = Math.hypot(dx, dz);
        const minClear = rock.radius + 0.48;
        if (dist < minClear && dist > 0.001) {
          const push = minClear - dist;
          nextZ += (dz >= 0 ? 1 : -1) * push * 0.85;
          if (Math.abs(dz) < rock.radius * 0.5) {
            state.dir = dx >= 0 ? 1 : -1;
            nextX += state.dir * push * 0.6;
          }
        }
      }

      state.x = THREE.MathUtils.clamp(nextX, homeMinX, homeMaxX);
      state.z = THREE.MathUtils.clamp(nextZ, -0.35, 1.35);
      state.walkPhase += dt * state.speed * 18.0;
    }

    state.x = THREE.MathUtils.clamp(state.x, homeMinX, homeMaxX);
    placeOnSand();

    const legAmp = state.moving ? 0.26 : 0.03;
    for (const leg of legs) {
      const alt = (leg.idx % 2 === 0 ? 0 : Math.PI) + (leg.side < 0 ? Math.PI * 0.5 : 0);
      leg.legPivot.rotation.z = Math.sin(state.walkPhase + alt) * legAmp;
      leg.legPivot.rotation.y = Math.cos(state.walkPhase + alt) * legAmp * 0.55;
    }

    // Wave one claw prominently while paused, both gently snapping
    const clawSpeed = reducedMotion ? 0.9 : 2.6;
    for (const c of claws) {
      const waveBias = !state.moving && c.side > 0 ? 0.25 * Math.sin(state.idleTime * 4.2) : 0;
      const wave = Math.sin(state.idleTime * clawSpeed + c.side * 1.1) * 0.14 + waveBias;
      c.armPivot.rotation.x = -0.06 + wave;
      c.armPivot.rotation.z = c.side * (waveBias * 0.45);
      c.upperJaw.rotation.z = c.side * (0.48 + Math.max(0, Math.sin(state.idleTime * 5.0 + c.side)) * 0.28);
    }
  }

  return {
    root,
    state,
    reactToImpulse,
    step,
  };
}
