/**
 * Single bottom-center dock slot: exactly ONE of two docks renders at a time.
 *
 *   dockView === "primary"   -> horizontal Primary Dock (creation tools)
 *   dockView === "extended"  -> Extended Style Dock (stroke/fill/weight/...)
 *
 * Framework-free so the swap rules can be unit-tested in plain Node.
 */
import { presetKindOfTool } from "../../features/canvas/presetShapes.js";

/** Primary Dock layout. `child` is the id in primaryDockModel's ALL_CHILDREN. */
export const PRIMARY_BAR_ITEMS = Object.freeze([
  { kind: "tool", child: "select", label: "Select" },
  { kind: "tool", child: "hand", label: "Hand" },
  { kind: "divider", id: "d1" },
  { kind: "tool", child: "rectangle", label: "Shape" },
  { kind: "tool", child: "arrow", label: "Arrow" },
  { kind: "tool", child: "pen", label: "Draw" },
  { kind: "tool", child: "text", label: "Text" },
  { kind: "divider", id: "d2" },
  { kind: "tool", child: "image", label: "Image" },
  { kind: "divider", id: "d3" },
  { kind: "tool", child: "eraser", label: "Eraser" },
  { kind: "tool", child: "frame", label: "Frame" },
]);

/** Excalidraw tool / element types that have style controls. */
export const STYLE_CAPABLE_TYPES = Object.freeze([
  "rectangle", "diamond", "ellipse", "line", "arrow", "freedraw", "text", "frame", "stickynote",
]);
/** Sketchizi custom tools that edit style (they drive freedraw / fill). */
export const STYLE_CAPABLE_CUSTOM_TOOLS = Object.freeze(["bucketfill", "autoshape", "highlighter"]);

const isCapableType = (type) => STYLE_CAPABLE_TYPES.includes(String(type || "").toLowerCase()) || ![null, "sticky-note"].includes(presetKindOfTool(type));

export function isStyleCapableContext({ activeTool = "selection", customTool = null, selectedTypes = [], editingText = false } = {}) {
  if (editingText) return true;
  if (customTool && STYLE_CAPABLE_CUSTOM_TOOLS.includes(customTool)) return true;
  if (isCapableType(activeTool)) return true;
  return selectedTypes.some(isCapableType);
}

/** Identifies "what the user is doing" so a dismissal only lasts until it changes. */
export const dockSignature = ({ activeTool = "selection", customTool = null, selectionKey = "" } = {}) =>
  `${activeTool}|${customTool || ""}|${selectionKey}`;

/**
 * Pure swap rule.
 * extended = style-capable context AND the user has not dismissed THIS exact context.
 */
export function resolveDockView(context = {}, dismissedSignature = null) {
  if (!isStyleCapableContext(context)) return "primary";
  return dismissedSignature && dismissedSignature === dockSignature(context) ? "primary" : "extended";
}

/** Keys that return from Extended to Primary (plain, unmodified, not typing). */
export const RETURN_TO_PRIMARY_KEYS = Object.freeze(["Escape", "v", "V", "h", "H"]);
