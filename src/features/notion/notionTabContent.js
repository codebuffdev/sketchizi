// What "Save to Notion" publishes for each non-Markdown tab type. Pure apart from the lazy picture renderers, so it
// runs in Node tests. Canvas-based tabs become one picture per part (the canvas, each page or each frame); a Thinking
// Board becomes its text outline. The result feeds the same dialog and backend snapshot as a Markdown tab.

import { getPages } from "../pages/pageModel.js";
import { getBoardFrames, getFrameLabel } from "../frames/frameModel.js";
import { readGraph } from "../system-design/sceneModel.js";
import { buildSystemDesignSvg } from "../system-design/exportSystemDesignImage.js";
import { toMarkdownOutline } from "../thinking/thinkingModel.js";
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

  const elements = liveElements(tab);
  if (!elements.length) return { markdown: "", candidates: [] };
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
  return { markdown, candidates };
}
