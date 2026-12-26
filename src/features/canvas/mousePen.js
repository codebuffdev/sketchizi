/**
 * Mouse Pen: steadies a line drawn with a mouse. The hand on a mouse shakes and moves in small jerks, so points are
 * laid out evenly along the path (speed no longer matters) and each one becomes the weighted average of its
 * neighbours. The line always reaches the cursor; only the last few points behind it still settle while drawing.
 * Lengths are screen pixels, so it feels the same at every zoom.
 */
const SPACING = 4;
const DEFAULT_STEADINESS = 50;
/** Steadiness as the user sets it (0-100) -> how far the averaging reaches: 6px, 14px in the middle, 32px at most. */
const spreadOf = (steadiness) => 14 * 2.3 ** ((steadiness - 50) / 50);
const bell = (distance, spread) => Math.exp(-(distance ** 2) / (2 * spread ** 2)) / spread;

const PEN_KEY = "sketchizi.mousePen", STEADINESS_KEY = "sketchizi.mousePen.steadiness";
const read = (key) => { try { return window.localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { window.localStorage.setItem(key, value); } catch { /* it lasts until the page closes */ } };
const clampSteadiness = (value) => Math.round(Math.min(100, Math.max(0, value)));
let chosen = null, steadiness = null;

/** Whether the pen in use is the Mouse Pen: it is until someone picks the Pencil, which is remembered on this device. */
export function isMousePen() {
  if (chosen === null) chosen = read(PEN_KEY) !== "0";
  return chosen;
}
export function setMousePen(on) {
  chosen = Boolean(on);
  write(PEN_KEY, chosen ? "1" : "0");
}

/** 0-100, remembered on this device: it is about the hand and the mouse in use, not about the drawing. */
export function getSteadiness() {
  if (steadiness === null) {
    const saved = read(STEADINESS_KEY);
    steadiness = saved !== null && saved !== "" && Number.isFinite(Number(saved)) ? clampSteadiness(Number(saved)) : DEFAULT_STEADINESS;
  }
  return steadiness;
}
export function setSteadiness(value) {
  steadiness = clampSteadiness(value);
  write(STEADINESS_KEY, String(steadiness));
}

/** Takes the raw points of a stroke one by one; `points` is the steadied line so far, from the first point to the last. */
export function createSteadySmoother(strength = DEFAULT_STEADINESS) {
  const spread = spreadOf(strength), reachMost = Math.ceil((spread * 3) / SPACING);
  // Plain averaging pulls curves inwards and would shrink small letters. Subtracting the wider average puts that back.
  const weights = Array.from({ length: reachMost + 1 }, (_, step) => 2 * bell(step * SPACING, spread) - bell(step * SPACING, spread * Math.SQRT2));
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
      const line = end.x === last.x && end.y === last.y ? even : [...even.slice(Math.max(0, settled - reachMost)), last];
      const from = line === even ? 0 : Math.max(0, settled - reachMost), count = from + line.length;
      points.length = count;
      const reach = Math.min(reachMost, count - 1);
      const first = line[0], tip = line[line.length - 1];
      // Past an end the line goes on mirrored through that end: the ends stay where they were put, without a hook.
      const neighbour = (index) => {
        const end = index < 0 ? first : index >= count ? tip : null;
        if (!end) return line[index - from];
        const mirror = line[(index < 0 ? -index : 2 * (count - 1) - index) - from];
        return { x: 2 * end.x - mirror.x, y: 2 * end.y - mirror.y, pressure: mirror.pressure };
      };
      for (let i = settled; i < count; i += 1) {
        let x = 0, y = 0, pressure = 0, total = 0;
        for (let step = -reach; step <= reach; step += 1) {
          const near = neighbour(i + step), weight = weights[Math.abs(step)];
          x += near.x * weight; y += near.y * weight; pressure += near.pressure * weight; total += weight;
        }
        const atEnd = i === 0 ? first : i === count - 1 ? tip : null; // exactly, not up to rounding
        points[i] = { x: atEnd ? atEnd.x : x / total, y: atEnd ? atEnd.y : y / total, pressure: pressure / total };
      }
      settled = Math.max(settled, even.length - reachMost); // these have all their neighbours
    },
  };
}

/** The same, for pointer samples of a finished stroke. */
export function steadySamples(samples, strength) {
  const smoother = createSteadySmoother(strength);
  for (const sample of samples) smoother.push({ x: sample.clientX, y: sample.clientY, pressure: sample.pressure });
  return smoother.points.map(({ x, y, pressure }) => ({ ...samples[0], clientX: x, clientY: y, pressure }));
}
