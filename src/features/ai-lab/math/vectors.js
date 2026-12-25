// Comparing lists of numbers, and laying them flat for a picture.

export const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);
export const lengthOf = (a) => Math.sqrt(dot(a, a));
/** 1: the same direction. 0: nothing in common. −1: opposite. */
export const similarity = (a, b) => { const size = lengthOf(a) * lengthOf(b); return size ? Math.max(-1, Math.min(1, dot(a, b) / size)) : 0; };
/** `[{ index, value }]` of all vectors except `without`, the most similar first. */
export const nearest = (vectors, to, without = []) => vectors.map((vector, index) => ({ index, value: similarity(vector, to) })).filter(({ index }) => !without.includes(index)).sort((one, two) => two.value - one.value || one.index - two.index);
/** a − b + c */
export const shifted = (a, b, c) => a.map((value, index) => value - b[index] + c[index]);

/** The direction in which the rows differ most, by repeated multiplication. */
function mainAxis(rows, against) {
  const size = rows[0].length, free = (v) => (against ? v.map((value, index) => value - dot(v, against) * against[index]) : v);
  let axis = free(Array.from({ length: size }, (_, index) => 1 / (index + 1.5) * (index % 2 ? -1 : 1)));
  for (let round = 0; round < 200; round += 1) {
    const next = Array(size).fill(0);
    for (const row of rows) { const along = dot(row, axis); row.forEach((value, index) => { next[index] += along * value; }); }
    const clean = free(next), long = lengthOf(clean);
    if (long < 1e-12) return Array(size).fill(0);
    axis = clean.map((value) => value / long);
  }
  return axis;
}
/**
 * The flattest honest picture of many numbers per word: the two directions in which the vectors differ most.
 * Answers `{ points, kept }`; `kept` is the part of the differences that the picture still shows.
 */
export function flatten(vectors) {
  const size = vectors[0].length, middle = Array.from({ length: size }, (_, index) => vectors.reduce((sum, row) => sum + row[index], 0) / vectors.length);
  const rows = vectors.map((row) => row.map((value, index) => value - middle[index])), first = mainAxis(rows), second = mainAxis(rows, first);
  const points = rows.map((row) => [dot(row, first), dot(row, second)]), all = rows.reduce((sum, row) => sum + dot(row, row), 0);
  return { points, kept: all ? points.reduce((sum, point) => sum + dot(point, point), 0) / all : 1 };
}
/** Turns or mirrors a picture so that it lies as close as possible to the one before; distances stay as they are. */
export function turnTo(points, before) {
  if (!before || before.length !== points.length) return points;
  let same = 0, cross = 0, mirror = 0, mirrorCross = 0;
  points.forEach(([x, y], index) => { const [u, v] = before[index]; same += x * u + y * v; cross += x * v - y * u; mirror += x * u - y * v; mirrorCross += x * v + y * u; });
  const flip = Math.hypot(mirror, mirrorCross) > Math.hypot(same, cross), c = flip ? mirror : same, s = flip ? mirrorCross : cross, long = Math.hypot(c, s);
  if (long < 1e-12) return points;
  return points.map(([x, y]) => { const up = flip ? -y : y; return [(c * x - s * up) / long, (s * x + c * up) / long]; });
}
