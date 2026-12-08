// Decides WHAT an icon is and WHAT styling it can take.
// ELIGIBILITY is decided by library category metadata: only Essential and Sketch icons are styleable (see
// iconSourceRegistry.isStyleableIconData). Within an eligible icon, the CAPABILITIES (monochrome /
// duotone) are still verified from the artwork itself so an unsafe SVG fails safe.

import { parseAndSanitizeSvg } from "./svgParser.js";
import { normalizeSvgTree, resolvePaint } from "./svgNormalizer.js";
import { transformSvgPaint } from "./svgRecolorEngine.js";
import { classifyRasterDataUrl, rasterKindFromDataUrl, browserRasterIo } from "./rasterTintEngine.js";
import { isStyleableIconData, resolveIconSource } from "./iconSourceRegistry.js";

export const NO_RECOLOR = Object.freeze({ original: true, monochrome: false, duotone: false, opacity: true });

export function detectArtworkFormat({ mimeType, dataURL, svgText } = {}) {
  const mime = String(mimeType || "").toLowerCase();
  const head = String(dataURL || "").slice(0, 40).toLowerCase();
  if (svgText || mime === "image/svg+xml" || head.startsWith("data:image/svg+xml")) return "svg";
  const raster = rasterKindFromDataUrl(dataURL, mimeType);
  return raster || "unknown";
}

/** Classifies SVG source: format, colour mode, gradients, fill/stroke use and capabilities. */
export function classifySvgText(svgText) {
  const base = { format: "svg", colorMode: "unknown", colors: [], hasGradient: false, hasFill: false, hasStroke: false, hasText: false };
  const sanitized = parseAndSanitizeSvg(svgText);
  if (!sanitized.ok) return { ...base, supported: false, capabilities: { ...NO_RECOLOR }, reason: sanitized.reason, code: sanitized.code };
  const normalized = normalizeSvgTree(sanitized.root);
  if (!normalized.ok) return { ...base, supported: false, capabilities: { ...NO_RECOLOR }, reason: normalized.reason, code: normalized.code };
  const resolved = resolvePaint(normalized.root);
  if (resolved.unsupported) {
    return { ...base, supported: false, capabilities: { ...NO_RECOLOR }, reason: `Unsupported artwork: ${resolved.unsupported}`, code: "unsupported" };
  }
  const colors = new Set();
  let hasGradient = false; let hasFill = false; let hasStroke = false;
  for (const { fill, stroke } of resolved.shapes) {
    for (const [paint, isFill] of [[fill, true], [stroke, false]]) {
      if (paint.kind === "color") { colors.add(paint.value.toLowerCase().replace(/\s+/g, "")); if (isFill) hasFill = true; else hasStroke = true; }
      if (paint.kind === "url") { hasGradient = true; if (isFill) hasFill = true; else hasStroke = true; }
    }
  }
  const colorMode = colors.size === 0 && !hasGradient ? "none" : colors.size <= 1 && !hasGradient ? "monochrome" : "multicolor";
  const mono = transformSvgPaint(svgText, { fillColor: "#000000", strokeColor: "#000000" });
  const duo = transformSvgPaint(svgText, { fillColor: "#000000", strokeColor: "#ffffff" });
  const capabilities = { original: true, monochrome: mono.ok, duotone: duo.ok, opacity: true };
  const reason = capabilities.monochrome ? "" : (mono.reason || "This icon can't be recoloured");
  return { ...base, colorMode, colors: [...colors], hasGradient, hasFill, hasStroke, hasText: resolved.hasText, supported: mono.ok, capabilities, reason, code: mono.ok ? null : mono.code };
}

/** Classifies any artwork: { format, supported, capabilities, reason }. Never throws. */
export async function classifyArtwork({ mimeType, dataURL, svgText } = {}, io = browserRasterIo) {
  const format = detectArtworkFormat({ mimeType, dataURL, svgText });
  if (format === "svg") return svgText ? classifySvgText(svgText) : { format, supported: false, capabilities: { ...NO_RECOLOR }, reason: "SVG source is unavailable" };
  if (format === "unknown") return { format, supported: false, capabilities: { ...NO_RECOLOR }, reason: "Unrecognised image format; only opacity is available" };
  const raster = await classifyRasterDataUrl(dataURL, mimeType, io);
  return {
    format: raster.format,
    colorMode: raster.tintable ? "monochrome" : "multicolor",
    supported: raster.tintable,
    capabilities: { original: true, monochrome: raster.tintable, duotone: false, opacity: true },
    reason: raster.reason,
    code: raster.tintable ? null : "unsupported",
  };
}

const ICON_MARKER = (cd) => Boolean(cd && (cd.diagramIcon || cd.iconId || cd.iconMetadata));

/**
 * What kind of styling target is this element (from category metadata only)?
 *   "image" - an Essential- or Sketch-library SVG image element
 *   null    - everything else: AWS / Kubernetes / Networking icons and cards, UML / Mind Map /
 *             System Design primitives, imported SVG/PNG/JPEG, ordinary shapes and text.
 *             These keep their original artwork and their existing native formatting controls.
 */
export function getIconTargetKind(element) {
  if (!element || element.isDeleted) return null;
  if (element.type !== "image") return null;
  const cd = element.customData || {};
  if (!element.fileId || !ICON_MARKER(cd)) return null;
  return isStyleableIconData(cd) ? "image" : null;
}

export function classifyElementTarget(element) {
  const kind = getIconTargetKind(element);
  if (!kind) return null;
  const cd = element.customData || {};
  return { kind, source: resolveIconSource(cd), format: cd.iconMetadata?.format || (kind === "image" ? "image" : "native") };
}
