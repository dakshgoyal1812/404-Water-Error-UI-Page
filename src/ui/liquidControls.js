/**
 * Builds the draggable Apple Liquid Glass "Liquid Controls" panel on the left side
 * and wires every button and slider to the live underwater scene.
 */
export function createLiquidControls(container, handlers) {
  const panel = document.createElement('aside');
  panel.className = 'liquid-panel';
  panel.setAttribute('aria-label', 'Liquid Controls');

  panel.innerHTML = /* html */ `
    <div class="liquid-panel-header" data-drag-handle="true" title="Drag panel">
      <div class="liquid-panel-title-wrap">
        <span class="liquid-grip" aria-hidden="true"></span>
        <span class="liquid-panel-title">Liquid Controls</span>
      </div>
      <button type="button" class="liquid-collapse-btn" aria-label="Toggle controls" aria-expanded="true">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
    </div>

    <div class="liquid-panel-body">
      <div class="liquid-btn-grid">
        <button type="button" class="liquid-btn" data-action="wave">Send a wave</button>
        <button type="button" class="liquid-btn" data-action="shake">Shake window</button>
        <button type="button" class="liquid-btn" data-action="tilt" aria-pressed="false">Tilt mode</button>
        <button type="button" class="liquid-btn" data-action="toss">Toss a digit</button>
        <button type="button" class="liquid-btn" data-action="bubbles">Bubbles</button>
        <button type="button" class="liquid-btn" data-action="sound" aria-pressed="false">Sound</button>
      </div>

      <div class="liquid-sliders">
        <label class="liquid-slider-row">
          <span class="liquid-slider-head">
            <span>Water level</span>
            <span class="liquid-slider-val" id="val-water-level">45%</span>
          </span>
          <input id="slider-water-level" class="liquid-range" type="range" min="0.22" max="0.65" step="0.01" value="0.45" />
        </label>

        <label class="liquid-slider-row">
          <span class="liquid-slider-head">
            <span>Gravity</span>
            <span class="liquid-slider-val" id="val-gravity">9.8 m/s²</span>
          </span>
          <input id="slider-gravity" class="liquid-range" type="range" min="2" max="20" step="0.1" value="9.81" />
        </label>
      </div>

      <div class="liquid-footer-row">
        <button type="button" class="liquid-btn liquid-btn-subtle" data-action="reset">Reset</button>
        <button type="button" class="liquid-btn liquid-btn-subtle" data-action="fullscreen">Fullscreen</button>
      </div>
    </div>
  `;

  container.appendChild(panel);

  const waterSlider = panel.querySelector('#slider-water-level');
  const waterVal = panel.querySelector('#val-water-level');
  const gravSlider = panel.querySelector('#slider-gravity');
  const gravVal = panel.querySelector('#val-gravity');
  const tiltBtn = panel.querySelector('[data-action="tilt"]');
  const soundBtn = panel.querySelector('[data-action="sound"]');
  const collapseBtn = panel.querySelector('.liquid-collapse-btn');
  const dragHandle = panel.querySelector('[data-drag-handle]');

  // Collapse on very narrow mobile screens initially? Keep expanded on desktop, toggleable everywhere
  function setCollapsed(collapsed) {
    panel.classList.toggle('is-collapsed', collapsed);
    collapseBtn.setAttribute('aria-expanded', String(!collapsed));
  }

  collapseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setCollapsed(!panel.classList.contains('is-collapsed'));
  });

  // Draggable header
  let dragState = null;

  dragHandle.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const rect = panel.getBoundingClientRect();
    panel.style.left = `${rect.left}px`;
    panel.style.top = `${rect.top}px`;
    panel.style.bottom = 'auto';
    panel.style.transform = 'none';

    dragState = {
      pointerId: e.pointerId,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
    };
    panel.classList.add('is-dragging');
    try {
      dragHandle.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const rect = panel.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
    const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
    const nextLeft = Math.min(Math.max(8, e.clientX - dragState.offsetX), maxLeft);
    const nextTop = Math.min(Math.max(8, e.clientY - dragState.offsetY), maxTop);
    panel.style.left = `${nextLeft}px`;
    panel.style.top = `${nextTop}px`;
  });

  function stopDrag(e) {
    if (!dragState) return;
    if (e && e.pointerId !== undefined && e.pointerId !== dragState.pointerId) return;
    panel.classList.remove('is-dragging');
    try {
      if (e?.pointerId !== undefined) dragHandle.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    dragState = null;
  }

  window.addEventListener('pointerup', stopDrag);
  window.addEventListener('pointercancel', stopDrag);

  // Keep panel within bounds or snap back to CSS responsive dock when resizing to narrow/short screens
  window.addEventListener('resize', () => {
    if (window.innerWidth <= 768 || window.innerHeight <= 580) {
      panel.style.left = '';
      panel.style.top = '';
      panel.style.bottom = '';
      panel.style.transform = '';
      return;
    }
    if (!panel.style.left || !panel.style.top) return;
    const rect = panel.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
    const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
    panel.style.left = `${Math.min(Math.max(8, rect.left), maxLeft)}px`;
    panel.style.top = `${Math.min(Math.max(8, rect.top), maxTop)}px`;
  });

  // Button actions
  panel.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    if (action === 'wave') handlers.onWave?.();
    if (action === 'shake') handlers.onShake?.();
    if (action === 'toss') handlers.onToss?.();
    if (action === 'bubbles') handlers.onBubbles?.();
    if (action === 'tilt') {
      const next = tiltBtn.getAttribute('aria-pressed') !== 'true';
      tiltBtn.setAttribute('aria-pressed', String(next));
      handlers.onTiltToggle?.(next);
    }
    if (action === 'sound') {
      handlers.onSoundToggle?.();
    }
    if (action === 'reset') handlers.onReset?.();
    if (action === 'fullscreen') handlers.onFullscreen?.();
  });

  waterSlider.addEventListener('input', () => {
    const v = parseFloat(waterSlider.value);
    waterVal.textContent = `${Math.round(v * 100)}%`;
    handlers.onWaterLevel?.(v);
  });

  gravSlider.addEventListener('input', () => {
    const v = parseFloat(gravSlider.value);
    gravVal.textContent = `${v.toFixed(1)} m/s²`;
    handlers.onGravity?.(v);
  });

  function syncUI({ waterLevel, gravity, tiltMode, soundOn }) {
    if (waterLevel !== undefined) {
      waterSlider.value = String(waterLevel);
      waterVal.textContent = `${Math.round(waterLevel * 100)}%`;
    }
    if (gravity !== undefined) {
      gravSlider.value = String(gravity);
      gravVal.textContent = `${Number(gravity).toFixed(1)} m/s²`;
    }
    if (tiltMode !== undefined) {
      tiltBtn.setAttribute('aria-pressed', String(!!tiltMode));
    }
    if (soundOn !== undefined) {
      soundBtn.setAttribute('aria-pressed', String(!!soundOn));
      soundBtn.textContent = soundOn ? 'Sound: On' : 'Sound';
    }
  }

  return {
    panel,
    syncUI,
    setCollapsed,
  };
}
