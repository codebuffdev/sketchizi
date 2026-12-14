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

/** Scrolls an element to the middle and flashes it. The CSS class does the animation. */
export function flashElement(el) {
  if (!el) return false;
  el.scrollIntoView({ block: "center", behavior: "smooth" });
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
