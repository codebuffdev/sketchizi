import { useCallback, useEffect, useRef, useState } from "react";
import { sceneCoordsToViewportCoords, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import NoteEditor from "./NoteEditor.jsx";
import { NoteIcon } from "./NoteIcon.jsx";
import { focusVisibleCanvas } from "../../features/canvas/presetShapeInsertion.js";
import { addNoteBeside } from "../../features/canvas/stickyNoteFlow.js";
import { EDIT_NOTE_EVENT, hitTestNote, isPaperNote, noteFileId, pointOnNote, readNote, toggleCheck } from "../../features/canvas/note/noteModel.js";
import { checkboxRect, layoutNote, noteInk } from "../../features/canvas/note/noteLayout.js";
import { changeNotes, insertNote, loadNoteFonts, repaintDrafts, saveNoteDraft } from "../../features/canvas/note/noteScene.js";
import "../../styles/note.css";

const MIN_BUTTON_ZOOM = 0.45;
const selectedIds = (state) => Object.entries(state?.selectedElementIds || {}).filter(([, on]) => on).map(([id]) => id);

/** Sticky notes: typing on the paper, ticking checkboxes, the Pin and Expand buttons, and new line breaks after a resize. */
export default function NoteLayer({ apiRef, canvasRootRef, canvasRevision = 0, canEdit = true, sceneKey = null }) {
  const layerRef = useRef(null);
  const [session, setSession] = useState(null);
  const sessionRef = useRef(null);
  sessionRef.current = session;
  const [hovered, setHovered] = useState(null);

  useEffect(() => { loadNoteFonts(); }, []);

  const open = useCallback((element, { field = null, expanded = false } = {}) => {
    const data = readNote(element);
    setHovered(null);
    setSession({ id: element.id, field: field || (data.text && "text"), expanded, data, original: element.customData, scale: element.width / data.width, height: element.height * data.width / element.width, angle: element.angle || 0 });
  }, []);

  useEffect(() => {
    if (!canEdit) return undefined;
    const onEdit = ({ detail }) => {
      const element = apiRef.current?.getSceneElements().find(({ id }) => id === detail.id);
      if (isPaperNote(element)) open(element, detail);
    };
    window.addEventListener(EDIT_NOTE_EVENT, onEdit);
    return () => window.removeEventListener(EDIT_NOTE_EVENT, onEdit);
  }, [apiRef, canEdit, open]);

  const onDraft = useCallback((data) => { if (sessionRef.current) saveNoteDraft(apiRef.current, sessionRef.current.id, data); }, [apiRef]);

  const onCommit = useCallback((data, next) => {
    const current = sessionRef.current, api = apiRef.current;
    sessionRef.current = null;
    setSession(null);
    // The canvas takes the keyboard back, or Ctrl+Z and Delete would do nothing.
    requestAnimationFrame(() => { if (!document.activeElement || document.activeElement === document.body) focusVisibleCanvas(); });
    if (!current || !api) return;
    // First the words from before, not undoable: then one Undo returns to them, whatever was kept while typing.
    const { sketchiziNote: before } = current.original;
    if (api.getSceneElements().some((element) => element.id === current.id && element.customData?.sketchiziNote !== before)) saveNoteDraft(api, current.id, before);
    const { width, height, color } = readNote(api.getSceneElements().find(({ id }) => id === current.id)) || {};
    if (width && noteFileId({ ...data, width, height, color }) !== noteFileId(before)) changeNotes(api, [current.id], () => ({ ...data, width, height, color }));
    const element = api.getSceneElements().find(({ id }) => id === current.id);
    if (next && element) addNoteBeside(api, element, next, (box) => insertNote(api, box));
  }, [apiRef]);

  useEffect(() => {
    const root = canvasRootRef.current;
    if (!root || !canEdit) return undefined;
    const isCanvas = (target) => target instanceof HTMLCanvasElement;
    const noteAt = (event) => {
      const api = apiRef.current;
      if (!api) return {};
      const point = viewportCoordsToSceneCoords({ clientX: event.clientX, clientY: event.clientY }, api.getAppState());
      return { point, element: hitTestNote(api.getSceneElements(), point) };
    };
    const idle = () => { const state = apiRef.current?.getAppState?.(); return state && !sessionRef.current && state.activeTool?.type === "selection" && !state.editingTextElement; };
    const stop = (event) => { event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation(); };

    let sizes = null, timer = 0, frame = 0, ticked = false;
    const onPointerDown = (event) => {
      if (event.button > 0 || !isCanvas(event.target)) return;
      setHovered(null);
      ticked = false;
      const { point, element } = idle() && !event.shiftKey ? noteAt(event) : {};
      if (element && !element.locked && readNote(element).text.match(/☐|☑/)) {
        const data = readNote(element), layout = layoutNote(data), scale = element.width / data.width, at = pointOnNote(element, point);
        const line = layout.body.lines.find((item, row) => { const box = checkboxRect(item, row, layout.body); return box && Math.abs(at.x / scale - box.x - 7) < 11 && Math.abs(at.y / scale - box.y - 7) < 11; });
        if (line) { ticked = true; stop(event); changeNotes(apiRef.current, [element.id], () => ({ text: toggleCheck(data.text, line.paragraph) })); return; }
      }
      sizes = new Map(apiRef.current?.getSceneElements().filter(isPaperNote).map((item) => [item.id, `${item.width}:${item.height}`]));
    };
    const onPointerUp = () => {
      const before = sizes;
      sizes = null;
      if (!before?.size) return;
      clearTimeout(timer);
      // Excalidraw puts the resized element in the scene just after this event.
      timer = setTimeout(() => {
        const api = apiRef.current;
        if (!api || sessionRef.current) return;
        const resized = api.getSceneElements().filter((item) => before.has(item.id) && before.get(item.id) !== `${item.width}:${item.height}` && isPaperNote(item) && item.fileId === noteFileId(readNote(item)));
        // The paper gets the new size, the words keep theirs.
        if (resized.length) changeNotes(api, resized.map(({ id }) => id), (_, { width, height }) => ({ width, height }));
      }, 80);
    };
    const onDoubleClick = (event) => {
      if (!isCanvas(event.target) || !idle()) return;
      const { point, element } = noteAt(event);
      if (!element || element.locked) return;
      stop(event);
      if (ticked) return; // two quick clicks on a checkbox
      const data = readNote(element), layout = layoutNote(data), y = pointOnNote(element, point).y * data.width / element.width;
      const inMeta = layout.meta && y >= layout.meta.y - 4 && y < layout.body.y;
      open(element, { field: y >= layout.body.y ? "text" : inMeta ? "tag" : "title" });
    };
    const onPointerMove = (event) => {
      if (frame || event.pointerType === "touch") return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (event.target.closest?.(".sk-note-buttons")) return;
        setHovered(!event.buttons && isCanvas(event.target) && idle() ? noteAt(event).element?.id || null : null);
      });
    };
    root.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointerup", onPointerUp, true);
    root.addEventListener("dblclick", onDoubleClick, true);
    root.addEventListener("pointermove", onPointerMove, true);
    return () => {
      root.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      root.removeEventListener("dblclick", onDoubleClick, true);
      root.removeEventListener("pointermove", onPointerMove, true);
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [apiRef, canvasRootRef, canEdit, open]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => { if (canEdit && !sessionRef.current && apiRef.current?.getSceneElements) repaintDrafts(apiRef.current).catch(() => { /* scene not ready yet */ }); });
    return () => cancelAnimationFrame(frame);
  }, [apiRef, canEdit, sceneKey, canvasRevision > 0]);

  const togglePin = (id) => {
    const api = apiRef.current;
    const element = api.getSceneElements().find((item) => item.id === id);
    const selectedElementIds = { ...api.getAppState().selectedElementIds };
    delete selectedElementIds[id]; // Excalidraw selects no locked element
    api.updateScene({
      elements: api.getSceneElementsIncludingDeleted().map((item) => (item.id === id ? { ...item, locked: !element.locked, version: item.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31), updated: Date.now() } : item)),
      appState: { selectedElementIds }, captureUpdate: "IMMEDIATELY",
    });
  };

  const api = apiRef.current;
  const state = api?.getAppState?.();
  const rect = layerRef.current?.getBoundingClientRect();
  const zoomOf = (scale) => (Number(state.zoom?.value) || 1) * scale;
  const placeOf = (element) => { const at = sceneCoordsToViewportCoords({ sceneX: element.x, sceneY: element.y }, state); return { left: at.x - rect.left, top: at.y - rect.top }; };
  let content = null;
  if (canEdit && state && rect) {
    const elements = api.getSceneElements();
    if (session) {
      const element = elements.find(({ id }) => id === session.id);
      if (element) {
        content = (
          <>
            {session.expanded && <div className="sk-note-backdrop" />}
            <NoteEditor key={session.id} session={session} box={{ ...placeOf(element), zoom: zoomOf(session.scale), room: rect }} expanded={session.expanded}
              onExpand={() => setSession((current) => ({ ...current, expanded: true }))} onDraft={onDraft} onCommit={onCommit} />
          </>
        );
      }
    } else if (state.activeTool?.type === "selection" && !state.selectedElementsAreBeingDragged && !state.isResizing && !state.isRotating) {
      const selected = selectedIds(state);
      content = elements.filter((element) => isPaperNote(element) && (element.locked || element.id === hovered || (selected.length === 1 && selected[0] === element.id))).map((element) => {
        const { width, color } = readNote(element), scale = element.width / width, zoom = zoomOf(scale);
        if (zoom < MIN_BUTTON_ZOOM) return null;
        const active = element.id === hovered || selected.includes(element.id);
        return (
          <div key={element.id} className="sk-note-buttons" style={{ ...placeOf(element), width, height: element.height / scale, transform: `scale(${zoom})`, color: noteInk(color).muted }}>
            <div style={{ transform: element.angle ? `rotate(${element.angle}rad)` : undefined }}>
              <button type="button" className="sk-note-button" style={{ left: 14, top: 19 }} aria-pressed={element.locked} aria-label={element.locked ? "Unpin note" : "Pin note"} title={element.locked ? "Unpin" : "Pin: it stays where it is"} onClick={() => togglePin(element.id)}><NoteIcon name="pin" filled={element.locked} /></button>
              {active && <button type="button" className="sk-note-button" style={{ right: 14, top: 19 }} aria-label="Expand note" title="Expand" onClick={() => open(element, { expanded: true })}><NoteIcon name="expand" /></button>}
            </div>
          </div>
        );
      });
    }
  }
  return <div ref={layerRef} className="sk-note-layer">{content}</div>;
}
