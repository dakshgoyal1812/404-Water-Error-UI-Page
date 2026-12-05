/**
 * Device capability and responsive framing helpers.
 */

export function isMobileViewport(width = window.innerWidth) {
  return width <= 768 || (navigator.maxTouchPoints > 0 && width <= 900);
}

export function getDprFloor(width = window.innerWidth) {
  return isMobileViewport(width) ? 1.25 : 1.5;
}

export function getCappedDPR(width = window.innerWidth) {
  const mobile = isMobileViewport(width);
  const floor = getDprFloor(width);
  const cap = mobile ? 1.5 : 2.0;
  return Math.max(floor, Math.min(window.devicePixelRatio || 1, cap));
}

export function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/**
 * Computes world bounds at z = 0 for a narrow-FOV cross-section camera.
 * Keeps the resting waterline (y = 0) at `waterLevelRatio` from viewport bottom
 * (~55% down from top at 0.45) and lifts the sand bed ~7.5% above the bottom edge
 * so the cross-section floor and rocks are clearly visible at every aspect ratio.
 */
export function computeCrossSectionFraming(width, height, waterLevelRatio = 0.45) {
  const aspect = Math.max(width / Math.max(height, 1), 0.35);
  const fovDeg = 24;
  const fovRad = (fovDeg * Math.PI) / 180;
  const halfTan = Math.tan(fovRad * 0.5);

  // Target at least 13.4 world units wide on narrow portrait phones so 4-0-4 fits cleanly
  const baseHeight = 10.0;
  const minWidth = 13.4;
  const worldHeight = Math.max(baseHeight, minWidth / aspect);
  const worldWidth = worldHeight * aspect;

  const camZ = (worldHeight * 0.5) / halfTan;

  // Water surface rests at y = 0 -> sitting at waterLevelRatio (0.45) from bottom (55% from top)
  const centerOffsetFromWater = (0.5 - waterLevelRatio) * worldHeight;
  const targetY = centerOffsetFromWater;
  const camY = targetY + camZ * 0.032;

  const waterBottomY = -waterLevelRatio * worldHeight;
  const airTopY = (1 - waterLevelRatio) * worldHeight;

  // Keep the visible sand floor surface well inside the viewport (~7.5% above bottom edge on desktop, ~9% on tall portrait)
  const floorHeightMargin = aspect < 1.0 ? worldHeight * 0.08 : worldHeight * 0.072;

  return {
    aspect,
    fovDeg,
    camZ,
    camY,
    targetY,
    worldWidth,
    worldHeight,
    left: -worldWidth * 0.5,
    right: worldWidth * 0.5,
    bottom: waterBottomY,
    top: airTopY,
    waterY: 0,
    floorY: waterBottomY + floorHeightMargin,
  };
}
