// The border of the decision area: where the output is exactly 0.5. Found on a grid of points (marching squares).

export const REACH = 1.15; // the plots show both axes from -REACH to REACH

/** `(size + 1)²` outputs, row by row from the bottom left. */
export function sampleArea(valueAt, size = 48) {
  const values = new Float32Array((size + 1) ** 2);
  for (let row = 0; row <= size; row += 1) for (let column = 0; column <= size; column += 1) values[row * (size + 1) + column] = valueAt([(column / size) * 2 * REACH - REACH, (row / size) * 2 * REACH - REACH]);
  return { size, values };
}

/** Short lines `[x1, y1, x2, y2]` in the units of the dots. */
export function borderLines({ size, values }, level = 0.5) {
  const lines = [], unit = (2 * REACH) / size, at = (row, column) => values[row * (size + 1) + column] - level;
  for (let row = 0; row < size; row += 1) for (let column = 0; column < size; column += 1) {
    const a = at(row, column), b = at(row, column + 1), c = at(row + 1, column + 1), d = at(row + 1, column), ends = [];
    const cross = (from, to, x, y, dx, dy) => { if (from > 0 !== to > 0) { const part = from / (from - to); ends.push([x + dx * part, y + dy * part]); } };
    cross(a, b, column, row, 1, 0); cross(b, c, column + 1, row, 0, 1); cross(d, c, column, row + 1, 1, 0); cross(a, d, column, row, 0, 1);
    // Four crossings: two lines through one square.
    const pairs = ends.length === 4 ? [[ends[0], ends[1]], [ends[2], ends[3]]] : ends.length === 2 ? [ends] : [];
    for (const [from, to] of pairs) lines.push([...from, ...to].map((value) => value * unit - REACH));
  }
  return lines;
}
