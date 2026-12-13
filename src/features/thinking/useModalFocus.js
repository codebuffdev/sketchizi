import { useEffect, useRef } from "react";

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex='-1'])";

/** Moves focus into a dialog on open, keeps Tab inside it, calls `onClose` on Escape, and restores focus on close. */
export function useModalFocus(ref, onClose) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose; // a new callback each render must not re-run the effect (it would steal focus back)
  useEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    const previous = document.activeElement;
    const focusables = () => [...root.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    (root.querySelector("[data-autofocus]") || focusables()[0] || root).focus?.();
    const onKey = (event) => {
      if (event.key === "Escape") { event.stopPropagation(); closeRef.current(); return; }
      if (event.key !== "Tab") return;
      const items = focusables();
      if (!items.length) { event.preventDefault(); return; }
      const first = items[0]; const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    root.addEventListener("keydown", onKey);
    return () => { root.removeEventListener("keydown", onKey); if (previous instanceof HTMLElement && document.contains(previous)) previous.focus(); };
  }, [ref]);
}
