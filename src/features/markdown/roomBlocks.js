// A page that someone else changed too: the blocks that stayed the same keep their id, so the caret and the scroll position
// stay where they are and only what is different is drawn again.
import { blocksFromMarkdown, blocksToMarkdown } from "./markdownBlocksModel.js";

const sign = ({ id: _id, ...block }) => JSON.stringify(block);
const MAX_CELLS = 1_000_000;

function pairs(a, b) {
  const out = new Array(b.length).fill(-1);
  let start = 0, endA = a.length, endB = b.length;
  while (start < endA && start < endB && a[start] === b[start]) { out[start] = start; start += 1; }
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA -= 1; endB -= 1; out[endB] = endA; }
  const rows = endA - start, columns = endB - start;
  if (!rows || !columns || rows * columns > MAX_CELLS) return out;
  const width = columns + 1, best = new Uint32Array((rows + 1) * width);
  for (let i = rows - 1; i >= 0; i -= 1) for (let j = columns - 1; j >= 0; j -= 1) best[i * width + j] = a[start + i] === b[start + j] ? best[(i + 1) * width + j + 1] + 1 : Math.max(best[(i + 1) * width + j], best[i * width + j + 1]);
  for (let i = 0, j = 0; i < rows && j < columns;) {
    if (a[start + i] === b[start + j]) { out[start + j] = start + i; i += 1; j += 1; }
    else if (best[(i + 1) * width + j] >= best[i * width + j + 1]) i += 1; else j += 1;
  }
  return out;
}

export function blocksForText(blocks, text) {
  // As they are when stored: a space at the end of a line being typed is not a difference.
  const stored = blocksFromMarkdown(blocksToMarkdown(blocks));
  const comparable = stored.length === blocks.length && stored.every((block, index) => block.type === blocks[index].type) ? stored : blocks;
  const next = blocksFromMarkdown(text), same = pairs(comparable.map(sign), next.map(sign)), out = [];
  let from = 0;
  for (let at = 0; at < next.length;) {
    if (same[at] >= 0) { out.push(blocks[same[at]]); from = same[at] + 1; at += 1; continue; }
    let end = at;
    while (end < next.length && same[end] < 0) end += 1;
    const until = end < next.length ? same[end] : blocks.length;
    for (; at < end; at += 1) {
      let match = from;
      while (match < until && blocks[match].type !== next[at].type) match += 1;
      if (match < until) { out.push({ ...next[at], id: blocks[match].id }); from = match + 1; } else out.push(next[at]);
    }
  }
  return out;
}

/** Where the caret is after its text changed from `before` to `after`: it stays with the letters around it. */
export function movedCaret(position, before, after) {
  if (typeof position !== "number") return position;
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1;
  let end = 0;
  while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end += 1;
  if (position <= start) return position;
  if (position >= before.length - end) return position + after.length - before.length;
  return after.length - end;
}
