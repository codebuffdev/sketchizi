// What the Docker Compose, Kubernetes, SQL and Terraform studios share: which one was used last, the text being worked on, and where a
// diagram made from it goes.

const LAST_STUDIO_KEY = "sketchizi.devopsStudio.last.v1";
const DRAFT_KEY = "sketchizi.devopsStudio.draft.v1.";
export const DEVOPS_STUDIOS = Object.freeze([["docker", "Docker Compose"], ["kubernetes", "Kubernetes"], ["sql", "SQL"], ["terraform", "Terraform"]]);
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

/** The name for a new diagram's tab: the project's, numbered when a tab with that name is open already. */
export function diagramTabName(name, fallback, tabs = []) {
  const base = String(name || "").trim().slice(0, 40) || fallback;
  const taken = new Set(tabs.map((tab) => tab.name));
  if (!taken.has(base)) return base;
  let number = 2;
  while (taken.has(`${base} ${number}`)) number += 1;
  return `${base} ${number}`;
}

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

const overlap = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
/** [dx, dy] that puts a new diagram where the one it replaces was, or null when there was none or something is in the way. */
export function offsetInPlace(diagram, replaced, drawn = []) {
  if (!diagram || !replaced) return null;
  const [dx, dy] = [replaced[0] - diagram[0], replaced[1] - diagram[1]];
  const placed = [diagram[0] + dx, diagram[1] + dy, diagram[2] + dx, diagram[3] + dy];
  return drawn.some((box) => overlap(placed, box)) ? null : [dx, dy];
}

/** Whether an element is part of a diagram the Kubernetes studio made from YAML: a card, or a box and its headings. */
export function isKubernetesDiagramPart(element) {
  if (element.customData?.kubernetesDiagram && element.type !== "arrow") return true;
  const made = element.customData?.kubernetesManifestResource;
  return Boolean(made?.importedFromYaml || made?.properties?.importedFromYaml);
}

/**
 * The canvas without the Kubernetes diagram that a new one replaces: its cards, the arrows between them, and the words on
 * those arrows are marked deleted, everything else stays. `replacedBounds` is where the diagram was, null when there was none.
 */
export function replaceKubernetesDiagram(elements) {
  const live = elements.filter((element) => !element.isDeleted);
  const parts = live.filter(isKubernetesDiagramPart);
  if (!parts.length) return { kept: elements, replacedBounds: null };
  const resources = new Set(parts.map((element) => element.customData.kubernetesManifestResource?.properties?.manifestResourceId).filter(Boolean));
  const cards = new Set(parts.map((element) => element.id));
  const gone = new Set(cards);
  for (const element of live) {
    if (element.type !== "arrow") continue;
    const link = element.customData?.kubernetesRelationship;
    // syncKubernetesRelationshipMetadata() takes that data off these arrows, so their id and the card they are tied to count too.
    const tied = element.id.startsWith("k8s-link-") && (cards.has(element.startBinding?.elementId) || cards.has(element.endBinding?.elementId));
    if (tied || (link && (resources.has(link.fromResourceId) || resources.has(link.toResourceId)))) gone.add(element.id);
  }
  for (const element of live) if (element.type === "text" && gone.has(element.containerId)) gone.add(element.id);
  const changed = (element, patch) => ({ ...element, ...patch, version: (element.version || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: Date.now() });
  return {
    kept: elements.map((element) => {
      if (gone.has(element.id)) return element.isDeleted ? element : changed(element, { isDeleted: true });
      if (!element.boundElements?.some((bound) => gone.has(bound.id))) return element;
      return changed(element, { boundElements: element.boundElements.filter((bound) => !gone.has(bound.id)) });
    }),
    replacedBounds: [
      Math.min(...parts.map((p) => p.x)), Math.min(...parts.map((p) => p.y)),
      Math.max(...parts.map((p) => p.x + p.width)), Math.max(...parts.map((p) => p.y + p.height)),
    ],
  };
}
