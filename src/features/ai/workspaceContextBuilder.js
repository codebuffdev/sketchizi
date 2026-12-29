import { buildDiagramContext, createContextSnapshot, splitText } from "./diagramContextBuilder.js";
import { WIREFRAME_QUESTION } from "./aiTasks.js";
import { PRIORITIES, STATUS_LABELS, formatDue } from "../tasks/taskModel.js";

/**
 * What AI Ask reads on each kind of tab. Markdown, Thinking Board and Todo tabs are not drawings, so their content is
 * sent in the same `elements` list the AI service already accepts: one text record per block / card / task, with
 * connectors for the links between them. The first record says what the list is.
 */

/** `starters`: what can be asked with one click: [name, what comes of it, question]. "draw" waits for a description first. */
const EXPLAIN = ["Explain this diagram", "A short walk through each step", "Explain this diagram, step by step."];
const MISSING = ["What is missing?", "Gaps, dead ends and unclear names", "What is missing in this diagram? Look for gaps, dead ends and unclear names."];
const canvasUi = {
  noun: "canvas",
  starters: [["Draw this for me", "Describe it, and it becomes a diagram", "draw"], EXPLAIN, MISSING, ["Turn a wireframe into code", "Select the wireframe first", WIREFRAME_QUESTION]],
};
const plain = (...questions) => questions.map((question) => [question.replace(/\.$/, ""), "", question]);

export const AI_SURFACES = Object.freeze({
  canvas: canvasUi,
  "system-design": { noun: "system design", starters: [["Explain this design", "The way of a request, step by step", "Explain this system design. Follow a request through it, step by step."], ["What is missing?", "Parts most designs like this have", "What important components might be missing?"], ["Where are the risks?", "What breaks or slows down first", "What architectural risks do you see?"], ["Sum it up", "A few lines for someone new", "Summarize this system design."]] },
  frames: { noun: "storyboard", starters: plain("Summarize this storyboard.", "Explain the story frame by frame.", "Which step is unclear or missing?", "Suggest a better order for the frames.") },
  markdown: { noun: "document", starters: plain("Summarize this document.", "What are the key points?", "What is unclear or missing?", "Suggest a better structure.") },
  thinking: { noun: "board", starters: plain("Summarize this board.", "Which questions are still open?", "Which ideas contradict each other?", "What should I explore next?") },
  network: { noun: "network", starters: plain("Explain this network.", "Why can two machines not reach each other?", "What is set up wrong or missing?", "How could the addresses be planned better?") },
  todo: { noun: "tasks", starters: plain("Summarize my tasks.", "What should I do first?", "Which tasks are blocked, and by what?", "Break the biggest task into steps.") },
});

export const aiSurface = (mode) => AI_SURFACES[mode] || AI_SURFACES.canvas;

const about = (label) => ({ id: "about-this-content", type: "text", label });
const lines = (...parts) => parts.filter(Boolean).join("\n");

function textRecords(id, type, text, extra = {}) {
  return splitText(text).map((label, index) => (index === 0
    ? { id, type, label, ...extra }
    : { id: `${id}~${index + 1}`, type: "text", label, containerElementId: id }));
}

function connector(id, from, to, label) {
  return {
    id, type: "arrow", label,
    connector: { sourceElementId: from, targetElementId: to, relationshipExplicit: true, startArrowhead: "", endArrowhead: "arrow", label },
  };
}

export function markdownElements(text, title = "") {
  const body = String(text || "").trim();
  if (!body) return [];
  const parts = splitText(body);
  return [
    about(`This is a Markdown text document${title ? ` named "${title}"` : ""}, not a diagram. Its ${parts.length} part(s) follow in reading order.`),
    ...parts.map((label, index) => ({ id: `document-part-${index + 1}`, type: "text", label })),
  ];
}

export function thinkingElements(board) {
  if (!board) return [];
  const clusters = board.clusters || [];
  const clusterIds = new Set(clusters.map((cluster) => cluster.id));
  const records = [
    ...clusters.map((cluster) => ({ id: `cluster:${cluster.id}`, type: "frame", label: `Cluster: ${cluster.title || "Untitled"}` })),
    ...(board.cards || []).filter((card) => !(card.hint && !card.title && !card.body)).flatMap((card) => textRecords(`card:${card.id}`, "text", lines(
      `${card.type || "note"}: ${card.title || "Untitled"}`,
      card.body,
      card.tags?.length ? `Tags: ${card.tags.join(", ")}` : "",
    ), clusterIds.has(card.clusterId) ? { frameId: `cluster:${card.clusterId}` } : {})),
    ...(board.edges || []).map((edge) => connector(`link:${edge.id}`, `card:${edge.sourceId}`, `card:${edge.targetId}`, edge.label || "")),
    ...(board.texts || []).filter((item) => item.text?.trim()).flatMap((item) => textRecords(`text:${item.id}`, "text", item.text)),
    ...(board.scratchpad || []).filter((item) => item.text?.trim()).map((item) => ({ id: `scratch:${item.id}`, type: "text", label: `Scratchpad: ${item.text}` })),
    ...(board.mindMaps || []).flatMap((map, index) => mindMapRecords(map, index)),
  ];
  if (!records.length) return [];
  return [about(`This is a brainstorming board${board.title ? ` named "${board.title}"` : ""}: cards (notes, questions, insights, hypotheses), clusters, links between cards, and mind maps.`), ...records];
}

function mindMapRecords(map, index) {
  const nodes = map?.nodes || [];
  const childrenByParent = new Map();
  for (const node of nodes) {
    const list = childrenByParent.get(node.parentId ?? null) || [];
    list.push(node);
    childrenByParent.set(node.parentId ?? null, list);
  }
  const outline = [];
  const seen = new Set();
  const walk = (parent, depth) => {
    for (const node of childrenByParent.get(parent) || []) {
      if (seen.has(node.id)) continue;
      seen.add(node.id);
      outline.push(`${"  ".repeat(depth)}- ${node.text || "Untitled"}`);
      walk(node.id, depth + 1);
    }
  };
  walk(null, 0);
  return outline.length ? textRecords(`mindmap:${index + 1}`, "text", `Mind map ${index + 1}:\n${outline.join("\n")}`) : [];
}

/** `network` comes from `describeLab`: each machine with its settings, and the cables. */
export function networkElements(network) {
  if (!network?.devices?.length) return [];
  return [
    about("This is a computer network made of machines and cables. The settings of routers and switches are in Cisco IOS form. Lines beginning with Problem were found by the app."),
    ...network.devices.flatMap((device) => textRecords(`machine:${device.id}`, "rectangle", lines(`${device.kind} ${device.name}`, device.text, ...device.problems.map((text) => `Problem: ${text}`)))),
    ...(network.areas || []).map((text) => about(`Area ${text}`)),
    ...(network.notes || []).map((text) => about(`Note on the network: ${text}`)),
    ...network.cables.map((cable) => connector(`cable:${cable.id}`, `machine:${cable.from}`, `machine:${cable.to}`, lines(cable.label, ...cable.problems.map((text) => `Problem: ${text}`)))),
  ];
}

/** The date, and the word for it when it is close: the AI is not told what day it is. */
function dueLine(dueDate) {
  if (!dueDate) return "";
  const word = formatDue(dueDate);
  return word === "Today" || word === "Tomorrow" ? `Due: ${dueDate === word ? word : `${dueDate} (${word.toLowerCase()})`}` : `Due: ${dueDate}`;
}

export function taskElements(state) {
  const tasks = state?.tasks || [];
  if (!tasks.length) return [];
  return [
    about("This is the user's task list, not a diagram. An arrow from one task to another means the first task blocks the second."),
    ...tasks.flatMap((task) => textRecords(`task:${task.id}`, "text", lines(
      `Task: ${task.title}`,
      `Status: ${STATUS_LABELS[task.status] || task.status}. Priority: ${PRIORITIES[task.priority]?.label || "P2"} (${PRIORITIES[task.priority]?.name || "Normal"}).`,
      dueLine(task.dueDate),
      task.timeSlot ? `Scheduled at: ${task.timeSlot}` : "",
      task.tag ? `Tag: ${task.tag}` : "",
      task.subtasks?.length ? `Subtasks:\n${task.subtasks.map((sub) => `[${sub.done ? "x" : " "}] ${sub.title}`).join("\n")}` : "",
      task.notes ? `Notes: ${task.notes}` : "",
    ))),
    ...(state.edges || []).map((edge) => connector(`dependency:${edge.id}`, `task:${edge.from}`, `task:${edge.to}`, "blocks")),
  ];
}

/**
 * @param {{ mode: string, elements?: object[],
 *   markdown?: string, title?: string, board?: object|null, tasks?: object|null }} source
 */
export function buildAiContext(source) {
  if (source.mode === "markdown") return createContextSnapshot(markdownElements(source.markdown, source.title), { noun: "document" });
  if (source.mode === "thinking") return createContextSnapshot(thinkingElements(source.board), { noun: "board" });
  if (source.mode === "network") return createContextSnapshot(networkElements(source.network), { noun: "network" });
  if (source.mode === "todo") return createContextSnapshot(taskElements(source.tasks), { noun: "task list" });
  return buildDiagramContext(source.elements);
}
