/**
 * Sticky Note Rapid Flow
 * Allows fast brainstorming: with one sticky note selected, Tab adds a blank note to the right (Shift+Tab to the left)
 * and Enter adds one below. The new note is selected so the flow can continue.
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

export function handleStickyNoteRapidFlow(event, api) {
  if (!api || !event || event.defaultPrevented) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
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

  const width = Number(selectedElement.width) || 160;
  const height = Number(selectedElement.height) || 160;
  const position = isTab
    ? { x: event.shiftKey ? selectedElement.x - width - GAP : selectedElement.x + width + GAP, y: selectedElement.y }
    : { x: selectedElement.x, y: selectedElement.y + height + GAP };
  const newNote = buildNextNote(selectedElement, position);

  api.updateScene?.({
    elements: [...sceneElements, newNote],
    appState: { selectedElementIds: { [newNote.id]: true }, selectedGroupIds: {} },
    // Its own undo step, recorded now. (The old `commitToHistory` flag is ignored by Excalidraw 0.18, so the note was
    // folded into whatever change came next and Ctrl+Z removed the wrong note.)
    captureUpdate: "IMMEDIATELY",
  });

  return true;
}
