# Universal Icon Styling Engine

One styling interface for every icon source. Three concerns are kept separate:

1. **Identity** - `customData.iconMetadata` `{ schemaVersion, source, iconId, format }`
2. **Immutable original artwork** - `customData.iconOriginal` (embedded SVG text / small raster data URL / native colours)
3. **Appearance** - `customData.iconStyle` `{ mode, primaryColor, secondaryColor, opacity }` (+ `element.opacity`, the single source of truth for opacity)

Missing `iconStyle` means Original. Nothing is migrated on load; legacy metadata is added lazily the first time an icon is styled.

## Data flow
`Toolbar (IconAppearancePanel)` -> `useIconAppearance` -> `iconCanvasAdapter.applyIconStyleToSelection`
-> `resolveIconTargets` (cards resolve to their icon part) -> `planIconStyleUpdate` (per target: image / native / system-design)
-> `iconStyleService.styleArtwork` (SVG: parse -> sanitise -> normalise -> transform -> serialise; raster: tint) from the ORIGINAL
-> new content-derived file id (`icon-style-<sha256>`), registered via `api.addFiles` + `putCachedFiles`
-> one `commitStyleScene` (one undo step). Only the targeted elements change.

## Why the original is embedded in the element
Cloud save and collaboration keep only files referenced by a live element's `fileId`, so a metadata-only reference would lose the original
(and Reset would need the network). Embedding it in `customData` makes it travel through every existing pipeline (local/cloud save, collaboration,
copy/paste, duplicate). SVG originals are capped at 256 KB, raster at ~400 KB; larger images get opacity only.

## Mapping (locked)
* Monochrome: every visible fill and stroke -> primary.
* Duotone: fill -> primary, stroke -> secondary. `none` / transparent never replaced; no outlines manufactured; text, masks, clip paths, filters untouched.
* Raster: monochrome tint of transparent single-colour PNGs only; JPEG / multicolour / opaque keep original (opacity still available).
* Native shapes (UML, Mind Map, networking glyphs): Duotone primary = background, secondary = stroke; text never restyled.
* System Design primitives: `meta.iconStyle` -> CSS `color` on the React SVG (`currentColor`); custom icons get opacity only.

## Security
Untrusted SVG is parsed to a plain tree (native `DOMParser` in browsers, strict built-in tokenizer elsewhere), checked against an element/attribute allowlist,
and never inserted as HTML. Scripts, event handlers, `foreignObject`, animation, external `href` / `url()`, `@import`, DOCTYPE entities are rejected.
Size, node-count and depth limits apply. On any failure the element is left unchanged and a reason is returned.

## Known limitations
* `<use>` that supplies inherited paint, `pattern` paint, `context-fill/stroke`, CSS at-rules and complex CSS selectors carrying colour are reported as unsupported.
* A gradient shared by a fill and a stroke with different Duotone colours is unsupported.
* Raster tinting is best-effort and never presented as vector recolouring.

## Icon Appearance inspector (Essential icons only)
The dock's Icon Appearance trigger opens a floating inspector (`IconAppearancePanel`, portalled by `ToolOptionsDock`) that is placed beside the selected icon.
* **Eligibility** is unchanged and category-based (`isEssentialIconData`); for any selection without an Essential icon the trigger, the inspector and the eligibility footer do not exist (no disabled controls).
* **Adaptive layout** (`iconInspectorModel.inspectorLayout`): Original = header + original state; Monochrome = one colour control + opacity; Duotone = two colour controls + Swap + opacity. Hidden controls are not rendered. Original shows opacity only when the icon already has a non-100% opacity.
* **Positioning** (`iconInspectorPosition.placeInspector`, `useIconInspectorPlacement`): right, left, below, above of the icon's live screen rect (pan / zoom / rotation aware); clamped to the viewport, avoids the Tool Options dock, scrolls instead of clipping on small screens; re-placed on resize and when the panel height changes between modes.
* **Commits** go through the existing `useIconAppearance.apply` -> `iconCanvasAdapter` path (one undo step each). Colours, mode and presets commit immediately; the opacity slider shows its value live and commits on release (presets commit immediately), so a drag is one undo step.
* Closing the inspector never discards style: it is stored on the element, not in the panel.
