import { useEffect } from "react";

/**
 * The installed-app title bar (src/styles/window-controls-overlay.css) is built from separately positioned,
 * fixed elements, so CSS alone cannot know how wide the right-hand controls or the centred active-tab group
 * really are. They change with the chapter chip, the "Dev · Postgres :8090" chip, the save-status label,
 * the tab name, and so on. Guessing those widths made the centred tab slide underneath the right-hand controls.
 *
 * This hook measures both groups and publishes the real widths as the variables the layout already uses:
 *   --wco-ctl-w       width of the right-hand controls          (right bound of the centre group)
 *   --wco-active-half half the width of the active-tab group    (how far the centre group extends sideways)
 * The CSS then keeps the group clear of the controls. It is a no-op outside the installed-app title bar.
 */
const TITLEBAR_QUERY = "(display-mode: window-controls-overlay), (display-mode: standalone) and (min-width: 768px), (display-mode: fullscreen) and (min-width: 768px)";
const CONTROLS_SELECTOR = ".desktop-app-top-controls";
const ACTIVE_GROUP_SELECTOR = ".desktop-app-canvas-tabs-topbar";

export function measureTitlebarLayout(root) {
  const controls = root.querySelector(CONTROLS_SELECTOR);
  const group = root.querySelector(ACTIVE_GROUP_SELECTOR);
  const next = {};
  // offsetWidth is layout width (unaffected by transforms) and is 0 while an element is display:none.
  if (controls && controls.offsetWidth > 0) next["--wco-ctl-w"] = `${Math.ceil(controls.offsetWidth)}px`;
  if (group && group.offsetWidth > 0) next["--wco-active-half"] = `${Math.ceil(group.offsetWidth / 2)}px`;
  return next;
}

export function applyTitlebarLayout(root, values) {
  for (const [name, value] of Object.entries(values)) {
    if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
  }
}

export default function useTitlebarLayoutSync(anchorRef) {
  // Runs after every render of the header, so a remounted control group is picked up again; the observers
  // below handle size changes that happen without a render (labels, fonts, window resizes).
  useEffect(() => {
    const anchor = anchorRef?.current;
    const root = anchor?.closest?.(".app");
    if (!root || typeof window === "undefined" || !window.matchMedia?.(TITLEBAR_QUERY).matches) return undefined;

    let frame = 0;
    const sync = () => {
      frame = 0;
      applyTitlebarLayout(root, measureTitlebarLayout(root));
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(sync); };

    sync();
    let observer = null;
    if (typeof ResizeObserver === "function") {
      observer = new ResizeObserver(schedule);
      for (const selector of [CONTROLS_SELECTOR, ACTIVE_GROUP_SELECTOR]) {
        const element = root.querySelector(selector);
        if (element) observer.observe(element);
      }
    }
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", schedule);
    };
  });
}
