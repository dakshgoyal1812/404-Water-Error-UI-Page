import * as THREE from 'three';
import { createSceneContext } from './scene/createScene.js';
import { createGlassEnvironment } from './scene/environment.js';
import { createPostOverlay } from './scene/postprocess.js';
import { initNavbar } from './ui/navbar.js';
import { createLiquidControls } from './ui/liquidControls.js';
import { createFpsHud } from './ui/hud.js';
import { createWaterAudio } from './audio/waterAudio.js';
import { isMobileViewport, prefersReducedMotion } from './utils/device.js';
import { createWaveSimulation } from './water/waveSimulation.js';
import { createWaterVolume } from './water/waterVolume.js';
import { createWaterSurface } from './water/waterSurface.js';
import { createFloorDecor } from './water/floorDecor.js';
import { setSimpleCaustics } from './water/caustics.js';
import { createGodRays } from './water/godRays.js';
import { createSplashSystem } from './water/splashes.js';
import { createMarineSnow } from './water/marineSnow.js';
import { createGlassDigits } from './objects/glassDigits.js';
import { createGlassCards } from './objects/glassCards.js';
import { createPhysicsWorld, getObjectRestPosition } from './physics/physicsWorld.js';
import { createGrabController } from './physics/grabController.js';
import { createWindowShakeController } from './physics/windowShake.js';
import { createFishSchool } from './life/fishBoids.js';
import { createCrab } from './life/crab.js';
import { createBubbleSystem } from './life/bubbles.js';

const canvas = document.getElementById('scene-canvas');

const appParams = {
  waterLevel: 0.45,
  waveAmplitude: 1.0,
  gravity: 9.81,
  tiltMode: false,
  soundOn: false,
  reducedMotion: prefersReducedMotion(),
};

const ctx = createSceneContext(canvas, appParams.waterLevel);
ctx.scene.environment = createGlassEnvironment(ctx.renderer);
const navbar = initNavbar();

// Loop 2: Water wave simulation, volume & surface
const waveSim = createWaveSimulation(appParams.waterLevel);
waveSim.setFraming(ctx.state.framing, appParams.waterLevel);
waveSim.setWaveAmplitude(appParams.waveAmplitude);
waveSim.setReducedMotion(appParams.reducedMotion);

const maxAniso = ctx.renderer.capabilities.getMaxAnisotropy();

const waterVolume = createWaterVolume(ctx.scene, waveSim, ctx.state.framing);
const waterSurface = createWaterSurface(ctx.scene, waveSim, maxAniso);

const refractTarget = new THREE.WebGLRenderTarget(
  Math.max(Math.round(canvas.width * 0.5), 1),
  Math.max(Math.round(canvas.height * 0.5), 1),
  {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    samples: 0,
  }
);
waterVolume.setRefractTexture(refractTarget.texture);
waterSurface.setRefractTexture(refractTarget.texture);
waterVolume.setResolution(canvas.width, canvas.height);
waterSurface.setResolution(canvas.width, canvas.height);

function syncRefractTarget() {
  const rw = Math.max(Math.round(canvas.width * 0.5), 1);
  const rh = Math.max(Math.round(canvas.height * 0.5), 1);
  if (refractTarget.width !== rw || refractTarget.height !== rh) {
    refractTarget.setSize(rw, rh);
  }
  waterVolume.setResolution(canvas.width, canvas.height);
  waterSurface.setResolution(canvas.width, canvas.height);
}

// Loop 3: Sand floor, rocks, swaying seaweed, caustics & god-rays
const floorDecor = createFloorDecor(ctx.scene, waveSim, ctx.state.framing, maxAniso);
const godRays = createGodRays(ctx.scene, waveSim, ctx.state.framing);
const marineSnow = createMarineSnow(ctx.scene, waveSim, floorDecor, ctx.state.framing);

// Loop 11: Subtle vignette & film grain post-overlay
const postOverlay = createPostOverlay(ctx.scene);

// Loop 4: Frosted glass digits ("4", "0", "4") + "Take me home" pill + "Liquid Glass Kit" card
const floatingObjects = [
  ...createGlassDigits(ctx.scene, waveSim, maxAniso),
  ...createGlassCards(ctx.scene, waveSim, maxAniso),
];

function isCompactLayout() {
  return isMobileViewport(ctx.state.width) || ctx.state.framing.worldWidth < 13.5;
}

function layoutObjectsForViewport() {
  const compact = isCompactLayout();
  for (const item of floatingObjects) {
    const rest = getObjectRestPosition(item, ctx.state.framing);
    item.mesh.position.set(rest.x, rest.y, rest.z);
    item.mesh.rotation.copy(item.restEuler);
    if (item.kind === 'card' || item.kind === 'pill') {
      item.mesh.scale.setScalar(compact ? 0.80 : 1.0);
    }
  }
}
layoutObjectsForViewport();

// Loop 5: Splash particles & Rapier3D physics
const splashSystem = createSplashSystem(ctx.scene, waveSim);
splashSystem.setDpr(ctx.state.dpr);

// Loop 10: Web Audio underwater ambience & splash one-shots
const waterAudio = createWaterAudio();

let physics = null;
let grabController = null;
let fishSchool = null;
let crab = null;
let bubbleSystem = null;

async function bootstrap() {
  physics = await createPhysicsWorld(
    floatingObjects,
    waveSim,
    splashSystem,
    ctx.state.framing,
    {
      gravity: appParams.gravity,
      onSplash: (ev) => {
        if (ev.speed > 2.4 && grabController) {
          grabController.triggerCameraNudge((ev.speed - 2.0) * 0.14, appParams.reducedMotion);
        }
        fishSchool?.fleeFromPoint(ev.x, ev.y);
        if (ev.entering && crab && Math.abs(ev.x - crab.state.x) < 3.0) {
          crab.reactToImpulse(ev.x);
        }
        waterAudio.playSplash(ev.speed);
      },
    }
  );

  // Loop 8: Underwater life (blue fish school, orange crab, rising bubbles)
  fishSchool = createFishSchool(ctx.scene, waveSim, floorDecor, floatingObjects, ctx.state.framing);
  crab = createCrab(ctx.scene, floorDecor, ctx.state.framing, maxAniso);
  bubbleSystem = createBubbleSystem(ctx.scene, waveSim, floorDecor, floatingObjects);
  bubbleSystem.setDpr(ctx.state.dpr);
  bubbleSystem.spawnBurst(14, ctx.state.framing);

  // Loop 6: Raycast grab, spring drag & velocity toss
  grabController = createGrabController(canvas, ctx.camera, physics, floatingObjects, {
    onObjectClick: (item) => {
      if (item.id === 'pill-home') {
        const entry = physics.getEntryById('pill-home');
        entry?.body.applyImpulse({ x: 0, y: 2.2 * entry.body.mass(), z: 0 }, true);
        waveSim.addRipple(item.mesh.position.x, item.mesh.position.z, 0.35);
        navbar.showToast('Home is above the waterline — drag or toss any piece!');
      } else if (item.id === 'card-kit') {
        navbar.showToast('Liquid Glass Kit · 24 interactive glass components');
      }
    },
  });

  // Loop 7: Window shake & devicemotion slosh controller
  const windowShake = createWindowShakeController(waveSim, physics, {
    onShake: (mag) => {
      fishSchool?.applyWaterCurrent((Math.random() > 0.5 ? 1 : -1) * Math.min(mag * 0.25, 2.5));
    },
  });

  // Loop 9: Left draggable Apple Liquid Glass Control Panel
  let tiltAngle = 0;
  let tiltTarget = 0;

  window.addEventListener('pointermove', (e) => {
    if (!appParams.tiltMode) return;
    const normX = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
    tiltTarget = normX * 0.34;
  }, { passive: true });

  const cornerUi = document.getElementById('corner-ui');

  // Bottom-right "Unmute the water" glass pill
  const unmutePill = document.createElement('button');
  unmutePill.id = 'unmute-pill';
  unmutePill.type = 'button';
  unmutePill.className = 'audio-pill';
  unmutePill.setAttribute('aria-pressed', 'false');
  unmutePill.innerHTML = /* html */ `
    <span class="audio-dot" aria-hidden="true"></span>
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M11 5L6 9H2v6h4l5 4V5z"/>
      <path class="audio-wave" d="M15.5 8.5a5 5 0 0 1 0 7"/>
    </svg>
    <span class="audio-pill-label">Unmute the water</span>
  `;
  cornerUi.appendChild(unmutePill);

  async function toggleAudio() {
    const active = await waterAudio.toggle();
    appParams.soundOn = active;
    unmutePill.setAttribute('aria-pressed', String(active));
    unmutePill.querySelector('.audio-pill-label').textContent = active
      ? 'Mute the water'
      : 'Unmute the water';
    liquidControls.syncUI({ soundOn: active });
  }

  unmutePill.addEventListener('click', toggleAudio);

  // Loop 11: FPS HUD & mobile performance profile
  const fpsHud = createFpsHud(cornerUi);

  let qualityTier = 0;

  function applyPerformanceProfile(mobile) {
    // Apply base mobile profile or current quality tier while shedding effects before DPR
    const effTier = mobile ? Math.max(qualityTier, 1) : qualityTier;
    const hideGodRays = mobile || effTier >= 1;
    const simpleCaust = mobile || effTier >= 1;
    const fishRatio = mobile ? (effTier >= 2 ? 0.32 : 0.42) : effTier >= 2 ? 0.52 : effTier >= 1 ? 0.8 : 1.0;
    const maxBubbles = mobile ? 44 : effTier >= 1 ? 48 : 96;
    const snowCount = mobile ? 40 : effTier >= 1 ? 40 : 96;
    const splashScale = mobile ? 0.55 : effTier >= 1 ? 0.65 : 1.0;
    const targetShadowSize = mobile || effTier >= 2 ? 512 : 1024;
    const targetDprScale = effTier >= 3 ? 0.88 : 1.0;

    godRays.setEnabled(!hideGodRays);
    setSimpleCaustics(simpleCaust);
    fishSchool.setQualityRatio(fishRatio);
    bubbleSystem.setMaxCount(maxBubbles);
    marineSnow.setCount(snowCount);
    splashSystem.setQualityScale(splashScale);

    if (ctx.lights.keyLight.shadow.mapSize.x !== targetShadowSize) {
      ctx.lights.keyLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
      if (ctx.lights.keyLight.shadow.map) {
        ctx.lights.keyLight.shadow.map.dispose();
        ctx.lights.keyLight.shadow.map = null;
      }
    }

    if (ctx.setAdaptiveDprScale(targetDprScale)) {
      splashSystem.setDpr(ctx.state.dpr);
      bubbleSystem.setDpr(ctx.state.dpr);
      marineSnow.setDpr(ctx.state.dpr);
    }
  }

  const liquidControls = createLiquidControls(cornerUi, {
    onWave: () => {
      waveSim.addRipple(-3.2, 0, 0.72);
      waveSim.addRipple(0.8, 0.3, 0.55);
      waveSim.applySloshImpulse(7.5);
      physics.applySloshForce(9.0);
      fishSchool.applyWaterCurrent(2.8);
      waterAudio.playSplash(3.2);
    },
    onShake: async () => {
      await windowShake.requestMotionPermissionIfNeeded();
      windowShake.simulateShake(1.2);
      fishSchool.applyWaterCurrent(-2.6);
      waterAudio.playSplash(2.6);
    },
    onTiltToggle: (enabled) => {
      appParams.tiltMode = enabled;
      if (!enabled) {
        tiltTarget = 0;
        physics.setTiltAngle(0);
      } else {
        navbar.showToast('Tilt mode active — move cursor side-to-side to tilt tank');
      }
    },
    onToss: () => {
      const picked = physics.tossRandomDigit();
      if (picked) {
        fishSchool.fleeFromPoint(picked.body.translation().x, 0);
      }
    },
    onBubbles: () => {
      bubbleSystem.spawnBurst(26, ctx.state.framing);
      waterAudio.playBubble(0.7);
      setTimeout(() => waterAudio.playBubble(0.55), 110);
    },
    onSoundToggle: toggleAudio,
    onFpsToggle: (show) => {
      fpsHud.setVisible(show);
      refreshHud();
    },
    onWaterLevel: (level) => {
      syncWaterLevel(level);
    },
    onGravity: (g) => {
      syncGravity(g);
    },
    onReset: () => {
      appParams.waterLevel = 0.45;
      appParams.gravity = 9.81;
      appParams.tiltMode = false;
      tiltTarget = 0;
      tiltAngle = 0;
      syncWaterLevel(0.45);
      syncGravity(9.81);
      physics.setTiltAngle(0);
      physics.resetPositions(ctx.state.framing);
      waveSim.addRipple(0, 0, 0.45);
      liquidControls.syncUI({
        waterLevel: 0.45,
        gravity: 9.81,
        tiltMode: false,
      });
    },
    onFullscreen: async () => {
      try {
        if (!document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
        } else {
          await document.exitFullscreen();
        }
      } catch {
        navbar.showToast('Fullscreen was blocked by the browser environment');
      }
    },
  });

  function refreshHud() {
    fpsHud.update({
      fps: currentFps,
      width: ctx.state.width,
      height: ctx.state.height,
      bufferWidth: canvas.width,
      bufferHeight: canvas.height,
      dpr: ctx.state.dpr,
      qualityTier,
      mobile: wasMobileLayout,
    });
  }

  let wasMobileLayout = isMobileViewport();
  let wasCompactLayout = isCompactLayout();
  applyPerformanceProfile(wasMobileLayout);
  if (wasMobileLayout || window.innerHeight <= 580) {
    liquidControls.setCollapsed(true);
  }

  // Keyboard shortcut 'F' toggles FPS debug badge
  window.addEventListener('keydown', (e) => {
    if (e.key === 'f' || e.key === 'F') {
      const next = !fpsHud.isVisible();
      fpsHud.setVisible(next);
      refreshHud();
    }
  });

  // Live prefers-reduced-motion listener
  const motionMq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  motionMq?.addEventListener?.('change', (e) => {
    appParams.reducedMotion = e.matches;
    waveSim.setReducedMotion(appParams.reducedMotion);
    postOverlay.setGrainEnabled(!appParams.reducedMotion);
  });
  postOverlay.setGrainEnabled(!appParams.reducedMotion);

  // Fixed-timestep loop with delta clamping
  const FIXED_DT = 1 / 60;
  const MAX_DELTA = 0.05;
  let accumulator = 0;
  let lastTime = performance.now();
  let elapsed = 0;

  // FPS measurement
  let frameCount = 0;
  let fpsWindowStart = lastTime;
  let currentFps = 60;

  function syncWaterLevel(level) {
    appParams.waterLevel = level;
    waveSim.setWaterLevel(level);
    ctx.backdropMat.uniforms.uWaterRatio.value = waveSim.state.waterLevel;
  }

  function syncWaveAmplitude(amp) {
    appParams.waveAmplitude = amp;
    waveSim.setWaveAmplitude(amp);
  }

  function syncGravity(g) {
    appParams.gravity = g;
    physics?.setGravity(g);
  }

  function onResize() {
    const framing = ctx.resize(window.innerWidth, window.innerHeight, 0.45);
    waveSim.setFraming(framing, appParams.waterLevel);
    waterVolume.setFloorY(framing.floorY);
    floorDecor.setFloorY(framing.floorY);
    godRays.setFloorY(framing.floorY);
    splashSystem.setDpr(ctx.state.dpr);
    bubbleSystem?.setDpr(ctx.state.dpr);
    marineSnow.setDpr(ctx.state.dpr);
    syncRefractTarget();
    ctx.backdropMat.uniforms.uWaterRatio.value = waveSim.state.waterLevel;
    physics?.updateBounds(framing);

    const nowMobile = isMobileViewport();
    const compact = isCompactLayout();
    for (const item of floatingObjects) {
      if (item.kind === 'card' || item.kind === 'pill') {
        item.mesh.scale.setScalar(compact ? 0.80 : 1.0);
      }
    }
    if (compact !== wasCompactLayout) {
      wasCompactLayout = compact;
      physics?.resetPositions(framing);
    }
    if (nowMobile !== wasMobileLayout) {
      wasMobileLayout = nowMobile;
      applyPerformanceProfile(nowMobile);
      liquidControls.setCollapsed(nowMobile || window.innerHeight <= 580);
    } else if (window.innerHeight <= 580) {
      liquidControls.setCollapsed(true);
    }
  }
  window.addEventListener('resize', onResize, { passive: true });

  function fixedStep(dt) {
    elapsed += dt;
    windowShake.step(dt, appParams.reducedMotion);

    if (appParams.tiltMode) {
      const swayTilt = appParams.reducedMotion ? 0 : Math.sin(elapsed * 0.95) * 0.11;
      const desired = tiltTarget !== 0 ? tiltTarget : swayTilt;
      tiltAngle += (desired - tiltAngle) * Math.min(1, dt * 4.5);
      physics.setTiltAngle(tiltAngle);
      waveSim.state.sloshAngle = tiltAngle * 0.85;
    } else if (Math.abs(tiltAngle) > 0.001) {
      tiltAngle += (0 - tiltAngle) * Math.min(1, dt * 5.0);
      physics.setTiltAngle(tiltAngle);
    }

    waveSim.step(dt);
    grabController.step(dt, ctx.state.framing.camY);
    physics.step(dt, ctx.state.framing, grabController.getGrabbedId());
    splashSystem.step(dt, appParams.gravity);
    fishSchool.step(dt, ctx.state.framing, grabController.getPointerWorld(), appParams.reducedMotion, crab.state);
    crab.step(dt, ctx.state.framing, appParams.reducedMotion, grabController.getPointerWorld());
    bubbleSystem.step(dt, ctx.state.framing, elapsed, appParams.reducedMotion);
    marineSnow.step(dt, ctx.state.framing, elapsed, appParams.reducedMotion);
    postOverlay.step(dt);
  }

  function renderFrame(alpha) {
    physics.interpolateRender(alpha);
    fishSchool.interpolateRender(alpha);
    syncRefractTarget();

    // Pass A: capture linear HDR underwater scene into MSAA refraction buffer
    const godRaysWasVisible = godRays.group.visible;
    waterSurface.mesh.visible = false;
    waterVolume.frontMesh.visible = false;
    godRays.group.visible = false;
    splashSystem.points.visible = false;
    if (bubbleSystem) bubbleSystem.points.visible = false;

    ctx.renderer.setRenderTarget(refractTarget);
    ctx.renderer.render(ctx.scene, ctx.camera);

    // Pass B: render final screen frame with Snell refraction, Fresnel sky reflection & particles
    waterSurface.mesh.visible = true;
    waterVolume.frontMesh.visible = true;
    godRays.group.visible = godRaysWasVisible;
    splashSystem.points.visible = true;
    if (bubbleSystem) bubbleSystem.points.visible = true;

    const prevShadowAuto = ctx.renderer.shadowMap.autoUpdate;
    ctx.renderer.shadowMap.autoUpdate = false;
    ctx.renderer.setRenderTarget(null);
    ctx.renderer.render(ctx.scene, ctx.camera);
    ctx.renderer.shadowMap.autoUpdate = prevShadowAuto;
  }

  let lowFpsStreak = 0;
  let highFpsStreak = 0;

  function tick(now) {
    requestAnimationFrame(tick);

    const rawDelta = Math.min((now - lastTime) * 0.001, MAX_DELTA);
    lastTime = now;
    accumulator += Math.max(rawDelta, 0);

    while (accumulator >= FIXED_DT) {
      fixedStep(FIXED_DT);
      accumulator -= FIXED_DT;
    }

    renderFrame(accumulator / FIXED_DT);

    frameCount++;
    const fpsElapsed = now - fpsWindowStart;
    if (fpsElapsed >= 500) {
      currentFps = Math.round((frameCount * 1000) / fpsElapsed);
      frameCount = 0;
      fpsWindowStart = now;

      // Quality governor: shed god-rays, caustics, particles and fish FIRST; DPR is last-resort (floor >= 1.5 desktop / 1.25 mobile)
      if (currentFps < 46 && qualityTier < 3) {
        lowFpsStreak++;
        highFpsStreak = 0;
        if (lowFpsStreak >= 2) {
          lowFpsStreak = 0;
          qualityTier = Math.min(3, qualityTier + 1);
          applyPerformanceProfile(wasMobileLayout);
        }
      } else if (currentFps >= 54 && qualityTier > 0) {
        highFpsStreak++;
        lowFpsStreak = 0;
        if (highFpsStreak >= 2) {
          highFpsStreak = 0;
          qualityTier = Math.max(0, qualityTier - 1);
          applyPerformanceProfile(wasMobileLayout);
        }
      } else {
        lowFpsStreak = 0;
        highFpsStreak = 0;
      }

      refreshHud();
    }
  }

  requestAnimationFrame(tick);

  window.__LIVING_UI__ = {
    getStats: () => ({
      fps: currentFps,
      dpr: ctx.state.dpr,
      width: ctx.state.width,
      height: ctx.state.height,
      canvasWidth: canvas.width,
      canvasHeight: canvas.height,
      framing: ctx.state.framing,
      waterY: waveSim.getHeightAt(0, 0),
      elapsed,
      objectCount: floatingObjects.length,
    }),
    getPhysicsState: () =>
      (physics?.getDebugState() ?? []).map((entry) => ({
        ...entry,
        screenXFrac: Number(
          (((new THREE.Vector3(entry.x, entry.y, entry.z).project(ctx.camera).x + 1) * 0.5)).toFixed(3)
        ),
      })),
    getLifeState: () => ({
      fishCount: fishSchool?.getTotalCount?.() ?? 0,
      crabX: crab?.state?.x,
      crabY: crab?.root?.position?.y,
      crabFloorY: crab ? floorDecor.getWorldSandY(crab.state.x, crab.state.z) : null,
      crabMoving: crab?.state?.moving,
    }),
    getAudioState: () => waterAudio.getState(),
    getPerformanceState: () => ({
      mobileProfile: wasMobileLayout,
      qualityTier,
      godRaysVisible: godRays.group.visible,
      fishCount: fishSchool?.getTotalCount?.() ?? 0,
      shadowSize: ctx.lights.keyLight.shadow.mapSize.x,
      fpsHudVisible: fpsHud.isVisible(),
    }),
    projectWorldY: (y, z = 0) => {
      const v = new THREE.Vector3(0, y, z).project(ctx.camera);
      return ((1 - v.y) * 0.5) * ctx.state.height;
    },
    projectWorldXFrac: (x, y = 0, z = 0) => {
      const v = new THREE.Vector3(x, y, z).project(ctx.camera);
      return (v.x + 1) * 0.5;
    },
    params: appParams,
    waveSim,
    physics,
    grabController,
    windowShake,
    fishSchool,
    crab,
    bubbleSystem,
    waterAudio,
    shakeWindow: () => windowShake.simulateShake(1.1),
    floatingObjects,
    setWaterLevel: syncWaterLevel,
    setWaveAmplitude: syncWaveAmplitude,
    setGravity: syncGravity,
    navbar,
  };
}

bootstrap().catch((err) => {
  console.error('Failed to initialize physics:', err);
});
