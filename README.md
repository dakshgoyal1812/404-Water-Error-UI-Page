# Living UI — This Page Sank (404)

Interactive underwater 404 experience built with vanilla JavaScript modules, **Three.js**, **Rapier3D** (`@dimforge/rapier3d-compat`), **Web Audio API**, and **Vite**.

## Running the Project

```bash
npm install
npm run dev
```

For a production build:

```bash
npm run build
npm run preview
```

## Deploy on Vercel

This repository is pre-configured for zero-config deployment on **Vercel** via [`vercel.json`](./vercel.json) and Vite:

- **Framework Preset**: `Vite`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Node.js**: `>=22.12.0` (declared in `package.json` `engines`)
- **SPA / 404 Fallback**: Any unmatched path rewrites to `/index.html` while hashed files in `/assets/*` are served with immutable caching.

Import `dakshgoyal1812/404-Water-Error-UI-Page` directly in the Vercel dashboard (or run `vercel --prod`) with no environment variables required.

## Interactive Controls

- **Grab & Toss (`Mouse` / `Touch`)**: Click or touch any frosted glass digit (`4`, `0`, `4`), the `Take me home` pill, or the `Liquid Glass Kit` card, drag it through or out of the water on a 3D spring joint, and release to toss it back in with velocity-scaled splashes and surface ripples.
- **Window Shake (`Desktop` & `Mobile`)**: Drag or shake the browser window (`window.screenX` / `screenY` velocity & acceleration) or tilt/shake a mobile device (`devicemotion`) to slosh the water and push submerged objects.
- **Liquid Controls Panel** *(draggable via header)*:
  - `Send a wave` — injects traveling ripples and horizontal current across the tank.
  - `Shake window` — triggers a simulated multi-cycle window shake slosh.
  - `Tilt mode` — steers gravity tilt side-to-side with pointer position (or gentle sway).
  - `Toss a digit` — launches a random `4` or `0` digit out of the water.
  - `Bubbles` — releases a burst of rising air bubbles from the sand floor.
  - `Sound` / `Unmute the water` — starts/mutes the muffled Web Audio underwater ambience and impact-scaled splash/bubble synthesis after user gesture.
  - `Water level` slider (`22%–65%`) — raises or lowers the resting waterline live.
  - `Gravity` slider (`2–20 m/s²`) — adjusts Rapier world gravity live.
  - `Reset` — restores water level, gravity, tilt, and object positions.
  - `FPS` *(press `F` key)* — toggles the live FPS, viewport, and DPR telemetry badge (hidden by default).
  - `Fullscreen` — toggles fullscreen mode where permitted by the browser.

## Project Architecture

```text
src/
├── audio/
│   └── waterAudio.js        # Procedural Web Audio ambience, LPF muffle & splash/bubble synth
├── life/
│   ├── bubbles.js           # Rising translucent bubbles popping at the wave line
│   ├── crab.js              # Articulated orange sand crab with stop/go & rock avoidance
│   └── fishBoids.js         # Blue fish Boids school avoiding glass objects, rocks & pointer
├── objects/
│   ├── glassCards.js        # "Take me home" pill & "Liquid Glass Kit" card glass slabs
│   ├── glassDigits.js       # Thick bevelled extruded 3D "4", "0", "4" digits
│   └── glassMaterial.js     # Frosted MeshPhysicalMaterial (transmission, IOR 1.46, frost normal)
├── physics/
│   ├── grabController.js    # Raycast picking, spring-joint drag, pointer velocity toss & camera nudge
│   ├── physicsWorld.js      # Rapier3D convex hulls, multi-point buoyancy, drag & boundary walls
│   └── windowShake.js       # Filtered window.screenX/Y & DeviceMotion slosh controller
├── scene/
│   ├── createScene.js       # Renderer (DPR <= 2), cross-section camera, studio backdrop & lights
│   ├── environment.js       # Procedural studio + underwater PMREM environment map
│   └── postprocess.js       # Screen-space vignette and subtle temporal film grain
├── styles/
│   └── main.css             # Inter UI styling & Apple Liquid Glass panel with SVG refraction fallback
├── ui/
│   ├── hud.js               # Toggleable FPS debug badge
│   ├── liquidControls.js    # Draggable Liquid Controls panel bindings
│   └── navbar.js            # Top navbar interaction toasts
├── utils/
│   ├── device.js            # Viewport framing, DPR cap & prefers-reduced-motion helpers
│   └── textures.js          # Procedural tileable water ripple normal map
├── water/
│   ├── caustics.js          # Dual-layer sinuous Voronoi caustics shader injection
│   ├── floorDecor.js        # Warm golden sand cross-section, wet dark boulders & 3-layer swaying seaweed
│   ├── godRays.js           # Soft additive surface god-rays
│   ├── marineSnow.js        # Drifting underwater marine snow specks
│   ├── splashes.js          # Ballistic splash droplets & underwater impact bubbles
│   ├── waterSurface.js      # Layered wave shader, scrolling normal maps, Fresnel rim & foam
│   ├── waterVolume.js       # Opaque deep teal refraction backplane & translucent front depth curtain
│   └── waveSimulation.js    # CPU + GLSL synced wave heights, ripples & slosh oscillator
└── main.js                  # Application bootstrap, fixed-timestep loop & mobile quality profile
```

## Tunable Parameters

- `src/utils/device.js`: `fovDeg` (`24`), `baseHeight` (`10.0`), `minWidth` (`13.4`), `getCappedDPR()` max `2.0` desktop / `1.5` mobile.
- `src/objects/glassDigits.js` & `glassCards.js`: per-object `density` (`0.28` for `Take me home` pill, `0.72` for `Liquid Glass Kit`, `0.61–0.86` for `4`, `0`, `4`) and `viewportXFrac` slots.
- `src/water/waveSimulation.js`: wave amplitudes/frequencies, ripple decay, and slosh spring stiffness/damping.
- `src/main.js`: `appParams` (`waterLevel: 0.45`, `waveAmplitude: 1.0`, `gravity: 9.81`), adaptive DPR controller, and `applyPerformanceProfile(mobile)` thresholds (`42%` fish ratio, `44` vs `96` bubbles, `40` vs `96` marine snow, god-rays toggle, `512` vs `1024` shadow map).
