// One address for everything: a tab, or a part inside a tab. Links, embeds, backlinks and previews all use it.
//
//   sketchizi://tab/<tabId>                      a tab
//   sketchizi://tab/<tabId>#block=<anchorId>     a markdown heading / paragraph / code block
//   sketchizi://tab/<tabId>#block=<id>&lines=12-30   a line range inside a code block
//   sketchizi://tab/<tabId>#el=<elementId>       a canvas shape, arrow or frame
//   sketchizi://tab/<tabId>#item=<id>            a todo item
//   sketchizi://tab/<tabId>#card=<id>            a thinking-board card
//
// Pure (no DOM, no React) so it runs in Node tests.

export const LINK_SCHEME = "sketchizi:";
export const PART_KINDS = Object.freeze(["block", "el", "item", "card"]);

const ID_RE = /^[A-Za-z0-9_-]+$/;
const LINES_RE = /^(\d+)(?:-(\d+))?$/;

const cleanId = (value) => (typeof value === "string" && ID_RE.test(value) ? value : "");

/** Builds an address. `part` is `{ kind, id, lines?: [start, end] }`. Returns "" when the input is not addressable. */
export function buildLinkAddress(tabId, part = null) {
  const tab = cleanId(tabId);
  if (!tab) return "";
  const base = `sketchizi://tab/${tab}`;
  if (!part) return base;
  const id = cleanId(part.id);
  if (!PART_KINDS.includes(part.kind) || !id) return base;
  let fragment = `${part.kind}=${id}`;
  if (part.kind === "block" && Array.isArray(part.lines)) {
    const [start, end] = part.lines.map((n) => Math.trunc(Number(n)));
    if (start >= 1 && Number.isFinite(start)) {
      fragment += `&lines=${Number.isFinite(end) && end > start ? `${start}-${end}` : start}`;
    }
  }
  return `${base}#${fragment}`;
}

/** Parses an address, or returns null when it is not a Sketchizi link. `{ tabId, part: { kind, id, lines? } | null }`. */
export function parseLinkAddress(href) {
  if (typeof href !== "string") return null;
  const match = href.trim().match(/^sketchizi:\/\/tab\/([A-Za-z0-9_-]+)(?:#(.*))?$/);
  if (!match) return null;
  const tabId = match[1];
  if (!match[2]) return { tabId, part: null };
  const params = new Map(match[2].split("&").map((pair) => {
    const at = pair.indexOf("=");
    return at < 0 ? [pair, ""] : [pair.slice(0, at), pair.slice(at + 1)];
  }));
  const kind = PART_KINDS.find((k) => params.has(k));
  const id = kind ? cleanId(params.get(kind)) : "";
  if (!kind || !id) return { tabId, part: null };
  const part = { kind, id };
  const lines = kind === "block" ? params.get("lines")?.match(LINES_RE) : null;
  if (lines) {
    const start = Number(lines[1]);
    const end = lines[2] ? Number(lines[2]) : start;
    if (start >= 1 && end >= start) part.lines = [start, end];
  }
  return { tabId, part };
}

export const isSketchiziLink = (href) => parseLinkAddress(href) !== null;

/** Two addresses point at the same place when their tab, kind, id and line range match. */
export function sameAddress(a, b) {
  const x = parseLinkAddress(a);
  const y = parseLinkAddress(b);
  if (!x || !y || x.tabId !== y.tabId) return false;
  if (!x.part || !y.part) return !x.part && !y.part;
  return x.part.kind === y.part.kind && x.part.id === y.part.id
    && (x.part.lines?.join("-") || "") === (y.part.lines?.join("-") || "");
}

/** Markdown for a link: `[text](sketchizi://...)`. Brackets in the text are escaped so the link stays valid. */
export function toMarkdownLink(text, address) {
  const label = String(text ?? "").replace(/[\[\]\\]/g, "\\$&").replace(/\s+/g, " ").trim() || "link";
  return `[${label}](${address})`;
}
