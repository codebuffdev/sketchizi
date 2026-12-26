// Words and panels for the boards that are not boxes and arrows. Pure.
import { INK, MUTED, TONES, arrowPart, cardPart, measureText, textPart } from "../../devops/diagramParts.js";

export const word = (x, y, text, size = 15, color = MUTED, extra) => textPart(x, y, text, size, color, extra);
export const middle = (x, y, text, size, color, extra) => word(x - measureText(text, size) / 2, y - size * 0.62, text, size, color, extra);
export const heading = (title, about) => [word(80, 30, title, 28, INK), word(80, 68, about)];
export const panel = (x, y, width, height, title, tone, lines, size = 16) => [
  cardPart({ x, y, width, height }, tone), word(x + 22, y + 14, title, 21, TONES[tone][0]), word(x + 22, y + 52, lines.join("\n"), size, INK, { lineHeight: 1.6 }),
];

export const shape = (id, type, [x, y, width, height], text, tone, fontSize = 18, extra = {}) => ({
  ...cardPart({ x, y, width, height }, tone), id, type, roundness: type === "ellipse" ? null : type === "diamond" ? { type: 2 } : { type: 3, value: 14 },
  label: { text, fontSize, fontFamily: 4, strokeColor: INK }, ...extra,
});
export const rule = (x, y, dx, dy, extra) => ({ type: "line", x, y, points: [[0, 0], [dx, dy]], width: dx, height: dy, strokeColor: MUTED, strokeWidth: 1, roughness: 0, ...extra });

const PANELS = [["Use it when", "workload"], ["How", "storage"], ["Cost", "config"]];

/** `draw(pen)` puts the example between x 80 and 600 and y 126 and 556. `notes`: two lines
 * for each panel on the right; `names`: `[[title, tone]]` of those panels. */
export const board = (title, about, notes, draw, names = PANELS) => (run) => {
  const [skeleton, ties] = [heading(title, about), []];
  const id = (name) => `tpl-${run}-${name}`;
  const pen = {
    text: (x, y, text, tone, size = 17) => skeleton.push(word(x, y, text, size, tone ? TONES[tone][0] : INK)),
    centre: (x, y, text, tone, size = 17) => skeleton.push(middle(x, y, text, size, tone ? TONES[tone][0] : MUTED)),
    box: (x, y, width, height, text, tone = "other", size = 20) => skeleton.push({ ...cardPart({ x, y, width, height }, tone), roundness: { type: 3, value: 8 }, ...(text === "" ? {} : { label: { text: String(text), fontSize: size, fontFamily: 4, strokeColor: INK } }) }),
    /** A row of cells; `tones`: index → tone. */
    row: (x, y, values, tones = {}, size = 56) => values.forEach((value, index) => pen.box(x + index * size, y, size - 6, size - 6, value, tones[index] || "other")),
    /** A name under a cell of a row, with a small arrow up to it. */
    under: (x, y, index, name, tone, size = 56) => {
      const at = x + index * size + (size - 6) / 2;
      skeleton.push({ ...arrowPart(id(`mark-${skeleton.length}`), [[at, y + size + 16], [at, y + size - 2]], TONES[tone][0]), roundness: { type: 2 } }, middle(at, y + size + 27, name, 15, TONES[tone][0]));
    },
    arrow: (path, tone = "other", dashed = false) => skeleton.push({ ...arrowPart(id(`way-${skeleton.length}`), path, TONES[tone][0], { dashed }), roundness: { type: 2 } }),
    /** Round nodes, `name → [x, y, tone, text]`, and lines between them, `[from, to, tone, words, arrowhead]`, that follow when one is moved. */
    graph: (nodes, links, size = 50) => {
      links.forEach(([from, to, tone = "other", words = "", head = false], index) => {
        const [[ax, ay], [bx, by]] = [nodes[from], nodes[to]];
        const far = Math.hypot(bx - ax, by - ay);
        const [ux, uy] = [(bx - ax) / far, (by - ay) / far];
        const gap = size / 2 + 3;
        const arrow = id(`link-${from}-${to}-${index}`);
        skeleton.push({ ...arrowPart(arrow, [[ax + ux * gap, ay + uy * gap], [bx - ux * gap, by - uy * gap]], TONES[tone][0], { extra: { endArrowhead: head ? "triangle" : null } }), roundness: { type: 2 } });
        ties.push({ id: arrow, from: id(`node-${from}`), to: id(`node-${to}`) });
        if (words !== "") skeleton.push(middle((ax + bx) / 2 - uy * 16, (ay + by) / 2 + ux * 16, String(words), 16, TONES[tone][0]));
      });
      Object.entries(nodes).forEach(([name, [x, y, tone = "other", text = name]]) => skeleton.push({
        ...cardPart({ x: x - size / 2, y: y - size / 2, width: size, height: size }, tone), id: id(`node-${name}`), type: "ellipse", roundness: null, strokeWidth: 2,
        ...(text === "" ? {} : { label: { text: String(text), fontSize: 18, fontFamily: 4, strokeColor: INK } }),
      }));
    },
    /** Who sends what to whom, from top to bottom: `calls` are `[from, to, words, tone, dashed]` by place in `actors`. */
    sequence: (actors, calls) => {
      const at = (index) => 155 + index * (370 / (actors.length - 1));
      actors.forEach(([name, tone], index) => {
        skeleton.push({ type: "line", x: at(index), y: 172, points: [[0, 0], [0, 384]], width: 0, height: 384, strokeColor: MUTED, strokeWidth: 1, strokeStyle: "dashed", roughness: 0 });
        pen.box(at(index) - 75, 126, 150, 46, name, tone, 18);
      });
      const step = Math.min(62, 350 / calls.length);
      calls.forEach(([from, to, words, tone = "other", dashed = false], index) => {
        const y = 212 + index * step;
        pen.centre((at(from) + at(to)) / 2, y - 12, words, tone, 15);
        pen.arrow([[at(from), y], [at(to), y]], tone, dashed);
      });
    },
    /** A table: `widths` of the columns, then the rows, the first one with the names; `tones`: "row-column" or "row" → tone. */
    table: (x, y, widths, rows, tones = {}, height = 34) => rows.forEach((cells, r) => {
      let left = x;
      cells.forEach((cell, c) => { pen.box(left, y + r * height, widths[c] - 4, height - 4, cell, tones[`${r}-${c}`] || tones[r] || (r ? "other" : "workload"), 15); left += widths[c]; });
    }),
  };
  draw(pen);
  names.forEach(([name, tone], index) => skeleton.push(...panel(640, 126 + index * 150, 470, 130, name, tone, notes[index])));
  return { skeleton, ties };
};

/** Other titles for the three panels on the right. */
export const names = (...titles) => titles.map((title, index) => [title, PANELS[index][1]]);
