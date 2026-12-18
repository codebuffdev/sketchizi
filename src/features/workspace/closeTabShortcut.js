/**
 * Ctrl+W / Cmd+W closes the active Sketchizi tab instead of the browser tab.
 *  - Each press closes the active tab (same path as its × button: unsaved-draft prompt, pinned tabs stay).
 *  - Pressing it again while that prompt is open picks "Close & keep in Local Drafts" (reopen with Ctrl/Cmd+Shift+T),
 *    so holding a rhythm of Ctrl+W clears every tab without ever deleting anything.
 *  - When no tabs are left the welcome screen shows; the next press is left to the browser, which closes the window.
 *
 * Browsers decide whether a page ever sees this key: installed apps (PWA windows) and Firefox deliver it to the page;
 * a normal Chrome / Edge tab keeps it for itself and closes the tab before any script runs.
 */
export function isCloseTabShortcut(event) {
  if (!event || event.isComposing) return false;
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return false;
  return String(event.key || "").toLowerCase() === "w" || event.code === "KeyW";
}

/**
 * @returns {{ action: "close", tabId: string } | { action: "close-todo", canvasId: string } | { action: "close-keep", tabId: string } | { action: "swallow" } | { action: "browser" }}
 *  close-keep = the close prompt is up: close that tab and keep it in Local Drafts.
 *  swallow = keep the browser from closing, do nothing (tabs still restoring).
 *  browser = nothing left to close: let the browser handle it.
 */
export function decideCloseTabShortcut({ ready, tabs = [], activeId = null, prompt = null }) {
  if (!ready) return { action: "swallow" };
  if (prompt) return prompt.tabId ? { action: "close-keep", tabId: prompt.tabId } : { action: "swallow" };
  if (!tabs.length) return { action: "browser" };
  const id = String(activeId || "");
  if (id.startsWith("todo:")) return { action: "close-todo", canvasId: id.slice("todo:".length) };
  const active = tabs.find((tab) => tab.id === id) || tabs[0];
  return { action: "close", tabId: active.id };
}

/** Ctrl+Shift+T / Cmd+Shift+T: reopen the most recently closed tab (same browser caveat as Ctrl+W). */
export function isReopenTabShortcut(event) {
  if (!event || event.isComposing) return false;
  if (!(event.ctrlKey || event.metaKey) || event.altKey || !event.shiftKey) return false;
  return String(event.key || "").toLowerCase() === "t" || event.code === "KeyT";
}

/** Newest closed tab first (pushClosedTab prepends), or null when there is nothing to reopen. */
export function latestClosedTabId(closedTabs = []) {
  const record = Array.isArray(closedTabs) ? closedTabs.find((item) => item?.closedId) : null;
  return record ? record.closedId : null;
}
