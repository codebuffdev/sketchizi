// Rich text editor for FREE text nodes.
//
// Excalidraw edits text in a <textarea>, which can show one style only. While a free text node is open we swap the
// visible editor for a contentEditable <div> that draws per-character formatting, and keep Excalidraw's textarea as
// the hidden model it already knows how to size, commit and cancel:
//
//   typing / paste / keys in the <div>  --> model { text, chars } --> textarea.value + "input" --> Excalidraw (resize, commit)
//   model                               --> element.customData.richRuns (live, never an undo step of its own)
//   dock (range edits)                  --> editorBridge.session --> model
//
// The model, not the DOM, is the source of truth. After each native input the DOM is only re-rendered when it
// disagrees with the model (a typed character that wrongly inherited a code pill, a markdown conversion, ...), so plain
// typing stays fully native: IME, spellcheck, dictation, caret movement.
//
// What this adds on top of typing: live markdown (`**` `~~` `` ` `` and "- " "[] " "# " "## " at line start), Cmd/Ctrl+B,
// Cmd/Ctrl+Shift+X, Cmd/Ctrl+E, a "/" command menu, clickable checklist boxes, its own undo stack, and Cmd/Ctrl+Enter to commit.

import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import {
  applyEdits, attrs, charsFor, clearInline, colorState, elementWithChars, flagState, getBadge, getRichRuns,
  lineBounds, rebaseChars, rgba, setColor, setFlag, toggleChecklistItem, toggleFlag,
} from "./charModel.js";
import { caretRect, getOffsets, pointToOffset, readModel, renderModel, sameChars, setOffsets } from "./editorDom.js";
import { RICH_CHANGED_EVENT, editorBridge, IDLE_SELECTION, IDLE_SLASH, selectionStore, slashStore } from "./editorStore.js";
import { detectInlineMarkdown, isInlineTrigger } from "./inlineMarkdown.js";
import { applySlashCommand, detectSlash, filterSlashCommands } from "./slashCommands.js";
import { alignListInBox } from "../listInBox.js";
import { BODY_FONT_SIZE, MARKDOWN_HEADING_SIZES, getListPasteEdit, getMarkdownListEdit } from "../markdownListShortcuts.js";
import { FONT_IDS } from "./textDockModel.js";

export const RICH_EDITOR_CLASS = "sketchizi-rich-editor";
const EDITOR_SELECTOR = ".excalidraw-textEditorContainer textarea";
const DARK_FILTER = "invert(93%) hue-rotate(180deg)";
const COPIED_STYLES = [
  "position", "left", "top", "width", "transform", "transformOrigin", "opacity", "zIndex",
  "fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing", "textAlign",
  "whiteSpace", "wordBreak", "overflowWrap", "boxSizing", "direction",
];
const isMod = (event) => event.metaKey || event.ctrlKey;
const isTextarea = (node) => node instanceof HTMLTextAreaElement && node.matches(EDITOR_SELECTOR);
const UNDO_LIMIT = 200;
const COALESCE_MS = 700;

export function attachRichTextEditor({ apiRef }) {
  let s = null;

  const api = () => apiRef?.current;
  const sceneElements = () => api()?.getSceneElementsIncludingDeleted?.() || api()?.getSceneElements?.() || [];
  const editingElement = () => {
    const id = api()?.getAppState?.()?.editingTextElement?.id;
    return id ? sceneElements().find((element) => element.id === id) || null : null;
  };
  const isDark = () => api()?.getAppState?.()?.theme === "dark";
  const darkFilter = () => (isDark() ? DARK_FILTER : "");

  /* ------------------------------------------------------------ scene helpers */

  function patchElement(patcher, capture = CaptureUpdateAction.NEVER) {
    const a = api();
    const element = editingElement();
    if (!a || !element) return;
    const next = patcher(element);
    if (!next || next === element) return;
    a.updateScene?.({
      elements: sceneElements().map((item) => (item.id === element.id
        ? { ...next, version: (Number(item.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: Date.now() }
        : item)),
      captureUpdate: capture,
    });
  }

  function persistRuns() {
    patchElement((element) => {
      const next = elementWithChars(element, s.chars, s.text);
      const before = JSON.stringify(getRichRuns(element));
      return JSON.stringify(getRichRuns(next)) === before ? element : next;
    });
  }

  function setHeading(level) {
    patchElement((element) => {
      const data = { ...(element.customData || {}) };
      if (level) { data.markdownHeading = level; data.fontWeight = 700; } else { delete data.markdownHeading; delete data.fontWeight; }
      return { ...element, fontSize: level ? MARKDOWN_HEADING_SIZES[level] : BODY_FONT_SIZE, customData: Object.keys(data).length ? data : undefined };
    }, CaptureUpdateAction.IMMEDIATELY);
  }

  /* ------------------------------------------------------------ model <-> DOM <-> textarea */

  function syncStyles() {
    if (!s) return;
    const { textarea, ce } = s;
    if (!textarea.isConnected) return unmount();
    const computed = getComputedStyle(textarea);
    for (const name of COPIED_STYLES) ce.style[name] = computed[name];
    Object.assign(ce.style, { height: "auto", minHeight: computed.height, margin: "0", border: "0", padding: "0", overflow: "visible", color: computed.color, background: "transparent" });
    applyNodeStyle();
    s.observer?.takeRecords();
  }

  // Node-level look while editing: heading weight and the badge fill.
  function applyNodeStyle() {
    const element = editingElement();
    const { ce } = s;
    ce.dataset.skNodeBold = Number(element?.customData?.fontWeight) >= 600 ? "1" : "0";
    const badge = element && getBadge(element);
    ce.style.background = badge ? rgba(badge.color, 0.16) : "transparent";
    ce.style.boxShadow = badge ? `0 0 0 6px ${rgba(badge.color, 0.16)}` : "none";
    ce.style.borderRadius = badge ? "6px" : "0";
  }

  function render(selStart, selEnd = selStart) {
    renderModel(s.ce, s.text, s.chars, { darkFilter: darkFilter() });
    if (document.activeElement === s.ce || selStart !== undefined) {
      if (selStart !== undefined) setOffsets(s.ce, selStart, selEnd);
    }
  }

  function pushToTextarea(selStart, selEnd = selStart) {
    const { textarea } = s;
    s.syncing = true;
    textarea.value = s.text;
    s.nativeSetSelectionRange(selStart, selEnd);
    s.syncing = false;
    textarea.dispatchEvent(new Event("input")); // Excalidraw onChange: text, resize
  }

  function snapshot(selStart, selEnd) {
    return { text: s.text, chars: s.chars, start: selStart, end: selEnd };
  }

  function pushUndo(selStart, selEnd, coalesce) {
    const u = s.undo;
    const now = Date.now();
    const top = u.stack[u.index];
    if (coalesce && u.lastTyping && now - u.lastTime < COALESCE_MS && top) u.stack[u.index] = snapshot(selStart, selEnd);
    else {
      u.stack.length = u.index + 1;
      u.stack.push(snapshot(selStart, selEnd));
      if (u.stack.length > UNDO_LIMIT) u.stack.shift();
      u.index = u.stack.length - 1;
    }
    u.lastTyping = coalesce;
    u.lastTime = now;
  }

  /** The one way a change lands: model, DOM, textarea, scene, undo, dock. */
  function commit(text, chars, { selStart, selEnd = selStart, coalesce = false, forceRender = false, skipUndo = false } = {}) {
    s.text = text;
    s.chars = chars;
    const domMatches = !forceRender && sameChars(readModel(s.ce).chars, chars) && readModel(s.ce).text === text;
    if (!domMatches) render(selStart, selEnd);
    pushToTextarea(selStart, selEnd);
    if (!skipUndo) pushUndo(selStart, selEnd, coalesce);
    persistRuns();
    publish();
    updateSlash();
  }

  function publish() {
    if (!s) return;
    const offsets = getOffsets(s.ce) || { start: s.lastStart ?? 0, end: s.lastEnd ?? 0 };
    s.lastStart = offsets.start; s.lastEnd = offsets.end;
    selectionStore.set((prev) => ({ editing: true, elementId: s.elementId, start: offsets.start, end: offsets.end, text: s.text, version: (prev.version || 0) + 1 }));
  }

  /* ------------------------------------------------------------ input */

  function processInput(inputType, data) {
    const dom = readModel(s.ce);
    const offsets = getOffsets(s.ce) || { start: dom.text.length, end: dom.text.length };
    const caret = offsets.end;
    let text = dom.text;
    let chars = rebaseChars(s.text, s.chars, text, { caret, pending: s.pending });
    let sel = caret;
    let converted = false;
    if (inputType === "insertText" && data && data.length === 1 && isInlineTrigger(data)) {
      const hit = detectInlineMarkdown({ text, chars, caret });
      if (hit) {
        const out = applyEdits(text, chars, hit.edits);
        text = out.text;
        chars = setFlag(out.chars, hit.range.start, hit.range.end, hit.flag, true);
        sel = hit.caret;
        s.pending = { [hit.flag]: false }; // typing after the closing delimiter leaves the style
        converted = true;
      }
    }
    s.pendingCaret = sel;
    commit(text, chars, { selStart: sel, coalesce: !converted && /^insert/.test(inputType || "insertText"), forceRender: converted });
  }

  function onCeInput(event) {
    if (!s || s.composing) return;
    processInput(event.inputType, event.data);
  }

  /** Replace [start, end) with text through the rebase path (list shortcuts, paste). */
  function applyTextEdit(edit, extra = {}) {
    const text = s.text.slice(0, edit.start) + edit.text + s.text.slice(edit.end);
    const caret = Number.isInteger(edit.caret) ? edit.caret : edit.start + edit.text.length;
    let chars = rebaseChars(s.text, s.chars, text, { caret, pending: s.pending });
    if (edit.checkbox) {
      const markerAt = edit.start + (edit.text.match(/^\s*/)[0].length);
      chars = chars.slice();
      chars[markerAt] = attrs({ ...chars[markerAt], done: Boolean(edit.done) });
    }
    s.pending = null;
    commit(text, chars, { selStart: caret, forceRender: true, ...extra });
    if (edit.headingLevel) setHeading(edit.headingLevel);
    else if (edit.revertHeading) setHeading(0);
  }

  /* ------------------------------------------------------------ formatting (also driven by the dock) */

  const range = () => {
    const offsets = getOffsets(s.ce) || { start: s.lastStart ?? 0, end: s.lastEnd ?? 0 };
    return offsets;
  };

  function toggleMark(flag, { whole = false } = {}) {
    const { start, end } = range();
    if (!whole && start === end) {
      // caret only: the next typed characters start / stop the style
      const now = flagState(s.chars, start, end, flag) === "all" && (s.pending?.[flag] ?? true);
      s.pending = { ...(s.pending || {}), [flag]: !now };
      s.pendingCaret = start;
      publish();
      return !now;
    }
    const from = whole ? 0 : start, to = whole ? s.text.length : end;
    const result = toggleFlag(s.chars, from, to, flag);
    commit(s.text, result.chars, { selStart: start, selEnd: end, forceRender: true });
    return result.on;
  }

  function applyColor(color, { whole = false } = {}) {
    const { start, end } = range();
    const chars = whole || start === end ? setColor(s.chars, 0, s.text.length, "") : setColor(s.chars, start, end, color);
    commit(s.text, chars, { selStart: start, selEnd: end, forceRender: true });
  }

  function clearFormatting({ whole = false } = {}) {
    const { start, end } = range();
    const all = whole || start === end;
    commit(s.text, clearInline(s.chars, all ? 0 : start, all ? s.text.length : end), { selStart: start, selEnd: end, forceRender: true });
  }

  function replaceModel(text, chars) {
    const { start, end } = range();
    const clamp = (n) => Math.max(0, Math.min(text.length, n));
    commit(text, chars, { selStart: clamp(start), selEnd: clamp(end), forceRender: true });
  }

  function toggleCheckboxAt(offset) {
    const line = s.text.slice(0, offset).split("\n").length - 1;
    const result = toggleChecklistItem(s.text, s.chars, line);
    if (!result) return false;
    const { start, end } = range();
    commit(result.text, result.chars, { selStart: start, selEnd: end, forceRender: true });
    return true;
  }

  /* ------------------------------------------------------------ undo */

  function restore(snap) {
    s.text = snap.text; s.chars = snap.chars; s.pending = null;
    render(snap.start, snap.end);
    pushToTextarea(snap.start, snap.end);
    persistRuns(); publish(); updateSlash();
  }
  function undo() { const u = s.undo; if (u.index > 0) { u.index--; u.lastTyping = false; restore(u.stack[u.index]); } }
  function redo() { const u = s.undo; if (u.index < u.stack.length - 1) { u.index++; u.lastTyping = false; restore(u.stack[u.index]); } }

  /* ------------------------------------------------------------ slash menu */

  function closeSlash() { s.slash = null; slashStore.set(IDLE_SLASH); }

  function updateSlash() {
    if (!s) return;
    const { start, end } = range();
    const found = start === end && !s.composing ? detectSlash(s.text, end) : null;
    const items = found ? filterSlashCommands(found.query) : [];
    if (!found || !items.length) { if (s.slash) closeSlash(); return; }
    const sameQuery = s.slash?.query === found.query;
    s.slash = { start: found.start, query: found.query, items, active: sameQuery ? Math.min(s.slash.active, items.length - 1) : 0 };
    slashStore.set({ open: true, items, active: s.slash.active, query: found.query, rect: toPlainRect(caretRect(s.ce)) });
  }

  const toPlainRect = (r) => ({ left: r.left, top: r.top, bottom: r.bottom, right: r.right, width: r.width, height: r.height });

  function runSlash(index) {
    if (!s?.slash) return false;
    const item = s.slash.items[index ?? s.slash.active];
    if (!item) return false;
    const { end } = range();
    const result = applySlashCommand(item.id, { text: s.text, chars: s.chars, start: s.slash.start, end });
    closeSlash();
    s.pending = null;
    commit(result.text, result.chars, { selStart: result.caret, forceRender: true });
    if (result.fontFamily === "mono") patchElement((element) => ({ ...element, fontFamily: FONT_IDS.mono }), CaptureUpdateAction.IMMEDIATELY);
    s.ce.focus({ preventScroll: true });
    return true;
  }

  function moveSlash(delta) {
    const n = s.slash.items.length;
    s.slash.active = (s.slash.active + delta + n) % n;
    slashStore.set({ active: s.slash.active });
  }

  /* ------------------------------------------------------------ keyboard */

  function forwardToExcalidraw(event) {
    const { textarea } = s;
    textarea.onkeydown?.(event);
    // Cmd/Ctrl+Enter must always leave edit mode, even if Excalidraw's handler declined.
    if (event.key === "Enter" && isMod(event)) {
      setTimeout(() => { if (s && s.textarea.isConnected) s.textarea.onblur?.(new FocusEvent("blur")); }, 0);
    }
  }

  function exitEmptyBlockLine() {
    const { start, end } = range();
    if (start !== end) return false;
    const line = lineBounds(s.text, end);
    if (line.start !== line.end) return false;
    const prev = line.start > 0 ? s.chars[line.start - 1] : null;
    const own = s.text[line.end] === "\n" ? s.chars[line.end] : null;
    if (!prev?.block && !own?.block) return false;
    let chars = s.chars.slice();
    if (prev?.block) chars[line.start - 1] = attrs({ ...prev, block: "" });
    if (own?.block) chars[line.end] = attrs({ ...own, block: "" });
    s.pending = null;
    commit(s.text, chars, { selStart: end, forceRender: true });
    return true;
  }

  function onCeKeyDown(event) {
    if (!s || event.isComposing) return;
    const key = event.key;

    if (s.slash) {
      if (key === "ArrowDown") { event.preventDefault(); event.stopPropagation(); moveSlash(1); return; }
      if (key === "ArrowUp") { event.preventDefault(); event.stopPropagation(); moveSlash(-1); return; }
      if (key === "Enter" || key === "Tab") { event.preventDefault(); event.stopPropagation(); runSlash(); return; }
      if (key === "Escape") { event.preventDefault(); event.stopPropagation(); s.slashDismissedAt = s.slash.start; closeSlash(); return; }
    }

    if (isMod(event) && !event.altKey) {
      const k = key.toLowerCase();
      const stop = () => { event.preventDefault(); event.stopPropagation(); };
      if (k === "b" && !event.shiftKey) { stop(); toggleMark("bold"); return; }
      if (k === "x" && event.shiftKey) { stop(); toggleMark("strike"); return; }
      if (k === "e" && !event.shiftKey) { stop(); toggleMark("code"); return; }
      if (k === "z") { stop(); event.shiftKey ? redo() : undo(); return; }
      if (k === "y") { stop(); redo(); return; }
      if (key === "Enter") { event.preventDefault(); forwardToExcalidraw(event); event.stopPropagation(); return; }
    }

    const { start, end } = range();
    if (!isMod(event) && !event.altKey && (key === " " || key === "Enter" || key === "Tab" || key === "Backspace")) {
      if (key === "Enter" && !event.shiftKey && exitEmptyBlockLine()) { event.preventDefault(); event.stopPropagation(); return; }
      const edit = getMarkdownListEdit({
        value: s.text, selectionStart: start, selectionEnd: end, key, shiftKey: event.shiftKey,
        isHeading: Boolean(editingElement()?.customData?.markdownHeading),
      });
      if (edit) {
        event.preventDefault(); event.stopPropagation(); applyTextEdit(edit);
        if (key === " " && !edit.headingLevel) { alignListInBox(apiRef.current, editingElement()); syncStyles(); }
        return;
      }
    }
    if (key === "Enter") { event.preventDefault(); event.stopPropagation(); document.execCommand("insertLineBreak"); return; }
    if (key === "Tab") { event.preventDefault(); event.stopPropagation(); document.execCommand("insertText", false, event.shiftKey ? "" : "    "); return; }
    // Escape, zoom and font-size shortcuts live in Excalidraw's handler.
    forwardToExcalidraw(event);
    event.stopPropagation(); // typing must never reach canvas hotkeys
  }

  function onCePaste(event) {
    event.preventDefault();
    const text = (event.clipboardData?.getData("text/plain") || "").replace(/\r\n?/g, "\n");
    if (!text) return;
    const { start, end } = range();
    const edit = getListPasteEdit({ value: s.text, selectionStart: start, selectionEnd: end, text });
    if (edit) applyTextEdit({ ...edit });
    else document.execCommand("insertText", false, text);
  }

  function onCePointerDown(event) {
    event.stopPropagation();
    const box = event.target instanceof Element ? event.target.closest("[data-sk-check]") : null;
    if (box && event.button === 0) {
      const leaf = box.firstChild;
      if (leaf) {
        const offset = pointToOffset(s.ce, leaf, 0);
        const rect = box.getBoundingClientRect();
        if (event.clientX <= rect.right + 2) { event.preventDefault(); toggleCheckboxAt(offset); }
      }
    }
  }

  function onSelectionChange() {
    if (!s || document.activeElement !== s.ce) return;
    const offsets = getOffsets(s.ce);
    if (!offsets) return;
    if (s.pending && offsets.start === offsets.end && offsets.end !== s.pendingCaret) s.pending = null;
    const { textarea } = s;
    if (textarea.selectionStart !== offsets.start || textarea.selectionEnd !== offsets.end) {
      s.syncing = true; s.nativeSetSelectionRange(offsets.start, offsets.end); s.syncing = false;
    }
    publish();
    if (s.slashDismissedAt !== undefined && offsets.end !== s.slashDismissedAt + 1) s.slashDismissedAt = undefined;
    if (s.slashDismissedAt === undefined) updateSlash(); else if (s.slash) closeSlash();
  }

  /* ------------------------------------------------------------ mount / unmount */

  function mount(textarea) {
    unmount();
    const element = editingElement();
    // Text bound to a shape (labels, sticky notes) keeps Excalidraw's native editor.
    if (element?.containerId) return;
    const ce = document.createElement("div");
    ce.className = `${RICH_EDITOR_CLASS} sketchizi-runs-editor`;
    ce.contentEditable = "true";
    ce.spellcheck = true;
    ce.dir = "auto";
    ce.dataset.type = "wysiwyg"; // Excalidraw's isWritableElement(): keep canvas hotkeys out
    ce.setAttribute("role", "textbox");
    ce.setAttribute("aria-multiline", "true");
    ce.setAttribute("aria-label", "Text node editor");
    textarea.parentNode.insertBefore(ce, textarea);

    const text = textarea.value;
    const chars = element ? charsFor(element, text) : charsFor({ originalText: text }, text);
    const nativeSetSelectionRange = textarea.setSelectionRange.bind(textarea);
    const nativeSelect = textarea.select.bind(textarea);
    s = {
      textarea, ce, nativeSetSelectionRange, text, chars, elementId: element?.id ?? null, pending: null, pendingCaret: -1,
      composing: false, syncing: false, moving: false, slash: null, observer: null, containerObserver: null,
      undo: { stack: [], index: -1, lastTime: 0, lastTyping: false },
    };

    textarea.dataset.skRichEditor = "1";
    textarea.style.visibility = "hidden";
    textarea.style.pointerEvents = "none";
    // Excalidraw re-focuses its textarea after every scene update and selects/sets ranges on it.
    // It also does so from a timer, which can fire after this editor has already closed: then there is nothing to focus.
    textarea.focus = (options) => {
      const session = s;
      if (session?.ce !== ce) return;
      session.moving = true; ce.focus(options); session.moving = false;
    };
    textarea.setSelectionRange = (a, b, d) => { nativeSetSelectionRange(a, b, d); if (!s?.syncing && s?.ce === ce) setOffsets(ce, a, b); };
    textarea.select = () => { nativeSelect(); if (s?.ce === ce) setOffsets(ce, 0, textarea.value.length); };

    ce.addEventListener("input", onCeInput);
    ce.addEventListener("keydown", onCeKeyDown);
    ce.addEventListener("paste", onCePaste);
    ce.addEventListener("pointerdown", onCePointerDown);
    ce.addEventListener("dblclick", (event) => event.stopPropagation());
    ce.addEventListener("compositionstart", () => { if (s) s.composing = true; });
    ce.addEventListener("compositionend", () => { if (!s) return; s.composing = false; processInput("insertCompositionText", null); });
    ce.addEventListener("blur", (event) => {
      if (!s || s.ce !== ce || s.moving) return;
      // Focus moving into the text dock (the custom font size field) must not commit the node; the field hands focus back.
      if (event.relatedTarget instanceof Element && event.relatedTarget.closest(".sk-td")) return;
      closeSlash();
      textarea.onblur?.(event); // same commit path as a textarea blur
    });

    syncStyles();
    const start = textarea.selectionStart, end = textarea.selectionEnd;
    renderModel(ce, text, chars, { darkFilter: darkFilter() });
    s.moving = true; ce.focus({ preventScroll: true }); s.moving = false;
    setOffsets(ce, start, end);
    pushUndo(start, end, false);

    editorBridge.session = {
      elementId: s.elementId,
      getRange: () => range(),
      getChars: () => s.chars,
      getText: () => s.text,
      flagState: (flag) => (s.pending && flag in s.pending && range().start === range().end ? (s.pending[flag] ? "all" : "none") : flagState(s.chars, range().start, range().end, flag)),
      colorState: (base) => colorState(s.chars, range().start, range().end, base),
      toggleMark, applyColor, clearFormatting, replaceModel, runSlash, closeSlash,
      /** Put the caret / highlight back in the editor (after a dock field had focus). */
      refocus: () => { if (!s) return; s.moving = true; s.ce.focus({ preventScroll: true }); s.moving = false; setOffsets(s.ce, s.lastStart ?? 0, s.lastEnd ?? s.lastStart ?? 0); },
      /** Leave edit mode exactly like a blur would. */
      commit: () => { if (s) s.textarea.onblur?.(new FocusEvent("blur")); },
      slashActive: () => Boolean(s.slash),
    };
    publish();

    if (typeof MutationObserver === "function") {
      s.observer = new MutationObserver(() => syncStyles());
      s.observer.observe(textarea, { attributes: true, attributeFilter: ["style"] });
      s.containerObserver = new MutationObserver(() => { if (!textarea.isConnected) unmount(); });
      s.containerObserver.observe(textarea.parentNode, { childList: true });
    }
  }

  function unmount() {
    if (!s) return;
    const { ce, observer, containerObserver } = s;
    observer?.disconnect();
    containerObserver?.disconnect();
    ce.remove();
    s = null;
    editorBridge.session = null;
    selectionStore.set(IDLE_SELECTION);
    slashStore.set(IDLE_SLASH);
  }

  const onFocusIn = (event) => { if (isTextarea(event.target) && event.target.dataset.skRichEditor !== "1") mount(event.target); };
  // Moving focus from the textarea to the editor must not count as leaving it: Excalidraw commits on textarea blur.
  const onWindowBlur = (event) => {
    if (!s || event.target !== s.textarea) return;
    if (s.moving || event.relatedTarget === s.ce) event.stopImmediatePropagation();
  };
  // Dock changes the node (font, badge, size) while editing: restyle the editor.
  const onRichChanged = () => { if (s) { syncStyles(); } };

  window.addEventListener("blur", onWindowBlur, true);
  document.addEventListener("focusin", onFocusIn, true);
  document.addEventListener("selectionchange", onSelectionChange);
  window.addEventListener(RICH_CHANGED_EVENT, onRichChanged);
  return () => {
    window.removeEventListener("blur", onWindowBlur, true);
    document.removeEventListener("focusin", onFocusIn, true);
    document.removeEventListener("selectionchange", onSelectionChange);
    window.removeEventListener(RICH_CHANGED_EVENT, onRichChanged);
    unmount();
  };
}
