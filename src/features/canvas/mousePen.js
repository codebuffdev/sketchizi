/**
 * Mouse Pen: steadies a line drawn with a mouse. The hand on a mouse shakes and moves in small jerks, so points are
 * laid out evenly along the path (speed no longer matters) and each one becomes the weighted average of its
 * neighbours. The line always reaches the cursor; only the last few points behind it still settle while drawing.
 * Lengths are screen pixels, so it feels the same at every zoom.
 */
const SPACING = 4;
const SPREAD = 14; // how far the averaging reaches: more is steadier
const REACH = Math.ceil((SPREAD * 3) / SPACING);
const bell = (distance, spread) => Math.exp(-(distance ** 2) / (2 * spread ** 2)) / spread;
// Plain averaging pulls curves inwards and would shrink small letters. Subtracting the wider average puts that back.
const WEIGHTS = Array.from({ length: REACH + 1 }, (_, step) => 2 * bell(step * SPACING, SPREAD) - bell(step * SPACING, SPREAD * Math.SQRT2));

const KEY = "sketchizi.mousePen";
let chosen = null;

/** Whether the pen in use is the Mouse Pen; remembered on this device. */
export function isMousePen() {
  if (chosen === null) {
    try { chosen = window.localStorage.getItem(KEY) === "1"; } catch { chosen = false; }
  }
  return chosen;
}
export function setMousePen(on) {
  chosen = Boolean(on);
  try { window.localStorage.setItem(KEY, chosen ? "1" : "0"); } catch { /* it lasts until the page closes */ }
}

/** Takes the raw points of a stroke one by one; `points` is the steadied line so far, from the first point to the last. */
export function createSteadySmoother() {
  const even = []; // evenly spaced along the raw path
  const points = [];
  let last = null, sinceEven = 0, settled = 0;
  return {
    points,
    push(point) {
      if (!last) even.push({ ...point });
      else {
        const length = Math.hypot(point.x - last.x, point.y - last.y);
        let at = SPACING - sinceEven;
        for (; at <= length; at += SPACING) {
          const t = at / length;
          even.push({ x: last.x + (point.x - last.x) * t, y: last.y + (point.y - last.y) * t, pressure: last.pressure + (point.pressure - last.pressure) * t });
        }
        sinceEven = SPACING - (at - length);
      }
      last = { ...point };
      const end = even[even.length - 1];
      const line = end.x === last.x && end.y === last.y ? even : [...even.slice(Math.max(0, settled - REACH)), last];
      const from = line === even ? 0 : Math.max(0, settled - REACH), count = from + line.length;
      points.length = count;
      for (let i = settled; i < count; i += 1) {
        const reach = Math.min(REACH, i, count - 1 - i); // narrower towards both ends, which stay where they were put
        let x = 0, y = 0, pressure = 0, total = 0;
        for (let step = -reach; step <= reach; step += 1) {
          const near = line[i + step - from], weight = WEIGHTS[Math.abs(step)];
          x += near.x * weight; y += near.y * weight; pressure += near.pressure * weight; total += weight;
        }
        points[i] = { x: x / total, y: y / total, pressure: pressure / total };
      }
      settled = Math.max(settled, even.length - REACH); // these have all their neighbours
    },
  };
}

/** The same, for pointer samples of a finished stroke. */
export function steadySamples(samples) {
  const smoother = createSteadySmoother();
  for (const sample of samples) smoother.push({ x: sample.clientX, y: sample.clientY, pressure: sample.pressure });
  return smoother.points.map(({ x, y, pressure }) => ({ ...samples[0], clientX: x, clientY: y, pressure }));
}
