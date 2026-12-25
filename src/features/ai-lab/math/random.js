// Random numbers that repeat: the same seed always gives the same row of numbers (mulberry32).

export function makeRandom(seed) {
  let state = Number(seed) | 0;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  const between = (low, high) => low + next() * (high - low);
  /** Most values are near 0, few are far away (a bell curve). */
  const bell = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  const pick = (count) => Math.floor(next() * count);
  const shuffle = (list) => {
    const out = [...list];
    for (let index = out.length - 1; index > 0; index -= 1) { const other = pick(index + 1); [out[index], out[other]] = [out[other], out[index]]; }
    return out;
  };
  return { next, between, bell, pick, shuffle };
}
