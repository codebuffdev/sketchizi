// Workspace link index: source -> target, rebuilt from the tabs. No database table; it is derived data.
// Gives backlinks ("Linked from") and missing-link checks without opening every tab.

import { parseLinkAddress } from "./linkAddress.js";
import { listLinkTargets, readAnchors } from "./anchors.js";

const MD_LINK_RE = /\[([^\]]*)\]\((sketchizi:\/\/tab\/[^)\s]+)\)/g;
// A live diagram embed is a fenced block, not a [text](link), so it needs its own pattern to count as a reference.
const DIAGRAM_FENCE_RE = /```sketchizi-diagram[ \t]*\r?\n[ \t]*(sketchizi:\/\/tab\/[^\s`]+)/g;
const isMarkdown = (tab) => tab?.type === "markdown" || tab?.mode === "markdown";

const liveElements = (tab) => {
  const list = tab?.snapshot?.elements ?? tab?.elements;
  return Array.isArray(list) ? list.filter((e) => e && !e.isDeleted) : [];
};

/** Every outgoing link of one tab: `{ sourceTabId, sourceKind, sourceId, text, address }`. */
export function collectTabLinks(tab) {
  const links = [];
  if (!tab?.id) return links;
  if (isMarkdown(tab)) {
    const text = String(tab.markdownDoc?.text ?? "");
    for (const m of text.matchAll(MD_LINK_RE)) {
      links.push({ sourceTabId: tab.id, sourceKind: "markdown", sourceId: "", text: m[1], address: m[2] });
    }
    for (const m of text.matchAll(DIAGRAM_FENCE_RE)) {
      links.push({ sourceTabId: tab.id, sourceKind: "embed", sourceId: "", text: "Diagram embed", address: m[1] });
    }
  } else {
    for (const el of liveElements(tab)) {
      const list = el.customData?.links;
      if (!Array.isArray(list)) continue;
      for (const address of list) {
        if (typeof address === "string") links.push({ sourceTabId: tab.id, sourceKind: "el", sourceId: el.id, text: el.text || el.customData?.label || "", address });
      }
    }
  }
  return links.filter((l) => parseLinkAddress(l.address));
}

/** `{ links, byTarget }`: byTarget maps `tabId` or `tabId#kind=id` to the links that point there. */
export function buildLinkIndex(tabs) {
  const links = (Array.isArray(tabs) ? tabs : []).flatMap(collectTabLinks);
  const byTarget = new Map();
  for (const link of links) {
    const { tabId, part } = parseLinkAddress(link.address);
    const key = part ? `${tabId}#${part.kind}=${part.id}` : tabId;
    if (!byTarget.has(key)) byTarget.set(key, []);
    byTarget.get(key).push(link);
  }
  return { links, byTarget };
}

/** Links that point at a tab or a part of it. A tab's backlinks include links to its parts. */
export function backlinksFor(index, tabId, part = null) {
  if (part) return index.byTarget.get(`${tabId}#${part.kind}=${part.id}`) ?? [];
  return index.links.filter((l) => parseLinkAddress(l.address).tabId === tabId);
}

/** Ids of tabs that some document embeds or links to. Used to keep their archived copies from being evicted. */
export function referencedTabIds(tabs) {
  return new Set(buildLinkIndex(tabs).links.map((l) => parseLinkAddress(l.address).tabId));
}

/** "ok", "missing-tab" or "missing-part": a deleted target shows a missing link instead of failing silently. */
export function resolveStatus(tabs, address) {
  const parsed = parseLinkAddress(address);
  if (!parsed) return "invalid";
  const tab = (Array.isArray(tabs) ? tabs : []).find((t) => t?.id === parsed.tabId);
  if (!tab) return "missing-tab";
  const part = parsed.part;
  if (!part) return "ok";
  if (part.kind === "block") return readAnchors(tab.markdownDoc?.text ?? "").has(part.id) ? "ok" : "missing-part";
  if (part.kind === "el") return liveElements(tab).some((e) => e.id === part.id) ? "ok" : "missing-part";
  if (part.kind === "card") return (tab.thinkingBoard?.cards ?? []).some((c) => c.id === part.id) ? "ok" : "missing-part";
  return "ok"; // todo items are not linkable yet
}

/**
 * What to show for an address: `{ status, label, kind, tabName }`. Labels read like the picker rows: a tab name,
 * a heading's text, a shape's text, a card's title.
 */
export function describeAddress(tabs, address) {
  const parsed = parseLinkAddress(address);
  const status = resolveStatus(tabs, address);
  if (!parsed) return { status, label: "Invalid link", kind: "tab", tabName: "" };
  const tab = (Array.isArray(tabs) ? tabs : []).find((t) => t?.id === parsed.tabId);
  const tabName = tab?.name || "Untitled";
  const part = parsed.part;
  if (!part || !tab) return { status, label: tabName, kind: "tab", tabName };
  let label = "";
  if (part.kind === "block") {
    const target = listLinkTargets(tab.markdownDoc?.text ?? "").find((t) => t.anchorId === part.id);
    label = target ? (target.type === "heading" ? "¶ " : target.type === "code" ? "‹/› " : "") + target.label : "";
    if (part.lines) label = `${label || "Code"}:${part.lines.join("-")}`;
  } else if (part.kind === "el") {
    const el = liveElements(tab).find((e) => e.id === part.id);
    label = el ? (el.text || el.customData?.label || (el.type === "frame" ? el.name : "") || "Shape") : "";
  } else if (part.kind === "card") {
    label = (tab.thinkingBoard?.cards ?? []).find((c) => c.id === part.id)?.title || "";
  }
  return { status, label: label ? `${tabName} · ${label}` : tabName, kind: part.kind, tabName };
}
