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

  function update({ fps, width, height, dpr, mobile }) {
    if (!visible) return;
    el.textContent = `${fps} FPS · ${width}×${height} · DPR ${dpr}${mobile ? ' · Mobile' : ''}`;
  }

  return {
    el,
    setVisible,
    isVisible: () => visible,
    update,
  };
}
