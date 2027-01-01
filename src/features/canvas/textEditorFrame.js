// "Precision Drafting" frame for the text box open in Excalidraw's editor: a sharp 2px-radius steel-mist
// hairline box with a faint scrim and four 4x4px corner anchor ticks (all styled in alignment-guides.css).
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

import { computeBoundTextPosition } from "@excalidraw/element";
import { isFitted } from "./containerAutoExpand/containerFit.js";

export const FRAME_CLASS = "sketchizi-text-editor-frame";
export const FRAME_PAD_X = 8;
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
export const LIGHT_CARET = "#0f172a";
export const CORNER_TICKS = ["tl", "tr", "bl", "br"];

// The caret is forced to a high-contrast color per theme, whatever the text's ink. `filtered` says
// whether the textarea itself is inside Excalidraw's dark-theme filter (invert + hue-rotate); the
// displayed caret is then the inverse of the stored one, so the light theme value is stored instead.
export function resolveCaretColor({ isDark, filtered = false }) {
  if (!isDark) return LIGHT_CARET;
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
    for (const corner of CORNER_TICKS) {
      const tick = document.createElement("span");
      tick.className = `${FRAME_CLASS}__tick ${FRAME_CLASS}__tick--${corner}`;
      frame.appendChild(tick);
    }
    container.insertBefore(frame, textarea);
  }
  return frame;
}

function setStyle(node, key, value) {
  if (node.style.getPropertyValue(key) !== value) node.style.setProperty(key, value);
}

// Runtime twin of the CSS override: Excalidraw writes inline styles on the textarea at mount and on
// every resize, and the app-wide focus-visible rule adds an outline + ring + 8px radius. Inline
// !important beats both, and sync() re-runs whenever the textarea's style attribute changes.
// Only the frame draws the box, so the textarea and its container keep no border of their own.
const NEUTRAL_EDITOR_STYLE = [
  ["border", "0"],
  ["border-radius", "2px"],
  ["outline", "none"],
  ["box-shadow", "none"],
  ["background", "transparent"],
];

export function enforceDraftingEditorStyle(node) {
  if (!node?.style) return;
  for (const [key, value] of NEUTRAL_EDITOR_STYLE) {
    if (node.style.getPropertyValue(key) !== value || node.style.getPropertyPriority(key) !== "important") {
      node.style.setProperty(key, value, "important");
    }
  }
}

/**
 * Finished words stand in the middle of their shape as one block, however their lines are aligned (containerFit.js). The
 * editor writes lines that are not centred at the edge of the shape, so they would jump when it closes: this moves it there.
 */
function blockShift(element, api) {
  if (!element?.containerId || element.textAlign === "center") return "";
  const elements = new Map(api.getSceneElements().map((one) => [one.id, one])), shape = elements.get(element.containerId);
  if (!shape || shape.locked || !isFitted(shape)) return "";
  const { x } = computeBoundTextPosition({ ...shape, angle: 0 }, element, elements), angle = Number(shape.angle) || 0;
  const by = (shape.x + shape.width / 2 - x - element.width / 2) * (api.getAppState().zoom?.value || 1);
  return Math.abs(by) < 0.5 ? "" : `${(by * Math.cos(angle)).toFixed(1)}px ${(by * Math.sin(angle)).toFixed(1)}px`;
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
  setStyle(textarea.parentElement, "--sk-block-shift", blockShift(element, api) || "none");
  const frame = ensureFrame(textarea);
  enforceDraftingEditorStyle(textarea);
  enforceDraftingEditorStyle(textarea.parentElement);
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
  const caret = resolveCaretColor({ isDark: isDarkCanvas(textarea), filtered: hasThemeFilter(textarea) });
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
  // Focus is what switches on the app-wide :focus-visible outline: re-assert right away.
  const onFocus = (event) => { if (event.target?.matches?.(EDITOR_SELECTOR)) schedule(); };
  root.addEventListener("focusin", onFocus, true);
  const unsubscribe = apiRef?.current?.onChange?.(schedule);
  watch();
  schedule();
  return () => {
    if (frameId) cancelAnimationFrame(frameId);
    if (poll) clearInterval(poll);
    tree?.disconnect();
    observers.forEach((observer) => observer.disconnect());
    root.removeEventListener("input", onInput, true);
    root.removeEventListener("focusin", onFocus, true);
    if (typeof unsubscribe === "function") unsubscribe();
    root.querySelectorAll(`.${FRAME_CLASS}`).forEach((node) => node.remove());
  };
}
