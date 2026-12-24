// What the Docker Compose and Kubernetes studios share: which one was used last, the YAML being worked on, and where a
// diagram made from it goes.

const LAST_STUDIO_KEY = "sketchizi.devopsStudio.last.v1";
const DRAFT_KEY = "sketchizi.devopsStudio.draft.v1.";
export const DEVOPS_STUDIOS = Object.freeze([["docker", "Docker Compose"], ["kubernetes", "Kubernetes"]]);
export const isDevOpsStudio = (id) => DEVOPS_STUDIOS.some(([known]) => known === id);

const storage = (name) => { try { return globalThis[name] || null; } catch { return null; } };

export function readLastStudio(store = storage("localStorage")) {
  try { const id = store?.getItem(LAST_STUDIO_KEY); return isDevOpsStudio(id) ? id : "docker"; } catch { return "docker"; }
}
export function rememberLastStudio(id, store = storage("localStorage")) {
  try { if (isDevOpsStudio(id)) store?.setItem(LAST_STUDIO_KEY, id); } catch { /* The next visit opens Docker Compose. */ }
}

/**
 * The YAML left in a studio, so closing it or switching to the other one loses nothing. Kept for this browser tab only:
 * these files often hold passwords, which must not stay on the device. Null when there is none.
 */
export function readStudioDraft(id, store = storage("sessionStorage")) {
  try { const text = store?.getItem(DRAFT_KEY + id); return typeof text === "string" ? text : null; } catch { return null; }
}
export function writeStudioDraft(id, text, store = storage("sessionStorage")) {
  try { store?.setItem(DRAFT_KEY + id, text); return true; } catch { return false; }
}

/**
 * Where the YAML suggestions go: under the line being typed, or above it when there is more room there.
 * `lineTop` and `lineBottom` are that line's edges inside an editor `height` pixels tall.
 */
export function suggestionPlacement(lineTop, lineBottom, height) {
  const below = height - lineBottom;
  return below >= 270 || below >= lineTop
    ? { top: Math.max(8, lineBottom), bottom: "auto", maxHeight: Math.max(96, Math.min(270, below - 8)) }
    : { top: "auto", bottom: Math.max(8, height - lineTop), maxHeight: Math.max(96, Math.min(270, lineTop - 8)) };
}

/** Whether a tab shows a canvas a diagram can go on; Pages, Thinking Board and Markdown tabs do not. */
export const isDrawingTab = (tab) => Boolean(tab) && ["canvas", "system-design", "frames"].includes(tab.type || "canvas");

const DIAGRAM_GAP = 120;
/**
 * How far to move a new diagram so that it never lands on what is already drawn: [dx, dy], both boxes being
 * [left, top, right, bottom]. It stays put on an empty canvas or a free spot, else goes to the right of everything.
 */
export function offsetBesideDrawing(diagram, drawing) {
  if (!drawing || !diagram) return [0, 0];
  const apart = diagram[0] >= drawing[2] || diagram[2] <= drawing[0] || diagram[1] >= drawing[3] || diagram[3] <= drawing[1];
  return apart ? [0, 0] : [drawing[2] + DIAGRAM_GAP - diagram[0], drawing[1] - diagram[1]];
}
