/**
 * Persistence for the Primary Dock's personal state: which variant each slot remembers, the user's pinned
 * favourites, the tool last picked from the More menu, and whether the dock is folded. Framework-free; the storage object is injectable so it runs in plain Node.
 * Every read is validated against the live DOCK_SLOTS, so a stale or hand-edited value can never break the dock.
 */
import { DOCK_SLOTS, defaultSlotMemory, sanitizeMoreTool, sanitizePins, sanitizeRecents } from "./primaryDockModel.js";

export const DOCK_PREFERENCES_KEY = "sketchizi.primaryDock.v1";

/** Keeps only { slotId: childId } pairs where the child really belongs to that slot; fills the rest with defaults. */
export function sanitizeSlotMemory(raw) {
  const memory = defaultSlotMemory();
  if (!raw || typeof raw !== "object") return memory;
  for (const slot of DOCK_SLOTS) {
    const id = raw[slot.id];
    if (typeof id === "string" && slot.tools.some((tool) => tool.id === id)) memory[slot.id] = id;
  }
  return memory;
}

function defaultStorage() {
  try { return typeof window !== "undefined" ? window.localStorage : null; } catch { return null; }
}

export function loadDockPreferences(storage = defaultStorage()) {
  const empty = { slotMemory: defaultSlotMemory(), pins: [], recents: [], moreTool: null, folded: false };
  if (!storage) return empty;
  try {
    const parsed = JSON.parse(storage.getItem(DOCK_PREFERENCES_KEY) || "null");
    if (!parsed || typeof parsed !== "object") return empty;
    return {
      slotMemory: sanitizeSlotMemory(parsed.slotMemory),
      pins: sanitizePins(parsed.pins),
      recents: sanitizeRecents(parsed.recents),
      moreTool: sanitizeMoreTool(parsed.moreTool),
      folded: parsed.folded === true,
    };
  } catch {
    return empty;
  }
}

export function saveDockPreferences({ slotMemory, pins, recents, moreTool = null, folded = false }, storage = defaultStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(DOCK_PREFERENCES_KEY, JSON.stringify({
      slotMemory: sanitizeSlotMemory(slotMemory),
      pins: sanitizePins(pins),
      recents: sanitizeRecents(recents),
      moreTool: sanitizeMoreTool(moreTool),
      folded: folded === true,
    }));
    return true;
  } catch {
    return false;
  }
}
