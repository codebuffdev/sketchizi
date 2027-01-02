// Browser side of diagram export: find or draw the picture for an embed, and turn it into a PNG.
// Best source first: the open canvas tab (freshest), then the copy saved in the document, then the archived tab
// ("recently closed"), then this browser's last-drawn cache. Static embeds only ever use their saved copy.

import { exportSceneToSvg } from "../export/sceneExport.js";
import { parseLinkAddress } from "./linkAddress.js";
import { STATIC_ADDRESS, parseEmbedCode, parseEmbedTheme } from "./embedPayload.js";
import { loadEmbedSnapshot } from "./diagramEmbedCache.js";
import { parseSpot } from "../page-drawing/drawingSpots.js";
import { drawingSvg } from "../page-drawing/drawingPicture.js";
import { svgForViewing, svgSize } from "./embedToCanvas.js";
import { drawableScale, fitPicture } from "./fitPicture.js";

const PADDING = 12;
const storageOrNull = () => { try { return window.localStorage; } catch { return null; } };

/** SVG text of a tab (or one frame of it). Keeps its real width and height, unlike the on-screen embed. */
export async function renderTabSvg(tab, partId = null, theme = "") {
  const elements = (tab?.snapshot?.elements ?? []).filter((e) => e && !e.isDeleted);
  const frame = partId ? elements.find((e) => e.id === partId && e.type === "frame") : null;
  if (!elements.length) return "";
  const state = tab.snapshot?.appState ?? {};
  const svg = await exportSceneToSvg({
    elements, files: tab.snapshot?.files ?? {}, exportPadding: PADDING,
    appState: { exportBackground: true, exportEmbedScene: true, viewBackgroundColor: state.viewBackgroundColor || "#ffffff", exportWithDarkMode: theme ? theme === "dark" : state.theme === "dark" },
    ...(frame ? { exportingFrame: frame } : {}),
  });
  return svg.outerHTML;
}

/** SVG text of one rectangle of a canvas tab, `{ x, y, w, h }` in canvas units, cut off at its edges. Its own 0,0 is the rectangle's corner. */
export async function renderAreaSvg(tab, area) {
  // The exporter leaves out what belongs to another frame than the one it is asked for, so here nothing belongs to one.
  const elements = (tab?.snapshot?.elements ?? []).filter((e) => e && !e.isDeleted).map((e) => (e.frameId ? { ...e, frameId: null } : e));
  if (!elements.length) return "";
  const state = tab.snapshot?.appState ?? {};
  const svg = await exportSceneToSvg({
    elements, files: tab.snapshot?.files ?? {}, exportPadding: 0,
    appState: { exportBackground: true, viewBackgroundColor: state.viewBackgroundColor || "#ffffff", exportWithDarkMode: state.theme === "dark" },
    exportingFrame: {
      id: "sketchizi-area", type: "frame", name: null, x: area.x, y: area.y, width: area.w, height: area.h, angle: 0, strokeColor: "transparent",
      backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", roughness: 0, roundness: null, opacity: 100, groupIds: [],
      frameId: null, boundElements: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, updated: 1, link: null, locked: false,
    },
  });
  return svg.outerHTML;
}

/** `{ svg, name } | null` for one embed fence body. Never throws. */
export async function pictureForEmbed(code, host) {
  const { address, snapshot } = parseEmbedCode(code);
  const spot = parseSpot(address);
  if (spot) { // a drawing of the page itself
    try {
      const svg = await drawingSvg(host?.drawings?.scene() || {}, spot, { background: true });
      return svg ? { svg: svg.outerHTML, name: "Drawing" } : null;
    } catch { return null; }
  }
  if (address === STATIC_ADDRESS) return snapshot ? { svg: snapshot.svg, name: snapshot.name } : null;
  const parsed = parseLinkAddress(address);
  const partId = parsed?.part?.kind === "el" ? parsed.part.id : null;
  const liveTab = host?.getTabs?.().find((t) => t.id === parsed?.tabId) ?? null;
  const closed = !liveTab ? host?.getClosedTab?.(parsed?.tabId) ?? null : null;
  const tab = liveTab ?? (closed ? { id: parsed.tabId, name: closed.name, snapshot: closed.snapshot } : null);
  if (tab) {
    try {
      const svg = await renderTabSvg(tab, partId, parseEmbedTheme(code));
      if (svg) return { svg, name: tab.name || snapshot?.name || "" };
    } catch { /* fall back to a saved copy */ }
  }
  if (snapshot) return { svg: snapshot.svg, name: snapshot.name };
  const cached = loadEmbedSnapshot(storageOrNull(), address);
  return cached ? { svg: cached.svg, name: cached.name } : null;
}

/** Resolves every embed code to its picture: `Map(code -> { svg, name } | null)`. */
export async function resolveDiagramPictures(codes, host) {
  const entries = await Promise.all(codes.map(async (code) => [code, await pictureForEmbed(code, host)]));
  return new Map(entries);
}

/** Draws the SVG onto a canvas and returns a PNG Blob (2x for crispness), or null when the browser cannot. */
export const svgToPngBlob = (svg, scale = 2) => withPicture(svg, (encode) => encode(scale, "image/png"));

/** The picture of an SVG in at most `limit` bytes, as `{ blob, scale }` (see fitPicture.js), or null when the browser cannot draw it. */
export const svgToFittingPicture = (svg, { limit, scale = 2 } = {}) => withPicture(svg, (encode, size) => {
  const most = drawableScale(size, scale);
  return fitPicture(encode, { limit, scale: most, minScale: Math.min(1, most) });
});

/** Loads the SVG once and calls `use(encode, size)`, where `encode(scale, type)` draws it and gives the file. */
async function withPicture(svg, use) {
  try {
    const { width, height } = svgSize(svg);
    // An SVG drawn through <img> cannot reach the page's fonts: put every face its text uses inside it first.
    // Loaded on demand: it bundles font files, which only the browser build can import.
    const { embedSvgFonts } = await import("./svgFontEmbed.js");
    const withFonts = await embedSvgFonts(svgForViewing(svg));
    const url = URL.createObjectURL(new Blob([withFonts], { type: "image/svg+xml;charset=utf-8" }));
    try {
      const img = new Image();
      await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = url; });
      // Embedded fonts are decoded asynchronously; give them a moment so the first draw does not use the fallback.
      if (typeof img.decode === "function") await img.decode().catch(() => {});
      const canvas = document.createElement("canvas");
      let drawn = 0;
      return await use((scale, type) => {
        if (drawn !== scale) {
          canvas.width = Math.max(1, Math.round(width * scale));
          canvas.height = Math.max(1, Math.round(height * scale));
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          drawn = scale;
        }
        return new Promise((resolve) => canvas.toBlob(resolve, type, 1)); // 1: WebP without loss
      }, { width, height });
    } finally { URL.revokeObjectURL(url); }
  } catch { return null; }
}

/**
 * The PNG of an SVG as a `data:image/png;base64,...` string, so it can travel inside pasted HTML (one paste, no files).
 * Wide diagrams are scaled down so the clipboard payload stays reasonable. Returns "" when the browser cannot draw it.
 */
export async function svgToPngDataUri(svg, { scale = 2, maxWidth = 2000 } = {}) {
  try {
    const { width } = svgSize(svg);
    const fit = width > 0 ? Math.min(scale, maxWidth / width) : scale;
    const blob = await svgToPngBlob(svg, Math.max(0.25, fit));
    if (!blob) return "";
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
      reader.onerror = () => resolve("");
      reader.readAsDataURL(blob);
    });
  } catch { return ""; }
}
