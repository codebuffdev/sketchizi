# Compact laptop HUD + auto-fade while drawing (default)

Files: `src/styles/compact-hud.css`, `src/features/hud/hudAutoFade.js`, `useHudAutoFade.js`,
`DesktopAppHeader.jsx` (rail toggle), `CanvasStartDate.jsx` (short badge), `App.jsx` (`sk-compact-hud` root class).

## Density tokens (`.app.canvas-first-header.sk-compact-hud`)
| | Laptop (`max-width:1536px` or `max-height:900px`) | Large display |
|---|---|---|
| edge | 10px | 14px |
| pill height / font / gap | 30px / 12px / 6px | 34px / 13px / 8px |

Right dock: 36px wide, 28px buttons, 2px gap, pinned in the top-right corner on the same Y as the pill row; the sliders button is removed and the pill row sits immediately left of the dock. Bottom-left dock trigger: 34x34.
Below 1280px the "Edited ..." pill shows calendar icon + short badge (`6m`); full text stays in tooltip, aria-label and popover.

## Rail behaviour
Collapsed (default, >=1025px): avatar + `...` toggle (plus a pinned Pin button or any control with an open popover).
Expands on click, or on mouse hover (120ms), and folds back 1.2s after the pointer leaves unless pinned/clicked open.
Ctrl/Cmd+Shift+H also toggles it. Flyouts open below the pill row, to the left of the dock.

## Auto-fade
`hudAutoFade.js` sets `data-hud-drawing="true"` on `<html>` for a primary-pointer drag (>=3px) that starts on the canvas.
CSS fades all HUD clusters to 0.08 / `pointer-events:none` (150ms) and `pointerup`/`pointercancel` removes it.
It never starts from a HUD control, with a modal or HUD popover open, or on a second finger (pinch).
Opt out: `localStorage.setItem("sketchizi.hud.autoFade", "off")`.

## Verification status
Node tests: `tests/hud-auto-fade.test.js`, `tests/compact-hud-layout.test.js` (21 pass); full suite unchanged
(28 pre-existing failures before and after). **Not verified in a browser** (no node_modules/network in the build sandbox):
run `npm ci && npm run dev` and check 1366x768, 1440x900, 1536x864.
