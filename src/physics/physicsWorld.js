import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * Samples points from a Three.js BufferGeometry to build a clean convex hull for Rapier.
 */
function extractSampledHullPoints(geometry, maxPoints = 220) {
  const pos = geometry.attributes.position;
  const total = pos.count;
  const stride = Math.max(1, Math.floor(total / maxPoints));
  const out = [];
  for (let i = 0; i < total; i += stride) {
    out.push(pos.getX(i), pos.getY(i), pos.getZ(i));
  }
  return new Float32Array(out);
}

/**
 * Computes local buoyancy sample points across an object's bounding box so
 * submerged orientation produces realistic restoring torques and wave rocking.
 */
function buildBuoyancySamplePoints(box) {
  const min = box.min;
  const max = box.max;
  const cx = (min.x + max.x) * 0.5;
  const cy = (min.y + max.y) * 0.5;
  const cz = (min.z + max.z) * 0.5;
  const sx = (max.x - min.x) * 0.34;
  const sy = (max.y - min.y) * 0.38;

  // Keep buoyancy points centered vertically/horizontally with gentle keel bias so slabs don't tip flat
  return [
    new THREE.Vector3(cx - sx, cy - sy, cz),
    new THREE.Vector3(cx + sx, cy - sy, cz),
    new THREE.Vector3(cx - sx, cy + sy, cz),
    new THREE.Vector3(cx + sx, cy + sy, cz),
    new THREE.Vector3(cx, cy, cz),
  ];
}

/**
 * Computes resting world X/Y/Z for an object from viewport percentage and framing.
 */
export function getObjectRestPosition(item, framing) {
  const compact = framing.worldWidth < 14.5;
  let xFrac = item.viewportXFrac ?? 0.5;
  if (compact && item.id === 'digit-4-left') xFrac = 0.20;
  if (compact && item.id === 'digit-4-right') xFrac = 0.80;
  const x = (xFrac - 0.5) * framing.worldWidth;
  // On tall portrait mobile, stagger card deeper underwater & pill slightly higher so nothing crowds 4-0-4
  const extraY = compact && item.kind === 'card' ? -2.35 : compact && item.kind === 'pill' ? 0.55 : 0;
  const y = (item.restYOffset ?? 0) + extraY;
  const z = item.restZ ?? 0;
  return { x, y, z };
}

/**
 * Initializes the Rapier3D physics world, builds convex colliders for every
 * floating glass object, maintains responsive tank boundary walls, and applies
 * multi-point buoyancy, hydrodynamic drag, pairwise digit separation, and splash triggers.
 */
export async function createPhysicsWorld(floatingObjects, waveSim, splashSystem, initialFraming, options = {}) {
  await RAPIER.init();

  let gravityMag = options.gravity ?? 9.81;
  let tiltAngle = 0; // used by Tilt mode
  const world = new RAPIER.World({ x: 0, y: -gravityMag, z: 0 });
  world.timestep = 1 / 60;

  // Tank boundary static colliders (floor, left/right screen walls, front/back slice walls, soft high ceiling)
  const wallDefs = {
    floor: null,
    left: null,
    right: null,
    front: null,
    back: null,
    ceiling: null,
  };

  function makeStaticBox(hx, hy, hz, x, y, z, restitution = 0.36) {
    const desc = RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z);
    const body = world.createRigidBody(desc);
    const col = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setRestitution(restitution)
      .setFriction(0.25);
    world.createCollider(col, body);
    return body;
  }

  wallDefs.floor = makeStaticBox(30, 1.0, 5.0, 0, initialFraming.floorY - 0.84, 0, 0.38);
  wallDefs.ceiling = makeStaticBox(30, 1.0, 5.0, 0, initialFraming.top + 3.2, 0, 0.25);
  wallDefs.left = makeStaticBox(1.0, 20, 5.0, initialFraming.left - 1.0, 0, 0, 0.42);
  wallDefs.right = makeStaticBox(1.0, 20, 5.0, initialFraming.right + 1.0, 0, 0, 0.42);
  wallDefs.front = makeStaticBox(30, 20, 0.5, 0, 0, 1.75, 0.3);
  wallDefs.back = makeStaticBox(30, 20, 0.5, 0, 0, -1.75, 0.3);

  function updateBounds(framing) {
    wallDefs.floor.setTranslation({ x: 0, y: framing.floorY - 0.84, z: 0 }, true);
    wallDefs.ceiling.setTranslation({ x: 0, y: framing.top + 3.2, z: 0 }, true);
    wallDefs.left.setTranslation({ x: framing.left - 1.0, y: 0, z: 0 }, true);
    wallDefs.right.setTranslation({ x: framing.right + 1.0, y: 0, z: 0 }, true);

    for (const entry of entries) {
      const p = entry.body.translation();
      const rest = getObjectRestPosition(entry.item, framing);
      const halfW = entry.width * 0.52;
      const minX = framing.left + halfW + 0.15;
      const maxX = framing.right - halfW - 0.15;
      const clampedX = THREE.MathUtils.clamp(p.x, minX, maxX);
      const minY = framing.floorY + entry.height * 0.52;
      const clampedY = Math.max(p.y, minY);
      if (clampedX !== p.x || clampedY !== p.y) {
        entry.body.setTranslation({ x: clampedX, y: clampedY, z: rest.z }, true);
        entry.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      }
    }
  }

  // Create rigid body + convex hull collider for each floating glass item
  const entries = [];
  const tmpVec = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const tmpPointWorld = new THREE.Vector3();
  const targetFaceQuat = new THREE.Quaternion();
  const invQuat = new THREE.Quaternion();
  const deltaQuat = new THREE.Quaternion();

  for (let idx = 0; idx < floatingObjects.length; idx++) {
    const item = floatingObjects[idx];
    const sourceMesh = item.colliderMesh ?? item.mesh;
    sourceMesh.geometry.computeBoundingBox();
    const box = sourceMesh.geometry.boundingBox;
    const height = Math.max(box.max.y - box.min.y, 0.5);
    const width = Math.max(box.max.x - box.min.x, 0.5);

    const pos = item.mesh.position;
    const quat = item.mesh.quaternion;

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y, pos.z)
      .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
      .setCcdEnabled(true)
      .setCanSleep(false);

    const body = world.createRigidBody(bodyDesc);

    const hullPts = extractSampledHullPoints(sourceMesh.geometry);
    let colDesc = RAPIER.ColliderDesc.convexHull(hullPts);
    if (!colDesc) {
      colDesc = RAPIER.ColliderDesc.cuboid(
        (box.max.x - box.min.x) * 0.48,
        (box.max.y - box.min.y) * 0.48,
        (box.max.z - box.min.z) * 0.48
      );
    }
    colDesc
      .setDensity(item.density ?? 0.68)
      .setRestitution(0.32)
      .setFriction(0.25);

    const collider = world.createCollider(colDesc, body);
    const samplePoints = buildBuoyancySamplePoints(box);

    entries.push({
      id: item.id,
      item,
      body,
      collider,
      box,
      height,
      width,
      samplePoints,
      submerged: 0.5,
      prevWaterDelta: 0,
      splashCooldown: 0,
      phase: item.bobPhase ?? idx * 1.4,
      prevPos: pos.clone(),
      currPos: pos.clone(),
      prevQuat: quat.clone(),
      currQuat: quat.clone(),
    });
  }

  let simTime = 0;

  function setGravity(g) {
    gravityMag = THREE.MathUtils.clamp(g, 1.5, 22.0);
    applyGravityVector();
  }

  function setTiltAngle(rad) {
    tiltAngle = THREE.MathUtils.clamp(rad, -0.55, 0.55);
    applyGravityVector();
  }

  function applyGravityVector() {
    world.gravity = {
      x: Math.sin(tiltAngle) * gravityMag,
      y: -Math.cos(tiltAngle) * gravityMag,
      z: 0,
    };
  }

  /**
   * Injects horizontal slosh force + rotational stir across all bodies (from window shake or wave push).
   */
  function applySloshForce(horizontalForce) {
    for (const entry of entries) {
      const m = entry.body.mass();
      const subFactor = 0.25 + entry.submerged * 0.95;
      entry.body.applyImpulse(
        {
          x: horizontalForce * m * subFactor * 0.14,
          y: Math.abs(horizontalForce) * m * 0.025,
          z: (Math.random() - 0.5) * Math.abs(horizontalForce) * m * 0.02,
        },
        true
      );
      entry.body.applyTorqueImpulse(
        {
          x: (Math.random() - 0.5) * 0.04 * m,
          y: 0,
          z: -horizontalForce * m * 0.025,
        },
        true
      );
    }
  }

  /**
   * Tosses an object upward/sideways with splash (used by "Toss a digit" control).
   */
  function tossRandomDigit() {
    const digits = entries.filter((e) => e.item.kind === 'digit');
    const pool = digits.length ? digits : entries;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (!pick) return null;

    const m = pick.body.mass();
    const t = pick.body.translation();
    const vx = (Math.random() - 0.5) * 4.5 - t.x * 0.45;
    const vy = 6.8 + Math.random() * 2.4;
    pick.body.setLinvel({ x: vx, y: vy, z: (Math.random() - 0.5) * 0.6 }, true);
    pick.body.setAngvel(
      {
        x: (Math.random() - 0.5) * 1.4,
        y: (Math.random() - 0.5) * 1.1,
        z: (Math.random() - 0.5) * 2.4,
      },
      true
    );

    const surfY = waveSim.getHeightAt(t.x, t.z);
    if (t.y <= surfY + 0.8) {
      waveSim.addRipple(t.x, t.z, 0.55);
      splashSystem.spawnSplash(t.x, surfY, t.z, 1.15);
      options.onSplash?.({ x: t.x, y: surfY, z: t.z, speed: 5.5, entering: false });
    }
    return pick;
  }

  /**
   * Resets all objects cleanly to their viewport-appropriate resting poses.
   */
  function resetPositions(framing) {
    for (const entry of entries) {
      const rest = getObjectRestPosition(entry.item, framing);
      const waterY = waveSim.getHeightAt(rest.x, rest.z);
      tmpEuler.copy(entry.item.restEuler);
      tmpQuat.setFromEuler(tmpEuler);

      entry.body.setTranslation({ x: rest.x, y: rest.y + waterY, z: rest.z }, true);
      entry.body.setRotation({ x: tmpQuat.x, y: tmpQuat.y, z: tmpQuat.z, w: tmpQuat.w }, true);
      entry.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      entry.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
  }

  function step(dt, framing, grabbedId = null) {
    simTime += dt;

    for (const entry of entries) {
      const body = entry.body;

      const mass = body.mass();
      const pos = body.translation();
      const rot = body.rotation();
      const vel = body.linvel();
      const angVel = body.angvel();

      tmpVec.set(pos.x, pos.y, pos.z);
      tmpQuat.set(rot.x, rot.y, rot.z, rot.w);

      // Multi-point buoyancy across bounding samples
      const density = entry.item.density ?? 0.52;
      const pointCount = entry.samplePoints.length;
      const perPointForce = (mass * gravityMag) / (density * pointCount);
      let submergedSum = 0;

      for (let i = 0; i < pointCount; i++) {
        tmpPointWorld.copy(entry.samplePoints[i]).applyQuaternion(tmpQuat).add(tmpVec);
        const surfY = waveSim.getHeightAt(tmpPointWorld.x, tmpPointWorld.z);
        const sub = THREE.MathUtils.clamp((surfY - tmpPointWorld.y) / (entry.height * 0.55) + 0.5, 0, 1);
        submergedSum += sub;

        if (sub > 0) {
          // Apply most buoyancy cleanly through the upper-keel vertical axis so thin slabs don't flop flat
          const keelPointX = THREE.MathUtils.lerp(pos.x, tmpPointWorld.x, 0.35);
          const keelPointZ = THREE.MathUtils.lerp(pos.z, tmpPointWorld.z, 0.2);
          body.addForceAtPoint(
            { x: 0, y: perPointForce * sub, z: 0 },
            { x: keelPointX, y: tmpPointWorld.y, z: keelPointZ },
            true
          );
        }
      }

      const submerged = submergedSum / pointCount;
      entry.submerged = submerged;

      // Hydrodynamic drag: strong underwater, light in air
      const linDamp = THREE.MathUtils.lerp(0.20, 4.1, submerged);
      const angDamp = THREE.MathUtils.lerp(0.28, 5.2, submerged);
      body.setLinearDamping(linDamp);
      body.setAngularDamping(angDamp);

      // Gentle ambient drift + target slot pull so digits hold ~24% / ~50% / ~76% lanes
      if (submerged > 0.05 && entry.id !== grabbedId) {
        const restTarget = getObjectRestPosition(entry.item, framing);
        const homePullX = (restTarget.x - pos.x) * 1.15 * mass;
        const gentleDriftX = Math.sin(simTime * 0.45 + entry.phase) * 0.14 * mass;
        const gentleZCenter = (restTarget.z - pos.z) * 2.4 * mass;
        body.addForce(
          {
            x: (homePullX + gentleDriftX) * submerged,
            y: 0,
            z: gentleZCenter,
          },
          true
        );

        // Upright restoring torque so digits & cards bob and tilt playfully without flipping face-down
        tmpEuler.set(
          entry.item.restEuler.x + Math.sin(simTime * 0.72 + entry.phase) * 0.045,
          entry.item.restEuler.y + Math.cos(simTime * 0.58 + entry.phase) * 0.06,
          entry.item.restEuler.z + Math.sin(simTime * 0.88 + entry.phase) * 0.055
        );
        targetFaceQuat.setFromEuler(tmpEuler);
        invQuat.copy(tmpQuat).invert();
        deltaQuat.multiplyQuaternions(targetFaceQuat, invQuat);
        if (deltaQuat.w < 0) {
          deltaQuat.set(-deltaQuat.x, -deltaQuat.y, -deltaQuat.z, -deltaQuat.w);
        }
        const angle = 2 * Math.acos(THREE.MathUtils.clamp(deltaQuat.w, -1, 1));
        if (angle > 0.001) {
          const sinHalf = Math.sqrt(Math.max(1 - deltaQuat.w * deltaQuat.w, 1e-6));
          const ax = deltaQuat.x / sinHalf;
          const ay = deltaQuat.y / sinHalf;
          const az = deltaQuat.z / sinHalf;
          const stiffness = (4.8 + submerged * 4.2) * mass;
          body.addTorque(
            {
              x: ax * angle * stiffness - angVel.x * 1.4 * mass,
              y: ay * angle * stiffness - angVel.y * 1.4 * mass,
              z: az * angle * (stiffness * 0.55) - angVel.z * 0.75 * mass,
            },
            true
          );
        }
      }

      // Surface crossing detection -> ripple + splash particles
      entry.splashCooldown = Math.max(0, entry.splashCooldown - dt);
      const centerSurfY = waveSim.getHeightAt(pos.x, pos.z);
      const waterDelta = pos.y - centerSurfY;
      const crossedDown = entry.prevWaterDelta > 0.05 && waterDelta <= 0.05 && vel.y < -0.7;
      const crossedUp = entry.prevWaterDelta < -0.1 && waterDelta >= -0.1 && vel.y > 1.35;

      if ((crossedDown || crossedUp) && entry.splashCooldown <= 0) {
        const speed = Math.abs(vel.y);
        const strength = THREE.MathUtils.clamp(speed * 0.22, 0.25, 1.5);
        waveSim.addRipple(pos.x, pos.z, strength * 0.72);
        splashSystem.spawnSplash(pos.x, centerSurfY, pos.z, strength);
        entry.splashCooldown = 0.28;
        options.onSplash?.({
          x: pos.x,
          y: centerSurfY,
          z: pos.z,
          speed,
          entering: crossedDown,
        });
      }
      entry.prevWaterDelta = waterDelta;

      // Safety clamp so no extreme velocity ever escapes screen bounds
      const maxSpeed = 24;
      const spd = Math.hypot(vel.x, vel.y, vel.z);
      if (spd > maxSpeed) {
        const s = maxSpeed / spd;
        body.setLinvel({ x: vel.x * s, y: vel.y * s, z: vel.z * s }, true);
      }
    }

    // Enforce minimum horizontal/3D gap (~0.25x digit width) between digits so they never clump
    const digitEntries = entries.filter((e) => e.item.kind === 'digit');
    for (let i = 0; i < digitEntries.length; i++) {
      for (let j = i + 1; j < digitEntries.length; j++) {
        const a = digitEntries[i];
        const b = digitEntries[j];
        const pa = a.body.translation();
        const pb = b.body.translation();
        const dx = pb.x - pa.x;
        const dy = pb.y - pa.y;
        const minGap = (a.width + b.width) * 0.5 + Math.max(a.width, b.width) * 0.28;
        if (Math.abs(dx) < minGap && Math.abs(dy) < (a.height + b.height) * 0.5) {
          const push = (minGap - Math.abs(dx)) * 9.5;
          const sign = dx >= 0 ? 1 : -1;
          if (a.id !== grabbedId) a.body.addForce({ x: -sign * push * a.body.mass(), y: 0, z: 0 }, true);
          if (b.id !== grabbedId) b.body.addForce({ x: sign * push * b.body.mass(), y: 0, z: 0 }, true);
        }
      }
    }

    world.step();

    // Clear accumulated forces after the solver step and record prev/curr states for interpolation
    for (const entry of entries) {
      entry.body.resetForces(true);
      entry.body.resetTorques(true);
      const pos = entry.body.translation();
      const rot = entry.body.rotation();
      entry.prevPos.copy(entry.currPos);
      entry.currPos.set(pos.x, pos.y, pos.z);
      entry.prevQuat.copy(entry.currQuat);
      entry.currQuat.set(rot.x, rot.y, rot.z, rot.w);
    }
  }

  /**
   * Zero-allocation render interpolation between fixed 60Hz physics ticks.
   */
  function interpolateRender(alpha) {
    const t = THREE.MathUtils.clamp(alpha, 0, 1);
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      entry.item.mesh.position.lerpVectors(entry.prevPos, entry.currPos, t);
      entry.item.mesh.quaternion.slerpQuaternions(entry.prevQuat, entry.currQuat, t);
    }
  }

  function getEntryById(id) {
    return entries.find((e) => e.id === id) ?? null;
  }

  function getDebugState() {
    return entries.map((e) => {
      const p = e.body.translation();
      const v = e.body.linvel();
      return {
        id: e.id,
        kind: e.item.kind,
        density: e.item.density,
        x: Number(p.x.toFixed(3)),
        y: Number(p.y.toFixed(3)),
        z: Number(p.z.toFixed(3)),
        submerged: Number(e.submerged.toFixed(3)),
        speed: Number(Math.hypot(v.x, v.y, v.z).toFixed(3)),
        hasNaN: Number.isNaN(p.x) || Number.isNaN(p.y) || Number.isNaN(p.z),
      };
    });
  }

  return {
    RAPIER,
    world,
    entries,
    updateBounds,
    setGravity,
    setTiltAngle,
    applySloshForce,
    tossRandomDigit,
    resetPositions,
    step,
    interpolateRender,
    getEntryById,
    getDebugState,
  };
}
