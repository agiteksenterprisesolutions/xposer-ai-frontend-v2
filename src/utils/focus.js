// src/utils/focus.js
//
// Moving focus when a screen swaps its content without a route change (a step
// of a multi-step flow). The route announcer does this on navigation; a step
// change has to ask for it (WCAG 2.4.3, XPAI-111), or focus falls to <body>
// and keyboard and screen-reader users start from the top again.

const isShown = (el) =>
  el.getClientRects().length > 0 && el.offsetHeight > 1 && !el.closest('.sr-only, [aria-hidden="true"]');

/**
 * Focus the heading of what is now on screen: an element marked
 * data-step-heading, else the visible <h1> in #main-content (a visually
 * hidden one only when there is nothing else). Returns whether it focused.
 */
export function focusMainHeading() {
  const main = document.getElementById('main-content');
  if (!main) return false;
  // A dialog that opened with the new content keeps focus: it is what the
  // reporter must deal with first, and taking focus behind it would leave
  // them outside the modal (signed-in "Is this the right place?", XPAI-111).
  if (document.querySelector('[role="dialog"][aria-modal="true"]')) return false;
  const candidates = [...main.querySelectorAll('[data-step-heading], h1')];
  const target = candidates.find(isShown) || main.querySelector('h1');
  if (!target) return false;
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: false });
  return true;
}

/** focusMainHeading once the new content has rendered. Returns a cancel function. */
export function focusMainHeadingSoon(delay = 60) {
  const timer = setTimeout(focusMainHeading, delay);
  return () => clearTimeout(timer);
}
