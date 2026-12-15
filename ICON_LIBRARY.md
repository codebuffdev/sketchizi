# Icon library: catalog, collections and search

## Layers
| Layer | Where | Rule |
|---|---|---|
| Interface icons | `src/ui/icons/` (`SkIcon`, `uiIconPaths.js`) | One family: 24px grid, 1.75 stroke, round caps. Only for Sketchizi's own chrome. |
| General collection | Essentials (Eraser), Sketch, UML, Mind maps, Networking, System Design | Searched by **All icons**. |
| AWS | `src/awsArchitectureLibrary.js`, `/aws-icons/` | Specialized. Original files, never recoloured or redrawn. |
| Kubernetes | `/kubernetes-icons/` | Specialized. Original files. |

Collection artwork is never restyled to match the interface family.

## Catalog (`src/features/icon-library/catalog/`)
- `iconSources.js`: one definition per collection (label, kind general/specialized, origin, attribution, licence note, homepage) and `sourceIdOf()`, which maps legacy spellings ("AWS Architecture", "k8s", "Eraser Icons", ...) to one id.
- `iconCatalog.js`: `catalogKey` (`source:id`, the format favourites always used), `describeIcon` (normalized view; the original object stays as `raw`), `buildAllIcons` (general sources, plus AWS/Kubernetes only when included; exact duplicates by key or artwork URL removed; similar-looking icons from different files kept), `indexByKey`/`refreshStoredIcon` (saved/recent entries resolve to the live entry, with the stored copy as fallback).
- `iconSearchIndex.js`: index built once per list (WeakMap cache). Ranking: exact name > prefix > word prefix > id/alias/tag > contains. Synonyms (`iconSynonyms.js`) only add matches below direct ones.

No entry is copied, renamed or re-identified. Inserted icons still embed their SVG in the document, so saved diagrams never depend on the catalog.

## Library UI
- **All icons** searches the general collections. *Also search: Include AWS / Include K8s* adds those collections (remembered). When they are excluded and hold matches, the results line offers `+N in AWS`.
- Dedicated collections stay in the category menu; the last collection used is reopened.
- Results render through `VirtualIconGrid`: only visible rows (plus 4 rows of overscan) are in the DOM, and the column count is read from the CSS.
- Ranking runs on a deferred query (`useDeferredValue`), so typing stays responsive.
- Broken artwork shows a dashed placeholder. The card tooltip shows the source and its attribution.

The compact drawer (320×460) keeps a single category menu, with no left rail. A rail does not fit at that width, and the layout contract tests forbid catalog tabs.

## Performance (measured)
- Node, synthetic catalog: 5,000 icons → index 16 ms, 3.3 ms/query; 20,000 icons → index 70 ms, 8.6 ms/query (`tests/icon-catalog.test.js`).
- Chrome e2e, AWS collection (830 icons): about 200 ms from typing to first result. Fewer than 120 cards in the DOM at any scroll position (`e2e/icon-library.spec.js`).

## Interface icon migration
Done: the icon library panel (search, view toggle, close, save, insert, collection glyphs). Remaining areas still use inline SVGs (about 200 across 63 files) and migrate incrementally to `<SkIcon name="…">`. The task drawer has its own `features/tasks/icons.jsx`, which is a candidate to fold in.

## Removed
`src/icons.js` and `src/legacyIcons.js` (184 Iconify entries) were imported nowhere.
