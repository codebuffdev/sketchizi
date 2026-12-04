import { normalizeSvgPaint, isPreservedPaint, isLocalGradientReference } from "./svgNormalizer.js";
import { parseSvgMarkup, serializeSvgDocument } from "./svgParser.js";
const FILL_SHAPES = new Set(["path", "rect", "circle", "ellipse", "polygon"]);
const DRAWABLE_SHAPES = new Set([...FILL_SHAPES, "polyline", "line"]);
function writePaint(node, property, color) {
  const declarations = String(node.getAttribute("style") || "").split(";").filter(Boolean);
  const next = declarations.filter((entry) => entry.split(":")[0]?.trim().toLowerCase() !== property);
  next.push(`${property}:${color} !important`); node.setAttribute("style", next.join(";"));
}
function recolorGradient(document, reference, color) {
  const match = isLocalGradientReference(reference); if (!match) return false;
  const gradient = [...document.querySelectorAll("[id]")].find((node) => node.getAttribute("id") === match[1]);
  if (!gradient || !["linearGradient", "radialGradient"].includes(gradient.localName)) return false;
  for (const stop of gradient.querySelectorAll("stop")) {
    const computed = normalizeSvgPaint(document).get(stop) || {};
    const original = computed["stop-color"] || stop.getAttribute("stop-color") || "black";
    if (!isPreservedPaint(original)) writePaint(stop, "stop-color", color);
  }
  return true;
}
function isFullCanvasBackgroundRect(node, document) {
  if (String(node.localName || "").toLowerCase() !== "rect") return false;
  const root = document.documentElement;
  const viewBox = String(root.getAttribute("viewBox") || "").trim().replaceAll(",", " ").split(" ").filter(Boolean).map(Number);
  const x = Number(node.getAttribute("x") || 0), y = Number(node.getAttribute("y") || 0);
  const width = String(node.getAttribute("width") || "").trim();
  const height = String(node.getAttribute("height") || "").trim();
  if (x !== 0 || y !== 0) return false;
  if (width === "100%" && height === "100%") return true;
  if (viewBox.length !== 4 || !viewBox.every(Number.isFinite)) return false;
  const [, , viewWidth, viewHeight] = viewBox;
  return Number(width) >= viewWidth && Number(height) >= viewHeight;
}
function transform(svgMarkup, { primaryColor, secondaryColor = null, mode = "monochrome" }) {
  if (!/^#[0-9a-f]{6}$/i.test(primaryColor || "")) return { ok: false, error: "Choose a valid primary HEX color." };
  if (mode === "duotone" && !/^#[0-9a-f]{6}$/i.test(secondaryColor || "")) return { ok: false, error: "Choose a valid secondary HEX color." };
  try {
    const document = parseSvgMarkup(svgMarkup), paints = normalizeSvgPaint(document);
    const gradientUsage = new Map();
    for (const node of document.querySelectorAll("*")) {
      const paint = paints.get(node) || {};
      for (const property of ["fill", "stroke"]) {
        const reference = isLocalGradientReference(paint[property]);
        if (reference) {
          const usage = gradientUsage.get(reference[1]) || new Set();
          usage.add(property); gradientUsage.set(reference[1], usage);
        }
      }
    }
    if (mode === "duotone" && [...gradientUsage.values()].some((usage) => usage.has("fill") && usage.has("stroke"))) {
      return { ok: false, error: "A gradient shared by fill and stroke cannot be safely separated for Duotone." };
    }
    for (const node of document.querySelectorAll("*")) {
      const tag = String(node.localName || "").toLowerCase(); if (!DRAWABLE_SHAPES.has(tag)) continue;
      // Preserve a full-canvas tile/background; only recolor the foreground glyph.
      if (isFullCanvasBackgroundRect(node, document)) continue;\n      const computed = paints.get(node) || {};
      let fill = computed.fill, stroke = computed.stroke;
      if (fill == null && FILL_SHAPES.has(tag)) fill = "black";
      if (fill && !isPreservedPaint(fill)) {
        if (isLocalGradientReference(fill)) {
          if (!recolorGradient(document, fill, primaryColor)) return { ok: false, error: "The referenced fill gradient could not be safely transformed." };
        } else writePaint(node, "fill", primaryColor);
      }
      if (stroke && !isPreservedPaint(stroke)) {
        if (isLocalGradientReference(stroke)) {
          if (!recolorGradient(document, stroke, mode === "duotone" ? secondaryColor : primaryColor)) return { ok: false, error: "The referenced stroke gradient could not be safely transformed." };
        } else writePaint(node, "stroke", mode === "duotone" ? secondaryColor : primaryColor);
      }
      if (computed.color && !isPreservedPaint(computed.color)) writePaint(node, "color", primaryColor);
    }
    return { ok: true, svg: serializeSvgDocument(document) };
  } catch (error) { return { ok: false, error: error?.message || "SVG could not be safely transformed." }; }
}
export function recolorSvgMonochrome(svgMarkup, color) { return transform(svgMarkup, { primaryColor: color, mode: "monochrome" }); }
export function recolorSvgDuotone(svgMarkup, primaryColor, secondaryColor) { return transform(svgMarkup, { primaryColor, secondaryColor, mode: "duotone" }); }
export function recolorSvgMarkup(svgMarkup, color) { const result = recolorSvgMonochrome(svgMarkup, color); return result.ok ? result.svg : null; }
