// The dots to learn from. Each is { x: [across, up], y: 0 or 1 }; both numbers lie roughly between -1 and 1.
import { makeRandom } from "./random.js";

export const DATA_KINDS = Object.freeze(["groups", "circle", "xor", "spiral"]);
export const HELD_OUT = 0.3; // this part of the dots is never used for training
export const SPIRAL_TURNS = 1;

const SHAPES = {
  groups: (random, y) => ({ x: [(y ? 0.45 : -0.45) + random.bell() * 0.13, (y ? 0.4 : -0.4) + random.bell() * 0.13] }),
  circle: (random, y) => {
    const angle = random.between(0, 2 * Math.PI), far = y ? random.between(0, 0.4) : random.between(0.62, 0.95);
    return { x: [far * Math.cos(angle), far * Math.sin(angle)] };
  },
  xor: (random, y) => {
    const across = random.between(0.08, 0.95) * (random.next() < 0.5 ? -1 : 1), up = random.between(0.08, 0.95);
    return { x: [across, Math.sign(across) * (y ? -1 : 1) * up] };
  },
  spiral: (random, y, part) => {
    const angle = part * SPIRAL_TURNS * 2 * Math.PI + y * Math.PI, far = 0.1 + 0.85 * part;
    return { x: [far * Math.sin(angle), far * Math.cos(angle)] };
  },
};

/** `{ train, test }`, half of the dots in each class. `noise` (0 to 0.5) moves every dot a little; more noise makes the groups overlap. */
export function makeData(kind, { count = 200, noise = 0.03, seed = 1 } = {}) {
  const random = makeRandom(seed * 7919 + DATA_KINDS.indexOf(kind)), shape = SHAPES[kind] || SHAPES.groups, half = Math.floor(count / 2), dots = [];
  for (let index = 0; index < half; index += 1) for (const y of [0, 1]) {
    const { x } = shape(random, y, (index + 0.5) / half);
    dots.push({ x: x.map((value) => value + random.bell() * noise), y });
  }
  const mixed = random.shuffle(dots), held = Math.round(mixed.length * HELD_OUT);
  return { train: mixed.slice(held), test: mixed.slice(0, held) };
}
