# Thinking Board: sketch tools in the dock (pen, highlighter, eraser, text, sticky)

New files
- src/features/thinking/sketchLayer.js    pure model (strokes + texts): add, erase, move, duplicate, delete, box-select, normalise, sticky -> card
- src/features/thinking/SketchItems.jsx   InkLayer (one SVG per brush), SketchText (text + sticky), SketchOptionsBar, SketchTextToolbar
- src/features/thinking/sketch-layer.css
- tests/thinking-sketch-layer.test.js     12 tests (run: node --test tests/thinking-sketch-layer.test.js)

Modified
- thinkingModel.js     createBoard/normalizeBoard carry `strokes` and `texts`; contentBounds (fit) includes them
- ThinkingBoard.jsx    tools pen/highlighter/eraser/text/sticky, capture layer, gestures, mixed selection, keys, dock buttons
- PrimaryDock.jsx, ToolOptionsDock.jsx, SketchiziCanvas.jsx: one-line guards. The hidden Excalidraw canvas kept
  listening while the Thinking tab was active and swallowed L, T, P, E, S and Escape. This also fixes the board's
  existing L (connect) shortcut and Esc-to-cancel-connect, which were already broken.

Board data (rides on tab.thinkingBoard, older boards load with empty arrays)
- strokes: { id "ink_*", kind "pen"|"highlighter", color, width, points [[x,y]...], x, y, w, h }
  Points are simplified (RDP) and rounded to 0.1. There are caps of 2000 points per stroke and 3000 strokes.
- texts:   { id "txt_*", style "text"|"sticky", text, x, y, width, height, size s|m|l, font sans|kalam, color }
  Font: Text tool option bar + selected-text toolbar offer Sans / Kalam (stickies default to Kalam).

Keys: P pen (P again = highlighter), E eraser, T text, S sticky, Esc back to Select.
Inside a sticky: Tab = next sticky to the right, Shift+Tab = below, Esc / Ctrl+Enter = done.
Layering: highlighter < text < cards < pen ink.

Known follow-ups
- "Send to" outline/markdown export does not include stickies or text yet; ink is not exported.
- Eraser removes whole strokes (no partial erase). Stickies have a fixed width (no resize handle).
- Pen pressure is ignored.
