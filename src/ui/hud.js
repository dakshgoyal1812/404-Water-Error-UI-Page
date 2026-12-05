/**
 * Toggleable glass FPS & viewport telemetry badge for performance debugging.
 */
export function createFpsHud(container) {
  const el = document.createElement('div');
  el.id = 'fps-hud';
  el.className = 'fps-hud';
  el.hidden = true;
  el.setAttribute('aria-live', 'polite');
  el.textContent = '60 FPS';
  container.appendChild(el);

  let visible = false;

  function setVisible(show) {
    visible = !!show;
    el.hidden = !visible;
  }

  function update({ fps, width, height, bufferWidth, bufferHeight, dpr, qualityTier, mobile }) {
    if (!visible) return;
    const tierNote = qualityTier ? ` · Q${qualityTier}` : '';
    el.textContent = `${fps} FPS · ${width}×${height} · DPR ${dpr} · Buf ${bufferWidth}×${bufferHeight}${tierNote}${mobile ? ' · Mobile' : ''}`;
  }

  return {
    el,
    setVisible,
    isVisible: () => visible,
    update,
  };
}
