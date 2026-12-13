# Primary Dock redesign

Layout (11 built-in slots, 3 sections, + optional user-pinned section `P`):

| Section | Slot | Tools |
|---|---|---|
| A | Select | Select, Lasso (`V` again toggles) |
| A | Pan & Present | Hand, Laser pointer |
| B | Shapes | Rectangle, Rounded, Ellipse, Diamond, Triangle, Hexagon, Cylinder, Funnel, Bucket fill |
| B | Arrow | Arrow, Double, Curved, Elbow, Dashed |
| B | **Line** | Line (`L`), Dashed, Dotted, Connector line (orthogonal, snaps to shapes) |
| B | Pen | Fine pencil, Highlighter |
| B | Text | Text (plain text only) |
| B | **Blocks** | Markdown box, Sticky note, Code block (`C`) |
| B | Image | Upload image |
| B | **Frame** | Frame |
| C | Eraser | Eraser |
| P | Pinned | up to 4 tools pinned from flyouts |

* Todo List left the tool dock (it is a workspace action) and is now a pill next to the Map pill in the bottom-right HUD.
* The slot icon mirrors the last-used variant, or the variant of the selected element (a dashed arrow / connector line shows its own glyph).
* Pin a flyout tool: right-click (or the context-menu key), or long-press on touch. Right-click a pinned tool to unpin. Max 4.
* A recents strip (up to 3 tools) floats above the expanded dock; it only lists tools that would otherwise cost a flyout trip.
* Slot variants, pins and recents persist in `localStorage` under `sketchizi.primaryDock.v1` (validated on load).
* New sub-tool chords: Connector line `Alt+Shift+3`, Dashed line `Alt+Shift+4`, Dotted line `Alt+Shift+5`.
* Bare `Shift+V` stays Excalidraw's "flip vertical", so Lasso is `V` pressed again (or `Alt+Shift+H`).

Code: `primaryDockModel.js` (slots, variants, pins, recents), `dockPreferences.js` (persistence),
`PrimaryDock.jsx`, `ZenHud.jsx`, styles at the end of `styles/ipad-radial-tool-wheel.css`.
Tests: `tests/primary-dock-redesign.test.js`.
