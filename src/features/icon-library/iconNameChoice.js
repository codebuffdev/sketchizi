// Whether an icon gets its name underneath when it is put on the canvas. Remembered on this device; on until switched off.
const KEY = "sketchizi.iconNames";
let shown = null;

export function iconNamesShown() {
  if (shown === null) { try { shown = globalThis.localStorage?.getItem(KEY) !== "0"; } catch { shown = true; } }
  return shown;
}

export function showIconNames(on) {
  shown = Boolean(on);
  try { globalThis.localStorage?.setItem(KEY, shown ? "1" : "0"); } catch { /* it lasts until the page closes */ }
}
