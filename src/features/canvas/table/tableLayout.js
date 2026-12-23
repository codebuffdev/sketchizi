export const TABLE_FONT_FAMILY = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
export const TABLE_METRICS = Object.freeze({ fontSize: 15, lineHeight: 21, paddingX: 12, paddingY: 9, minColumn: 104, maxColumn: 300, radius: 10 });
export const tableFont = (bold) => `${bold ? 600 : 400} ${TABLE_METRICS.fontSize}px ${TABLE_FONT_FAMILY}`;

const PALETTES = Object.freeze({
  light: { surface: "#ffffff", header: "#eef2f7", line: "#cfd6df", text: "#1f2933" },
  dark: { surface: "#1d2127", header: "#2a313b", line: "#46505d", text: "#e8ebef" },
});
export const tablePalette = (theme) => PALETTES[theme === "dark" ? "dark" : "light"];

let context = null;
export function measureWithCanvas(text, bold) {
  context ||= document.createElement("canvas").getContext("2d");
  context.font = tableFont(bold);
  return context.measureText(text).width;
}

/** Lines of one cell within `width`: broken at spaces, and inside a word only when it is wider than the column. */
export function wrapCell(text, width, measure) {
  return text.split("\n").flatMap((paragraph) => {
    const lines = [];
    let line = "";
    for (const word of paragraph.split(/(?<= )/)) {
      if (measure((line + word).trimEnd()) <= width) { line += word; continue; }
      if (line) lines.push(line.trimEnd());
      line = "";
      for (const char of word) {
        if (line && measure(line + char.trimEnd()) > width) { lines.push(line); line = ""; }
        line += char;
      }
    }
    return [...lines, line.trimEnd()];
  });
}

/** Column widths fit the text up to a limit, rows fit the wrapped lines. */
export function measureTable({ rows, header }, measureText = measureWithCanvas) {
  const m = TABLE_METRICS;
  const bold = (r) => header && r === 0;
  const columns = rows[0].map((_, c) => {
    const widest = Math.max(0, ...rows.flatMap((row, r) => row[c].split("\n").map((line) => measureText(line, bold(r)))));
    return Math.min(m.maxColumn, Math.max(m.minColumn, Math.ceil(widest) + 2 + m.paddingX * 2));
  });
  const lines = rows.map((row, r) => row.map((cell, c) => wrapCell(cell, columns[c] - m.paddingX * 2, (text) => measureText(text, bold(r)))));
  const heights = lines.map((row) => Math.max(...row.map((cell) => cell.length)) * m.lineHeight + m.paddingY * 2);
  const sum = (list) => list.reduce((total, value) => total + value, 0);
  return { columns, heights, lines, width: sum(columns), height: sum(heights) };
}
