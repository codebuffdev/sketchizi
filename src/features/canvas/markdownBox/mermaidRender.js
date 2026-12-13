/**
 * Lazy Mermaid loader + render cache. The `mermaid` package is only fetched the first time a diagram is
 * needed. Every failure (package missing, bad syntax, tainted canvas) resolves to null so callers can fall
 * back to showing the diagram source instead of breaking the card.
 */
import { getMdTheme, normalizeMdTheme } from "./markdownBoxTheme.js";

export const mermaidKey = (code, theme) => `${normalizeMdTheme(theme)}\u0000${String(code ?? "").trim()}`;

const cache = new Map();      // key -> Promise<entry|null>
const settled = new Map();    // key -> entry|null (once known)
let engine = null;
let engineTheme = null;
let queue = Promise.resolve();
let counter = 0;

async function loadEngine() {
  if (!engine) {
    engine = import("mermaid").then((mod) => mod.default || mod).catch(() => null);
  }
  return engine;
}

function readSize(svg) {
  const box = svg.match(/viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/);
  if (box) return { width: Math.ceil(Number(box[1])), height: Math.ceil(Number(box[2])) };
  const w = svg.match(/\swidth="([\d.]+)(?:px)?"/);
  const h = svg.match(/\sheight="([\d.]+)(?:px)?"/);
  return w && h ? { width: Math.ceil(Number(w[1])), height: Math.ceil(Number(h[1])) } : null;
}

/** Standalone <svg> markup with explicit pixel size, safe to load through an <img>. */
export function svgForImage(svg, width, height) {
  return svg.replace(/<svg([^>]*)>/, (_, attrs) => {
    const cleaned = attrs.replace(/\s(?:width|height)="[^"]*"/g, "").replace(/\sstyle="[^"]*"/g, "");
    const ns = /xmlns=/.test(cleaned) ? "" : ' xmlns="http://www.w3.org/2000/svg"';
    return `<svg${cleaned}${ns} width="${width}" height="${height}">`;
  });
}

function loadImage(svg, width, height) {
  if (typeof Image === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgForImage(svg, width, height))}`;
  });
}

async function renderNow(code, theme) {
  const mermaid = await loadEngine();
  if (!mermaid) return null;
  const palette = getMdTheme(theme);
  if (engineTheme !== palette.mermaidTheme) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: palette.mermaidTheme,
      fontFamily: "Inter, 'Segoe UI', system-ui, sans-serif",
      // Plain SVG text (no <foreignObject>) so the diagram can be painted onto a canvas without tainting it.
      flowchart: { htmlLabels: false },
      themeVariables: { background: "transparent" },
    });
    engineTheme = palette.mermaidTheme;
  }
  counter += 1;
  const id = `sk-md-mermaid-${counter}`;
  try {
    const { svg } = await mermaid.render(id, code);
    const size = readSize(svg);
    if (!size || !(size.width > 0) || !(size.height > 0)) return null;
    const image = await loadImage(svg, size.width, size.height);
    return { svg, width: size.width, height: size.height, image };
  } catch {
    if (typeof document !== "undefined") document.getElementById(`d${id}`)?.remove();
    return null;
  }
}

/** Render (or reuse) a diagram. Resolves to { svg, width, height, image } or null when it cannot be drawn. */
export function renderMermaid(code, theme) {
  const source = String(code ?? "").trim();
  if (!source) return Promise.resolve(null);
  const key = mermaidKey(source, theme);
  if (!cache.has(key)) {
    const job = queue.then(() => renderNow(source, theme));
    queue = job.catch(() => null);
    cache.set(key, job.then((entry) => { settled.set(key, entry); return entry; }));
  }
  return cache.get(key);
}

/** Already-rendered diagram, or undefined while pending / never requested. */
export const peekMermaid = (code, theme) => settled.get(mermaidKey(code, theme));

/** Forget failures so a later retry (e.g. after installing the package) can succeed. */
export function forgetFailedDiagrams() {
  for (const [key, entry] of settled) {
    if (entry === null) { settled.delete(key); cache.delete(key); }
  }
}
