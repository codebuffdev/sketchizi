import { useCallback, useEffect, useRef, useState } from "react";
import "./canvas-rich-text.css";

const STORAGE_KEY = "sketchiziRichTextBoxes";
const MIN_WIDTH = 210;
const MAX_WIDTH = 720;
const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || min));
const makeId = () => `rt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const escapeHtml = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const ALLOWED_TAGS = new Set(["B", "STRONG", "I", "EM", "U", "S", "CODE", "MARK", "BR", "P", "DIV", "H2", "H3", "UL", "OL", "LI", "BLOCKQUOTE", "SPAN"]);
export function sanitizeCanvasRichTextHtml(html) {
  if (typeof document === "undefined") return escapeHtml(String(html || ""));
  const parsed = new DOMParser().parseFromString(String(html || ""), "text/html");
  const clean = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.COMMENT_NODE) { child.remove(); continue; }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      if (!ALLOWED_TAGS.has(child.tagName)) {
        child.replaceWith(...child.childNodes);
        continue;
      }
      [...child.attributes].forEach((attribute) => {
        if (child.tagName === "OL" && attribute.name === "start" && /^\d+$/.test(attribute.value)) return;
        if (child.tagName === "SPAN" && attribute.name === "style") {
          const color = child.style.color;
          child.removeAttribute("style");
          if (/^(#[0-9a-f]{3,8}|rgb(a)?\([\d.,% ]+\))$/i.test(color)) child.style.color = color;
        } else child.removeAttribute(attribute.name);
      });
      clean(child);
    }
  };
  clean(parsed.body);
  return parsed.body.innerHTML;
}
export function normalizeCanvasRichTextBoxes(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((box) => box && typeof box.id === "string").map((box) => {
    const html = sanitizeCanvasRichTextHtml(box.html || "");
    return {
      id: box.id, x: Number(box.x) || 0, y: Number(box.y) || 0,
      width: clamp(box.width, MIN_WIDTH, MAX_WIDTH),
      fontStyle: box.fontStyle === "sketch" ? "sketch" : "sans",
      accent: ["open", "emerald", "amber", "sky"].includes(box.accent) ? box.accent : "open",
      html,
      text: String(box.text || plainText(html)),
    };
  });
}
const plainText = (html) => {
  if (typeof document === "undefined") return String(html || "").replace(/<[^>]*>/g, " ");
  const node = document.createElement("div"); node.innerHTML = sanitizeCanvasRichTextHtml(html);
  return (node.innerText || node.textContent || "").replace(/\u00a0/g, " ");
};
const swatches = [{ id: "open", label: "Open" }, { id: "emerald", label: "Emerald" }, { id: "amber", label: "Amber" }, { id: "sky", label: "Sky" }];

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
  if (!nested) {
    nested = document.createElement(list.tagName.toLowerCase());
    if (list.tagName === "OL") nested.setAttribute("start", "1");
    previous.appendChild(nested);
  }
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
    if (!nested) {
      nested = document.createElement(list.tagName.toLowerCase());
      if (list.tagName === "OL") nested.setAttribute("start", "1");
      item.appendChild(nested);
    }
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
  if (continuation) {
    if (list.tagName === "OL") continuation.setAttribute("start", String(nextNumber));
    following.forEach((sibling) => continuation.appendChild(sibling));
  }
  const paragraph = document.createElement("p");
  paragraph.appendChild(document.createElement("br"));
  list.parentNode.insertBefore(paragraph, list.nextSibling);
  if (continuation) paragraph.parentNode.insertBefore(continuation, paragraph.nextSibling);
  item.remove();
  if (!list.children.length) list.remove();
  const range = document.createRange();
  range.setStart(paragraph, 0); range.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges(); selection.addRange(range);
  return true;
}

const commands = [{ command: "bold", label: "B", title: "Bold" }, { command: "italic", label: "I", title: "Italic" }, { command: "underline", label: "U", title: "Underline" }, { command: "code", label: "`", title: "Inline code" }, { command: "highlight", label: "Mark", title: "Highlight" }];

export default function CanvasRichTextLayer({ canvasRootRef, apiRef, onChange = null, canEdit = true, isDarkTheme = true, canvasRevision = 0 }) {
  const [boxes, setBoxes] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [hoverId, setHoverId] = useState(null);
  const [selection, setSelection] = useState(null);
  const [camera, setCamera] = useState({ zoom: 1, scrollX: 0, scrollY: 0 });
  const [drag, setDrag] = useState(null);
  const [resize, setResize] = useState(null);
  const savedRange = useRef(null);
  const editorRefs = useRef(new Map());
  const boxesRef = useRef(boxes);
  boxesRef.current = boxes;

  const readCamera = useCallback(() => {
    const state = apiRef?.current?.getAppState?.() || {};
    setCamera({ zoom: Number(state.zoom?.value ?? state.zoom) || 1, scrollX: Number(state.scrollX) || 0, scrollY: Number(state.scrollY) || 0 });
  }, [apiRef]);

  useEffect(() => {
    const state = apiRef?.current?.getAppState?.() || {};
    setBoxes(normalizeCanvasRichTextBoxes(state[STORAGE_KEY]));
    readCamera();
  }, [apiRef, readCamera, canvasRevision]);

  const persist = useCallback((next) => {
    const normalized = normalizeCanvasRichTextBoxes(next);
    boxesRef.current = normalized;
    setBoxes(normalized);
    apiRef?.current?.updateScene?.({ appState: { [STORAGE_KEY]: normalized }, captureUpdate: "IMMEDIATELY" });
    const api = apiRef?.current;
    if (api && onChange) onChange(api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || [], { ...(api.getAppState?.() || {}), [STORAGE_KEY]: normalized }, api.getFiles?.() || {});
  }, [apiRef, onChange]);

  const patch = useCallback((id, changes) => {
    persist(boxesRef.current.map((box) => box.id === id ? { ...box, ...changes } : box));
  }, [persist]);

  useEffect(() => {
    const root = canvasRootRef?.current;
    if (!root || !canEdit) return undefined;
    const onPointerDown = (event) => {
      if (event.button !== 0 || !(event.target instanceof Element) || !event.target.matches("canvas.excalidraw__canvas.interactive")) return;
      if (event.target.closest(".canvas-rich-text-layer")) return;
      if (activeId) {
        const current = boxesRef.current.find((item) => item.id === activeId);
        const editor = editorRefs.current.get(activeId);
        const html = sanitizeCanvasRichTextHtml(editor?.innerHTML || current?.html || "");
        const settledBoxes = plainText(html).trim() ? boxesRef.current.map((item) => item.id === activeId ? { ...item, html, text: plainText(html) } : item) : boxesRef.current.filter((item) => item.id !== activeId);
        persist(settledBoxes);
        setActiveId(null);
      }
      const rect = root.querySelector(".excalidraw__canvas-wrapper")?.getBoundingClientRect() || root.getBoundingClientRect();
      const state = apiRef?.current?.getAppState?.() || {};
      if (state.activeTool?.type && state.activeTool.type !== "selection") return;
      const zoom = Number(state.zoom?.value ?? state.zoom) || 1;
      const x = (event.clientX - rect.left) / zoom - (Number(state.scrollX) || 0);
      const y = (event.clientY - rect.top) / zoom - (Number(state.scrollY) || 0);
      // Let Excalidraw keep ownership of existing shapes. Only an empty-canvas
      // click creates a note; drawing tools and native text mode remain untouched.
      const hit = (apiRef?.current?.getSceneElements?.() || []).some((element) => {
        if (!element || element.isDeleted) return false;
        const left = Math.min(Number(element.x) || 0, (Number(element.x) || 0) + (Number(element.width) || 0));
        const right = Math.max(Number(element.x) || 0, (Number(element.x) || 0) + (Number(element.width) || 0));
        const top = Math.min(Number(element.y) || 0, (Number(element.y) || 0) + (Number(element.height) || 0));
        const bottom = Math.max(Number(element.y) || 0, (Number(element.y) || 0) + (Number(element.height) || 0));
        return x >= left && x <= right && y >= top && y <= bottom;
      });
      if (hit) return;
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation?.();
      const box = { id: makeId(), x, y, width: 320, fontStyle: "sans", accent: "open", html: "", text: "" };
      const next = [...boxesRef.current, box];
      persist(next); setActiveId(box.id); setSelection(null);
      requestAnimationFrame(() => editorRefs.current.get(box.id)?.focus());
    };
    root.addEventListener("pointerdown", onPointerDown, true);
    return () => root.removeEventListener("pointerdown", onPointerDown, true);
  }, [canvasRootRef, apiRef, canEdit, activeId, persist]);

  useEffect(() => {
    if (!activeId) return undefined;
    const settleOutside = (event) => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest(".canvas-rich-text-selection-pill") || target.matches("canvas.excalidraw__canvas.interactive")) return;
      const targetItem = target.closest(".canvas-rich-text-item");
      if (targetItem?.getAttribute("data-rich-text-id") === activeId) return;
      const box = boxesRef.current.find((item) => item.id === activeId);
      const editor = editorRefs.current.get(activeId);
      const html = sanitizeCanvasRichTextHtml(editor?.innerHTML || box?.html || "");
      const next = plainText(html).trim()
        ? boxesRef.current.map((item) => item.id === activeId ? { ...item, html, text: plainText(html) } : item)
        : boxesRef.current.filter((item) => item.id !== activeId);
      persist(next);
      setActiveId(null); setSelection(null);
    };
    document.addEventListener("pointerdown", settleOutside);
    return () => document.removeEventListener("pointerdown", settleOutside);
  }, [activeId, persist]);

  useEffect(() => {
    const root = canvasRootRef?.current;
    if (!root) return undefined;
    const update = () => {
      const sel = window.getSelection?.();
      if (!sel || sel.isCollapsed || !sel.rangeCount) { setSelection(null); savedRange.current = null; return; }
      const range = sel.getRangeAt(0);
      const editor = [...editorRefs.current.entries()].find(([, node]) => node && node.contains(range.commonAncestorContainer));
      if (!editor) { setSelection(null); savedRange.current = null; return; }
      const rect = range.getBoundingClientRect();
      if (!rect.width && !rect.height) { setSelection(null); return; }
      savedRange.current = range.cloneRange();
      const rootRect = root.getBoundingClientRect();
      setSelection({ id: editor[0], left: rect.left - rootRect.left + rect.width / 2, top: rect.top - rootRect.top, html: true });
    };
    document.addEventListener("selectionchange", update);
    root.addEventListener("keyup", update, true);
    root.addEventListener("mouseup", update, true);
    root.addEventListener("input", update, true);
    return () => { document.removeEventListener("selectionchange", update); root.removeEventListener("keyup", update, true); root.removeEventListener("mouseup", update, true); root.removeEventListener("input", update, true); };
  }, [canvasRootRef]);

  useEffect(() => {
    const root = canvasRootRef?.current;
    if (!root) return undefined;
    const update = () => readCamera();
    window.addEventListener("resize", update);
    const observer = new MutationObserver(update);
    const wrapper = root.querySelector(".excalidraw__canvas-wrapper");
    if (wrapper) observer.observe(wrapper, { attributes: true, attributeFilter: ["style", "class"] });
    return () => { window.removeEventListener("resize", update); observer.disconnect(); };
  }, [canvasRootRef, readCamera, canvasRevision]);

  useEffect(() => {
    if (!drag && !resize) return undefined;
    const move = (event) => {
      const root = canvasRootRef.current;
      if (!root) return;
      const scale = camera.zoom || 1;
      if (drag) patch(drag.id, { x: drag.x + (event.clientX - drag.startX) / scale, y: drag.y + (event.clientY - drag.startY) / scale });
      if (resize) patch(resize.id, { width: clamp(resize.width + (event.clientX - resize.startX) / scale, MIN_WIDTH, MAX_WIDTH) });
    };
    const up = () => { setDrag(null); setResize(null); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, [drag, resize, camera.zoom, canvasRootRef, patch]);

  const applyCommand = (command) => {
    const editor = editorRefs.current.get(activeId || selection?.id);
    if (!editor) return;
    editor.focus();
    const sel = window.getSelection();
    if (savedRange.current) { sel.removeAllRanges(); sel.addRange(savedRange.current); }
    if (command === "code" || command === "highlight") {
      const tag = command === "code" ? "code" : "mark";
      document.execCommand("insertHTML", false, `<${tag}>${sel.toString().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</${tag}>`);
    } else document.execCommand(command, false);
    const box = boxesRef.current.find((item) => item.id === (activeId || selection?.id));
    if (box) patch(box.id, { html: sanitizeCanvasRichTextHtml(editor.innerHTML), text: plainText(editor.innerHTML) });
    setSelection(null);
  };

  const handleInput = (box) => {
    const editor = editorRefs.current.get(box.id);
    if (!editor) return;
    const value = editor.innerHTML;
    const text = editor.innerText || "";
    const match = text.match(/(^|\n)(#{1,2}|[-*]|\d+\.) $/);
    if (match) {
      const marker = match[2];
      const range = document.createRange(); range.selectNodeContents(editor); range.collapse(false);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
      const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
      let lastText = null; while (walker.nextNode()) lastText = walker.currentNode;
      if (lastText && lastText.nodeValue.endsWith(marker + " ")) {
        const markerRange = document.createRange(); markerRange.setStart(lastText, lastText.nodeValue.length - marker.length - 1); markerRange.setEnd(lastText, lastText.nodeValue.length);
        sel.removeAllRanges(); sel.addRange(markerRange); document.execCommand("delete");
      }
      document.execCommand("formatBlock", false, marker.startsWith("#") ? (marker.length === 1 ? "H2" : "H3") : "P");
      if (marker === "-" || marker === "*") document.execCommand("insertUnorderedList", false);
      else if (/^\d+\.$/.test(marker)) document.execCommand("insertOrderedList", false);
    }
    patch(box.id, { html: sanitizeCanvasRichTextHtml(editor.innerHTML), text: plainText(editor.innerHTML) });
  };

  const rootRect = canvasRootRef.current?.getBoundingClientRect();
  if (!rootRect) return null;
  const canvasRect = canvasRootRef.current?.querySelector(".excalidraw__canvas-wrapper")?.getBoundingClientRect() || rootRect;
  const canvasOffsetX = canvasRect.left - rootRect.left;
  const canvasOffsetY = canvasRect.top - rootRect.top;
  return <div className={`canvas-rich-text-layer ${isDarkTheme ? "is-dark" : "is-light"}`} aria-label="Canvas rich text notes">
    {boxes.map((box) => {
      const left = canvasOffsetX + (box.x + camera.scrollX) * camera.zoom;
      const top = canvasOffsetY + (box.y + camera.scrollY) * camera.zoom;
      const active = activeId === box.id;
      return <div key={box.id} data-rich-text-id={box.id} className={`canvas-rich-text-item accent-${box.accent} ${active ? "is-active" : ""} ${hoverId === box.id ? "is-hovered" : ""}`}
        style={{ left, top, width: box.width * camera.zoom, fontSize: `${16 * camera.zoom}px` }} onMouseEnter={() => setHoverId(box.id)} onMouseLeave={() => setHoverId(null)}>
        {(active || hoverId === box.id) && <div className="canvas-rich-text-microbar" contentEditable={false}>
          <button title="Drag to move" className="canvas-rich-text-grip" onPointerDown={(event) => { event.preventDefault(); setDrag({ id: box.id, x: box.x, y: box.y, startX: event.clientX, startY: event.clientY }); }}><span aria-hidden="true">⠿</span><small>{Math.round(box.width)}px</small></button>
          <div className="canvas-rich-text-swatches">{swatches.map((swatch) => <button key={swatch.id} title={swatch.label} aria-label={swatch.label} className={`swatch swatch-${swatch.id} ${box.accent === swatch.id ? "selected" : ""}`} onClick={() => patch(box.id, { accent: swatch.id })} />)}</div>
          <button className="canvas-rich-text-font" onClick={() => patch(box.id, { fontStyle: box.fontStyle === "sketch" ? "sans" : "sketch" })}>{box.fontStyle === "sketch" ? "Sketch" : "Sans"}</button>
        </div>}
        <div ref={(node) => { if (node) { editorRefs.current.set(box.id, node); if (activeId !== box.id && node.dataset.savedHtml !== box.html) { node.innerHTML = sanitizeCanvasRichTextHtml(box.html); node.dataset.savedHtml = box.html; } } else editorRefs.current.delete(box.id); }}
          className={`canvas-rich-text-editor font-${box.fontStyle}`} contentEditable={canEdit} suppressContentEditableWarning
          role="textbox" aria-label="Canvas note" aria-multiline="true" data-placeholder="Write a note…"
          onFocus={() => setActiveId(box.id)} onInput={() => handleInput(box)}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && ["b", "i", "u", "e"].includes(event.key.toLowerCase())) {
              event.preventDefault(); applyCommand(event.key.toLowerCase() === "e" ? "code" : ({ b: "bold", i: "italic", u: "underline" })[event.key.toLowerCase()]);
            }
            if (event.key === "Escape") { event.preventDefault(); event.currentTarget.blur(); const html = sanitizeCanvasRichTextHtml(event.currentTarget.innerHTML); if (!plainText(html).trim()) persist(boxesRef.current.filter((item) => item.id !== box.id)); setActiveId(null); setSelection(null); }
            if (event.key === "Tab") {
              event.preventDefault();
              const item = activeListItem(event.currentTarget);
              if (item) { if (event.shiftKey) outdentListItem(item); else indentListItem(item); handleInput(box); }
            }
            if (event.key === "Enter") {
              const item = activeListItem(event.currentTarget);
              if (item && !item.textContent.trim()) {
                event.preventDefault();
                if (!outdentListItem(item)) exitEmptyListItem(item);
                handleInput(box);
              }
            }
          }}
          onBlur={(event) => {
            if (!boxesRef.current.some((item) => item.id === box.id)) return;
            const html = sanitizeCanvasRichTextHtml(event.currentTarget.innerHTML);
            patch(box.id, { html, text: plainText(html) });
            window.setTimeout(() => { if (!canvasRootRef.current?.contains(document.activeElement)) setActiveId(null); }, 0);
          }}
        />
        <div className="canvas-rich-text-width-handle" title="Resize note" onPointerDown={(event) => { event.preventDefault(); event.stopPropagation(); setResize({ id: box.id, width: box.width, startX: event.clientX }); }} />
      </div>;
    })}
    {selection && <div className="canvas-rich-text-selection-pill" style={{ left: selection.left, top: Math.max(4, selection.top - 44) }} onMouseDown={(event) => event.preventDefault()}>
      {commands.map((item) => <button key={item.command} title={item.title} onClick={() => applyCommand(item.command)}>{item.label}</button>)}
      <span className="pill-divider" />
      {[["H2", "H2"], ["H3", "H3"], ["OL", "1."], ["UL", "•"]].map(([tag, label]) => <button key={tag} title={tag} onClick={() => { const editor = editorRefs.current.get(selection.id); editor?.focus(); if (savedRange.current) { const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(savedRange.current); } if (tag === "OL") document.execCommand("insertOrderedList", false); else if (tag === "UL") document.execCommand("insertUnorderedList", false); else document.execCommand("formatBlock", false, tag); patch(selection.id, { html: sanitizeCanvasRichTextHtml(editor?.innerHTML || ""), text: plainText(editor?.innerHTML || "") }); setSelection(null); }}>{label}</button>)}
    </div>}
  </div>;
}
