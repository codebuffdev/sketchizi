/**
 * Data model for the Primary Dock. DOCK_SLOTS is the full tool catalogue (12 slots); dockLayoutSlots() decides
 * what the dock shows: eight everyday tools, the user's pinned tools, the tool last picked from "More", and "More".
 *
 * Framework-free so slot/child structure, shortcut hints and active-tool
 * resolution can be unit-tested in plain Node.
 *
 * child.kind
 *   "tool"        -> api.setActiveTool({ type: child.tool }), optionally after
 *                    recording a style patch into the per-canvas tool presets
 *   "highlighter" -> freedraw + highlighter style (save/restore handled by the dock)
 *   "preset"      -> drawn by dragging, as real Excalidraw elements (see presetShapes.js)
 *   "stamp"       -> placed with one click, stays armed (see stamps.js)
 *   "custom"      -> activates a Sketchizi canvas tool through its event bridge
 *                    (bucketfill, codeblock, markdownbox, table, commentpin; highlighter has its own kind)
 *   "insert"      -> opens a list; what is picked there is put on the canvas
 *   "action"      -> opens a workspace surface
 *
 * keyHint is ONLY set where the key really triggers the tool and is not also
 * bound by an app-level handler (useSketchiziPreferences.js binds Shift+D, Shift+P, G, M, F).
 * "C" is owned by CodeBlockLayer (window keydown, ignored while typing).
 */

import { shortcutLabelsForTool } from "../../features/commands/keyboardShortcutRegistry.js";
import { presetKindOfTool, presetToolId, rigidShapeKind } from "../../features/canvas/presetShapes.js";
import { OPEN_TEMPLATES_EVENT } from "../../features/design/templates/templatePlace.js";
import { stampKindOfTool, stampToolId } from "../../features/canvas/stamps.js";

export const HIGHLIGHTER_DEFAULTS = Object.freeze({ strokeColor: "#ffd60a", opacity: 38, strokeWidth: 14 });

const LINE_BASE = { lineGeometry: "straight", startArrowhead: null, endArrowhead: null, strokeStyle: "solid" };
const ARROW_BASE = { lineGeometry: "straight", startArrowhead: null, endArrowhead: "arrow", strokeStyle: "solid" };

export const DOCK_SLOTS = Object.freeze([
  { id: "selection", label: "Select", section: "A", tools: [
    { id: "select", label: "Select", kind: "tool", tool: "selection", keyHint: "V" },
    // Bare Shift+V is Excalidraw's "flip vertical", so Lasso is reached by pressing V again (see PrimaryDock).
    { id: "lasso", label: "Lasso Select", short: "Lasso", kind: "tool", tool: "lasso", tip: "V again" },
  ] },
  // Pan + Present: the laser pointer is a presenting tool, so it lives next to Hand rather than the Eraser.
  { id: "hand", label: "Pan & Present", section: "A", tools: [
    { id: "hand", label: "Pan Canvas", kind: "tool", tool: "hand", keyHint: "H" },
    { id: "laser", label: "Laser Pointer", kind: "tool", tool: "laser", keyHint: "K" },
  ] },
  // iconGrid: the menu shows only the icons, which draw the shape itself; names are tooltips.
  { id: "shapes", label: "Shapes", section: "B", iconGrid: true, tools: [
    { id: "rectangle", label: "Rectangle", kind: "tool", tool: "rectangle", keyHint: "R", record: { targets: ["rectangle"], patch: { roundness: null } } },
    { id: "rounded-rectangle", label: "Rounded Rectangle", short: "Rounded", kind: "tool", tool: "rectangle", record: { targets: ["rectangle"], patch: { roundness: { type: 3 } } } },
    { id: "ellipse", label: "Ellipse", kind: "tool", tool: "ellipse", keyHint: "O" },
    { id: "diamond", label: "Diamond", kind: "tool", tool: "diamond", keyHint: "D" },
    { id: "triangle", label: "Triangle", kind: "preset", preset: "triangle" },
    { id: "hexagon", label: "Hexagon", kind: "preset", preset: "hexagon" },
    { id: "cylinder", label: "Cylinder / Database", short: "Database", kind: "preset", preset: "cylinder" },
    { id: "funnel", label: "Funnel", kind: "preset", preset: "funnel" },
    { id: "cloud", label: "Cloud", kind: "preset", preset: "cloud" },
    { id: "person", label: "Person", kind: "preset", preset: "person" },
    { id: "queue", label: "Queue", kind: "preset", preset: "queue" },
    { id: "document", label: "Document", kind: "preset", preset: "document" },
    { id: "speech-bubble", label: "Speech Bubble", kind: "preset", preset: "speech-bubble" },
    // Freehand strokes become clean shapes; Excalidraw recognises them (circle, rectangle, diamond, line, arrow).
    { id: "draw-to-shape", label: "Draw to Shape", kind: "tool", tool: "autoshape" },
    { id: "bucketfill", label: "Bucket Fill", kind: "custom", tool: "bucketfill", keyHint: "B" },
  ] },
  { id: "connectors", label: "Arrow", section: "B", tools: [
    { id: "arrow", label: "Arrow", kind: "tool", tool: "arrow", keyHint: "A", record: { targets: ["arrow"], patch: { ...ARROW_BASE } } },
    { id: "double-arrow", label: "Double Arrow", kind: "tool", tool: "arrow", record: { targets: ["arrow"], patch: { ...ARROW_BASE, startArrowhead: "arrow" } } },
    { id: "curved-arrow", label: "Curved Arrow", kind: "tool", tool: "arrow", record: { targets: ["arrow"], patch: { ...ARROW_BASE, lineGeometry: "curved" } } },
    { id: "elbow-arrow", label: "Elbow Arrow", kind: "tool", tool: "arrow", record: { targets: ["arrow"], patch: { ...ARROW_BASE, lineGeometry: "elbow" } } },
    { id: "dashed-arrow", label: "Dashed Arrow", kind: "tool", tool: "arrow", record: { targets: ["arrow"], patch: { ...ARROW_BASE, strokeStyle: "dashed" } } },
  ] },
  // Line is a first-class primary slot (plain "L"). Every variant records a COMPLETE patch so a remembered
  // dashed / connector style can never leak into the next plain line.
  { id: "line", label: "Line", section: "B", tools: [
    { id: "line", label: "Line", kind: "tool", tool: "line", keyHint: "L", record: { targets: ["line"], patch: { ...LINE_BASE } } },
    { id: "dashed-line", label: "Dashed Line", kind: "tool", tool: "line", record: { targets: ["line"], patch: { ...LINE_BASE, strokeStyle: "dashed" } } },
    { id: "dotted-line", label: "Dotted Line", kind: "tool", tool: "line", record: { targets: ["line"], patch: { ...LINE_BASE, strokeStyle: "dotted" } } },
    // Connector line: orthogonal routing; like every Sketchizi line it snaps and stays glued to shapes (Smart Connect).
    { id: "smart-line", label: "Connector Line (snaps to shapes)", short: "Connector", kind: "tool", tool: "line", record: { targets: ["line"], patch: { ...LINE_BASE, lineGeometry: "elbow" } } },
  ] },
  { id: "freehand", label: "Pen", section: "B", tools: [
    { id: "pen", label: "Fine Pencil", short: "Pencil", kind: "tool", tool: "freedraw" },
    { id: "mouse-pen", label: "Mouse Pen", kind: "tool", tool: "freedraw" }, // steadies the line, see mousePen.js
    { id: "highlighter", label: "Highlighter", kind: "highlighter", tool: "freedraw" },
  ] },
  // Plain text only; the richer "block" objects live in their own slot below.
  { id: "text", label: "Text", section: "B", tools: [
    { id: "text", label: "Text Block", kind: "tool", tool: "text", keyHint: "T" },
  ] },
  { id: "blocks", label: "Blocks", section: "B", tools: [
    // Click-to-place live-preview Markdown + Mermaid text box (see features/canvas/markdownBox).
    { id: "markdown-box", label: "Markdown Text Box", short: "Markdown box", kind: "custom", tool: "markdownbox" },
    { id: "sticky-note", label: "Sticky Note", kind: "preset", preset: "sticky-note", keyHint: "N" },
    // Click-to-place syntax-highlighted code card (see features/canvas/codeBlock).
    { id: "code-block", label: "Code Block", kind: "custom", tool: "codeblock", keyHint: "C" },
    // Click-to-place table (see features/canvas/table).
    { id: "table", label: "Table", kind: "custom", tool: "table" },
    // The list of templates: the chosen one goes beside what is already drawn.
    { id: "templates", label: "Templates", kind: "insert", event: OPEN_TEMPLATES_EVENT },
  ] },
  { id: "media", label: "Image", section: "B", tools: [
    // Sketchizi exposes the image tool on the I shortcut.
    { id: "image", label: "Upload Image", short: "Image", kind: "tool", tool: "image", keyHint: "I" },
  ] },
  // Frames are for navigation / grouping, not media, so they get their own slot.
  { id: "frame", label: "Frame", section: "B", tools: [
    { id: "frame", label: "Frame", kind: "tool", tool: "frame" },
  ] },
  // Marks for looking at a drawing together: comments (features/comments) and one-click stamps (features/canvas/stamps.js).
  { id: "review", label: "Comment & Stamps", section: "B", tools: [
    { id: "comment", label: "Comment", kind: "custom", tool: "commentpin" },
    { id: "stamp-check", label: "Check Stamp", short: "Check", kind: "stamp", stamp: "check" },
    { id: "stamp-cross", label: "Cross Stamp", short: "Cross", kind: "stamp", stamp: "cross" },
    { id: "stamp-question", label: "Question Stamp", short: "Question", kind: "stamp", stamp: "question" },
    { id: "stamp-star", label: "Star Stamp", short: "Star", kind: "stamp", stamp: "star" },
    { id: "stamp-number", label: "Numbered Dots", short: "Numbers 1, 2, 3", kind: "stamp", stamp: "number" },
  ] },
  { id: "eraser", label: "Eraser", section: "C", tools: [
    { id: "eraser", label: "Eraser", kind: "tool", tool: "eraser", keyHint: "E" },
  ] },
]);

export const ALL_CHILDREN = Object.freeze(DOCK_SLOTS.flatMap((slot) => slot.tools.map((tool) => ({ ...tool, slotId: slot.id }))));

export const isGroupedSlot = (slot) => slot.tools.length > 1;
export const findSlot = (slotId) => DOCK_SLOTS.find((slot) => slot.id === slotId) || null;
export const findChild = (childId) => ALL_CHILDREN.find((child) => child.id === childId) || null;

/** Persistent tools can be re-activated by tapping the parent slot. Actions cannot. */
export const isPersistentTool = (child) => ["tool", "highlighter", "custom", "preset", "stamp"].includes(child?.kind);

/** Id of the tool a child arms, as the dock tracks it. */
export const armedIdOfChild = (child) => ({ highlighter: "highlighter", preset: presetToolId(child.preset), stamp: stampToolId(child.stamp) })[child.kind] || child.tool;

export function defaultSlotMemory() {
  return Object.fromEntries(DOCK_SLOTS.map((slot) => [slot.id, slot.tools[0].id]));
}

/** True where the next slot belongs to another section (a divider goes there). */
export function sectionBreakAfter(slot, index, list = DOCK_SLOTS) {
  const next = list[index + 1];
  return Boolean(next && next.section !== slot.section);
}

const ELEMENT_TYPE_TO_TOOL = Object.freeze({
  text: "text", arrow: "arrow", line: "line", rectangle: "rectangle", diamond: "diamond",
  ellipse: "ellipse", freedraw: "freedraw", frame: "frame", image: "image",
});

/**
 * Which slot/child the dock should show as active.
 * Excalidraw's activeTool stays "selection" while an element is selected; the
 * dock only changes presentation (same rule as before the redesign).
 */
export function resolveActiveChild({ activeToolType, customTool, selectedType, selectedRounded, selectedVariantId = null, slotMemory }) {
  if (customTool === "highlighter" || customTool === "bucketfill") return findChild(customTool);
  if (customTool === "codeblock") return findChild("code-block");
  if (customTool === "markdownbox") return findChild("markdown-box");
  if (customTool === "table") return findChild("table");
  if (customTool === "commentpin") return findChild("comment");
  const armedStamp = stampKindOfTool(activeToolType);
  if (armedStamp) return findChild(`stamp-${armedStamp}`);
  const armedPreset = presetKindOfTool(activeToolType);
  if (armedPreset) return ALL_CHILDREN.find((child) => child.preset === armedPreset) || null;
  if (activeToolType === "stickynote" || (selectedType === "stickynote" && (!activeToolType || activeToolType === "selection"))) return findChild("sticky-note");
  const type = activeToolType && activeToolType !== "selection"
    ? activeToolType
    : (ELEMENT_TYPE_TO_TOOL[selectedType] || activeToolType || "selection");
  const candidates = ALL_CHILDREN.filter((child) => child.kind === "tool" && child.tool === type);
  if (!candidates.length) return null;
  // A selected element shows ITS variant (dashed arrow, connector line ...) rather than the last-used one.
  const selectionDriven = !activeToolType || activeToolType === "selection";
  if (selectionDriven && selectedVariantId) {
    const shape = findChild(selectedVariantId);
    if (shape?.kind === "preset") return shape;
    const variant = candidates.find((child) => child.id === selectedVariantId);
    if (variant) return variant;
  }
  const remembered = candidates.find((child) => child.id === slotMemory?.[child.slotId]);
  if (remembered) return remembered;
  if (type === "rectangle" && selectedRounded) return findChild("rounded-rectangle");
  return candidates[0];
}

export function tooltipLabel(child) {
  if (child.keyHint) return `${child.label} (${child.keyHint})`;
  return child.tip ? `${child.label} (${child.tip})` : child.label;
}

/**
 * V toggles Select <-> Lasso: pressing it while Select is the active tool arms Lasso, pressing it
 * again returns to Select. Any other tool (or key) behaves exactly as before.
 */
export function resolveSelectToggle(toolId, activeChildId) {
  if (toolId !== "select") return toolId;
  if (activeChildId === "select") return "lasso";
  return "select";
}

/**
 * Shortcut text appended to a tool's tooltip. Comes from the central registry
 * (features/commands/keyboardShortcutRegistry.js); the legacy keyHint already in
 * tooltipLabel() is not repeated. Example: Rectangle -> "Alt+Shift+R", Fine Pencil -> "P · Alt+Shift+P".
 */
export function tooltipShortcutText(child, platform = "other") {
  return shortcutLabelsForTool(child.id, platform).filter((label) => label !== child.keyHint).join(" · ");
}

/** Full tooltip including registry shortcuts, e.g. "Rectangle (R) · Alt+Shift+R". */
export function tooltipLabelWithShortcuts(child, platform = "other") {
  const extra = tooltipShortcutText(child, platform);
  return extra ? `${tooltipLabel(child)} · ${extra}` : tooltipLabel(child);
}

/* ------------------------------------------------------------------ variants from elements */

/**
 * Which dock child best describes an existing arrow / line element, so the slot icon can mirror the
 * selection ("a dashed line is selected -> the Line slot shows the dashed-line glyph"). Null when the
 * element has no variant (everything else).
 */
export function variantChildIdForElement(element) {
  if (!element || typeof element !== "object") return null;
  const dashed = element.strokeStyle === "dashed";
  const dotted = element.strokeStyle === "dotted";
  if (element.type === "arrow") {
    if (dashed) return "dashed-arrow";
    if (element.elbowed || element.customData?.sketchiziLineGeometry === "elbow") return "elbow-arrow";
    if (element.roundness) return "curved-arrow";
    if (element.startArrowhead) return "double-arrow";
    return "arrow";
  }
  if (element.type === "line") {
    const shape = rigidShapeKind(element);
    if (shape) return shape === "star" ? "stamp-star" : shape.replace(/-body$/, "");
    const geometry = element.customData?.sketchiziLineGeometry;
    if (geometry === "elbow" || geometry === "rounded-elbow") return "smart-line";
    if (dotted) return "dotted-line";
    if (dashed) return "dashed-line";
    return "line";
  }
  return null;
}

/* ------------------------------------------------------------------ pinned favourites */

export const MAX_PINNED = 4;
export const MAX_RECENTS_STORED = 8;
export const MAX_RECENTS_SHOWN = 3;

/** Only tools that live inside a menu can be pinned: the single-tool buttons are already one click away. */
export function isPinnable(childId) {
  const child = findChild(childId);
  if (!child || child.kind === "action") return false;
  const slot = findSlot(child.slotId);
  return Boolean(slot && (isGroupedSlot(slot) || isMoreChild(child)));
}

export function sanitizePins(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const id of list) {
    if (typeof id !== "string" || seen.has(id) || !isPinnable(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_PINNED) break;
  }
  return out;
}

/** -> { pins, pinned, reason } ; reason is "limit" | "invalid" when nothing changed. */
export function togglePin(pins, childId) {
  const current = sanitizePins(pins);
  if (current.includes(childId)) return { pins: current.filter((id) => id !== childId), pinned: false, reason: null };
  if (!isPinnable(childId)) return { pins: current, pinned: false, reason: "invalid" };
  if (current.length >= MAX_PINNED) return { pins: current, pinned: false, reason: "limit" };
  return { pins: [...current, childId], pinned: true, reason: null };
}

/** Pinned children as single-tool slots. */
export function pinnedSlots(pins) {
  return sanitizePins(pins).map((id) => {
    const child = findChild(id);
    return { id: `pin:${id}`, label: child.label, section: "P", pinned: true, tools: [child] };
  });
}

/* ------------------------------------------------------------------ what the dock shows */

/** Tools used less often. They keep their own catalogue slots (memory, shortcuts) and share the "More tools" menu. */
export const MORE_GROUPS = Object.freeze([
  { label: "Lines", slotIds: ["line"] },
  { label: "Insert", slotIds: ["blocks", "media"] },
]);
const MORE_SLOT_IDS = new Set(MORE_GROUPS.flatMap((group) => group.slotIds));
const EVERYDAY_SLOTS = DOCK_SLOTS.filter((slot) => !MORE_SLOT_IDS.has(slot.id));

export const isMoreChild = (child) => Boolean(child && MORE_SLOT_IDS.has(child.slotId));
export const sanitizeMoreTool = (childId) => (typeof childId === "string" && isMoreChild(findChild(childId)) ? childId : null);

/** After the divider: tools that work on what is already drawn. */
const AFTER_DIVIDER = new Set(["eraser", "frame"]);
/** No room for these in the row of a phone: they are in the More menu there. */
const NOT_IN_ROW = new Set(["review", "frame"]);
const dockOrder = (slot) => (slot.id === "frame" ? 1 : 0);

/**
 * The buttons of the dock, in order. `compact` (phones) is one row of eight, so frames, comments, stamps and pinned tools move into the More menu
 * and the last More tool shows on the More button itself.
 * Sections only place the divider: "D" is the drawing tools, "E" everything after it.
 */
export function dockLayoutSlots({ pins = [], moreTool = null, compact = false } = {}) {
  const everyday = EVERYDAY_SLOTS.filter((slot) => !compact || !NOT_IN_ROW.has(slot.id)).sort((a, b) => dockOrder(a) - dockOrder(b))
    .map((slot) => ({ ...slot, section: AFTER_DIVIDER.has(slot.id) ? "E" : "D" }));
  const pinned = pinnedSlots(pins);
  const recent = findChild(sanitizeMoreTool(moreTool));
  const groups = MORE_GROUPS.map((group) => ({
    label: group.label,
    tools: ALL_CHILDREN.filter((child) => group.slotIds.includes(child.slotId)),
  }));
  if (compact) groups.at(-1).tools.push(...findSlot("frame").tools.map((tool) => findChild(tool.id)));
  if (compact) groups.push({ label: findSlot("review").label, tools: ALL_CHILDREN.filter((child) => child.slotId === "review") });
  if (compact && pinned.length) groups.unshift({ label: "Pinned", tools: pinned.map((slot) => slot.tools[0]) });
  const more = { id: "more", label: "More tools", section: "E", more: true, groups, tools: groups.flatMap((group) => group.tools) };
  if (compact) return [...everyday, more];
  const showRecent = recent && !pinned.some((slot) => slot.tools[0].id === recent.id);
  return [
    ...everyday,
    ...pinned.map((slot) => ({ ...slot, section: "E" })),
    ...(showRecent ? [{ id: "recent", label: recent.label, section: "E", recent: true, tools: [recent] }] : []),
    more,
  ];
}

/** Which button of the dock is lit for the active tool. Exactly one: a pinned button first, then its own slot. */
export function activeDockSlotId(slots, activeChild) {
  if (!activeChild) return null;
  const own = slots.find((slot) => !slot.pinned && !slot.more && !slot.recent && slot.id === activeChild.slotId);
  if (own) return own.id;
  const pinned = slots.find((slot) => slot.pinned && slot.tools[0].id === activeChild.id);
  if (pinned) return pinned.id;
  const recent = slots.find((slot) => slot.recent && slot.tools[0].slotId === activeChild.slotId);
  if (recent) return recent.id;
  return slots.find((slot) => slot.more && slot.tools.some((tool) => tool.id === activeChild.id))?.id || null;
}

/* ------------------------------------------------------------------ recent tools */

export function sanitizeRecents(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const id of list) {
    if (typeof id !== "string" || seen.has(id) || !findChild(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_RECENTS_STORED) break;
  }
  return out;
}

/** Newest first, unique, capped. */
export function pushRecent(list, childId) {
  if (!findChild(childId)) return sanitizeRecents(list);
  return sanitizeRecents([childId, ...(Array.isArray(list) ? list.filter((id) => id !== childId) : [])]);
}

/**
 * The strip only earns its space for tools that would otherwise cost a flyout trip: it skips the active tool,
 * pinned tools, tools already showing on their slot face, and anything one click away anyway.
 */
export function visibleRecents({ recents, pins = [], slotMemory = {}, activeChildId = null, limit = MAX_RECENTS_SHOWN }) {
  const pinned = new Set(sanitizePins(pins));
  const out = [];
  for (const id of sanitizeRecents(recents)) {
    const child = findChild(id);
    if (!child || !isPinnable(id) || pinned.has(id) || id === activeChildId) continue;
    if (slotMemory[child.slotId] === id) continue;
    out.push(child);
    if (out.length >= limit) break;
  }
  return out;
}
