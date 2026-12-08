// Live inline markdown: `**bold**`, `~~strike~~` and `code` convert the moment the CLOSING delimiter is typed.
//
// detectInlineMarkdown() is pure. It looks at the text before the caret and, when the caret sits right after
// a complete, well formed span, returns the edits that remove both delimiters plus the flag to set on what
// is left between them. The caller applies it to its own model (text + per-char attrs), so characters
// inside the span keep any color they already had.
//
// Well formed means what people expect from markdown:
//   - the span is not empty and does not start or end with whitespace (`2 ** 3 ** 4` stays text)
//   - the opening delimiter is not part of a longer run (`***x***`, ```` ``` ````, `~~~`)
//   - spans do not cross a line break
//   - nothing converts inside a code block line or inside an existing code span

import { lineBounds } from "./charModel.js";

export const INLINE_MARKDOWN = Object.freeze([
  { flag: "bold", mark: "**", char: "*", pattern: /(^|[^*\\])\*\*([^*\s]|[^*\s][^*\n]*[^*\s])\*\*$/, minInner: 1 },
  { flag: "strike", mark: "~~", char: "~", pattern: /(^|[^~\\])~~([^~\s]|[^~\s][^~\n]*[^~\s])~~$/, minInner: 1 },
  { flag: "code", mark: "`", char: "`", pattern: /(^|[^`\\])`([^`\s]|[^`\s][^`\n]*[^`\s])`$/, minInner: 1 },
]);

const TRIGGER_CHARS = new Set(INLINE_MARKDOWN.map((rule) => rule.char));

/** True when `char` could be the closing delimiter of an inline span (cheap pre-check for the input handler). */
export const isInlineTrigger = (char) => TRIGGER_CHARS.has(char);

/**
 * @param {{ text: string, chars?: Array, caret: number }} input  caret = offset right after the typed character
 * @returns {null | { flag: string, edits: Array, range: {start:number,end:number}, caret: number }}
 *   edits are in OLD text coordinates (delete opening + closing delimiter); range/caret are in NEW coordinates.
 */
export function detectInlineMarkdown({ text, chars = [], caret }) {
  if (typeof text !== "string" || !Number.isInteger(caret) || caret < 2 && text[caret - 1] !== "`") return null;
  const last = text[caret - 1];
  if (!isInlineTrigger(last)) return null;
  const { start: lineStart } = lineBounds(text, caret);
  // Keep the closing delimiter's line intact: only text left of the caret matters.
  const before = text.slice(lineStart, caret);
  if (chars[lineStart]?.block === "code" || chars[caret - 1]?.block === "code") return null;

  for (const rule of INLINE_MARKDOWN) {
    if (rule.char !== last) continue;
    const match = before.match(rule.pattern);
    if (!match) continue;
    const inner = match[2];
    if (inner.length < rule.minInner) continue;
    const markLen = rule.mark.length;
    const openStart = lineStart + match.index + match[1].length;
    const innerStart = openStart + markLen;
    const innerEnd = innerStart + inner.length;
    const closeStart = innerEnd;
    // Never convert across an existing code span: `a `b` c` style text.
    if (rule.flag !== "code") {
      let insideCode = false;
      for (let i = innerStart; i < innerEnd; i++) if (chars[i]?.code) { insideCode = true; break; }
      if (insideCode) continue;
    } else if (chars[openStart]?.code) continue;
    return {
      flag: rule.flag,
      edits: [
        { start: openStart, end: innerStart, text: "" },
        { start: closeStart, end: caret, text: "" },
      ],
      range: { start: openStart, end: openStart + inner.length },
      caret: openStart + inner.length,
    };
  }
  return null;
}
