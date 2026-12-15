// "Copy for Notion": turns the page into plain Markdown that Notion turns into real blocks when pasted
// (headings, bullets, numbered lists, to-dos, quotes, code with language, tables, dividers, bold / italic / strike / code / links).
// Pure (no DOM, no React) so it runs in Node tests.
//
// What Notion cannot take from pasted Markdown is dropped on purpose instead of showing up as stray text:
//   - text colours, highlights and fonts (the <span data-tc=...> runs) -> plain text
//   - underline (<u>)                                                    -> plain text
//   - link anchors (<!-- ^a1b2 -->)                                      -> removed
//   - pictures embedded in the page (data: URLs are far too large to paste) -> a "[Image: caption]" line, counted in `skippedImages`
//   - heading levels 4-6 (Notion has three)                              -> heading 3
//   - canvas diagrams (```sketchizi-diagram) cannot travel inside pasted text -> a "[Diagram N: name - file.png]" line; the
//     pictures come back in `diagrams` so the caller can hand them over as files to drop into Notion

import { parseInlineNodes, parseMarkdownBlocks, sanitizeUrl } from "./markdownDocModel.js";
import { ANCHOR_LINE_RE } from "../links/anchors.js";
import { diagramFileBase, diagramLabel, hasPicture, isDiagramBlock } from "../links/diagramExport.js";

const CALLOUT_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i;
const escapeText = (s) => String(s).replace(/([\\`*_~[\]])/g, "\\$1");
const escapeCell = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
const INDENT = "    "; // four spaces nests under both "- " and "1. " in every Markdown reader

function codeSpan(text) {
  const run = (String(text).match(/`+/g) || []).reduce((n, t) => Math.max(n, t.length), 0);
  const tick = "`".repeat(run + 1);
  return `${tick}${run ? " " : ""}${text}${run ? " " : ""}${tick}`;
}

function inline(nodes, stats) {
  return (nodes || []).map((n) => {
    if (n.t === "text") return escapeText(n.text);
    if (n.t === "br") return "\n";
    if (n.t === "code") return codeSpan(n.text);
    if (n.t === "strong") return `**${inline(n.children, stats)}**`;
    if (n.t === "em") return `*${inline(n.children, stats)}*`;
    if (n.t === "del") return `~~${inline(n.children, stats)}~~`;
    if (n.t === "u" || n.t === "color") return inline(n.children, stats);
    if (n.t === "link") {
      const href = sanitizeUrl(n.href);
      const label = inline(n.children, stats);
      return href ? `[${label}](${/[\s()]/.test(href) ? `<${href}>` : href})` : label;
    }
    if (n.t === "image") {
      const src = sanitizeUrl(n.src, { image: true });
      if (!src || /^data:/i.test(src)) {
        stats.skippedImages += 1;
        return n.alt ? `[Image: ${escapeText(n.alt)}]` : "[Image]";
      }
      return `![${escapeText(n.alt)}](${/[\s()]/.test(src) ? `<${src}>` : src})`;
    }
    return "";
  }).join("");
}

function blocks(list, stats) {
  const out = [];
  for (const b of list) {
    if (b.type === "heading") {
      out.push(`${"#".repeat(Math.min(3, b.level))} ${inline(parseInlineNodes(b.text), stats)}`.trimEnd());
    } else if (b.type === "paragraph") {
      const text = inline(parseInlineNodes(b.text), stats);
      if (text.trim()) out.push(text);
    } else if (b.type === "quote") {
      const first = b.children[0];
      const callout = first?.type === "paragraph" && first.text.match(CALLOUT_RE);
      const body = callout
        ? `[!${callout[1].toUpperCase()}]\n${blocks([{ ...first, text: first.text.slice(callout[0].length).trim() }, ...b.children.slice(1)], stats).join("\n\n")}`.trimEnd()
        : blocks(b.children, stats).join("\n\n");
      out.push(body.split("\n").map((line) => (line ? `> ${line}` : ">")).join("\n"));
    } else if (b.type === "hr") {
      out.push("---");
    } else if (isDiagramBlock(b)) {
      const picture = stats.pictures?.get(b.code);
      const index = stats.diagrams.length + stats.missingDiagrams + 1;
      const label = diagramLabel(picture, index);
      if (hasPicture(picture)) {
        const fileBase = diagramFileBase(label, index);
        stats.diagrams.push({ label, svg: picture.svg, fileBase });
        out.push(`[Diagram ${index}: ${escapeText(label)} (${fileBase}.png)]`);
      } else {
        stats.missingDiagrams += 1;
        out.push(`[Diagram ${index}: ${escapeText(label)} (picture unavailable)]`);
      }
    } else if (b.type === "code" || b.type === "mermaid") {
      const fence = b.code.includes("```") ? "~~~" : "```";
      out.push(`${fence}${b.lang || ""}\n${b.code}\n${fence}`);
    } else if (b.type === "table") {
      const sep = b.header.map((_, i) => ({ center: ":---:", right: "---:", left: ":---" }[b.align[i]] || "---"));
      const row = (cells) => `| ${cells.join(" | ")} |`;
      const cell = (c) => escapeCell(inline(parseInlineNodes(c), stats));
      out.push([row(b.header.map(cell)), row(sep), ...b.rows.map((r) => row(b.header.map((_, i) => cell(r[i] ?? ""))))].join("\n"));
    } else if (b.type === "list") {
      const counters = [];
      out.push(b.items.map((it) => {
        counters.length = it.depth + 1;
        let marker = "-";
        if (it.ordered) {
          counters[it.depth] = counters[it.depth] === undefined ? (it.depth === 0 ? it.number || 1 : 1) : counters[it.depth] + 1;
          marker = `${counters[it.depth]}.`;
        } else counters[it.depth] = undefined;
        const task = it.checked === null ? "" : it.checked ? "[x] " : "[ ] ";
        const text = inline(parseInlineNodes(it.text), stats).replace(/\n/g, ` `);
        return `${INDENT.repeat(it.depth)}${marker} ${task}${text}`.trimEnd();
      }).join("\n"));
    }
  }
  return out;
}

/**
 * @param {string} source
 * @param {{ pictures?: Map<string, { svg: string, name?: string } | null> }} [options] pictures of the page's diagram embeds, by fence body
 * @returns {{ markdown: string, skippedImages: number, diagrams?: { label: string, svg: string, fileBase: string }[], missingDiagrams?: number }}
 *   `diagrams` / `missingDiagrams` are present only when the page has diagram embeds.
 */
export function markdownToNotion(source, { pictures } = {}) {
  const clean = String(source ?? "").replace(/\r\n?/g, "\n").split("\n").map((line) => (ANCHOR_LINE_RE.test(line) ? "" : line)).join("\n");
  const stats = { skippedImages: 0, diagrams: [], missingDiagrams: 0, pictures };
  const markdown = blocks(parseMarkdownBlocks(clean), stats).join("\n\n");
  const result = { markdown: markdown ? `${markdown}\n` : "", skippedImages: stats.skippedImages };
  if (stats.diagrams.length || stats.missingDiagrams) { result.diagrams = stats.diagrams; result.missingDiagrams = stats.missingDiagrams; }
  return result;
}
