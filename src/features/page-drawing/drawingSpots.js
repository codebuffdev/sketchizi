// Drawings inside a Markdown page. They all live on the one canvas behind the page, each on a spot of its own, far from
// the others: the page's text holds only `drawing:<column>_<row>` in a ```sketchizi-diagram block. What stands on a spot
// belongs to that drawing, so nothing has to be marked while drawing, and saving, merging and undo work as on any canvas.
// Pure, so it runs in Node tests.

export const SPOT_SIZE = 40_000;
const REACH = 24; // columns and rows on each side; the editor warns about shapes placed beyond a million
const ADDRESS_RE = /^drawing:(-?\d{1,2})_(-?\d{1,2})$/;

/** `{ column, row }` of an address, or null when it is none. The middle (0, 0) is never a drawing: older pages may hold a leftover canvas there. */
export function parseSpot(address) {
  const match = ADDRESS_RE.exec(String(address ?? "").trim());
  if (!match) return null;
  const column = Number(match[1]), row = Number(match[2]);
  return (column || row) && Math.abs(column) <= REACH && Math.abs(row) <= REACH ? { column, row } : null;
}
export const spotAddress = ({ column, row }) => `drawing:${column}_${row}`;
export const spotCenter = ({ column, row }) => ({ x: column * SPOT_SIZE, y: row * SPOT_SIZE });

function centerOf(element) {
  const points = Array.isArray(element.points) && element.points.length ? element.points : null;
  if (!points) return { x: element.x + (element.width || 0) / 2, y: element.y + (element.height || 0) / 2 };
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity; // a line can run to the left of where it starts
  for (const [x, y] of points) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
  return { x: element.x + (left + right) / 2, y: element.y + (top + bottom) / 2 };
}
const spotOf = (element) => { const { x, y } = centerOf(element); return { column: Math.round(x / SPOT_SIZE), row: Math.round(y / SPOT_SIZE) }; };

/** The visible elements of one drawing. */
export function elementsOnSpot(elements, spot) {
  if (!spot) return [];
  return (elements || []).filter((element) => {
    if (!element || element.isDeleted) return false;
    const own = spotOf(element);
    return own.column === spot.column && own.row === spot.row;
  });
}

/** Every drawing named in a page's text. */
export function spotsInText(text) {
  return [...String(text ?? "").matchAll(/^[ \t>]*(drawing:-?\d{1,2}_-?\d{1,2})[ \t]*$/gm)].map((match) => parseSpot(match[1])).filter(Boolean);
}

/**
 * A spot nothing uses, with no drawing next to it, so that none comes into view when zooming out. Chosen at random:
 * two computers that add a drawing at the same time then do not end up on the same one.
 */
export function freeSpot(elements, text, random = Math.random) {
  const used = [{ column: 0, row: 0 }, ...spotsInText(text), ...(elements || []).filter(Boolean).map(spotOf)]; // deleted ones too: undo can bring them back
  const distance = (spot) => Math.min(...used.map((other) => Math.max(Math.abs(other.column - spot.column), Math.abs(other.row - spot.row))));
  let best = null;
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const spot = { column: Math.floor(random() * (2 * REACH + 1)) - REACH, row: Math.floor(random() * (2 * REACH + 1)) - REACH };
    const room = distance(spot);
    if (room >= 2) return spot;
    if (room === 1) best = best || spot;
  }
  return best;
}

/** The page's text with every drawing as an ordinary Markdown picture. `images` maps an address to a data: URL ("" when it is empty). */
export function drawingsAsImages(text, images) {
  return String(text).replace(/^```sketchizi-diagram[ \t]*\n(drawing:-?\d{1,2}_-?\d{1,2})[ \t]*\n([\s\S]*?)^```[ \t]*$/gm, (_block, address, rest) => {
    const caption = (/^caption\s*:(.*)$/m.exec(rest)?.[1] || "").trim(), source = images.get(address);
    const width = /^width\s*:\s*(\d{1,3})\s*$/m.exec(rest)?.[1];
    return source ? `![${(caption || "Drawing").replace(/[[\]\\]/g, "\\$&")}](${source}${width ? ` "md-width=${width}%"` : ""})` : caption;
  });
}
