// Live Notion documents ("Open from Notion"): a Markdown tab that reads from and writes to one Notion page.
//
// The tab keeps `tab.notionLive`:
//   { schema, pageId, url, base: { title, segments, revision, lastEditedTime }, syncedText, autoSync, lastSyncedAt }
// `base` is the page as it was at the last sync (one segment per Notion block, with its block id and fingerprint).
// The backend merges three ways: base -> the editor's text (local edits) and base -> Notion now (remote edits), then
// writes only the blocks that changed. `syncedText` is the editor text that matches `base`; the document has unsaved
// changes when the text differs from it. Pure functions only: the React side lives in NotionLiveBar.jsx.

export const NOTION_LIVE_SCHEMA = 1;
export const AUTO_SAVE_DELAY_MS = 2500;
export const POLL_INTERVAL_MS = 15000;

export function isNotionLiveTab(tab) {
  return Boolean(tab && tab.notionLive && typeof tab.notionLive.pageId === "string" && tab.notionLive.pageId);
}

const normalizeId = (id) => String(id || "").replace(/-/g, "").toLowerCase();

/** The open tab already linked to this page, if any (a page opens once; opening it again switches to it). */
export function findLiveTab(tabs, pageId) {
  const key = normalizeId(pageId);
  return (Array.isArray(tabs) ? tabs : []).find((tab) => isNotionLiveTab(tab) && normalizeId(tab.notionLive.pageId) === key) || null;
}

/** The tab state for a page that was just opened (the reply of GET /api/notion/live/page). */
export function createNotionLive(opened, now = new Date().toISOString()) {
  return {
    schema: NOTION_LIVE_SCHEMA,
    pageId: opened.pageId,
    url: opened.url || "",
    base: opened.base,
    syncedText: opened.markdown ?? "",
    autoSync: true,
    lastSyncedAt: now,
  };
}

const comparable = (text) => String(text ?? "").replace(/\r\n?/g, "\n").replace(/\s+$/, "");

export function hasUnsavedChanges(live, text, title) {
  if (!live) return false;
  if (live.syncedText === null || live.syncedText === undefined) return true;
  if (comparable(text) !== comparable(live.syncedText)) return true;
  return typeof title === "string" && title.trim() !== "" && title.trim() !== (live.base?.title || "").trim();
}

export function buildSyncBody(live, { text, title, write, onConflict = "fail" }) {
  return {
    pageId: live.pageId,
    base: { title: live.base?.title ?? null, segments: Array.isArray(live.base?.segments) ? live.base.segments : [] },
    title: typeof title === "string" ? title : null,
    markdown: text ?? "",
    write: Boolean(write),
    onConflict,
  };
}

/* ------------------------------------------------------------------ rebasing typing that happened during a sync */

const chunks = (text) => comparable(text).split(/\n{2,}/).filter((chunk) => chunk.length > 0);

/** Hunks that turn `a` into `b`: [{ from, to, insert: [...] }], chunk indices into `a` (LCS over chunks). */
function diffChunks(a, b) {
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const hunks = [];
  let i = 0;
  let j = 0;
  let open = null;
  const close = () => { if (open) { hunks.push(open); open = null; } };
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { close(); i += 1; j += 1; continue; }
    if (!open) open = { from: i, to: i, insert: [] };
    if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) { open.insert.push(b[j]); j += 1; }
    else { i += 1; open.to = i; }
  }
  close();
  return hunks;
}

/**
 * Re-applies the edits made between `sent` and `current` (typing during a sync) on top of `result` (the page the
 * sync returned). Works on blank-line separated chunks; each edit needs its surrounding chunks in `result`.
 * Returns the merged text, or null when an edit cannot be placed safely.
 */
export function rebaseText(sent, current, result) {
  if (comparable(current) === comparable(sent)) return result;
  const a = chunks(sent);
  const b = chunks(current);
  if (a.length * b.length > 4_000_000) return null;
  const out = chunks(result);
  let cursor = 0;
  for (const hunk of diffChunks(a, b)) {
    const removed = a.slice(hunk.from, hunk.to);
    let at = -1;
    if (removed.length) {
      for (let k = cursor; k + removed.length <= out.length && at < 0; k += 1) {
        if (removed.every((chunk, x) => out[k + x] === chunk)) at = k;
      }
    } else if (hunk.from > 0) {
      const before = a[hunk.from - 1];
      for (let k = Math.max(0, cursor - 1); k < out.length && at < 0; k += 1) if (out[k] === before) at = k + 1;
    } else {
      at = 0;
    }
    if (at < 0) return null;
    out.splice(at, removed.length, ...hunk.insert);
    cursor = at + hunk.insert.length;
  }
  return out.join("\n\n");
}

/* ------------------------------------------------------------------ content that stays in Sketchizi */

const LOCAL_FENCE = /^ {0,3}(`{3,}|~{3,})\s*(sketchizi-canvas|sketchizi-diagram)\b/;
const DATA_IMAGE = /data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/=]+)/gi;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Same rule as the backend (NotionLiveMarkdown.isLocalOnly): diagram embeds and pictures too large to upload. */
export function isLocalOnlyChunk(chunk) {
  if (LOCAL_FENCE.test(String(chunk).split("\n", 1)[0])) return true;
  for (const match of String(chunk).matchAll(DATA_IMAGE)) {
    const body = match[1];
    const bytes = Math.floor(body.length / 4) * 3 - (body.endsWith("==") ? 2 : body.endsWith("=") ? 1 : 0);
    if (bytes > MAX_UPLOAD_BYTES) return true;
  }
  return false;
}

/** The text without local-only chunks: what Notion's copy of it looks like. */
export function stripLocalOnly(text) {
  const all = chunks(text);
  const kept = all.filter((chunk) => !isLocalOnlyChunk(chunk));
  return kept.length === all.length ? text : kept.join("\n\n");
}

/* ------------------------------------------------------------------ empty lines, which Notion does not store */

const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/** The text as chunks, each with the newlines in front of it and whether those are inside a code block. */
function spacedChunks(text) {
  const source = String(text ?? "").replace(/\r\n?/g, "\n");
  const body = source.replace(/\s+$/, "");
  const list = [];
  let fence = "";
  let gap = 0;
  for (const part of body.split(/(\n{2,}|^\n+)/)) {
    if (/^\n*$/.test(part)) { gap += part.length; continue; }
    list.push({ text: part, gap, code: Boolean(fence) });
    gap = 0;
    for (const line of part.split("\n")) {
      const mark = line.match(FENCE)?.[1];
      if (!mark) continue;
      if (!fence) fence = mark;
      else if (mark[0] === fence[0] && mark.length >= fence.length && !line.trim().slice(mark.length)) fence = "";
    }
  }
  return { list, tail: source.slice(body.length) };
}

/**
 * Notion's page comes back with one blank line between blocks. This puts back the empty lines the editor has
 * around the blocks that are still there. Code blocks keep the lines Notion returned.
 */
export function keepEmptyLines(editorText, resultText) {
  const editor = spacedChunks(editorText);
  const result = spacedChunks(resultText);
  const a = editor.list;
  const b = result.list;
  if (!b.length || a.length * b.length > 4_000_000) return resultText;
  if (!editor.tail.includes("\n\n") && a.every((chunk, i) => chunk.gap <= (i ? 2 : 0))) return resultText;
  const from = new Array(b.length).fill(-1); // which editor chunk each result chunk is
  let i = 0;
  let j = 0;
  const pair = (count) => { for (let k = 0; k < count; k += 1) from[j + k] = i + k; };
  for (const hunk of diffChunks(a.map((chunk) => chunk.text), b.map((chunk) => chunk.text))) {
    pair(hunk.from - i);
    j += hunk.from - i + hunk.insert.length;
    i = hunk.to;
  }
  pair(a.length - i);
  const kept = new Set(from);
  return b.map((chunk, k) => {
    let gap = chunk.gap;
    if (!chunk.code) {
      const own = from[k];
      const before = k ? from[k - 1] : -1;
      if (own >= 0) { if ((own === 0) === (k === 0)) gap = Math.max(gap, a[own].gap); } // the empty lines above it
      else if (before >= 0 && before + 1 < a.length && !kept.has(before + 1)) gap = Math.max(gap, a[before + 1].gap); // the block below was reworded
    }
    return "\n".repeat(gap) + chunk.text;
  }).join("") + (editor.tail.length > result.tail.length ? editor.tail : result.tail);
}

/** Text to show after a sync: Notion's page, with typing done meanwhile and local-only content put back. */
export function textAfterSync({ sentText, editorText, resultText }) {
  const sentInNotion = stripLocalOnly(sentText);
  if (editorText === sentText && sentInNotion === sentText) return { text: keepEmptyLines(editorText, resultText), exact: true };
  const merged = rebaseText(sentInNotion, editorText, resultText);
  return merged === null ? { text: null, exact: false } : { text: keepEmptyLines(editorText, merged), exact: editorText === sentText };
}

/* ------------------------------------------------------------------ status text */

export function describeConflicts(conflicts) {
  const list = Array.isArray(conflicts) ? conflicts : [];
  const blocks = list.filter((c) => c.kind !== "title").length;
  const title = list.some((c) => c.kind === "title");
  const parts = [];
  if (blocks) parts.push(`${blocks} ${blocks === 1 ? "block was" : "blocks were"} changed in Notion and here`);
  if (title) parts.push("the title was renamed in both places");
  return parts.length ? `${parts.join(", and ")}.` : "This page changed in Notion and here.";
}

export function relativeTime(iso, now = Date.now()) {
  const at = Date.parse(iso || "");
  if (!Number.isFinite(at)) return "";
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 10) return "just now";
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(at).toLocaleDateString();
}
