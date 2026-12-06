/**
 * Unified view over Sketchizi's four spatial text variants.
 *
 * Sketchizi is built on Excalidraw, so there is deliberately NO parallel element type. Each variant is an
 * ordinary Excalidraw element plus variant metadata in `customData`:
 *
 *   "text"      Excalidraw `text` element (native WYSIWYG editor, auto-width / fixed-width via `autoResize`)
 *   "markdown"  `image` element, customData.markdownBox   (variant omitted or "markdown")
 *   "sticky"    `image` element, customData.markdownBox   (variant "sticky" + stickyColor)
 *   "code"      `image` element, customData.codeBlock
 *
 * Framework-free so it is unit-testable in plain Node.
 */

export const SPATIAL_VARIANTS = Object.freeze(["text", "markdown", "sticky", "code"]);

/** Alignment snap distance in SCREEN pixels; converted to scene units with the current zoom. */
export const SNAP_THRESHOLD_PX = 6;
/** Gap between an element and its floating toolbar. */
export const TOOLBAR_GAP_PX = 14;
/** Below this much viewport clearance under the element the toolbar flips above it. */
export const TOOLBAR_FLIP_CLEARANCE_PX = 90;
/** Keep the toolbar this far inside the viewport edges. */
export const TOOLBAR_EDGE_PX = 8;
/** Offset applied to a duplicated element (scene units). */
export const DUPLICATE_OFFSET = 24;

export const MARKDOWN_VARIANT_KEY = "variant";

/** Sticky palettes. `fill`/`edge`/`ink` are for the light canvas, `*Dark` for the dark canvas. */
export const STICKY_COLORS = Object.freeze({
  amber: Object.freeze({ id: "amber", label: "Amber", fill: "#FDE9A8", edge: "#E7C65C", ink: "#3B2F0B", fillDark: "#4A3B12", edgeDark: "#7A6220", inkDark: "#FDF3CE", swatch: "#F5C84B" }),
  emerald: Object.freeze({ id: "emerald", label: "Emerald", fill: "#BDEFD8", edge: "#6CCBA3", ink: "#0B3B2B", fillDark: "#0F3D2E", edgeDark: "#10B981", inkDark: "#D1FAE5", swatch: "#10B981" }),
  sky: Object.freeze({ id: "sky", label: "Sky", fill: "#C6E4FA", edge: "#79B8E6", ink: "#0C2D48", fillDark: "#12354F", edgeDark: "#3B82B8", inkDark: "#DBEEFC", swatch: "#4DA3E0" }),
  slate: Object.freeze({ id: "slate", label: "Slate", fill: "#E2E8F0", edge: "#A9B6C8", ink: "#1E293B", fillDark: "#243044", edgeDark: "#475569", inkDark: "#E2E8F0", swatch: "#94A3B8" }),
});
export const STICKY_COLOR_IDS = Object.freeze(Object.keys(STICKY_COLORS));
export const DEFAULT_STICKY_COLOR = "amber";

export const normalizeStickyColor = (value) => (STICKY_COLOR_IDS.includes(value) ? value : DEFAULT_STICKY_COLOR);

/** Resolved palette for a sticky colour on the given canvas theme. */
export function stickyPalette(color, theme = "light") {
  const entry = STICKY_COLORS[normalizeStickyColor(color)];
  const dark = theme === "dark";
  return { id: entry.id, label: entry.label, fill: dark ? entry.fillDark : entry.fill, edge: dark ? entry.edgeDark : entry.edge, ink: dark ? entry.inkDark : entry.ink, swatch: entry.swatch };
}

/** Markdown card surface tints (null = the theme default surface). */
export const MARKDOWN_TINTS = Object.freeze({
  none: Object.freeze({ id: "none", label: "Default" }),
  emerald: Object.freeze({ id: "emerald", label: "Emerald", light: "rgba(16, 185, 129, 0.12)", dark: "rgba(16, 185, 129, 0.16)", swatch: "#10B981" }),
  sky: Object.freeze({ id: "sky", label: "Sky", light: "rgba(56, 160, 230, 0.13)", dark: "rgba(56, 160, 230, 0.18)", swatch: "#38A0E6" }),
  amber: Object.freeze({ id: "amber", label: "Amber", light: "rgba(245, 200, 75, 0.2)", dark: "rgba(245, 200, 75, 0.15)", swatch: "#F5C84B" }),
  slate: Object.freeze({ id: "slate", label: "Slate", light: "rgba(100, 116, 139, 0.14)", dark: "rgba(148, 163, 184, 0.14)", swatch: "#94A3B8" }),
});
export const MARKDOWN_TINT_IDS = Object.freeze(Object.keys(MARKDOWN_TINTS));
export const normalizeMarkdownTint = (value) => (MARKDOWN_TINT_IDS.includes(value) ? value : "none");

/** Font families offered by the sticky / markdown toolbar (the card is a bitmap, so these are real CSS stacks). */
export const SPATIAL_FONTS = Object.freeze({
  sans: Object.freeze({ id: "sans", label: "Sans", stack: "Inter, 'Segoe UI', system-ui, -apple-system, Roboto, 'Helvetica Neue', Arial, sans-serif" }),
  serif: Object.freeze({ id: "serif", label: "Serif", stack: "Georgia, 'Times New Roman', Cambria, serif" }),
  mono: Object.freeze({ id: "mono", label: "Mono", stack: "'JetBrains Mono', Consolas, 'Cascadia Code', ui-monospace, SFMono-Regular, Menlo, monospace" }),
  hand: Object.freeze({ id: "hand", label: "Hand", stack: "'Segoe Print', 'Bradley Hand', 'Comic Sans MS', 'Marker Felt', cursive" }),
});
export const SPATIAL_FONT_IDS = Object.freeze(Object.keys(SPATIAL_FONTS));
export const normalizeSpatialFont = (value) => (SPATIAL_FONT_IDS.includes(value) ? value : "sans");

export const SPATIAL_FONT_SIZE = Object.freeze({ min: 10, max: 40, step: 1, markdownDefault: 15, stickyDefault: 17 });
export const clampSpatialFontSize = (value, fallback = SPATIAL_FONT_SIZE.markdownDefault) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(SPATIAL_FONT_SIZE.max, Math.max(SPATIAL_FONT_SIZE.min, Math.round(n)));
};

export const SPATIAL_ALIGNMENTS = Object.freeze(["left", "center", "right"]);
export const normalizeSpatialAlign = (value) => (SPATIAL_ALIGNMENTS.includes(value) ? value : "left");

/** Code block font size bounds (px, natural units). */
export const CODE_FONT_SIZE = Object.freeze({ min: 10, max: 28, step: 1, default: 14 });
export const clampCodeFontSize = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return CODE_FONT_SIZE.default;
  return Math.min(CODE_FONT_SIZE.max, Math.max(CODE_FONT_SIZE.min, Math.round(n)));
};

/** The five languages the code toolbar offers. */
export const CODE_TOOLBAR_LANGUAGES = Object.freeze(["typescript", "java", "sql", "json", "bash"]);

const hasData = (element, key) => Boolean(element?.customData?.[key]) && typeof element.customData[key] === "object";

/**
 * Which spatial variant an element is, or null when it is not one (shapes, arrows, shape-bound text, ...).
 * Deleted elements are never a variant. Old documents (markdownBox data without `variant`) map to "markdown".
 */
export function getSpatialVariant(element) {
  if (!element || element.isDeleted || element.deleted) return null;
  if (element.type === "image") {
    if (hasData(element, "codeBlock") && typeof element.customData.codeBlock.code === "string") return "code";
    if (hasData(element, "markdownBox") && typeof element.customData.markdownBox.source === "string") {
      return element.customData.markdownBox[MARKDOWN_VARIANT_KEY] === "sticky" ? "sticky" : "markdown";
    }
    return null;
  }
  // Only free-standing text is "Freeform Text"; text bound to a shape belongs to that shape.
  if (element.type === "text" && !element.containerId) return "text";
  return null;
}

export const isSpatialTextElement = (element) => getSpatialVariant(element) !== null;

/** Image-backed variants are rendered from customData; native text keeps Excalidraw's own editor. */
export const isBitmapVariant = (variant) => variant === "markdown" || variant === "sticky" || variant === "code";

/**
 * Backward-compatible defaults for saved markdown/sticky data. Documents written before this feature have
 * none of these keys; reading them must behave exactly as before (plain markdown, default font, no tint).
 */
export function normalizeMarkdownVariantData(data = {}) {
  const variant = data.variant === "sticky" ? "sticky" : "markdown";
  const sticky = variant === "sticky";
  return {
    variant,
    stickyColor: sticky ? normalizeStickyColor(data.stickyColor) : undefined,
    surfaceTint: sticky ? undefined : normalizeMarkdownTint(data.surfaceTint),
    fontFamily: normalizeSpatialFont(data.fontFamily),
    fontSize: clampSpatialFontSize(data.fontSize, sticky ? SPATIAL_FONT_SIZE.stickyDefault : SPATIAL_FONT_SIZE.markdownDefault),
    textAlign: normalizeSpatialAlign(data.textAlign),
  };
}

/** Variants whose toolbar needs a screen-space anchor from the element's scene bounds. */
export function elementSceneRect(element) {
  const x = Number(element?.x) || 0;
  const y = Number(element?.y) || 0;
  const width = Math.abs(Number(element?.width) || 0);
  const height = Math.abs(Number(element?.height) || 0);
  return { x, y, width, height };
}

/**
 * The below-element toolbar owns formatting for a single free-standing text element (selected or open in the
 * editor). The side options dock keeps drawing-tool mode, shapes, shape-bound text and multi-selections.
 */
export function isOwnedByBelowToolbar(selected = [], editingTextElement = null) {
  if (editingTextElement) return !editingTextElement.containerId && selected.filter((e) => e && !e.isDeleted).length <= 1;
  const live = selected.filter((e) => e && !e.isDeleted);
  return live.length === 1 && getSpatialVariant(live[0]) !== null;
}
