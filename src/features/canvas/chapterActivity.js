// Persistent per-chapter activity history.
//
// Dual-layer storage: every chapter record ({ createdAt, updatedAt, history }) lives in localStorage under
// its chapter id and is merged with the Cloud Workspace record (by session id) on load and on every save.
// Session entries: { id, dateKey, startedAt, endedAt, durationMinutes, summary, elementDelta }.

export const SESSION_WINDOW_MS = 30 * 60 * 1000;
export const MAX_HISTORY = 50;
export const CREATED_ID = "created";
const UNEDITED_TOLERANCE_MS = 60 * 1000;
const KEY_PREFIX = "sketchizi.chapter-activity.v1:";

/* ------------------------------ formatting ------------------------------ */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function toDateKey(value) {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function formatShortDate(value, now = Date.now()) {
  const d = new Date(value);
  const base = `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  return d.getFullYear() === new Date(now).getFullYear() ? base : `${base}, ${d.getFullYear()}`;
}

export function formatFullDate(value) {
  const d = new Date(value);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function formatClock(value) {
  return new Date(value).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function formatTimestamp(value) {
  return `${formatFullDate(value)}, ${formatClock(value)}`;
}

export function formatRelative(value, now = Date.now()) {
  const diff = Math.max(0, now - new Date(value).getTime());
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days <= 7) return `${days}d ago`;
  return null; // older than 7 days: callers fall back to a calendar date
}

const valid = (value) => value != null && Number.isFinite(new Date(value).getTime());

/** True once any real edit session (not creation, not a view-only slice) has been recorded. */
export function hasRecordedEdit(history) {
  return Array.isArray(history) && history.some((e) => e && e.id !== CREATED_ID && e.summary !== "Viewed canvas");
}

export function isUnedited(createdAt, updatedAt, history) {
  if (hasRecordedEdit(history) && valid(updatedAt)) return false; // an edit is never "unedited", even within the first minute
  if (!valid(updatedAt)) return true;
  if (!valid(createdAt)) return false;
  return Math.abs(new Date(updatedAt).getTime() - new Date(createdAt).getTime()) <= UNEDITED_TOLERANCE_MS;
}

/** `Created just now` / `Created Oct 14` / `Edited 3m ago` / `Edited Nov 18` / `Edited Nov 18, 2025`. */
export function formatPillLabel(createdAt, updatedAt, now = Date.now(), history) {
  if (!valid(createdAt) && !valid(updatedAt)) return "Not edited yet";
  const unedited = isUnedited(createdAt, updatedAt, history);
  const stamp = unedited ? (valid(createdAt) ? createdAt : updatedAt) : updatedAt;
  const verb = unedited ? "Created" : "Edited";
  const relative = formatRelative(stamp, now);
  return `${verb} ${relative ?? formatShortDate(stamp, now)}`;
}

/**
 * Compact badge for narrow viewports (e.g. "6m", "2h", "3d", "now"). Falls back
 * to the short calendar date for anything older than a week. The full wording
 * stays in the pill's tooltip, aria-label and click popover.
 */
export function formatPillShortLabel(createdAt, updatedAt, now = Date.now(), history) {
  if (!valid(createdAt) && !valid(updatedAt)) return "\u2014";
  const unedited = isUnedited(createdAt, updatedAt, history);
  const stamp = unedited ? (valid(createdAt) ? createdAt : updatedAt) : updatedAt;
  const relative = formatRelative(stamp, now);
  if (relative === null) return formatShortDate(stamp, now);
  if (relative === "just now") return "now";
  return relative.replace(/ ago$/, "");
}

export function formatPillTooltip(createdAt, updatedAt, history) {
  const created = valid(createdAt) ? formatTimestamp(createdAt) : "Unknown";
  const edited = valid(updatedAt) && !isUnedited(createdAt, updatedAt, history) ? formatTimestamp(updatedAt) : "Not edited yet";
  return `Created: ${created} · Last edited: ${edited}`;
}

export function formatDuration(minutes) {
  const m = Math.max(0, Math.round(minutes));
  if (m < 1) return "<1 min";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} hr ${r} min` : `${h} hr`;
}

export function formatElementDelta(delta) {
  const n = Math.abs(delta);
  return `${delta > 0 ? "+" : "-"}${n} element${n === 1 ? "" : "s"}`;
}

export function summarizeSession(delta, renamed, viewedOnly = false) {
  const parts = [];
  if (delta > 0) parts.push(`Added ${delta} element${delta === 1 ? "" : "s"}`);
  else if (delta < 0) parts.push(`Removed ${-delta} element${delta === -1 ? "" : "s"}`);
  else if (!viewedOnly) parts.push("Edited elements");
  if (renamed) parts.push("Renamed chapter");
  if (!parts.length) return "Viewed canvas";
  return parts.join(" · ");
}

/* ------------------------------ history math ------------------------------ */

function cleanEntry(raw) {
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !raw.id || raw.id.length > 120) return null;
  if (!valid(raw.startedAt) || !valid(raw.endedAt)) return null;
  const startedAt = new Date(raw.startedAt).toISOString();
  let endedAt = new Date(raw.endedAt).toISOString();
  if (endedAt < startedAt) endedAt = startedAt;
  return {
    id: raw.id,
    dateKey: typeof raw.dateKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.dateKey) ? raw.dateKey : toDateKey(startedAt),
    startedAt,
    endedAt,
    durationMinutes: Math.max(0, Math.min(1440, Math.round(Number(raw.durationMinutes) || 0))),
    summary: typeof raw.summary === "string" ? raw.summary.slice(0, 200) : "",
    elementDelta: Math.max(-100000, Math.min(100000, Math.round(Number(raw.elementDelta) || 0))),
  };
}

/** Merge by session id (latest endedAt wins the fields, earliest start kept). Mirrors the backend. */
export function mergeHistory(a = [], b = []) {
  const byId = new Map();
  for (const raw of Array.isArray(a) ? a : []) { const e = cleanEntry(raw); if (e) byId.set(e.id, e); }
  for (const raw of Array.isArray(b) ? b : []) {
    const e = cleanEntry(raw);
    if (!e) continue;
    const current = byId.get(e.id);
    if (!current) { byId.set(e.id, e); continue; }
    if (e.id === CREATED_ID) continue;
    const winner = e.endedAt < current.endedAt ? current : e;
    byId.set(e.id, { ...winner, startedAt: e.startedAt < current.startedAt ? e.startedAt : current.startedAt });
  }
  const pinned = [...byId.values()].filter((e) => e.id === CREATED_ID);
  const rest = [...byId.values()].filter((e) => e.id !== CREATED_ID)
    .sort((x, y) => (x.startedAt < y.startedAt ? 1 : -1)).slice(0, MAX_HISTORY)
    .sort((x, y) => (x.startedAt < y.startedAt ? -1 : 1));
  return [...pinned, ...rest];
}

function minutesBetween(start, end) {
  return Math.max(1, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000));
}

/**
 * Records an edit (or an interactive viewing slice) into a history. Edits within SESSION_WINDOW_MS of the
 * latest session's end extend that session; otherwise a new session starts.
 */
export function applyActivity(history, { chapterId, now = Date.now(), delta = 0, renamed = false, viewedOnly = false, rand = Math.random }) {
  const list = mergeHistory(history, []);
  const nowIso = new Date(now).toISOString();
  const sessions = list.filter((e) => e.id !== CREATED_ID);
  const last = sessions[sessions.length - 1];
  if (last && now - new Date(last.endedAt).getTime() <= SESSION_WINDOW_MS && now >= new Date(last.startedAt).getTime()) {
    const wasViewOnly = last.summary === "Viewed canvas";
    const elementDelta = last.elementDelta + delta;
    const hadRename = last.summary.includes("Renamed chapter");
    const touched = !viewedOnly || !wasViewOnly;
    const next = {
      ...last,
      endedAt: nowIso,
      durationMinutes: minutesBetween(last.startedAt, nowIso),
      elementDelta,
      summary: viewedOnly && wasViewOnly ? last.summary
        : summarizeSession(elementDelta, renamed || hadRename, viewedOnly && !touched),
    };
    if (viewedOnly && !wasViewOnly) { next.summary = last.summary; next.elementDelta = last.elementDelta; }
    return mergeHistory(list.filter((e) => e.id !== last.id), [next]);
  }
  const entry = {
    id: `${chapterId}-${now.toString(36)}-${rand().toString(36).slice(2, 7)}`,
    dateKey: toDateKey(now),
    startedAt: nowIso,
    endedAt: nowIso,
    durationMinutes: 1,
    summary: summarizeSession(delta, renamed, viewedOnly),
    elementDelta: delta,
  };
  return mergeHistory(list, [entry]);
}

/** Timeline for display: newest first, creation entry synthesized for legacy chapters, grouped by date. */
export function buildTimeline(record, { title = "", now = Date.now() } = {}) {
  let history = mergeHistory(record?.history, []);
  if (!history.some((e) => e.id === CREATED_ID) && valid(record?.createdAt)) {
    const iso = new Date(record.createdAt).toISOString();
    history = [{ id: CREATED_ID, dateKey: toDateKey(iso), startedAt: iso, endedAt: iso, durationMinutes: 0,
      summary: `Created chapter "${title}"`, elementDelta: 0 }, ...history];
  }
  const sorted = [...history].sort((x, y) => {
    if (x.id === CREATED_ID) return 1; // creation always at the bottom
    if (y.id === CREATED_ID) return -1;
    return x.startedAt < y.startedAt ? 1 : -1;
  });
  const todayKey = toDateKey(now);
  const groups = [];
  for (const entry of sorted) {
    const key = toDateKey(entry.startedAt);
    let group = groups[groups.length - 1];
    if (!group || group.dateKey !== key) {
      group = { dateKey: key, label: key === todayKey ? `Today · ${formatFullDate(entry.startedAt)}` : formatFullDate(entry.startedAt), entries: [] };
      groups.push(group);
    }
    group.entries.push(entry);
  }
  return groups;
}

/* ------------------------------ scene observer ------------------------------ */

/**
 * Detects real element edits between onChange callbacks. Scene (re)loads, tab switches and
 * cloud restores are absorbed silently into the baseline during a short settle window.
 */
export function createSceneObserver({ settleMs = 1500 } = {}) {
  let chapterId = null;
  let baseline = null;
  let liveCount = 0;
  let settleUntil = 0;
  const snapshot = (elements) => {
    const map = new Map();
    let live = 0;
    for (const el of Array.isArray(elements) ? elements : []) {
      if (!el || typeof el.id !== "string") continue;
      map.set(el.id, `${el.version ?? 0}:${el.isDeleted ? 1 : 0}`);
      if (!el.isDeleted) live += 1;
    }
    return { map, live };
  };
  return {
    reset(now = Date.now()) { baseline = null; settleUntil = now + settleMs; },
    observe(id, elements, now = Date.now()) {
      const next = snapshot(elements);
      if (id !== chapterId || !baseline) {
        chapterId = id; baseline = next.map; liveCount = next.live; settleUntil = now + settleMs;
        return null;
      }
      if (now < settleUntil) { baseline = next.map; liveCount = next.live; return null; }
      let changed = next.map.size !== baseline.size;
      if (!changed) for (const [key, value] of next.map) if (baseline.get(key) !== value) { changed = true; break; }
      if (!changed) return null;
      const delta = next.live - liveCount;
      baseline = next.map; liveCount = next.live;
      return { delta };
    },
  };
}

/* ------------------------------ storage + store ------------------------------ */

const memory = new Map();
const listeners = new Set();
let version = 0;

const emptyRecord = () => ({ createdAt: null, updatedAt: null, history: [] });

function load(id) {
  if (memory.has(id)) return memory.get(id);
  let record = emptyRecord();
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY_PREFIX + id) || "null");
    if (parsed && typeof parsed === "object") {
      record = {
        createdAt: valid(parsed.createdAt) ? new Date(parsed.createdAt).toISOString() : null,
        updatedAt: valid(parsed.updatedAt) ? new Date(parsed.updatedAt).toISOString() : null,
        history: mergeHistory(parsed.history, []),
      };
    }
  } catch { /* Missing, corrupt or blocked storage: start empty. */ }
  memory.set(id, record);
  return record;
}

function commit(id, record) {
  memory.set(id, record);
  version += 1;
  try { window.localStorage.setItem(KEY_PREFIX + id, JSON.stringify(record)); } catch { /* Quota/private mode: memory + cloud still hold it. */ }
  listeners.forEach((listener) => listener());
}

export const chapterActivityStore = {
  subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  getVersion: () => version,
  get: (id) => (id ? load(id) : emptyRecord()),

  /** Sets createdAt once (never overwritten). */
  ensureCreated(id, createdAt) {
    if (!id || !valid(createdAt)) return;
    const record = load(id);
    if (record.createdAt) return;
    commit(id, { ...record, createdAt: new Date(createdAt).toISOString() });
  },

  /** A real modification: moves updatedAt and extends/starts today's session. */
  recordEdit(id, { delta = 0, renamed = false, now = Date.now() } = {}) {
    if (!id) return;
    const record = load(id);
    commit(id, {
      createdAt: record.createdAt,
      updatedAt: new Date(now).toISOString(),
      history: applyActivity(record.history, { chapterId: id, now, delta, renamed }),
    });
  },

  /** Interactive viewing >2 minutes. Never moves updatedAt. */
  recordViewing(id, now = Date.now()) {
    if (!id) return;
    const record = load(id);
    commit(id, { ...record, history: applyActivity(record.history, { chapterId: id, now, viewedOnly: true }) });
  },

  /** Merge a Cloud Workspace chapter payload. Server createdAt is authoritative; updatedAt only moves forward. */
  mergeServer(id, server) {
    if (!id || !server || typeof server !== "object") return;
    const record = load(id);
    // The client saves activity inside the document (document.activityHistory / document.activityUpdatedAt); the backend
    // stores the document verbatim and does not lift them, so fall back to the nested copy when no top-level one exists.
    const nested = server.document && typeof server.document === "object" ? server.document : null;
    const serverActivityUpdated = server.activityUpdatedAt ?? nested?.activityUpdatedAt;
    const serverUpdated = valid(server.updatedAt) ? new Date(server.updatedAt).toISOString() : (valid(serverActivityUpdated) ? new Date(serverActivityUpdated).toISOString() : null);
    const updatedAt = [record.updatedAt, serverUpdated].filter(Boolean).sort().pop() || null;
    const createdAt = valid(server.createdAt) ? new Date(server.createdAt).toISOString() : record.createdAt;
    const serverHistory = Array.isArray(server.activityHistory) ? server.activityHistory : nested?.activityHistory;
    const history = mergeHistory(record.history, serverHistory);
    if (createdAt === record.createdAt && updatedAt === record.updatedAt && history.length === record.history.length
      && JSON.stringify(history) === JSON.stringify(record.history)) return;
    commit(id, { createdAt, updatedAt, history });
  },

  /** Local chapter promoted to the cloud: carry its history to the new id. */
  adopt(fromId, toId) {
    if (!fromId || !toId || fromId === toId) return;
    const from = load(fromId);
    const to = load(toId);
    commit(toId, {
      createdAt: [from.createdAt, to.createdAt].filter(Boolean).sort()[0] || null,
      updatedAt: [from.updatedAt, to.updatedAt].filter(Boolean).sort().pop() || null,
      history: mergeHistory(from.history, to.history),
    });
  },

  /** A brand-new chapter reusing an id (e.g. the default "canvas-1") must not inherit a stale record. */
  reset(id, createdAt = Date.now()) {
    if (!id) return;
    commit(id, { createdAt: new Date(createdAt).toISOString(), updatedAt: null, history: [] });
  },

  historyForSave: (id) => (id ? load(id).history : []),
  updatedAtForSave: (id) => (id ? load(id).updatedAt : null),
  forget(id) { memory.delete(id); try { window.localStorage.removeItem(KEY_PREFIX + id); } catch { /* ignore */ } version += 1; listeners.forEach((l) => l()); },
};

/** Legacy local chapters only know a start/created date; use it as an approximate createdAt. */
export function legacyCreatedAt(createdDate) {
  if (typeof createdDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(createdDate)) return null;
  const [y, m, d] = createdDate.split("-").map(Number);
  return new Date(y, m - 1, d, 12).toISOString();
}
