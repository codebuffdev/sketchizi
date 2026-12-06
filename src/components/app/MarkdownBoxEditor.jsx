import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import MarkdownBlockView from "./MarkdownBlockView.jsx";
import { BLOCK_TEMPLATES, EXTRA_FORMAT_ACTIONS, FORMAT_SHORTCUTS, TOOLBAR_ACTIONS, applyToolbarAction, getEnterAction, joinBlocks, leaveBlock, liveBlockKind, sourceToBlocks } from "../../features/canvas/markdownBox/markdownEditing.js";
import { splitSourceBlocks } from "../../features/canvas/markdownBox/markdownParse.js";
import { MD_FONT_MONO, MD_FONT_SANS, MD_METRICS, clampMdWidth, getMdTheme } from "../../features/canvas/markdownBox/markdownBoxTheme.js";
import { MAX_MARKDOWN_LENGTH, resolveMarkdownStyle } from "../../features/canvas/markdownBox/markdownBoxModel.js";
import { activeMarkdownFormats, applyMarkdownFormat } from "../../features/canvas/markdownBox/markdownFormat.js";
import { SPATIAL_FONTS, clampSpatialFontSize, normalizeMarkdownVariantData, stickyPalette } from "../../features/canvas/spatialText/spatialTextModel.js";
import { clearSpatialSession, setSpatialSession } from "../../features/canvas/spatialText/spatialTextSession.js";
import { isInsideFloatingToolbar, isToolbarFocusMove } from "../../features/canvas/spatialText/focusGuard.js";
import { STICKY_METRICS } from "../../features/canvas/markdownBox/markdownBoxTheme.js";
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
export default function MarkdownBoxEditor({ session, left, top, zoom, theme, onCommit }) {
  const initialBlocks = sourceToBlocks(session.data.source);
  const [doc, setDocState] = useState(() => ({ blocks: initialBlocks, active: initialBlocks.length - 1, tick: 0 }));
  const [width, setWidth] = useState(clampMdWidth(session.data.width));
  const [boxStyle, setBoxStyle] = useState(() => normalizeBoxStyle(session.data.style));
  // Typography + variant (Markdown card vs Sticky Note: font, size, alignment, sticky colour). Separate from the
  // box surface style above; changed live by the floating toolbar.
  const [textStyle, setTextStyle] = useState(() => resolveMarkdownStyle(session.data));
  const textStyleRef = useRef(textStyle);
  const publishedRef = useRef(null);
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
  textStyleRef.current = textStyle;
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
    // Resolves to the committed element's id so the floating toolbar can Duplicate / Delete right after a commit.
    return onCommit({ source: joinBlocks(settled.blocks), width: widthRef.current, style: styleRef.current, ...textStyleRef.current, inset: session.id ? 0 : toolbarHeightRef.current });
  }, [onCommit, session.id]);

  useEffect(() => {
    const onPointerDown = (event) => {
      // Toolbar interactions are not "clicks on the canvas": they never commit the editor.
      if (rootRef.current && !rootRef.current.contains(event.target) && !isInsideFloatingToolbar(event.target)) commit();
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

  /* ----------------------------------------------------------- floating-toolbar bridge */
  // Inline/line formatting on the live textarea through the browser edit pipeline (keeps Ctrl+Z and the caret).
  const formatActive = useCallback((id, value) => {
    if (id === "insert") { runToolbar(value); return; }
    const textarea = textareaRef.current;
    if (!textarea) return;
    const result = applyMarkdownFormat(id, { value: textarea.value, selectionStart: textarea.selectionStart, selectionEnd: textarea.selectionEnd });
    if (!result) return;
    applyTextareaEdit(textarea, { replaceStart: 0, replaceEnd: textarea.value.length, text: result.value, selectionStart: result.selectionStart, selectionEnd: result.selectionEnd });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const patchTextStyle = useCallback((patch) => {
    if (patch.boxPreset !== undefined) setBoxStyle((current) => normalizeBoxStyle({ ...current, preset: patch.boxPreset }));
    const { boxPreset, ...rest } = patch; // eslint-disable-line no-unused-vars
    if (!Object.keys(rest).length) return;
    setTextStyle((current) => {
      const merged = { ...current, ...rest };
      if (rest.fontSize !== undefined) merged.fontSize = clampSpatialFontSize(rest.fontSize);
      return resolveMarkdownStyle(normalizeMarkdownVariantData(merged));
    });
  }, []);

  // Sticky notes edit under the floating toolbar. The Markdown card keeps its own in-editor toolbar (with the box
  // style bar) while it is being edited, so only stickies publish a session.
  const isSticky = textStyle.variant === "sticky";
  useEffect(() => {
    if (!isSticky) { clearSpatialSession(publishedRef.current); publishedRef.current = null; return; }
    const published = {
      id: session.id, variant: "sticky", isNew: !session.id,
      data: { source: joinBlocks(docRef.current.blocks), ...textStyle },
      getText: () => joinBlocks(docRef.current.blocks),
      getFormats: () => { const t = textareaRef.current; return t ? activeMarkdownFormats({ value: t.value, selectionStart: t.selectionStart }) : {}; },
      getClientRect: () => rootRef.current?.getBoundingClientRect() || null,
      patch: patchTextStyle,
      format: formatActive,
      focus: () => textareaRef.current?.focus({ preventScroll: true }),
      commit,
    };
    publishedRef.current = published;
    setSpatialSession(published);
  }, [session.id, isSticky, textStyle, doc, commit, formatActive, patchTextStyle]);
  useEffect(() => () => clearSpatialSession(publishedRef.current), []);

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

  const sticky = isSticky;
  const stickyPal = sticky ? stickyPalette(textStyle.stickyColor, theme === "dark" ? "dark" : "light") : null;
  const resolved = sticky
    ? { surface: stickyPal.fill, borderColor: stickyPal.edge, borderWidth: STICKY_METRICS.border, paddingX: STICKY_METRICS.paddingX, paddingY: STICKY_METRICS.paddingY, radius: STICKY_METRICS.radius }
    : resolveBoxStyle(boxStyle, theme);
  const patchBoxStyle = (patch) => setBoxStyle((current) => normalizeBoxStyle({ ...current, ...patch }));
  const cssVars = {
    "--md-surface": resolved.surface, "--md-box-line": resolved.borderColor, "--md-edit-border": palette.editBorder, "--md-select-border": palette.selectBorder,
    "--md-text": palette.text, "--md-muted": palette.muted, "--md-heading": palette.heading, "--md-heading-rule": palette.headingRule,
    "--md-quote-bar": palette.quoteBar, "--md-quote-tint": palette.quoteTint, "--md-code-bg": palette.codeBg, "--md-code-border": palette.codeBorder,
    "--md-inline-code-bg": palette.inlineCodeBg, "--md-inline-code-text": palette.inlineCodeText, "--md-link": palette.link,
    "--md-table-border": palette.tableBorder, "--md-table-head": palette.tableHead, "--md-chip-bg": palette.chipBg, "--md-chip-hover": palette.chipHover,
    "--md-toolbar-divider": palette.toolbarDivider, "--md-accent-code": palette.accentCode, "--md-accent-mermaid": palette.accentMermaid, "--md-shadow": palette.shadow,
    "--md-font-sans": SPATIAL_FONTS[textStyle.fontFamily].stack, "--md-font-mono": MD_FONT_MONO,
    "--md-font-size": `${textStyle.fontSize}px`, "--md-line-height": `${Math.round(MD_METRICS.lineHeight * textStyle.fontSize / MD_METRICS.fontSize)}px`, "--md-block-gap": `${MD_METRICS.blockGap}px`,
    "--md-pad-x": `${resolved.paddingX}px`, "--md-pad-y": `${resolved.paddingY}px`, "--md-border": `${resolved.borderWidth}px`, "--md-radius": `${resolved.radius}px`,
    ...(sticky ? { "--sticky-fill": stickyPal.fill, "--sticky-edge": stickyPal.edge, "--sticky-ink": stickyPal.ink, "--md-text": stickyPal.ink, "--md-heading": stickyPal.ink } : {}),
  };

  // An existing box opens shifted up by the toolbar so its text stays put; once exiting the toolbar is gone, so no shift.
  const shift = session.id && !exiting ? toolbarHeight * zoom : 0;
  return (
    <div
      ref={rootRef}
      className="sk-md-editor"
      data-testid="markdown-box-editor"
      data-md-theme={theme}
      data-variant={sticky ? "sticky" : "markdown"}
      data-state={exiting ? "idle" : "editing"}
      style={{ ...cssVars, left, top: top - shift, width, minWidth: MD_METRICS.minWidth, textAlign: textStyle.textAlign, transform: `scale(${zoom})` }}
      onFocus={(event) => event.stopPropagation()}
      onMouseDown={(event) => {
        // Clicking dead space inside the editor must not blur (and so commit) it.
        if (!(event.target instanceof Element) || !event.target.closest("textarea")) event.preventDefault();
      }}
      onBlur={(event) => {
        if (switchingRef.current || event.currentTarget.contains(event.relatedTarget) || isToolbarFocusMove(event)) return;
        if (typeof document.hasFocus === "function" && !document.hasFocus()) return; // window switch, not a real exit
        commit();
      }}
    >
      {!exiting && !sticky ? (
        <div ref={toolbarRef} className="sk-md-toolbar" role="toolbar" aria-label="Markdown formatting">
          {TOOLBAR_ACTIONS.map((action) => (
            <button key={action.id} type="button" className={`sk-md-chip ${action.className || ""}`} title={action.title} data-testid={`md-tool-${action.id}`} onMouseDown={(event) => event.preventDefault()} onClick={() => runToolbar(action.id)}>
              {action.label}
            </button>
          ))}
          {EXTRA_FORMAT_ACTIONS.map((action) => (
            <button key={action.id} type="button" className={`sk-md-chip ${action.className || ""}`} title={action.title} data-testid={`md-tool-${action.id}`} onMouseDown={(event) => event.preventDefault()} onClick={() => runToolbar(action.id)}>
              {action.label}
            </button>
          ))}
          <div className="sk-md-stylebar" role="group" aria-label="Box style" data-testid="md-box-style">
            {BOX_PRESETS.map((preset) => (
              <button key={preset.id} type="button" className={`sk-md-chip${boxStyle.preset === preset.id ? " is-on" : ""}`} title={preset.title} aria-pressed={boxStyle.preset === preset.id} data-testid={`md-style-${preset.id}`} onMouseDown={(event) => event.preventDefault()} onClick={() => patchBoxStyle({ preset: preset.id })}>{preset.label}</button>
            ))}
            <span className="sk-md-stylebar-sep" aria-hidden="true" />
            {Object.entries(BOX_PADDINGS).map(([id, pad]) => (
              <button key={id} type="button" className={`sk-md-chip${boxStyle.padding === id ? " is-on" : ""}`} title={pad.title} aria-pressed={boxStyle.padding === id} data-testid={`md-padding-${id}`} onMouseDown={(event) => event.preventDefault()} onClick={() => patchBoxStyle({ padding: id })}>{pad.label}</button>
            ))}
            <span className="sk-md-stylebar-sep" aria-hidden="true" />
            {Object.entries(BOX_RADII).map(([id, radius]) => (
              <button key={id} type="button" className={`sk-md-chip${boxStyle.radius === id ? " is-on" : ""}`} title={`${radius.label} corners`} aria-pressed={boxStyle.radius === id} data-testid={`md-radius-${id}`} onMouseDown={(event) => event.preventDefault()} onClick={() => patchBoxStyle({ radius: id })}>{radius.label}</button>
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
