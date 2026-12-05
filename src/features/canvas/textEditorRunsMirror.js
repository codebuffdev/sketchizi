// Editor-side support for inline text colors.
//
// Excalidraw's own editor is a <textarea>, which can show only one color and whose
// native ::selection highlight hides anything layered beneath it. While a text
// element is being edited we therefore swap the visible editor for a single
// contentEditable <div> that renders element.customData.runs as colored <span>s.
// Selecting text in it highlights the background *behind* real glyphs, so the text
// can never disappear.
//
// Excalidraw's textarea stays in the DOM as the hidden model: its value, selection
// and input/keydown handlers keep driving Excalidraw's resize, submit and undo logic.
//
//   contentEditable --input--> textarea.value + input event --> Excalidraw onChange
//   contentEditable --selectionchange--> textarea selection (+ "select" event for the toolbar tracker)
//   toolbar color swatch --> runs in scene --TEXT_RUNS_CHANGED_EVENT--> re-render spans, restore selection
//
// On submit Excalidraw removes the textarea; the editor is unmounted and the
// <canvas> draws the committed runs.

import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { baseColorOf, compactRuns, getElementRuns, runsForText, setElementRuns } from "./textRuns.js";
import { getOffsets, readModel, renderRuns, setOffsets } from "./runsDom.js";
import { NATIVE_RICH_TEXT_HTML_KEY, NATIVE_RICH_TEXT_COLOR_KEY, sanitizeNativeRichTextHtml, plainTextFromRichHtml, normalizeNativeRichTextDom } from "./nativeRichTextHtml.js";

export const TEXT_RUNS_CHANGED_EVENT = "sketchizi:text-runs-changed";
export const RUNS_EDITOR_CLASS = "sketchizi-runs-editor";
const EDITOR_SELECTOR = ".excalidraw-textEditorContainer textarea";
const DARK_FILTER = "invert(93%) hue-rotate(180deg)";
const COPIED_STYLES = [
  "position", "left", "top", "width", "transform", "transformOrigin", "opacity", "zIndex",
  "fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing", "textAlign",
  "whiteSpace", "wordBreak", "overflowWrap", "boxSizing", "direction",
];
// Keys Excalidraw's textarea handler reacts to (submit, zoom, font size, save).
const isPlainEnter = (event) => event.key === "Enter" && !event.ctrlKey && !event.metaKey;

const isTextarea = (node) => node instanceof HTMLTextAreaElement && node.matches(EDITOR_SELECTOR);

function activeListItem(editor) {
  const selection = window.getSelection?.();
  const node = selection?.anchorNode;
  const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
  const item = element?.closest?.("li");
  return item && editor.contains(item) ? item : null;
}
function indentListItem(item) {
  const list = item?.parentElement;
  const previous = item?.previousElementSibling;
  if (!list || !["OL", "UL"].includes(list.tagName) || !previous) return false;
  let nested = [...previous.children].find((child) => child.tagName === list.tagName);
  if (!nested) { nested = document.createElement(list.tagName.toLowerCase()); if (list.tagName === "OL") nested.start = 1; previous.appendChild(nested); }
  nested.appendChild(item);
  return true;
}
function outdentListItem(item) {
  const list = item?.parentElement;
  const parentItem = list?.parentElement;
  if (!list || parentItem?.tagName !== "LI") return false;
  const parentList = parentItem.parentElement;
  if (!parentList || !["OL", "UL"].includes(parentList.tagName)) return false;
  const following = [];
  for (let sibling = item.nextElementSibling; sibling; sibling = sibling.nextElementSibling) following.push(sibling);
  if (following.length) {
    let nested = [...item.children].find((child) => child.tagName === list.tagName);
    if (!nested) { nested = document.createElement(list.tagName.toLowerCase()); if (list.tagName === "OL") nested.start = 1; item.appendChild(nested); }
    following.forEach((sibling) => nested.appendChild(sibling));
  }
  parentList.insertBefore(item, parentItem.nextSibling);
  if (!list.children.length) list.remove();
  return true;
}
function exitEmptyListItem(item) {
  const list = item?.parentElement;
  if (!list || !["OL", "UL"].includes(list.tagName)) return false;
  const following = [];
  for (let sibling = item.nextElementSibling; sibling; sibling = sibling.nextElementSibling) following.push(sibling);
  const nextNumber = Number(list.getAttribute("start") || 1) + [...list.children].indexOf(item) + 1;
  const continuation = following.length ? document.createElement(list.tagName.toLowerCase()) : null;
  if (continuation) { if (list.tagName === "OL") continuation.setAttribute("start", String(nextNumber)); following.forEach((sibling) => continuation.appendChild(sibling)); }
  const paragraph = document.createElement("p");
  paragraph.appendChild(document.createElement("br"));
  list.parentNode.insertBefore(paragraph, list.nextSibling);
  if (continuation) paragraph.parentNode.insertBefore(continuation, paragraph.nextSibling);
  item.remove();
  if (!list.children.length) list.remove();
  const range = document.createRange(); range.setStart(paragraph, 0); range.collapse(true);
  const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
  return true;
}

function applyLiveBlockShortcut(editor) {
  const offsets = getOffsets(editor);
  if (!offsets || offsets.start !== offsets.end) return false;
  const text = plainTextFromRichHtml(editor.innerHTML);
  const lineStart = text.lastIndexOf("\n", Math.max(0, offsets.end - 1)) + 1;
  const marker = text.slice(lineStart, offsets.end);
  if (!["# ", "## ", "- ", "* ", "1. "].includes(marker)) return false;
  setOffsets(editor, lineStart, offsets.end);
  document.execCommand("delete", false);
  if (marker === "# ") document.execCommand("formatBlock", false, "H1");
  else if (marker === "## ") document.execCommand("formatBlock", false, "H2");
  else if (marker === "- " || marker === "* ") document.execCommand("insertUnorderedList", false);
  else document.execCommand("insertOrderedList", false);
  return true;
}

export function attachTextRunsEditor({ apiRef }) {
  let session = null; // { textarea, ce, observer, containerObserver, nativeSetSelectionRange, syncing, moving }

  const api = () => apiRef?.current;
  const editingElement = () => {
    const id = api()?.getAppState?.()?.editingTextElement?.id;
    if (!id) return null;
    return (api().getSceneElementsIncludingDeleted?.() || api().getSceneElements?.() || []).find((element) => element.id === id) || null;
  };
  const isDark = () => api()?.getAppState?.()?.theme === "dark";

  function syncStyles() {
    if (!session) return;
    const { textarea, ce } = session;
    if (!textarea.isConnected) return unmount();
    const computed = getComputedStyle(textarea);
    for (const name of COPIED_STYLES) ce.style[name] = computed[name];
    const element = editingElement();
    const richColor = element?.customData?.[NATIVE_RICH_TEXT_COLOR_KEY];
    Object.assign(ce.style, {
      height: "auto", minHeight: computed.height, margin: "0", border: "0", padding: "0", overflow: "visible",
      color: richColor || computed.color, background: "transparent",
      filter: richColor && isDark() ? DARK_FILTER : "none",
    });
    session.observer?.takeRecords();
  }

  function renderFromElement({ keepSelection = true } = {}) {
    if (!session) return;
    const { textarea, ce } = session;
    const element = editingElement();
    const text = textarea.value;
    const runs = element ? runsForText(element, text) : (text ? [{ text }] : []);
    const saved = keepSelection ? { start: textarea.selectionStart, end: textarea.selectionEnd } : null;
    const richHtml = element?.customData?.[NATIVE_RICH_TEXT_HTML_KEY];
    if (richHtml && plainTextFromRichHtml(richHtml) === text) {
      ce.innerHTML = sanitizeNativeRichTextHtml(richHtml);
      normalizeNativeRichTextDom(ce);
      ce.dataset.skRichEnabled = "1";
    } else {
      delete ce.dataset.skRichEnabled;
      renderRuns(ce, runs, { darkFilter: isDark() ? DARK_FILTER : "" });
    }
    if (saved && document.activeElement === ce) setOffsets(ce, saved.start, saved.end);
  }

  function pushSelectionToTextarea() {
    if (!session || document.activeElement !== session.ce) return;
    const offsets = getOffsets(session.ce);
    if (!offsets) return;
    const { textarea } = session;
    if (textarea.selectionStart === offsets.start && textarea.selectionEnd === offsets.end) return;
    session.syncing = true;
    session.nativeSetSelectionRange(offsets.start, offsets.end);
    session.syncing = false;
    // The toolbar's selection tracker listens for "select" on the editor textarea.
    textarea.dispatchEvent(new Event("select", { bubbles: true }));
  }

  function onCeInput() {
    if (!session || session.formattingShortcut) return;
    const { textarea, ce } = session;
    const alreadyRich = ce.dataset.skRichEnabled === "1" || Boolean(editingElement()?.customData?.[NATIVE_RICH_TEXT_HTML_KEY]);
    if (alreadyRich) normalizeNativeRichTextDom(ce);
    session.formattingShortcut = true;
    const appliedShortcut = applyLiveBlockShortcut(ce);
    session.formattingShortcut = false;
    if (appliedShortcut) {
      ce.dataset.skRichEnabled = "1";
      ce.dataset.skRichFormatCommit = "1";
      onCeInput();
      return;
    }
    const model = readModel(ce);
    const richEnabled = ce.dataset.skRichEnabled === "1" || Boolean(editingElement()?.customData?.[NATIVE_RICH_TEXT_HTML_KEY]);
    const text = model.text;
    const runs = model.runs;
    const offsets = getOffsets(ce);
    textarea.value = text;
    if (offsets) {
      session.syncing = true;
      session.nativeSetSelectionRange(offsets.start, offsets.end);
      session.syncing = false;
    }
    textarea.dispatchEvent(new Event("input")); // Excalidraw's onChange: text, resize, containers
    const element = editingElement();
    const apiNow = api();
    if (!element || !apiNow) return;
    if (richEnabled) {
      const html = sanitizeNativeRichTextHtml(ce.innerHTML);
      const customData = {
        ...(element.customData || {}),
        [NATIVE_RICH_TEXT_HTML_KEY]: html,
        [NATIVE_RICH_TEXT_COLOR_KEY]: element.customData?.[NATIVE_RICH_TEXT_COLOR_KEY] || (element.strokeColor === "transparent" ? "#1e1e1e" : element.strokeColor),
      };
      const formatCommit = ce.dataset.skRichFormatCommit === "1";
      delete ce.dataset.skRichFormatCommit;
      const elements = apiNow.getSceneElementsIncludingDeleted?.() || apiNow.getSceneElements?.() || [];
      apiNow.updateScene?.({
        elements: elements.map((item) => item.id === element.id
          ? { ...item, strokeColor: "transparent", customData, version: (Number(item.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: Date.now() }
          : item),
        captureUpdate: formatCommit ? CaptureUpdateAction.IMMEDIATELY : CaptureUpdateAction.NEVER,
      });
      pushSelectionToTextarea();
      return;
    }
    const hasColor = compactRuns(runs, baseColorOf(element)).some((run) => run.color);
    if (!hasColor && !getElementRuns(element).length) return;
    const elements = apiNow.getSceneElementsIncludingDeleted?.() || apiNow.getSceneElements?.() || [];
    apiNow.updateScene?.({
      elements: elements.map((item) => (item.id === element.id
        ? { ...setElementRuns(item, runs), version: (Number(item.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: Date.now() }
        : item)),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    pushSelectionToTextarea();
  }

  function onCeKeyDown(event) {
    if (!session) return;
    const { textarea, ce } = session;
    if (event.isComposing) return;
    if ((event.metaKey || event.ctrlKey) && ["b", "i", "u", "e"].includes(event.key.toLowerCase())) {
      event.preventDefault();
      const command = event.key.toLowerCase() === "e" ? "code" : ({ b: "bold", i: "italic", u: "underline" })[event.key.toLowerCase()];
      if (command === "code") {
        const selected = window.getSelection?.()?.toString() || "";
        if (selected) document.execCommand("insertHTML", false, `<code>${selected.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</code>`);
      } else document.execCommand(command, false);
      ce.dataset.skRichEnabled = "1";
      ce.dataset.skRichFormatCommit = "1";
      ce.dispatchEvent(new Event("input", { bubbles: true }));
      event.stopPropagation();
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      const item = activeListItem(ce);
      if (item) {
        if (event.shiftKey) outdentListItem(item); else indentListItem(item);
        ce.dataset.skRichEnabled = "1";
        ce.dataset.skRichFormatCommit = "1";
        ce.dispatchEvent(new Event("input", { bubbles: true }));
      } else if (!event.shiftKey) document.execCommand("insertText", false, "    ");
      return;
    }
    if (isPlainEnter(event)) {
      const item = activeListItem(ce);
      if (item && !item.textContent.trim()) {
        event.preventDefault();
        if (!outdentListItem(item)) exitEmptyListItem(item);
        ce.dataset.skRichEnabled = "1";
        ce.dataset.skRichFormatCommit = "1";
        ce.dispatchEvent(new Event("input", { bubbles: true }));
        return;
      }
      if (item) return; // native contentEditable Enter creates the next semantic list item
      event.preventDefault();
      document.execCommand("insertLineBreak");
      return;
    }
    // Escape, Ctrl/Cmd+Enter, zoom and font-size shortcuts live in Excalidraw's handler.
    textarea.onkeydown?.(event);
    event.stopPropagation(); // typing must never reach canvas hotkeys
    void ce;
  }

  function onCePaste(event) {
    event.preventDefault();
    const text = (event.clipboardData?.getData("text/plain") || "").replace(/\r\n?/g, "\n");
    if (text) document.execCommand("insertText", false, text);
  }

  function onSelectionChange() { pushSelectionToTextarea(); }

  function mount(textarea) {
    unmount();
    const ce = document.createElement("div");
    ce.className = RUNS_EDITOR_CLASS;
    ce.contentEditable = "true";
    ce.spellcheck = true;
    ce.setAttribute("spellcheck", "true");
    ce.dir = "auto";
    ce.dataset.type = "wysiwyg"; // Excalidraw's isWritableElement(): keep canvas hotkeys out of this editor
    ce.setAttribute("role", "textbox");
    ce.setAttribute("aria-multiline", "true");
    textarea.parentNode.insertBefore(ce, textarea);

    const nativeSetSelectionRange = textarea.setSelectionRange.bind(textarea);
    const nativeSelect = textarea.select.bind(textarea);
    session = { textarea, ce, nativeSetSelectionRange, syncing: false, moving: false, formattingShortcut: false, observer: null, containerObserver: null };

    // Hidden model: keeps size/position/value for Excalidraw but never paints or takes input.
    textarea.dataset.skRunsEditor = "1";
    textarea.style.visibility = "hidden";
    textarea.style.pointerEvents = "none";

    // Excalidraw re-focuses its textarea after every scene update and selects/sets ranges on it.
    textarea.focus = (options) => { session.moving = true; ce.focus(options); session.moving = false; };
    textarea.setSelectionRange = (start, end, direction) => {
      nativeSetSelectionRange(start, end, direction);
      if (!session?.syncing && session?.ce === ce) setOffsets(ce, start, end);
    };
    textarea.select = () => { nativeSelect(); if (session?.ce === ce) setOffsets(ce, 0, textarea.value.length); };

    ce.addEventListener("input", onCeInput);
    ce.addEventListener("keydown", onCeKeyDown);
    ce.addEventListener("paste", onCePaste);
    ce.addEventListener("pointerdown", (event) => event.stopPropagation());
    ce.addEventListener("dblclick", (event) => event.stopPropagation());
    ce.addEventListener("blur", (event) => {
      if (!session || session.ce !== ce || session.moving) return;
      textarea.onblur?.(event); // same commit path as a textarea blur
    });

    syncStyles();
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const initialElement = editingElement();
    const initialHtml = initialElement?.customData?.[NATIVE_RICH_TEXT_HTML_KEY];
    if (initialHtml && plainTextFromRichHtml(initialHtml) === textarea.value) {
      ce.innerHTML = sanitizeNativeRichTextHtml(initialHtml);
      normalizeNativeRichTextDom(ce);
      ce.dataset.skRichEnabled = "1";
    } else {
      renderRuns(ce, runsForText(initialElement || { originalText: textarea.value }, textarea.value), { darkFilter: isDark() ? DARK_FILTER : "" });
    }
    session.moving = true;
    ce.focus({ preventScroll: true });
    session.moving = false;
    setOffsets(ce, start, end);

    if (typeof MutationObserver === "function") {
      session.observer = new MutationObserver(() => syncStyles());
      session.observer.observe(textarea, { attributes: true, attributeFilter: ["style"] });
      session.containerObserver = new MutationObserver(() => { if (!textarea.isConnected) unmount(); });
      session.containerObserver.observe(textarea.parentNode, { childList: true });
    }
  }

  function unmount() {
    if (!session) return;
    const { ce, observer, containerObserver } = session;
    observer?.disconnect();
    containerObserver?.disconnect();
    ce.remove();
    session = null;
  }

  const onFocusIn = (event) => {
    if (isTextarea(event.target) && event.target.dataset.skRunsEditor !== "1") mount(event.target);
  };

  // Moving focus from the textarea to the editor must not count as leaving the editor:
  // Excalidraw commits and closes on textarea blur.
  const onWindowBlur = (event) => {
    if (!session || event.target !== session.textarea) return;
    if (session.moving || event.relatedTarget === session.ce) event.stopImmediatePropagation();
  };

  const onChanged = () => {
    if (!session) return;
    syncStyles();
    renderFromElement();
    requestAnimationFrame(() => { syncStyles(); renderFromElement(); }); // scene updates can change font or rich-text color
  };

  window.addEventListener("blur", onWindowBlur, true);
  document.addEventListener("focusin", onFocusIn, true);
  document.addEventListener("selectionchange", onSelectionChange);
  window.addEventListener(TEXT_RUNS_CHANGED_EVENT, onChanged);
  return () => {
    window.removeEventListener("blur", onWindowBlur, true);
    document.removeEventListener("focusin", onFocusIn, true);
    document.removeEventListener("selectionchange", onSelectionChange);
    window.removeEventListener(TEXT_RUNS_CHANGED_EVENT, onChanged);
    unmount();
  };
}
