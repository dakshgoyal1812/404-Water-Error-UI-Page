import * as THREE from 'three';

/**
 * Handles pointer/touch raycast picking, spring-joint dragging, pointer-velocity
 * tossing, cursor states (grab/grabbing), and subtle splash camera nudges.
 */
export function createGrabController(canvas, camera, physics, floatingObjects, options = {}) {
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const hitPointWorld = new THREE.Vector3();
  const targetPointWorld = new THREE.Vector3();
  const tmpLocal = new THREE.Vector3();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const grabPointWorld = new THREE.Vector3();

  const pickables = floatingObjects.map((o) => o.mesh);

  let activeDrag = null;
  let hoveredId = null;
  const pointerWorld = new THREE.Vector3(0, 0, 0);
  let pointerInside = false;

  // Camera haptic nudge state on big splashes
  let nudgeOffset = new THREE.Vector2(0, 0);
  let nudgeVel = new THREE.Vector2(0, 0);

  function updatePointerNdc(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;

    raycaster.setFromCamera(pointerNdc, camera);
    dragPlane.set(new THREE.Vector3(0, 0, 1), -(activeDrag ? activeDrag.planeZ : 0));
    raycaster.ray.intersectPlane(dragPlane, targetPointWorld);
    pointerWorld.copy(targetPointWorld);
  }

  function findHitEntry(clientX, clientY) {
    updatePointerNdc(clientX, clientY);
    const hits = raycaster.intersectObjects(pickables, true);
    for (const hit of hits) {
      let obj = hit.object;
      while (obj && !obj.userData?.floatingId) {
        obj = obj.parent;
      }
      const id = obj?.userData?.floatingId;
      if (id) {
        const entry = physics.getEntryById(id);
        if (entry) {
          return { entry, point: hit.point.clone() };
        }
      }
    }
    return null;
  }

  function setCursor(mode) {
    if (mode === 'grabbing') {
      canvas.style.cursor = 'grabbing';
      document.body.style.cursor = 'grabbing';
    } else if (mode === 'grab') {
      canvas.style.cursor = 'grab';
      document.body.style.cursor = '';
    } else {
      canvas.style.cursor = '';
      document.body.style.cursor = '';
    }
  }

  function onPointerDown(e) {
    if (e.target !== canvas) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;

    pointerInside = true;
    const hit = findHitEntry(e.clientX, e.clientY);
    if (!hit) return;

    const { entry, point } = hit;
    const body = entry.body;
    const p = body.translation();
    const r = body.rotation();
    tmpPos.set(p.x, p.y, p.z);
    tmpQuat.set(r.x, r.y, r.z, r.w);

    // Local point where user grabbed the object
    tmpLocal.copy(point).sub(tmpPos).applyQuaternion(tmpQuat.clone().invert());

    activeDrag = {
      id: entry.id,
      entry,
      pointerId: e.pointerId,
      localAnchor: tmpLocal.clone(),
      planeZ: point.z,
      downTime: performance.now(),
      downX: e.clientX,
      downY: e.clientY,
      samples: [{ x: point.x, y: point.y, t: performance.now() }],
    };

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events without active pointer
    }

    setCursor('grabbing');
    updatePointerNdc(e.clientX, e.clientY);
  }

  function onPointerMove(e) {
    pointerInside = true;
    if (activeDrag && e.pointerId === activeDrag.pointerId) {
      updatePointerNdc(e.clientX, e.clientY);
      const now = performance.now();
      activeDrag.samples.push({ x: targetPointWorld.x, y: targetPointWorld.y, t: now });
      // Keep only last 90ms of motion samples for accurate toss velocity
      while (activeDrag.samples.length > 2 && now - activeDrag.samples[0].t > 90) {
        activeDrag.samples.shift();
      }
      return;
    }

    if (e.target !== canvas) {
      if (hoveredId) {
        hoveredId = null;
        setCursor('default');
      }
      return;
    }

    const hit = findHitEntry(e.clientX, e.clientY);
    if (hit) {
      hoveredId = hit.entry.id;
      setCursor('grab');
    } else if (hoveredId) {
      hoveredId = null;
      setCursor('default');
    }
  }

  function releaseDrag(e) {
    if (!activeDrag) return;
    if (e && e.pointerId !== undefined && e.pointerId !== activeDrag.pointerId) return;

    const { entry, samples, downTime, downX, downY } = activeDrag;
    const now = performance.now();
    const moveDist = e ? Math.hypot(e.clientX - downX, e.clientY - downY) : 999;
    const isClick = moveDist < 7 && now - downTime < 300;

    if (isClick) {
      options.onObjectClick?.(entry.item);
    } else if (samples.length >= 2) {
      const oldest = samples[0];
      const latest = samples[samples.length - 1];
      const dtSec = Math.max((latest.t - oldest.t) * 0.001, 0.016);
      const vx = THREE.MathUtils.clamp((latest.x - oldest.x) / dtSec, -17, 17);
      const vy = THREE.MathUtils.clamp((latest.y - oldest.y) / dtSec, -17, 17);

      const cur = entry.body.linvel();
      entry.body.setLinvel(
        {
          x: vx * 0.85 + cur.x * 0.15,
          y: vy * 0.85 + cur.y * 0.15,
          z: cur.z * 0.4,
        },
        true
      );
      entry.body.applyTorqueImpulse(
        {
          x: (Math.random() - 0.5) * 0.12 * entry.body.mass(),
          y: 0,
          z: -vx * 0.045 * entry.body.mass(),
        },
        true
      );
    }

    try {
      if (e?.pointerId !== undefined) canvas.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    activeDrag = null;
    setCursor(hoveredId ? 'grab' : 'default');
  }

  function onPointerLeave() {
    pointerInside = false;
    if (!activeDrag) {
      hoveredId = null;
      setCursor('default');
    }
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', releaseDrag);
  window.addEventListener('pointercancel', releaseDrag);
  canvas.addEventListener('pointerleave', onPointerLeave);

  function triggerCameraNudge(strength, reducedMotion = false) {
    if (reducedMotion) return;
    const amt = THREE.MathUtils.clamp(strength, 0, 1.4);
    nudgeVel.y -= amt * 0.72;
    nudgeVel.x += (Math.random() - 0.5) * amt * 0.35;
  }

  function step(dt, baseCamY) {
    // Spring-joint pull force while dragging an object
    if (activeDrag) {
      const { entry, localAnchor } = activeDrag;
      const body = entry.body;
      const mass = body.mass();
      const p = body.translation();
      const r = body.rotation();

      tmpPos.set(p.x, p.y, p.z);
      tmpQuat.set(r.x, r.y, r.z, r.w);
      grabPointWorld.copy(localAnchor).applyQuaternion(tmpQuat).add(tmpPos);

      const errX = targetPointWorld.x - grabPointWorld.x;
      const errY = targetPointWorld.y - grabPointWorld.y;
      const errZ = activeDrag.planeZ - grabPointWorld.z;

      const ptVel = body.velocityAtPoint({
        x: grabPointWorld.x,
        y: grabPointWorld.y,
        z: grabPointWorld.z,
      });

      const stiffness = 115.0 * mass;
      const damping = 18.5 * mass;

      const fx = THREE.MathUtils.clamp(errX * stiffness - ptVel.x * damping, -240 * mass, 240 * mass);
      const fy = THREE.MathUtils.clamp(errY * stiffness - ptVel.y * damping, -240 * mass, 240 * mass);
      const fz = THREE.MathUtils.clamp(errZ * stiffness * 0.5 - ptVel.z * damping, -80 * mass, 80 * mass);

      body.addForceAtPoint(
        { x: fx, y: fy, z: fz },
        { x: grabPointWorld.x, y: grabPointWorld.y, z: grabPointWorld.z },
        true
      );
      // Slight damping boost while held so object doesn't spin wildly on spring
      body.setLinearDamping(3.8);
      body.setAngularDamping(5.2);
    }

    // Damped spring camera nudge on big splashes
    const camK = 140;
    const camC = 16;
    const ax = -camK * nudgeOffset.x - camC * nudgeVel.x;
    const ay = -camK * nudgeOffset.y - camC * nudgeVel.y;
    nudgeVel.x += ax * dt;
    nudgeVel.y += ay * dt;
    nudgeOffset.x = THREE.MathUtils.clamp(nudgeOffset.x + nudgeVel.x * dt, -0.14, 0.14);
    nudgeOffset.y = THREE.MathUtils.clamp(nudgeOffset.y + nudgeVel.y * dt, -0.14, 0.14);

    camera.position.x = nudgeOffset.x;
    camera.position.y = baseCamY + nudgeOffset.y;
  }

  function getGrabbedId() {
    return activeDrag?.id ?? null;
  }

  function getPointerWorld() {
    return { x: pointerWorld.x, y: pointerWorld.y, active: pointerInside || Boolean(activeDrag) };
  }

  return {
    step,
    triggerCameraNudge,
    getGrabbedId,
    getPointerWorld,
    dispose() {
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', releaseDrag);
      window.removeEventListener('pointercancel', releaseDrag);
      canvas.removeEventListener('pointerleave', onPointerLeave);
    },
  };
}
