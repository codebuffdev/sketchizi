/**
 * What the person should (and should not) be told about the offline outbox.
 *
 * Pure and dependency-free: every label and every "is this worth interrupting the user?" decision is unit-tested
 * (tests/sync-notifications.test.js).
 *
 * The outbox status alone ("pending") is NOT what the user needs to know. A queued entry can be
 *   syncing   the engine is sending it right now
 *   queued    waiting for the next background run (invisible)
 *   retrying  a temporary failure; the engine backs off and retries by itself (invisible)
 *   offline   no connection; kept on this device (invisible)
 *   stalled   retrying for a long time while online: worth telling the person (the work is safe)
 *   auth      needs a sign-in
 *   blocked   belongs to another storage target
 *   failed    refused for good / unexpected error: needs a decision, never deleted
 * Only stalled / auth / blocked / failed ever interrupt. Everything else stays in the background.
 */

/** Still failing after this long while online -> tell the person (their work is safe on this device). */
export const STALLED_AFTER_MS = 120_000;
/** "All changes saved": wait for the burst of edits to settle, and never show it more often than this. */
export const SAVED_QUIET_MS = 1_500;
export const SAVED_MIN_GAP_MS = 12_000;
export const SAVED_VISIBLE_MS = 2_400;

const ATTENTION = new Set(["stalled", "auth", "blocked", "failed"]);

export const describeEntryName = (entry) => {
  if (entry?.kind === "save") return entry.name || "Diagram";
  if (entry?.kind === "create") return entry.name || "New diagram";
  return "Diagram details";
};

export function entryPhase(entry, { online = true, now = Date.now(), runningKey = "" } = {}) {
  if (!entry) return "queued";
  if (entry.status === "failed") return "failed";
  if (entry.status === "blocked") return "blocked";
  if (entry.status === "paused") return "auth";
  if (runningKey && runningKey === entry.key) return "syncing";
  if (!online) return "offline";
  const failing = Boolean(entry.lastError) || (entry.attempts || 0) > 0;
  if (failing && entry.failingSince && now - entry.failingSince >= STALLED_AFTER_MS) return "stalled";
  return failing ? "retrying" : "queued";
}

const MESSAGES = {
  failed: (entry) => entry.lastError || "The server could not accept this change.",
  blocked: (entry) => entry.lastError || "This document belongs to a different storage. Switch back to it to sync.",
  auth: () => "Sign in again to finish saving this change.",
  stalled: () => "Still can't reach the server. Your changes are safe on this device and Sketchizi keeps retrying.",
};

const TITLES = {
  failed: "Couldn't save",
  blocked: "Waiting for the right storage",
  auth: "Sign in to finish saving",
  stalled: "Still trying to save",
};

export function describeNotice(entry, options) {
  const phase = entryPhase(entry, options);
  return {
    key: entry.key,
    entryKey: entry.key,
    phase,
    name: describeEntryName(entry),
    title: TITLES[phase] || "",
    message: MESSAGES[phase]?.(entry) || "",
    detail: {
      status: entry.status,
      attempts: entry.attempts || 0,
      lastError: entry.lastError || "",
      failingSince: entry.failingSince || 0,
      kind: entry.kind,
    },
    needsAttention: ATTENTION.has(phase),
    dismissId: `${entry.key}|${phase}`,
  };
}

/**
 * @param entries   outbox entries of the current scope
 * @param dismissed Set of dismissId the person closed (UI state only; the outbox is never touched by dismissing)
 * @returns {{ items, attention, visible, hidden, syncing, waiting }}
 *   visible = attention items to show as notifications; hidden = attention items the person dismissed
 *   (kept reachable through the compact status chip).
 */
export function deriveSyncSurface({ entries = [], online = true, now = Date.now(), runningKey = "", dismissed = new Set(), toldFor = "" } = {}) {
  const items = entries.map((entry) => describeNotice(entry, { online, now, runningKey }));
  // `toldFor`: the open file, when the bar above it says the same already.
  const told = new Set(entries.filter((entry) => toldFor && entry.diagramId === toldFor).map((entry) => entry.key));
  const attention = items.filter((item) => item.needsAttention && !told.has(item.entryKey));
  return {
    items,
    attention,
    visible: attention.filter((item) => !dismissed.has(item.dismissId)),
    hidden: attention.filter((item) => dismissed.has(item.dismissId)),
    syncing: items.filter((item) => item.phase === "syncing").length,
    waiting: items.filter((item) => !item.needsAttention).length,
  };
}

/**
 * Gate for the "All changes saved" confirmation: coalesces bursts and prevents spam.
 *   - never while something is still queued (that would not be true yet),
 *   - never more often than SAVED_MIN_GAP_MS ...
 *   - ... unless the person has just been told about a problem that is now resolved (`recovered`).
 */
export function shouldShowSaved({ queued = 0, now = Date.now(), lastShownAt = 0, recovered = false, minGapMs = SAVED_MIN_GAP_MS } = {}) {
  if (queued > 0) return false;
  if (recovered) return true;
  return now - lastShownAt >= minGapMs;
}
