/**
 * Sticky Note Rapid Flow
 * Allows fast brainstorming: with one sticky note selected, or while typing in it, Tab adds a note to the right
 * (Shift+Tab to the left); with the note selected Enter adds one below. The new note is open for typing right away.
 * These are the rules only; `add({ x, y, width, height, color })` puts the note on the canvas (note/noteScene.js).
 */
import { NOTE_SIZE, isPaperNote, readNote } from "./note/noteModel.js";

const NOTE_TYPES = new Set(["note", "sticky-note", "stickynote", "sticky_note"]);
const GAP = 24;

/** Only real sticky notes take part (the preset marks them with customData.isNote); any other filled shape does not. */
export function isStickyNote(element) {
  if (!element || element.isDeleted) return false;
  return NOTE_TYPES.has(String(element.type || "").toLowerCase()) || element.customData?.isNote === true;
}

function isUiTarget(target) {
  const tag = String(target?.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) return true;
  // Tab / Enter inside an open menu or dialog belongs to it. A plain tool button keeps focus after the note is
  // inserted from the dock, so buttons are not excluded: the flow must work straight after inserting a note.
  return Boolean(target?.closest?.("[role='menu'], [role='menuitem'], [role='dialog'], [role='listbox']"));
}

/**
 * Excalidraw prints the date on a note that has one, and gives every new or copied element one. Sketchizi's notes have
 * none. Returns the same array when there is nothing to change; also used as Excalidraw's `onDuplicate`.
 */
export function withoutNoteDates(elements) {
  const dated = (element) => element.type === "stickynote" && element.customData?.isNote === true && element.created != null;
  return elements.some(dated) ? elements.map((element) => (dated(element) ? { ...element, created: null } : element)) : elements;
}

/** Tab inside the text of an older note (Excalidraw's text editor): keep the text, then go on in a new note. */
function tabWhileTyping(event, api, add) {
  const editing = api.getAppState?.()?.editingTextElement;
  if (event.key !== "Tab" || event.isComposing || !editing?.containerId || !event.target?.matches?.(".excalidraw-wysiwyg, .sketchizi-rich-editor")) return false;
  const find = () => api.getSceneElements().find((item) => item.id === editing.containerId);
  if (!isStickyNote(find())) return false;
  event.preventDefault();
  event.stopImmediatePropagation();
  const { shiftKey, target } = event;
  let frame = 0;
  const next = () => {
    if (api.getAppState().editingTextElement?.id === editing.id) {
      // Excalidraw ignores a lost focus for moments (it has just opened the text, a menu was used): Escape always works.
      if (frame === 2) target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
      frame += 1;
      if (frame < 30) requestAnimationFrame(next); else target.focus?.();
      return;
    }
    const source = find();
    if (source && !api.getAppState().editingTextElement) addNoteBeside(api, source, { dx: shiftKey ? -1 : 1, dy: 0 }, add);
  };
  target.blur(); // Excalidraw saves the text when its editor loses focus
  requestAnimationFrame(next);
  return true;
}

// Room in screen pixels for the bars around the canvas, so that a new note is not under one of them.
const EDGES = { left: 84, right: 24, top: 64, bottom: 84 };

/** The smallest scroll that shows the whole box ({} when it is in view). Excalidraw opens no editor off screen. */
export function scrollToShow(box, { scrollX = 0, scrollY = 0, width = 0, height = 0, zoom } = {}) {
  const scale = zoom?.value || 1;
  if (!width || !height) return {};
  const along = (scroll, start, size, room, before, after) => {
    const from = (start + scroll) * scale, to = from + size * scale;
    if (from < before) return scroll + (before - from) / scale;
    if (to > room - after) return scroll - Math.min(to - (room - after), from - before) / scale; // its start stays visible
    return scroll;
  };
  const next = { scrollX: along(scrollX, box.x, box.width, width, EDGES.left, EDGES.right), scrollY: along(scrollY, box.y, box.height, height, EDGES.top, EDGES.bottom) };
  return next.scrollX === scrollX && next.scrollY === scrollY ? {} : next;
}

/** Add a note next to `source` in the first free place in that direction: same colour, its own size without its text. */
export function addNoteBeside(api, source, { dx, dy }, add) {
  const notes = (api.getSceneElements?.() || []).filter(isStickyNote);
  const { width, height } = readNote(source) || NOTE_SIZE;
  const gap = isPaperNote(source) ? GAP - 10 : GAP; // a paper note has a margin of its own
  const size = { x: Number(source.width) || width, y: Number(source.height) || height };
  const taken = (x, y) => notes.some((note) => note.id !== source.id && x < note.x + note.width && x + width > note.x && y < note.y + note.height && y + height > note.y);
  let x = source.x + (dx > 0 ? size.x + gap : dx < 0 ? -width - gap : 0);
  let y = source.y + (dy > 0 ? size.y + gap : 0);
  while (taken(x, y)) { x += dx * (width + gap); y += dy * (height + gap); }
  const view = scrollToShow({ x, y, width, height }, api.getAppState?.());
  if (Object.keys(view).length) api.updateScene({ appState: view, captureUpdate: "NEVER" });
  add({ x, y, width, height, color: source.backgroundColor });
}

export function handleStickyNoteRapidFlow(event, api, add) {
  if (!api || !event || event.defaultPrevented) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  if (tabWhileTyping(event, api, add)) return true;
  if (isUiTarget(event.target)) return false;

  const isTab = event.key === "Tab";
  const isEnter = event.key === "Enter" && !event.shiftKey;
  if (!isTab && !isEnter) return false;

  const appState = api.getAppState?.() || {};
  if (appState.editingTextElement || appState.newElement || appState.multiElement) return false;
  const sceneElements = api.getSceneElements?.() || [];
  const selectedIds = Object.entries(appState.selectedElementIds || {})
    .filter(([, selected]) => selected)
    .map(([id]) => id);
  if (selectedIds.length !== 1) return false;

  const selectedElement = sceneElements.find((el) => el.id === selectedIds[0]);
  if (!isStickyNote(selectedElement)) return false;

  event.preventDefault();
  event.stopPropagation();

  addNoteBeside(api, selectedElement, isTab ? { dx: event.shiftKey ? -1 : 1, dy: 0 } : { dx: 0, dy: 1 }, add);

  return true;
}
