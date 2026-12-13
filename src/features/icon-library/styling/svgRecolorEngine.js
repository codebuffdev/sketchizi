// Monochrome recolouring + the shared paint-transform core used by Duotone.
// Works on the sanitised, normalised element tree. No regular expressions touch
// the SVG markup: paint is read from, and written to, explicit attributes.

import { parseAndSanitizeSvg, serializeSvgTree, svgError } from "./svgParser.js";
import { colorWithAlpha, findStopOwner, normalizeSvgTree, parsePaint, resolvePaint } from "./svgNormalizer.js";
import { normalizeHexColor } from "./iconStylePresets.js";

/**
 * Re-paints every visible fill with `fillColor` and every visible stroke with
 * `strokeColor` (either may be null to leave that channel untouched).
 *
 * - `none` / transparent paint is never replaced (no manufactured outlines).
 * - Translucent colours keep their alpha.
 * - Gradients keep their geometry / offsets / stop-opacity; only stop colours change,
 *   and only when the gradient is used in a single channel context.
 * - Text, masks, clip paths and filters are left untouched.
 */
export function transformSvgPaint(svgText, { fillColor = null, strokeColor = null, strokeWidth = null } = {}) {
  const width = strokeWidth == null ? null : Number(strokeWidth);
  if (width != null && !(Number.isFinite(width) && width > 0 && width <= 8)) return svgError("invalid-stroke-width", "Stroke width must be a number between 0 and 8");
  const fill = fillColor == null ? null : normalizeHexColor(fillColor);
  const stroke = strokeColor == null ? null : normalizeHexColor(strokeColor);
  if ((fillColor != null && !fill) || (strokeColor != null && !stroke)) return svgError("invalid-color", "Colours must be hex values");
  if (!fill && !stroke) return svgError("invalid-color", "No colour supplied");

  const sanitized = parseAndSanitizeSvg(svgText);
  if (!sanitized.ok) return sanitized;
  const normalized = normalizeSvgTree(sanitized.root);
  if (!normalized.ok) return normalized;
  const { root } = normalized;

  const resolved = resolvePaint(root);
  if (resolved.unsupported) return svgError("unsupported", `Unsupported artwork: ${resolved.unsupported}`);

  const stopAssignments = new Map(); // stop-owning gradient -> colour
  let changed = 0;

  const assignGradient = (paint, color) => {
    const gradient = resolved.ids.get(paint.ref);
    const owner = gradient ? findStopOwner(gradient, resolved.ids) : null;
    if (!owner) return false;
    const existing = stopAssignments.get(owner);
    if (existing && existing !== color) return null; // used as both fill and stroke with different colours
    stopAssignments.set(owner, color);
    return true;
  };

  for (const { el, fill: fillPaint, stroke: strokePaint } of resolved.shapes) {
    const apply = (prop, paint, color) => {
      if (!color) return null;
      if (paint.kind === "color") {
        el.attrs[prop] = colorWithAlpha(color, paint.alpha);
        changed += 1;
        return true;
      }
      if (paint.kind === "url" && paint.ref) {
        const outcome = assignGradient(paint, color);
        if (outcome === null) return null;
        if (outcome) changed += 1;
        return outcome;
      }
      return true; // none / other: preserved exactly
    };
    if (apply("fill", fillPaint, fill) === null || apply("stroke", strokePaint, stroke) === null) {
      return svgError("unsupported", "A gradient is shared between fill and stroke with different colours");
    }
    // Optional weight override: only shapes that actually draw a stroke are touched, so fill-only
    // artwork never gains an outline.
    if (width != null && strokePaint.kind !== "none" && strokePaint.kind !== "other") {
      el.attrs["stroke-width"] = String(width);
      changed += 1;
    }
  }

  for (const [owner, color] of stopAssignments) {
    for (const stop of owner.children) {
      if (stop.name !== "stop") continue;
      const own = parsePaint(stop.attrs["stop-color"] ?? "#000000");
      stop.attrs["stop-color"] = colorWithAlpha(color, own.kind === "color" ? own.alpha : 1);
    }
  }

  if (!changed) return svgError("no-paint", "This icon has no visible paint to recolour");
  const svg = serializeSvgTree(root);
  return { ok: true, svg, warnings: sanitized.warnings, changed };
}

/** Monochrome: every visible fill AND stroke becomes `color`. */
export function recolorSvgMonochrome(svgText, color, options = {}) {
  return transformSvgPaint(svgText, { fillColor: color, strokeColor: color, strokeWidth: options.strokeWidth ?? null });
}
