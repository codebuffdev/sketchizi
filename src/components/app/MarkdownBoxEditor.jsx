import { ICONS, OptIcon } from "./optionsBar/optionsBarParts.jsx";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import MarkdownBlockView from "./MarkdownBlockView.jsx";
import { BLOCK_TEMPLATES, EXTRA_FORMAT_ACTIONS, FORMAT_SHORTCUTS, TOOLBAR_ACTIONS, applyToolbarAction, getEnterAction, joinBlocks, leaveBlock, liveBlockKind, sourceToBlocks } from "../../features/canvas/markdownBox/markdownEditing.js";
import { splitSourceBlocks } from "../../features/canvas/markdownBox/markdownParse.js";
import { MD_FONT_MONO, MD_FONT_SANS, MD_METRICS, clampMdWidth, getMdTheme } from "../../features/canvas/markdownBox/markdownBoxTheme.js";
import { MAX_MARKDOWN_LENGTH } from "../../features/canvas/markdownBox/markdownBoxModel.js";
import { BOX_PADDINGS, BOX_PRESETS, BOX_RADII, normalizeBoxStyle, resolveBoxStyle } from "../../features/canvas/markdownBox/markdownBoxStyle.js";

export const MARKDOWN_PLACEHOLDER = "Type # Heading 1, **bold**, or Markdown...";

/** Replace a textarea range through the browser's edit pipeline so Ctrl+Z keeps working. */
function applyTextareaEdit(textarea, { replaceStart, replaceEnd, text, selectionStart, selectionEnd }) {
  textarea.focus();
  textarea.setSelectionRange(replaceStart, replaceEnd);
  let done = false;
  try { done = document.execCommand("insertText", false, text); } catch { done = false; }
  if (!done) {
    textarea.setRangeText(text, replaceStart, replaceEnd, "end");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  }
  textarea.setSelectionRange(selectionStart, selectionEnd);
}

/** Drop empty blocks (except the one being typed in), keeping `active` pointing at the same block. */
function compact(blocks, active) {
  const kept = [];
  let nextActive = active;
  blocks.forEach((block, index) => {
    if (block.trim() || index === active) kept.push(block);
    else if (active !== null && index < active) nextActive -= 1;
  });
  return kept.length ? { blocks: kept, active: nextActive } : { blocks: [""], active: 0 };
}

/**
 * Seamless in-place live-preview editor: every Markdown block renders as rich HTML / a Mermaid SVG, and only the
 * block holding the cursor shows its Markdown source (a transparent, auto-growing textarea).
 * `zoom` = canvas zoom x the box's resize scale, so the overlay matches the canvas size exactly.
 */
// Tools without a usual letter (B, I, H1) are drawn.
const BOX_ICONS = {
  list: ICONS.list, task: ICONS.checklist,
  quote: "M5 7v10M9 8h10M9 12h10M9 16h6",
  table: "M4 5h16v14H4zM4 10h16M4 14.5h16M10 10v9",
  mermaid: "M4 4h6v5H4zM14 15h6v5h-6zM7 9v4a4 4 0 0 0 4 4h3",
  link: "M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 17",
  hr: "M4 12h16M7 6h10M7 18h10",
  plain: "M4 6h2M10 6h4M18 6h2v2M20 12v.01M20 16v2h-2M14 18h-4M6 18H4v-2M4 12v.01M4 8V6",
  card: "M4 6h16v12H4zM4 10l4-4M4 15l9-9M6 18 18 6M11 18l9-9M16 18l4-4",
  outline: "M4 6h16v12H4z",
  note: "M4 5h16v10l-4 4H4zM20 15h-4v4",
  compact: "M4 5h16v14H4zM6.5 8h11M6.5 12h11M6.5 16h11",
  normal: "M4 5h16v14H4zM8 10h8M8 14h8",
  roomy: "M4 5h16v14H4zM10 12h4",
  square: ICONS.sharpCorners, soft: "M5 19V9a4 4 0 0 1 4-4h10", round: "M5 19a14 14 0 0 1 14-14",
};

export default function MarkdownBoxEditor({ session, left, top, zoom, theme, onCommit }) {
  const initialBlocks = sourceToBlocks(session.data.source);
  const [doc, setDocState] = useState(() => ({ blocks: initialBlocks, active: initialBlocks.length - 1, tick: 0 }));
  const [width, setWidth] = useState(clampMdWidth(session.data.width));
  const [boxStyle, setBoxStyle] = useState(() => normalizeBoxStyle(session.data.style));
  const [exiting, setExiting] = useState(false);
  const [toolbarHeight, setToolbarHeight] = useState(0);
  const docRef = useRef(doc);
  const widthRef = useRef(width);
  const styleRef = useRef(boxStyle);
  const rootRef = useRef(null);
  const toolbarRef = useRef(null);
  const textareaRef = useRef(null);
  const pendingSelection = useRef({ mode: "end" });
  const switchingRef = useRef(false);
  const committedRef = useRef(false);
  const toolbarHeightRef = useRef(0);
  widthRef.current = width;
  styleRef.current = boxStyle;
  docRef.current = doc;

  const palette = getMdTheme(theme);
  const setDoc = useCallback((blocks, active, selection = { mode: "end" }) => {
    const next = { ...compact(blocks, active), tick: (docRef.current.tick || 0) + 1 };
    pendingSelection.current = selection;
    docRef.current = next;
    setDocState(next);
  }, []);

  const { blocks, active } = doc;
  const isEmptyDoc = blocks.length === 1 && !blocks[0];

  /* ----------------------------------------------------------- commit / exit */
  const commit = useCallback(() => {
    if (committedRef.current) return;
    committedRef.current = true;
    const settled = leaveBlock(docRef.current.blocks, docRef.current.active ?? 0, null);
    setExiting(true);
    setDocState({ blocks: settled.blocks, active: null, tick: (docRef.current.tick || 0) + 1 });
    // `inset`: how far below the card's top the content sat while the toolbar was showing (new boxes only; an
    // existing box is shifted up by the toolbar instead), so the committed bitmap lands exactly where the text was.
    onCommit({ source: joinBlocks(settled.blocks), width: widthRef.current, style: styleRef.current, inset: session.id ? 0 : toolbarHeightRef.current });
  }, [onCommit, session.id]);

  useEffect(() => {
    const onPointerDown = (event) => {
      if (event.target instanceof Element && event.target.closest(".sk-writing-card, .sk-ai-check")) return; // grammar help for this text
      if (rootRef.current && !rootRef.current.contains(event.target)) commit();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [commit]);

  /* ----------------------------------------------------------- layout effects */
  useLayoutEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar) return;
    const margin = parseFloat(getComputedStyle(toolbar).marginBottom) || 0;
    const measured = toolbar.offsetHeight + margin;
    toolbarHeightRef.current = measured;
    setToolbarHeight((current) => (Math.abs(measured - current) < 0.5 ? current : measured));
  }, [width, exiting]);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [blocks, active, width]);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    switchingRef.current = false;
    if (!textarea || active === null) return;
    textarea.focus({ preventScroll: true });
    const sel = pendingSelection.current;
    const end = textarea.value.length;
    if (sel.mode === "start") textarea.setSelectionRange(0, 0);
    else if (sel.mode === "range") textarea.setSelectionRange(sel.start, sel.end);
    else textarea.setSelectionRange(end, end);
  }, [doc.tick]);

  /* ----------------------------------------------------------- block navigation */
  const activate = useCallback((target, selection) => {
    const current = docRef.current;
    if (current.active === target) return;
    switchingRef.current = true;
    const result = leaveBlock(current.blocks, current.active ?? 0, target);
    setDoc(result.blocks, result.active, selection);
  }, [setDoc]);

  const setActiveValue = (value) => {
    const next = [...docRef.current.blocks];
    next[docRef.current.active] = value.slice(0, MAX_MARKDOWN_LENGTH);
    const result = { blocks: next, active: docRef.current.active, tick: docRef.current.tick };
    docRef.current = result;
    setDocState(result);
  };

  /* ----------------------------------------------------------- keyboard */
  const handleKeyDown = (event) => {
    event.stopPropagation(); // keep Excalidraw / app shortcuts out of the editor
    if (event.nativeEvent.isComposing) return;
    const textarea = event.currentTarget;
    const { blocks: list, active: index } = docRef.current;
    if (event.key === "Escape") { event.preventDefault(); commit(); return; }
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") { event.preventDefault(); commit(); return; }
    if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
      const shortcut = FORMAT_SHORTCUTS[String(event.key).toLowerCase()];
      if (shortcut) { event.preventDefault(); runToolbar(shortcut); return; }
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const { selectionStart, selectionEnd, value } = textarea;

    if (event.key === "Enter") {
      event.preventDefault();
      const action = getEnterAction({ value, selectionStart, selectionEnd, shiftKey: event.shiftKey });
      if (action.type === "newline") {
        const caret = selectionStart + action.text.length;
        applyTextareaEdit(textarea, { replaceStart: selectionStart, replaceEnd: selectionEnd, text: action.text, selectionStart: caret, selectionEnd: caret });
      } else if (action.type === "commit") {
        if (!action.value.trim()) return; // Enter on an empty line does nothing
        const pieces = splitSourceBlocks(action.value);
        const next = [...list.slice(0, index), ...pieces, "", ...list.slice(index + 1)];
        setDoc(next, index + pieces.length);
      } else if (action.type === "split") {
        const next = [...list.slice(0, index), action.before, action.after, ...list.slice(index + 1)];
        setDoc(next, index + 1, { mode: "start" });
      }
      return;
    }
    if (event.key === "Backspace" && !value && index > 0 && selectionStart === 0) {
      event.preventDefault();
      switchingRef.current = true;
      setDoc(list.filter((_, i) => i !== index), index - 1);
      return;
    }
    if (event.key === "ArrowUp" && !event.shiftKey && index > 0 && !value.slice(0, selectionStart).includes("\n")) {
      event.preventDefault();
      activate(index - 1, { mode: "end" });
      return;
    }
    if (event.key === "ArrowDown" && !event.shiftKey && index < list.length - 1 && !value.slice(selectionEnd).includes("\n")) {
      event.preventDefault();
      activate(index + 1, { mode: "start" });
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      const lineStart = value.lastIndexOf("\n", selectionStart - 1) + 1;
      if (event.shiftKey) {
        const indent = value.slice(lineStart).match(/^ {1,2}/);
        if (indent) applyTextareaEdit(textarea, { replaceStart: lineStart, replaceEnd: lineStart + indent[0].length, text: "", selectionStart: Math.max(lineStart, selectionStart - indent[0].length), selectionEnd: Math.max(lineStart, selectionEnd - indent[0].length) });
      } else if (/^\s*([-*+]|\d+[.)])\s/.test(value.slice(lineStart))) {
        applyTextareaEdit(textarea, { replaceStart: lineStart, replaceEnd: lineStart, text: "  ", selectionStart: selectionStart + 2, selectionEnd: selectionEnd + 2 });
      } else {
        applyTextareaEdit(textarea, { replaceStart: selectionStart, replaceEnd: selectionEnd, text: "  ", selectionStart: selectionStart + 2, selectionEnd: selectionStart + 2 });
      }
    }
  };

  /* ----------------------------------------------------------- toolbar */
  const runToolbar = (id) => {
    const textarea = textareaRef.current;
    const { blocks: list, active: index } = docRef.current;
    if (index === null || !textarea) return;
    const result = applyToolbarAction(id, { value: textarea.value, selectionStart: textarea.selectionStart, selectionEnd: textarea.selectionEnd });
    if (!result) return;
    if (result.kind === "inline") {
      applyTextareaEdit(textarea, { replaceStart: 0, replaceEnd: textarea.value.length, text: result.value, selectionStart: result.selectionStart, selectionEnd: result.selectionEnd });
      return;
    }
    const select = result.select;
    const selection = select ? { mode: "range", start: select[0], end: select[1] } : { mode: "end" };
    if (!textarea.value.trim()) {
      // Fill the empty block in place.
      applyTextareaEdit(textarea, { replaceStart: 0, replaceEnd: textarea.value.length, text: result.text, selectionStart: select ? select[0] : result.text.length, selectionEnd: select ? select[1] : result.text.length });
      return;
    }
    switchingRef.current = true;
    const kept = leaveBlock(list, index, null).blocks;
    const at = Math.min(kept.length, index + 1);
    setDoc([...kept.slice(0, at), result.text, ...kept.slice(at)], at, selection);
  };

  /* ----------------------------------------------------------- width handle */
  const startResize = (event) => {
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    handle.setPointerCapture?.(event.pointerId);
    const startX = event.clientX;
    const startWidth = widthRef.current;
    const move = (e) => setWidth(clampMdWidth(startWidth + (e.clientX - startX) / (zoom || 1)));
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      textareaRef.current?.focus({ preventScroll: true });
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  };

  const resolved = resolveBoxStyle(boxStyle, theme);
  const patchStyle = (patch) => setBoxStyle((current) => normalizeBoxStyle({ ...current, ...patch }));
  const cssVars = {
    "--md-surface": resolved.surface, "--md-box-line": resolved.borderColor, "--md-edit-border": palette.editBorder, "--md-select-border": palette.selectBorder,
    "--md-text": palette.text, "--md-muted": palette.muted, "--md-heading": palette.heading, "--md-heading-rule": palette.headingRule,
    "--md-quote-bar": palette.quoteBar, "--md-quote-tint": palette.quoteTint, "--md-code-bg": palette.codeBg, "--md-code-border": palette.codeBorder,
    "--md-inline-code-bg": palette.inlineCodeBg, "--md-inline-code-text": palette.inlineCodeText, "--md-link": palette.link,
    "--md-table-border": palette.tableBorder, "--md-table-head": palette.tableHead, "--md-chip-bg": palette.chipBg, "--md-chip-hover": palette.chipHover,
    "--md-toolbar-divider": palette.toolbarDivider, "--md-accent-code": palette.accentCode, "--md-accent-mermaid": palette.accentMermaid, "--md-shadow": palette.shadow,
    "--md-font-sans": MD_FONT_SANS, "--md-font-mono": MD_FONT_MONO,
    "--md-font-size": `${MD_METRICS.fontSize}px`, "--md-line-height": `${MD_METRICS.lineHeight}px`, "--md-block-gap": `${MD_METRICS.blockGap}px`,
    "--md-pad-x": `${resolved.paddingX}px`, "--md-pad-y": `${resolved.paddingY}px`, "--md-border": `${resolved.borderWidth}px`, "--md-radius": `${resolved.radius}px`,
  };

  // An existing box opens shifted up by the toolbar so its text stays put; once exiting the toolbar is gone, so no shift.
  const shift = session.id && !exiting ? toolbarHeight * zoom : 0;
  return (
    <div
      ref={rootRef}
      className="sk-md-editor"
      data-testid="markdown-box-editor"
      data-md-theme={theme}
      data-state={exiting ? "idle" : "editing"}
      style={{ ...cssVars, left, top: top - shift, width, minWidth: MD_METRICS.minWidth, transform: `scale(${zoom})` }}
      onFocus={(event) => event.stopPropagation()}
      onMouseDown={(event) => {
        // Clicking dead space inside the editor must not blur (and so commit) it.
        if (!(event.target instanceof Element) || !event.target.closest("textarea")) event.preventDefault();
      }}
      onBlur={(event) => {
        if (switchingRef.current || event.currentTarget.contains(event.relatedTarget)) return;
        if (typeof document.hasFocus === "function" && !document.hasFocus()) return; // window switch, not a real exit
        commit();
      }}
    >
      {!exiting ? (
        <div ref={toolbarRef} className="sk-md-toolbar" role="toolbar" aria-label="Markdown formatting">
          {TOOLBAR_ACTIONS.map((action) => (
            <button key={action.id} type="button" className={`sk-md-chip ${action.className || ""}`} title={action.title} aria-label={action.title} data-testid={`md-tool-${action.id}`} onMouseDown={(event) => event.preventDefault()} onClick={() => runToolbar(action.id)}>
              {BOX_ICONS[action.id] ? <OptIcon d={BOX_ICONS[action.id]} size={17} /> : action.label}
            </button>
          ))}
          {EXTRA_FORMAT_ACTIONS.map((action) => (
            <button key={action.id} type="button" className={`sk-md-chip ${action.className || ""}`} title={action.title} aria-label={action.title} data-testid={`md-tool-${action.id}`} onMouseDown={(event) => event.preventDefault()} onClick={() => runToolbar(action.id)}>
              {BOX_ICONS[action.id] ? <OptIcon d={BOX_ICONS[action.id]} size={17} /> : action.label}
            </button>
          ))}
          <div className="sk-md-stylebar" role="group" aria-label="Box style" data-testid="md-box-style">
            {BOX_PRESETS.map((preset) => (
              <button key={preset.id} type="button" className={`sk-md-chip${boxStyle.preset === preset.id ? " is-on" : ""}`} title={`${preset.label}: ${preset.title.toLowerCase()}`} aria-label={preset.label} aria-pressed={boxStyle.preset === preset.id} data-testid={`md-style-${preset.id}`} onMouseDown={(event) => event.preventDefault()} onClick={() => patchStyle({ preset: preset.id })}><OptIcon d={BOX_ICONS[preset.id]} size={17} /></button>
            ))}
            <span className="sk-md-stylebar-sep" aria-hidden="true" />
            {Object.entries(BOX_PADDINGS).map(([id, pad]) => (
              <button key={id} type="button" className={`sk-md-chip${boxStyle.padding === id ? " is-on" : ""}`} title={pad.title} aria-label={pad.title} aria-pressed={boxStyle.padding === id} data-testid={`md-padding-${id}`} onMouseDown={(event) => event.preventDefault()} onClick={() => patchStyle({ padding: id })}><OptIcon d={BOX_ICONS[id]} size={17} /></button>
            ))}
            <span className="sk-md-stylebar-sep" aria-hidden="true" />
            {Object.entries(BOX_RADII).map(([id, radius]) => (
              <button key={id} type="button" className={`sk-md-chip${boxStyle.radius === id ? " is-on" : ""}`} title={`${radius.label} corners`} aria-label={`${radius.label} corners`} aria-pressed={boxStyle.radius === id} data-testid={`md-radius-${id}`} onMouseDown={(event) => event.preventDefault()} onClick={() => patchStyle({ radius: id })}><OptIcon d={BOX_ICONS[id]} size={17} /></button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="sk-md-doc">
        {blocks.map((raw, index) => (index === active && !exiting ? (
          <textarea
            key={`live-${index}`}
            ref={textareaRef}
            className={`sk-md-live sk-md-live--${liveBlockKind(raw)}`}
            data-testid="markdown-box-input"
            value={raw}
            rows={1}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            placeholder={isEmptyDoc ? MARKDOWN_PLACEHOLDER : undefined}
            aria-label="Markdown block"
            onChange={(event) => setActiveValue(event.target.value)}
            onKeyDown={handleKeyDown}
            onKeyUp={(event) => event.stopPropagation()}
            onPaste={(event) => event.stopPropagation()}
            onCopy={(event) => event.stopPropagation()}
            onCut={(event) => event.stopPropagation()}
          />
        ) : (
          <div key={`block-${index}`} className="sk-md-block" data-testid="markdown-box-block" onMouseDown={exiting ? undefined : () => activate(index, { mode: "end" })}>
            <MarkdownBlockView raw={raw} theme={theme} />
          </div>
        )))}
      </div>
      {!exiting ? <div className="sk-md-resize" data-testid="markdown-box-resize" role="separator" aria-orientation="vertical" aria-label="Resize width" onPointerDown={startResize} /> : null}
    </div>
  );
}

export { BLOCK_TEMPLATES };
