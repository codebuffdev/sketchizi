import { createElement, memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EXPORT_EVENT } from "../navigation/exportStudioShortcut.js";
import { useFlushOnLeave } from "../../hooks/useFlushOnLeave.js";
import {
  STARTER_MARKDOWN, MARKDOWN_COLORS, MARKDOWN_FONTS, colorValue, fontCss, isFontId, continueListOnEnter, extractOutline, inlineToPlainText, markdownFileName, normalizeMarkdownDoc,
  parseInlineNodes, parseMarkdownBlocks, sanitizeUrl, slugify, withMarkdownText,
} from "./markdownDocModel.js";
import {
  CALLOUT_KINDS, insertTableAt, moveBlock, moveBlockTo, tableFromRows, tableFromTsv,
  addTableColumn, addTableRow, backspaceAtStart, ensureBlockAnchor, blocksFromMarkdown, blocksToMarkdown, closeTickBlock, colorAllBlocks, convertBlock, detectBlockShortcut, duplicateBlock,
  detectEnterShortcut, detectShortcutInFront, detectTaskShortcut, ensureBlocks, indentListItem, insertAfter, isTextBlock, listLabels, makeBlock, mergeNext,
  outlineFromBlocks, pasteBlocks, withTypingFont, fontAboveBlock, outlineGuides, removeBlock, removeBlockRange, removeTableColumn, removeTableRow, replaceBlock, splitBlock, updateTableCell,
} from "./markdownBlocksModel.js";
import {
  applyInlineColor, applyInlineFormat, applyTypingFont, caretInfo, caretOffset, caretOnEdgeLine, domToMarkdown, inlineToHtml, mdAfterPoint, mdBeforePoint, setCaret, splitMdAtCaret,
  tryInlineShortcut, typedText,
} from "./inlineEditing.js";
import ImageLightbox from "./ImageLightbox.jsx";
import { closeBracket, cleanFileName, enterWithIndent, indentLines, languageForFileName, selectLineThenBlock } from "./codeEditing.js";
import { loadLastColor, saveLastColor } from "./lastColor.js";
import { IMAGE_ACCEPT, fileToImage, isImageFile } from "./imageFiles.js";
import { IMAGE_WIDTH_PRESETS, MIN_IMAGE_WIDTH, collapseDataImages, expandDataImages, imageWidthFromTitle } from "./markdownImages.js";
import { renderMermaid } from "../canvas/markdownBox/mermaidRender.js";
import { getCodeTheme, isItalicToken } from "../canvas/codeBlock/codeSyntaxTheme.js";
import { HIGHLIGHT_CHAR_LIMIT, codeLanguageFor, highlightLines, isLanguageName } from "./codeHighlight.js";
import { clearMatches, paintMatches, textRangesIn } from "./findDom.js";
import { wrapIndex } from "./findReplace.js";
import CustomColor from "./CustomColor.jsx";
import CodeLangIcon from "./CodeLangIcon.jsx";
import MarkdownMinimap from "./MarkdownMinimap.jsx";
import { fitPopover } from "./popoverFit.js";
import { detectPastedCode, fenceCode, inlineCodeHtml } from "./pasteCode.js";
import OutlineDivider from "./OutlineDivider.jsx";
import NotebookDock from "./NotebookDock.jsx";
import { Icon, ICONS } from "./markdownIcons.jsx";
import { useNarrowPage } from "./narrowPage.js";
import { MD_FONT_DEFAULT, MD_FONT_MAX, MD_FONT_MIN, MD_FONT_PRESETS, clampFontSize, headingSizes, loadFontSize, saveFontSize } from "./fontSize.js";
import { applyInlineLink } from "./inlineEditing.js";
import { markdownToNotion, markdownToNotionHtml } from "./notionExport.js";
import NotionPublishDialog, { takePendingPublish } from "../notion/NotionPublishDialog.jsx";
import { NOTION_PUBLISH_EVENT } from "../notion/NotionTabButton.jsx";
import { takeNotionOAuthResult } from "../notion/NotionIntegrationSettings.jsx";
import DiagramView from "../links/DiagramView.jsx";
import { collectDiagramCodes, diagramHtml, hasPicture, isDiagramBlock } from "../links/diagramExport.js";
import { resolveDiagramPictures, svgToPngDataUri } from "../links/diagramPicture.js";
import { STATIC_ADDRESS, buildEmbedCode, parseEmbedCaption, parseEmbedCode, parseEmbedFrom, parseEmbedTheme, withEmbedCaption, withEmbedFrom, withEmbedTheme } from "../links/embedPayload.js";
import { ensureAnchor, listLinkTargets } from "../links/anchors.js";
import { flashElement, getLinkHost, registerMarkdownEditor, scrollWithin, takePendingReveal } from "../links/linkBridge.js";
import DrawingBlock, { isDrawingCode } from "../page-drawing/DrawingBlock.jsx";
import { drawingsAsImages, freeSpot, spotAddress } from "../page-drawing/drawingSpots.js";
import { closeOnEscape } from "../hud/popoverEscape.js";
import { inertAttr } from "../../utils/inertAttribute.js";
import { useOwnSpelling } from "../writing/writingSettings.js";
import "./markdown-tab.css";

const SAVE_DEBOUNCE_MS = 400;
const HISTORY_LIMIT = 200;

/* ------------------------------------------------------------------ block menu / slash menu */


// True when a block is already the list kind `spec` describes (bulleted, numbered or to-do).
const isSameList = (block, spec) => Boolean(block) && spec.type === "li" && block.type === "li"
  && Boolean(spec.ordered) === Boolean(block.ordered) && (spec.checked === null) === (block.checked === null || block.checked === undefined);

const BLOCK_TYPES = [
  { id: "text", label: "Text", hint: "Plain paragraph", spec: { type: "paragraph" }, words: "paragraph text plain" },
  { id: "h1", label: "Heading 1", hint: "# ", spec: { type: "heading", level: 1 }, words: "heading title h1" },
  { id: "h2", label: "Heading 2", hint: "## ", spec: { type: "heading", level: 2 }, words: "heading h2 subtitle" },
  { id: "h3", label: "Heading 3", hint: "### ", spec: { type: "heading", level: 3 }, words: "heading h3" },
  { id: "bullet", label: "Bulleted list", hint: "- ", spec: { type: "li", ordered: false, checked: null }, words: "bullet list ul unordered" },
  { id: "number", label: "Numbered list", hint: "1. ", spec: { type: "li", ordered: true, number: 1, checked: null }, words: "number ordered list ol" },
  { id: "todo", label: "To-do list", hint: "[] ", spec: { type: "li", ordered: false, checked: false }, words: "todo task checkbox check" },
  { id: "quote", label: "Quote", hint: "> ", spec: { type: "quote" }, words: "quote blockquote" },
  { id: "callout", label: "Callout", hint: "> [!NOTE]", spec: { type: "quote", callout: "note" }, words: "callout note alert admonition info" },
];
const CALLOUT_META = Object.freeze({
  note: { label: "Note", icon: "ℹ" }, tip: { label: "Tip", icon: "✦" }, important: { label: "Important", icon: "!" },
  warning: { label: "Warning", icon: "▲" }, caution: { label: "Caution", icon: "✕" },
});
const CALLOUT_SLASH = CALLOUT_KINDS.filter((kind) => kind !== "note").map((kind) => ({
  id: `callout-${kind}`, label: `Callout: ${CALLOUT_META[kind].label}`, hint: `[!${kind.toUpperCase()}]`, spec: { type: "quote", callout: kind }, words: `callout alert ${kind}`,
}));
/** A live diagram of a canvas tab is stored as a fenced block, so the file stays plain Markdown: ```sketchizi-diagram + the tab's address. */
const DIAGRAM_LANG = "sketchizi-diagram";

function DiagramEmbedBlock({ block, ops, theme }) {
  const host = getLinkHost();
  const holderRef = useRef(null);
  const [actionsSlot, setActionsSlot] = useState(null); // the header row's right side: DiagramView portals its buttons here
  const { address, snapshot } = parseEmbedCode(block.code);
  const caption = parseEmbedCaption(block.code);
  const codeRef = useRef(block.code); // the picture refreshes asynchronously: always keep the newest caption
  codeRef.current = block.code;
  const isStatic = address === STATIC_ADDRESS;
  const target = isStatic ? null : host?.describe(address);
  const isGone = Boolean(target?.status?.startsWith("missing")); // its canvas was closed: the saved picture and its name are left
  const label = isStatic ? (snapshot?.name || "Static diagram") : (isGone && snapshot?.name) || target?.label || "Diagram";
  // Keep the address and the caption, replace the picture: called whenever the live canvas drew something new.
  const rebuild = (nextAddress, picture) => withEmbedTheme(withEmbedCaption(buildEmbedCode(nextAddress, picture), parseEmbedCaption(codeRef.current)), parseEmbedTheme(codeRef.current));
  const saveSnapshot = (picture) => ops.setCode(block.id, { code: rebuild(address, picture) });
  // Freeze: stop following the canvas, keep the picture and caption, and remember the canvas so it can be unfrozen.
  const freeze = (picture) => ops.setCode(block.id, { code: withEmbedFrom(rebuild(STATIC_ADDRESS, picture), address === STATIC_ADDRESS ? "" : address) });
  // Unfreeze / relink: follow a canvas again (the one it was frozen from, or a canvas just made from the picture).
  const relink = (nextAddress) => ops.setCode(block.id, { code: withEmbedFrom(rebuild(nextAddress, snapshot), "") });
  const origin = isStatic ? parseEmbedFrom(block.code) : "";
  const setTheme = (next) => ops.setCode(block.id, { code: withEmbedTheme(codeRef.current, next) });
  const setCaption = (text) => ops.setCode(block.id, { code: withEmbedCaption(block.code, text) });
  return (
    <div ref={holderRef} className="mdb mdb-diagram-embed" data-block-id={block.id} contentEditable={false} tabIndex={0} role="group" aria-label={`Diagram: ${caption || label}`}
      onDoubleClick={(e) => { if (e.target.closest?.(".mdb-diagram-caption")) return; if (!isStatic) host?.open(address); }}>
      <Handle block={block} ops={ops} />
      <div className="mdb-diagram-frame">
        <div className="mdb-diagram-head"><span>Diagram · {label} ({isStatic ? "static" : isGone ? "saved picture" : "live"})</span><div className="mdb-diagram-actions" ref={setActionsSlot} /></div>
        <DiagramView pageDark={theme === "dark"} maxHeight={440} toolsTarget={actionsSlot} address={address} theme={parseEmbedTheme(block.code)} onThemeChange={setTheme} zoomable embedded={snapshot} onSnapshot={saveSnapshot} onFreeze={freeze} origin={origin} onRelink={relink} onOpenTab={isStatic ? null : () => host?.open(address)} />
      </div>
      <input
        className="mdb-image-caption mdb-diagram-caption" value={caption} placeholder="Add a caption" spellCheck aria-label="Diagram caption"
        onChange={(e) => setCaption(e.target.value)} onFocus={() => ops.focus(block.id)}
        onKeyDown={(e) => {
          e.stopPropagation(); // typing here belongs to the caption, not to the block's shortcuts
          if (e.key === "Enter") { e.preventDefault(); ops.afterBlock(block); } else if (e.key === "Escape") { e.preventDefault(); holderRef.current?.focus(); }
        }}
      />
    </div>
  );
}

// The word may sit inside a font / colour span (`<span data-ff="…">@today</span>`), so tolerate tags around it.
const TODAY_TOKEN = /(^|[\s>\u200b])@today((?:<\/[a-z]+>|\u200b)*)$/i;
const AT_WORD_IN_MD = /(^|[\s>\u200b])@[A-Za-z]{0,10}((?:<\/[a-z]+>|\u200b)*)$/;
const formatDay = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
};
const formatToday = () => formatDay(0);
const formatNow = () => new Date().toLocaleString(undefined, { year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
/** "@" suggestions: each item's `text()` is what replaces the typed "@word". */
const AT_ITEMS = [
  { id: "today", label: "Today", words: "today date", text: formatToday },
  { id: "tomorrow", label: "Tomorrow", words: "tomorrow date", text: () => formatDay(1) },
  { id: "yesterday", label: "Yesterday", words: "yesterday date", text: () => formatDay(-1) },
  { id: "now", label: "Now", words: "now time date current", text: formatNow },
];
const AT_TRIGGER = /(?:^|\s)@([a-z]{0,10})$/i;
const filterAt = (query) => {
  const q = String(query || "").trim().toLowerCase();
  return (q ? AT_ITEMS.filter((item) => item.label.toLowerCase().startsWith(q) || item.words.includes(q)) : AT_ITEMS).map((item) => ({ ...item, hint: item.text() }));
};
const menuItems = (open) => (open ? (open.kind === "at" ? filterAt(open.query) : filterSlash(open.query)) : []);

const SLASH_ITEMS = [
  ...BLOCK_TYPES,
  ...CALLOUT_SLASH,
  { id: "code", label: "Code block", hint: "```", spec: { type: "code", lang: "" }, words: "code snippet pre" },
  { id: "draw", label: "Drawing", hint: "Draw on the page", spec: null, words: "draw drawing sketch pen canvas handwriting" },
  { id: "canvas-diagram", label: "Canvas diagram", hint: "Live view of a canvas tab", spec: { type: "code", lang: DIAGRAM_LANG, code: "" }, words: "diagram canvas embed live sketch drawing" },
  { id: "mermaid", label: "Diagram", hint: "Mermaid", spec: { type: "code", lang: "mermaid", code: "graph TD\n  A[Start] --> B[Next]" }, words: "diagram mermaid flowchart chart" },
  { id: "table", label: "Table", hint: "Rows & columns", spec: { type: "table" }, words: "table grid" },
  { id: "hr", label: "Divider", hint: "---", spec: { type: "hr" }, words: "divider line hr separator rule" },
  { id: "image", label: "Image", hint: "From a link", spec: null, words: "image picture photo img" },
];
/** What the dock's Insert offers: the "/" menu without plain text and the rarer callouts. */
const DOCK_INSERTS = SLASH_ITEMS.filter((item) => item.id !== "text" && !item.id.startsWith("callout-"));
const filterSlash = (query) => {
  const q = String(query || "").trim().toLowerCase();
  return q ? SLASH_ITEMS.filter((item) => item.label.toLowerCase().includes(q) || item.words.includes(q)) : SLASH_ITEMS;
};

/* ------------------------------------------------------------------ empty page guide */

/** What an empty page offers: one click to start from the sample page, or from a block. Shown only while the page has no text. */
const GUIDE_STARTS = [
  { id: "starter", label: "Sample page", hint: "See what works" },
  { id: "h1", label: "Heading", hint: "# " },
  { id: "todo", label: "To-do list", hint: "[] " },
  { id: "table", label: "Table", hint: "Rows & columns" },
  { id: "code", label: "Code block", hint: "```" },
  { id: "mermaid", label: "Diagram", hint: "Mermaid" },
];
const GUIDE_SHORTCUTS = [
  ["/", "insert any block"], ["# ", "heading"], ["- ", "bullet list"], ["[] ", "to-do"], ["> ", "quote"], ["```", "code block"],
  ["Ctrl/Cmd + B / I / K", "bold / italic / link"], ["Ctrl/Cmd + /", "show Markdown source"], ["Ctrl/Cmd + F", "find & replace"], ["Alt + ↑ / ↓", "move a block"],
];
const isEmptyPage = (list) => list.length === 1 && list[0].type === "paragraph" && !list[0].md;

function EmptyGuide({ onStart }) {
  return (
    <section className="mdt-guide" contentEditable={false} aria-label="Getting started" data-testid="markdown-empty-guide">
      <p className="mdt-guide-title">Start typing, or begin with…</p>
      <div className="mdt-guide-starts">
        {GUIDE_STARTS.map((item) => (
          <button key={item.id} type="button" className={item.id === "starter" ? "is-primary" : ""} onMouseDown={(e) => e.preventDefault()} onClick={() => onStart(item.id)}>
            <span>{item.label}</span><kbd>{item.hint}</kbd>
          </button>
        ))}
      </div>
      <dl className="mdt-guide-keys">
        {GUIDE_SHORTCUTS.map(([keys, what]) => (<div key={keys}><dt><kbd>{keys}</kbd></dt><dd>{what}</dd></div>))}
      </dl>
    </section>
  );
}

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

  const handleInput = (event) => {
    const el = elRef.current;
    if (!el) return;
    applyTypingFont(el, el.closest?.(".mdt-root")?.getAttribute("data-typing-font"), event.nativeEvent);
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
    ref: setRef, className, contentEditable: true, suppressContentEditableWarning: true, role: "textbox", "aria-multiline": true,
    "aria-label": !placeholder || placeholder.startsWith("Type") ? "Text" : placeholder, "data-placeholder": placeholder, onInput: handleInput, onFocus, onClick: handleClick,
    onKeyDown: (event) => onKey?.(event, elRef.current), onPaste: handlePaste,
  });
}

/** The callout's header: click it to pick the type, which also sets the colour (Note blue, Tip green, Important purple, Warning amber, Caution red). */
function CalloutTitle({ block, ops }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!wrapRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); } };
    document.addEventListener("mousedown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("mousedown", onDown, true); window.removeEventListener("keydown", onKey, true); };
  }, [open]);
  const meta = CALLOUT_META[block.callout];
  return (
    <div className="mdb-callout-head" contentEditable={false} ref={wrapRef}>
      <button type="button" className="mdb-callout-title" onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} title="Change callout type and color">
        <span aria-hidden="true">{meta.icon}</span>{meta.label}<Icon size={11}>{ICONS.chevron}</Icon>
      </button>
      {open && (
        <div className="mdb-callout-menu mdt-menu" role="menu" aria-label="Callout type">
          {CALLOUT_KINDS.map((kind) => (
            <button key={kind} type="button" role="menuitemradio" aria-checked={kind === block.callout} className={kind === block.callout ? "is-on" : ""}
              onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); ops.setCallout(block.id, kind); }}>
              <span className={`mdb-callout-dot is-${kind}`} aria-hidden="true" />{CALLOUT_META[kind].label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Notion-style gutter: "+" adds a block below; the grip drags the block (Alt+Up / Alt+Down moves it from the keyboard)
 *  and, when clicked instead of dragged, opens Duplicate / Delete. */
function Handle({ block, ops }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!wrapRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); } };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("pointerdown", onDown, true); document.removeEventListener("keydown", onKey, true); };
  }, [open]);
  const run = (action) => { setOpen(false); action(block); };
  return (
    <div className={`mdb-handle${open ? " is-open" : ""}`} contentEditable={false} ref={wrapRef}>
      <button type="button" className="mdb-handle-btn" tabIndex={-1} aria-label="Add a block below" title="Add a block below" onMouseDown={(e) => e.preventDefault()} onClick={() => ops.afterBlock(block)}>+</button>
      <span
        className="mdb-handle-btn mdb-grip" role="button" tabIndex={-1} draggable aria-label="Block options. Drag to move" aria-haspopup="menu" aria-expanded={open}
        title="Click for options · Drag to move · Alt+↑ / Alt+↓"
        onClick={() => setOpen((value) => !value)}
        onDragStart={(e) => { setOpen(false); ops.dragStart(e, block); }} onDragEnd={() => ops.dragEnd()}
      >⠿</span>
      {open && (
        <div className="mdb-menu" role="menu" aria-label="Block options" onMouseDown={(e) => e.preventDefault()}>
          <button type="button" role="menuitem" onClick={() => run(ops.duplicateBlock)}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>
            <span>Duplicate</span>
          </button>
          <button type="button" role="menuitem" className="is-danger" onClick={() => run(ops.removeBlock)}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
            <span>Delete</span>
          </button>
        </div>
      )}
    </div>
  );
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
  const language = codeLanguageFor(block.lang);
  const lines = useMemo(() => (language === "plain" || block.code.length > HIGHLIGHT_CHAR_LIMIT ? null : highlightLines(block.code, block.lang)), [block.code, block.lang, language]);
  const vars = useMemo(() => Object.fromEntries(Object.entries(getCodeTheme(theme).tokens).map(([k, v]) => [`--tk-${k}`, v])), [theme]);
  const copy = () => navigator.clipboard?.writeText(block.code).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1200); }).catch(() => {});
  return (
    <div className="mdb mdb-codeblock" data-block-id={block.id}>
      <Handle block={block} ops={ops} />
      <div className="mdt-code-bar">
        {/* File name (Test.java, index.html): stored as title="…" on the fence; fills the language when it is empty. */}
        <span className="mdb-filename-wrap">
          <CodeLangIcon lang={block.lang} filename={block.title} />
          <input
            className="mdb-filename" value={block.title || ""} placeholder="File name" spellCheck={false} aria-label="File name"
            size={Math.max(9, Math.min(40, (block.title || "").length + 1))}
            onChange={(e) => {
              const title = cleanFileName(e.target.value);
              const lang = !block.lang ? languageForFileName(title) : "";
              ops.setCode(block.id, lang ? { title, lang } : { title });
            }}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); registry.get(block.id)?.focus(); } }}
            onFocus={() => ops.focus(block.id)}
          />
        </span>
        <input className="mdb-lang" value={block.lang} placeholder="language" spellCheck={false} aria-label="Code language" onChange={(e) => ops.setCode(block.id, { lang: e.target.value.trim().toLowerCase() })} onFocus={() => ops.focus(block.id)} />
        <button type="button" onClick={copy} aria-label="Copy code">{copied ? "Copied" : "Copy"}</button>
      </div>
      <div className="mdb-code-wrap" style={vars}>
      {lines && (
        <pre className="mdb-code-hl" aria-hidden="true">
          {lines.map((tokens, row) => (
            <span key={row}>
              {tokens.map((t, i) => (t.type === "plain" ? t.text : <span key={i} className={`tk tk-${t.type}${isItalicToken(t.type) ? " is-italic" : ""}`}>{t.text}</span>))}
              {row < lines.length - 1 ? "\n" : ""}
            </span>
          ))}
          {"\u200b"}
        </pre>
      )}
      <textarea
        ref={setRef} className={`mdb-code-text${lines ? " is-hl" : ""}`} value={block.code} rows={1} spellCheck={false} placeholder="Write code…" aria-label="Code"
        onChange={(e) => ops.setCode(block.id, { code: e.target.value })} onKeyDown={(e) => ops.codeKey(e, block, e.currentTarget)} onFocus={() => ops.focus(block.id)}
      />
      </div>
      {block.lang === "mermaid" && block.code.trim() && <MermaidView code={block.code} theme={theme} />}
    </div>
  );
}

/** The gutter cell in front of each table row. Its number is drawn by CSS, so it never becomes part of the document. */
const RowNumber = ({ label }) => <td className="mdb-rownum" data-row={label} aria-hidden="true" contentEditable={false} />;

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
      <Handle block={block} ops={ops} />
      <div className="mdt-table-wrap">
        <table>
          <thead><tr><RowNumber label="#" />{block.header.map((h, c) => cell(-1, c, h, "th"))}</tr></thead>
          <tbody>{block.rows.map((row, r) => <tr key={r}><RowNumber label={r + 1} />{Array.from({ length: width }, (_, c) => cell(r, c, row[c] ?? "", "td"))}</tr>)}</tbody>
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
      return <div className="mdb" data-block-id={block.id}><Handle block={block} ops={ops} /><Editable {...text({ tag: `h${block.level}`, className: "mdb-edit mdt-h", placeholder: `Heading ${block.level}` })} /></div>;
    case "li":
      return (
        <div className="mdb mdb-li" data-block-id={block.id} data-done={block.checked ? "true" : undefined} style={{ paddingLeft: block.depth * 24 }}>
          <Handle block={block} ops={ops} />
          {block.checked !== null
            ? <input type="checkbox" checked={block.checked} onChange={() => ops.toggleTask(block.id)} aria-label={block.checked ? "Mark not done" : "Mark done"} />
            : <span className="mdt-marker" aria-hidden="true">{label}</span>}
          <Editable {...text({ className: "mdb-edit mdb-li-text", placeholder: "List item" })} />
        </div>
      );
    case "quote": {
      const kind = block.callout;
      return (
        <div className={`mdb mdb-quote${kind ? ` mdb-callout is-${kind}` : ""}`} data-block-id={block.id}>
          <Handle block={block} ops={ops} />
          {kind && <CalloutTitle block={block} ops={ops} />}
          <Editable {...text({ className: "mdb-edit", placeholder: kind ? "Write a note…" : "Quote" })} />
        </div>
      );
    }
    case "hr":
      return (
        <div
          className="mdb mdb-hr" data-block-id={block.id} tabIndex={0} role="separator"
          ref={(el) => { if (el) registry.set(block.id, el); else registry.delete(block.id); }}
          onKeyDown={(e) => ops.hrKey(e, block)} onFocus={() => ops.focus(block.id)}
        ><Handle block={block} ops={ops} /><hr /></div>
      );
    case "code": if (block.lang === DIAGRAM_LANG && isDrawingCode(block.code)) return <DrawingBlock block={block} ops={ops} theme={theme} handle={<Handle block={block} ops={ops} />} />;
      return block.lang === DIAGRAM_LANG ? <DiagramEmbedBlock block={block} ops={ops} theme={theme} /> : <CodeBlock block={block} ops={ops} registry={registry} theme={theme} />;
    case "table": return <TableBlock block={block} ops={ops} registry={registry} />;
    case "image": return <ImageBlock block={block} ops={ops} registry={registry} />;
    default:
      return <div className="mdb" data-block-id={block.id}><Handle block={block} ops={ops} /><Editable {...text({ className: "mdb-edit mdb-p", placeholder: "Type '/' for commands" })} /></div>;
  }
});

/* ------------------------------------------------------------------ images */

/** Upload / link chooser. Opened by the slash menu, the toolbar, or "Replace" on an image. */
function ImagePicker({ busy, error, onFiles, onLink, onClose }) {
  const [tab, setTab] = useState("upload");
  const [url, setUrl] = useState("https://");
  const [over, setOver] = useState(false);
  const [localError, setLocalError] = useState("");
  const fileRef = useRef(null);
  const urlRef = useRef(null);
  useEffect(() => { if (tab === "link") urlRef.current?.focus(); }, [tab]);
  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  const submitLink = () => {
    const safe = sanitizeUrl(url, { image: true });
    if (!safe || /^https?:\/\/$/i.test(safe)) { setLocalError("Enter a full image link starting with http:// or https://"); return; }
    setLocalError("");
    onLink(safe);
  };
  const message = localError || error;
  return (
    <div className="mdt-imgdlg-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="mdt-imgdlg" role="dialog" aria-modal="true" aria-label="Insert image">
        <div className="mdt-imgdlg-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "upload"} className={tab === "upload" ? "is-on" : ""} onClick={() => setTab("upload")}>Upload</button>
          <button type="button" role="tab" aria-selected={tab === "link"} className={tab === "link" ? "is-on" : ""} onClick={() => setTab("link")}>Link</button>
          <button type="button" className="mdt-imgdlg-close" onClick={onClose} aria-label="Close">×</button>
        </div>
        {tab === "upload" ? (
          <label
            className={`mdt-imgdlg-drop${over ? " is-over" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); onFiles(Array.from(e.dataTransfer.files || [])); }}
          >
            <input ref={fileRef} type="file" accept={IMAGE_ACCEPT} multiple hidden onChange={(e) => { onFiles(Array.from(e.target.files || [])); e.target.value = ""; }} />
            <Icon size={22}>{ICONS.image}</Icon>
            <strong>{busy ? "Adding image…" : "Choose an image"}</strong>
            <span>{busy ? "Large photos are resized so the page stays light." : "or drop, or paste one here — PNG, JPG, GIF, WebP, AVIF"}</span>
          </label>
        ) : (
          <div className="mdt-imgdlg-link">
            <input
              ref={urlRef} value={url} spellCheck={false} aria-label="Image link" placeholder="Paste an image link…"
              onChange={(e) => { setUrl(e.target.value); setLocalError(""); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submitLink(); } }}
            />
            <button type="button" className="mdt-imgdlg-go" onClick={submitLink}>Insert</button>
          </div>
        )}
        {message && <p className="mdt-imgdlg-error" role="alert">{message}</p>}
      </div>
    </div>
  );
}

/** A picture on its own line: click to select, drag the corner to resize, type a caption (it is also the alt text). */
function ImageBlock({ block, ops, registry }) {
  const frameRef = useRef(null);
  const holderRef = useRef(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => { setBroken(false); }, [block.src]);
  const setRef = useCallback((el) => {
    if (el) { holderRef.current = el; registry.set(block.id, el); }
    else { if (registry.get(block.id) === holderRef.current) registry.delete(block.id); holderRef.current = null; }
  }, [block.id, registry]);

  const startResize = (event) => {
    event.preventDefault();
    event.stopPropagation();
    const holder = holderRef.current;
    const frame = frameRef.current;
    if (!holder || !frame) return;
    const full = holder.clientWidth || 1;
    const startX = event.clientX;
    const startWidth = frame.getBoundingClientRect().width;
    const move = (e) => {
      const pct = Math.max(MIN_IMAGE_WIDTH, Math.min(100, Math.round(((startWidth + (e.clientX - startX)) / full) * 100)));
      ops.setImage(block.id, { width: pct >= 100 ? null : pct });
    };
    const stop = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", stop); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  };
  const currentWidth = block.width || 100;
  const keep = (e) => e.preventDefault();

  return (
    <div
      ref={setRef} className="mdb mdb-image" data-block-id={block.id} tabIndex={0} role="group" aria-label={block.alt ? `Image: ${block.alt}` : "Image"}
      onKeyDown={(e) => ops.hrKey(e, block)} onFocus={() => ops.focus(block.id)}
    >
      <Handle block={block} ops={ops} />
      <div className="mdb-image-frame" ref={frameRef} style={block.width ? { width: `${block.width}%` } : undefined}>
        {broken
          ? <div className="mdb-image-broken">This image could not be loaded.<small>{block.src.startsWith("data:") ? "The embedded picture is damaged." : block.src}</small></div>
          : <img src={block.src} alt={block.alt} draggable={false} referrerPolicy="no-referrer" onError={() => setBroken(true)} />}
        <div className="mdb-image-tools" role="toolbar" aria-label="Image tools">
          {IMAGE_WIDTH_PRESETS.map((pct) => (
            <button key={pct} type="button" className={currentWidth === pct ? "is-on" : ""} onMouseDown={keep} onClick={() => ops.setImage(block.id, { width: pct === 100 ? null : pct }, "struct")} aria-label={`Width ${pct}%`}>{pct}%</button>
          ))}
          <span className="mdt-sep" aria-hidden="true" />
          <button type="button" onMouseDown={keep} onClick={() => ops.replaceImage(block.id)} aria-label="Replace image" title="Replace image"><Icon size={14}>{ICONS.replace}</Icon></button>
          <button type="button" className="is-danger" onMouseDown={keep} onClick={() => ops.removeBlock(block)} aria-label="Delete image" title="Delete image"><Icon size={14}>{ICONS.trash}</Icon></button>
        </div>
        <span className="mdb-image-grip" onPointerDown={startResize} role="separator" aria-label="Drag to resize" />
      </div>
      <input
        className="mdb-image-caption" value={block.alt} placeholder="Add a caption" spellCheck aria-label="Image caption"
        onChange={(e) => ops.setImage(block.id, { alt: e.target.value.replace(/[\[\]\n\r]/g, "") })} onFocus={() => ops.focus(block.id)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ops.afterBlock(block); } else if (e.key === "Escape") { e.preventDefault(); holderRef.current?.focus(); } }}
      />
    </div>
  );
}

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
    if (n.t === "u") return `<u>${inlineHtml(n.children)}</u>`;
    if (n.t === "link") { const h = sanitizeUrl(n.href); return h ? `<a href="${escapeHtml(h)}">${inlineHtml(n.children)}</a>` : inlineHtml(n.children); }
    if (n.t === "image") {
      const s = sanitizeUrl(n.src, { image: true });
      const w = imageWidthFromTitle(n.title);
      return s ? `<img src="${escapeHtml(s)}" alt="${escapeHtml(n.alt)}"${w ? ` style="width:${w}%"` : ""}>` : "";
    }
    if (n.t === "color") {
      const color = n.tc && colorValue(n.tc, "text");
      const fill = n.bg && colorValue(n.bg, "bg");
      const family = n.ff && fontCss(n.ff);
      const style = [color && `color:${color}`, fill && `background:${fill}`, family && `font-family:${family.replace(/"/g, "'")}`].filter(Boolean).join(";");
      return style ? `<span style="${style}">${inlineHtml(n.children)}</span>` : inlineHtml(n.children);
    }
    return "";
  }).join("");
}
function blocksHtml(blocks, ids, pictures = new Map(), counter = { n: 0 }) {
  return blocks.map((b) => {
    if (b.type === "heading") return `<h${b.level} id="${escapeHtml(ids.get(b.line) || slugify(b.text))}">${inlineHtml(parseInlineNodes(b.text))}</h${b.level}>`;
    if (b.type === "paragraph") return `<p>${inlineHtml(parseInlineNodes(b.text))}</p>`;
    if (b.type === "quote") return `<blockquote>${blocksHtml(b.children, ids, pictures, counter)}</blockquote>`;
    if (b.type === "hr") return "<hr>";
    if (isDiagramBlock(b)) { counter.n += 1; return diagramHtml(b.code, pictures.get(b.code), counter.n); }
    if (b.type === "code" || b.type === "mermaid") return `${b.title ? `<div class="code-title">${escapeHtml(b.title)}</div>` : ""}<pre${b.title ? ` data-title="${escapeHtml(b.title)}"` : ""}><code${b.lang ? ` class="language-${escapeHtml(b.lang)}"` : ""}>${escapeHtml(b.code)}</code></pre>`;
    if (b.type === "table") return `<table><thead><tr>${b.header.map((c, i) => `<th${b.align[i] ? ` style="text-align:${b.align[i]}"` : ""}>${inlineHtml(parseInlineNodes(c))}</th>`).join("")}</tr></thead><tbody>${b.rows.map((r) => `<tr>${b.header.map((_, i) => `<td${b.align[i] ? ` style="text-align:${b.align[i]}"` : ""}>${inlineHtml(parseInlineNodes(r[i] ?? ""))}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    if (b.type === "list") {
      const tag = b.items[0]?.ordered ? "ol" : "ul";
      return `<${tag}>${b.items.map((it) => `<li style="margin-left:${it.depth * 1.4}em">${it.checked === null ? "" : `<input type="checkbox" disabled${it.checked ? " checked" : ""}> `}${inlineHtml(parseInlineNodes(it.text))}</li>`).join("")}</${tag}>`;
    }
    return "";
  }).join("\n");
}
/** `pictures` = Map(embed fence body -> { svg, name }) from resolveDiagramPictures; without it canvas diagrams show as "unavailable". */
export function markdownToHtmlDocument(title, text, baseSize = 17, pictures = new Map()) {
  const ids = new Map(extractOutline(text).map((h) => [h.line, h.id]));
  const body = blocksHtml(parseMarkdownBlocks(text), ids, pictures);
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:ital,wght@0,400;0,700;1,400;1,700&family=Kalam:wght@400;700&display=swap">\n<style>body{max-width:760px;margin:40px auto;padding:0 20px;font:${clampFontSize(baseSize, 17)}px/1.7 'IBM Plex Mono',ui-monospace,Menlo,Consolas,monospace;font-style:italic;color:#1f2328}em,code,pre,.code-title,span[style*=font-family]{font-style:normal}span[style*=font-family] em,em span[style*=font-family]{font-style:italic}code,pre{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.9em}pre{background:#f6f8fa;padding:14px 16px;border-radius:8px;overflow:auto}:not(pre)>code{background:#eff1f3;padding:.1em .35em;border-radius:4px}blockquote{margin:1em 0;padding:.1em 1em;border-left:4px solid #d0d7de;color:#57606a}table{border-collapse:collapse}th,td{border:1px solid #d0d7de;padding:6px 12px}img{max-width:100%}figure.diagram{margin:1.2em 0;text-align:center}figure.diagram img{max-width:100%;height:auto}figcaption{font-size:.8em;color:#57606a}.diagram-missing{color:#57606a}h1,h2{border-bottom:1px solid #eaeef2;padding-bottom:.25em}.code-title{font:600 .8em ui-monospace,Menlo,Consolas,monospace;color:#57606a;margin:1em 0 -.6em;padding:6px 16px;background:#eef1f4;border-radius:8px 8px 0 0}.code-title+pre{border-top-left-radius:0;border-top-right-radius:0}</style></head><body>\n${body}\n</body></html>\n`;
}
function downloadText(filename, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ------------------------------------------------------------------ main component */

/** A table from a copied spreadsheet range: Excel / Sheets / web tables carry an HTML table, and always tab-separated text. */
function tableFromClipboard(html, text) {
  if (html && /<table[\s>]/i.test(html) && typeof DOMParser !== "undefined") {
    const table = new DOMParser().parseFromString(html, "text/html").querySelector("table");
    if (table) {
      const made = tableFromRows(Array.from(table.rows).map((tr) => Array.from(tr.cells).map((td) => td.textContent)));
      if (made) return made;
    }
  }
  return tableFromTsv(text);
}

const plainOf = (md) => inlineToPlainText(parseInlineNodes(md));

const NAV_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown", "Escape"]);
const isNativeField = (el) => el instanceof Element && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT");
/** Where focus should land when entering a block from above (start) or below (end). Tables are focused cell by cell. */
const entryKey = (b, atEnd) => (b.type === "table" ? `${b.id}:${atEnd ? b.rows.length - 1 : -1}:0` : b.id);

function MarkdownTab({ tabId = "", onOpenLink = null, backlinks = null, linkStatus = null, doc: docProp, active = true, behind = false, isDarkTheme = true, storageMode = "local", onChange, isZen = false, onToggleZen = null, aiOpen = false, onToggleAi = null, externalUpdate = null, topBanner = null, onOpenNotionLink = null, onOpenExternalLink = null }) {
  // Embedded pictures are long data: URLs; the Source view shows short tokens for them (see markdownImages.js).
  const imgStore = useRef(new Map()).current;
  const [init] = useState(() => {
    const d = normalizeMarkdownDoc(docProp);
    return { d, blocks: blocksFromMarkdown(d.text), source: collapseDataImages(d.text, imgStore) };
  });
  const [mode, setMode] = useState(init.d.viewMode);
  const [blocks, setBlocks] = useState(init.blocks);
  const [sourceText, setSourceText] = useState(init.source);
  const [outlineOpen, setOutlineOpen] = useState(true); // the outline starts open; the toolbar button toggles it per tab
  const [outlineActive, setOutlineActive] = useState(null); // the heading whose section is at the top of the page
  // Focus mode keeps its own outline / minimap switches (both start off: focus mode is just the page) so toggling them
  // there never changes what the normal view shows.
  const [zenOutlineOpen, setZenOutlineOpen] = useState(false);
  const [zenMinimapOpen, setZenMinimapOpen] = useState(false);
  const [zenToolsSlot, setZenToolsSlot] = useState(null); // the spot in the HUD dock next to the focus button
  const [minimapOpen, setMinimapOpen] = useState(true); // always on for a new tab; the toggle only affects this tab
  const showOutline = isZen ? zenOutlineOpen : outlineOpen; // what is on screen: focus mode has its own switches
  const showMinimap = isZen ? zenMinimapOpen : minimapOpen;
  const [activeId, setActiveId] = useState(null);
  const [menu, setMenu] = useState(false);
  const [downloadMenu, setDownloadMenu] = useState(false);
  // "Export" in the app's menu or Ctrl+Shift+E: it would save the empty drawing behind the page.
  useEffect(() => {
    const onExport = (event) => { event.preventDefault(); setDownloadMenu(true); };
    window.addEventListener(EXPORT_EVENT, onExport);
    return () => window.removeEventListener(EXPORT_EVENT, onExport);
  }, []);
  const [slash, setSlash] = useState(null);
  const [toast, setToast] = useState("");
  // Write in Notion: null = closed; { resume } reopens it after a Notion authorization round trip.
  const [notionDialog, setNotionDialog] = useState(() => {
    const pending = tabId ? takePendingPublish(tabId) : null;
    if (!pending) return null;
    return { resume: { jobId: pending.jobId || "", message: takeNotionOAuthResult(null) } };
  });
  // The top bar's "Save to Notion" button announces itself with an event; this tab is the one on screen, so it answers.
  useEffect(() => {
    const open = () => setNotionDialog((current) => current || { resume: null });
    window.addEventListener(NOTION_PUBLISH_EVENT, open);
    return () => window.removeEventListener(NOTION_PUBLISH_EVENT, open);
  }, []);
  const [colorMenu, setColorMenu] = useState(false);
  const [fontMenu, setFontMenu] = useState(false);
  const [sizeMenu, setSizeMenu] = useState(false);
  const [sizeDraft, setSizeDraft] = useState(null); // what is typed in the size box while it is being edited
  const [fontSize, setFontSizeState] = useState(loadFontSize); // base text size in px, shared by every Markdown tab and kept across reloads
  const setFontSize = useCallback((value) => { const next = clampFontSize(value); setFontSizeState(next); saveFontSize(next); }, []);
  // The last text / background colour picked from a colour menu; Ctrl+Shift+H re-applies it to the current selection.
  const lastColorRef = useRef(undefined);
  if (lastColorRef.current === undefined) lastColorRef.current = loadLastColor();
  const ownSpelling = useOwnSpelling();
  const [typingFont, setTypingFont] = useState(null); // the font new text is typed in (per tab); null = the page default
  const [floatFont, setFloatFont] = useState(false);
  const [floatTurn, setFloatTurn] = useState(false);
  const narrowPage = useNarrowPage();
  const [allSelected, setAllSelected] = useState(false);
  const [imageDialog, setImageDialog] = useState(null); // { replaceId, error }
  const [imageBusy, setImageBusy] = useState(false);
  const [lightbox, setLightbox] = useState(null); // { src, alt } — double-click an image for a closer look
  const closeLightbox = useCallback(() => setLightbox(null), []);
  const [floatColor, setFloatColor] = useState(false);
  const [colorFit, setColorFit] = useState({ below: false, maxHeight: null, dx: 0 }); // where the floating colour popover sits so it is never cut off
  const floatColorWrapRef = useRef(null);
  const floatColorsRef = useRef(null);
  const [floatBar, setFloatBar] = useState(null); // { x, top, bottom } of the current text selection
  const [findOpen, setFindOpen] = useState(false);
  const [findQ, setFindQ] = useState("");
  const [findR, setFindR] = useState("");
  const [findCs, setFindCs] = useState(false);
  const [showRepl, setShowRepl] = useState(false);
  const [findInfo, setFindInfo] = useState({ count: 0, index: -1 });

  const docRef = useRef(init.d);
  const blocksRef = useRef(init.blocks);
  const modeRef = useRef(init.d.viewMode);
  const registry = useRef(new Map()).current;
  const rootRef = useRef(null);
  const mdtRootRef = useRef(null); // the .mdt-root element (theme variables the minimap paints with)
  const editorScrollRef = useRef(null); // the scrolling page area the minimap follows
  const timerRef = useRef(null);
  const undoRef = useRef([]);
  const redoRef = useRef([]);
  const lastTypeRef = useRef(0);
  const pendingFocus = useRef(null);
  const activeIdRef = useRef(null);
  const slashRef = useRef(null);
  const slashMenuRef = useRef(null);
  const slashKeyNavRef = useRef(false); // true when the highlight moved by keyboard (hover must not scroll the list)
  const allSelRef = useRef(false);
  const imageDialogRef = useRef(null);
  const dragRef = useRef(null); // id of the block being dragged by its grip
  const dropRef = useRef(null); // { id, after, el }
  const findIdxRef = useRef(0);
  const findScrollRef = useRef(false);
  const findInputRef = useRef(null);
  const live = useRef({}).current; // window-level handlers, re-pointed every render so they never go stale
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  slashRef.current = slash;
  imageDialogRef.current = imageDialog;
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
  useFlushOnLeave(flushSave);

  const flash = useCallback((message) => { setToast(message); window.setTimeout(() => setToast(""), 2400); }, []);
  const setAll = useCallback((value) => { allSelRef.current = value; setAllSelected(value); }, []);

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

  // Text that arrives from outside the editor (a live Notion page that changed in Notion). `apply` receives the
  // editor's latest text, including typing not saved yet, and returns the text to show (or null to keep it).
  // The change is undoable and saved at once; `onApplied` learns the text as the editor stores it.
  // An update addressed to this tab is applied once, also when it arrived while the tab was not on screen.
  const externalNonceRef = useRef(null);
  useEffect(() => {
    if (!externalUpdate || externalUpdate.nonce === externalNonceRef.current) return;
    if (externalUpdate.tabId && externalUpdate.tabId !== tabId) return;
    externalNonceRef.current = externalUpdate.nonce;
    if (timerRef.current) { window.clearTimeout(timerRef.current); timerRef.current = null; }
    const latest = docRef.current.text;
    const next = externalUpdate.apply?.(latest);
    if (typeof next !== "string" || next === latest) { externalUpdate.onApplied?.(latest, false); return; }
    apply(blocksFromMarkdown(next), { record: "struct" });
    setSourceText(collapseDataImages(docRef.current.text, imgStore));
    flushSave();
    externalUpdate.onApplied?.(docRef.current.text, true);
  }, [externalUpdate, tabId, apply, flushSave, imgStore]);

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
    const left = blocksRef.current;
    to.current.push(left);
    blocksRef.current = target;
    lastTypeRef.current = 0;
    setBlocks(target);
    queueSave(blocksToMarkdown(target));
    // The block with the caret may be gone: then it goes to the last one that came back, so writing (and redo) goes on.
    const active = activeIdRef.current;
    const keep = !active || target.some((b) => b.id === active) ? active : target.filter((b) => isTextBlock(b) && !left.includes(b)).at(-1)?.id;
    if (keep) pendingFocus.current = { key: keep, pos: "end" };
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
    // A multi-line paragraph turned into a list leaves the caret on the last new item.
    if (spec.type === "li" && md === undefined && next.length > blocksRef.current.length) key = next[i + next.length - blocksRef.current.length].id;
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

  /** Adds an empty drawing at the caret (or in the empty paragraph `id`) and opens it at once. */
  const startDrawing = (id = null) => {
    const drawings = getLinkHost()?.drawings;
    if (!drawings?.canEdit) { flash("Drawing is not available here"); return; }
    const spot = freeSpot(drawings.scene().elements, blocksToMarkdown(blocksRef.current));
    if (!spot) { flash("This page has too many drawings"); return; }
    const spec = { type: "code", lang: DIAGRAM_LANG, code: spotAddress(spot) };
    if (id) convertTo(id, spec, { md: "" }); else insertSpec(spec);
    const last = blocksRef.current[blocksRef.current.length - 1];
    if (last.type === "code") apply([...blocksRef.current, makeBlock("paragraph")], { record: null }); // room to go on writing below it
    pendingFocus.current = null;
    flushSave();
    drawings.open(spot, { fresh: true });
  };

  /** "Insert" in the dock: `item` goes in at the caret, below the line it is on unless that line is empty. */
  const insertItem = (item) => {
    if (item.id === "image") { setImageDialog({ replaceId: null, error: "" }); return; }
    if (item.id === "draw") { startDrawing(); return; }
    if (item.id === "canvas-diagram") {
      const host = getLinkHost();
      if (!host?.openDiagramPicker) { flash("Diagram embeds are not available here"); return; }
      host.openDiagramPicker((address) => insertSpec({ type: "code", lang: DIAGRAM_LANG, code: address }));
      return;
    }
    insertSpec(item.spec);
  };

  /** A button on the empty-page guide: the sample page, or one starting block. */
  const startFromGuide = (id) => {
    if (id === "starter") {
      const parsed = blocksFromMarkdown(STARTER_MARKDOWN);
      apply(parsed, { focus: { key: entryKey(parsed[parsed.length - 1], true), pos: "end" } });
      return;
    }
    const first = blocksRef.current[0];
    if (!first) return;
    activeIdRef.current = first.id;
    const item = SLASH_ITEMS.find((x) => x.id === id);
    if (!item?.spec) return;
    if (item.spec.type === "table" || item.spec.type === "code") { insertSpec(item.spec); return; }
    convertTo(first.id, item.spec, { md: "" });
  };

  const chooseSlash = (item) => {
    const open = slashRef.current;
    setSlash(null);
    if (!open) return;
    if (open.kind === "at") {
      // Swap the typed "@word" for the chosen date.
      const cur = find(open.id);
      if (!cur) return;
      const md = String(cur.md ?? "").replace(AT_WORD_IN_MD, `$1${item.text()}$2`);
      activeIdRef.current = open.id;
      apply(replaceBlock(blocksRef.current, open.id, { md }), { focus: { key: open.id, pos: "end" }, record: "type" });
      return;
    }
    if (item.id === "image") {
      // Clear the "/image" text first so the picture replaces it, then ask what to insert.
      activeIdRef.current = open.id;
      apply(replaceBlock(blocksRef.current, open.id, { md: "" }), { focus: { key: open.id, pos: "start" } });
      setImageDialog({ replaceId: null, error: "" });
      return;
    }
    if (item.id === "draw") { activeIdRef.current = open.id; startDrawing(open.id); return; }
    if (item.id === "canvas-diagram") {
      // Clear the "/diagram" text, then ask which canvas tab (or frame) to show; picking turns this paragraph into the embed.
      const host = getLinkHost();
      activeIdRef.current = open.id;
      apply(replaceBlock(blocksRef.current, open.id, { md: "" }), { focus: { key: open.id, pos: "start" } });
      if (!host?.openDiagramPicker) { flash("Diagram embeds are not available here"); return; }
      host.openDiagramPicker((address) => convertTo(open.id, { type: "code", lang: DIAGRAM_LANG, code: address }, { md: "" }));
      return;
    }
    convertTo(open.id, item.spec, { md: "" });
  };

  /** Puts finished images into the page: over an empty paragraph, after the active block, or in place of `replaceId`. */
  const insertImages = (images, replaceId = null) => {
    if (!images.length) return;
    const list = blocksRef.current;
    const target = replaceId && find(replaceId);
    if (target && target.type === "image") {
      const [first, ...rest] = images;
      let next = replaceBlock(list, replaceId, { src: first.src, alt: first.alt || target.alt });
      if (rest.length) next = insertAfter(next, replaceId, rest.map((img) => makeBlock("image", img)));
      apply(next, { focus: { key: replaceId, pos: "end" } });
      return;
    }
    const anchorId = activeIdRef.current && find(activeIdRef.current) ? activeIdRef.current : list[list.length - 1].id;
    const anchor = find(anchorId);
    const made = images.map((img) => makeBlock("image", img));
    const replacing = anchor.type === "paragraph" && !anchor.md;
    const at = indexOf(anchorId);
    const next = [...list];
    next.splice(replacing ? at : at + 1, replacing ? 1 : 0, ...made);
    const lastAt = next.indexOf(made[made.length - 1]);
    const after = next[lastAt + 1];
    let focusId;
    if (after && after.type === "paragraph" && !after.md) focusId = after.id;
    else { const extra = makeBlock("paragraph"); next.splice(lastAt + 1, 0, extra); focusId = extra.id; }
    apply(next, { focus: { key: focusId, pos: "start" } });
  };

  /** Files from the picker, a paste or a drop: shrink them, then insert. Failures are reported, never thrown. */
  const handleImageFiles = async (files, { replaceId = null, anchorId = null } = {}) => {
    const picked = files.filter(isImageFile);
    if (!picked.length) { setImageDialog((d) => (d ? { ...d, error: "That is not an image file." } : d)); flash("That is not an image file."); return; }
    if (anchorId) activeIdRef.current = anchorId;
    setImageBusy(true);
    const images = [];
    let failure = "";
    for (const file of picked) {
      try { images.push(await fileToImage(file)); } catch (err) { failure = err?.message || "Could not add that image."; }
    }
    setImageBusy(false);
    if (images.length) { setImageDialog(null); insertImages(images, replaceId); }
    if (failure) { setImageDialog((d) => (d ? { ...d, error: failure } : d)); flash(failure); }
  };
  const closeImageDialog = useCallback(() => {
    setImageDialog(null);
    const id = activeIdRef.current;
    if (id) focusKey(id, "end");
  }, [focusKey]);

  /* ---- per-block operations (identity-stable; closures read refs, so they never go stale) ---- */
  const ops = useRef({}).current;
  const fenceRef = useRef(null); // the code block just opened by typing ```, until its first Enter
  ops.focus = (id) => { activeIdRef.current = id; setActiveId(id); };

  ops.onMd = (id, md, el) => {
    const cur = find(id);
    if (!cur) return;
    // "@today" (any case) typed as its own word becomes today's date, e.g. "December 16, 2026".
    if (TODAY_TOKEN.test(md) && TODAY_TOKEN.test(el.textContent.replace(/\u200b/g, "").replace(/\u00a0/g, " "))) {
      apply(replaceBlock(blocksRef.current, id, { md: md.replace(TODAY_TOKEN, `$1${formatToday()}$2`) }), { focus: { key: id, pos: "end" }, record: "type" });
      setSlash(null);
      return;
    }
    // "@" opens date suggestions (Today, Tomorrow, Yesterday, Now) at the caret.
    if (cur.type !== "code") {
      const visible = el.textContent.replace(/\u200b/g, "").replace(/\u00a0/g, " ");
      const at = visible.match(AT_TRIGGER);
      if (at) {
        const sel = window.getSelection();
        let r = sel && sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
        if (!r || (!r.width && !r.height && !r.bottom)) r = el.getBoundingClientRect();
        setSlash((cur2) => ({ id, kind: "at", query: at[1], x: r.left, y: r.bottom + 4, index: cur2 && cur2.id === id && cur2.kind === "at" && cur2.query === at[1] ? cur2.index : 0 }));
      } else if (slashRef.current?.id === id && slashRef.current.kind === "at") setSlash(null);
    }
    // "# ", "1. ", "- "… typed in front of text that was there first.
    if ("md" in cur && md.length > cur.md.length) {
      const typed = el.textContent, at = caretInfo(el)?.collapsed ? caretOffset(el) : 0;
      const shortcut = at && at <= 16 && typed.slice(at).replace(/[\s\u200b]/g, "") ? detectShortcutInFront(cur, typed.slice(0, at)) : null;
      if (shortcut) {
        const { after } = splitMdAtCaret(el);
        const code = shortcut.type === "code" ? typedText(el).replace(/\u200b/g, "").replace(/\u00a0/g, " ").slice(3) : undefined;
        setSlash(null);
        apply(replaceBlock(blocksRef.current, id, { md }), { record: "type" }); // so that undo gives the typed marks back
        apply(convertBlock(replaceBlock(blocksRef.current, id, { md: after }), id, { ...shortcut, code }), { focus: { key: id, pos: "start" } });
        return;
      }
    }
    if (cur.type === "paragraph") {
      const shortcut = detectBlockShortcut(el.textContent);
      if (shortcut) {
        setSlash(null);
        convertTo(id, shortcut, { md: "" });
        fenceRef.current = shortcut.type === "code" ? id : null;
        return;
      }
      // The second of two single backticks around several lines.
      if (md.length > cur.md.length && el.textContent.replace(/\u200b/g, "").endsWith("`") && caretInfo(el)?.atEnd) {
        const closed = closeTickBlock(blocksRef.current, id, (key) => { const line = registry.get(key); return line ? typedText(line) : find(key).md; });
        if (closed) {
          setSlash(null);
          apply(replaceBlock(blocksRef.current, id, { md }), { record: "type" }); // so that undo gives the typed lines back
          run(closed);
          return;
        }
      }
      // Match the visible text: a typing font or colour wraps "/" in a <span>, so `md` is not a bare slash.
      const m = el.textContent.replace(/\u200b/g, "").replace(/\u00a0/g, " ").match(/^\/([\w ]{0,14})$/);
      if (m) {
        const r = el.getBoundingClientRect();
        setSlash((s) => ({ id, query: m[1], x: r.left, y: r.bottom + 4, index: s && s.id === id && s.query === m[1] ? s.index : 0 }));
      } else if (slashRef.current?.id === id && slashRef.current.kind !== "at") setSlash(null);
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
      const items = menuItems(open);
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && items.length) {
        e.preventDefault();
        const d = e.key === "ArrowDown" ? 1 : -1;
        slashKeyNavRef.current = true;
        setSlash((s) => s && { ...s, index: (s.index + d + items.length) % items.length });
        return;
      }
      if (e.key === "Enter" && items.length) { e.preventDefault(); chooseSlash(items[Math.min(open.index, items.length - 1)]); return; }
      if (e.key === "Escape") { e.preventDefault(); setSlash(null); return; }
    }
    if (e.nativeEvent.isComposing) return;
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      ops.move(block, e.key === "ArrowUp" ? -1 : 1, { key: block.id, pos: caretOffset(el) });
      return;
    }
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
    const files = Array.from(e.clipboardData.files || []).filter(isImageFile);
    // A copied picture arrives as a file; a copied spreadsheet cell arrives as text AND a picture, so text wins.
    if (!text && files.length) { handleImageFiles(files, { anchorId: block.id }); return; }
    if (!text) return;
    const table = tableFromClipboard(e.clipboardData.getData("text/html"), text);
    if (table) { run(insertTableAt(blocksRef.current, block.id, table)); return; }
    // Pasted code never takes the active typing font: a block of it becomes a code block, a one-line snippet from an editor inline code.
    const code = detectPastedCode({ text, html: e.clipboardData.getData("text/html"), vscode: e.clipboardData.getData("vscode-editor-data") });
    if (code?.multiline) {
      const { before, after } = splitMdAtCaret(el);
      run(pasteBlocks(blocksRef.current, block.id, before, after, fenceCode(code.text ?? text, code.lang)));
      return;
    }
    if (code) { document.execCommand("insertHTML", false, inlineCodeHtml(text)); return; }
    // Pasted text follows the font the page is being written in, exactly as typed text does:
    // the font picked from the menu, else the font run the caret sits in, else (in an empty block) the text just above.
    const rootFont = el.closest?.(".mdt-root")?.getAttribute("data-typing-font");
    const pickedFont = rootFont && isFontId(rootFont) && rootFont !== "default" ? rootFont : null;
    const anchor = window.getSelection()?.anchorNode;
    const inFontRun = (anchor?.nodeType === 1 ? anchor : anchor?.parentElement)?.closest?.("span[data-ff]");
    const emptyBlock = !el.textContent.replace(/\u200b/g, "").trim();
    const font = pickedFont || inFontRun?.getAttribute("data-ff") || (emptyBlock ? fontAboveBlock(blocksRef.current, block.id) : null);
    const parsed = blocksFromMarkdown(text);
    const simple = !text.includes("\n") && parsed.length === 1 && parsed[0].type === "paragraph";
    if (simple) {
      // Inside a run that already has a font the text inherits it, as typing does; elsewhere it gets the active font.
      if (font && !inFontRun) document.execCommand("insertHTML", false, `<span data-ff="${font}" style="font-family:${escapeHtml(fontCss(font))}">${escapeHtml(text)}</span>`);
      else document.execCommand("insertText", false, text);
      return;
    }
    const { before, after } = splitMdAtCaret(el);
    run(pasteBlocks(blocksRef.current, block.id, before, after, text, { font }));
  };

  ops.toggleTask = (id) => {
    const b = find(id);
    if (b) apply(replaceBlock(blocksRef.current, id, { checked: !b.checked }));
  };
  ops.setCode = (id, patch) => apply(replaceBlock(blocksRef.current, id, patch), { record: "type" });

  // Writes an edit from codeEditing.js into the textarea: only the changed span is replaced, then the selection.
  const applyCodeEdit = (area, block, edit) => {
    const before = area.value;
    const after = edit.value;
    let head = 0;
    while (head < before.length && head < after.length && before[head] === after[head]) head += 1;
    let tail = 0;
    while (tail < before.length - head && tail < after.length - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail += 1;
    if (before !== after) area.setRangeText(after.slice(head, after.length - tail), head, before.length - tail);
    area.setSelectionRange(edit.start, edit.end);
    if (before !== after) ops.setCode(block.id, { code: area.value });
  };

  ops.codeKey = (e, block, area) => {
    if (e.nativeEvent?.isComposing) return;
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      ops.move(block, e.key === "ArrowUp" ? -1 : 1, { key: block.id, pos: area.selectionStart });
      return;
    }
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
    // Ctrl/Cmd+A: the current line first, the whole block on the second press.
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "a") {
      e.preventDefault();
      e.stopPropagation();
      applyCodeEdit(area, block, selectLineThenBlock(area.value, area.selectionStart, area.selectionEnd));
      return;
    }
    // Enter keeps the indentation (one level deeper after an opening bracket or a trailing colon).
    if (e.key === "Enter" && plain) {
      e.preventDefault();
      // "```js" and Enter: the block opened at the third backtick, so the name of the language arrives as its first word.
      const fresh = fenceRef.current === block.id && !block.lang;
      fenceRef.current = null;
      if (fresh && isLanguageName(area.value)) { ops.setCode(block.id, { lang: area.value.trim().toLowerCase(), code: "" }); return; }
      applyCodeEdit(area, block, enterWithIndent(area.value, area.selectionStart, area.selectionEnd));
      return;
    }
    // A closing bracket typed on an otherwise empty line steps back one level.
    if (!e.metaKey && !e.ctrlKey && (e.key === "}" || e.key === "]" || e.key === ")")) {
      const edit = closeBracket(area.value, area.selectionStart, area.selectionEnd, e.key);
      if (edit) { e.preventDefault(); applyCodeEdit(area, block, edit); return; }
    }
    if (e.key === "Tab" && plain) {
      e.preventDefault();
      applyCodeEdit(area, block, indentLines(area.value, area.selectionStart, area.selectionEnd, e.shiftKey));
    } else if (e.key === "Backspace" && !area.value && plain) {
      e.preventDefault();
      convertTo(block.id, { type: "paragraph" }, { md: "" });
    } else if (e.key === "ArrowUp" && plain && area.selectionStart === 0 && area.selectionEnd === 0) { e.preventDefault(); sibling(block.id, -1); }
    else if (e.key === "ArrowDown" && plain && area.selectionStart === area.value.length) { e.preventDefault(); sibling(block.id, 1); }
    else if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) { e.preventDefault(); sibling(block.id, 1); }
  };

  ops.removeBlock = (block) => {
    const prev = blocksRef.current[indexOf(block.id) - 1];
    const list = removeBlock(blocksRef.current, block.id);
    apply(list, { focus: { key: entryKey(prev ?? list[0], Boolean(prev)), pos: prev ? "end" : "start" } });
  };
  ops.duplicateBlock = (block) => {
    const result = duplicateBlock(blocksRef.current, block.id);
    if (!result) return;
    const copy = result.blocks.find((b) => b.id === result.copyId);
    apply(result.blocks, { focus: { key: copy?.type === "table" ? `${copy.id}:-1:0` : result.copyId, pos: "end" } });
  };
  ops.afterBlock = (block) => {
    const fresh = makeBlock("paragraph");
    apply(insertAfter(blocksRef.current, block.id, [fresh]), { focus: { key: fresh.id, pos: "start" } });
  };
  ops.move = (block, dir, focus) => {
    const next = moveBlock(blocksRef.current, block.id, dir);
    if (next) apply(next, { focus: focus || { key: block.type === "table" ? `${block.id}:-1:0` : block.id, pos: "end" } });
  };
  ops.setCallout = (id, kind) => {
    const b = find(id);
    if (b && b.type === "quote" && CALLOUT_KINDS.includes(kind) && b.callout !== kind) apply(replaceBlock(blocksRef.current, id, { callout: kind }));
  };
  ops.dragStart = (e, block) => {
    dragRef.current = block.id;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/x-mdt-block", block.id);
    const el = e.currentTarget.closest("[data-block-id]");
    if (el) { e.dataTransfer.setDragImage(el, 0, 0); el.classList.add("is-dragging"); }
  };
  ops.dragEnd = () => {
    dragRef.current = null;
    if (dropRef.current) { dropRef.current.el.classList.remove("is-drop-before", "is-drop-after"); dropRef.current = null; }
    rootRef.current?.querySelectorAll(".is-dragging").forEach((el) => el.classList.remove("is-dragging"));
  };
  ops.setImage = (id, patch, record = "type") => apply(replaceBlock(blocksRef.current, id, patch), { record });
  ops.replaceImage = (id) => { activeIdRef.current = id; setImageDialog({ replaceId: id, error: "" }); };
  ops.hrKey = (e, block) => {
    if (e.target !== e.currentTarget) return; // keys typed in an image caption belong to the caption
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); ops.move(block, e.key === "ArrowUp" ? -1 : 1, { key: block.id, pos: "start" }); return; }
    if (e.key === "Backspace" || e.key === "Delete") { e.preventDefault(); ops.removeBlock(block); }
    else if (e.key === "Enter") { e.preventDefault(); ops.afterBlock(block); }
    else if (e.key === "ArrowUp") { e.preventDefault(); sibling(block.id, -1); }
    else if (e.key === "ArrowDown") { e.preventDefault(); sibling(block.id, 1); }
  };

  ops.cell = (id, r, c, md) => apply(updateTableCell(blocksRef.current, id, r, c, md), { record: "type" });
  ops.cellKey = (e, block, r, c, el) => {
    if (e.nativeEvent.isComposing) return;
    const width = block.header.length;
    const last = block.rows.length - 1;
    const go = (row, col) => focusKey(`${block.id}:${row}:${col}`, "end");
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      ops.move(block, e.key === "ArrowUp" ? -1 : 1, { key: `${block.id}:${r}:${c}`, pos: "end" });
      return;
    }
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

  /* ---- drag a block by its grip: the line shows where it will land ---- */
  const onBlockDragOver = (e) => {
    if (!dragRef.current) return false;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const els = Array.from(rootRef.current?.querySelectorAll(":scope > [data-block-id]") || []);
    if (!els.length) return true;
    let el = els.find((x) => { const r = x.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
    const after = !el;
    if (!el) el = els[els.length - 1];
    const prev = dropRef.current;
    if (prev && (prev.el !== el || prev.after !== after)) prev.el.classList.remove("is-drop-before", "is-drop-after");
    el.classList.add(after ? "is-drop-after" : "is-drop-before");
    el.classList.remove(after ? "is-drop-before" : "is-drop-after");
    dropRef.current = { id: el.dataset.blockId, after, el };
    return true;
  };
  const onBlockDrop = (e) => {
    const id = dragRef.current;
    if (!id) return false;
    e.preventDefault();
    const target = dropRef.current;
    ops.dragEnd();
    const next = target && moveBlockTo(blocksRef.current, id, target.id, target.after);
    if (next) apply(next);
    return true;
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
  const deleteAcross = (insert = "") => {
    const sel = crossSelection();
    if (!sel) return false;
    const isText = (id) => registry.get(id)?.getAttribute?.("contenteditable") === "true";
    const startText = isText(sel.a);
    const endText = isText(sel.b);
    const head = startText ? mdBeforePoint(registry.get(sel.a), sel.range.startContainer, sel.range.startOffset) : { md: "", length: 0 };
    const tail = endText ? mdAfterPoint(registry.get(sel.b), sel.range.endContainer, sel.range.endOffset) : "";
    // Typing over a selection replaces it: the typed character goes where the selection began.
    const typed = startText ? insert : "";
    const res = removeBlockRange(blocksRef.current, sel.a, sel.b, head.md + typed, tail, { startText, endText, caret: head.length + typed.length });
    if (res) apply(res.blocks, { focus: res.focus });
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
    if (allSelRef.current) return; // inline marks need a real text selection inside one block
    let el = currentEditable();
    if (!el && activeIdRef.current) { const target = registry.get(activeIdRef.current); if (target?.getAttribute?.("contenteditable") === "true") { setCaret(target, "end"); el = target; } }
    if (el) applyInlineFormat(kind, el, () => window.prompt("Link URL", "https://"));
  };
  const applyColor = (patch) => {
    const picked = {};
    if (typeof patch.tc === "string" && patch.tc !== "default") picked.tc = patch.tc;
    if (typeof patch.bg === "string" && patch.bg !== "default") picked.bg = patch.bg;
    if (picked.tc || picked.bg) {
      lastColorRef.current = picked;
      saveLastColor(picked);
    }
    if (patch.ff !== undefined) setTypingFont(patch.ff === "default" ? null : patch.ff);
    setColorMenu(false);
    setFloatColor(false);
    setFontMenu(false);
    setSizeMenu(false);
    setFloatFont(false);
    if (allSelRef.current) { apply(colorAllBlocks(blocksRef.current, patch)); return; }
    let el = currentEditable();
    if (!el && activeIdRef.current) {
      const target = registry.get(activeIdRef.current);
      if (target?.getAttribute?.("contenteditable") === "true") el = target;
    }
    if (el) applyInlineColor(el, patch); else flash("Click into some text first");
  };

  // Ctrl+Shift+H: paint the selection with whichever colour (text or background) was picked last.
  const applyLastColor = () => {
    const last = lastColorRef.current;
    if (!last) { flash("Pick a text or background colour first"); return; }
    applyColor(last);
  };

  /* ---- select all: press 1 selects the block the cursor is in, press 2 selects the whole page; Delete / typing / cut / paste then act on all of it ---- */
  // Returns true when it selected the current block. Returns false when there is no block to narrow to, or the
  // block is already fully selected (or empty), so the caller escalates to the whole page.
  const selectCurrentBlock = () => {
    const el = currentEditable();
    if (!el) return false;
    const sel = window.getSelection();
    const full = document.createRange();
    full.selectNodeContents(el);
    if (full.collapsed) return false;
    if (sel.rangeCount) {
      const cur = sel.getRangeAt(0);
      const coversBlock = cur.compareBoundaryPoints(Range.START_TO_START, full) <= 0 && cur.compareBoundaryPoints(Range.END_TO_END, full) >= 0;
      if (coversBlock) return false;
    }
    sel.removeAllRanges();
    sel.addRange(full);
    setSlash(null);
    return true;
  };
  const selectEverything = () => {
    const root = rootRef.current;
    if (!root) return;
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(root);
    sel.removeAllRanges();
    sel.addRange(range);
    setSlash(null);
    setAll(true);
  };
  const replaceAll = (text) => {
    const para = makeBlock("paragraph", { md: text });
    setSlash(null);
    setAll(false);
    apply([para], { focus: { key: para.id, pos: "end" } });
  };
  const inPage = (target) => target === document.body || target === document.documentElement || Boolean(target.closest?.(".mdt-root"));
  live.keydown = (e) => {
    if (modeRef.current !== "edit" || imageDialogRef.current) return;
    const target = e.target instanceof Element ? e.target : document.body;
    if (!inPage(target)) return;
    const native = isNativeField(target);
    const mod = e.ctrlKey || e.metaKey;
    const k = String(e.key).toLowerCase();
    if (mod && !e.altKey && !e.shiftKey && k === "a") {
      if (native) {
        // inside a code block / caption / link box the first press lets the browser select just that field;
        // once the field is fully selected, the next press widens to the whole page.
        const full = typeof target.value === "string" && target.selectionStart === 0 && target.selectionEnd === target.value.length;
        if (!full) return;
      }
      // The hidden canvas also listens for Ctrl+A (select all shapes) and would swallow it, so claim it here first.
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      if (!native && !allSelRef.current && selectCurrentBlock()) return; // press 1: this block only
      selectEverything(); // press 2 (block already selected): the whole page
      return;
    }
    if (mod && !e.altKey && !e.shiftKey && (k === "f" || k === "h")) {
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      openFind(k === "h");
      return;
    }
    if (!allSelRef.current) return;
    if (native) { setAll(false); return; }
    if (e.isComposing) return;
    if (mod) { if (k === "z" || k === "y") setAll(false); return; } // copy / cut / paste arrive as their own events
    if (NAV_KEYS.has(e.key)) { setAll(false); return; }
    if (e.key === "Backspace" || e.key === "Delete" || e.key === "Enter") {
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      replaceAll("");
      return;
    }
    if (e.key.length === 1 && !e.altKey) {
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      replaceAll(e.key);
    }
  };
  const ownsClipboard = (e) => {
    if (!allSelRef.current || modeRef.current !== "edit" || imageDialogRef.current) return false;
    const target = e.target instanceof Element ? e.target : document.body;
    return inPage(target) && !isNativeField(target);
  };
  live.copy = (e) => {
    if (!ownsClipboard(e)) return;
    e.preventDefault(); e.stopPropagation();
    e.clipboardData.setData("text/plain", blocksToMarkdown(blocksRef.current));
    flash("Copied the whole page");
  };
  live.cut = (e) => {
    if (!ownsClipboard(e)) return;
    e.preventDefault(); e.stopPropagation();
    e.clipboardData.setData("text/plain", blocksToMarkdown(blocksRef.current));
    replaceAll("");
  };
  live.paste = (e) => {
    if (!ownsClipboard(e)) return;
    e.preventDefault(); e.stopPropagation();
    const text = (e.clipboardData.getData("text/plain") || "").replace(/\r\n?/g, "\n");
    setAll(false);
    if (!text) return;
    const code = detectPastedCode({ text, html: e.clipboardData.getData("text/html"), vscode: e.clipboardData.getData("vscode-editor-data") });
    const rootFont = mdtRootRef.current?.getAttribute("data-typing-font");
    const parsed = withTypingFont(blocksFromMarkdown(code?.multiline ? fenceCode(code.text ?? text, code.lang) : text), rootFont && isFontId(rootFont) ? rootFont : null);
    const last = parsed[parsed.length - 1];
    apply(parsed, { focus: { key: entryKey(last, false), pos: "end" } });
  };
  live.selection = () => {
    if (!allSelRef.current) return;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed || !rootRef.current?.contains(sel.anchorNode)) setAll(false);
  };
  useEffect(() => {
    if (!active) return undefined;
    const onKeyDown = (e) => live.keydown(e);
    const onCopy = (e) => live.copy(e);
    const onCut = (e) => live.cut(e);
    const onPaste = (e) => live.paste(e);
    const onSelection = () => live.selection();
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("copy", onCopy, true);
    window.addEventListener("cut", onCut, true);
    window.addEventListener("paste", onPaste, true);
    document.addEventListener("selectionchange", onSelection);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("copy", onCopy, true);
      window.removeEventListener("cut", onCut, true);
      window.removeEventListener("paste", onPaste, true);
      document.removeEventListener("selectionchange", onSelection);
    };
  }, [active, live]);

  /* ---- drag-select across blocks ----
     Every block is its own contentEditable, and the browser keeps a mouse selection that starts inside one of them
     inside it: dragging from one line into the next selected nothing more. Once a drag leaves the block it started
     in, the selection is set from the press point to the point under the pointer (a programmatic selection may span
     blocks). Typing, Backspace / Delete, cut and copy then act on it through crossSelection / deleteAcross. */
  useEffect(() => {
    const root = rootRef.current;
    if (!active || !root) return undefined;
    const editableHost = (node) => {
      const el = node && (node.nodeType === 1 ? node : node.parentElement);
      const host = el?.closest?.('[contenteditable="true"]');
      return host && root.contains(host) && host.closest("[data-block-id]") ? host : null;
    };
    const pointAt = (x, y) => {
      if (typeof document.caretPositionFromPoint === "function") {
        const p = document.caretPositionFromPoint(x, y);
        return p?.offsetNode ? { node: p.offsetNode, offset: p.offset } : null;
      }
      const r = document.caretRangeFromPoint?.(x, y);
      return r ? { node: r.startContainer, offset: r.startOffset } : null;
    };
    let drag = null;
    let frame = 0;
    let pending = null;
    const extend = () => {
      frame = 0;
      if (!drag || !pending) return;
      const { x, y } = pending;
      // Keep the pointer inside the page horizontally so the margins still pick the nearest line.
      const box = root.getBoundingClientRect();
      const point = pointAt(Math.min(Math.max(x, box.left + 1), box.right - 1), y);
      const host = point && editableHost(point.node);
      if (!host) return; // over a handle, a gap or an embed: keep the last good end point
      if (!drag.crossed && host === drag.host) return; // still inside one block: the browser's own selection is right
      drag.crossed = true;
      const sel = window.getSelection();
      try { sel?.setBaseAndExtent(drag.anchor.node, drag.anchor.offset, point.node, point.offset); } catch { /* node gone */ }
    };
    const onPointerDown = (e) => {
      drag = null;
      if (e.button !== 0 || e.pointerType === "touch" || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
      if (modeRef.current !== "edit") return;
      const host = editableHost(e.target);
      const anchor = host && pointAt(e.clientX, e.clientY);
      if (!anchor || !host.contains(anchor.node)) return;
      drag = { host, anchor, crossed: false };
    };
    const onPointerMove = (e) => {
      if (!drag) return;
      if (!(e.buttons & 1)) { drag = null; return; }
      pending = { x: e.clientX, y: e.clientY };
      if (!frame) frame = requestAnimationFrame(extend);
    };
    const onPointerUp = () => {
      if (drag?.crossed && pending) extend(); // the release point is the final end of the selection
      drag = null;
      pending = null;
    };
    root.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("pointercancel", onPointerUp, true);
    return () => {
      root.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerUp, true);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [active, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- keep the keyboard-highlighted "/" item inside the scrollable list ---- */
  const slashIndex = slash?.index;
  useLayoutEffect(() => {
    if (!slashKeyNavRef.current) return;
    slashKeyNavRef.current = false;
    slashMenuRef.current?.querySelector("button.is-on")?.scrollIntoView({ block: "nearest" });
  }, [slashIndex]);

  /* ---- Escape always closes the "/" menu, wherever focus is ---- */
  const slashOpen = Boolean(slash);
  useEffect(() => {
    if (!slashOpen) return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      setSlash(null);
      const id = activeIdRef.current;
      if (id && !document.activeElement?.isContentEditable) focusKey(id, "end");
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [slashOpen]);

  useEffect(() => {
    if (!floatColor) return undefined;
    const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setFloatColor(false); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [floatColor]);

  /* ---- toolbar menus close when you click elsewhere or press Escape ---- */
  useEffect(() => {
    if (!menu && !colorMenu && !fontMenu && !sizeMenu && !downloadMenu) return undefined;
    const close = () => { setMenu(false); setColorMenu(false); setFontMenu(false); setSizeMenu(false); setDownloadMenu(false); };
    const onDown = (e) => { if (!e.target.closest?.("[data-mdt-menu]")) close(); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("mousedown", onDown, true); document.removeEventListener("keydown", onKey, true); };
  }, [menu, colorMenu, fontMenu, sizeMenu, downloadMenu]);

  /* ---- make sure the web fonts are on hand before a menu previews them ---- */
  useEffect(() => {
    if (!fontMenu && !floatFont) return;
    MARKDOWN_FONTS.forEach((f) => document.fonts?.load(`16px ${f.css.split(",")[0]}`, "Aa").catch(() => {}));
  }, [fontMenu, floatFont]);

  /* the floating font menu closes on Escape like the colour one */
  useEffect(() => {
    if (!floatFont) return undefined;
    const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setFloatFont(false); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [floatFont]);
  useLayoutEffect(() => (floatTurn ? closeOnEscape(() => setFloatTurn(false)) : undefined), [floatTurn]);

  const convertActive = (spec) => {
    setMenu(false);
    setFloatTurn(false);
    const id = activeIdRef.current;
    const b = id && find(id);
    if (!b || !isTextBlock(b)) return;
    if (spec.type === "heading" && b.type === "heading" && b.level === spec.level) { convertTo(id, { type: "paragraph" }); return; }
    if (isSameList(b, spec)) { convertTo(id, { type: "paragraph" }); return; } // pressing the active list button again turns the item back into text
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
      if (k === "u" && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); format("underline"); return; }
      if (k === "k" && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); format("link"); return; }
      if (k === "x" && e.shiftKey) { e.preventDefault(); e.stopPropagation(); format("strike"); return; }
      if (k === "e" && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); format("code"); return; }
      if (k === "h" && e.shiftKey) { e.preventDefault(); e.stopPropagation(); applyLastColor(); return; }
    }
    if (!crossSelection()) return;
    if (e.key === "Backspace" || e.key === "Delete" || (!mod && (e.key === "Enter" || e.key.length === 1))) {
      e.preventDefault();
      e.stopPropagation();
      deleteAcross(!mod && e.key.length === 1 ? e.key : "");
    }
  };
  // The text of a selection that spans blocks, one block per line. Selection.toString() stops at the first block
  // when the selection crosses editable blocks, so each block's share of the range is read on its own.
  const crossText = (range) => {
    const parts = [];
    for (const el of rootRef.current?.querySelectorAll('[contenteditable="true"]') || []) {
      if (!el.closest("[data-block-id]") || !range.intersectsNode(el)) continue;
      const part = document.createRange();
      part.selectNodeContents(el);
      if (range.compareBoundaryPoints(Range.START_TO_START, part) > 0) part.setStart(range.startContainer, range.startOffset);
      if (range.compareBoundaryPoints(Range.END_TO_END, part) < 0) part.setEnd(range.endContainer, range.endOffset);
      parts.push(part.toString());
    }
    return parts.join("\n");
  };
  const onRootCut = (e) => {
    const sel = crossSelection();
    if (!sel) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", crossText(sel.range));
    deleteAcross();
  };
  const onRootCopy = (e) => {
    const sel = crossSelection();
    if (!sel) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", crossText(sel.range));
  };

  /* ---- find & replace ---- */
  const findTargets = () => {
    const keys = [];
    for (const b of blocksRef.current) {
      if (b.type === "table") {
        b.header.forEach((_, c) => keys.push(`${b.id}:-1:${c}`));
        b.rows.forEach((row, r) => b.header.forEach((_, c) => keys.push(`${b.id}:${r}:${c}`)));
      } else if (b.type === "code" || isTextBlock(b)) keys.push(b.id);
    }
    return keys.map((k) => registry.get(k)).filter(Boolean);
  };
  const computeMatches = () => {
    const out = [];
    if (!findQ) return out;
    for (const el of findTargets()) {
      if (el.tagName === "TEXTAREA") {
        const hay = findCs ? el.value : el.value.toLowerCase();
        const needle = findCs ? findQ : findQ.toLowerCase();
        for (let at = hay.indexOf(needle); at !== -1; at = hay.indexOf(needle, at + needle.length)) out.push({ el, area: true, start: at, end: at + needle.length });
      } else for (const range of textRangesIn(el, findQ, findCs)) out.push({ el, range });
    }
    return out;
  };
  const refreshFind = (move = 0, scroll = false) => {
    const matches = computeMatches();
    const index = matches.length ? wrapIndex(findIdxRef.current + move, matches.length) : -1;
    findIdxRef.current = Math.max(index, 0);
    paintMatches(matches.filter((m) => m.range).map((m) => m.range), matches[index]?.range);
    setFindInfo((prev) => (prev.count === matches.length && prev.index === index ? prev : { count: matches.length, index }));
    const current = matches[index];
    if (scroll && current) scrollWithin(editorScrollRef.current, current.range ? current.range.startContainer.parentElement : current.el, "center");
    return matches;
  };
  const stepFind = (dir) => { refreshFind(dir, true); };
  const replaceMatch = (m) => {
    if (m.area) {
      m.el.setRangeText(findR, m.start, m.end, "end");
      const id = m.el.closest("[data-block-id]")?.dataset.blockId;
      if (id) ops.setCode(id, { code: m.el.value });
      return;
    }
    m.el.focus();
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(m.range);
    if (findR) document.execCommand("insertText", false, findR); else document.execCommand("delete");
  };
  const replaceCurrent = () => {
    const matches = computeMatches();
    const m = matches[findInfo.index >= 0 ? findInfo.index : 0];
    if (!m) return;
    replaceMatch(m);
    findInputRef.current?.focus();
  };
  const replaceEvery = () => {
    const matches = computeMatches();
    if (!matches.length) return;
    for (let k = matches.length - 1; k >= 0; k -= 1) replaceMatch(matches[k]);
    flash(`Replaced ${matches.length} ${matches.length === 1 ? "match" : "matches"}`);
    findInputRef.current?.focus();
  };
  const openFind = (withReplace) => {
    const picked = window.getSelection()?.toString() || "";
    if (picked && !picked.includes("\n") && picked.length < 80) { setFindQ(picked); findIdxRef.current = 0; findScrollRef.current = true; }
    if (withReplace) setShowRepl(true);
    setFindOpen(true);
    window.requestAnimationFrame(() => { findInputRef.current?.focus(); findInputRef.current?.select(); });
  };
  const closeFind = () => {
    setFindOpen(false);
    clearMatches();
    const id = activeIdRef.current;
    if (id) focusKey(id, "end");
  };
  useEffect(() => {
    if (!findOpen || mode !== "edit") { clearMatches(); return; }
    const scroll = findScrollRef.current;
    findScrollRef.current = false;
    refreshFind(0, scroll);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [findOpen, findQ, findCs, blocks, mode]);
  useEffect(() => clearMatches, []);

  /* ---- keep the floating colour popover on screen: flip it above/below the toolbar, cap its height, nudge it sideways ---- */
  useLayoutEffect(() => {
    if (!floatColor || !floatBar) return undefined;
    const fit = () => {
      const wrap = floatColorWrapRef.current;
      const pop = floatColorsRef.current;
      if (!wrap || !pop) return;
      const a = wrap.getBoundingClientRect();
      const next = fitPopover({
        anchor: { left: a.left, right: a.right, top: a.top, bottom: a.bottom },
        popup: { width: pop.offsetWidth, height: Math.max(pop.offsetHeight, pop.scrollHeight) },
        viewport: { width: window.innerWidth, height: window.innerHeight },
        preferBelow: floatBar.top < 120,
      });
      setColorFit((prev) => (prev.below === next.below && prev.maxHeight === next.maxHeight && prev.dx === next.dx ? prev : next));
    };
    fit();
    const pop = floatColorsRef.current;
    const observer = typeof ResizeObserver === "function" && pop ? new ResizeObserver(fit) : null; // the custom picker grows the popover
    observer?.observe(pop);
    window.addEventListener("resize", fit);
    return () => { observer?.disconnect(); window.removeEventListener("resize", fit); };
  }, [floatColor, floatBar?.x, floatBar?.top, floatBar?.bottom]);

  /* ---- floating format toolbar over a text selection ---- */
  useEffect(() => {
    if (!active || mode !== "edit") { setFloatBar(null); setFloatColor(false); setFloatFont(false); setFloatTurn(false); return undefined; }
    let frame = 0;
    const update = () => {
      frame = 0;
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || sel.isCollapsed || allSelRef.current) { setFloatBar(null); setFloatColor(false); setFloatFont(false); setFloatTurn(false); return; }
      const range = sel.getRangeAt(0);
      const node = range.commonAncestorContainer;
      const el = (node.nodeType === 1 ? node : node.parentElement)?.closest('[contenteditable="true"]');
      if (!el || !rootRef.current?.contains(el)) { setFloatBar(null); return; }
      const r = range.getBoundingClientRect();
      if (!r.width && !r.height) { setFloatBar(null); return; }
      const next = { x: Math.round(r.left + r.width / 2), top: Math.round(r.top), bottom: Math.round(r.bottom) };
      setFloatBar((prev) => (prev && prev.x === next.x && prev.top === next.top ? prev : next));
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(update); };
    document.addEventListener("selectionchange", schedule);
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    return () => { document.removeEventListener("selectionchange", schedule); window.removeEventListener("scroll", schedule, true); window.removeEventListener("resize", schedule); if (frame) window.cancelAnimationFrame(frame); };
  }, [active, mode]);

  /* ---- links: the app shell reads text, anchors blocks, inserts links and reveals targets through the bridge ---- */
  const linkCaptureRef = useRef(null);
  live.link = {
    removeDrawing: (address) => {
      const block = blocksRef.current.find((item) => item.type === "code" && isDrawingCode(item.code) && parseEmbedCode(item.code).address === address);
      if (block) { ops.removeBlock(block); flushSave(); }
    },
    getText: () => (modeRef.current === "source" ? docRef.current.text : blocksToMarkdown(blocksRef.current)),
    /** Remembers the caret / selection before the picker steals focus. True when a text caret was found. */
    capture: () => {
      let el = currentEditable();
      if (!el && activeIdRef.current) { const target = registry.get(activeIdRef.current); if (target?.getAttribute?.("contenteditable") === "true") el = target; }
      const sel = window.getSelection();
      const range = el && sel?.rangeCount && el.contains(sel.getRangeAt(0).startContainer) ? sel.getRangeAt(0).cloneRange() : null;
      linkCaptureRef.current = el ? { el, range } : null;
      return Boolean(linkCaptureRef.current);
    },
    insertLink: (href, label) => {
      const cap = linkCaptureRef.current;
      linkCaptureRef.current = null;
      if (!cap?.el?.isConnected) return false;
      cap.el.focus();
      if (cap.range) { const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(cap.range); } else setCaret(cap.el, "end");
      return applyInlineLink(cap.el, href, label);
    },
    /** Gives the block that starts at `line` a link anchor and returns its id ("" when there is no such block). */
    anchorLine: (line) => {
      const text = live.link.getText();
      const targets = listLinkTargets(text);
      const target = targets.find((t) => t.line === line);
      if (!target) return "";
      if (target.anchorId) return target.anchorId;
      if (modeRef.current === "source") {
        const res = ensureAnchor(text, line);
        docRef.current = withMarkdownText(docRef.current, res.text);
        setSourceText(collapseDataImages(res.text, imgStore));
        queueSave(res.text);
        return res.id;
      }
      // Same order as listLinkTargets, so the n-th target is the n-th linkable block. Edited in place: block ids and the caret stay.
      const linkable = blocksRef.current.filter((b) => b.type === "heading" || b.type === "code" || b.type === "table" || (b.type === "paragraph" && b.md.trim()));
      const block = linkable[targets.indexOf(target)];
      if (block && block.type === target.type) {
        const res = ensureBlockAnchor(blocksRef.current, block.id);
        if (res.anchor) apply(res.blocks, { record: null });
        return res.anchor;
      }
      const res = ensureAnchor(text, line);
      apply(blocksFromMarkdown(res.text), { record: null });
      return res.id;
    },
    reveal: (part) => {
      if (!part || part.kind !== "block") return false;
      const block = blocksRef.current.find((b) => b.anchor === part.id);
      const el = block && rootRef.current?.querySelector(`[data-block-id="${block.id}"]`);
      return flashElement(el);
    },
  };
  useEffect(() => registerMarkdownEditor({
    getText: () => live.link.getText(),
    capture: () => live.link.capture(),
    insertLink: (href, label) => live.link.insertLink(href, label),
    anchorLine: (line) => live.link.anchorLine(line),
    reveal: (part) => live.link.reveal(part),
    removeDrawing: (address) => live.link.removeDrawing(address),
    focusDrawing: (address) => rootRef.current?.querySelector(`[data-drawing="${address}"]`)?.focus({ preventScroll: true }),
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const part = takePendingReveal(tabId);
    if (!part) return undefined;
    const t = window.setTimeout(() => live.link.reveal(part), 250); // after the first paint of the freshly opened tab
    return () => window.clearTimeout(t);
  }, [tabId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // mark links whose target is gone
    rootRef.current?.querySelectorAll('a[href^="sketchizi://"]').forEach((a) => a.setAttribute("data-link-status", linkStatus?.(a.getAttribute("href")) || "ok"));
  });

  /* ---- source toggle ---- */
  const toggleSource = useCallback(() => {
    flushSave();
    if (modeRef.current === "edit") {
      const text = blocksToMarkdown(blocksRef.current);
      docRef.current = { ...withMarkdownText(docRef.current, text), viewMode: "source" };
      setSourceText(collapseDataImages(text, imgStore));
      modeRef.current = "source";
      setMode("source");
    } else {
      const full = expandDataImages(sourceText, imgStore);
      const next = blocksFromMarkdown(full);
      docRef.current = { ...withMarkdownText(docRef.current, full), viewMode: "edit" };
      blocksRef.current = next;
      undoRef.current = [];
      redoRef.current = [];
      setBlocks(next);
      modeRef.current = "edit";
      setMode("edit");
    }
    setSlash(null);
    setAll(false);
    setFindOpen(false);
    onChangeRef.current?.(docRef.current);
  }, [flushSave, sourceText, imgStore, setAll]);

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
      queueSave(expandDataImages(el.value, imgStore));
    } else if (event.key === "Enter" && !event.shiftKey && !event.metaKey && !event.ctrlKey && el.selectionStart === el.selectionEnd) {
      const result = continueListOnEnter(el.value, el.selectionStart);
      if (result) {
        event.preventDefault();
        el.value = result.value;
        el.setSelectionRange(result.caret, result.caret);
        setSourceText(result.value);
        queueSave(expandDataImages(result.value, imgStore));
      }
    }
  };

  /* ---- derived ---- */
  // Focus mode: the HUD dock (rendered by App) holds an empty slot beside the focus button; the outline / minimap buttons are portalled into it.
  useLayoutEffect(() => {
    if (!isZen) { setZenToolsSlot(null); return undefined; }
    let frame = 0;
    const find = () => {
      const slot = document.querySelector("[data-md-zen-tools]");
      if (slot) setZenToolsSlot(slot); else frame = window.requestAnimationFrame(find);
    };
    find();
    return () => { if (frame) window.cancelAnimationFrame(frame); };
  }, [isZen]);
  const deferredBlocks = useDeferredValue(blocks);
  const labels = useMemo(() => listLabels(blocks), [blocks]);
  const outline = useMemo(() => outlineFromBlocks(deferredBlocks, plainOf), [deferredBlocks]);
  const guides = useMemo(() => outlineGuides(outline.map((h) => h.level)), [outline]);
  const outlinePosition = Math.max(1, outline.findIndex((h) => h.id === outlineActive) + 1); // which heading is being read (1-based)
  // Outline scroll-spy: the last heading that has reached the top of the page area is the one being read.
  useEffect(() => {
    if (!showOutline || mode !== "edit") return undefined;
    const scroller = editorScrollRef.current;
    if (!scroller || !outline.length) { setOutlineActive(null); return undefined; }
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = scroller.getBoundingClientRect().top + 40;
      let current = outline[0].id;
      for (const item of outline) {
        const el = registry.get(item.id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= line) current = item.id; else break;
      }
      // At the very bottom the last headings can't reach the top line (the page has no more room to scroll), so the
      // last heading wins once the page is scrolled all the way down.
      if (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= 2) current = outline[outline.length - 1].id;
      setOutlineActive((prev) => (prev === current ? prev : current));
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(update); };
    update();
    scroller.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [showOutline, mode, outline, registry]);
  // Keep the editor pinned to its frame. Focusing or revealing an element can scroll the app's outer overflow:hidden
  // containers (the canvas region, .app, body) by the title-bar height, which lifts the whole editor and leaves an empty
  // band under the bottom bar. Only the page area (.mdt-editor) is meant to scroll, so put every ancestor back at 0.
  useEffect(() => {
    const root = mdtRootRef.current;
    if (!root) return undefined;
    const ancestors = [];
    for (let el = root.parentElement; el; el = el.parentElement) ancestors.push(el);
    const reset = (el) => { if (el.scrollTop || el.scrollLeft) { el.scrollTop = 0; el.scrollLeft = 0; } };
    const listeners = ancestors.map((el) => {
      const onScroll = () => reset(el);
      el.addEventListener("scroll", onScroll, { passive: true });
      reset(el);
      return [el, onScroll];
    });
    return () => listeners.forEach(([el, onScroll]) => el.removeEventListener("scroll", onScroll));
  }, []);
  const activeBlock = blocks.find((b) => b.id === activeId);
  const activeLabel = activeBlock ? (BLOCK_TYPES.find((t) => {
    const s = t.spec;
    return s.type === activeBlock.type && (s.type !== "quote" || Boolean(s.callout) === Boolean(activeBlock.callout)) && (s.type !== "heading" || s.level === activeBlock.level)
      && (s.type !== "li" || (s.ordered === activeBlock.ordered && (s.checked === null) === (activeBlock.checked === null)));
  })?.label ?? (activeBlock.type === "code" ? (isDrawingCode(activeBlock.code) ? "Drawing" : "Code") : activeBlock.type === "table" ? "Table" : activeBlock.type === "image" ? "Image" : "Text")) : "Text";
  const copyText = (what, text) => navigator.clipboard?.writeText(text).then(() => flash(`${what} copied`)).catch(() => flash("Copy failed"));
  const fullText = () => (modeRef.current === "source" ? expandDataImages(sourceText, imgStore) : blocksToMarkdown(blocksRef.current));
  // Notion turns pasted Markdown into real blocks, so "export" is one click here and one Ctrl/Cmd+V there.
  const embedPictures = async (text) => resolveDiagramPictures(collectDiagramCodes(parseMarkdownBlocks(text)), getLinkHost());
  // Outside this page a drawing is only a picture, which any Markdown reader shows.
  const downloadMarkdown = async () => {
    const text = fullText();
    const codes = collectDiagramCodes(parseMarkdownBlocks(text)).filter(isDrawingCode);
    const pictures = await resolveDiagramPictures(codes, getLinkHost()), images = new Map();
    for (const [code, picture] of pictures) images.set(parseEmbedCode(code).address, picture ? await svgToPngDataUri(picture.svg) : "");
    const title = markdownFileName(docRef.current.title);
    downloadText(title, codes.length ? drawingsAsImages(text, images) : text, "text/markdown");
  };
  const exportHtml = async () => {
    const text = fullText();
    const pictures = await embedPictures(text);
    downloadText(markdownFileName(docRef.current.title).replace(/\.md$/, ".html"), markdownToHtmlDocument(docRef.current.title, text, fontSize, pictures), "text/html");
  };
  // One click here, one Ctrl/Cmd+V in Notion: the clipboard carries rich HTML (diagrams as PNG data: URIs, embedded pictures,
  // lists, tables, code) next to a Markdown text fallback. Nothing is downloaded.
  const copyForNotion = async () => {
    if (!navigator.clipboard?.writeText) { flash("Copy failed"); return; }
    const text = fullText();
    const pictures = await embedPictures(text);
    const pngs = new Map();
    await Promise.all([...pictures].map(async ([code, picture]) => {
      if (!hasPicture(picture)) return;
      const uri = await svgToPngDataUri(picture.svg);
      if (uri) pngs.set(code, uri);
    }));
    const { markdown } = markdownToNotion(text, { pictures });
    const { html, images, diagramsEmbedded, diagramsMissing } = markdownToNotionHtml(text, { pictures, pngs });
    const total = collectDiagramCodes(parseMarkdownBlocks(text)).length;
    let rich = false;
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
        await navigator.clipboard.write([new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([markdown], { type: "text/plain" }),
        })]);
        rich = true;
      }
    } catch { rich = false; }
    if (!rich) {
      try { await navigator.clipboard.writeText(markdown); } catch { flash("Copy failed"); return; }
    }
    const notes = [];
    if (rich && (images || diagramsEmbedded)) notes.push(`${images + diagramsEmbedded} picture${images + diagramsEmbedded === 1 ? "" : "s"} included`);
    if (!rich && (images || total)) notes.push("this browser cannot copy pictures, so they are left as text placeholders");
    if (rich && diagramsMissing) notes.push(`${diagramsMissing} diagram${diagramsMissing === 1 ? "" : "s"} had no picture to export`);
    flash(`Copied for Notion: paste it into a page${notes.length ? ` (${notes.join("; ")})` : ""}`);
  };
  const items = slash ? menuItems(slash) : [];
  // The selection toolbar's font list opens on whichever side has room (the app header covers the top ~110px) and scrolls if still too tall.
  const fontMenuFit = (() => {
    if (!floatBar) return { below: false, maxHeight: 340 };
    const need = Math.min(340, (MARKDOWN_FONTS.length + 1) * 40 + 12);
    const spaceAbove = floatBar.top - 110;
    const spaceBelow = window.innerHeight - floatBar.bottom - 80;
    const below = spaceAbove < need && spaceBelow > spaceAbove;
    return { below, maxHeight: Math.max(160, Math.min(340, below ? spaceBelow : spaceAbove)) };
  })();

  // Scrolls only the page area. Element.scrollIntoView also scrolls every outer container, which pushed the whole editor
  // (outline, bottom bar) up by the header's height when an outline entry was clicked.
  const jumpTo = (id) => scrollWithin(editorScrollRef.current, registry.get(id), "start");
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
    { id: "underline", label: "Underline (Ctrl/Cmd+U)", icon: ICONS.underline },
    { id: "strike", label: "Strikethrough (Ctrl/Cmd+Shift+X)", icon: ICONS.strike },
    { id: "code", label: "Inline code (Ctrl/Cmd+E)", icon: ICONS.code },
    { id: "link", label: "Link (Ctrl/Cmd+K)", icon: ICONS.link },
  ];
  const LIST_TOOLS = [
    { id: "bullet", label: "Bulleted list (- )", icon: ICONS.listBullet, spec: BLOCK_TYPES.find((t) => t.id === "bullet").spec },
    { id: "number", label: "Numbered list (1. )", icon: ICONS.listNumber, spec: BLOCK_TYPES.find((t) => t.id === "number").spec },
    { id: "todo", label: "To-do list ([] )", icon: ICONS.listTodo, spec: BLOCK_TYPES.find((t) => t.id === "todo").spec },
  ];
  const keepSelection = (e) => e.preventDefault();

  return (
    <div ref={mdtRootRef} spellCheck={!ownSpelling} inert={inertAttr(behind)} className={`mdt-root ${narrowPage ? "" : "has-dock "}${isDarkTheme ? "is-dark" : "is-light"}${showMinimap && mode === "edit" ? " has-minimap" : ""}${behind ? " is-behind" : ""}`} data-typing-font={typingFont || undefined} style={fontSize === MD_FONT_DEFAULT ? undefined : { "--mdt-fs": `${fontSize}px` }} data-testid="markdown-tab" aria-label="Markdown page">
      {topBanner}
      <div className="mdt-body">
        {showOutline && (
          <nav className="mdt-outline" aria-label="Document outline">
            <div className="mdt-outline-head">
              <span className="mdt-outline-title">Outline</span>
              {outline.length > 0 && <span className="mdt-outline-count" aria-label={`Heading ${outlinePosition} of ${outline.length}`} title={`Heading ${outlinePosition} of ${outline.length}`}>{outlinePosition}/{outline.length}</span>}
            </div>
            {outline.length === 0 ? (
              <div className="mdt-outline-empty">
                <Icon size={22}>{ICONS.outline}</Icon>
                <strong>No headings yet</strong>
                <span>Start a line with # (or press / and pick a heading) and it shows up here.</span>
              </div>
            ) : (
              <ol className="mdt-outline-list">
                {outline.map((item, n) => {
                  const g = guides[n];
                  const active = item.id === outlineActive;
                  return (
                    <li key={item.id} className={`mdt-ol-row lv-${Math.min(g.depth, 3)}${active ? " is-active" : ""}`} style={{ "--d": g.depth }}>
                      {g.elbow && <span className="mdt-ol-elbow" aria-hidden="true" />}
                      {g.lines.map((ln) => <span key={`${ln.c}-${ln.kind}`} className={`mdt-ol-line ${ln.kind}`} style={{ "--c": ln.c }} aria-hidden="true" />)}
                      <span className="mdt-ol-dot" aria-hidden="true" />
                      <button
                        type="button" className="mdt-outline-item"
                        aria-current={active ? "location" : undefined} title={item.text}
                        onClick={() => { if (mode === "edit") { setOutlineActive(item.id); jumpTo(item.id); } }}
                      >
                        <span className="mdt-outline-text">{item.text || "(empty heading)"}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </nav>
        )}
        {showOutline && <OutlineDivider />}
        {mode === "edit" ? (
          <div className="mdt-editor-wrap">
          <div
            ref={editorScrollRef} className="mdt-editor"
            onDragOver={(e) => { if (onBlockDragOver(e)) return; if (Array.from(e.dataTransfer?.types || []).includes("Files")) e.preventDefault(); }}
            onDrop={(e) => {
              if (onBlockDrop(e)) return;
              const files = Array.from(e.dataTransfer?.files || []).filter(isImageFile);
              if (!files.length) return;
              e.preventDefault();
              handleImageFiles(files, { anchorId: e.target.closest?.("[data-block-id]")?.dataset.blockId || null });
            }}
          >
            <article
              ref={rootRef} className={`mdt-paper mdt-doc${allSelected ? " is-all-selected" : ""}`} data-testid="markdown-editor"
              onKeyDownCapture={onRootKeyDownCapture} onCut={onRootCut} onCopy={onRootCopy} onMouseDown={() => { if (allSelRef.current) setAll(false); }}
              onClick={(event) => {
                // Documents opened from Notion: a link to a Notion page (a sub-page, or a page linked in the text) opens
                // that page here as its own synced tab. Ctrl/⌘-click opens it in Notion instead.
                const anyLink = (onOpenNotionLink || onOpenExternalLink) && event.target instanceof Element ? event.target.closest("a[href]") : null;
                const notionLink = anyLink && /^https?:\/\/([a-z0-9-]+\.)*(notion\.so|notion\.site|notion\.com)\/\S*?[0-9a-f]{32}/i.test(anyLink.getAttribute("href").replace(/-/g, "")) ? anyLink : null;
                if (notionLink) {
                  event.preventDefault();
                  const href = notionLink.getAttribute("href");
                  if (event.metaKey || event.ctrlKey) window.open(href, "_blank", "noopener,noreferrer");
                  else onOpenNotionLink(href);
                  return;
                }
                // Any other web link (a site, a bookmark, a PDF or file stored in Notion) opens in a new browser tab.
                if (anyLink && onOpenExternalLink && /^https?:\/\//i.test(anyLink.getAttribute("href") || "")) {
                  event.preventDefault();
                  onOpenExternalLink(anyLink.getAttribute("href"));
                  return;
                }
                const link = event.target instanceof Element ? event.target.closest('a[href^="sketchizi://"]') : null;
                if (!link || !onOpenLink) return;
                event.preventDefault();
                onOpenLink(link.getAttribute("href"));
              }}
              onDoubleClick={(event) => {
                const img = event.target instanceof Element ? event.target.closest("img") : null;
                if (!img || !img.getAttribute("src")) return;
                event.preventDefault();
                window.getSelection?.()?.removeAllRanges();
                setLightbox({ src: img.currentSrc || img.src, alt: img.getAttribute("alt") || "" });
              }}
            >
              {blocks.map((block) => (
                <BlockView key={`${block.id}:${block.type}${block.level || ""}`} block={block} label={labels.get(block.id)} ops={ops} registry={registry} theme={theme} />
              ))}
              {isEmptyPage(blocks) && <EmptyGuide onStart={startFromGuide} />}
              <div className="mdt-tail" onMouseDown={(e) => { e.preventDefault(); focusEnd(); }} aria-hidden="true" />
            </article>
            {backlinks?.length > 0 && (
              <footer className="mdt-linkedfrom" aria-label="Linked from">
                <span className="mdt-linkedfrom-label">Linked from</span>
                {backlinks.map((item) => (
                  <button key={item.key} type="button" className="mdt-linkedfrom-chip" onClick={() => onOpenLink?.(item.address)}>{item.label}</button>
                ))}
              </footer>
            )}
          </div>
          {showMinimap && mode === "edit" && <MarkdownMinimap editorRef={editorScrollRef} articleRef={rootRef} rootRef={mdtRootRef} version={deferredBlocks} theme={theme} />}
          </div>
        ) : (
          <div className="mdt-pane mdt-source-pane">
            <textarea
              className="mdt-source" value={sourceText} aria-label="Markdown source" placeholder="Write Markdown here…"
              onChange={(e) => { setSourceText(e.target.value); queueSave(expandDataImages(e.target.value, imgStore)); }} onKeyDown={onSourceKeyDown}
            />
          </div>
        )}
      </div>

      {floatBar && mode === "edit" && !imageDialog && (
        <div
          className="mdt-float" role="toolbar" aria-label="Format selection" onMouseDown={keepSelection}
          style={{ left: Math.max(180, Math.min(floatBar.x, window.innerWidth - 180)), ...(floatBar.top < 120 ? { top: floatBar.bottom + 8 } : { top: floatBar.top - 8, transform: "translate(-50%, -100%)" }) }}
        >
          <div className="mdt-float-colorwrap" data-mdt-menu>
            <button type="button" className={`mdt-btn mdt-btn-text mdt-float-turn ${floatTurn ? "is-on" : ""}`} onClick={() => { setFloatColor(false); setFloatFont(false); setFloatTurn((v) => !v); }} aria-haspopup="menu" aria-expanded={floatTurn} title="Turn into…">
              <span>{activeLabel}</span><Icon size={10}>{ICONS.chevron}</Icon>
            </button>
            {floatTurn && (
              <div role="menu" aria-label="Turn into" className={`mdt-float-colors mdt-float-fonts mdt-float-turns ${fontMenuFit.below ? "is-below" : ""}`} style={{ maxHeight: fontMenuFit.maxHeight }}>
                {BLOCK_TYPES.map((t) => <button key={t.id} type="button" role="menuitem" onClick={() => convertActive(t.spec)}><span>{t.label}</span></button>)}
              </div>
            )}
          </div>
          <span className="mdt-sep" aria-hidden="true" />
          {tools.map((tool) => (
            <button key={tool.id} type="button" className="mdt-btn" title={tool.label} aria-label={tool.label} onClick={() => format(tool.id)}><Icon size={15}>{tool.icon}</Icon></button>
          ))}
          <span className="mdt-sep" aria-hidden="true" />
          <div className="mdt-float-colorwrap" data-mdt-menu>
            <button type="button" className={`mdt-btn mdt-btn-color ${floatFont ? "is-on" : ""}`} onClick={() => { setFloatColor(false); setFloatTurn(false); setFloatFont((v) => !v); }} aria-haspopup="menu" aria-expanded={floatFont} title="Font" aria-label="Font">
              <span className="mdt-font-aa">Aa</span><Icon size={10}>{ICONS.chevron}</Icon>
            </button>
            {floatFont && (
              <div role="menu" aria-label="Fonts" className={`mdt-float-colors mdt-float-fonts ${fontMenuFit.below ? "is-below" : ""}`} style={{ maxHeight: fontMenuFit.maxHeight }}>
                <button type="button" role="menuitem" onClick={() => applyColor({ ff: "default" })}><span style={{ fontFamily: "var(--mdt-page)" }}>IBM Plex Mono</span><small className="mdt-font-note">Default</small></button>
                {MARKDOWN_FONTS.map((f) => (
                  <button key={f.id} type="button" role="menuitem" onClick={() => applyColor({ ff: f.id })}><span style={{ fontFamily: f.css }}>{f.label}</span>{typingFont === f.id && <i className="mdt-font-check" aria-hidden="true">✓</i>}</button>
                ))}
              </div>
            )}
          </div>
          <div className="mdt-float-colorwrap" data-mdt-menu ref={floatColorWrapRef}>
            <button type="button" className={`mdt-btn mdt-btn-color ${floatColor ? "is-on" : ""}`} onClick={() => { setFloatFont(false); setFloatTurn(false); setFloatColor((v) => !v); }} aria-haspopup="menu" aria-expanded={floatColor} title="Text & background color" aria-label="Text and background color">
              <Icon size={15}>{ICONS.color}</Icon><Icon size={10}>{ICONS.chevron}</Icon>
            </button>
            {floatColor && (
              <div
                ref={floatColorsRef} role="menu" aria-label="Colors"
                className={`mdt-float-colors is-fitted ${colorFit.below ? "is-below" : ""}`}
                style={{ transform: `translateX(calc(-50% + ${colorFit.dx}px))`, ...(colorFit.maxHeight ? { maxHeight: colorFit.maxHeight, overflowY: "auto" } : null) }}
              >
                <div className="mdt-color-title">Text</div>
                <div className="mdt-float-swatches">
                  {[{ id: "default", label: "Default" }, ...MARKDOWN_COLORS].map((c) => (
                    <button key={`t-${c.id}`} type="button" role="menuitem" className="mdt-swatch" data-tc={c.id} title={`Text: ${c.label}`} aria-label={`Text color ${c.label}`} onClick={() => applyColor({ tc: c.id })}>A</button>
                  ))}
                </div>
                <CustomColor kind="tc" onApply={(hex) => applyColor({ tc: hex })} />
                <div className="mdt-color-title">Background</div>
                <div className="mdt-float-swatches">
                  {[{ id: "default", label: "Default" }, ...MARKDOWN_COLORS].map((c) => (
                    <button key={`b-${c.id}`} type="button" role="menuitem" className="mdt-swatch" data-bg={c.id} title={`Background: ${c.label}`} aria-label={`Background color ${c.label}`} onClick={() => applyColor({ bg: c.id })}>A</button>
                  ))}
                </div>
                <CustomColor kind="bg" onApply={(hex) => applyColor({ bg: hex })} />
              </div>
            )}
          </div>
        </div>
      )}

      {findOpen && mode === "edit" && (
        <div className="mdt-find" role="search" aria-label="Find and replace">
          <div className="mdt-find-row">
            <button type="button" className={`mdt-btn mdt-find-toggle ${showRepl ? "is-on" : ""}`} onClick={() => setShowRepl((v) => !v)} aria-pressed={showRepl} aria-label="Toggle replace" title="Replace (Ctrl/Cmd+H)"><Icon size={13}>{ICONS.chevron}</Icon></button>
            <input
              ref={findInputRef} className="mdt-find-input" value={findQ} placeholder="Find" aria-label="Find" spellCheck={false}
              onChange={(e) => { findIdxRef.current = 0; findScrollRef.current = true; setFindQ(e.target.value); }}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); stepFind(e.shiftKey ? -1 : 1); }
                else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeFind(); }
              }}
            />
            <span className="mdt-find-count" role="status" aria-live="polite">{findQ ? (findInfo.count ? `${findInfo.index + 1} / ${findInfo.count}` : "No results") : ""}</span>
            <button type="button" className={`mdt-btn mdt-btn-text ${findCs ? "is-on" : ""}`} onClick={() => { findScrollRef.current = true; setFindCs((v) => !v); }} aria-pressed={findCs} title="Match case" aria-label="Match case">Aa</button>
            <button type="button" className="mdt-btn" onClick={() => stepFind(-1)} disabled={!findInfo.count} aria-label="Previous match" title="Previous (Shift+Enter)"><Icon size={14}>{ICONS.up}</Icon></button>
            <button type="button" className="mdt-btn" onClick={() => stepFind(1)} disabled={!findInfo.count} aria-label="Next match" title="Next (Enter)"><Icon size={14}>{ICONS.down}</Icon></button>
            <button type="button" className="mdt-btn" onClick={closeFind} aria-label="Close find" title="Close (Esc)"><Icon size={14}>{ICONS.close}</Icon></button>
          </div>
          {showRepl && (
            <div className="mdt-find-row">
              <input
                className="mdt-find-input" value={findR} placeholder="Replace with" aria-label="Replace with" spellCheck={false}
                onChange={(e) => setFindR(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); replaceCurrent(); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeFind(); } }}
              />
              <button type="button" className="mdt-btn mdt-btn-text" onClick={replaceCurrent} disabled={!findInfo.count}>Replace</button>
              <button type="button" className="mdt-btn mdt-btn-text" onClick={replaceEvery} disabled={!findInfo.count}>All</button>
            </div>
          )}
        </div>
      )}

      {slash && items.length > 0 && (
        <div ref={slashMenuRef} className="mdt-slash" role="listbox" aria-label={slash.kind === "at" ? "Insert date" : "Insert block"} onMouseDown={keepSelection} style={{ left: Math.max(8, Math.min(slash.x, window.innerWidth - 268)), top: Math.min(slash.y, window.innerHeight - 320) }}>
          {items.map((item, i) => (
            <button key={item.id} type="button" role="option" aria-selected={i === slash.index} className={i === slash.index ? "is-on" : ""} onMouseDown={(e) => { e.preventDefault(); chooseSlash(item); }} onMouseEnter={() => setSlash((s) => s && { ...s, index: i })}>
              <span>{item.label}</span><kbd>{item.hint}</kbd>
            </button>
          ))}
        </div>
      )}

      {lightbox && <ImageLightbox src={lightbox.src} alt={lightbox.alt} onClose={closeLightbox} />}

      {imageDialog && (
        <ImagePicker
          busy={imageBusy} error={imageDialog.error} onClose={closeImageDialog}
          onFiles={(files) => handleImageFiles(files, { replaceId: imageDialog.replaceId })}
          onLink={(src) => { const replaceId = imageDialog.replaceId; setImageDialog(null); insertImages([{ src, alt: "" }], replaceId); }}
        />
      )}

      {isZen && narrowPage && zenToolsSlot && createPortal( /* wider windows: NotebookDock has them */
        <>
          <button type="button" className={`sk-zen-pill sk-zen-tool${zenOutlineOpen ? " is-on" : ""}`} onClick={() => setZenOutlineOpen((v) => !v)} title="Outline" aria-label="Toggle outline" aria-pressed={zenOutlineOpen} data-testid="markdown-zen-outline-toggle"><Icon size={16}>{ICONS.outline}</Icon></button>
          {mode === "edit" && <button type="button" className={`sk-zen-pill sk-zen-tool${zenMinimapOpen ? " is-on" : ""}`} onClick={() => setZenMinimapOpen((v) => !v)} title="Minimap" aria-label="Toggle minimap" aria-pressed={zenMinimapOpen} data-testid="markdown-zen-minimap-toggle"><Icon size={16}>{ICONS.minimap}</Icon></button>}
          {/* The top bar is hidden in focus mode, so Save to Notion stays reachable from the dock. */}
          <button type="button" className="sk-zen-pill sk-zen-tool" onClick={() => setNotionDialog((current) => current || { resume: null })} title="Save to Notion" aria-label="Save to Notion" data-testid="markdown-zen-save-to-notion"><span className="desktop-app-notion-glyph" aria-hidden="true" /></button>
        </>,
        zenToolsSlot,
      )}
      {isZen && <div key="zen-hint" className="mdt-zen-hint" role="status">Focus mode · press Esc or Alt+Z to exit</div>}
      {narrowPage ? ( /* a phone: every tool in one row that scrolls */
        <div className="mdt-bar mdt-status" role="toolbar" aria-label="Markdown formatting">
          <div className="mdt-bar-main">
            <div className="mdt-bar-tools">
              {mode === "edit" ? (
                <>
                  {/* editing, left to right: history -> what the block is -> how the text looks -> what to insert */}
                  <div className="mdt-cluster" role="group" aria-label="History">
                    <button type="button" className="mdt-btn" title="Undo (Ctrl/Cmd+Z)" aria-label="Undo" onMouseDown={keepSelection} onClick={undo}><Icon>{ICONS.undo}</Icon></button>
                    <button type="button" className="mdt-btn" title="Redo (Ctrl/Cmd+Shift+Z)" aria-label="Redo" onMouseDown={keepSelection} onClick={redo}><Icon>{ICONS.redo}</Icon></button>
                  </div>
                  <div className="mdt-cluster" role="group" aria-label="Block type and lists">
                    <div className="mdt-menu-wrap" data-mdt-menu>
                      <button type="button" className="mdt-btn mdt-btn-text" onMouseDown={keepSelection} onClick={() => { setDownloadMenu(false); setColorMenu(false); setFontMenu(false); setSizeMenu(false); setMenu((v) => !v); }} aria-haspopup="menu" aria-expanded={menu} title="Turn into…">
                        <span>{activeLabel}</span><Icon size={12}>{ICONS.chevron}</Icon>
                      </button>
                      {menu && (
                        <div className="mdt-menu" role="menu">
                          {BLOCK_TYPES.map((t) => (
                            <button key={t.id} type="button" role="menuitem" onMouseDown={keepSelection} onClick={() => convertActive(t.spec)}>
                              <span>{t.label}</span><kbd>{t.hint}</kbd>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    {LIST_TOOLS.map((tool) => {
                      const on = isSameList(activeBlock, tool.spec);
                      return <button key={tool.id} type="button" className={`mdt-btn${on ? " is-on" : ""}`} title={tool.label} aria-label={tool.label} aria-pressed={on} data-testid={`markdown-list-${tool.id}`} onMouseDown={keepSelection} onClick={() => convertActive(tool.spec)}><Icon>{tool.icon}</Icon></button>;
                    })}
                  </div>
                  <div className="mdt-cluster" role="group" aria-label="Text formatting">
                    {tools.map((tool) => (
                      <button key={tool.id} type="button" className="mdt-btn" title={tool.label} aria-label={tool.label} onMouseDown={keepSelection} onClick={() => format(tool.id)}><Icon>{tool.icon}</Icon></button>
                    ))}
                  </div>
                  <div className="mdt-cluster" role="group" aria-label="Font, size and color">
                    <div className="mdt-menu-wrap" data-mdt-menu>
                      <button type="button" className="mdt-btn mdt-btn-text mdt-btn-font" onMouseDown={keepSelection} onClick={() => { setDownloadMenu(false); setMenu(false); setColorMenu(false); setSizeMenu(false); setFontMenu((v) => !v); }} aria-haspopup="menu" aria-expanded={fontMenu} title="Font" aria-label="Font">
                        <span className="mdt-font-aa">Aa</span><Icon size={11}>{ICONS.chevron}</Icon>
                      </button>
                      {fontMenu && (
                        <div className="mdt-menu mdt-font-menu" role="menu" aria-label="Fonts">
                          <button type="button" role="menuitem" onMouseDown={keepSelection} onClick={() => applyColor({ ff: "default" })}><span style={{ fontFamily: "var(--mdt-page)" }}>IBM Plex Mono</span><small className="mdt-font-note">Default</small></button>
                          {MARKDOWN_FONTS.map((f) => (
                            <button key={f.id} type="button" role="menuitem" onMouseDown={keepSelection} onClick={() => applyColor({ ff: f.id })}>
                              <span style={{ fontFamily: f.css }}>{f.label}</span>{typingFont === f.id && <i className="mdt-font-check" aria-hidden="true">✓</i>}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="mdt-menu-wrap" data-mdt-menu>
                      <button type="button" className={`mdt-btn mdt-btn-text mdt-btn-size${sizeMenu ? " is-on" : ""}`} onClick={() => { setDownloadMenu(false); setMenu(false); setColorMenu(false); setFontMenu(false); setSizeMenu((v) => !v); }} aria-haspopup="dialog" aria-expanded={sizeMenu} title="Text size (headings scale with it)" aria-label={`Text size, ${fontSize} pixels`}>
                        <span className="mdt-size-value">{fontSize}</span><Icon size={11}>{ICONS.chevron}</Icon>
                      </button>
                      {sizeMenu && (
                        <div className="mdt-menu mdt-size-menu" role="dialog" aria-label="Text size">
                          <div className="mdt-size-title">Text size</div>
                          <div className="mdt-size-row">
                            <button type="button" className="mdt-size-step" aria-label="Decrease text size" disabled={fontSize <= MD_FONT_MIN} onClick={() => { setSizeDraft(null); setFontSize(fontSize - 1); }}>−</button>
                            <input type="number" className="mdt-size-input" aria-label="Text size in pixels" min={MD_FONT_MIN} max={MD_FONT_MAX} value={sizeDraft ?? fontSize} onChange={(e) => { const raw = e.target.value; setSizeDraft(raw); const n = Number(raw); if (raw !== "" && n >= MD_FONT_MIN && n <= MD_FONT_MAX) setFontSize(n); }} onBlur={() => { if (sizeDraft !== null) setFontSize(sizeDraft === "" ? fontSize : sizeDraft); setSizeDraft(null); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } else if (e.key === "Escape") { setSizeDraft(null); setSizeMenu(false); } }} />
                            <span className="mdt-size-unit">px</span>
                            <button type="button" className="mdt-size-step" aria-label="Increase text size" disabled={fontSize >= MD_FONT_MAX} onClick={() => { setSizeDraft(null); setFontSize(fontSize + 1); }}>+</button>
                          </div>
                          <input type="range" className="mdt-size-range" aria-label="Text size slider" min={MD_FONT_MIN} max={MD_FONT_MAX} step="1" value={fontSize} onChange={(e) => setFontSize(e.target.value)} />
                          <div className="mdt-size-presets">
                            {MD_FONT_PRESETS.map((n) => <button key={n} type="button" className={fontSize === n ? "is-on" : ""} onClick={() => setFontSize(n)}>{n}</button>)}
                          </div>
                          <div className="mdt-size-scale" aria-hidden="true">
                            {Object.entries(headingSizes(fontSize)).slice(0, 4).map(([tag, px]) => <span key={tag}><b>{tag.toUpperCase()}</b>{px}</span>)}
                          </div>
                          <button type="button" className="mdt-size-reset" disabled={fontSize === MD_FONT_DEFAULT} onClick={() => setFontSize(MD_FONT_DEFAULT)}>Reset to {MD_FONT_DEFAULT}px</button>
                        </div>
                      )}
                    </div>
                    <div className="mdt-menu-wrap" data-mdt-menu>
                      <button type="button" className="mdt-btn mdt-btn-color" onMouseDown={keepSelection} onClick={() => { setDownloadMenu(false); setMenu(false); setFontMenu(false); setSizeMenu(false); setColorMenu((v) => !v); }} aria-haspopup="menu" aria-expanded={colorMenu} title="Text & background color" aria-label="Text and background color">
                        <Icon>{ICONS.color}</Icon><Icon size={11}>{ICONS.chevron}</Icon>
                      </button>
                      {colorMenu && (
                        <div className="mdt-menu mdt-color-menu" role="menu" aria-label="Colors">
                          <div className="mdt-color-title">Text color</div>
                          {[{ id: "default", label: "Default" }, ...MARKDOWN_COLORS].map((c) => (
                            <button key={`t-${c.id}`} type="button" role="menuitem" onMouseDown={keepSelection} onClick={() => applyColor({ tc: c.id })}>
                              <span className="mdt-swatch" data-tc={c.id}>A</span><span>{c.label}</span>
                            </button>
                          ))}
                          <CustomColor kind="tc" onApply={(hex) => applyColor({ tc: hex })} />
                          <div className="mdt-color-title">Background color</div>
                          {[{ id: "default", label: "Default" }, ...MARKDOWN_COLORS].map((c) => (
                            <button key={`b-${c.id}`} type="button" role="menuitem" onMouseDown={keepSelection} onClick={() => applyColor({ bg: c.id })}>
                              <span className="mdt-swatch" data-bg={c.id}>A</span><span>{c.label}</span>
                            </button>
                          ))}
                          <CustomColor kind="bg" onApply={(hex) => applyColor({ bg: hex })} />
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="mdt-cluster" role="group" aria-label="Insert">
                    <button type="button" className="mdt-btn" title="Draw" aria-label="Draw" onMouseDown={keepSelection} onClick={() => startDrawing()}><Icon>{ICONS.draw}</Icon></button>
                    <button type="button" className="mdt-btn" title="Insert image" aria-label="Insert image" onMouseDown={keepSelection} onClick={() => setImageDialog({ replaceId: null, error: "" })}><Icon>{ICONS.image}</Icon></button>
                    <button type="button" className="mdt-btn" title="Insert table" aria-label="Insert table" onMouseDown={keepSelection} onClick={() => insertSpec({ type: "table" })}><Icon>{ICONS.table}</Icon></button>
                    <button type="button" className="mdt-btn" title="Insert code block" aria-label="Insert code block" onMouseDown={keepSelection} onClick={() => insertSpec({ type: "code", lang: "" })}><Icon>{ICONS.codeBlock}</Icon></button>
                    <button type="button" className="mdt-btn" title="Insert divider" aria-label="Insert divider" onMouseDown={keepSelection} onClick={() => insertSpec({ type: "hr" })}><Icon>{ICONS.hr}</Icon></button>
                  </div>
                </>
              ) : <span className="mdt-hint">Editing raw Markdown</span>}
            </div>
            <div className="mdt-bar-right">
              <div className="mdt-cluster" data-ai-check-slot />{/* "Check with AI" puts itself here (AiCheckButton.jsx) */}
              {/* around the page: panels and search, then the source view, then taking the text elsewhere, then focus */}
              <div className="mdt-cluster" role="group" aria-label="View">
                <button type="button" className={`mdt-btn mdt-outline-btn ${outlineOpen ? "is-on" : ""}`} onClick={() => setOutlineOpen((v) => !v)} title="Outline" aria-label="Toggle outline" aria-pressed={outlineOpen}><Icon>{ICONS.outline}</Icon></button>
                {mode === "edit" && <button type="button" className={`mdt-btn mdt-minimap-btn ${minimapOpen ? "is-on" : ""}`} data-testid="markdown-minimap-toggle" onClick={() => setMinimapOpen((v) => !v)} title="Minimap" aria-label="Toggle minimap" aria-pressed={minimapOpen}><Icon>{ICONS.minimap}</Icon></button>}
                {mode === "edit" && <button type="button" className={`mdt-btn ${findOpen ? "is-on" : ""}`} onClick={() => (findOpen ? closeFind() : openFind(false))} title="Find and replace (Ctrl/Cmd+F)" aria-label="Find and replace" aria-pressed={findOpen}><Icon>{ICONS.search}</Icon></button>}
                <button type="button" className={`mdt-btn mdt-btn-text ${mode === "source" ? "is-on" : ""}`} onClick={toggleSource} aria-pressed={mode === "source"} title="Show Markdown source (Ctrl/Cmd+/)">
              <Icon size={14}>{ICONS.source}</Icon><span>Source</span>
            </button>
              </div>
              <div className="mdt-cluster" role="group" aria-label="Copy and export">
                <button type="button" className="mdt-btn" onClick={() => copyText("Markdown", fullText())} title="Copy Markdown" aria-label="Copy Markdown"><Icon>{ICONS.copy}</Icon></button>
                <div className="mdt-menu-wrap" data-mdt-menu>
                  <button type="button" className={`mdt-btn${downloadMenu ? " is-on" : ""}`} onClick={() => { setMenu(false); setColorMenu(false); setFontMenu(false); setSizeMenu(false); setDownloadMenu((v) => !v); }} aria-haspopup="menu" aria-expanded={downloadMenu} title="Download" aria-label="Download"><Icon>{ICONS.download}</Icon></button>
                  {downloadMenu && (
                    <div className="mdt-menu mdt-download-menu" role="menu" aria-label="Download as">
                      <button type="button" role="menuitem" onClick={() => { setDownloadMenu(false); downloadMarkdown(); }}><span>Markdown</span><kbd>.md</kbd></button>
                      <button type="button" role="menuitem" onClick={() => { setDownloadMenu(false); exportHtml(); }}><span>Web page</span><kbd>.html</kbd></button>
                    </div>
                  )}
                </div>
              </div>
              {(isZen && onToggleAi) || onToggleZen ? (
                <div className="mdt-cluster mdt-cluster-focus" role="group" aria-label="Focus">
                  {isZen && onToggleAi && (
                    <button type="button" className={`mdt-btn mdt-ai-btn ${aiOpen ? "is-on" : ""}`} onClick={onToggleAi} title="AI Assistant (Alt+A)" aria-label="AI Assistant" aria-expanded={aiOpen} aria-keyshortcuts="Alt+A"><Icon>{ICONS.sparkle}</Icon></button>
                  )}
                  {onToggleZen && (
                    <button type="button" className={`mdt-btn mdt-zen-btn ${isZen ? "is-on" : ""}`} onClick={onToggleZen} title={isZen ? "Exit focus mode (Alt+Z)" : "Focus mode (Alt+Z)"} aria-label={isZen ? "Exit focus mode" : "Focus mode"} aria-pressed={isZen}><Icon>{ICONS.focus}</Icon></button>
                  )}
                </div>
              ) : null}
            </div>
          </div>
          <div className="mdt-bar-meta" role="status">{toast && <span className="mdt-toast">{toast}</span>}</div>
        </div>
      ) : (
        <NotebookDock
          source={mode === "source"} zen={isZen ? {
            outline: zenOutlineOpen, onOutline: () => setZenOutlineOpen((v) => !v), minimap: zenMinimapOpen, onMinimap: () => setZenMinimapOpen((v) => !v),
            onNotion: () => setNotionDialog((current) => current || { resume: null }),
          } : null}
          blockTypes={BLOCK_TYPES} insertItems={DOCK_INSERTS} listTools={LIST_TOOLS} activeLabel={activeLabel} isActiveList={(spec) => isSameList(activeBlock, spec)}
          onConvert={convertActive} onInsert={insertItem} onUndo={undo} onRedo={redo}
          fonts={MARKDOWN_FONTS} colors={MARKDOWN_COLORS} typingFont={typingFont} onStyle={applyColor} fontSize={fontSize} onFontSize={setFontSize}
          outlineOpen={outlineOpen} onOutline={() => setOutlineOpen((v) => !v)} minimapOpen={minimapOpen} onMinimap={() => setMinimapOpen((v) => !v)}
          findOpen={findOpen} onFind={() => (findOpen ? closeFind() : openFind(false))} onSource={toggleSource} onZen={onToggleZen}
          onCopy={() => copyText("Markdown", fullText())} downloadOpen={downloadMenu} onDownloadOpen={setDownloadMenu} onDownloadMarkdown={downloadMarkdown} onDownloadHtml={exportHtml} toast={toast}
        />
      )}
      {notionDialog && (
        <NotionPublishDialog
          tabId={tabId}
          title={docRef.current.title}
          getMarkdown={fullText}
          isDarkTheme={isDarkTheme}
          storageMode={storageMode}
          resume={notionDialog.resume}
          onCopyFallback={copyForNotion}
          onClose={() => setNotionDialog(null)}
        />
      )}
    </div>
  );
}

export default memo(MarkdownTab);
