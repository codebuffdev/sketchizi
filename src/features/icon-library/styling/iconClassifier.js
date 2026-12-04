// Decides WHAT an icon is and WHAT styling it can take, from its real content.
// Capabilities are never inferred from the source library alone.

import { parseAndSanitizeSvg } from "./svgParser.js";
import { normalizeSvgTree, resolvePaint } from "./svgNormalizer.js";
import { transformSvgPaint } from "./svgRecolorEngine.js";
import { classifyRasterDataUrl, rasterKindFromDataUrl, browserRasterIo } from "./rasterTintEngine.js";
import { resolveIconSource } from "./iconSourceRegistry.js";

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
 * What kind of styling target is this element (from metadata only)?
 *   "image"  - SVG/PNG image element (library icon, resource-card icon, tagged import)
 *   "native" - editable template shape or networking glyph, styled with native shape properties
 *   "system-design-node" - System Design primitive (React SVG, currentColor)
 *   null     - not an icon
 */
export function getIconTargetKind(element) {
  if (!element || element.isDeleted) return null;
  const cd = element.customData || {};
  if (cd.sketchiziSystemDesign?.role === "node") return "system-design-node";
  if (element.type === "image") {
    return element.fileId && ICON_MARKER(cd) ? "image" : null;
  }
  if (element.type === "text") return null;
  if (cd.editableTemplate) return "native";
  if (cd.networkingResourcePart === "glyph") return "native";
  return null;
}

export function classifyElementTarget(element) {
  const kind = getIconTargetKind(element);
  if (!kind) return null;
  const cd = element.customData || {};
  return { kind, source: kind === "system-design-node" ? "system-design" : resolveIconSource(cd), format: cd.iconMetadata?.format || (kind === "image" ? "image" : "native") };
}
