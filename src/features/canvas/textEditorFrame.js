// Ink-Adaptive Hairline Ghost frame for the text box open in Excalidraw's editor.
//
// Excalidraw positions the editing <textarea> absolutely inside
// `.excalidraw-textEditorContainer`. We add ONE sibling wrapper element
// (`.sketchizi-text-editor-frame`) that is sized and placed around the textarea. It is the only
// element that draws a focus frame: the textarea itself has no border, outline or shadow, and the
// canvas selection rectangle / handles are suppressed by CSS while the editor exists.
//
// --active-ink is the element's strokeColor, so a swatch click recolors the frame in real time.
// The wrapper is inflated around the textarea (never the other way round), so the text and the
// top-left (x, y) anchor never move while the box grows.

export const FRAME_CLASS = "sketchizi-text-editor-frame";
export const FRAME_PAD_X = 6;
export const FRAME_PAD_Y = 4;
const EDITOR_SELECTOR = ".excalidraw-textEditorContainer textarea";

export function safeInk(value, fallback = "#2f2f33") {
  const color = String(value || "").trim();
  return /^#[0-9a-f]{3,8}$/i.test(color) || /^rgba?\(\s*[\d.\s,%]+\)$/i.test(color) ? color : fallback;
}

function parseColor(value) {
  const text = String(value || "").trim();
  let m = /^#([0-9a-f]{3,8})$/i.exec(text);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = h.split("").map((c) => c + c).join("");
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
  }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(text);
  if (!m) return null;
  const alpha = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  return { r: +m[1], g: +m[2], b: +m[3], a: alpha };
}

export function luminance(color) {
  const c = parseColor(color);
  if (!c) return null;
  const lin = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

export const DARK_CARET = "#f8fafc";
export const LIGHT_CARET = "#1e293b";

// The caret must be readable on the canvas it is shown over. In dark mode Excalidraw's theme filter
// (invert + hue-rotate) may or may not be applied to the textarea, so a raw stroke color such as
// #1e1e1e can end up dark-on-dark (or transparent). `filtered` says whether the textarea itself is
// inside that filter; the *displayed* ink is then the inverse of the stored one.
export function resolveCaretColor({ ink, isDark, filtered = false }) {
  const parsed = parseColor(ink);
  if (!isDark) {
    // Light canvas: keep the ink unless it is transparent or too pale to see on white.
    const lum = luminance(ink);
    if (!parsed || parsed.a < 0.5 || lum === null || lum > 0.6) return LIGHT_CARET;
    return ink;
  }
  if (!parsed || parsed.a < 0.5) return DARK_CARET;
  const lum = luminance(ink);
  const displayedLum = filtered ? 1 - lum : lum;
  // Displayed ink bright enough for the dark canvas: keep it (stored value if filtered, since the filter inverts it).
  if (displayedLum >= 0.35) return ink;
  // Otherwise force a bright caret; pre-invert it when the textarea is filtered.
  return filtered ? LIGHT_CARET : DARK_CARET;
}

function isDarkCanvas(textarea) {
  const root = textarea.closest(".excalidraw");
  if (root?.classList.contains("theme--dark")) return true;
  if (root?.classList.contains("theme--light")) return false;
  return !!textarea.closest(".theme-dark, [data-theme='dark']");
}

function hasThemeFilter(textarea) {
  try {
    const own = getComputedStyle(textarea).filter;
    if (own && own !== "none") return true;
    const container = textarea.parentElement && getComputedStyle(textarea.parentElement).filter;
    return !!container && container !== "none";
  } catch { return false; }
}

export function computeFrameBox({ left, top, width, height }, padX = FRAME_PAD_X, padY = FRAME_PAD_Y) {
  return { left: left - padX, top: top - padY, width: width + padX * 2, height: height + padY * 2 };
}

function ensureFrame(textarea) {
  const container = textarea.parentElement;
  let frame = container.querySelector(`:scope > .${FRAME_CLASS}`);
  if (!frame) {
    frame = document.createElement("div");
    frame.className = FRAME_CLASS;
    frame.setAttribute("aria-hidden", "true");
    container.insertBefore(frame, textarea);
  }
  return frame;
}

function setStyle(node, key, value) {
  if (node.style.getPropertyValue(key) !== value) node.style.setProperty(key, value);
}

function sync(root, apiRef) {
  const textarea = root.querySelector(EDITOR_SELECTOR);
  if (!textarea) {
    root.querySelectorAll(`.${FRAME_CLASS}`).forEach((node) => node.remove());
    return;
  }
  const api = apiRef?.current;
  const editingId = api?.getAppState?.()?.editingTextElement?.id;
  const element = editingId
    ? (api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || []).find((candidate) => candidate.id === editingId)
    : null;
  const ink = safeInk(element?.strokeColor ?? textarea.style.color);
  const frame = ensureFrame(textarea);
  // offset* ignore rotation; the textarea's own transform is mirrored below so a rotated box stays framed.
  const box = computeFrameBox({
    left: textarea.offsetLeft,
    top: textarea.offsetTop,
    width: textarea.offsetWidth,
    height: textarea.offsetHeight,
  });
  setStyle(frame, "--active-ink", ink);
  setStyle(frame, "left", `${box.left}px`);
  setStyle(frame, "top", `${box.top}px`);
  setStyle(frame, "width", `${box.width}px`);
  setStyle(frame, "height", `${box.height}px`);
  setStyle(frame, "transform", textarea.style.transform || "none");
  setStyle(frame, "transform-origin", textarea.style.transformOrigin || "50% 50%");
  const caret = resolveCaretColor({ ink, isDark: isDarkCanvas(textarea), filtered: hasThemeFilter(textarea) });
  if (textarea.style.getPropertyValue("caret-color") !== caret || textarea.style.getPropertyPriority("caret-color") !== "important") {
    textarea.style.setProperty("caret-color", caret, "important");
  }
  if (!frame.style.getPropertyValue("--caret-color") || frame.style.getPropertyValue("--caret-color") !== caret) {
    frame.style.setProperty("--caret-color", caret);
  }
}

// Returns a cleanup function.
export function attachTextEditorFrame({ root, apiRef }) {
  if (!root || typeof requestAnimationFrame !== "function") return () => {};
  let frameId = 0;
  const schedule = () => {
    if (frameId) return;
    frameId = requestAnimationFrame(() => { frameId = 0; sync(root, apiRef); });
  };
  const observers = [];
  let watched = null;
  let poll = 0;
  const watch = () => {
    const textarea = root.querySelector(EDITOR_SELECTOR);
    if (textarea === watched) return;
    watched = textarea;
    observers.forEach((observer) => observer.disconnect());
    observers.length = 0;
    if (poll) { clearInterval(poll); poll = 0; }
    if (!textarea) return;
    // Scene-only changes (a swatch click updating strokeColor) never touch the DOM: sample while editing.
    poll = setInterval(schedule, 120);
    // Auto-grow: Excalidraw resizes the textarea through inline style on input / font changes.
    if (typeof MutationObserver === "function") {
      const styleObserver = new MutationObserver(schedule);
      styleObserver.observe(textarea, { attributes: true, attributeFilter: ["style"] });
      observers.push(styleObserver);
    }
    if (typeof ResizeObserver === "function") {
      const resizeObserver = new ResizeObserver(schedule);
      resizeObserver.observe(textarea);
      observers.push(resizeObserver);
    }
  };
  const tree = typeof MutationObserver === "function" ? new MutationObserver(() => { watch(); schedule(); }) : null;
  tree?.observe(root, { childList: true, subtree: true });
  const onInput = (event) => { if (event.target?.matches?.(EDITOR_SELECTOR)) schedule(); };
  root.addEventListener("input", onInput, true);
  const unsubscribe = apiRef?.current?.onChange?.(schedule);
  watch();
  schedule();
  return () => {
    if (frameId) cancelAnimationFrame(frameId);
    if (poll) clearInterval(poll);
    tree?.disconnect();
    observers.forEach((observer) => observer.disconnect());
    root.removeEventListener("input", onInput, true);
    if (typeof unsubscribe === "function") unsubscribe();
    root.querySelectorAll(`.${FRAME_CLASS}`).forEach((node) => node.remove());
  };
}
