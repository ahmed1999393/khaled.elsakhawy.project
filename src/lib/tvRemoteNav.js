/**
 * AR TV Player v8.0.0 — 60fps Spatial TV Remote + Magic Remote Engine
 * src/lib/tvRemoteNav.js
 *
 * Features:
 * - Zero getComputedStyle inside spatial loop (60fps on LG webOS 4–25 & Samsung Tizen)
 * - Unified D-Pad + Magic Remote pointer hover synchronization
 * - Virtual Keyboard blur recovery (restores focus anchor cleanly after LG/Samsung VKB closes)
 * - Automatic modal focus trapping ([role="dialog"], [data-tv-modal="true"])
 * - Magic Remote scroll-wheel direction normalization on .ar-scroll containers
 * - Guaranteed OK / Enter / DPAD_CENTER activation
 */

const FOCUSABLE_SELECTOR = [
  '.tv-focusable:not([disabled]):not([aria-hidden="true"])',
  'button:not([disabled]):not([aria-hidden="true"]):not([data-tv-skip="true"])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
].join(', ');

let lastFocusedEl = null;
let lastKnownAnchor = null;

function clearRemoteHighlight() {
  if (lastFocusedEl) {
    lastFocusedEl.classList.remove('tv-remote-focused');
    lastFocusedEl = null;
  }
}

export function focusElementNow(el) {
  if (!el || !el.isConnected) return;
  if (lastFocusedEl && lastFocusedEl !== el) {
    lastFocusedEl.classList.remove('tv-remote-focused');
  }
  el.classList.add('tv-remote-focused');
  lastFocusedEl = el;
  lastKnownAnchor = el;
  try {
    el.focus({ preventScroll: true });
  } catch {
    try { el.focus(); } catch {}
  }
  try {
    el.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });
  } catch {
    try { el.scrollIntoView(false); } catch {}
  }
}

function getActiveScopeRoot() {
  const dialogs = document.querySelectorAll('[role="dialog"], [data-tv-modal="true"]');
  for (let i = dialogs.length - 1; i >= 0; i--) {
    if (dialogs[i].offsetParent !== null) return dialogs[i];
  }
  return document;
}

function getVisibleFocusables() {
  const root = getActiveScopeRoot();
  const nodes = root.querySelectorAll(FOCUSABLE_SELECTOR);
  const out = [];
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    if (el.offsetParent === null && el.tagName !== 'BODY') continue;
    if (el.dataset && el.dataset.tvSkip === 'true') continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 6 || rect.height < 6) continue;
    out.push({ el, rect });
  }
  return out;
}

function findNextElement(current, direction, list) {
  const cr = current.getBoundingClientRect();
  const cx = cr.left + cr.width * 0.5;
  const cy = cr.top + cr.height * 0.5;

  let best = null;
  let bestScore = Infinity;

  for (let i = 0; i < list.length; i++) {
    const { el, rect: r } = list[i];
    if (el === current) continue;

    const x = r.left + r.width * 0.5;
    const y = r.top + r.height * 0.5;
    const dx = x - cx;
    const dy = y - cy;

    let valid = false;
    let primary = 0;
    let secondary = 0;
    let hasOverlap = false;

    if (direction === 'right') {
      valid = dx > 6;
      primary = dx;
      secondary = Math.abs(dy);
      hasOverlap = r.bottom > cr.top && r.top < cr.bottom;
    } else if (direction === 'left') {
      valid = dx < -6;
      primary = -dx;
      secondary = Math.abs(dy);
      hasOverlap = r.bottom > cr.top && r.top < cr.bottom;
    } else if (direction === 'down') {
      valid = dy > 6;
      primary = dy;
      secondary = Math.abs(dx);
      hasOverlap = r.right > cr.left && r.left < cr.right;
    } else if (direction === 'up') {
      valid = dy < -6;
      primary = -dy;
      secondary = Math.abs(dx);
      hasOverlap = r.right > cr.left && r.left < cr.right;
    }

    if (!valid) continue;

    const score = primary + secondary * (hasOverlap ? 1.1 : 2.5);
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

export function initTvSpatialNavigation() {
  // Sync Magic Remote pointer hover cleanly with remote highlight
  const onPointerOver = (e) => {
    const target = e.target?.closest?.('.tv-focusable');
    if (!target || target.disabled || target.dataset?.tvSkip === 'true') return;
    if (lastFocusedEl && lastFocusedEl !== target) {
      lastFocusedEl.classList.remove('tv-remote-focused');
    }
    target.classList.add('tv-remote-focused');
    lastFocusedEl = target;
    lastKnownAnchor = target;
  };

  // Virtual keyboard close recovery: remember anchor so next D-Pad press continues cleanly
  const onFocusOut = (e) => {
    const el = e.target;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
      lastKnownAnchor = el;
    }
  };

  // Ensure Magic Remote scroll wheel scrolls .ar-scroll containers in natural direction
  const onWheel = (e) => {
    const scroller = e.target?.closest?.('.ar-scroll');
    if (!scroller) return;
    if (Math.abs(e.deltaY) > 0) {
      scroller.scrollTop += e.deltaY;
    }
  };

  const onKeyDown = (e) => {
    const active = document.activeElement;
    const tag = (active?.tagName || '').toLowerCase();
    const isTextInput =
      (tag === 'input' && !['button', 'submit', 'checkbox', 'radio'].includes(active.type)) ||
      tag === 'textarea';

    let dir = null;
    if (e.key === 'ArrowUp' || e.keyCode === 38 || e.keyCode === 19) dir = 'up';
    else if (e.key === 'ArrowDown' || e.keyCode === 40 || e.keyCode === 20) dir = 'down';
    else if (e.key === 'ArrowLeft' || e.keyCode === 37 || e.keyCode === 21) dir = 'left';
    else if (e.key === 'ArrowRight' || e.keyCode === 39 || e.keyCode === 22) dir = 'right';

    if (dir) {
      if (isTextInput && (dir === 'left' || dir === 'right')) {
        return;
      }
      e.preventDefault();

      const focusables = getVisibleFocusables();
      if (!focusables.length) return;

      const currentRef =
        (active && focusables.some((item) => item.el === active) && active) ||
        (lastKnownAnchor && focusables.some((item) => item.el === lastKnownAnchor) && lastKnownAnchor) ||
        null;

      if (!currentRef) {
        const pref =
          focusables.find((item) => item.el.dataset?.tvAutofocus === 'true')?.el ||
          focusables[0].el;
        focusElementNow(pref);
        return;
      }

      const next = findNextElement(currentRef, dir, focusables);
      if (next) {
        focusElementNow(next);
      } else if (active !== currentRef) {
        focusElementNow(currentRef);
      }
      return;
    }

    const isSelectKey =
      e.key === 'Enter' ||
      e.key === 'Select' ||
      e.key === 'Accept' ||
      e.keyCode === 13 ||
      e.keyCode === 23 ||
      e.keyCode === 66;

    if (isSelectKey && active && !isTextInput) {
      if (tag === 'select') return;
      if (tag === 'button' || tag === 'a') {
        e.preventDefault();
        active.click();
      } else if (e.keyCode === 23 || e.key === 'Select') {
        e.preventDefault();
        active.click();
      }
    }
  };

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('pointerover', onPointerOver, true);
  window.addEventListener('focusout', onFocusOut, true);
  window.addEventListener('wheel', onWheel, { passive: true });

  return () => {
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('pointerover', onPointerOver, true);
    window.removeEventListener('focusout', onFocusOut, true);
    window.removeEventListener('wheel', onWheel);
    clearRemoteHighlight();
  };
}
