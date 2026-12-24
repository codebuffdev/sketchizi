/**
 * A table on the canvas is an `image` element painted from the cells kept in its customData, like a code block: it moves,
 * resizes, syncs, saves and exports like any image, and opens in its editor on double-click.
 */
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { convertToExcalidrawElements } from "../convertElements.js";
import { putCachedFiles } from "../../workspace/binaryFileCache.js";
import { pickRenderScale } from "../codeBlock/codeBlockRenderer.js";
import { TABLE_DATA_KEY, findTables, normalizeTable, readTable, tableFileId } from "./tableModel.js";
import { TABLE_METRICS, measureTable, tableFont, tablePalette } from "./tableLayout.js";

const bump = (element) => ({ version: (Number(element.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: Date.now() });

function drawTable(ctx, data, { columns, heights, lines, width, height }) {
  const m = TABLE_METRICS;
  const palette = tablePalette(data.theme);
  ctx.beginPath();
  ctx.roundRect(0.75, 0.75, width - 1.5, height - 1.5, m.radius);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = palette.surface;
  ctx.fillRect(0, 0, width, height);
  if (data.header) { ctx.fillStyle = palette.header; ctx.fillRect(0, 0, width, heights[0]); }
  ctx.fillStyle = palette.line;
  let x = 0;
  for (const column of columns.slice(0, -1)) { x += column; ctx.fillRect(x - 0.5, 0, 1, height); }
  let y = 0;
  lines.forEach((row, r) => {
    if (r) { ctx.fillStyle = palette.line; ctx.fillRect(0, y - 0.5, width, 1); }
    ctx.font = tableFont(data.header && r === 0);
    ctx.fillStyle = palette.text;
    ctx.textBaseline = "middle";
    let left = 0;
    row.forEach((cell, c) => {
      cell.forEach((line, index) => ctx.fillText(line, left + m.paddingX, y + m.paddingY + (index + 0.5) * m.lineHeight));
      left += columns[c];
    });
    y += heights[r];
  });
  ctx.restore();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = palette.line;
  ctx.stroke();
}

function prepareTable(api, rawData) {
  const data = normalizeTable(rawData);
  const layout = measureTable(data);
  const scale = pickRenderScale(layout.width, layout.height);
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.ceil(layout.width * scale), height: Math.ceil(layout.height * scale) });
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  drawTable(ctx, data, layout);
  const fileId = tableFileId(data);
  // PNG: Excalidraw inverts SVG images in its dark theme.
  const file = { id: fileId, dataURL: canvas.toDataURL("image/png"), mimeType: "image/png", created: Date.now(), lastRetrieved: Date.now() };
  api.addFiles?.([file]);
  putCachedFiles({ [fileId]: file }).catch(() => {});
  return { data, fileId, width: layout.width, height: layout.height };
}

/** Insert a table with its top-left corner at (x, y). */
export function insertTable(api, { x, y, ...rawData }) {
  const { data, fileId, width, height } = prepareTable(api, rawData);
  const [element] = convertToExcalidrawElements([{ type: "image", x, y, width, height, fileId, status: "saved", customData: { [TABLE_DATA_KEY]: data } }]);
  api.updateScene({
    elements: [...api.getSceneElementsIncludingDeleted(), element],
    appState: { selectedElementIds: { [element.id]: true }, selectedGroupIds: {} },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  return element;
}

const replaceTables = (api, replacements, options) => api.updateScene({
  elements: api.getSceneElementsIncludingDeleted().map((element) => (replacements.has(element.id) ? { ...element, ...replacements.get(element.id), ...bump(element) } : element)),
  ...options,
});

/** Replace the content. The top-left corner stays and `scale` keeps the size the user gave the table. */
export function updateTable(api, id, rawData, scale = 1) {
  const element = api.getSceneElements().find((candidate) => candidate.id === id);
  if (!element) return;
  const { data, fileId, width, height } = prepareTable(api, rawData);
  replaceTables(api, new Map([[id, {
    fileId, status: "saved", crop: null, width: width * scale, height: height * scale, customData: { ...element.customData, [TABLE_DATA_KEY]: data },
  }]]), { appState: { selectedElementIds: { [id]: true } }, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
}

/** Repaint the tables that were painted for the other theme; position and size stay. Not an undo step. */
export function rethemeTables(api, theme) {
  const target = theme === "dark" ? "dark" : "light";
  const stale = findTables(api.getSceneElements()).filter((element) => readTable(element).theme !== target);
  if (!stale.length) return;
  replaceTables(api, new Map(stale.map((element) => {
    const { data, fileId } = prepareTable(api, { ...readTable(element), theme: target });
    return [element.id, { fileId, customData: { ...element.customData, [TABLE_DATA_KEY]: data } }];
  })), { captureUpdate: CaptureUpdateAction.NEVER });
}
