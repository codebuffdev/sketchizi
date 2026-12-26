// The drawing that belongs to a tab. A Markdown page can have one next to its text: the canvas behind the page holds it
// while the page is open, and the tab's snapshot holds it otherwise.

/** `{ elements, files }` of a tab. `api` is given only for the tab that is open. */
export function sceneOfTab(tab, api = null) {
  const stored = { elements: Array.isArray(tab?.snapshot?.elements) ? tab.snapshot.elements : [], files: tab?.snapshot?.files || {} };
  const records = api ? (api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || []) : [];
  // Deleted elements stay in the list, so a list with nothing at all is a canvas that is still starting, not an emptied one.
  if (!records.length) return stored;
  return { elements: records, files: { ...stored.files, ...(api.getFiles?.() || {}) } };
}
