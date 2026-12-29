// Whether Notebook pages take the whole window instead of a column that is easy to read. Kept for this browser.
export const WIDE_PAGE_STORAGE_KEY = "sketchizi.markdown.widePage";

export function loadWidePage(storage = typeof window === "undefined" ? null : window.localStorage) {
  try { return storage?.getItem(WIDE_PAGE_STORAGE_KEY) === "1"; } catch { return false; }
}

export function saveWidePage(wide, storage = typeof window === "undefined" ? null : window.localStorage) {
  try {
    if (wide) storage?.setItem(WIDE_PAGE_STORAGE_KEY, "1");
    else storage?.removeItem(WIDE_PAGE_STORAGE_KEY);
  } catch { /* storage can be blocked: the choice still applies until the tab is closed */ }
}
