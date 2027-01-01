import { outlineLabels, readConnectorBindings } from "../features/canvas/connectorBinding.js";
import { outerBox } from "../features/canvas/dragSnap.js";
import { NOTE_COLORS, NOTE_DATA_KEY, paperColor } from "../features/canvas/note/noteModel.js";

const finite = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const live = (element) => element && !element.isDeleted && !element.deleted;

function boundsFor(elements) {
  return elements.reduce((bounds, element) => {
    const { left, right, top, bottom } = outerBox(element); // of a triangle, x / y is a corner at the bottom
    bounds.minX = Math.min(bounds.minX, left, right);
    bounds.maxX = Math.max(bounds.maxX, left, right);
    bounds.minY = Math.min(bounds.minY, top, bottom);
    bounds.maxY = Math.max(bounds.maxY, top, bottom);
    return bounds;
  }, { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
}

function logicalUnits(elements, selectedIds) {
  const liveElements = elements.filter(live);
  const byId = new Map(liveElements.map((element) => [element.id, element]));
  const parent = new Map(liveElements.map((element) => [element.id, element.id]));
  const find = (id) => {
    const current = parent.get(id);
    if (current == null || current === id) return current;
    const root = find(current);
    parent.set(id, root);
    return root;
  };
  const union = (a, b) => {
    if (!parent.has(a) || !parent.has(b)) return;
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent.set(rootB, rootA);
  };

  const groups = new Map();
  for (const element of liveElements) {
    for (const groupId of element.groupIds || []) {
      if (!groups.has(groupId)) groups.set(groupId, []);
      groups.get(groupId).push(element.id);
    }
    if (element.containerId) union(element.id, element.containerId);
    for (const bound of element.boundElements || []) {
      if (bound?.id && String(bound.type || "").toLowerCase() === "text") union(element.id, bound.id);
    }
  }
  for (const [text, shape] of outlineLabels(liveElements)) union(shape, text);
  for (const ids of groups.values()) {
    for (let index = 1; index < ids.length; index += 1) union(ids[0], ids[index]);
  }

  // An arrow that holds on to a shape follows it: it takes no place of its own.
  const follows = (element) => Object.values(readConnectorBindings(element)).some((binding) => byId.has(binding?.elementId));
  const selectedRoots = new Set([...selectedIds].filter((id) => byId.has(id) && !follows(byId.get(id))).map(find));
  const grouped = new Map();
  for (const element of liveElements) {
    const root = find(element.id);
    if (!selectedRoots.has(root)) continue;
    if (!grouped.has(root)) grouped.set(root, []);
    grouped.get(root).push(element);
  }
  return [...grouped.values()].map((members) => ({
    elements: members,
    bounds: boundsFor(members),
    first: members[0],
  })).filter((unit) => Number.isFinite(unit.bounds.minX));
}

const byX = (a, b) => a.bounds.minX - b.bounds.minX || a.bounds.minY - b.bounds.minY || String(a.first.id).localeCompare(String(b.first.id));
const byY = (a, b) => a.bounds.minY - b.bounds.minY || a.bounds.minX - b.bounds.minX || String(a.first.id).localeCompare(String(b.first.id));

/** As a person reads them: rows from top to bottom, each from left to right. Tops that differ a little are one row. */
function inReadingOrder(units) {
  const left = [...units].sort(byY);
  const heights = units.map(({ bounds }) => bounds.maxY - bounds.minY).sort((a, b) => a - b);
  const reach = (heights[Math.floor(heights.length / 2)] || 0) / 2;
  const ordered = [];
  while (left.length) {
    const top = left[0].bounds.minY;
    const inRow = left.filter(({ bounds }) => bounds.minY <= top + reach);
    ordered.push(...inRow.sort(byX));
    left.splice(0, inRow.length);
  }
  return ordered;
}

const COLOR_GAP = 72;
const PALETTE = NOTE_COLORS.map(([color]) => color);
const colorOf = ({ elements }) => {
  const note = elements.find((element) => element.customData?.isNote) || elements[0];
  return paperColor(note.customData?.[NOTE_DATA_KEY]?.color || note.backgroundColor);
};

/** One block for each colour, in the order of the palette. A colour with many notes gets more columns, not a longer one. */
function placeByColor(units, { minX, minY }, gap, place) {
  const colors = new Map();
  for (const unit of units) colors.set(colorOf(unit), [...(colors.get(colorOf(unit)) || []), unit]);
  const rank = (color) => (PALETTE.includes(color) ? PALETTE.indexOf(color) : PALETTE.length);
  const rows = Math.max(3, Math.ceil(Math.sqrt(units.length)));
  let x = minX;
  for (const [, block] of [...colors].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))) {
    const columns = Math.ceil(block.length / rows);
    const width = Math.max(...block.map(({ bounds }) => bounds.maxX - bounds.minX));
    let y = minY;
    for (let row = 0; row * columns < block.length; row += 1) {
      const cells = block.slice(row * columns, (row + 1) * columns);
      cells.forEach((unit, column) => place(unit, x + column * (width + gap), y));
      y += Math.max(...cells.map(({ bounds }) => bounds.maxY - bounds.minY)) + gap;
    }
    x += columns * (width + gap) - gap + COLOR_GAP;
  }
}

/**
 * Arrange selected Excalidraw elements as logical units. Grouped elements and
 * bound shape/text pairs are translated together, preserving their offsets.
 * Returns a complete scene array suitable for one undoable updateScene call.
 */
export function arrangeElements(elements, selectedIds, layout, gap = 24) {
  const scene = Array.isArray(elements) ? elements : [];
  const ids = selectedIds instanceof Set ? selectedIds : new Set(selectedIds || []);
  const units = logicalUnits(scene, ids);
  if (units.length < 2) return scene;

  const safeGap = Math.max(0, finite(gap));
  const allBounds = boundsFor(units.map((unit) => ({
    x: unit.bounds.minX, y: unit.bounds.minY,
    width: unit.bounds.maxX - unit.bounds.minX,
    height: unit.bounds.maxY - unit.bounds.minY,
  })));
  const moves = new Map();
  const place = (unit, x, y) => {
    const dx = x - unit.bounds.minX;
    const dy = y - unit.bounds.minY;
    if (Math.abs(dx) < 0.0001 && Math.abs(dy) < 0.0001) return;
    for (const element of unit.elements) moves.set(element.id, { dx, dy });
  };

  if (layout === "horizontal") {
    const ordered = [...units].sort(byX);
    const avgY = units.reduce((sum, unit) => sum + (unit.bounds.minY + unit.bounds.maxY) / 2, 0) / units.length;
    let x = allBounds.minX;
    for (const unit of ordered) {
      const height = unit.bounds.maxY - unit.bounds.minY;
      place(unit, x, avgY - height / 2);
      x += unit.bounds.maxX - unit.bounds.minX + safeGap;
    }
  } else if (layout === "vertical") {
    const ordered = [...units].sort(byY);
    const avgX = units.reduce((sum, unit) => sum + (unit.bounds.minX + unit.bounds.maxX) / 2, 0) / units.length;
    let y = allBounds.minY;
    for (const unit of ordered) {
      const width = unit.bounds.maxX - unit.bounds.minX;
      place(unit, avgX - width / 2, y);
      y += unit.bounds.maxY - unit.bounds.minY + safeGap;
    }
  } else if (layout === "color") {
    placeByColor(inReadingOrder(units), allBounds, safeGap, place);
  } else if (layout === "square" || layout === "rectangle") {
    const columns = layout === "square" ? Math.ceil(Math.sqrt(units.length)) : Math.ceil(units.length / 2);
    const rows = Math.ceil(units.length / columns);
    const ordered = inReadingOrder(units);
    const columnWidths = Array.from({ length: columns }, (_, column) =>
      Math.max(0, ...ordered.filter((_, index) => index % columns === column).map((unit) => unit.bounds.maxX - unit.bounds.minX)),
    );
    const rowHeights = Array.from({ length: rows }, (_, row) =>
      Math.max(0, ...ordered.slice(row * columns, (row + 1) * columns).map((unit) => unit.bounds.maxY - unit.bounds.minY)),
    );
    const columnX = [];
    const rowY = [];
    for (let column = 0, x = allBounds.minX; column < columns; column += 1) {
      columnX[column] = x;
      x += columnWidths[column] + safeGap;
    }
    for (let row = 0, y = allBounds.minY; row < rows; row += 1) {
      rowY[row] = y;
      y += rowHeights[row] + safeGap;
    }
    ordered.forEach((unit, index) => {
      const row = Math.floor(index / columns);
      const column = index % columns;
      place(unit, columnX[column], rowY[row]);
    });
  } else {
    const minX = allBounds.minX;
    const maxX = allBounds.maxX;
    const minY = allBounds.minY;
    const maxY = allBounds.maxY;
    for (const unit of units) {
      let x = unit.bounds.minX;
      let y = unit.bounds.minY;
      if (layout === "left") x = minX;
      else if (layout === "centerHorizontal") x = (minX + maxX) / 2 - (unit.bounds.maxX - unit.bounds.minX) / 2;
      else if (layout === "right") x = maxX - (unit.bounds.maxX - unit.bounds.minX);
      else if (layout === "top") y = minY;
      else if (layout === "centerVertical") y = (minY + maxY) / 2 - (unit.bounds.maxY - unit.bounds.minY) / 2;
      else if (layout === "bottom") y = maxY - (unit.bounds.maxY - unit.bounds.minY);
      else return scene;
      place(unit, x, y);
    }
  }

  if (!moves.size) return scene;
  const now = Date.now();
  const frames = new Map(scene.filter((element) => element.type === "frame" && live(element)).map((frame) => [frame.id, frame]));
  return scene.map((element) => {
    const move = moves.get(element.id);
    if (!move) return element;
    const x = finite(element.x) + move.dx;
    const y = finite(element.y) + move.dy;
    // A frame hides what lies outside it: something that has moved out of its frame no longer belongs to it.
    const frame = frames.get(element.frameId);
    const box = frame && outerBox({ ...element, x, y });
    const centerX = frame && (box.left + box.right) / 2;
    const centerY = frame && (box.top + box.bottom) / 2;
    const left = frame && (centerX < frame.x || centerX > frame.x + frame.width || centerY < frame.y || centerY > frame.y + frame.height);
    return {
      ...element,
      x,
      y,
      ...(left ? { frameId: null } : null),
      version: (Number(element.version) || 0) + 1,
      versionNonce: Math.floor(Math.random() * 2147483647),
      updated: now,
    };
  });
}


const isNote = (element) => live(element) && !element.locked && (element.type === "stickynote" || element.customData?.isNote === true);
const selectionOf = (api) => Object.entries(api.getAppState()?.selectedElementIds || {}).filter(([, selected]) => selected).map(([id]) => id);

/** The notes to tidy up: the selected ones, or every note of the canvas when no note is selected. Pinned notes stay put. */
export function notesToTidy(api) {
  const notes = (api?.getSceneElements?.() || []).filter(isNote);
  const selected = new Set(notes.length ? selectionOf(api) : []);
  const chosen = notes.filter(({ id }) => selected.has(id));
  return (chosen.length ? chosen : notes).map(({ id }) => id);
}

const GAP = 24;
const ARROW_GAP = 96;
const WORDS_ROOM = 64; // the arrow on both sides of its words
/** Room between arranged things: more when an arrow joins two of them, so the arrow and its words can still be seen. */
export function layoutGap(scene, selectedIds, layout) {
  const ids = new Set(selectedIds), all = scene.filter(live), byId = new Map(all.map((element) => [element.id, element]));
  const joined = all.filter((element) => {
    const { start, end } = readConnectorBindings(element);
    return start && end && start.elementId !== end.elementId && ids.has(start.elementId) && ids.has(end.elementId);
  });
  if (!joined.length) return GAP;
  const across = layout !== "vertical";
  const words = all.filter(({ containerId }) => joined.includes(byId.get(containerId))).map((text) => finite(across ? text.width : text.height));
  return Math.min(280, Math.max(ARROW_GAP, ...words.map((size) => Math.ceil(size) + WORDS_ROOM)));
}

/**
 * Apply a layout using the current Excalidraw selection and scene at click time.
 * This intentionally avoids React selection props, which may be one render stale.
 * `ids`: arrange these instead of the selection.
 */
export function applyAlignmentToSelection(api, layout, { ids, ...updateOptions } = {}) {
  if (!api?.getAppState || !api?.getSceneElements || !api?.updateScene) return false;
  const selectedIds = ids || selectionOf(api);
  if (selectedIds.length < 2) return false;
  // With the deleted ones: undo and collaboration still need them.
  const scene = api.getSceneElementsIncludingDeleted?.() || api.getSceneElements() || [];
  const updatedElements = arrangeElements(scene, selectedIds, layout, layoutGap(scene, selectedIds, layout));
  if (updatedElements === scene) return false;
  api.updateScene({ elements: updatedElements, commitToHistory: true, ...updateOptions });
  return true;
}
