import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const escapeHtml = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const ACTIONS = [
  ["bold", "Bold", <path d="M7 4h6a4 4 0 0 1 0 8H7zM7 12h7a4 4 0 0 1 0 8H7z" />],
  ["italic", "Italic", <path d="M14 4h6M10 20h6M15 4 9 20" />],
  ["code", "Inline code", <><path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 5l-4 14" /></>],
  ["highlight", "Highlight", <><path d="m4 16 8-8 5 5-8 8H4zM14 6l2-2 5 5-2 2M3 22h18" /></>],
  ["h1", "Heading 1", <><path d="M4 5v14M4 12h9M13 5v14M18 5v14M18 5h3M18 19h3" /></>],
  ["h2", "Heading 2", <><path d="M4 5v14M4 12h9M13 5v14M18 8a3 3 0 1 1 5 2l-5 6h5" /></>],
  ["ol", "Numbered list", <><path d="M10 6h11M10 12h11M10 18h11M3 5h2v3M3 11h2l-2 2h2M3 17h2l-2 2h2" /></>],
  ["ul", "Bullet list", <><circle cx="4" cy="6" r="1" fill="currentColor" stroke="none"/><circle cx="4" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="4" cy="18" r="1" fill="currentColor" stroke="none"/><path d="M10 6h11M10 12h11M10 18h11" /></>],
  ["align", "Align text", <><path d="M12 3v18M5 7h14M8 11h8M5 15h14M8 19h8" /></>],
];

export default function NativeTextFormattingCapsule({ enabled = true }) {
  const [position, setPosition] = useState(null);
  const savedRange = useRef(null);

  const updatePosition = useCallback(() => {
    if (!enabled || typeof document === "undefined") { setPosition(null); return; }
    const editor = document.querySelector(".excalidraw-textEditorContainer .sketchizi-runs-editor");
    if (!editor || document.activeElement !== editor) { setPosition(null); savedRange.current = null; return; }
    const selection = window.getSelection?.();
    if (selection?.rangeCount) {
      const range = selection.getRangeAt(0);
      if (editor.contains(range.commonAncestorContainer)) savedRange.current = range.cloneRange();
    }
    const rect = editor.getBoundingClientRect();
    const dark = Boolean(editor.closest(".theme--dark"));
    setPosition({
      left: rect.left + rect.width / 2,
      top: Math.max(8, rect.top - 8),
      dark,
    });
  }, [enabled]);

  useEffect(() => {
    if (!enabled) { setPosition(null); return undefined; }
    const update = () => requestAnimationFrame(updatePosition);
    document.addEventListener("selectionchange", update);
    document.addEventListener("focusin", update, true);
    document.addEventListener("keyup", update, true);
    document.addEventListener("mouseup", update, true);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    update();
    return () => {
      document.removeEventListener("selectionchange", update);
      document.removeEventListener("focusin", update, true);
      document.removeEventListener("keyup", update, true);
      document.removeEventListener("mouseup", update, true);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [enabled, updatePosition]);

  const apply = (action) => {
    const editor = document.querySelector(".excalidraw-textEditorContainer .sketchizi-runs-editor");
    if (!editor) return;
    editor.focus({ preventScroll: true });
    const selection = window.getSelection?.();
    if (savedRange.current && selection) {
      try { selection.removeAllRanges(); selection.addRange(savedRange.current); } catch { /* stale range; keep the live caret */ }
    }
    if (action === "bold") document.execCommand("bold", false);
    else if (action === "italic") document.execCommand("italic", false);
    else if (action === "code" || action === "highlight") {
      const selected = selection?.toString() || "";
      if (selected) document.execCommand("insertHTML", false, action === "code" ? `<code>${escapeHtml(selected)}</code>` : `<mark>${escapeHtml(selected)}</mark>`);
    } else if (action === "h1" || action === "h2") document.execCommand("formatBlock", false, action.toUpperCase());
    else if (action === "ol") document.execCommand("insertOrderedList", false);
    else if (action === "ul") document.execCommand("insertUnorderedList", false);
    else if (action === "align") {
      const anchor = selection?.anchorNode;
      const element = anchor?.nodeType === Node.ELEMENT_NODE ? anchor : anchor?.parentElement;
      const block = element?.closest?.("p,h1,h2,h3,div,li") || editor;
      const current = block.style.textAlign || "left";
      block.style.textAlign = current === "left" ? "center" : current === "center" ? "right" : "left";
    }
    editor.dataset.skRichEnabled = "1";
    editor.dataset.skRichFormatCommit = "1";
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    updatePosition();
  };

  if (!position || typeof document === "undefined") return null;
  return createPortal(
    <div className={`sketchizi-native-text-format-capsule${position.dark ? " is-dark" : " is-light"}`}
      role="toolbar" aria-label="Text formatting"
      style={{ position: "fixed", left: position.left, top: position.top, transform: "translate(-50%, -100%)" }}
      onMouseDown={(event) => event.preventDefault()}>
      {ACTIONS.map(([action, label, icon]) => <button key={action} type="button" title={label} aria-label={label}
        onMouseDown={(event) => event.preventDefault()} onClick={() => apply(action)}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icon}</svg>
      </button>)}
    </div>,
    document.body,
  );
}
