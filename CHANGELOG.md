# Changelog — Living UI ("This Page Sank")

## Fix-and-Upgrade Pass (Loops 1–7)

- **Loop 1 — Layout Lock**
  - *Fixed*: Anchored default resting water level to 45% from viewport bottom (~55% from top), constrained hero subtitle (`max-width: 500px`, 2 lines) cleanly above the waterline, lifted the sand bed cross-section (`floorHeightMargin`) inside all viewports (`1332×710`, `1920×1080`, `390×844`), repositioned `Liquid Controls` with `max-height` + internal scroll so `Reset` and `Fullscreen` never clip, and hid the FPS badge by default (toggled via `F`).

- **Loop 2 — Digits `4-0-4` (Spacing & Icy Material)**
  - *Fixed*: Placed digits dynamically at ~24%, ~50%, and ~76% of viewport width with `Liquid Glass Kit` (~36%) and `Take me home` (~64%) cleanly between them, added pairwise digit separation forces in Rapier (`>= 0.28×` digit width), tuned resting tilt/depth poses (`0` resting low near the sand), brightened studio PMREM reflections + icy cyan-white glass (`#dff9fc`, subtle emissive glow, clearcoat `1.0`, iridescence, and submerged caustic shimmer), and updated `Liquid Glass Kit` (mountain-lake preview, `NEW`, `24 components · Living UI`, `View →`) and `Take me home (→)` pill artwork.

- **Loop 3 — Realistic Fish Steering System**
  - *Upgraded*: Replaced single-mesh fish with 3 distinct instanced species (`tang` with yellow tail accent, striped `angelfish`, and tiny `silver` minnows) across 3 depth-layered schools plus 8 independent loners. Added per-fish personalities (`shy`, `bold`, `lazy`), burst-and-glide speed profiles, noise-based wander, vision-cone separation/alignment/cohesion, limited turn rate, roll banking, climb pitch, look-ahead whisker obstacle avoidance (digits, rocks, crab, pointer), vertex spine S-curve undulation, depth blue-shift, surface caustic flicker, and slosh current drift.

- **Loop 4 — Floor Life (Crab, Rocks, Plants)**
  - *Upgraded*: Transformed sand bed and front cross-section skirt into warm golden-tan sand with subtle strata, planted 8 wet-sheen half-buried dark boulders, layered seaweed across 3 depths (small dark back, mid lush fronds, large soft-blurred foreground corner kelp), and placed a larger 8-legged orange crab patrolling ~14%–38% width on the sand with claw waving and startle reactions to splashes/pointer.

- **Loop 5 — Water Polish**
  - *Upgraded*: Brightened front white-cyan meniscus rim & fine wave foam, added subtle under-surface hero-text shimmer, deepened vertical teal absorption gradient, added 96 drifting `marineSnow` motes (`40` on mobile), and smoothed sand cross-section grain.

- **Loop 6 — Performance Optimization**
  - *Upgraded*: Capped DPR at `1.5` desktop / `1.25` mobile, enabled reduced-resolution single-pass physical transmission (`0.45` desktop / `0.35` mobile), added adaptive DPR scaling when rolling FPS drops below 50 (resetting cleanly on viewport resize), simplified mobile caustics to single-octave Voronoi, added zero-allocation fixed-60Hz render interpolation for physics bodies & fish instances, and reduced `waterSurface`/`sandGeo` segment density.

- **Loop 7 — Multi-Viewport Verification**
  - *Verified*: Audited `1332×710`, `1920×1080`, and `390×844` side-by-side against all 5 reference frames with zero console errors, zero overlap, working `F`-key FPS toggle, and clean `vite build` (`502ms`).
