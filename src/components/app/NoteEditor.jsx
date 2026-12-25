import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { closeOnEscape } from "../../features/hud/popoverEscape.js";
import { itemMarker, noteKeyEdit, toggleCheck, withoutEmptyEnd } from "../../features/canvas/note/noteModel.js";
import { NOTE_FONTS, NOTE_METRICS, drawPaper, layoutNote, noteInk } from "../../features/canvas/note/noteLayout.js";
import { NoteIcon } from "./NoteIcon.jsx";

const DRAFT_MS = 400;
const M = NOTE_METRICS;

/** The words of a note as fields on the same paper the canvas shows. */
export default function NoteEditor({ session, box, expanded, onExpand, onDraft, onCommit }) {
  const [note, setNote] = useState(session.data);
  const noteRef = useRef(note);
  noteRef.current = note;
  const rootRef = useRef(null);
  const paperRef = useRef(null);
  const doneRef = useRef(false);
  // While typing the paper never gets shorter than the picture under it.
  const layout = useMemo(() => layoutNote({ ...note, height: Math.max(note.height, session.height) }, { editing: true }), [note, session.height]);
  const zoom = expanded ? Math.max(0.5, Math.min(2.2, box.room.height * 0.9 / layout.height, box.room.width * 0.92 / layout.width)) : box.zoom;
  const place = expanded ? { left: (box.room.width - layout.width * zoom) / 2, top: (box.room.height - layout.height * zoom) / 2 } : { left: box.left, top: box.top };

  const commit = useCallback((next = null) => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCommit({ ...noteRef.current, title: noteRef.current.title.trim(), text: withoutEmptyEnd(noteRef.current.text) }, next);
  }, [onCommit]);

  useEffect(() => closeOnEscape(() => commit()), [commit]);
  useEffect(() => {
    const onPointerDown = (event) => { if (!rootRef.current?.contains(event.target)) commit(); };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [commit]);

  const field = (name) => rootRef.current?.querySelector(`[data-field="${name}"]`);
  const goTo = (name, atStart = false) => { const target = field(name); target.focus({ preventScroll: true }); const at = atStart ? 0 : target.value.length; target.setSelectionRange(at, at); };
  useLayoutEffect(() => { goTo(session.field || "title"); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (note === session.data) return undefined;
    const save = () => { if (!doneRef.current) onDraft(noteRef.current); };
    const timer = setTimeout(save, DRAFT_MS);
    window.addEventListener("pagehide", save);
    return () => { clearTimeout(timer); window.removeEventListener("pagehide", save); };
  }, [note, onDraft, session.data]);

  useLayoutEffect(() => {
    const canvas = paperRef.current, scale = Math.min(4, Math.max(1, zoom * (window.devicePixelRatio || 1)));
    canvas.width = Math.ceil(layout.width * scale);
    canvas.height = Math.ceil(layout.height * scale);
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    drawPaper(ctx, note, layout, scale);
  }, [layout, note.color, zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (name) => (event) => { const value = name === "text" ? event.target.value : event.target.value.replace(/\s*\n\s*/g, " "); setNote((current) => ({ ...current, [name]: value })); };
  // The browser's own insertion keeps Ctrl+Z working.
  const insert = (target, { start, end, text }) => {
    target.setSelectionRange(start, end);
    document.execCommand(text ? "insertText" : "delete", false, text);
  };

  const onKeyDown = (event) => {
    event.stopPropagation();
    if (event.nativeEvent.isComposing) return;
    const { target, key } = event, name = target.dataset.field;
    const stop = () => event.preventDefault();
    if (!name) return;
    if (key === "Tab" && !expanded) { stop(); commit({ dx: event.shiftKey ? -1 : 1, dy: 0 }); return; }
    if (key === "Enter" && (event.ctrlKey || event.metaKey)) { stop(); commit(); return; }
    const caret = target.selectionStart === target.selectionEnd ? target.selectionStart : -1;
    if (name !== "text") {
      if (key === "Enter") {
        stop();
        goTo("text", Boolean(note.text));
        if (!note.text) document.execCommand("insertText", false, "• "); // a note is a list, until Backspace says otherwise
      } else if (key === "ArrowDown") { stop(); goTo(name === "title" ? "tag" : "text", name !== "title"); } else if (key === "ArrowUp" && name !== "title") { stop(); goTo("title"); }
      return;
    }
    if (caret < 0 || event.ctrlKey || event.metaKey || event.altKey) return;
    if (caret === 0 && (key === "ArrowUp" || (key === "Backspace" && !note.text))) { stop(); goTo("title"); return; }
    const edit = event.shiftKey && key === "Enter" ? null : noteKeyEdit(target.value, caret, key);
    if (edit) { stop(); insert(target, edit); }
  };

  /** A click on a checkbox ticks it. */
  const onTextClick = ({ target }) => {
    const caret = target.selectionStart, start = target.value.lastIndexOf("\n", caret - 1) + 1;
    const marker = itemMarker(target.value.slice(start));
    if (!marker || !"☐☑".includes(marker[2]) || caret - start > marker[1].length + 1) return;
    setNote((current) => ({ ...current, text: toggleCheck(current.text, current.text.slice(0, start).split("\n").length - 1) }));
    requestAnimationFrame(() => target.setSelectionRange(start + marker[0].length, start + marker[0].length));
  };

  const ink = noteInk(note.color);
  const meta = { top: layout.meta.y, height: M.metaLine, font: NOTE_FONTS.meta, lineHeight: `${M.metaLine}px`, color: ink.muted };
  const common = { onKeyDown, onPaste: (event) => event.stopPropagation(), spellCheck: false };
  return (
    <div ref={rootRef} className={`sk-note-editor${expanded ? " is-expanded" : ""}`} role="dialog" aria-label="Sticky note"
      style={{ ...place, width: layout.width, height: layout.height, transform: `scale(${zoom})${!expanded && session.angle ? ` translate(${layout.width / 2}px, ${session.height / 2}px) rotate(${session.angle}rad) translate(${-layout.width / 2}px, ${-session.height / 2}px)` : ""}`, "--note-muted": ink.muted, "--note-chip": ink.chip }}
      onKeyDown={(event) => event.stopPropagation()}>
      <canvas ref={paperRef} aria-hidden="true" />
      <textarea data-field="title" aria-label="Title" placeholder="📝 Note" value={note.title} onChange={set("title")} {...common}
        style={{ left: layout.left, top: layout.title.y, width: layout.contentWidth + 1, height: layout.title.lines.length * M.titleLine, font: NOTE_FONTS.title, lineHeight: `${M.titleLine}px`, color: ink.text }} />
      <input data-field="tag" aria-label="Tag" placeholder="#To-Do" value={note.tag} onChange={set("tag")} {...common}
        style={{ ...meta, left: layout.left, width: layout.meta.tagWidth, padding: `0 ${M.tagPad - 1}px 0 ${M.tagPad}px` }} />
      <input data-field="date" aria-label="Date" placeholder="Date" value={note.date} onChange={set("date")} {...common}
        style={{ ...meta, left: layout.left + layout.meta.tagWidth + M.tagGap, width: Math.max(60, layout.contentWidth - layout.meta.tagWidth - M.tagGap) }} />
      <textarea data-field="text" aria-label="Text" placeholder="Write something" value={note.text} onChange={set("text")} onClick={onTextClick} {...common}
        style={{ left: layout.body.x, top: layout.body.y, width: layout.body.width + 1, height: Math.max(layout.body.rows, layout.body.lines.length) * M.bodyLine, font: NOTE_FONTS.body, lineHeight: `${M.bodyLine}px`, color: ink.text }} />
      <button type="button" className="sk-note-button" style={{ right: 14, top: 19, color: ink.muted }} aria-label={expanded ? "Back to the canvas" : "Expand note"} title={expanded ? "Back to the canvas" : "Expand"}
        onMouseDown={(event) => event.preventDefault()} onClick={() => (expanded ? commit() : onExpand())}><NoteIcon name={expanded ? "shrink" : "expand"} /></button>
    </div>
  );
}
