/**
 * Lightweight zero-overdraw CSS vignette overlay (replaces full-screen WebGL post
 * quad to preserve full MSAA sharpness and maximize frame rate).
 */
export function createPostOverlay() {
  const vignette = document.createElement('div');
  vignette.setAttribute('aria-hidden', 'true');
  vignette.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:2',
    'pointer-events:none',
    'background:radial-gradient(ellipse at 50% 48%, rgba(0,0,0,0) 56%, rgba(0,0,0,0.28) 100%)',
  ].join(';');
  document.body.appendChild(vignette);

  return {
    mesh: null,
    step() {},
    setGrainEnabled() {},
  };
}
