// Catalog entries for the icon picker. Same entry shape as the UML / Mind Map / Networking
// libraries, so search, favourites, recents, drag-and-drop and click-to-place work unchanged.

import { SKETCH_CATEGORIES, SKETCH_GLYPHS, SKETCH_ICON_NAMES } from "./sketchGlyphs.js";
import { sketchIconDataUrl } from "./sketchIconSvg.js";

export const SKETCH_SOURCE = "sketch";
export const SKETCH_CATALOG_CATEGORY = "Sketch";
export const SKETCH_ID_PREFIX = "sketch-";

export const sketchIconId = (name) => `${SKETCH_ID_PREFIX}${name}`;

export const sketchIcons = Object.freeze(SKETCH_ICON_NAMES.map((name) => {
  const glyph = SKETCH_GLYPHS[name];
  return Object.freeze({
    // The `sketch-` prefix keeps ids unique against System Design / AWS / Essentials ("cloud", "database", ...),
    // so favourites, recents and iconKey() can never collide.
    id: sketchIconId(name),
    name: glyph.label,
    subtitle: `Hand-drawn · ${glyph.category}`,
    category: SKETCH_CATALOG_CATEGORY,
    sketchCategory: glyph.category,
    source: SKETCH_SOURCE,
    tags: ["sketch", "hand-drawn", "monoline", glyph.category.toLowerCase(), name],
    searchAliases: glyph.aliases,
    src: sketchIconDataUrl(name),
  });
}));

export const sketchCategoryCounts = Object.freeze(Object.fromEntries(
  SKETCH_CATEGORIES.map((category) => [category, sketchIcons.filter((icon) => icon.sketchCategory === category).length]),
));

export { SKETCH_CATEGORIES };
