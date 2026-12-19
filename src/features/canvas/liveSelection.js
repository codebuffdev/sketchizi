// The selected elements exactly as Excalidraw has them right now.
//
// App.jsx keeps a `selectedElements` snapshot in React state, but that snapshot is refreshed by the scene
// pipeline, which is deliberately coalesced while a move / resize / rotate gesture runs (and skipped for
// some restore paths). Anything drawn ON TOP of a shape (size labels, the focus grid) must therefore read
// geometry from the live scene, or it lags behind the shape it is labelling.
//
// `fallback` is returned when no API is available yet (first render, tests).
export function getLiveSelectedElements(api, fallback = []) {
  const state = api?.getAppState?.();
  const scene = api?.getSceneElements?.();
  if (!state || !Array.isArray(scene)) return fallback;
  const selectedIds = state.selectedElementIds || {};
  const ids = new Set(Object.keys(selectedIds).filter((id) => selectedIds[id]));
  if (!ids.size) return [];
  return scene.filter((element) => element && !element.isDeleted && ids.has(element.id));
}

// The canvas colour as it appears on screen. Excalidraw stores the LIGHT colour in viewBackgroundColor and, in
// dark theme, paints it through THEME_FILTER = "invert(93%) hue-rotate(180deg)". An overlay that has to blend
// into the canvas (the size label's backing) must use the filtered colour, or it shows as a white/odd box.
// Returns null for transparent / unknown colours so callers can fall back.
export function getDisplayedCanvasBackground(appState) {
  const raw = String(appState?.viewBackgroundColor || "").trim().toLowerCase();
  const hex = raw.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (!hex) return null;
  const digits = hex[1].length === 3 ? hex[1].split("").map((c) => c + c).join("") : hex[1];
  let [r, g, b] = [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16));
  if (appState?.theme === "dark") {
    // invert(93%)
    [r, g, b] = [r, g, b].map((c) => c * (1 - 2 * 0.93) + 255 * 0.93);
    // hue-rotate(180deg) (CSS filter matrix with cos = -1, sin = 0)
    [r, g, b] = [
      -0.574 * r + 1.43 * g + 0.144 * b,
      0.426 * r + 0.43 * g + 0.144 * b,
      0.426 * r + 1.43 * g - 0.856 * b,
    ];
  }
  const out = [r, g, b].map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, "0"));
  return `#${out.join("")}`;
}
