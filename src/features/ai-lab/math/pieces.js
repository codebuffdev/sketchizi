// Byte-pair encoding, the way GPT models cut text: start with bytes, then join the neighbours that stand together most often.
// A token is a number. 0 to 255 are the bytes; each join makes one more.

const encoder = new TextEncoder(), decoder = new TextDecoder("utf-8", { fatal: true });
export const FIRST_JOIN = 256;

/** Words with the space in front of them. Joins never cross from one word into the next. */
export const chunksOf = (text) => text.match(/ ?\S+|\s+/gu) || [];

/** Every place where `a` is followed by `b` becomes `made`, from left to right. */
export function joinPair(ids, a, b, made) {
  const out = [];
  for (let index = 0; index < ids.length; index += 1) {
    if (ids[index] === a && ids[index + 1] === b) { out.push(made); index += 1; } else out.push(ids[index]);
  }
  return out;
}

/** The pairs of neighbours, the most common one first: `[{ a, b, count }]`. Equal counts: the older tokens first. */
export function countPairs(chunks) {
  const pairs = new Map();
  for (const ids of chunks) for (let index = 1; index < ids.length; index += 1) {
    const key = ids[index - 1] * 65536 + ids[index], pair = pairs.get(key);
    if (pair) pair.count += 1; else pairs.set(key, { a: ids[index - 1], b: ids[index], count: 1 });
  }
  return [...pairs.values()].sort((one, two) => two.count - one.count || one.a - two.a || one.b - two.b);
}

const bytesOfText = (text) => chunksOf(text).map((chunk) => [...encoder.encode(chunk)]);
/**
 * Learns joins from a text. `picks` says which pair is taken each time: 0 is the most common one, 1 the next.
 * Answers `{ chunks, joins: [{ a, b, id, count }], pairs }`; it ends early when no pair is left.
 */
export function learnJoins(text, picks) {
  let chunks = bytesOfText(text), pairs = countPairs(chunks);
  const joins = [];
  for (const pick of picks) {
    const pair = pairs[pick];
    if (!pair) break;
    const id = FIRST_JOIN + joins.length;
    joins.push({ ...pair, id });
    chunks = chunks.map((ids) => joinPair(ids, pair.a, pair.b, id));
    pairs = countPairs(chunks);
  }
  return { chunks, joins, pairs };
}

/** Cuts a new text with joins that were learned before, in the order in which they were learned. */
export const encode = (text, joins) => bytesOfText(text).map((ids) => joins.reduce((now, { a, b, id }) => (now.length > 1 ? joinPair(now, a, b, id) : now), ids)).flat();

const bytesOf = (id, joins) => { if (id < FIRST_JOIN) return [id]; const { a, b } = joins[id - FIRST_JOIN]; return [...bytesOf(a, joins), ...bytesOf(b, joins)]; };
export const decode = (ids, joins) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(new Uint8Array(ids.flatMap((id) => bytesOf(id, joins))));
/** What a token looks like; a byte that is only a part of a letter has no look of its own. */
export function nameOf(id, joins) {
  const bytes = bytesOf(id, joins);
  try { return decoder.decode(new Uint8Array(bytes)) || "\uFEFF"; } catch { return `‹${bytes.map((byte) => byte.toString(16).toUpperCase().padStart(2, "0")).join(" ")}›`; }
}
