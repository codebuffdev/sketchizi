/**
 * Sticky Note Rapid Flow
 * Allows fast brainstorming: with one sticky note selected, or while typing in it, Tab adds a note to the right
 * (Shift+Tab to the left); with the note selected Enter adds one below. The new note is open for typing right away.
 */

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

const randomId = () => globalThis.crypto?.randomUUID?.().replace(/-/g, "").slice(0, 21)
  || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
const randomInt = () => Math.floor(Math.random() * 2 ** 31);

/**
 * A blank note next to `source`: same look and size, its own identity, no label. The source's label binding is not
 * copied (sharing it would make two notes claim one text element); typing into the new note creates its own label.
 */
export function buildNextNote(source, { x, y }) {
  const { text: _text, originalText: _originalText, ...rest } = source;
  return {
    ...rest,
    id: `note-${randomId()}`,
    x,
    y,
    // A note that grew for its text starts at its own size again, and a printed date is today's.
    ...(source.baseHeight ? { height: source.baseHeight } : {}),
    ...(source.created ? { created: Date.now() } : {}),
    seed: randomInt(),
    version: 1,
    versionNonce: randomInt(),
    updated: Date.now(),
    isDeleted: false,
    boundElements: null,
    index: null, // Excalidraw assigns a fresh fractional index; a copied one would collide with the source
    groupIds: [],
    locked: false,
  };
}

let opening = false;

/** Open a note that was just added for typing, by the key Excalidraw has for it. */
export function startTypingInNote(api, id, doc = globalThis.document) {
  if (!id || !doc || typeof requestAnimationFrame !== "function") return;
  let frames = 12; // the selection can arrive a few frames after the note itself
  const open = () => {
    const state = api.getAppState?.() || {};
    const selected = Object.keys(state.selectedElementIds || {}).filter((key) => state.selectedElementIds[key]);
    if (state.editingTextElement || state.viewModeEnabled || selected.some((key) => key !== id)) return;
    if (!selected.length) { frames -= 1; if (frames > 0) requestAnimationFrame(open); return; }
    const container = [...doc.querySelectorAll(".excalidraw.excalidraw-container")].find((node) => node.getClientRects().length);
    if (!container) return;
    opening = true;
    try { container.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true })); } finally { opening = false; }
  };
  requestAnimationFrame(open);
}

/** Tab inside the text of a note: keep the text, then go on in a new note. */
function tabWhileTyping(event, api) {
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
    if (source && !api.getAppState().editingTextElement) addNoteBeside(api, source, { dx: shiftKey ? -1 : 1, dy: 0 });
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

/** Add a note next to `source` in the first free place in that direction, and open it. */
function addNoteBeside(api, source, { dx, dy }) {
  const elements = api.getSceneElements?.() || [];
  const width = Number(source.width) || 160;
  const height = Number(source.height) || 160;
  const notes = elements.filter(isStickyNote);
  const taken = (x, y) => notes.some((note) => x < note.x + note.width && x + width > note.x && y < note.y + note.height && y + height > note.y);
  let { x, y } = source;
  do { x += dx * (width + GAP); y += dy * (height + GAP); } while (taken(x, y));
  const note = buildNextNote(source, { x, y });
  api.updateScene?.({
    elements: [...elements, note],
    appState: { selectedElementIds: { [note.id]: true }, selectedGroupIds: {}, ...scrollToShow(note, api.getAppState?.()) },
    // Its own undo step, recorded now. (The old `commitToHistory` flag is ignored by Excalidraw 0.18, so the note was
    // folded into whatever change came next and Ctrl+Z removed the wrong note.)
    captureUpdate: "IMMEDIATELY",
  });
  startTypingInNote(api, note.id);
}

export function handleStickyNoteRapidFlow(event, api) {
  if (opening) return false;
  if (!api || !event || event.defaultPrevented) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  if (tabWhileTyping(event, api)) return true;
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

  addNoteBeside(api, selectedElement, isTab ? { dx: event.shiftKey ? -1 : 1, dy: 0 } : { dx: 0, dy: 1 });

  return true;
}
