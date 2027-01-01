import { NOTE_DATA_KEY, noteToText } from "./note/noteModel.js";
import { TABLE_DATA_KEY, tableToText } from "./table/tableModel.js";
import { CODE_BLOCK_DATA_KEY } from "./codeBlock/codeBlockModel.js";
import { MARKDOWN_BOX_DATA_KEY } from "./markdownBox/markdownBoxModel.js";
import { showElements } from "./showElements.js";

/** What is written on the canvas, for the search: one row for each text, with the thing it stands in. */
const KINDS = { rectangle: "Box", ellipse: "Box", diamond: "Box", arrow: "Arrow", line: "Line", frame: "Frame", text: "Text" };
const PATHS = { Arrow: "M5 19L19 5M10 5h9v9", Line: "M5 19L19 5", Frame: "M8 4v16M16 4v16M4 8h16M4 16h16", Text: "M5 6h14M12 6v13", Note: "M5 5h14v9l-5 5H5zM14 19v-5h5", Table: "M4 5h16v14H4zM4 10h16M10 5v14", Code: "M8 8l-4 4 4 4M16 8l4 4-4 4", Box: "M4 6h16v12H4z" };

function written(element) {
  const data = element.customData || {};
  if (data[NOTE_DATA_KEY]) return [noteToText(data[NOTE_DATA_KEY]), "Note"];
  if (Array.isArray(data[TABLE_DATA_KEY]?.rows)) return [tableToText(data[TABLE_DATA_KEY]), "Table"];
  if (data[CODE_BLOCK_DATA_KEY]) return [[data[CODE_BLOCK_DATA_KEY].filename, data[CODE_BLOCK_DATA_KEY].code].filter(Boolean).join("\n"), "Code"];
  if (data[MARKDOWN_BOX_DATA_KEY]) return [data[MARKDOWN_BOX_DATA_KEY].source || "", "Text"];
  if (element.type === "frame") return [element.name || "", "Frame"];
  return [element.type === "text" ? element.originalText || element.text || "" : "", "Text"];
}

/** `[{ id, name, text, kind, path, target }]`, from top to bottom. `target` is the element to show. */
export function canvasTexts(elements) {
  const live = elements.filter((element) => element && !element.isDeleted), byId = new Map(live.map((element) => [element.id, element]));
  return live.flatMap((element) => {
    const [raw, own] = written(element), text = String(raw).replace(/\s+/g, " ").trim();
    if (!text) return [];
    const holder = element.containerId ? byId.get(element.containerId) : null;
    const kind = holder ? KINDS[holder.type] || "Box" : own;
    return [{ id: element.id, name: text.length > 90 ? `${text.slice(0, 89)}…` : text, text, kind, path: PATHS[kind], target: holder || element }];
  }).sort((a, b) => a.target.y - b.target.y || a.target.x - b.target.x);
}

/** The rows that hold the words: names that start with them first. A long text is named by the part that fits. */
export function findTexts(rows, query, limit = 9) {
  const words = query.trim().toLowerCase().replace(/\s+/g, " ");
  const found = words ? rows.map((row) => ({ row, at: row.text.toLowerCase().indexOf(words) })).filter(({ at }) => at >= 0).sort((a, b) => Number(a.at > 0) - Number(b.at > 0)) : rows.map((row) => ({ row, at: 0 }));
  return {
    best: found.slice(0, limit).map(({ row, at }) => (at > 60 ? { ...row, name: `…${row.text.slice(at - 20, at + 68)}` } : row)),
    more: Math.max(0, found.length - limit),
  };
}

/** Selects it and brings it into view; the zoom stays when it can be read and fits. */
export function showText(api, target) {
  const element = api?.getSceneElements?.().find(({ id }) => id === target.id);
  if (!element) return false;
  const { zoom, width, height } = api.getAppState(), scale = zoom?.value || 1;
  api.updateScene({ appState: { selectedElementIds: { [element.id]: true }, selectedGroupIds: {} } });
  return showElements(api, [element], { keepZoom: scale >= 0.6 && Math.abs(element.width) * scale < width - 140 && Math.abs(element.height) * scale < height - 180 });
}
