import { memo } from "react";
import { ICON_SHAPES, ICON_TAGS } from "./primitiveIconShapes.js";
import { CATEGORY_BY_ID, getPrimitive } from "./primitives.js";
import { nativePrimitiveStyle } from "../icon-library/styling/iconStylePresets.js";

const TAGS = { path: "path", rect: "rect", circle: "circle", ellipse: "ellipse", polyline: "polyline", polygon: "polygon" };

/** Crisp 16x16 line icon. Colour comes from CSS `color` (currentColor), so accents/tints are pure CSS. */
export const Icon = memo(function Icon({ name, size = 16, className = "", style }) {
  const shapes = ICON_SHAPES[name];
  if (!shapes) return <span className={`sd-icon ${className}`} style={{ width: size, height: size, ...style }} aria-hidden="true" />;
  return (
    <svg className={`sd-icon ${className}`.trim()} style={style} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {shapes.map(([tag, attrs], index) => {
        if (!ICON_TAGS.includes(tag)) return null;
        const Tag = TAGS[tag];
        return <Tag key={index} {...attrs} />;
      })}
    </svg>
  );
});

/** Icon for a primitive kind, tinted by its accent (slate / emerald / amber). A node's own accent overrides the default. */
export function PrimitiveIcon({ kind, accent, size = 16, className = "", iconStyle = null }) {
  const primitive = getPrimitive(kind);
  // Native styling: colour flows through currentColor, so no image pipeline is involved.
  const native = nativePrimitiveStyle(iconStyle);
  const style = native ? { ...(native.color ? { color: native.color } : {}), opacity: native.opacity } : undefined;
  return <Icon name={primitive?.icon || "cpu"} size={size} style={style} className={`sd-prim-icon is-${accent || primitive?.accent || "slate"} ${className}`.trim()} />;
}

/** 24x24 rounded-square (6px radius) palette badge: category-tinted fill + border, 16px glyph inside. Colours live in systemDesignPalette.css. */
export function PaletteBadge({ kind, className = "" }) {
  const primitive = getPrimitive(kind);
  const tone = CATEGORY_BY_ID[primitive?.category]?.tone || "slate";
  return (
    <span className={`sd-pal-badge is-${tone} ${className}`.trim()} data-kind={kind} aria-hidden="true">
      <Icon name={primitive?.icon || "cpu"} size={16} />
    </span>
  );
}
