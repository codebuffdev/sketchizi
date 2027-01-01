import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { convertToExcalidrawElements } from "./convertElements.js";
import { cellsIn, isNumber } from "./table/tableModel.js";
import { insertTable } from "./table/tableScene.js";
import { measureTable } from "./table/tableLayout.js";
import { wrapToWidth } from "./containerAutoExpand/textMeasure.js";

/**
 * Pasted lines stay one text. The editor makes a text of every line; here that is what Ctrl+Shift+V does, in a tidy column.
 * Cells of a spreadsheet become a table. What the editor turns into something else is left to it: a diagram from Mermaid,
 * a picture from SVG, web pages.
 */
const LINE_GAP = 10;
const MERMAID = /^(?:%%\{.*?\}%%\s*)?(?:flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|journey|gantt|pie|quadrantChart|requirementDiagram|gitGraph|C4Context|mindmap|timeline|zenuml|sankey|xychart|block)(?:-beta)?\b/;
// The editor would ask which chart to draw from these. They are numbers in a list, so that is what goes down.
const isChartBait = (text) => { const lines = linesOf(text); return ["\t", ",", ";"].some((mark) => lines.slice(1).every((line) => line.split(mark).slice(-1).every(isNumber))); };
const linesOf = (text) => String(text).replace(/\r\n?/g, "\n").split("\n").map((line) => line.trim()).filter(Boolean);

export function belongsToEditor(text) {
  const trimmed = text.trim(), lines = linesOf(text);
  return MERMAID.test(trimmed) || (trimmed.startsWith("<svg") && trimmed.endsWith("</svg>")) || lines.every((line) => /^https?:\/\/\S+$/.test(line));
}

/** A text for each line that has words, one under the other with the same left edge, the whole around `at`. */
export function linePieces(text, at, style, maxWidth) {
  const skeletons = linesOf(text).map((line) => ({ type: "text", x: 0, y: 0, ...style, originalText: line, text: wrapToWidth({ text: line, ...style, maxWidth }) }));
  const pieces = convertToExcalidrawElements(skeletons);
  const width = Math.max(...pieces.map((piece) => piece.width)), height = pieces.reduce((sum, piece) => sum + piece.height + LINE_GAP, -LINE_GAP);
  let y = at.y - height / 2;
  return pieces.map((piece, index) => {
    const placed = { ...piece, x: at.x - width / 2, y, originalText: skeletons[index].originalText, autoResize: skeletons[index].text === skeletons[index].originalText };
    y += piece.height + LINE_GAP;
    return placed;
  });
}

function oneText(text, at, style) {
  const [piece] = convertToExcalidrawElements([{ type: "text", x: 0, y: 0, ...style, text: text.trim().replace(/\r\n?/g, "\n") }]);
  return [{ ...piece, x: at.x - piece.width / 2, y: at.y - piece.height / 2 }];
}

/** `{ onPaste, detach }`: `onPaste` is for the editor, which asks it before it puts anything down. */
export function createTextPaste(getApi, win = window) {
  let apart = false, pointer = { x: 0, y: 0 };
  const onKey = (event) => { if ((event.ctrlKey || event.metaKey) && event.code === "KeyV") apart = event.shiftKey; };
  const onMove = (event) => { pointer = { x: event.clientX, y: event.clientY }; };
  win.addEventListener("keydown", onKey, true);
  win.addEventListener("pointermove", onMove, { capture: true, passive: true });
  const onPaste = (data) => {
    const inPieces = apart;
    apart = false;
    if (!data || data.elements || data.errorMessage || typeof data.text !== "string" || linesOf(data.text).length < 2) return true;
    const cells = inPieces ? null : cellsIn(data.text);
    const asOne = !inPieces && !cells && !belongsToEditor(data.text) && isChartBait(data.text);
    if (!inPieces && !((cells || asOne) && getApi())) {
      // The editor cuts at line feeds and reads a carriage return as a new line within one text: so it measures, wraps and places the whole.
      if (!belongsToEditor(data.text)) data.text = data.text.trim().replace(/\r\n?|\n/g, "\r");
      return true;
    }
    const api = getApi(), state = api?.getAppState?.();
    if (!state) return true;
    const zoom = state.zoom?.value || 1;
    const at = { x: (pointer.x - state.offsetLeft) / zoom - state.scrollX, y: (pointer.y - state.offsetTop) / zoom - state.scrollY };
    if (cells) {
      const theme = state.theme === "dark" ? "dark" : "light", { width, height } = measureTable({ rows: cells, header: true });
      insertTable(api, { x: at.x - width / 2, y: at.y - height / 2, rows: cells, header: true, theme });
      return false;
    }
    const style = { fontSize: state.currentItemFontSize, fontFamily: state.currentItemFontFamily, strokeColor: state.currentItemStrokeColor, opacity: state.currentItemOpacity };
    const pieces = asOne ? oneText(data.text, at, style) : linePieces(data.text, at, style, Math.max(200, Math.min(800, state.width / zoom / 2)));
    api.updateScene({
      elements: [...api.getSceneElementsIncludingDeleted(), ...pieces],
      appState: { selectedElementIds: Object.fromEntries(pieces.map((piece) => [piece.id, true])) },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    return false;
  };
  return { onPaste, detach: () => { win.removeEventListener("keydown", onKey, true); win.removeEventListener("pointermove", onMove, true); } };
}
