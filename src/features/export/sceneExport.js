// The one way pictures of a canvas leave the app. Same options as Excalidraw's exportToSvg / exportToBlob, plus what
// Sketchizi paints over the canvas (sceneDecorations.js), so a picture matches the screen. A scene without any of it
// gets Excalidraw's result untouched.

import "../canvas/arrowLabel.js";
import { fontStringFor, needsRichPaint } from "../canvas/richText/layout.js";
import { textOf } from "../canvas/richText/charModel.js";
import { withoutComments } from "../comments/commentModel.js";
import { decorationOverflow, decorationsMarkup, hasDecorations, paintDecorations } from "./sceneDecorations.js";

const DEFAULT_PADDING = 10; // Excalidraw's own default
const MAX_CANVAS_SIDE = 16384;
const MAX_CANVAS_AREA = 16384 * 16384;
const SVG_NS = "http://www.w3.org/2000/svg";
const isFrame = (element) => element.type === "frame" || element.type === "magicframe";

/** Same choice as Excalidraw: children of a frame do not count, the frame does. */
function rootElements(elements) {
  const frames = new Set(elements.filter(isFrame).map((element) => element.id));
  return elements.filter((element) => frames.has(element.id) || !frames.has(element.frameId));
}

async function prepare(options) {
  const { getCommonBounds, restoreElements } = await import("@excalidraw/excalidraw");
  // The exporter restores the scene the same way first, so both work from identical geometry.
  const elements = restoreElements(options.elements, null, { deleteInvisibleElements: true }).filter((element) => !element.isDeleted);
  const { appState = {}, exportingFrame = null } = options;
  const [minX, minY, maxX, maxY] = getCommonBounds(exportingFrame ? [exportingFrame] : rootElements(elements));
  const bounds = { minX, minY, maxX, maxY };
  // A picture of one frame is cut at the frame; any other picture grows to show titles and badges at its edge.
  const wanted = options.exportPadding ?? DEFAULT_PADDING;
  const padding = exportingFrame ? 0 : Math.max(wanted, decorationOverflow(elements, bounds) + 2);

  let mapColor = (color) => color;
  if (appState.exportWithDarkMode) {
    const { applyDarkModeFilter } = await import("@excalidraw/common");
    mapColor = (color) => applyDarkModeFilter(color);
  }
  if (document.fonts?.load) {
    await Promise.all(elements.filter(needsRichPaint).map((element) => document.fonts.load(fontStringFor(element), textOf(element)).catch(() => [])));
  }
  return {
    elements,
    mapColor,
    padding,
    width: maxX - minX + padding * 2,
    options: { ...options, exportPadding: padding },
    background: appState.exportBackground && appState.viewBackgroundColor !== "transparent" ? appState.viewBackgroundColor || null : null,
    // Frame names add room at the top only, so the origin is measured from the bottom edge.
    originFor: (height) => ({ x: padding - minX, y: height - padding - maxY }),
  };
}

export async function exportSceneToSvg(request) {
  const options = { ...request, elements: withoutComments(request.elements) };
  const { exportToSvg } = await import("@excalidraw/excalidraw");
  if (!hasDecorations(options.elements)) return exportToSvg(options);
  const scene = await prepare(options);
  const svg = await exportToSvg(scene.options);
  const height = Number(svg.getAttribute("viewBox").split(/\s+/)[3]);
  const measure = document.createElement("canvas").getContext("2d");
  const markup = decorationsMarkup(scene.elements, {
    mapColor: scene.mapColor,
    background: scene.background,
    measureText: (font, text) => { measure.font = font; return measure.measureText(text); },
  });
  const origin = scene.originFor(height);
  const parsed = new DOMParser().parseFromString(
    `<g xmlns="${SVG_NS}" class="sketchizi-decorations" transform="translate(${origin.x} ${origin.y})">${markup}</g>`, "image/svg+xml",
  );
  if (parsed.getElementsByTagName("parsererror").length) throw new Error("Unable to add canvas formatting to the exported SVG");
  svg.appendChild(svg.ownerDocument.importNode(parsed.documentElement, true));
  return svg;
}

/** Canvas context whose colors go through the dark theme's color mapping, like the rest of a dark export. */
function withMappedColors(context, mapColor) {
  return new Proxy(context, {
    get(target, key) { const value = target[key]; return typeof value === "function" ? value.bind(target) : value; },
    set(target, key, value) { target[key] = (key === "fillStyle" || key === "strokeStyle") ? mapColor(value) : value; return true; },
  });
}

/** Largest scale up to `wanted` at which a picture still fits in a canvas every current browser can encode. */
export function fitScale(width, height, wanted) {
  return Math.min(wanted, MAX_CANVAS_SIDE / Math.max(width, height), Math.sqrt(MAX_CANVAS_AREA / (width * height)));
}

/** PNG at `scale` times the drawing's size. */
export async function exportSceneToBlob(options) {
  return (await exportSceneToPng(options)).blob;
}

/** Same, as `{ blob, scale }`: a huge canvas comes out at the largest scale that fits, never less than 1. */
export async function exportSceneToPng({ scale: wanted = 1, ...request }) {
  let scale = wanted;
  // Excalidraw ignores appState.exportScale here; the size of the canvas it draws on is what decides.
  const options = wanted === 1 ? request : {
    ...request,
    getDimensions: (width, height) => {
      scale = Math.max(1, fitScale(width, height, wanted));
      return { width: width * scale, height: height * scale, scale };
    },
  };
  const blob = await drawPng(options);
  return { blob, scale };
}

async function drawPng(request) {
  const options = { ...request, elements: withoutComments(request.elements) };
  const { exportToBlob } = await import("@excalidraw/excalidraw");
  if (!hasDecorations(options.elements)) return exportToBlob(options);
  const scene = await prepare(options);
  const base = await createImageBitmap(await exportToBlob(scene.options));
  const canvas = decorated(base, scene);
  base.close?.();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Unable to encode PNG"))), "image/png");
  });
}

/** The picture as a canvas, for showing it right away: no time goes into making a file of it. */
export async function exportSceneToCanvas(request) {
  const options = { ...request, elements: withoutComments(request.elements) };
  const { exportToCanvas } = await import("@excalidraw/excalidraw");
  if (!hasDecorations(options.elements)) return exportToCanvas(options);
  const scene = await prepare(options);
  return decorated(await exportToCanvas(scene.options), scene);
}

/** A canvas with `base` and what Sketchizi paints over it. */
function decorated(base, scene) {
  const newCanvas = () => Object.assign(document.createElement("canvas"), { width: base.width, height: base.height });
  const canvas = newCanvas();
  const layer = newCanvas();
  const scale = base.width / scene.width;
  const origin = scene.originFor(base.height / scale);
  const context = layer.getContext("2d");
  context.setTransform(scale, 0, 0, scale, origin.x * scale, origin.y * scale);
  paintDecorations(withMappedColors(context, scene.mapColor), scene.elements, { background: scene.background });
  const output = canvas.getContext("2d");
  output.drawImage(base, 0, 0);
  output.drawImage(layer, 0, 0);
  return canvas;
}
