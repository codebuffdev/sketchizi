# Drawing dock and options bar

## Tools

The dock is open from the start and stays open; only the user hides it (chevron or `\`), and that is remembered.
Every button with a small corner triangle has a menu that names its tools and their keys.

| Button | Tools |
|---|---|
| Select | Select, Lasso (`V` again toggles) |
| Pan & Present | Hand, Laser pointer |
| Shapes | Rectangle, Rounded, Ellipse, Diamond, Triangle, Hexagon, Cylinder, Funnel, Bucket fill |
| Arrow | Arrow, Double, Curved, Elbow, Dashed |
| Pen | Fine pencil, Highlighter |
| Text | Text |
| *divider* | |
| Eraser | Eraser |
| Pinned (optional) | up to 4 tools the user pinned |
| Frame | draws a frame (a slide for presenting) |
| Last from More (optional) | the tool last picked from More |
| More | Lines: Line (`L`), Dashed, Dotted, Connector. Insert: Markdown box, Sticky note (`N`), Code block (`C`), Table, Image (`I`). Two columns; on a phone one list, with Frame, comments and stamps too |

* A click arms the kind used last and opens the menu to change it. Presets (triangle, hexagon...) insert a shape when picked, so a remembered preset only opens the menu.
* The button shows the last-used kind, or the kind of the selected element.
* Pin a tool: right-click it in a menu (or the context-menu key), or long-press on touch. Right-click a pinned tool to unpin.
* Kinds, pins, the last More tool and the folded state persist in `localStorage` under `sketchizi.primaryDock.v1` (validated on load).
* Chords for every tool: `keyboardShortcutRegistry.js`. Bare `Shift+V` stays Excalidraw's "flip vertical", so Lasso is `V` pressed again.
* To-do List is a workspace action: it is a round button at the bottom right, not a tool.

## Drawing the preset shapes

Triangle, Hexagon, Database, Funnel and Sticky note are drawn like Rectangle: choose, press, drag, release (Shift keeps the
box square, Alt draws from the middle; a plain click places a sticky note). While one is armed, Excalidraw's tool is `custom`
with `customType: "sketchizi-shape-<kind>"` (`presetShapeDrawing.js`).

The outline shapes are closed `line` elements marked with `customData.presetShape`. `rigidShapeKind()` recognises them, and
older ones without the marker by their exact outline. They can be moved, resized and rotated but have no bend points and no
line editor, and they use the options and remembered look of Rectangle.

## Options bar

Bottom centre and short. Colors are in the bar; every other kind of option has its own button that shows the current choice and opens a
small icon panel right above it. The panel stays open while picking, so several options can be changed in one go.

| Button | Options |
|---|---|
| Width, Line style, Sketchiness | one choice each; next to them the Round corners switch, or Pen pressure for the pen |
| Fill pattern (while Fill is chosen) | solid, hachure, cross, grid |
| Path, Start arrowhead, End arrowhead | one choice each; Swap ends is a button of its own |
| Font, Text style, Text case, Alignment, List, Line height | one choice each; strikethrough, fixed width, to Markdown and reset are buttons of their own |
| Opacity, Layer order | slider; four moves (with something selected) |

Align & Arrange appears with two or more elements selected.

## Narrow screens

* Phone (`DOCK_ROW_QUERY`): the tools are one row of eight along the bottom; pinned tools move into More. The first tap arms a tool, the next opens its menu.
* Below 1024px (`OPTIONS_COMPACT_QUERY`): the options are labelled buttons that open small sheets; "Details" holds the rest. On an upright phone they sit above the tools, on its side beside them.
* The round buttons, undo / redo and sync notices rise above these rows (`--dd-rows`).

## Code

`primaryDockModel.js` (tool catalogue, `dockLayoutSlots`), `dockPreferences.js`, `PrimaryDock.jsx`, `ToolOptionsDock.jsx`, `textDock/TextContextDock.jsx`,
`optionsBar/optionsBarParts.jsx` (shared controls), `useDockLayout.js` (breakpoints), `contextualDockPlacement.js` (position), `features/hud/popoverEscape.js`,
and one stylesheet: `styles/drawing-dock.css`.
Tests: `tests/drawing-dock.test.js`, `tests/primary-dock-redesign.test.js`, `e2e/primary-dock.spec.js`.
