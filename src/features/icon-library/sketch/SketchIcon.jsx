import { memo } from "react";
import { SKETCH_GLYPHS, isSketchIconName } from "./sketchGlyphs.js";
import { SKETCH_DEFAULT_STROKE_WIDTH, clampSketchStrokeWidth } from "./sketchIconSvg.js";

const TAGS = { path: "path", circle: "circle" };
// Glyph data uses SVG attribute names ("stroke-dasharray"); React wants camelCase props.
const toReactProps = (attrs) => Object.fromEntries(Object.entries(attrs).map(([key, value]) => [key.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase()), value]));

/**
 * Hand-drawn monoline icon for DOM surfaces (badges, labels, nodes, cards, palette entries).
 * Colour is inherited via `currentColor`, so it works on light and dark surfaces and follows any
 * stroke / accent colour set on the element or an ancestor. Stroke weight is in viewBox units, so
 * it scales proportionally with `size`.
 */
export const SketchIcon = memo(function SketchIcon({ name, size = 24, strokeWidth = SKETCH_DEFAULT_STROKE_WIDTH, className = "", style, title }) {
  if (!isSketchIconName(name)) return <span className={`sketch-icon ${className}`.trim()} style={{ width: size, height: size, display: "inline-block", ...style }} aria-hidden="true" />;
  return (
    <svg
      className={`sketch-icon ${className}`.trim()} style={style} width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth={clampSketchStrokeWidth(strokeWidth)} strokeLinecap="round" strokeLinejoin="round"
      role={title ? "img" : undefined} aria-label={title || undefined} aria-hidden={title ? undefined : "true"} focusable="false"
    >
      {title ? <title>{title}</title> : null}
      {SKETCH_GLYPHS[name].shapes.map(([tag, attrs], index) => {
        const Tag = TAGS[tag];
        return Tag ? <Tag key={index} {...toReactProps(attrs)} /> : null;
      })}
    </svg>
  );
});

export default SketchIcon;
