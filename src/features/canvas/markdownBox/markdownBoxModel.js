import { contentFileId } from "../../workspace/binaryFileCache.js";
import { MD_METRICS, clampMdWidth, normalizeMdTheme } from "./markdownBoxTheme.js";
import { mermaidBlocksOf } from "./markdownBoxLayout.js";

export const MARKDOWN_BOX_DATA_KEY = "markdownBox";
export const MARKDOWN_BOX_SCHEMA = 1;
export const MARKDOWN_BOX_TOOL_ID = "markdownbox";
/** Hard cap so a runaway paste cannot produce an unrenderable bitmap. */
export const MAX_MARKDOWN_LENGTH = 40_000;

/** True for a live Excalidraw image element that carries Markdown box data. */
export function isMarkdownBoxElement(element) {
  const data = element?.customData?.[MARKDOWN_BOX_DATA_KEY];
  return Boolean(element) && element.type === "image" && !element.isDeleted && Boolean(data) && typeof data.source === "string";
}

function normalizeBox(box) {
  const width = Number(box?.width);
  const height = Number(box?.height);
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? { width: Math.round(width), height: Math.round(height) } : null;
}

export function normalizeMarkdownBoxData(data = {}) {
  const box = normalizeBox(data.box);
  return {
    v: MARKDOWN_BOX_SCHEMA,
    source: String(data.source ?? "").replace(/\r\n?/g, "\n").slice(0, MAX_MARKDOWN_LENGTH),
    theme: normalizeMdTheme(data.theme),
    width: clampMdWidth(data.width ?? MD_METRICS.defaultWidth),
    ...(box ? { box } : {}),
  };
}

export const readMarkdownBox = (element) => (isMarkdownBoxElement(element) ? normalizeMarkdownBoxData(element.customData[MARKDOWN_BOX_DATA_KEY]) : null);

/** `diagramState` ("1"/"0" per ```mermaid block) keeps a fallback bitmap from being reused once the diagram renders. */
export function markdownBoxFileId({ source, theme, width, box }, diagramState = "") {
  const size = normalizeBox(box);
  return contentFileId("md", `${normalizeMdTheme(theme)}\u0000${clampMdWidth(width)}\u0000${diagramState}\u0000${source}${size ? `\u0000${size.width}x${size.height}` : ""}`);
}

export const hasMermaid = (source) => mermaidBlocksOf(source).length > 0;

export const findMarkdownBoxes = (elements) => (elements || []).filter(isMarkdownBoxElement);

/** Topmost box whose bounds contain the scene point. */
export function hitTestMarkdownBox(elements, point, tolerance = 0) {
  const list = findMarkdownBoxes(elements);
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const el = list[i];
    if (point.x >= el.x - tolerance && point.x <= el.x + el.width + tolerance && point.y >= el.y - tolerance && point.y <= el.y + el.height + tolerance) return el;
  }
  return null;
}

/**
 * How a box sits on the canvas relative to its natural layout. Corner-resizing an image scales it uniformly,
 * so `scale` is element width over the natural width it was last painted at (data.box.width, else data.width).
 */
export function getMarkdownBoxGeometry(element, data) {
  const baseWidth = data?.box?.width > 0 ? data.box.width : data?.width || MD_METRICS.defaultWidth;
  const elementWidth = Number(element?.width);
  const scale = Number.isFinite(elementWidth) && elementWidth > 0 && baseWidth > 0 ? elementWidth / baseWidth : 1;
  return { scale };
}
