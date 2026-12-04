const STORAGE_PREFIX = 'pzo.panel.layout.v1.';

export function initDraggablePanel(panel, { storageId, handle = 'header', pinEl } = {}) {
  if (!panel || !storageId) return null;
  panel.classList.add('pzo-floating-panel');

  const handleEl = typeof handle === 'string' ? panel.querySelector(handle) : handle;
  if (!handleEl) return null;

  let pinned = false;
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let startLeft = 0;
  let startTop = 0;

  function readLayout() {
    try {
      const raw = localStorage.getItem(`${STORAGE_PREFIX}${storageId}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeLayout(layout) {
    try {
      localStorage.setItem(`${STORAGE_PREFIX}${storageId}`, JSON.stringify(layout));
    } catch {
      /* private mode */
    }
  }

  function applyCentered() {
    panel.classList.remove('is-positioned');
    panel.classList.add('is-centered');
    panel.style.left = '';
    panel.style.top = '';
    panel.style.right = '';
    panel.style.bottom = '';
    panel.style.transform = '';
  }

  function applyPixels(left, top) {
    panel.classList.remove('is-centered');
    panel.classList.add('is-positioned');
    const w = panel.offsetWidth || 280;
    const h = panel.offsetHeight || 200;
    const clampedL = Math.min(Math.max(8, left), window.innerWidth - w - 8);
    const clampedT = Math.min(Math.max(8, top), window.innerHeight - h - 8);
    panel.style.transform = 'none';
    panel.style.left = `${clampedL}px`;
    panel.style.top = `${clampedT}px`;
    return { left: clampedL, top: clampedT };
  }

  function ensurePixelPosition() {
    if (panel.classList.contains('is-centered')) {
      const r = panel.getBoundingClientRect();
      applyPixels(r.left, r.top);
    }
  }

  function persist() {
    if (panel.classList.contains('is-centered')) {
      writeLayout({ centered: true, pinned });
      return;
    }
    const r = panel.getBoundingClientRect();
    writeLayout({ left: r.left, top: r.top, pinned, centered: false });
  }

  function setPinned(on) {
    pinned = !!on;
    handleEl.classList.toggle('pzo-drag-locked', pinned);
    if (pinEl) {
      pinEl.classList.toggle('active', pinned);
      pinEl.title = pinned ? 'Unpin to drag panel' : 'Pin at this position';
      pinEl.setAttribute('aria-pressed', pinned ? 'true' : 'false');
    }
    persist();
  }

  const saved = readLayout();
  if (saved && !saved.centered && typeof saved.left === 'number' && typeof saved.top === 'number') {
    pinned = !!saved.pinned;
    requestAnimationFrame(() => applyPixels(saved.left, saved.top));
  } else {
    applyCentered();
    pinned = !!saved?.pinned;
  }

  pinEl?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    setPinned(!pinned);
  });

  handleEl.classList.add('pzo-panel-drag-handle');
  handleEl.addEventListener('pointerdown', (e) => {
    if (pinned || e.button !== 0) return;
    if (e.target.closest('button, input, select, a, label')) return;
    dragging = true;
    ensurePixelPosition();
    const r = panel.getBoundingClientRect();
    startLeft = r.left;
    startTop = r.top;
    startX = e.clientX;
    startY = e.clientY;
    handleEl.setPointerCapture(e.pointerId);
    panel.classList.add('is-dragging');
    e.preventDefault();
  });

  handleEl.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    applyPixels(startLeft + e.clientX - startX, startTop + e.clientY - startY);
  });

  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    panel.classList.remove('is-dragging');
    try {
      handleEl.releasePointerCapture(e.pointerId);
    } catch {
      /* ok */
    }
    persist();
  };
  handleEl.addEventListener('pointerup', endDrag);
  handleEl.addEventListener('pointercancel', endDrag);

  handleEl.addEventListener('dblclick', (e) => {
    if (e.target.closest('button, input, select, a')) return;
    applyCentered();
    persist();
  });

  requestAnimationFrame(() => setPinned(pinned));

  return {
    setPinned,
    isPinned: () => pinned,
    resetCenter() {
      applyCentered();
      persist();
    },
  };
}