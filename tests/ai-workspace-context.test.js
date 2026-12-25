import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MAX_DIAGRAM_CONTEXT_CHARS, buildDiagramContext, splitText } from "../src/features/ai/diagramContextBuilder.js";
import { AI_SURFACES, aiSurface, buildAiContext } from "../src/features/ai/workspaceContextBuilder.js";
import { recentHistory } from "../src/features/ai/aiRequestLifecycle.js";
import { createNodeSkeleton, createEdgeSkeleton } from "../src/features/system-design/sceneModel.js";

// The rules of the AI service (AiRequestValidator): anything else is rejected with a 400.
const KEYS = new Set(["id", "type", "label", "geometry", "groupIds", "frameId", "containerElementId", "connector", "architectureRelationship", "architectureResource", "diagramIcon", "iconCategory", "iconSource"]);
function assertAccepted(context) {
  assert.equal(context.schemaVersion, 1);
  assert.equal(context.elementCount, context.elements.length);
  const ids = new Set();
  for (const item of context.elements) {
    assert.ok(item.id && item.id.length <= 200 && !ids.has(item.id), `id ${item.id}`);
    ids.add(item.id);
    assert.ok(item.type && item.type.length <= 80);
    assert.ok((item.label || "").length <= 1500, "label length");
    for (const key of Object.keys(item)) assert.ok(KEYS.has(key), key);
  }
  for (const item of context.elements) {
    for (const ref of [item.containerElementId, item.connector?.sourceElementId, item.connector?.targetElementId]) if (ref) assert.ok(ids.has(ref), ref);
  }
}
const all = (context) => context.elements.map((item) => item.label).join("\n");

test("long text is split without losing anything", () => {
  const text = Array.from({ length: 400 }, (_, i) => `Line ${i} with some words`).join("\n");
  const parts = splitText(text);
  assert.ok(parts.length > 1 && parts.every((part) => part.length <= 1500));
  assert.equal(parts.join("\n"), text);
  assert.equal(splitText("😀".repeat(2000)).join(""), "😀".repeat(2000));
});

test("Markdown tabs send the document text", () => {
  const context = buildAiContext({ mode: "markdown", title: "Plan", markdown: `# Plan\n\n${"Some text here. ".repeat(300)}\n\nThe last line` });
  assertAccepted(context);
  assert.match(all(context), /Markdown text document named "Plan"/);
  assert.match(all(context), /# Plan/);
  assert.match(all(context), /The last line/);
});

test("Thinking boards send cards, clusters, links, notes and mind maps", () => {
  const context = buildAiContext({ mode: "thinking", board: {
    title: "Ideas",
    clusters: [{ id: "c1", title: "Facts" }],
    cards: [{ id: "a", type: "question", title: "Why?", body: "x".repeat(4000), tags: ["cost"], clusterId: "c1" }, { id: "b", type: "insight", title: "Because", body: "", tags: [], clusterId: null }],
    edges: [{ id: "e", sourceId: "b", targetId: "a", label: "solves" }],
    texts: [{ id: "t", text: "Sticky words" }],
    scratchpad: [{ id: "s", text: "Loose thought" }],
    mindMaps: [{ nodes: [{ id: "r", parentId: null, text: "Root" }, { id: "k", parentId: "r", text: "Child" }] }],
  } });
  assertAccepted(context);
  assert.match(all(context), /question: Why\?/);
  assert.match(all(context), /- Root\n {2}- Child/);
  assert.match(all(context), /Sticky words/);
  assert.match(all(context), /Loose thought/);
  assert.deepEqual(context.elements.find((item) => item.id === "link:e").connector.sourceElementId, "card:b");
});

test("the Todo tab sends tasks and what blocks them", () => {
  const context = buildAiContext({ mode: "todo", tasks: {
    tasks: [{ id: "1", title: "Design", status: "DONE", priority: 1, subtasks: [{ title: "Sketch", done: true }] }, { id: "2", title: "Build", status: "TODO", priority: 0, dueDate: "2026-01-02", subtasks: [] }],
    edges: [{ id: "e", from: "1", to: "2" }],
  } });
  assertAccepted(context);
  assert.match(all(context), /Task: Build\nStatus: To Do\. Priority: P0 \(Urgent\)\.\nDue: 2026-01-02/);
  assert.match(all(context), /\[x\] Sketch/);
  assert.equal(context.elements.at(-1).connector.targetElementId, "task:2");
});

test("System Design cards are sent with their names and connections", () => {
  const a = createNodeSkeleton("cdn", { x: 0, y: 0 }, { label: "Orders API" }, "a");
  const b = createNodeSkeleton("cdn", { x: 400, y: 0 }, { label: "Billing" }, "b");
  const context = buildAiContext({ mode: "system-design", elements: [a, b, createEdgeSkeleton(a, b, { protocol: "gRPC" }, "ab")] });
  assertAccepted(context);
  assert.match(all(context), /Orders API/);
  const edge = context.elements.find((item) => item.id === "ab");
  assert.equal(edge.label, "gRPC");
  assert.equal(edge.connector.relationshipExplicit, true);
});

test("code boxes, Markdown boxes, titled rectangles and frames carry their content", () => {
  const context = buildDiagramContext([
    { id: "code", type: "image", customData: { codeBlock: { code: "const a = 1;\n".repeat(300), filename: "a.js" } } },
    { id: "md", type: "image", customData: { markdownBox: { source: "**hello**" } } },
    { id: "box", type: "rectangle", customData: { sketchiziRectangleTitle: "Payments" } },
    { id: "frame", type: "frame", name: "Scene 2" },
  ]);
  assertAccepted(context);
  for (const text of [/Code \(a\.js\)/, /\*\*hello\*\*/, /Payments/, /Scene 2/]) assert.match(all(context), text);
  assert.ok(context.elements.some((item) => item.containerElementId === "code"));
});

test("a Pages tab without a resolved page reads the whole notebook; empty tabs are valid; oversized content is refused", () => {
  assert.equal(buildAiContext({ mode: "pages", scope: "page", page: null, elements: [{ id: "x", type: "text", text: "hi" }] }).elementCount, 1);
  for (const mode of ["markdown", "thinking", "network", "ai-lab", "todo"]) assert.equal(buildAiContext({ mode }).elementCount, 0);
  assert.throws(() => buildAiContext({ mode: "markdown", markdown: "x".repeat(MAX_DIAGRAM_CONTEXT_CHARS + 1) }), /document is too large/);
});

test("history stays inside the service's limit, keeping the newest messages", () => {
  const messages = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", text: `${i}:${"y".repeat(9000)}` }));
  const kept = recentHistory(messages);
  assert.ok(kept.reduce((sum, item) => sum + item.text.length, 0) <= 40_000);
  assert.match(kept.at(-1).text, /^19:/);
});

test("every tab has its own wording and the panel reads the active tab", () => {
  for (const mode of ["canvas", "pages", "system-design", "frames", "markdown", "thinking", "network", "ai-lab", "todo"]) assert.equal(AI_SURFACES[mode].prompts.length, 4);
  assert.equal(aiSurface("unknown"), AI_SURFACES.canvas);
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /<AiAskPanel .*mode=\{aiTabMode\} getTabContent=\{getAiTabContent\}/);
});
