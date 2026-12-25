// Model for the "Link to…" picker: groups search results as Tabs, "Inside <tab>" parts, and a Create row.

import { buildLinkAddress } from "./linkAddress.js";
import { listLinkTargets } from "./anchors.js";

const KIND_LABEL = { canvas: "Canvas", markdown: "Markdown", todo: "Todo", thinking: "Thinking board", frames: "Storyboard", network: "Network", "ai-lab": "AI Lab" };
export const tabKind = (tab) => {
  if (tab?.isTodoTab) return "todo";
  const t = tab?.type || tab?.mode;
  return KIND_LABEL[t] ? t : "canvas";
};
const matches = (haystack, needle) => !needle || String(haystack ?? "").toLowerCase().includes(needle);

/**
 * Returns `{ sections: [{ title, rows }], flat }`. Each row: `{ id, label, hint, action }` where action is
 * `{ type: "link", tabId, part|null }` or `{ type: "create", name }`. Parts with no anchor yet link as `{ kind: "block", line }`
 * so the caller can ensureAnchor() on pick.
 */
export function buildPickerResults(tabs, query, { limitPerTab = 6, canvasOnly = false } = {}) {
  const needle = String(query ?? "").trim().toLowerCase();
  const list = (Array.isArray(tabs) ? tabs : []).filter((t) => t?.id && (!canvasOnly || ["canvas", "frames"].includes(tabKind(t))));
  const sections = [];

  const tabRows = list.filter((t) => matches(t.name, needle)).map((t) => ({
    id: `tab:${t.id}`, label: t.name || "Untitled", hint: KIND_LABEL[tabKind(t)], action: { type: "link", tabId: t.id, part: null },
    address: buildLinkAddress(t.id),
  }));
  if (tabRows.length) sections.push({ title: "Tabs", rows: tabRows });

  for (const tab of list) {
    const rows = [];
    if (tab.type === "thinking" || tab.mode === "thinking") {
      for (const card of tab.thinkingBoard?.cards ?? []) {
        const label = card.title || String(card.body ?? "").slice(0, 60);
        if (!label || !needle || !(matches(card.title, needle) || matches(card.body, needle))) continue;
        rows.push({ id: `card:${tab.id}:${card.id}`, label, hint: "Card", action: { type: "link", tabId: tab.id, part: { kind: "card", id: card.id } } });
      }
    } else if (canvasOnly) {
      for (const el of (tab.snapshot?.elements ?? tab.elements ?? []).filter((e) => e && !e.isDeleted && e.type === "frame")) {
        const label = el.name || "Frame";
        if (!matches(label, needle) || !needle) continue;
        rows.push({ id: `frame:${tab.id}:${el.id}`, label, hint: "Frame", action: { type: "link", tabId: tab.id, part: { kind: "el", id: el.id } } });
      }
    } else if (tab.type === "markdown" || tab.mode === "markdown") {
      for (const target of listLinkTargets(tab.markdownDoc?.text ?? "")) {
        if (!needle || !matches(target.label, needle)) continue;
        rows.push({
          id: `block:${tab.id}:${target.line}`, label: (target.type === "heading" ? "¶ " : target.type === "code" ? "‹/› " : "") + target.label,
          hint: target.type === "heading" ? "Heading" : target.type === "code" ? "Code block" : "Paragraph",
          action: { type: "link", tabId: tab.id, part: { kind: "block", id: target.anchorId || "", line: target.line } },
        });
      }
    } else {
      const els = (tab.snapshot?.elements ?? tab.elements ?? []).filter((e) => e && !e.isDeleted);
      for (const el of els) {
        const label = el.text || el.customData?.label || "";
        if (!label || !matches(label, needle) || !needle) continue; // only named shapes, and only when searching
        rows.push({ id: `el:${tab.id}:${el.id}`, label, hint: el.type === "arrow" ? "Arrow" : el.type === "frame" ? "Frame" : "Shape", action: { type: "link", tabId: tab.id, part: { kind: "el", id: el.id } } });
      }
    }
    if (rows.length) sections.push({ title: `Inside ${tab.name || "Untitled"}`, rows: rows.slice(0, limitPerTab) });
  }

  if (canvasOnly && !needle) {
    // Embedding a diagram: with no canvas yet (or none that fits) you can still make one right here.
    sections.push({ title: "", rows: [{ id: "create", label: "+ New canvas", hint: "Create", action: { type: "create", name: "" } }] });
  } else if (needle && !list.some((t) => String(t.name ?? "").trim().toLowerCase() === needle)) {
    const label = canvasOnly ? `+ New canvas called “${String(query).trim()}”…` : `+ New tab called “${String(query).trim()}”…`;
    sections.push({ title: "", rows: [{ id: "create", label, hint: "Create", action: { type: "create", name: String(query).trim() } }] });
  }
  return { sections, flat: sections.flatMap((s) => s.rows) };
}
