// Portable Markdown export for a canvas. Pure (no DOM / React) so it runs in Node tests.
//
// WHY THIS EXISTS: the old "Copy Markdown" button copied `![name](./name.png)` -- a relative path to a file that was never
// written anywhere (and, with spaces in the name, not even a valid CommonMark destination). Pasted into Notion it was a
// dead reference. Markdown cannot hold an image, only point at one, so portability needs one of:
//   1. self-contained: image embedded as a Base64 data URI (works where the editor supports data URIs),
//   2. a package: `.md` + `assets/*.png` in a ZIP (what Notion's Import > Markdown & CSV understands),
//   3. a hosted URL (needs infrastructure + makes diagrams public -- deliberately NOT done here).
// Because no editor is guaranteed to render (1), every document ALSO carries the diagram's content as text (a Mermaid
// flowchart + component/connection lists), so nothing is lost if the image is dropped.

import { isPaperNote, noteToText, readNote } from "../canvas/note/noteModel.js";

/** Largest Base64 data URI we embed in clipboard / .md text. Bigger images fall back to the text description. */
export const MAX_EMBED_CHARS = 1_500_000;

const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
/** Escape text for a Markdown table cell / list item. */
const mdText = (value) => clean(value).replace(/([\\`*_{}[\]<>|])/g, "\\$1");
/** Alt text: no brackets / newlines so `![alt](...)` always parses. */
export const altText = (value) => clean(value).replace(/[[\]\\]/g, "") || "diagram";
const mermaidLabel = (value) => clean(value).replace(/["\\]/g, "'").replace(/[<>]/g, "") || " ";

/** Filesystem-safe, space-free base name (also valid unescaped inside a Markdown link destination). */
export function safeBaseName(name) {
  const slug = String(name ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^[-.]+|[-.]+$/g, "");
  return slug.slice(0, 80) || "diagram";
}

/**
 * Normalise a scene into { nodes, edges, texts } from either the System Design graph or native Excalidraw elements.
 * Native shapes take their label from bound text; arrows connect via start/end bindings.
 */
export function buildDiagramModel({ graph, elements } = {}) {
  const nodes = [];
  const edges = [];
  const texts = [];
  const seen = new Set();
  const push = (node) => { if (!seen.has(node.id)) { seen.add(node.id); nodes.push(node); } };

  for (const node of graph?.nodes || []) {
    push({ id: node.id, label: clean(node.label) || clean(node.kind) || "Component", kind: clean(node.kind), detail: clean(node.subtitle) });
  }
  for (const edge of graph?.edges || []) {
    edges.push({ from: edge.from, to: edge.to, label: clean(edge.protocol), dashed: edge.lineStyle === "dashed" });
  }

  const live = (elements || []).filter((el) => el && !el.isDeleted && !el.deleted);
  const sdIds = new Set(nodes.map((n) => n.id));
  const sdEdgeIds = new Set((graph?.edges || []).map((e) => e.id));
  const boundText = new Map();
  for (const el of live) if (el.type === "text" && el.containerId) boundText.set(el.containerId, clean(el.text));

  for (const el of live) {
    if (sdIds.has(el.id) || sdEdgeIds.has(el.id)) continue;
    if (["rectangle", "stickynote", "ellipse", "diamond"].includes(el.type)) {
      push({ id: el.id, label: boundText.get(el.id) || "", kind: el.type, detail: "" });
    } else if (isPaperNote(el)) {
      const [label = "", ...detail] = noteToText(readNote(el)).split("\n").map(clean).filter(Boolean);
      push({ id: el.id, label, kind: "Note", detail: detail.join("; ") });
    } else if (el.type === "text" && !el.containerId) {
      const text = clean(el.text);
      if (text) texts.push(text);
    } else if (el.type === "arrow" || el.type === "line") {
      const from = el.startBinding?.elementId;
      const to = el.endBinding?.elementId;
      if (from && to) edges.push({ from, to, label: boundText.get(el.id) || "", dashed: el.strokeStyle === "dashed" });
    }
  }
  // Unlabelled native shapes only matter if something connects to them.
  const connected = new Set(edges.flatMap((e) => [e.from, e.to]));
  const kept = nodes.filter((n) => n.label || connected.has(n.id));
  const keptIds = new Set(kept.map((n) => n.id));
  const edgeSeen = new Set();
  const uniqueEdges = edges.filter((e) => {
    if (!keptIds.has(e.from) || !keptIds.has(e.to)) return false;
    const key = `${e.from}\u0000${e.to}`;
    if (edgeSeen.has(key)) return false;
    edgeSeen.add(key);
    return true;
  });
  return {
    nodes: kept.map((n, i) => ({ ...n, label: n.label || `${n.kind || "Shape"} ${i + 1}` })),
    edges: uniqueEdges,
    texts,
  };
}

/** Mermaid flowchart source (renders natively in Notion, GitHub, Obsidian, GitLab). Empty string when there are no nodes. */
export function toMermaid(model) {
  if (!model?.nodes?.length) return "";
  const alias = new Map(model.nodes.map((n, i) => [n.id, `n${i + 1}`]));
  const lines = ["flowchart LR"];
  for (const n of model.nodes) lines.push(`  ${alias.get(n.id)}["${mermaidLabel(n.label)}"]`);
  for (const e of model.edges) {
    const link = e.dashed ? "-.->" : "-->";
    lines.push(e.label ? `  ${alias.get(e.from)} ${link}|"${mermaidLabel(e.label)}"| ${alias.get(e.to)}` : `  ${alias.get(e.from)} ${link} ${alias.get(e.to)}`);
  }
  return lines.join("\n");
}

/**
 * Build the Markdown document.
 *  - imageRef: a data URI (self-contained) OR a package-relative path like `assets/name.png` (ZIP). Never a bare local path.
 *  - Omitted/empty imageRef => text-only document (still complete).
 */
export function buildDiagramMarkdown({ title, imageRef = "", model } = {}) {
  const name = clean(title) || "Diagram";
  const out = [`# ${mdText(name)}`, ""];
  if (imageRef) {
    // Angle-bracket destination keeps the link valid even if a caller passes a path with spaces.
    const dest = /\s/.test(imageRef) ? `<${imageRef}>` : imageRef;
    out.push(`![${altText(name)}](${dest})`, "");
  }
  const mermaid = toMermaid(model);
  if (mermaid) out.push("```mermaid", mermaid, "```", "");
  if (model?.nodes?.length) {
    out.push("## Components", "");
    for (const n of model.nodes) out.push(`- **${mdText(n.label)}**${n.kind ? ` (${mdText(n.kind)})` : ""}${n.detail ? ` — ${mdText(n.detail)}` : ""}`);
    out.push("");
  }
  if (model?.edges?.length) {
    const label = new Map((model.nodes || []).map((n) => [n.id, n.label]));
    out.push("## Connections", "");
    for (const e of model.edges) out.push(`- ${mdText(label.get(e.from))} → ${mdText(label.get(e.to))}${e.label ? ` (${mdText(e.label)})` : ""}`);
    out.push("");
  }
  if (model?.texts?.length) {
    out.push("## Notes", "");
    for (const t of model.texts) out.push(`- ${mdText(t)}`);
    out.push("");
  }
  return `${out.join("\n").trimEnd()}\n`;
}

/** True if Markdown still points at a local/relative file (used by tests and as a runtime guard). */
export function findLocalImageRefs(markdown) {
  const bad = [];
  const re = /!\[[^\]]*\]\(\s*<?([^)>\s][^)>]*?)>?\s*(?:"[^"]*")?\)/g;
  let m;
  while ((m = re.exec(String(markdown))) !== null) {
    const dest = m[1].trim();
    if (!/^(data:image\/|https?:\/\/)/i.test(dest)) bad.push(dest);
  }
  return bad;
}

/* ------------------------------------------------------------------------------------------ ZIP (store-only) */
// Minimal, dependency-free ZIP writer (method 0 = stored). PNG is already compressed, so deflate would gain nothing.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
  return table;
})();
export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** files: [{ path, data: Uint8Array | string }] -> Uint8Array of a valid ZIP archive. */
export function buildZip(files, date = new Date()) {
  const enc = new TextEncoder();
  const dosTime = ((date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)) & 0xffff;
  const dosDate = ((((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()) & 0xffff);
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const file of files) {
    const name = enc.encode(file.path);
    const data = typeof file.data === "string" ? enc.encode(file.data) : file.data;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); local.setUint16(10, dosTime, true); local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true); local.setUint16(28, 0, true);
    chunks.push(new Uint8Array(local.buffer), name, data);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); entry.setUint16(6, 20, true); entry.setUint16(8, 0x0800, true);
    entry.setUint16(10, 0, true); entry.setUint16(12, dosTime, true); entry.setUint16(14, dosDate, true);
    entry.setUint32(16, crc, true); entry.setUint32(20, data.length, true); entry.setUint32(24, data.length, true);
    entry.setUint16(28, name.length, true); entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const centralSize = central.reduce((n, part) => n + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, part) => n + part.length, 0));
  let pos = 0;
  for (const part of all) { out.set(part, pos); pos += part.length; }
  return out;
}

/** Markdown + assets package. The .md references `assets/<name>.png` -- relative, but the file travels in the same ZIP. */
export function buildMarkdownPackage({ title, baseName, pngBytes, model }) {
  const base = safeBaseName(baseName || title);
  const imageRef = pngBytes?.length ? `assets/${base}.png` : "";
  const markdown = buildDiagramMarkdown({ title, imageRef, model });
  const files = [{ path: `${base}.md`, data: markdown }];
  if (imageRef) files.push({ path: imageRef, data: pngBytes });
  return { markdown, zip: buildZip(files), mdName: `${base}.md`, zipName: `${base}-markdown.zip` };
}
