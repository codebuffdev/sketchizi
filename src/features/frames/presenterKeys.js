// The keyboard while presenting. The listener is added when this file loads, before any part of the app adds its own, so
// a presenter really gets every key first and no shortcut (a tool, the command window) can act behind the slide.

let handler = null;

/** Shortcuts that stay the browser's while presenting: reload, close, new tab or window, copy, quit. */
const BROWSER_KEYS = new Set(["r", "w", "t", "n", "c", "q", "tab"]);

/** What a key does on a slide: "next", "back", "first", "last", "exit", "laser", "browser" (left alone) or "" (ignored). */
export function presenterAction({ key = "", ctrlKey, metaKey, altKey }) {
  if (/^F\d+$/.test(key)) return "browser";
  if (ctrlKey || metaKey) return BROWSER_KEYS.has(key.toLowerCase()) ? "browser" : "";
  if (altKey) return "browser";
  switch (key) {
    case "ArrowRight": case "ArrowDown": case "PageDown": case " ": case "Enter": return "next";
    case "ArrowLeft": case "ArrowUp": case "PageUp": case "Backspace": return "back";
    case "Home": return "first";
    case "End": return "last";
    case "Escape": return "exit";
    case "l": case "L": return "laser";
    default: return "";
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("keydown", (event) => {
    if (!handler) return;
    event.stopImmediatePropagation();
    const action = presenterAction(event);
    if (action === "browser") return;
    event.preventDefault();
    if (action && !(event.repeat && (action === "laser" || action === "exit"))) handler(action);
  }, true);
}

/** Sends every key to `onAction` until the returned function is called. */
export function takeKeyboard(onAction) {
  handler = onAction;
  return () => { if (handler === onAction) handler = null; };
}
