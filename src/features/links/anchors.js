// Stable ids for markdown blocks that have been linked to.
//
// Blocks lose their editor ids on reload (they are rebuilt from plain Markdown), so a link to "that paragraph" would
// break. A block that is linked to gets an invisible comment on the line above it, `<!-- ^a1b2 -->`. Blocks nobody
// linked to stay untouched, so plain documents do not change. The marker is a normal HTML comment, so the file stays
// portable Markdown.

import { parseMarkdownBlocks } from "../markdown/markdownDocModel.js";
import { parseImageLine } from "../markdown/markdownImages.js";

export const ANCHOR_LINE_RE = /^[ \t]*<!--[ \t]*\^([A-Za-z0-9_-]{2,32})[ \t]*-->[ \t]*$/;
// Quotes are left out on purpose: the editor splits a multi-paragraph quote into several blocks, so one target could not map to one block.
export const LINKABLE_TYPES = Object.freeze(["heading", "paragraph", "code", "mermaid", "table"]);

const normalize = (text) => String(text ?? "").replace(/\r\n?/g, "\n");

export const makeAnchorId = (seed = Math.random()) => {
  const n = Math.abs(Math.floor(Number(seed) * 1e9)) || Date.now();
  return n.toString(36).slice(-4).padStart(4, "a");
};

export const anchorComment = (id) => `<!-- ^${id} -->`;

/** Map of anchor id -> 0-based line of the comment. */
export function readAnchors(text) {
  const map = new Map();
  normalize(text).split("\n").forEach((line, index) => {
    const found = line.match(ANCHOR_LINE_RE);
    if (found && !map.has(found[1])) map.set(found[1], index);
  });
  return map;
}

/** The anchor id of the block that starts at `line`, or "" when it has none. */
export function anchorOfLine(text, line) {
  if (line < 1) return "";
  const above = normalize(text).split("\n")[line - 1] ?? "";
  return above.match(ANCHOR_LINE_RE)?.[1] ?? "";
}

/**
 * Makes sure the block that starts at `line` (0-based) has an anchor. Returns `{ text, id, changed }`;
 * an existing anchor is reused, never duplicated.
 */
export function ensureAnchor(text, line, makeId = makeAnchorId) {
  const source = normalize(text);
  const existing = anchorOfLine(source, line);
  if (existing) return { text: source, id: existing, changed: false };
  const taken = readAnchors(source);
  let id = makeId();
  while (taken.has(id)) id = makeId(Math.random());
  const lines = source.split("\n");
  lines.splice(line, 0, anchorComment(id));
  return { text: lines.join("\n"), id, changed: true };
}

/** Removes every anchor comment (used for exports that should look clean). */
export function stripAnchors(text) {
  return normalize(text).split("\n").filter((line) => !ANCHOR_LINE_RE.test(line)).join("\n");
}

const plain = (md) => String(md ?? "").replace(/<!--.*?-->/g, "").replace(/[*_`~]|\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ").trim();

/**
 * The parts of a markdown document a link can point at, in document order:
 * `{ kind: "block", type, label, line, anchorId, lines? }`. Code blocks report their own line count so a picker can offer
 * a range. `anchorId` is "" until the block has been linked to.
 */
export function listLinkTargets(text) {
  const source = normalize(text);
  // Anchor lines are blanked (not removed) so they never glue onto a paragraph and line numbers stay true.
  const blanked = source.split("\n").map((line) => (ANCHOR_LINE_RE.test(line) ? "" : line)).join("\n");
  const out = [];
  for (const block of parseMarkdownBlocks(blanked)) {
    if (!LINKABLE_TYPES.includes(block.type)) continue;
    if (block.type === "paragraph" && parseImageLine(block.text)) continue; // image lines are image blocks
    const anchorId = anchorOfLine(source, block.line);
    if (block.type === "heading") out.push({ kind: "block", type: "heading", label: plain(block.text), line: block.line, anchorId, level: block.level });
    else if (block.type === "code" || block.type === "mermaid") {
      const count = String(block.code ?? "").split("\n").length;
      const first = String(block.code ?? "").split("\n").find((l) => l.trim()) ?? "";
      out.push({ kind: "block", type: "code", label: block.lang ? `${block.lang}: ${first.trim()}`.slice(0, 80) : first.trim().slice(0, 80) || "Code block", line: block.line, anchorId, lineCount: count });
    } else if (block.type === "paragraph") {
      const label = plain(block.text);
      if (label) out.push({ kind: "block", type: "paragraph", label: label.slice(0, 80), line: block.line, anchorId });
    } else out.push({ kind: "block", type: block.type, label: "Table", line: block.line, anchorId });
  }
  return out;
}
