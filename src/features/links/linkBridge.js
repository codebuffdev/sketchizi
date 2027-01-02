// Small bridge between the app shell and the active Markdown editor, which keeps its blocks in local state.
// The editor registers an API while mounted; the shell uses it to read fresh text, anchor a block, insert a link at the
// caret, and reveal (scroll to and flash) a block after a link click. A reveal that arrives before the target tab has
// mounted is parked and taken by the editor on mount.

let editor = null;
let pendingReveal = null;

export function registerMarkdownEditor(api) {
  editor = api;
  return () => { if (editor === api) editor = null; };
}
export const getMarkdownEditor = () => editor;

export function setPendingReveal(part, tabId) { pendingReveal = part ? { part, tabId, at: Date.now() } : null; }
/** Takes the parked reveal for `tabId` once; stale ones (over 10 s) are dropped. */
export function takePendingReveal(tabId) {
  const found = pendingReveal;
  if (!found || found.tabId !== tabId || Date.now() - found.at > 10000) return null;
  pendingReveal = null;
  return found.part;
}

/** How much of a scrolling area's top lies under the bar at the top of the window (slim-bar.css). */
export const coveredTop = (scroller) => (typeof getComputedStyle === "function" && scroller instanceof Element && parseFloat(getComputedStyle(scroller).scrollPaddingTop)) || 0;

/**
 * Scrolls `scroller` (and nothing else) so `el` sits at its top or middle. Unlike el.scrollIntoView, this never scrolls the
 * outer containers: those are clipped by design, but scrollIntoView still moves them and shifts the whole editor.
 */
export function scrollWithin(scroller, el, block = "start", { margin = 16, behavior = "smooth" } = {}) {
  if (!scroller || !el) return false;
  const box = scroller.getBoundingClientRect(), covered = coveredTop(scroller);
  const rect = el.getBoundingClientRect();
  const delta = block === "center" ? rect.top + rect.height / 2 - (box.top + (box.height + covered) / 2) : rect.top - box.top - covered - margin;
  scroller.scrollTo({ top: Math.max(0, scroller.scrollTop + delta), behavior });
  return true;
}

/** Scrolls an element to the middle and flashes it. The CSS class does the animation. */
export function flashElement(el) {
  if (!el) return false;
  const scroller = el.closest(".mdt-editor");
  if (scroller) scrollWithin(scroller, el, "center"); else el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.classList.remove("sk-link-flash");
  void el.offsetWidth; // restart the animation if it is already running
  el.classList.add("sk-link-flash");
  window.setTimeout(() => el.classList.remove("sk-link-flash"), 1800);
  return true;
}

/**
 * The app shell registers a "link host" so overlays that live deep in the tree (canvas pills, diagram embeds, the split
 * pane) can read tab data and open links without prop drilling. `subscribe` fires whenever the tabs change.
 *   host = { getTabs(), describe(address), open(address), openDiagramPicker(cb), subscribe(fn) }
 */
let host = null;
const listeners = new Set();
export function setLinkHost(next) { host = next; return () => { if (host === next) host = null; }; }
export const getLinkHost = () => host;
export const subscribeLinkHost = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const notifyLinkHost = () => listeners.forEach((fn) => { try { fn(); } catch { /* a bad listener must not stop the others */ } });
