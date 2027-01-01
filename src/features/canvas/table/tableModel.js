import { contentFileId } from "../../workspace/binaryFileCache.js";

export const TABLE_DATA_KEY = "sketchiziTable";
export const TABLE_TOOL_ID = "table";
export const MAX_ROWS = 100;
export const MAX_COLUMNS = 20;
export const MAX_CELL_LENGTH = 2000;

export const newTableRows = () => Array.from({ length: 3 }, () => ["", "", ""]);

/** Rows of equal length, within the limits: whatever a file or a paste contains, the table can be drawn. */
export function normalizeRows(rows) {
  const source = (Array.isArray(rows) ? rows : []).slice(0, MAX_ROWS).map((row) => (Array.isArray(row) ? row.slice(0, MAX_COLUMNS) : []));
  const columns = Math.max(1, ...source.map((row) => row.length));
  const filled = source.length ? source : [[]];
  return filled.map((row) => Array.from({ length: columns }, (_, index) => String(row[index] ?? "").replace(/\r\n?/g, "\n").replace(/\t/g, " ").slice(0, MAX_CELL_LENGTH)));
}

export const normalizeTable = (data = {}) => ({ v: 1, rows: normalizeRows(data.rows), header: data.header !== false, theme: data.theme === "dark" ? "dark" : "light" });

export const isTableElement = (element) => Boolean(element && element.type === "image" && !element.isDeleted && Array.isArray(element.customData?.[TABLE_DATA_KEY]?.rows));
export const readTable = (element) => (isTableElement(element) ? normalizeTable(element.customData[TABLE_DATA_KEY]) : null);
export const findTables = (elements) => (elements || []).filter(isTableElement);
export const tableFileId = ({ rows, header, theme }) => contentFileId("table", JSON.stringify([rows, header, theme]));

/** Topmost table under a scene point, or null. */
export const hitTestTable = (elements, { x, y }) => findTables(elements)
  .findLast((el) => x >= el.x && x <= el.x + el.width && y >= el.y && y <= el.y + el.height) || null;

/* ------------------------------------------------------------------ editing */

const blankRow = (rows) => rows[0].map(() => "");
export const insertRow = (rows, at) => (rows.length >= MAX_ROWS ? rows : [...rows.slice(0, at), blankRow(rows), ...rows.slice(at)]);
export const insertColumn = (rows, at) => (rows[0].length >= MAX_COLUMNS ? rows : rows.map((row) => [...row.slice(0, at), "", ...row.slice(at)]));
export const deleteRow = (rows, at) => (rows.length <= 1 ? rows : rows.filter((_, index) => index !== at));
export const deleteColumn = (rows, at) => (rows[0].length <= 1 ? rows : rows.map((row) => row.filter((_, index) => index !== at)));
export const setCell = (rows, r, c, value) => rows.map((row, index) => (index === r ? row.map((cell, column) => (column === c ? value.slice(0, MAX_CELL_LENGTH) : cell)) : row));

/** Cells copied from a spreadsheet (tab separated, quoted when a cell holds a line break), or null for ordinary text. */
export function parseCells(text) {
  const source = String(text ?? "").replace(/\r\n?/g, "\n").replace(/\n$/, "");
  if (!source.includes("\t")) return null;
  const rows = [[""]];
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const row = rows[rows.length - 1];
    const char = source[i];
    if (quoted) {
      if (char !== '"') row[row.length - 1] += char;
      else if (source[i + 1] === '"') { row[row.length - 1] += '"'; i += 1; } else quoted = false;
    } else if (char === '"' && row[row.length - 1] === "") quoted = true;
    else if (char === "\t") row.push("");
    else if (char === "\n") rows.push([""]);
    else row[row.length - 1] += char;
  }
  return rows;
}

export const isNumber = (cell) => /^[\s$€£₹%+-]*\d[\d\s.,]*%?\s*$/.test(cell);

/**
 * Rows of cells in a pasted text, or null. Copied from a spreadsheet they come with tabs. Commas and semicolons count only
 * with numbers behind them: a list of names has commas too. More than a table can hold stays text, so nothing is lost.
 */
export function cellsIn(text) {
  const source = String(text).replace(/\r\n?/g, "\n").replace(/^\n+|\n+$/g, "");
  let rows = null;
  if (source.includes("\t")) {
    if (/^\t/m.test(source) && !/^[^\t\n]+\t/m.test(source)) return null; // code that is only moved in
    rows = parseCells(source);
    if (!rows.every((row) => row.length === rows[0].length)) return null;
  } else {
    const lines = source.split("\n").map((line) => line.trim()).filter(Boolean);
    rows = [",", ";"].map((mark) => lines.map((line) => line.split(mark).map((cell) => cell.trim())))
      .find((cells) => cells[0].length > 1 && cells.every((row) => row.length === cells[0].length) && cells.slice(1).every((row) => row.slice(1).some(isNumber))) || null;
  }
  return rows && rows.length > 1 && rows[0].length > 1 && rows.length <= MAX_ROWS && rows[0].length <= MAX_COLUMNS ? normalizeRows(rows) : null;
}

/** Write a block of cells with its first cell at (r, c); the table grows to hold it. */
export function pasteCells(rows, r, c, cells) {
  const height = Math.min(MAX_ROWS, Math.max(rows.length, r + cells.length));
  const width = Math.min(MAX_COLUMNS, Math.max(rows[0].length, c + Math.max(...cells.map((row) => row.length))));
  return normalizeRows(Array.from({ length: height }, (_, y) => Array.from({ length: width }, (__, x) => cells[y - r]?.[x - c] ?? rows[y]?.[x] ?? "")));
}

export const tableToText = (data) => normalizeRows(data?.rows).map((row) => row.map((cell) => cell.replace(/\n/g, " ")).join(" | ")).join("\n");
