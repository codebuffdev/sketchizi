// Building the immutable "Write in Notion" snapshot from a Markdown tab. Pure (no DOM, no React) so it runs in Node tests.
//
// What the backend receives:
//   - the Markdown, where every `sketchizi-diagram` embed fence is replaced by a `sketchizi-canvas` fence naming a canvas
//     of the snapshot, every embedded picture (data: URL) is replaced by `sketchizi-asset:<id>` (uploaded) or
//     `sketchizi-omitted:<bytes>` (over the size limit, left out by the user), and `sketchizi://tab/...` links point at
//     the editable document in the app;
//   - the canvas list (names, original order, selection, exported image ids and links back to the editable document).
// The backend converts that to Notion blocks; nothing here talks to Notion.

import { parseMarkdownBlocks } from "../markdown/markdownDocModel.js";
import { parseEmbedCaption, parseEmbedCode, STATIC_ADDRESS } from "../links/embedPayload.js";
import { parseLinkAddress } from "../links/linkAddress.js";
import { DIAGRAM_LANG, collectDiagramCodes } from "../links/diagramExport.js";

export const DEFAULT_IMAGE_LIMIT_BYTES = 5 * 1024 * 1024; // the backend's NOTION_IMAGE_WARNING_LIMIT_BYTES is authoritative
export const CANVAS_FENCE = "sketchizi-canvas";

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/;
const DATA_IMAGE_RE = /!\[([^\]]*)\]\(\s*<?(data:image\/(png|jpe?g|gif|webp|avif);base64,[A-Za-z0-9+/=\s]+?)>?(?:\s+"[^"]*")?\s*\)/gi;
const SKETCHIZI_LINK_RE = /\]\(\s*<?sketchizi:\/\/tab\/([A-Za-z0-9_-]+)(#[^)\s>]*)?>?\s*\)/g;
const NOTION_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

const cleanOrigin = (origin) => String(origin || "").replace(/\/+$/, "");

/** True when the tab is a Saved Files document of Sketchizi's own cloud (not a custom Postgres). */
function cloudDiagramIdOf(tab, storageMode) {
  const session = tab?.snapshot?.cloudSession;
  if (storageMode !== "cloud" || tab?.snapshot?.cloudDetached === true) return "";
  return session?.active && typeof session.diagramId === "string" && /^[0-9a-f-]{36}$/i.test(session.diagramId) ? session.diagramId : "";
}

/**
 * The document's publishing identity and its "open in Sketchizi" link.
 * Saved Files documents use their diagram id (stable on every device, new for a duplicate); other documents use
 * their tab id (stable in this browser, new for a copy). Either way a duplicate never inherits Notion mappings.
 */
export function documentIdentity(tab, { storageMode = "local", origin = "" } = {}) {
  const cloudId = cloudDiagramIdOf(tab, storageMode);
  const base = cleanOrigin(origin);
  if (cloudId) {
    const projectId = tab?.snapshot?.cloudSession?.projectId;
    const project = typeof projectId === "string" && /^[0-9a-f-]{36}$/i.test(projectId) ? `&cloudProjectId=${projectId}` : "";
    return { documentId: `cloud:${cloudId}`, editUrl: `${base}/?cloudDiagramId=${cloudId}${project}`, cloud: true };
  }
  const tabId = String(tab?.id || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 200);
  return { documentId: tabId ? `local:${tabId}` : "", editUrl: tabId ? `${base}/?sketchiziTab=${tabId}` : `${base}/`, cloud: false };
}

/** Link to the editable canvas: its cloud document, or the tab in this browser. */
export function canvasEditUrl(tab, { storageMode = "local", origin = "" } = {}) {
  return documentIdentity(tab, { storageMode, origin }).editUrl;
}

const isCanvasTab = (tab, getMode) => {
  const mode = getMode ? getMode(tab) : tab?.type || tab?.mode || "canvas";
  return mode !== "markdown" && mode !== "thinking" && mode !== "network" && mode !== "ai-lab";
};

/**
 * Canvases the user can choose from, in their original order: first the diagrams embedded in the page (document order),
 * then the workspace's other canvas tabs (tab order). Embedded diagrams start selected; other canvases start unselected.
 */
export function collectCanvasCandidates(markdown, tabs = [], { markdownTabId = "", getMode = null } = {}) {
  const candidates = [];
  const embeddedTabs = new Set();
  const codes = collectDiagramCodes(parseMarkdownBlocks(String(markdown ?? "")));
  codes.forEach((code, index) => {
    const { address, snapshot } = parseEmbedCode(code);
    const parsed = address === STATIC_ADDRESS ? null : parseLinkAddress(address);
    const tab = parsed ? tabs.find((t) => t.id === parsed.tabId) : null;
    if (parsed?.tabId && !parsed.part) embeddedTabs.add(parsed.tabId);
    candidates.push({
      key: `embed-${index + 1}`,
      kind: "embed",
      code,
      tabId: parsed?.tabId || "",
      tab: tab || null,
      // A caption the user typed under the embed names the picture in Notion (it becomes the image caption there).
      name: parseEmbedCaption(code).trim() || String(tab?.name || snapshot?.name || "").trim() || `Diagram ${index + 1}`,
      embedded: true,
      defaultSelected: true,
    });
  });
  for (const tab of tabs) {
    if (!tab || tab.id === markdownTabId || embeddedTabs.has(tab.id) || !isCanvasTab(tab, getMode)) continue;
    const elements = tab.snapshot?.elements;
    if (!Array.isArray(elements) || !elements.some((e) => e && !e.isDeleted)) continue;
    candidates.push({
      key: `tab-${String(tab.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 180)}`,
      kind: "tab",
      code: "",
      tabId: tab.id,
      tab,
      name: String(tab.name || "").trim() || "Untitled canvas",
      embedded: false,
      defaultSelected: false,
    });
  }
  return candidates.map((c, order) => ({ ...c, order }));
}

/** Distinct embedded pictures (data: URLs) in the page, with their decoded size. */
export function extractDataImages(markdown) {
  const seen = new Map();
  for (const m of String(markdown ?? "").matchAll(DATA_IMAGE_RE)) {
    const uri = m[2].replace(/\s+/g, "");
    if (seen.has(uri)) continue;
    const mime = `image/${m[3].toLowerCase() === "jpg" ? "jpeg" : m[3].toLowerCase()}`;
    seen.set(uri, { uri, alt: m[1] || "", mime, bytes: base64Bytes(uri), publishable: NOTION_IMAGE_TYPES.has(mime) });
  }
  return [...seen.values()];
}

function base64Bytes(uri) {
  const b64 = uri.slice(uri.indexOf(",") + 1);
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

/** Decodes a base64 data: URL into bytes (atob is available in browsers and Node 18+). */
export function dataUriToBytes(uri) {
  const b64 = String(uri).slice(String(uri).indexOf(",") + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Rewrites the page for the snapshot.
 * @param {string} markdown
 * @param {{ canvasKeyForCode?: Map<string,string>, imageSrcForUri?: Map<string,string>, linkForTab?: (tabId: string) => string }} options
 */
export function buildSnapshotMarkdown(markdown, { canvasKeyForCode = new Map(), imageSrcForUri = new Map(), linkForTab = null } = {}) {
  const lines = String(markdown ?? "").replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const fence = lines[i].match(FENCE_RE);
    if (!fence) { out.push(lines[i]); continue; }
    const marker = fence[1];
    const close = new RegExp(`^ {0,3}${marker[0] === "`" ? "`" : "~"}{${marker.length},}\\s*$`);
    let j = i + 1;
    const body = [];
    while (j < lines.length && !close.test(lines[j])) { body.push(lines[j]); j += 1; }
    const lang = (fence[2] || "").toLowerCase();
    if (lang === DIAGRAM_LANG) {
      const key = canvasKeyForCode.get(body.join("\n"));
      out.push("```" + CANVAS_FENCE, key || "missing", "```");
    } else {
      out.push(...lines.slice(i, Math.min(j + 1, lines.length)));
    }
    i = j;
  }
  let text = out.join("\n");
  text = text.replace(DATA_IMAGE_RE, (whole, alt, uri) => {
    const src = imageSrcForUri.get(uri.replace(/\s+/g, ""));
    return src ? `![${alt}](${src})` : whole;
  });
  if (linkForTab) {
    text = text.replace(SKETCHIZI_LINK_RE, (whole, tabId) => {
      const url = linkForTab(tabId);
      return url ? `](${url})` : whole;
    });
  }
  return text;
}

/** Splits images into publishable and oversized ones for the warning step. */
export function sizeReport(items, limitBytes = DEFAULT_IMAGE_LIMIT_BYTES) {
  const oversized = items.filter((i) => i.bytes > limitBytes);
  const ok = items.filter((i) => i.bytes <= limitBytes);
  return { oversized, ok, totalBytes: ok.reduce((n, i) => n + i.bytes, 0), allBytes: items.reduce((n, i) => n + i.bytes, 0) };
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} bytes`;
  const kb = n / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

export const utf8Bytes = (text) => new TextEncoder().encode(String(text ?? "")).length;

/** A short random id for idempotent publish requests (one per "Publish" click, reused on retries of that click). */
export function newIdempotencyKey() {
  const random = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `pub-${random}`;
}

export function safeFilename(name, ext = "png") {
  const base = String(name || "").normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "sketchizi-image";
  return `${base}.${ext}`;
}
