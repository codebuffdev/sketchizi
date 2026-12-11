import { createElement, memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  continueListOnEnter, documentStats, extractOutline, inlineToPlainText, markdownFileName, normalizeMarkdownDoc, parseInlineNodes,
  parseMarkdownBlocks, sanitizeUrl, slugify, withMarkdownText,
} from "./markdownDocModel.js";
import {
  addTableColumn, addTableRow, backspaceAtStart, blocksFromMarkdown, blocksToMarkdown, convertBlock, detectBlockShortcut, detectEnterShortcut,
  detectTaskShortcut, ensureBlocks, indentListItem, insertAfter, isTextBlock, listLabels, makeBlock, mergeNext, mergeRange, outlineFromBlocks,
  pasteBlocks, removeBlock, removeTableColumn, removeTableRow, replaceBlock, splitBlock, updateTableCell,
} from "./markdownBlocksModel.js";
import {
  applyInlineFormat, caretInfo, caretOnEdgeLine, domToMarkdown, inlineToHtml, mdAfterPoint, mdBeforePoint, setCaret, splitMdAtCaret, tryInlineShortcut,
} from "./inlineEditing.js";
import { renderMermaid } from "../canvas/markdownBox/mermaidRender.js";
import "./markdown-tab.css";

const SAVE_DEBOUNCE_MS = 400;
const HISTORY_LIMIT = 200;

const Icon = ({ children, size = 16 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const ICONS = {
  bold: <path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z" />,
  italic: <path d="M14 5h-4M14 19h-4M15 5 9 19" />,
  strike: <><path d="M5 12h14" /><path d="M16.5 7.5C16 6 14.3 5 12 5c-2.6 0-4 1.2-4 3 0 1.4 1 2.2 3 2.8M8 16.5C8.6 18 10.2 19 12.3 19c2.5 0 4-1.2 4-3 0-.5-.1-.9-.3-1.2" /></>,
  code: <path d="m9 7-5 5 5 5M15 7l5 5-5 5" />,
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1" />,
  table: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M3.5 10h17M3.5 15h17M9.5 4.5v15" /></>,
  hr: <path d="M4 12h16" />,
  source: <path d="m8 8-4 4 4 4M16 8l4 4-4 4" />,
  outline: <path d="M4 6h16M8 12h12M12 18h8" />,
  download: <><path d="M12 4v11M8 11l4 4 4-4" /><path d="M5 19h14" /></>,
  copy: <><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M5.5 15.5v-9a2 2 0 0 1 2-2h9" /></>,
  fileCode: <><path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-10z" /><path d="M14 3.5v5h5" /></>,
  undo: <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />,
  redo: <path d="m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3" />,
};

/* ------------------------------------------------------------------ block menu / slash menu */

const BLOCK_TYPES = [
  { id: "text", label: "Text", hint: "Plain paragraph", spec: { type: "paragraph" }, words: "paragraph text plain" },
  { id: "h1", label: "Heading 1", hint: "# ", spec: { type: "heading", level: 1 }, words: "heading title h1" },
  { id: "h2", label: "Heading 2", hint: "## ", spec: { type: "heading", level: 2 }, words: "heading h2 subtitle" },
  { id: "h3", label: "Heading 3", hint: "### ", spec: { type: "heading", level: 3 }, words: "heading h3" },
  { id: "bullet", label: "Bulleted list", hint: "- ", spec: { type: "li", ordered: false, checked: null }, words: "bullet list ul unordered" },
  { id: "number", label: "Numbered list", hint: "1. ", spec: { type: "li", ordered: true, number: 1, checked: null }, words: "number ordered list ol" },
  { id: "todo", label: "To-do list", hint: "[] ", spec: { type: "li", ordered: false, checked: false }, words: "todo task checkbox check" },
  { id: "quote", label: "Quote", hint: "> ", spec: { type: "quote" }, words: "quote blockquote callout" },
];
const SLASH_ITEMS = [
  ...BLOCK_TYPES,
  { id: "code", label: "Code block", hint: "```", spec: { type: "code", lang: "" }, words: "code snippet pre" },
  { id: "mermaid", label: "Diagram", hint: "Mermaid", spec: { type: "code", lang: "mermaid", code: "graph TD\n  A[Start] --> B[Next]" }, words: "diagram mermaid flowchart chart" },
  { id: "table", label: "Table", hint: "Rows & columns", spec: { type: "table" }, words: "table grid" },
  { id: "hr", label: "Divider", hint: "---", spec: { type: "hr" }, words: "divider line hr separator rule" },
  { id: "image", label: "Image", hint: "From a link", spec: null, words: "image picture photo img" },
];
const filterSlash = (query) => {
  const q = String(query || "").trim().toLowerCase();
  return q ? SLASH_ITEMS.filter((item) => item.label.toLowerCase().includes(q) || item.words.includes(q)) : SLASH_ITEMS;
};

/* ------------------------------------------------------------------ small views */

function MermaidView({ code, theme }) {
  const [entry, setEntry] = useState(undefined);
  useEffect(() => {
    let alive = true;
    setEntry(undefined);
    renderMermaid(code, theme).then((result) => { if (alive) setEntry(result); });
    return () => { alive = false; };
  }, [code, theme]);
  if (entry) return <div className="mdt-mermaid" dangerouslySetInnerHTML={{ __html: entry.svg }} />;
  return <div className="mdt-mermaid mdt-mermaid-fallback">{entry === undefined ? "Rendering diagram…" : "Diagram could not be drawn. Check the syntax above."}</div>;
}

/**
 * One editable text run. Content lives in the DOM while you type (so the caret never jumps); React only rewrites
 * the DOM when the stored Markdown differs from what the DOM already says (type change, undo, merge...).
 */
function Editable({ md, tag = "div", className, placeholder, regKey, registry, onMd, onKey, onPaste, onFocus }) {
  const elRef = useRef(null);
  const setRef = useCallback((el) => {
    if (el) { elRef.current = el; registry.set(regKey, el); }
    else { if (registry.get(regKey) === elRef.current) registry.delete(regKey); elRef.current = null; }
  }, [regKey, registry]);

  useLayoutEffect(() => {
    const el = elRef.current;
    if (el && domToMarkdown(el) !== md) el.innerHTML = inlineToHtml(md);
  }, [md]);

  const handleInput = () => {
    const el = elRef.current;
    if (!el) return;
    tryInlineShortcut(el);
    const value = domToMarkdown(el);
    // A browser leaves a stray <br> in an emptied block, which would hide the placeholder.
    if (!value && el.innerHTML && !el.querySelector("img")) el.innerHTML = "";
    onMd(value, el);
  };
  const handlePaste = (event) => {
    if (onPaste) { onPaste(event, elRef.current); return; }
    event.preventDefault();
    const text = event.clipboardData.getData("text/plain").replace(/\s*\n\s*/g, " ");
    if (text) document.execCommand("insertText", false, text);
  };
  const handleClick = (event) => {
    const anchor = event.target.closest?.("a");
    if (anchor && (event.metaKey || event.ctrlKey)) { event.preventDefault(); window.open(anchor.href, "_blank", "noopener,noreferrer"); }
  };

  return createElement(tag, {
    ref: setRef, className, contentEditable: true, suppressContentEditableWarning: true, spellCheck: true, role: "textbox", "aria-multiline": true,
    "data-placeholder": placeholder, onInput: handleInput, onFocus, onClick: handleClick,
    onKeyDown: (event) => onKey?.(event, elRef.current), onPaste: handlePaste,
  });
}

function CodeBlock({ block, ops, registry, theme }) {
  const areaRef = useRef(null);
  const [copied, setCopied] = useState(false);
  const setRef = useCallback((el) => {
    if (el) { areaRef.current = el; registry.set(block.id, el); }
    else { if (registry.get(block.id) === areaRef.current) registry.delete(block.id); areaRef.current = null; }
  }, [block.id, registry]);
  useLayoutEffect(() => {
    const area = areaRef.current;
    if (area) { area.style.height = "auto"; area.style.height = `${area.scrollHeight}px`; }
  }, [block.code]);
  const copy = () => navigator.clipboard?.writeText(block.code).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1200); }).catch(() => {});
  return (
    <div className="mdb mdb-codeblock" data-block-id={block.id}>
      <div className="mdt-code-bar">
        <input className="mdb-lang" value={block.lang} placeholder="language" spellCheck={false} aria-label="Code language" onChange={(e) => ops.setCode(block.id, { lang: e.target.value.trim().toLowerCase() })} onFocus={() => ops.focus(block.id)} />
        <button type="button" onClick={copy} aria-label="Copy code">{copied ? "Copied" : "Copy"}</button>
      </div>
      <textarea
        ref={setRef} className="mdb-code-text" value={block.code} rows={1} spellCheck={false} placeholder="Write code…" aria-label="Code"
        onChange={(e) => ops.setCode(block.id, { code: e.target.value })} onKeyDown={(e) => ops.codeKey(e, block, e.currentTarget)} onFocus={() => ops.focus(block.id)}
      />
      {block.lang === "mermaid" && block.code.trim() && <MermaidView code={block.code} theme={theme} />}
    </div>
  );
}

function TableBlock({ block, ops, registry }) {
  const width = block.header.length;
  const cell = (r, c, md, Tag) => (
    <Tag key={c} style={{ textAlign: block.align[c] }}>
      <Editable
        md={md} className="mdb-edit mdb-cell" regKey={`${block.id}:${r}:${c}`} registry={registry} placeholder={r < 0 ? "Header" : ""}
        onMd={(value) => ops.cell(block.id, r, c, value)} onKey={(e, el) => ops.cellKey(e, block, r, c, el)} onFocus={() => ops.focus(block.id)}
      />
    </Tag>
  );
  return (
    <div className="mdb mdb-table" data-block-id={block.id}>
      <div className="mdt-table-wrap">
        <table>
          <thead><tr>{block.header.map((h, c) => cell(-1, c, h, "th"))}</tr></thead>
          <tbody>{block.rows.map((row, r) => <tr key={r}>{Array.from({ length: width }, (_, c) => cell(r, c, row[c] ?? "", "td"))}</tr>)}</tbody>
        </table>
      </div>
      <div className="mdb-table-tools" role="toolbar" aria-label="Table tools">
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => ops.tableOp(block.id, "addRow")}>+ Row</button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => ops.tableOp(block.id, "addCol")}>+ Column</button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => ops.tableOp(block.id, "delRow")} disabled={block.rows.length < 2}>− Row</button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => ops.tableOp(block.id, "delCol")} disabled={width < 2}>− Column</button>
        <button type="button" className="is-danger" onMouseDown={(e) => e.preventDefault()} onClick={() => ops.tableOp(block.id, "delete")}>Delete table</button>
      </div>
    </div>
  );
}

const BlockView = memo(function BlockView({ block, label, ops, registry, theme }) {
  const text = (extra) => ({
    md: block.md, registry, regKey: block.id,
    onMd: (value, el) => ops.onMd(block.id, value, el), onKey: (e, el) => ops.key(e, block, el),
    onPaste: (e, el) => ops.paste(e, block, el), onFocus: () => ops.focus(block.id), ...extra,
  });
  switch (block.type) {
    case "heading":
      return <div className="mdb" data-block-id={block.id}><Editable {...text({ tag: `h${block.level}`, className: "mdb-edit mdt-h", placeholder: `Heading ${block.level}` })} /></div>;
    case "li":
      return (
        <div className="mdb mdb-li" data-block-id={block.id} data-done={block.checked ? "true" : undefined} style={{ paddingLeft: block.depth * 24 }}>
          {block.checked !== null
            ? <input type="checkbox" checked={block.checked} onChange={() => ops.toggleTask(block.id)} aria-label={block.checked ? "Mark not done" : "Mark done"} />
            : <span className="mdt-marker" aria-hidden="true">{label}</span>}
          <Editable {...text({ className: "mdb-edit mdb-li-text", placeholder: "List item" })} />
        </div>
      );
    case "quote":
      return <div className="mdb mdb-quote" data-block-id={block.id}><Editable {...text({ className: "mdb-edit", placeholder: "Quote" })} /></div>;
    case "hr":
      return (
        <div
          className="mdb mdb-hr" data-block-id={block.id} tabIndex={0} role="separator"
          ref={(el) => { if (el) registry.set(block.id, el); else registry.delete(block.id); }}
          onKeyDown={(e) => ops.hrKey(e, block)} onFocus={() => ops.focus(block.id)}
        ><hr /></div>
      );
    case "code": return <CodeBlock block={block} ops={ops} registry={registry} theme={theme} />;
    case "table": return <TableBlock block={block} ops={ops} registry={registry} />;
    default:
      return <div className="mdb" data-block-id={block.id}><Editable {...text({ className: "mdb-edit mdb-p", placeholder: "Type '/' for commands" })} /></div>;
  }
});

/* ------------------------------------------------------------------ export helpers */

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function inlineHtml(nodes) {
  return nodes.map((n) => {
    if (n.t === "text") return escapeHtml(n.text);
    if (n.t === "br") return "<br>";
    if (n.t === "code") return `<code>${escapeHtml(n.text)}</code>`;
    if (n.t === "strong") return `<strong>${inlineHtml(n.children)}</strong>`;
    if (n.t === "em") return `<em>${inlineHtml(n.children)}</em>`;
    if (n.t === "del") return `<del>${inlineHtml(n.children)}</del>`;
    if (n.t === "link") { const h = sanitizeUrl(n.href); return h ? `<a href="${escapeHtml(h)}">${inlineHtml(n.children)}</a>` : inlineHtml(n.children); }
    if (n.t === "image") { const s = sanitizeUrl(n.src, { image: true }); return s ? `<img src="${escapeHtml(s)}" alt="${escapeHtml(n.alt)}">` : ""; }
    return "";
  }).join("");
}
function blocksHtml(blocks, ids) {
  return blocks.map((b) => {
    if (b.type === "heading") return `<h${b.level} id="${escapeHtml(ids.get(b.line) || slugify(b.text))}">${inlineHtml(parseInlineNodes(b.text))}</h${b.level}>`;
    if (b.type === "paragraph") return `<p>${inlineHtml(parseInlineNodes(b.text))}</p>`;
    if (b.type === "quote") return `<blockquote>${blocksHtml(b.children, ids)}</blockquote>`;
    if (b.type === "hr") return "<hr>";
    if (b.type === "code" || b.type === "mermaid") return `<pre><code${b.lang ? ` class="language-${escapeHtml(b.lang)}"` : ""}>${escapeHtml(b.code)}</code></pre>`;
    if (b.type === "table") return `<table><thead><tr>${b.header.map((c, i) => `<th${b.align[i] ? ` style="text-align:${b.align[i]}"` : ""}>${inlineHtml(parseInlineNodes(c))}</th>`).join("")}</tr></thead><tbody>${b.rows.map((r) => `<tr>${b.header.map((_, i) => `<td${b.align[i] ? ` style="text-align:${b.align[i]}"` : ""}>${inlineHtml(parseInlineNodes(r[i] ?? ""))}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    if (b.type === "list") {
      const tag = b.items[0]?.ordered ? "ol" : "ul";
      return `<${tag}>${b.items.map((it) => `<li style="margin-left:${it.depth * 1.4}em">${it.checked === null ? "" : `<input type="checkbox" disabled${it.checked ? " checked" : ""}> `}${inlineHtml(parseInlineNodes(it.text))}</li>`).join("")}</${tag}>`;
    }
    return "";
  }).join("\n");
}
export function markdownToHtmlDocument(title, text) {
  const ids = new Map(extractOutline(text).map((h) => [h.line, h.id]));
  const body = blocksHtml(parseMarkdownBlocks(text), ids);
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>\n<style>body{max-width:760px;margin:40px auto;padding:0 20px;font:17px/1.7 Georgia,'Times New Roman',serif;color:#1f2328}code,pre{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.9em}pre{background:#f6f8fa;padding:14px 16px;border-radius:8px;overflow:auto}:not(pre)>code{background:#eff1f3;padding:.1em .35em;border-radius:4px}blockquote{margin:1em 0;padding:.1em 1em;border-left:4px solid #d0d7de;color:#57606a}table{border-collapse:collapse}th,td{border:1px solid #d0d7de;padding:6px 12px}img{max-width:100%}h1,h2{border-bottom:1px solid #eaeef2;padding-bottom:.25em}</style></head><body>\n${body}\n</body></html>\n`;
}
function downloadText(filename, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ------------------------------------------------------------------ main component */

const plainOf = (md) => inlineToPlainText(parseInlineNodes(md));

function MarkdownTab({ doc: docProp, active = true, isDarkTheme = true, storageLabel = "This device", onChange }) {
  const [init] = useState(() => {
    const d = normalizeMarkdownDoc(docProp);
    return { d, blocks: blocksFromMarkdown(d.text) };
  });
  const [mode, setMode] = useState(init.d.viewMode);
  const [blocks, setBlocks] = useState(init.blocks);
  const [sourceText, setSourceText] = useState(init.d.text);
  const [outlineOpen, setOutlineOpen] = useState(true);
  const [activeId, setActiveId] = useState(null);
  const [menu, setMenu] = useState(false);
  const [slash, setSlash] = useState(null);
  const [toast, setToast] = useState("");

  const docRef = useRef(init.d);
  const blocksRef = useRef(init.blocks);
  const modeRef = useRef(init.d.viewMode);
  const registry = useRef(new Map()).current;
  const rootRef = useRef(null);
  const timerRef = useRef(null);
  const undoRef = useRef([]);
  const redoRef = useRef([]);
  const lastTypeRef = useRef(0);
  const pendingFocus = useRef(null);
  const activeIdRef = useRef(null);
  const slashRef = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  slashRef.current = slash;
  const theme = isDarkTheme ? "dark" : "light";

  const flushSave = useCallback(() => {
    if (timerRef.current) { window.clearTimeout(timerRef.current); timerRef.current = null; onChangeRef.current?.(docRef.current); }
  }, []);
  const queueSave = useCallback((text) => {
    docRef.current = withMarkdownText(docRef.current, text);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => { timerRef.current = null; onChangeRef.current?.(docRef.current); }, SAVE_DEBOUNCE_MS);
  }, []);
  useEffect(() => flushSave, [flushSave]);

  const flash = useCallback((message) => { setToast(message); window.setTimeout(() => setToast(""), 1600); }, []);

  /** Every change goes through here: history, state, pending caret, debounced save. */
  const apply = useCallback((next, { record = "struct", focus } = {}) => {
    const list = ensureBlocks(next);
    if (record) {
      const typing = record === "type";
      const now = Date.now();
      if (!(typing && lastTypeRef.current && now - lastTypeRef.current < 700)) {
        undoRef.current.push(blocksRef.current);
        if (undoRef.current.length > HISTORY_LIMIT) undoRef.current.shift();
        redoRef.current = [];
      }
      lastTypeRef.current = typing ? now : 0;
    }
    blocksRef.current = list;
    setBlocks(list);
    if (focus) pendingFocus.current = focus;
    queueSave(blocksToMarkdown(list));
  }, [queueSave]);

  useEffect(() => {
    const request = pendingFocus.current;
    if (!request) return;
    pendingFocus.current = null;
    const el = registry.get(request.key);
    if (el) setCaret(el, request.pos);
  });

  const focusKey = useCallback((key, pos) => {
    const el = registry.get(key);
    if (el) setCaret(el, pos); else pendingFocus.current = { key, pos };
  }, [registry]);

  const timeTravel = useCallback((from, to) => {
    const target = from.current.pop();
    if (!target) return;
    to.current.push(blocksRef.current);
    blocksRef.current = target;
    lastTypeRef.current = 0;
    setBlocks(target);
    queueSave(blocksToMarkdown(target));
    const keep = activeIdRef.current;
    if (keep && target.some((b) => b.id === keep)) pendingFocus.current = { key: keep, pos: "end" };
  }, [queueSave]);
  const undo = useCallback(() => timeTravel(undoRef, redoRef), [timeTravel]);
  const redo = useCallback(() => timeTravel(redoRef, undoRef), [timeTravel]);

  const find = (id) => blocksRef.current.find((b) => b.id === id);
  const indexOf = (id) => blocksRef.current.findIndex((b) => b.id === id);
  const run = (res) => { if (res) apply(res.blocks, { focus: res.focus }); };

  /** Turns the block `id` into `spec`, then puts the caret where you would expect to keep typing. */
  const convertTo = (id, spec, { md } = {}) => {
    const next = convertBlock(blocksRef.current, id, md === undefined ? spec : { ...spec, md });
    const i = next.findIndex((b) => b.id === id);
    let key = id;
    let pos = md === undefined ? "end" : "start";
    if (spec.type === "table") { key = `${id}:-1:0`; pos = "start"; }
    else if (spec.type === "hr") { key = next[i + 1]?.id ?? id; pos = "start"; }
    else if (spec.type === "code") pos = "start";
    apply(next, { focus: { key, pos } });
  };

  /** Inserts a table / divider / code block / diagram at the caret (replacing an empty paragraph). */
  const insertSpec = (spec) => {
    const id = activeIdRef.current && find(activeIdRef.current) ? activeIdRef.current : blocksRef.current[blocksRef.current.length - 1].id;
    const b = find(id);
    if (b && b.type === "paragraph" && !b.md) { convertTo(id, spec, { md: "" }); return; }
    const made = makeBlock(spec.type, spec);
    const extra = spec.type === "hr" ? [makeBlock("paragraph")] : [];
    const focusKey = spec.type === "table" ? `${made.id}:-1:0` : spec.type === "hr" ? extra[0].id : made.id;
    apply(insertAfter(blocksRef.current, id, [made, ...extra]), { focus: { key: focusKey, pos: "start" } });
  };

  const chooseSlash = (item) => {
    const open = slashRef.current;
    setSlash(null);
    if (!open) return;
    if (item.id === "image") {
      const url = window.prompt("Image URL", "https://");
      const safe = url && sanitizeUrl(url, { image: true });
      apply(replaceBlock(blocksRef.current, open.id, { md: safe ? `![](${safe})` : "" }), { focus: { key: open.id, pos: "end" } });
      return;
    }
    convertTo(open.id, item.spec, { md: "" });
  };

  /* ---- per-block operations (identity-stable; closures read refs, so they never go stale) ---- */
  const ops = useRef({}).current;
  ops.focus = (id) => { activeIdRef.current = id; setActiveId(id); };

  ops.onMd = (id, md, el) => {
    const cur = find(id);
    if (!cur) return;
    if (cur.type === "paragraph") {
      const shortcut = detectBlockShortcut(el.textContent);
      if (shortcut) { setSlash(null); convertTo(id, shortcut, { md: "" }); return; }
      const m = md.match(/^\/([\w ]{0,14})$/);
      if (m) {
        const r = el.getBoundingClientRect();
        setSlash((s) => ({ id, query: m[1], x: r.left, y: r.bottom + 4, index: s && s.id === id && s.query === m[1] ? s.index : 0 }));
      } else if (slashRef.current?.id === id) setSlash(null);
    } else if (cur.type === "li" && cur.checked === null) {
      const task = detectTaskShortcut(el.textContent);
      if (task !== null) { apply(replaceBlock(blocksRef.current, id, { checked: task, md: "" }), { focus: { key: id, pos: "start" } }); return; }
    }
    if (md !== cur.md) apply(replaceBlock(blocksRef.current, id, { md }), { record: "type" });
  };

  const sibling = (id, dir) => {
    const list = blocksRef.current;
    const t = list[list.findIndex((b) => b.id === id) + dir];
    if (!t) return;
    const key = t.type === "table" ? `${t.id}:${dir > 0 ? -1 : t.rows.length - 1}:0` : t.id;
    focusKey(key, dir > 0 ? "start" : "end");
  };

  ops.backspace = (block) => {
    const i = indexOf(block.id);
    const prev = blocksRef.current[i - 1];
    const prevEl = prev && registry.get(prev.id);
    const res = backspaceAtStart(blocksRef.current, block.id);
    if (!res) return;
    if (res.join && prevEl) res.focus = { key: res.join, pos: prevEl.textContent.length };
    run(res);
  };

  ops.key = (e, block, el) => {
    const open = slashRef.current;
    if (open && open.id === block.id) {
      const items = filterSlash(open.query);
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && items.length) {
        e.preventDefault();
        const d = e.key === "ArrowDown" ? 1 : -1;
        setSlash((s) => s && { ...s, index: (s.index + d + items.length) % items.length });
        return;
      }
      if (e.key === "Enter" && items.length) { e.preventDefault(); chooseSlash(items[Math.min(open.index, items.length - 1)]); return; }
      if (e.key === "Escape") { e.preventDefault(); setSlash(null); return; }
    }
    if (e.nativeEvent.isComposing) return;
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
    const info = caretInfo(el);
    if (e.key === "Enter" && e.shiftKey && plain === true && (block.type === "paragraph" || block.type === "quote")) {
      e.preventDefault();
      document.execCommand("insertLineBreak");
      return;
    }
    if (e.key === "Enter" && plain) {
      e.preventDefault();
      if (block.type === "paragraph") {
        const shortcut = detectEnterShortcut(el.textContent);
        if (shortcut) { convertTo(block.id, shortcut, { md: "" }); return; }
      }
      const { before, after } = splitMdAtCaret(el);
      run(splitBlock(blocksRef.current, block.id, before, after));
      return;
    }
    if (e.key === "Backspace" && plain && info?.collapsed && info.atStart) { e.preventDefault(); ops.backspace(block); return; }
    if (e.key === "Delete" && plain && info?.collapsed && info.atEnd) {
      e.preventDefault();
      const res = mergeNext(blocksRef.current, block.id);
      if (res) { res.focus = { key: block.id, pos: el.textContent.length }; run(res); }
      return;
    }
    if (e.key === "Tab" && block.type === "li") {
      e.preventDefault();
      apply(indentListItem(blocksRef.current, block.id, e.shiftKey ? -1 : 1), { focus: { key: block.id, pos: info?.atStart ? "start" : "end" } });
      return;
    }
    if (!plain || e.shiftKey) return;
    if (e.key === "ArrowUp" && info?.collapsed && caretOnEdgeLine(el, -1)) { e.preventDefault(); sibling(block.id, -1); }
    else if (e.key === "ArrowDown" && info?.collapsed && caretOnEdgeLine(el, 1)) { e.preventDefault(); sibling(block.id, 1); }
    else if (e.key === "ArrowLeft" && info?.collapsed && info.atStart) { e.preventDefault(); sibling(block.id, -1); }
    else if (e.key === "ArrowRight" && info?.collapsed && info.atEnd) { e.preventDefault(); sibling(block.id, 1); }
  };

  ops.paste = (e, block, el) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n");
    if (!text) return;
    const parsed = blocksFromMarkdown(text);
    const simple = !text.includes("\n") && parsed.length === 1 && parsed[0].type === "paragraph";
    if (simple) { document.execCommand("insertText", false, text); return; }
    const { before, after } = splitMdAtCaret(el);
    run(pasteBlocks(blocksRef.current, block.id, before, after, text));
  };

  ops.toggleTask = (id) => {
    const b = find(id);
    if (b) apply(replaceBlock(blocksRef.current, id, { checked: !b.checked }));
  };
  ops.setCode = (id, patch) => apply(replaceBlock(blocksRef.current, id, patch), { record: "type" });

  ops.codeKey = (e, block, area) => {
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
    if (e.key === "Tab" && !e.shiftKey) {
      e.preventDefault();
      area.setRangeText("  ", area.selectionStart, area.selectionEnd, "end");
      ops.setCode(block.id, { code: area.value });
    } else if (e.key === "Backspace" && !area.value && plain) {
      e.preventDefault();
      convertTo(block.id, { type: "paragraph" }, { md: "" });
    } else if (e.key === "ArrowUp" && plain && area.selectionStart === 0 && area.selectionEnd === 0) { e.preventDefault(); sibling(block.id, -1); }
    else if (e.key === "ArrowDown" && plain && area.selectionStart === area.value.length) { e.preventDefault(); sibling(block.id, 1); }
    else if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) { e.preventDefault(); sibling(block.id, 1); }
  };

  ops.hrKey = (e, block) => {
    if (e.key === "Backspace" || e.key === "Delete") {
      e.preventDefault();
      const prev = blocksRef.current[indexOf(block.id) - 1];
      apply(removeBlock(blocksRef.current, block.id), { focus: { key: prev?.id ?? blocksRef.current[0].id, pos: "end" } });
    } else if (e.key === "Enter") {
      e.preventDefault();
      const fresh = makeBlock("paragraph");
      apply(insertAfter(blocksRef.current, block.id, [fresh]), { focus: { key: fresh.id, pos: "start" } });
    } else if (e.key === "ArrowUp") { e.preventDefault(); sibling(block.id, -1); }
    else if (e.key === "ArrowDown") { e.preventDefault(); sibling(block.id, 1); }
  };

  ops.cell = (id, r, c, md) => apply(updateTableCell(blocksRef.current, id, r, c, md), { record: "type" });
  ops.cellKey = (e, block, r, c, el) => {
    if (e.nativeEvent.isComposing) return;
    const width = block.header.length;
    const last = block.rows.length - 1;
    const go = (row, col) => focusKey(`${block.id}:${row}:${col}`, "end");
    const addRowThen = (col) => apply(addTableRow(blocksRef.current, block.id), { focus: { key: `${block.id}:${last + 1}:${col}`, pos: "start" } });
    if (e.key === "Tab") {
      e.preventDefault();
      if (e.shiftKey) { if (c > 0) go(r, c - 1); else if (r > -1) go(r - 1, width - 1); else sibling(block.id, -1); }
      else if (c < width - 1) go(r, c + 1);
      else if (r < last) go(r + 1, 0);
      else addRowThen(0);
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (r < last) go(r + 1, c); else addRowThen(c);
    } else if (e.key === "ArrowUp" && !e.shiftKey && caretOnEdgeLine(el, -1)) {
      e.preventDefault();
      if (r > -1) go(r - 1, c); else sibling(block.id, -1);
    } else if (e.key === "ArrowDown" && !e.shiftKey && caretOnEdgeLine(el, 1)) {
      e.preventDefault();
      if (r < last) go(r + 1, c); else sibling(block.id, 1);
    }
  };
  ops.tableOp = (id, op) => {
    const b = find(id);
    if (!b) return;
    const list = blocksRef.current;
    if (op === "addRow") apply(addTableRow(list, id), { focus: { key: `${id}:${b.rows.length}:0`, pos: "start" } });
    else if (op === "addCol") apply(addTableColumn(list, id), { focus: { key: `${id}:-1:${b.header.length}`, pos: "start" } });
    else if (op === "delRow") apply(removeTableRow(list, id, b.rows.length - 1));
    else if (op === "delCol") apply(removeTableColumn(list, id, b.header.length - 1));
    else if (op === "delete") {
      const prev = list[list.findIndex((x) => x.id === id) - 1];
      apply(removeBlock(list, id), { focus: { key: prev?.id ?? list[0].id, pos: "end" } });
    }
  };

  /* ---- selection that spans several blocks ---- */
  const crossSelection = () => {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed || !rootRef.current) return null;
    const range = sel.getRangeAt(0);
    const owner = (n) => (n.nodeType === 1 ? n : n.parentElement)?.closest("[data-block-id]");
    const a = owner(range.startContainer);
    const b = owner(range.endContainer);
    if (!a || !b || a === b || !rootRef.current.contains(a) || !rootRef.current.contains(b)) return null;
    return { a: a.dataset.blockId, b: b.dataset.blockId, range };
  };
  const deleteAcross = () => {
    const sel = crossSelection();
    if (!sel) return false;
    const startEl = registry.get(sel.a);
    const endEl = registry.get(sel.b);
    if (!startEl || !endEl || startEl.getAttribute("contenteditable") !== "true" || endEl.getAttribute("contenteditable") !== "true") return true;
    const head = mdBeforePoint(startEl, sel.range.startContainer, sel.range.startOffset);
    const tail = mdAfterPoint(endEl, sel.range.endContainer, sel.range.endOffset);
    const res = mergeRange(blocksRef.current, sel.a, sel.b, head.md, tail);
    if (res) apply(res.blocks, { focus: { key: sel.a, pos: head.length } });
    return true;
  };

  /* ---- formatting (toolbar + shortcuts) ---- */
  const currentEditable = () => {
    const sel = window.getSelection();
    const node = sel?.anchorNode;
    const el = node && (node.nodeType === 1 ? node : node.parentElement)?.closest('[contenteditable="true"]');
    return el && rootRef.current?.contains(el) ? el : null;
  };
  const format = (kind) => {
    let el = currentEditable();
    if (!el && activeIdRef.current) { const target = registry.get(activeIdRef.current); if (target?.getAttribute?.("contenteditable") === "true") { setCaret(target, "end"); el = target; } }
    if (el) applyInlineFormat(kind, el, () => window.prompt("Link URL", "https://"));
  };
  const convertActive = (spec) => {
    setMenu(false);
    const id = activeIdRef.current;
    const b = id && find(id);
    if (!b || !isTextBlock(b)) return;
    if (spec.type === "heading" && b.type === "heading" && b.level === spec.level) { convertTo(id, { type: "paragraph" }); return; }
    convertTo(id, spec);
  };

  const onRootKeyDownCapture = (e) => {
    if (e.target.tagName === "INPUT") return;
    const mod = e.metaKey || e.ctrlKey;
    const inTextarea = e.target.tagName === "TEXTAREA";
    if (mod && !e.altKey && !inTextarea) {
      const k = e.key.toLowerCase();
      if (k === "z") { e.preventDefault(); e.stopPropagation(); if (e.shiftKey) redo(); else undo(); return; }
      if (k === "y") { e.preventDefault(); e.stopPropagation(); redo(); return; }
      if (k === "b" && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); format("bold"); return; }
      if (k === "i" && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); format("italic"); return; }
      if (k === "k" && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); format("link"); return; }
      if (k === "x" && e.shiftKey) { e.preventDefault(); e.stopPropagation(); format("strike"); return; }
      if (k === "e" && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); format("code"); return; }
    }
    if (!crossSelection()) return;
    if (e.key === "Backspace" || e.key === "Delete" || (!mod && (e.key === "Enter" || e.key.length === 1))) {
      e.preventDefault();
      e.stopPropagation();
      deleteAcross();
    }
  };
  const onRootCut = (e) => {
    if (!crossSelection()) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", window.getSelection().toString());
    deleteAcross();
  };

  /* ---- source toggle ---- */
  const toggleSource = useCallback(() => {
    flushSave();
    if (modeRef.current === "edit") {
      const text = blocksToMarkdown(blocksRef.current);
      docRef.current = { ...withMarkdownText(docRef.current, text), viewMode: "source" };
      setSourceText(text);
      modeRef.current = "source";
      setMode("source");
    } else {
      const next = blocksFromMarkdown(sourceText);
      docRef.current = { ...withMarkdownText(docRef.current, sourceText), viewMode: "edit" };
      blocksRef.current = next;
      undoRef.current = [];
      redoRef.current = [];
      setBlocks(next);
      modeRef.current = "edit";
      setMode("edit");
    }
    setSlash(null);
    onChangeRef.current?.(docRef.current);
  }, [flushSave, sourceText]);

  useEffect(() => {
    if (!active) return undefined;
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key === "/") { event.preventDefault(); toggleSource(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, toggleSource]);

  const onSourceKeyDown = (event) => {
    const el = event.currentTarget;
    if (event.key === "Tab") {
      event.preventDefault();
      el.setRangeText("  ", el.selectionStart, el.selectionEnd, "end");
      setSourceText(el.value);
      queueSave(el.value);
    } else if (event.key === "Enter" && !event.shiftKey && !event.metaKey && !event.ctrlKey && el.selectionStart === el.selectionEnd) {
      const result = continueListOnEnter(el.value, el.selectionStart);
      if (result) {
        event.preventDefault();
        el.value = result.value;
        el.setSelectionRange(result.caret, result.caret);
        setSourceText(result.value);
        queueSave(result.value);
      }
    }
  };

  /* ---- derived ---- */
  const deferredBlocks = useDeferredValue(blocks);
  const labels = useMemo(() => listLabels(blocks), [blocks]);
  const outline = useMemo(() => outlineFromBlocks(deferredBlocks, plainOf), [deferredBlocks]);
  const currentText = mode === "source" ? sourceText : null;
  const deferredText = useMemo(() => currentText ?? blocksToMarkdown(deferredBlocks), [currentText, deferredBlocks]);
  const stats = useMemo(() => documentStats(deferredText), [deferredText]);
  const minLevel = outline.length ? Math.min(...outline.map((h) => h.level)) : 1;
  const activeBlock = blocks.find((b) => b.id === activeId);
  const activeLabel = activeBlock ? (BLOCK_TYPES.find((t) => {
    const s = t.spec;
    return s.type === activeBlock.type && (s.type !== "heading" || s.level === activeBlock.level)
      && (s.type !== "li" || (s.ordered === activeBlock.ordered && (s.checked === null) === (activeBlock.checked === null)));
  })?.label ?? (activeBlock.type === "code" ? "Code" : activeBlock.type === "table" ? "Table" : "Text")) : "Text";
  const copyText = (what, text) => navigator.clipboard?.writeText(text).then(() => flash(`${what} copied`)).catch(() => flash("Copy failed"));
  const fullText = () => (modeRef.current === "source" ? sourceText : blocksToMarkdown(blocksRef.current));
  const items = slash ? filterSlash(slash.query) : [];

  const jumpTo = (id) => registry.get(id)?.scrollIntoView({ block: "start", behavior: "smooth" });
  const focusEnd = () => {
    const list = blocksRef.current;
    const last = list[list.length - 1];
    if (isTextBlock(last) && !last.md && last.type === "paragraph") { focusKey(last.id, "end"); return; }
    const fresh = makeBlock("paragraph");
    apply(insertAfter(list, last.id, [fresh]), { focus: { key: fresh.id, pos: "start" } });
  };

  const tools = [
    { id: "bold", label: "Bold (Ctrl/Cmd+B)", icon: ICONS.bold },
    { id: "italic", label: "Italic (Ctrl/Cmd+I)", icon: ICONS.italic },
    { id: "strike", label: "Strikethrough (Ctrl/Cmd+Shift+X)", icon: ICONS.strike },
    { id: "code", label: "Inline code (Ctrl/Cmd+E)", icon: ICONS.code },
    { id: "link", label: "Link (Ctrl/Cmd+K)", icon: ICONS.link },
  ];
  const keepSelection = (e) => e.preventDefault();

  return (
    <div className={`mdt-root ${isDarkTheme ? "is-dark" : "is-light"}`} data-testid="markdown-tab" aria-label="Markdown page">
      <div className="mdt-toolbar" role="toolbar" aria-label="Markdown formatting">
        <div className="mdt-group">
          {mode === "edit" && (
            <>
              <div className="mdt-menu-wrap">
                <button type="button" className="mdt-btn mdt-btn-text" onMouseDown={keepSelection} onClick={() => setMenu((v) => !v)} aria-haspopup="menu" aria-expanded={menu} title="Turn into…">
                  <span>{activeLabel}</span><Icon size={12}><path d="m6 9 6 6 6-6" /></Icon>
                </button>
                {menu && (
                  <div className="mdt-menu" role="menu" onMouseLeave={() => setMenu(false)}>
                    {BLOCK_TYPES.map((t) => (
                      <button key={t.id} type="button" role="menuitem" onMouseDown={keepSelection} onClick={() => convertActive(t.spec)}>
                        <span>{t.label}</span><kbd>{t.hint}</kbd>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <span className="mdt-sep" aria-hidden="true" />
              {tools.map((tool) => (
                <button key={tool.id} type="button" className="mdt-btn" title={tool.label} aria-label={tool.label} onMouseDown={keepSelection} onClick={() => format(tool.id)}><Icon>{tool.icon}</Icon></button>
              ))}
              <span className="mdt-sep" aria-hidden="true" />
              <button type="button" className="mdt-btn" title="Insert table" aria-label="Insert table" onMouseDown={keepSelection} onClick={() => insertSpec({ type: "table" })}><Icon>{ICONS.table}</Icon></button>
              <button type="button" className="mdt-btn" title="Insert code block" aria-label="Insert code block" onMouseDown={keepSelection} onClick={() => insertSpec({ type: "code", lang: "" })}><Icon>{ICONS.fileCode}</Icon></button>
              <button type="button" className="mdt-btn" title="Insert divider" aria-label="Insert divider" onMouseDown={keepSelection} onClick={() => insertSpec({ type: "hr" })}><Icon>{ICONS.hr}</Icon></button>
              <span className="mdt-sep" aria-hidden="true" />
              <button type="button" className="mdt-btn" title="Undo (Ctrl/Cmd+Z)" aria-label="Undo" onMouseDown={keepSelection} onClick={undo}><Icon>{ICONS.undo}</Icon></button>
              <button type="button" className="mdt-btn" title="Redo (Ctrl/Cmd+Shift+Z)" aria-label="Redo" onMouseDown={keepSelection} onClick={redo}><Icon>{ICONS.redo}</Icon></button>
            </>
          )}
          {mode === "source" && <span className="mdt-hint">Editing raw Markdown</span>}
        </div>
        <div className="mdt-group">
          <button type="button" className={`mdt-btn mdt-btn-text ${mode === "source" ? "is-on" : ""}`} onClick={toggleSource} aria-pressed={mode === "source"} title="Show Markdown source (Ctrl/Cmd+/)">
            <Icon size={14}>{ICONS.source}</Icon><span>Source</span>
          </button>
          <button type="button" className={`mdt-btn ${outlineOpen ? "is-on" : ""}`} onClick={() => setOutlineOpen((v) => !v)} title="Outline" aria-label="Toggle outline" aria-pressed={outlineOpen}><Icon>{ICONS.outline}</Icon></button>
          <button type="button" className="mdt-btn" onClick={() => copyText("Markdown", fullText())} title="Copy Markdown" aria-label="Copy Markdown"><Icon>{ICONS.copy}</Icon></button>
          <button type="button" className="mdt-btn" onClick={() => downloadText(markdownFileName(docRef.current.title), fullText(), "text/markdown")} title="Download .md" aria-label="Download Markdown file"><Icon>{ICONS.download}</Icon></button>
          <button type="button" className="mdt-btn mdt-btn-text" onClick={() => downloadText(markdownFileName(docRef.current.title).replace(/\.md$/, ".html"), markdownToHtmlDocument(docRef.current.title, fullText()), "text/html")} title="Export as HTML">HTML</button>
        </div>
      </div>

      <div className="mdt-body">
        {outlineOpen && (
          <nav className="mdt-outline" aria-label="Document outline">
            <div className="mdt-outline-title">Outline</div>
            {outline.length === 0
              ? <p className="mdt-outline-empty">Headings you add appear here.</p>
              : outline.map((item) => (
                <button key={item.id} type="button" className="mdt-outline-item" style={{ paddingLeft: 10 + (item.level - minLevel) * 14 }} onClick={() => mode === "edit" && jumpTo(item.id)} title={item.text}>
                  {item.text || "(empty heading)"}
                </button>
              ))}
          </nav>
        )}
        {mode === "edit" ? (
          <div className="mdt-editor">
            <article ref={rootRef} className="mdt-paper mdt-doc" data-testid="markdown-editor" onKeyDownCapture={onRootKeyDownCapture} onCut={onRootCut}>
              {blocks.map((block) => (
                <BlockView key={`${block.id}:${block.type}${block.level || ""}`} block={block} label={labels.get(block.id)} ops={ops} registry={registry} theme={theme} />
              ))}
              <div className="mdt-tail" onMouseDown={(e) => { e.preventDefault(); focusEnd(); }} aria-hidden="true" />
            </article>
          </div>
        ) : (
          <div className="mdt-pane mdt-source-pane">
            <textarea
              className="mdt-source" value={sourceText} spellCheck aria-label="Markdown source" placeholder="Write Markdown here…"
              onChange={(e) => { setSourceText(e.target.value); queueSave(e.target.value); }} onKeyDown={onSourceKeyDown}
            />
          </div>
        )}
      </div>

      {slash && items.length > 0 && (
        <div className="mdt-slash" role="listbox" aria-label="Insert block" style={{ left: Math.max(8, Math.min(slash.x, window.innerWidth - 268)), top: Math.min(slash.y, window.innerHeight - 320) }}>
          {items.map((item, i) => (
            <button key={item.id} type="button" role="option" aria-selected={i === slash.index} className={i === slash.index ? "is-on" : ""} onMouseDown={(e) => { e.preventDefault(); chooseSlash(item); }} onMouseEnter={() => setSlash((s) => s && { ...s, index: i })}>
              <span>{item.label}</span><kbd>{item.hint}</kbd>
            </button>
          ))}
        </div>
      )}

      <div className="mdt-status" role="status">
        <span>{stats.words.toLocaleString()} words</span>
        <span>{stats.characters.toLocaleString()} characters</span>
        {stats.readingMinutes > 0 && <span>{stats.readingMinutes} min read</span>}
        <span className="mdt-status-spacer" />
        {toast && <span className="mdt-toast">{toast}</span>}
        <span>Saved on {storageLabel}</span>
      </div>
    </div>
  );
}

export default memo(MarkdownTab);
