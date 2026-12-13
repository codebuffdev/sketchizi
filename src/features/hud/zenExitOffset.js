// Keeps the bottom-right Focus pill clear of Excalidraw's "Exit zen mode" button.
// Both live in the same corner; the exit button is localized and so has no fixed width, so we measure it.

export const EXIT_ZEN_SELECTOR = ".excalidraw .disable-zen-mode";
export const EXIT_ZEN_GAP_PX = 10; // gap-2.5
export const EXIT_ZEN_SHIFT_VAR = "--sk-exit-zen-shift";

/** Horizontal distance (px) the dock must move left: exit-button width + gap. 0 when there is no usable button. */
export function computeExitZenShift(buttonWidth, gap = EXIT_ZEN_GAP_PX) {
  const width = Number(buttonWidth);
  if (!Number.isFinite(width) || width <= 0) return 0;
  return Math.ceil(width) + gap;
}

/**
 * Watches the exit button while Zen is on and writes the shift onto `target` as a CSS variable.
 * Clears the variable (so the dock slides back) when Zen is off. Returns a cleanup function.
 */
export function watchExitZenOffset({ target, active, doc = document, win = window }) {
  if (!target) return () => {};
  const write = (px) => {
    if (px > 0) target.style.setProperty(EXIT_ZEN_SHIFT_VAR, `${px}px`);
    else target.style.removeProperty(EXIT_ZEN_SHIFT_VAR);
  };
  if (!active) { write(0); return () => {}; }

  let button = null;
  let resizeObserver = null;
  const measure = () => {
    const found = doc.querySelector(EXIT_ZEN_SELECTOR);
    if (found !== button) {
      resizeObserver?.disconnect();
      button = found;
      if (button && typeof win.ResizeObserver === "function") {
        resizeObserver = new win.ResizeObserver(measure);
        resizeObserver.observe(button);
      }
    }
    const hidden = button && win.getComputedStyle(button).display === "none";
    write(button && !hidden ? computeExitZenShift(button.getBoundingClientRect().width) : 0);
  };

  // Excalidraw mounts the button after zenModeEnabled flips, so also watch its container.
  let frame = 0;
  const schedule = () => { if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; measure(); }); };
  const root = doc.querySelector(".excalidraw") || doc.body;
  const mutationObserver = typeof win.MutationObserver === "function" ? new win.MutationObserver(schedule) : null;
  mutationObserver?.observe(root, { childList: true, subtree: true });
  win.addEventListener("resize", schedule);
  measure();

  return () => {
    if (frame) win.cancelAnimationFrame(frame);
    mutationObserver?.disconnect();
    resizeObserver?.disconnect();
    win.removeEventListener("resize", schedule);
    write(0);
  };
}
