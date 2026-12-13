// What a Markdown chapter looks like on the Dashboard. A Markdown chapter has no canvas elements (its text rides in
// document.extensions), so counting "nodes" and drawing shapes shows an empty canvas. These helpers turn the text into
// a few miniature rows for the card, and a word count for its footer. Pure: no React, no DOM.
import { documentStats, inlineToPlainText, parseInlineNodes, parseMarkdownBlocks } from "../markdown/markdownDocModel.js";

export const PREVIEW_MAX_ROWS = 8;
const plain = (md) => inlineToPlainText(parseInlineNodes(String(md ?? ""))).replace(/\s+/g, " ").trim();
const clip = (text, max = 90) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** Up to `max` rows describing the top of the page: headings, text, list items, quotes, code, tables and dividers. */
export function markdownPreviewRows(source, max = PREVIEW_MAX_ROWS) {
  const rows = [];
  const push = (row) => { if (rows.length < max) rows.push(row); };
  const walk = (blocks) => {
    for (const block of blocks) {
      if (rows.length >= max) return;
      if (block.type === "heading") { const text = plain(block.text); if (text) push({ kind: "heading", level: block.level, text: clip(text) }); }
      else if (block.type === "paragraph") { const text = plain(block.text); if (text) push({ kind: "text", text: clip(text) }); }
      else if (block.type === "list") {
        for (const item of block.items.slice(0, 4)) push({ kind: "item", checked: item.checked, depth: Math.min(item.depth || 0, 2), text: clip(plain(item.text)) });
      } else if (block.type === "quote") {
        const before = rows.length;
        walk(block.children.slice(0, 1));
        if (rows.length > before) rows[rows.length - 1].quote = true;
      } else if (block.type === "code" || block.type === "mermaid") push({ kind: "code", text: clip((block.code || "").split("\n").find((l) => l.trim()) || "") });
      else if (block.type === "table") push({ kind: "table", columns: Math.min(block.header.length, 4), text: clip(block.header.map(plain).join("  ·  ")) });
      else if (block.type === "hr") push({ kind: "divider" });
    }
  };
  walk(parseMarkdownBlocks(source));
  return rows;
}

/** Footer figure for a Markdown chapter: words, never "nodes". */
export function markdownWordsLabel(source) {
  const { words } = documentStats(String(source ?? ""));
  return `${words.toLocaleString()} word${words === 1 ? "" : "s"}`;
}
