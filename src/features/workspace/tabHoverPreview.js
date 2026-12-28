// Hover pop-out preview for inactive top-bar tabs (components/app/CanvasTabs.jsx).
// Everything here is pure (timers are injected) so the behaviour is unit-testable without a DOM.

import { getTabCloudMeta } from "./tabCloudState.js";

export const HOVER_OPEN_DELAY_MS = 90;
// Short grace when the pointer leaves a tab, so crossing the 4px gap to the next tab never flickers.
export const HOVER_CLOSE_GRACE_MS = 60;
export const HOVER_EXIT_ANIMATION_MS = 140;
export const PREVIEW_VIEWPORT_MARGIN = 8;
export const PREVIEW_ANCHOR_GAP = 6;
export const DEFAULT_WORKSPACE_NAME = "Local workspace";

/** Database name from a Postgres connection string ("postgres://u:p@host:5432/mydb?x=1" -> "mydb"). Never returns credentials. */
export function workspaceNameFromDbUri(dbUri) {
  const text = String(dbUri ?? "").trim();
  if (!text) return "";
  try {
    const name = decodeURIComponent(new URL(text).pathname.replace(/^\/+/, "").split("/")[0] || "");
    return name.trim();
  } catch {
    return "";
  }
}

/** Status line for the card: tone drives the dot colour (emerald saved, amber unsaved, red error). */
export function describePreviewStatus(meta, storageLabel = "Cloud") {
  if (!meta) return { tone: "neutral", label: "Status unknown" };
  if (meta.sourceType === "cloud") {
    switch (meta.syncStatus) {
      case "synced": return { tone: "saved", label: `Saved · ${storageLabel}` };
      case "syncing": return { tone: "pending", label: `Saving · ${storageLabel}` };
      case "dirty": return { tone: "pending", label: `Unsaved · ${storageLabel}` };
      case "error": return { tone: "error", label: `Sync error · ${storageLabel}` };
      default: return { tone: "neutral", label: storageLabel };
    }
  }
  if (meta.fileBacked) return meta.isDirty ? { tone: "pending", label: "Unsaved · File" } : { tone: "saved", label: "Saved · File" };
  if (meta.syncStatus === "browser") return { tone: "saved", label: "Saved · This browser" };
  return { tone: "pending", label: "Unsaved · Browser draft" };
}

/**
 * What the pop-out shows for a tab, or null when it must not show:
 * never on the active tab (its title and controls are already expanded in the bar).
 */
export function buildTabPreview({ tab, activeId, workspaceName = "", storageLabel = "Cloud" } = {}) {
  if (!tab || tab.id === activeId) return null;
  const name = String(tab.name ?? "").trim();
  const status = tab.isTodoTab ? null : describePreviewStatus(tab.syncMeta || getTabCloudMeta(tab), storageLabel);
  return {
    id: tab.id,
    name: name || "Untitled",
    workspace: String(workspaceName || "").trim() || DEFAULT_WORKSPACE_NAME,
    status,
  };
}

/**
 * Fixed-position coordinates for the card: centred under the pill, clamped inside the viewport.
 * `anchor` is a DOMRect-like { left, right, bottom, width }.
 */
export function computePreviewPosition(anchor, cardWidth, viewportWidth, { margin = PREVIEW_VIEWPORT_MARGIN, gap = PREVIEW_ANCHOR_GAP } = {}) {
  const width = Math.min(Math.max(0, cardWidth), Math.max(0, viewportWidth - margin * 2));
  const centred = anchor.left + (anchor.right - anchor.left) / 2 - width / 2;
  const left = Math.max(margin, Math.min(centred, viewportWidth - width - margin));
  return { left: Math.round(left), top: Math.round(anchor.bottom + gap), width };
}

/**
 * Hover-intent controller.
 *  - the first tab entered opens after `openDelay` (so sweeping across the bar does not flicker);
 *  - while a card is open (or closing is only in its grace window), entering another tab switches instantly;
 *  - leaving schedules a close after a short grace period that any new enter cancels.
 * `schedule(fn, ms)` / `cancel(handle)` default to setTimeout / clearTimeout.
 */
export function createHoverIntent({ onShow, onHide, openDelay = HOVER_OPEN_DELAY_MS, closeGrace = HOVER_CLOSE_GRACE_MS, schedule = (fn, ms) => setTimeout(fn, ms), cancel = (handle) => clearTimeout(handle) }) {
  let openTimer = null;
  let closeTimer = null;
  let shownId = null;
  let pendingId = null;
  const clearOpen = () => { if (openTimer !== null) { cancel(openTimer); openTimer = null; } pendingId = null; };
  const clearClose = () => { if (closeTimer !== null) { cancel(closeTimer); closeTimer = null; } };
  return {
    enter(id) {
      clearClose();
      if (shownId !== null) {
        clearOpen();
        if (shownId !== id) { shownId = id; onShow(id, { instant: true }); }
        return;
      }
      if (pendingId === id) return;
      clearOpen();
      pendingId = id;
      openTimer = schedule(() => { openTimer = null; pendingId = null; shownId = id; onShow(id, { instant: false }); }, openDelay);
    },
    leave() {
      clearOpen();
      if (shownId === null) return;
      clearClose();
      closeTimer = schedule(() => { closeTimer = null; shownId = null; onHide(); }, closeGrace);
    },
    /** Hide right now (click, drag, menu open, unmount). */
    dismiss() {
      clearOpen();
      clearClose();
      if (shownId !== null) { shownId = null; onHide(); }
    },
    get shownId() { return shownId; },
  };
}
