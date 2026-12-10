import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  continueListOnEnter, documentStats, extractOutline, insertBlock, insertLink, markdownFileName, normalizeMarkdownDoc,
  parseInlineNodes, parseMarkdownBlocks, sanitizeUrl, setHeadingLevel, slugify, toggleLinePrefix, toggleTaskAtLine, withMarkdownText,
  withMarkdownViewMode, wrapSelection,
} from "./markdownDocModel.js";
import { renderMermaid } from "../canvas/markdownBox/mermaidRender.js";
import { tokenizeCode } from "../canvas/codeBlock/codeTokenizer.js";
import { languageForFilename } from "../canvas/codeBlock/codeLanguages.js";
import { getCodeTheme, isItalicToken } from "../canvas/codeBlock/codeSyntaxTheme.js";
import "./markdown-tab.css";

const SAVE_DEBOUNCE_MS = 400;

const Icon = ({ children, size = 16 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const ICONS = {
  bold: <path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z" />,
  italic: <path d="M14 5h-4M14 19h-4M15 5 9 19" />,
  strike: <><path d="M5 12h14" /><path d="M16.5 7.5C16 6 14.3 5 12 5c-2.6 0-4 1.2-4 3 0 1.4 1 2.2 3 2.8M8 16.5C8.6 18 10.2 19 12.3 19c2.5 0 4-1.2 4-3 0-.5-.1-.9-.3-1.2" /></>,
  code: <path d="m9 7-5 5 5 5M15 7l5 5-5 5" />,
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1" />,
  quote: <path d="M6 7h4v4c0 3-1.5 5-4 6M14 7h4v4c0 3-1.5 5-4 6" />,
  ul: <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />,
  ol: <path d="M10 6h10M10 12h10M10 18h10M4 5.5 5 5v3M4 14.5c0-1 2-1 2 0 0 .8-2 1.5-2 2.5h2" />,
  task: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="m8.5 12 2.5 2.5 4.5-5" /></>,
  table: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M3.5 10h17M3.5 15h17M9.5 4.5v15" /></>,
  image: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="m4 18 5-5 4 4 2.5-2.5L20 19" /></>,
  hr: <path d="M4 12h16" />,
  source: <path d="m8 8-4 4 4 4M16 8l4 4-4 4" />,
  split: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M12 4.5v15" /></>,
  preview: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /></>,
  outline: <path d="M4 6h16M8 12h12M12 18h8" />,
  download: <><path d="M12 4v11M8 11l4 4 4-4" /><path d="M5 19h14" /></>,
  copy: <><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M5.5 15.5v-9a2 2 0 0 1 2-2h9" /></>,
  fileCode: <><path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-10z" /><path d="M14 3.5v5h5" /></>,
};

/* ------------------------------------------------------------------ preview rendering */

function Inline({ nodes }) {
  return nodes.map((node, index) => {
    switch (node.t) {
      case "text": return node.text;
      case "br": return <br key={index} />;
      case "code": return <code key={index} className="mdt-inline-code">{node.text}</code>;
      case "strong": return <strong key={index}><Inline nodes={node.children} /></strong>;
      case "em": return <em key={index}><Inline nodes={node.children} /></em>;
      case "del": return <del key={index}><Inline nodes={node.children} /></del>;
      case "link": {
        const href = sanitizeUrl(node.href);
        if (!href) return <span key={index}><Inline nodes={node.children} /></span>;
        const external = /^https?:/i.test(href);
        return <a key={index} href={href} title={node.title || undefined} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}><Inline nodes={node.children} /></a>;
      }
      case "image": {
        const src = sanitizeUrl(node.src, { image: true });
        return src
          ? <img key={index} className="mdt-img" src={src} alt={node.alt} title={node.title || undefined} loading="lazy" referrerPolicy="no-referrer" />
          : <span key={index} className="mdt-img-blocked" title="Only http(s) and embedded images are shown">🖼 {node.alt || "image"}</span>;
      }
      default: return null;
    }
  });
}

const InlineText = ({ text }) => <Inline nodes={useMemo(() => parseInlineNodes(text), [text])} />;

function CodeView({ code, lang, theme }) {
  const [copied, setCopied] = useState(false);
  const palette = getCodeTheme(theme);
  const lines = useMemo(() => tokenizeCode(code, languageForFilename(`x.${lang || "txt"}`)), [code, lang]);
  const copy = () => {
    navigator.clipboard?.writeText(code).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1200); }).catch(() => {});
  };
  return (
    <div className="mdt-code">
      <div className="mdt-code-bar">
        <span>{lang || "text"}</span>
        <button type="button" onClick={copy} aria-label="Copy code">{copied ? "Copied" : "Copy"}</button>
      </div>
      <pre>
        {lines.map((tokens, row) => (
          <span key={row} className="mdt-code-line">
            {tokens.map((token, i) => <span key={i} style={{ color: palette.tokens[token.type] || palette.tokens.plain, fontStyle: isItalicToken(token.type) ? "italic" : undefined }}>{token.text}</span>)}
            {"\n"}
          </span>
        ))}
      </pre>
    </div>
  );
}

function MermaidView({ code, theme }) {
  const [entry, setEntry] = useState(undefined);
  useEffect(() => {
    let alive = true;
    setEntry(undefined);
    renderMermaid(code, theme).then((result) => { if (alive) setEntry(result); });
    return () => { alive = false; };
  }, [code, theme]);
  if (entry) return <div className="mdt-mermaid" dangerouslySetInnerHTML={{ __html: entry.svg }} />;
  return (
    <div className="mdt-mermaid mdt-mermaid-fallback">
      <CodeView code={code} lang="mermaid" theme={theme} />
      <span>{entry === undefined ? "Rendering diagram…" : "Diagram could not be drawn, showing source"}</span>
    </div>
  );
}

function Blocks({ blocks, theme, headingIds, onToggleTask }) {
  return blocks.map((block, index) => {
    const key = `${block.line}-${index}`;
    const common = { "data-line": block.line };
    switch (block.type) {
      case "heading": {
        const Tag = `h${block.level}`;
        return <Tag key={key} id={headingIds.get(block.line)} className="mdt-h" {...common}><InlineText text={block.text} /></Tag>;
      }
      case "paragraph": return <p key={key} {...common}><InlineText text={block.text} /></p>;
      case "quote": return <blockquote key={key} {...common}><Blocks blocks={block.children} theme={theme} headingIds={headingIds} onToggleTask={onToggleTask} /></blockquote>;
      case "hr": return <hr key={key} {...common} />;
      case "code": return <div key={key} {...common}><CodeView code={block.code} lang={block.lang} theme={theme} /></div>;
      case "mermaid": return <div key={key} {...common}><MermaidView code={block.code} theme={theme} /></div>;
      case "table":
        return (
          <div key={key} className="mdt-table-wrap" {...common}>
            <table>
              <thead><tr>{block.header.map((cell, c) => <th key={c} style={{ textAlign: block.align[c] }}><InlineText text={cell} /></th>)}</tr></thead>
              <tbody>{block.rows.map((row, r) => <tr key={r}>{block.header.map((_, c) => <td key={c} style={{ textAlign: block.align[c] }}><InlineText text={row[c] ?? ""} /></td>)}</tr>)}</tbody>
            </table>
          </div>
        );
      case "list": {
        const counters = [];
        return (
          <ul key={key} className="mdt-list" {...common}>
            {block.items.map((item, i) => {
              let marker = null;
              if (item.checked === null) {
                if (item.ordered) {
                  counters[item.depth] = (counters[item.depth] ?? item.number - 1) + 1;
                  counters.length = item.depth + 1;
                  marker = `${counters[item.depth]}.`;
                } else { counters.length = Math.min(counters.length, item.depth); marker = item.depth % 2 ? "◦" : "•"; }
              }
              return (
                <li key={i} data-line={item.line} data-done={item.checked ? "true" : undefined} style={{ marginLeft: item.depth * 22 }}>
                  {item.checked !== null
                    ? <input type="checkbox" checked={item.checked} onChange={() => onToggleTask(item.line)} aria-label={item.checked ? "Mark task not done" : "Mark task done"} />
                    : <span className="mdt-marker" aria-hidden="true">{marker}</span>}
                  <span className="mdt-li-text"><InlineText text={item.text} /></span>
                </li>
              );
            })}
          </ul>
        );
      }
      default: return null;
    }
  });
}

const Preview = memo(function Preview({ text, theme, onToggleTask }) {
  const blocks = useMemo(() => parseMarkdownBlocks(text), [text]);
  const headingIds = useMemo(() => new Map(extractOutline(text).map((h) => [h.line, h.id])), [text]);
  if (!text.trim()) return <p className="mdt-empty">Nothing to preview yet. Start typing Markdown.</p>;
  return <Blocks blocks={blocks} theme={theme} headingIds={headingIds} onToggleTask={onToggleTask} />;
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

const MODES = [
  { id: "source", label: "Source", icon: ICONS.source, key: "1" },
  { id: "split", label: "Split", icon: ICONS.split, key: "2" },
  { id: "preview", label: "Preview", icon: ICONS.preview, key: "3" },
];

const TOOLS = [
  { id: "bold", label: "Bold (Ctrl/Cmd+B)", icon: ICONS.bold },
  { id: "italic", label: "Italic (Ctrl/Cmd+I)", icon: ICONS.italic },
  { id: "strike", label: "Strikethrough", icon: ICONS.strike },
  { id: "code", label: "Inline code", icon: ICONS.code },
  { id: "link", label: "Link (Ctrl/Cmd+K)", icon: ICONS.link },
  "sep",
  { id: "quote", label: "Quote", icon: ICONS.quote },
  { id: "ul", label: "Bulleted list", icon: ICONS.ul },
  { id: "ol", label: "Numbered list", icon: ICONS.ol },
  { id: "task", label: "Task list", icon: ICONS.task },
  "sep",
  { id: "table", label: "Table", icon: ICONS.table },
  { id: "image", label: "Image", icon: ICONS.image },
  { id: "codeblock", label: "Code block", icon: ICONS.fileCode },
  { id: "hr", label: "Divider", icon: ICONS.hr },
];

function MarkdownTab({ doc: docProp, active = true, isDarkTheme = true, storageLabel = "This device", onChange }) {
  const [doc, setDoc] = useState(() => normalizeMarkdownDoc(docProp));
  const [outlineOpen, setOutlineOpen] = useState(true);
  const [headingMenu, setHeadingMenu] = useState(false);
  const [toast, setToast] = useState("");
  const textareaRef = useRef(null);
  const previewRef = useRef(null);
  const docRef = useRef(doc);
  const timerRef = useRef(null);
  const syncingRef = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const theme = isDarkTheme ? "dark" : "light";

  // Push edits up (debounced) so the tab, local storage and cloud session all see them.
  const commit = useCallback((next) => {
    docRef.current = next;
    setDoc(next);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => { timerRef.current = null; onChangeRef.current?.(docRef.current); }, SAVE_DEBOUNCE_MS);
  }, []);
  useEffect(() => () => {
    if (timerRef.current) { window.clearTimeout(timerRef.current); onChangeRef.current?.(docRef.current); }
  }, []);

  const deferredText = useDeferredValue(doc.text);
  const outline = useMemo(() => extractOutline(deferredText), [deferredText]);
  const stats = useMemo(() => documentStats(deferredText), [deferredText]);
  const showSource = doc.viewMode !== "preview";
  const showPreview = doc.viewMode !== "source";

  const flash = useCallback((message) => { setToast(message); window.setTimeout(() => setToast(""), 1600); }, []);

  const applyEdit = useCallback((result) => {
    if (!result) return;
    commit(withMarkdownText(docRef.current, result.value));
    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(result.start, result.end ?? result.start);
    });
  }, [commit]);

  const runTool = useCallback((id) => {
    const el = textareaRef.current;
    if (!el) return;
    if (docRef.current.viewMode === "preview") commit(withMarkdownViewMode(docRef.current, "split"));
    const { value, selectionStart: s, selectionEnd: e } = el;
    switch (id) {
      case "bold": return applyEdit(wrapSelection(value, s, e, "**"));
      case "italic": return applyEdit(wrapSelection(value, s, e, "*"));
      case "strike": return applyEdit(wrapSelection(value, s, e, "~~"));
      case "code": return applyEdit(wrapSelection(value, s, e, "`", "`", "code"));
      case "link": return applyEdit(insertLink(value, s, e));
      case "quote": return applyEdit(toggleLinePrefix(value, s, e, "> "));
      case "ul": return applyEdit(toggleLinePrefix(value, s, e, "- "));
      case "ol": return applyEdit(toggleLinePrefix(value, s, e, "", { numbered: true }));
      case "task": return applyEdit(toggleLinePrefix(value, s, e, "- [ ] "));
      case "hr": return applyEdit(insertBlock(value, s, e, "---\n"));
      case "image": return applyEdit(insertBlock(value, s, e, "![alt text](https://)", [2, 10]));
      case "codeblock": return applyEdit(insertBlock(value, s, e, "```js\ncode\n```\n", [6, 10]));
      case "table": return applyEdit(insertBlock(value, s, e, "| Column A | Column B |\n| --- | --- |\n| Cell | Cell |\n", [2, 10]));
      default: return null;
    }
  }, [applyEdit, commit]);

  const setMode = useCallback((mode) => commit(withMarkdownViewMode(docRef.current, mode)), [commit]);

  const onKeyDown = (event) => {
    const mod = event.ctrlKey || event.metaKey;
    const el = event.currentTarget;
    if (mod && !event.shiftKey && !event.altKey) {
      const k = event.key.toLowerCase();
      if (k === "b") { event.preventDefault(); return runTool("bold"); }
      if (k === "i") { event.preventDefault(); return runTool("italic"); }
      if (k === "k") { event.preventDefault(); return runTool("link"); }
    }
    if (event.key === "Tab" && !mod) {
      event.preventDefault();
      const { value, selectionStart: s, selectionEnd: e } = el;
      const lineStart = value.lastIndexOf("\n", s - 1) + 1;
      const inList = /^\s*([-*+]|\d+[.)])\s/.test(value.slice(lineStart, value.indexOf("\n", s) === -1 ? value.length : value.indexOf("\n", s)));
      if (event.shiftKey || inList) {
        const nl = value.indexOf("\n", e);
        const block = value.slice(lineStart, nl === -1 ? value.length : nl).split("\n");
        const out = block.map((l) => (event.shiftKey ? l.replace(/^( {1,2}|\t)/, "") : `  ${l}`));
        const text = out.join("\n");
        return applyEdit({ value: value.slice(0, lineStart) + text + value.slice(nl === -1 ? value.length : nl), start: lineStart, end: lineStart + text.length });
      }
      return applyEdit({ value: `${value.slice(0, s)}  ${value.slice(e)}`, start: s + 2, end: s + 2 });
    }
    if (event.key === "Enter" && !mod && !event.shiftKey && el.selectionStart === el.selectionEnd) {
      const result = continueListOnEnter(el.value, el.selectionStart);
      if (result) { event.preventDefault(); applyEdit({ value: result.value, start: result.caret, end: result.caret }); }
    }
  };

  // Mode shortcuts work from anywhere in the tab while it is the active surface.
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      const mode = MODES.find((m) => m.key === event.key);
      if (!mode) return;
      event.preventDefault();
      setMode(mode.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, setMode]);

  const toggleTask = useCallback((line) => {
    const next = toggleTaskAtLine(docRef.current.text, line);
    if (next !== docRef.current.text) commit(withMarkdownText(docRef.current, next));
  }, [commit]);

  // Proportional scroll sync in split view; whichever pane the pointer is over drives the other.
  const syncScroll = (from) => (event) => {
    if (doc.viewMode !== "split") return;
    if (syncingRef.current && syncingRef.current !== from) { syncingRef.current = null; return; }
    const src = event.currentTarget;
    const dst = from === "source" ? previewRef.current : textareaRef.current;
    if (!dst) return;
    const ratio = src.scrollTop / Math.max(1, src.scrollHeight - src.clientHeight);
    syncingRef.current = from;
    dst.scrollTop = ratio * (dst.scrollHeight - dst.clientHeight);
    window.requestAnimationFrame(() => { syncingRef.current = null; });
  };

  const jumpToHeading = (item) => {
    if (showPreview && previewRef.current) {
      const target = previewRef.current.querySelector(`[id="${CSS.escape(item.id)}"]`);
      target?.scrollIntoView({ block: "start", behavior: "smooth" });
    }
    if (showSource && textareaRef.current) {
      const el = textareaRef.current;
      const offset = el.value.split("\n").slice(0, item.line).reduce((n, l) => n + l.length + 1, 0);
      el.focus({ preventScroll: true });
      el.setSelectionRange(offset, offset);
      const lh = parseFloat(getComputedStyle(el).lineHeight) || 24;
      el.scrollTop = Math.max(0, item.line * lh - 40);
    }
  };

  const copyText = (label, text) => navigator.clipboard?.writeText(text).then(() => flash(`${label} copied`)).catch(() => flash("Copy failed"));

  const level = Math.min(...(outline.length ? outline.map((h) => h.level) : [1]));

  return (
    <div className={`mdt-root ${isDarkTheme ? "is-dark" : "is-light"}`} data-testid="markdown-tab" aria-label="Markdown editor">
      <div className="mdt-toolbar" role="toolbar" aria-label="Markdown formatting">
        <div className="mdt-group">
          <div className="mdt-menu-wrap">
            <button type="button" className="mdt-btn mdt-btn-text" onClick={() => setHeadingMenu((v) => !v)} aria-haspopup="menu" aria-expanded={headingMenu} title="Heading level">
              <span>Aa</span><Icon size={12}><path d="m6 9 6 6 6-6" /></Icon>
            </button>
            {headingMenu && (
              <div className="mdt-menu" role="menu" onMouseLeave={() => setHeadingMenu(false)}>
                {[1, 2, 3, 4, 5, 6, 0].map((lvl) => (
                  <button key={lvl} type="button" role="menuitem" onClick={() => { setHeadingMenu(false); const el = textareaRef.current; if (el) applyEdit(setHeadingLevel(el.value, el.selectionStart, el.selectionEnd, lvl)); }}>
                    {lvl ? `Heading ${lvl}` : "Paragraph"}
                  </button>
                ))}
              </div>
            )}
          </div>
          {TOOLS.map((tool, i) => tool === "sep"
            ? <span key={`s${i}`} className="mdt-sep" aria-hidden="true" />
            : <button key={tool.id} type="button" className="mdt-btn" title={tool.label} aria-label={tool.label} onMouseDown={(e) => e.preventDefault()} onClick={() => runTool(tool.id)}><Icon>{tool.icon}</Icon></button>)}
        </div>
        <div className="mdt-group">
          <div className="mdt-seg" role="tablist" aria-label="View mode">
            {MODES.map((mode) => (
              <button key={mode.id} type="button" role="tab" aria-selected={doc.viewMode === mode.id} className={doc.viewMode === mode.id ? "is-on" : ""} onClick={() => setMode(mode.id)} title={`${mode.label} (Ctrl/Cmd+${mode.key})`}>
                <Icon size={14}>{mode.icon}</Icon><span>{mode.label}</span>
              </button>
            ))}
          </div>
          <button type="button" className={`mdt-btn ${outlineOpen ? "is-on" : ""}`} onClick={() => setOutlineOpen((v) => !v)} title="Outline" aria-label="Toggle outline" aria-pressed={outlineOpen}><Icon>{ICONS.outline}</Icon></button>
          <button type="button" className="mdt-btn" onClick={() => copyText("Markdown", doc.text)} title="Copy Markdown" aria-label="Copy Markdown"><Icon>{ICONS.copy}</Icon></button>
          <button type="button" className="mdt-btn" onClick={() => downloadText(markdownFileName(doc.title), doc.text, "text/markdown")} title="Download .md" aria-label="Download Markdown file"><Icon>{ICONS.download}</Icon></button>
          <button type="button" className="mdt-btn mdt-btn-text" onClick={() => downloadText(markdownFileName(doc.title).replace(/\.md$/, ".html"), markdownToHtmlDocument(doc.title, doc.text), "text/html")} title="Export as HTML">HTML</button>
        </div>
      </div>

      <div className="mdt-body">
        {outlineOpen && (
          <nav className="mdt-outline" aria-label="Document outline">
            <div className="mdt-outline-title">Outline</div>
            {outline.length === 0
              ? <p className="mdt-outline-empty">Headings you add appear here.</p>
              : outline.map((item) => (
                <button key={item.id} type="button" className="mdt-outline-item" style={{ paddingLeft: 10 + (item.level - level) * 14 }} onClick={() => jumpToHeading(item)} title={item.text}>
                  {item.text || "(empty heading)"}
                </button>
              ))}
          </nav>
        )}
        {showSource && (
          <div className="mdt-pane mdt-source-pane">
            <textarea
              ref={textareaRef}
              className="mdt-source"
              value={doc.text}
              spellCheck
              placeholder="Write Markdown here…"
              aria-label="Markdown source"
              onChange={(event) => commit(withMarkdownText(docRef.current, event.target.value))}
              onKeyDown={onKeyDown}
              onScroll={syncScroll("source")}
            />
          </div>
        )}
        {showPreview && (
          <div className="mdt-pane mdt-preview-pane" ref={previewRef} onScroll={syncScroll("preview")}>
            <article className="mdt-paper" data-testid="markdown-preview">
              <Preview text={deferredText} theme={theme} onToggleTask={toggleTask} />
            </article>
          </div>
        )}
      </div>

      <div className="mdt-status" role="status">
        <span>{stats.words.toLocaleString()} words</span>
        <span>{stats.characters.toLocaleString()} characters</span>
        <span>{stats.lines.toLocaleString()} lines</span>
        {stats.readingMinutes > 0 && <span>{stats.readingMinutes} min read</span>}
        <span className="mdt-status-spacer" />
        {toast && <span className="mdt-toast">{toast}</span>}
        <span>Saved on {storageLabel}</span>
      </div>
    </div>
  );
}

export default memo(MarkdownTab);
