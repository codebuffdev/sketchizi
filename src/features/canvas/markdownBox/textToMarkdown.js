/**
 * Plain canvas text -> Markdown source for "Convert to Markdown box".
 *
 * Markdown joins consecutive lines of a paragraph with a space, so a multi-line text box would collapse into
 * one run-on line. To keep the author's line structure, plain lines are separated by a blank line (each
 * becomes its own paragraph). Lines that already form a list stay together, so "- a\n- b" remains one list.
 * Nothing is escaped: characters the author typed as Markdown (a leading "#", "-", "1.", **bold**) are meant
 * to take effect, which is the point of converting.
 */
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+\S/;
const FENCE = /^\s{0,3}(```|~~~)/;

export function plainTextToMarkdown(text) {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").replace(/\s+$/, "").split("\n");
  const out = [];
  let inFence = false;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    out.push(line);
    if (FENCE.test(line)) inFence = !inFence;
    const next = lines[i + 1];
    if (next === undefined || inFence) continue;
    const blank = !line.trim() || !next.trim();
    const sameList = LIST_ITEM.test(line) && LIST_ITEM.test(next);
    if (!blank && !sameList && !FENCE.test(next)) out.push("");
  }
  return out.join("\n");
}
