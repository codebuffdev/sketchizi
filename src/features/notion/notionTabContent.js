// What "Save to Notion" publishes for each non-Markdown tab type. Pure apart from the lazy picture renderers, so it
// runs in Node tests. Canvas-based tabs become one picture per part (the canvas, each page or each frame); a Thinking
// Board becomes its text outline. The result feeds the same dialog and backend snapshot as a Markdown tab.

import { getPages } from "../pages/pageModel.js";
import { getBoardFrames, getFrameLabel } from "../frames/frameModel.js";
import { readGraph } from "../system-design/sceneModel.js";
import { buildSystemDesignSvg } from "../system-design/exportSystemDesignImage.js";
import { toMarkdownOutline } from "../thinking/thinkingModel.js";
import { describeAiLab } from "../ai-lab/newAiLab.js";
import { describeLab } from "../network-lab/newLab.js";
import { renderTabSvg } from "../links/diagramPicture.js";

const liveElements = (tab) => (tab?.snapshot?.elements ?? []).filter((e) => e && !e.isDeleted);
const oneLine = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

/** `{ markdown, candidates }` for one tab. `mode` is the workspace tab mode (canvas, pages, frames, ...). */
export function buildTabNotionContent(tab, mode, { renderSvg = renderTabSvg } = {}) {
  if (mode === "thinking") {
    const board = tab?.thinkingBoard;
    const markdown = board ? toMarkdownOutline({ ...board, cards: board.cards || [], clusters: board.clusters || [] }) : "";
    return { markdown, candidates: [] };
  }

  if (mode === "network") {
    const { devices, cables } = describeLab(tab?.networkLab);
    const markdown = [
      ...devices.map((device) => `## ${oneLine(device.name)}\n\n${device.kind}\n\n\`\`\`\n${device.text}\n\`\`\``),
      ...(cables.length ? [`## Cables\n\n${cables.map((cable) => `- ${oneLine(cable.label)}`).join("\n")}`] : []),
    ].join("\n\n");
    return { markdown, candidates: [] };
  }

  if (mode === "ai-lab") {
    const markdown = describeAiLab(tab?.aiLab).map(({ title, text }) => `## ${oneLine(title)}\n\n${title.startsWith("My code") ? `\`\`\`js\n${text.replaceAll("```", "~~~")}\n\`\`\`` : title === "My notes" ? text : text.split("\n").map((line) => `- ${line}`).join("\n")}`).join("\n\n");
    return { markdown, candidates: [] };
  }

  const elements = liveElements(tab);
  if (!elements.length) return { markdown: "", candidates: [], notes: [] };
  const tabName = oneLine(tab?.name) || "Untitled canvas";
  const whole = () => [{ name: tabName, note: "The whole canvas", render: () => renderSvg(tab) }];

  let parts = [];
  if (mode === "pages") {
    parts = getPages(elements).map((page, i) => ({ name: oneLine(page.name) || `Page ${i + 1}`, note: "Page", render: () => renderSvg(tab, page.id) }));
  } else if (mode === "frames") {
    parts = getBoardFrames(elements).map((frame, i) => ({ name: oneLine(getFrameLabel(frame, i)), note: "Frame", render: () => renderSvg(tab, frame.id) }));
  } else if (mode === "system-design") {
    // System Design draws its cards as an overlay, so the plain canvas export would show bare boxes.
    const { nodes, edges } = readGraph(elements);
    if (nodes.length) parts = [{ name: tabName, note: "Architecture diagram", render: async () => buildSystemDesignSvg({ nodes, edges, background: "light" }) }];
  }
  if (!parts.length) parts = whole();

  const candidates = parts.map((part, order) => ({
    ...part, key: `embed-${order + 1}`, kind: "part", code: "", tabId: tab.id, tab, embedded: true, defaultSelected: true, order,
  }));
  const markdown = candidates
    .map((c) => `${candidates.length > 1 ? `## ${c.name}\n\n` : ""}\`\`\`sketchizi-canvas\n${c.key}\n\`\`\``)
    .join("\n\n");
  return { markdown, candidates, notes: canvasNotes(elements) };
}

/**
 * The canvas's written notes (text elements, sticky and shape labels) in reading order: top to bottom, then left to
 * right. Used by the "Page blocks" format, which publishes them as Notion text instead of a picture.
 */
export function canvasNotes(elements) {
  const seen = new Set();
  return (elements || [])
    .filter((e) => e && !e.isDeleted && e.type === "text" && oneLine(e.text || e.originalText))
    .map((e) => {
      const container = e.containerId ? elements.find((c) => c && c.id === e.containerId) : null;
      const anchor = container || e;
      return { text: String(e.text || e.originalText).trim(), x: Number(anchor.x) || 0, y: Number(anchor.y) || 0 };
    })
    .sort((a, b) => (Math.abs(a.y - b.y) > 24 ? a.y - b.y : a.x - b.x))
    .map((n) => n.text)
    .filter((text) => { const key = oneLine(text).toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; });
}

/** Notes as Notion-friendly Markdown: one bullet per note, multi-line notes kept as indented lines. */
export function notesToMarkdown(notes, heading = "") {
  if (!notes?.length) return "";
  const bullets = notes.map((text) => {
    const [first, ...rest] = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return [`- ${first}`, ...rest.map((l) => `  ${l}`)].join("\n");
  });
  return `${heading ? `## ${heading}\n\n` : ""}${bullets.join("\n")}`;
}
