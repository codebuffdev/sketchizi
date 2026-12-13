import { useEffect, useRef, useState } from "react";

// Header zoom pill: shows the live percentage and resets the viewport to 100%
// in one click. It runs the existing view.reset-zoom command, so behaviour
// matches Ctrl+0 and the View menu. Zoom in/out shortcuts and wheel/pinch zoom
// are handled elsewhere and are untouched.
//
// In the installed app's title bar the pill also carries − / + buttons and a ▾ menu. They are optional: each one
// renders only when the matching handler is passed, and they are hidden by CSS outside Window Controls Overlay
// mode, so the browser-mode header looks and behaves exactly as before.
function readZoomPercent(api) {
  const value = Number(api?.getAppState?.()?.zoom?.value);
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) : 100;
}

const MinusGlyph = () => (
  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M3.5 8h9" /></svg>
);
const PlusGlyph = () => (
  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9" /></svg>
);
const CaretGlyph = () => (
  <svg viewBox="0 0 16 16" width="10" height="10" fill="currentColor" aria-hidden="true"><path d="M3.5 6h9L8 11.2 3.5 6Z" /></svg>
);

export default function CanvasZoomControl({ api, onReset, onZoomIn, onZoomOut, menuItems = [] }) {
  const [percent, setPercent] = useState(() => readZoomPercent(api));
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapRef = useRef(null);
  const menuRef = useRef(null);
  const triggerRef = useRef(null);

  useEffect(() => {
    setPercent(readZoomPercent(api));
    if (!api?.onChange) return undefined;
    const unsubscribe = api.onChange((_elements, appState) => {
      const value = Number(appState?.zoom?.value);
      if (Number.isFinite(value) && value > 0) {
        const next = Math.round(value * 100);
        setPercent((current) => (current === next ? current : next));
      }
    });
    return () => { if (typeof unsubscribe === "function") unsubscribe(); };
  }, [api]);

  useEffect(() => {
    if (menuOpen) menuRef.current?.querySelector('[role="menuitem"]')?.focus();
  }, [menuOpen]);

  const closeMenu = (restoreFocus) => {
    setMenuOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  const onMenuKeyDown = (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") return;
    const buttons = [...(menuRef.current?.querySelectorAll('[role="menuitem"]') ?? [])];
    if (!buttons.length) return;
    event.preventDefault();
    const at = buttons.indexOf(document.activeElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
      : event.key === "ArrowDown" ? (at + 1) % buttons.length : (at - 1 + buttons.length) % buttons.length;
    buttons[next].focus();
  };

  useEffect(() => {
    if (!menuOpen) return undefined;
    const closeOutside = (event) => {
      if (!wrapRef.current?.contains(event.target)) setMenuOpen(false);
    };
    const closeEscape = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    };
    document.addEventListener("pointerdown", closeOutside, true);
    window.addEventListener("keydown", closeEscape, true);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      window.removeEventListener("keydown", closeEscape, true);
    };
  }, [menuOpen]);

  const items = Array.isArray(menuItems) ? menuItems.filter((item) => item && typeof item.onSelect === "function") : [];

  return (
    <div className={`desktop-app-zoom-wrap${menuOpen ? " is-menu-open" : ""}`} ref={wrapRef}>
      {onZoomOut && (
        <button type="button" className="desktop-app-zoom-step desktop-app-zoom-out" aria-label="Zoom out" title="Zoom out" onClick={() => onZoomOut()}>
          <MinusGlyph />
        </button>
      )}
      <button
        type="button"
        className="desktop-app-zoom-control"
        aria-label="Reset zoom to 100%"
        title="Reset zoom to 100% (Ctrl+0)"
        onClick={() => onReset?.()}
      >
        {percent}%
      </button>
      {onZoomIn && (
        <button type="button" className="desktop-app-zoom-step desktop-app-zoom-in" aria-label="Zoom in" title="Zoom in" onClick={() => onZoomIn()}>
          <PlusGlyph />
        </button>
      )}
      {items.length > 0 && (
        <button
          type="button"
          ref={triggerRef}
          className="desktop-app-zoom-step desktop-app-zoom-menu-trigger"
          aria-label="Zoom options"
          title="Zoom options"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <CaretGlyph />
        </button>
      )}
      {menuOpen && items.length > 0 && (
        <div className="desktop-app-zoom-menu" role="menu" aria-label="Zoom options" ref={menuRef} onKeyDown={onMenuKeyDown}>
          {items.map((item) => (
            <button
              type="button"
              role="menuitem"
              key={item.id}
              onClick={() => { closeMenu(false); item.onSelect(); }}
            >
              <span className="desktop-app-zoom-menu-label">{item.label}</span>
              {item.shortcut && <kbd>{item.shortcut}</kbd>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
