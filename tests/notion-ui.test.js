import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFileSync } from "node:fs";

// Server-renders the Notion UI pieces (effects do not run) to check what users see in each state.
register("./fixtures/notion-jsx-loader.mjs", import.meta.url);
const React = (await import("react")).default;
const { renderToString } = await import("react-dom/server");
const h = React.createElement;
const html = (element) => renderToString(element).replace(/<!-- -->/g, "");

const { default: NotionConnectionStatus } = await import("../src/features/notion/NotionConnectionStatus.jsx");
const { default: NotionCanvasSelector } = await import("../src/features/notion/NotionCanvasSelector.jsx");
const { default: NotionImageWarnings } = await import("../src/features/notion/NotionImageWarnings.jsx");
const { default: NotionPublishPreview } = await import("../src/features/notion/NotionPublishPreview.jsx");
const { default: NotionPublishedDestinations } = await import("../src/features/notion/NotionPublishedDestinations.jsx");
const { default: NotionIntegrationSettings } = await import("../src/features/notion/NotionIntegrationSettings.jsx");

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const MB = 1024 * 1024;

test("connection status covers not configured, not connected, connected and reconnect-needed", () => {
  assert.match(html(h(NotionConnectionStatus, { status: { configured: false } })), /Not available on this server/);
  assert.match(html(h(NotionConnectionStatus, { status: { configured: true, connected: false } })), /Not connected/);
  assert.match(html(h(NotionConnectionStatus, { status: { configured: true, connected: true, workspaceName: "Acme" } })), /Connected.*Acme/);
  assert.match(html(h(NotionConnectionStatus, { status: { configured: true, connected: false, needsReconnect: true, workspaceName: "Acme" } })), /Reconnect needed/);
});

test("canvas selector lists canvases in order with sizes and flags oversized images", () => {
  const canvases = [
    { key: "embed-1", name: "Infrastructure", embedded: true, order: 0 },
    { key: "tab-c2", name: "Data flow", embedded: false, order: 1 },
    { key: "tab-c3", name: "Sequence", embedded: false, order: 2 },
  ];
  const exports = new Map([["embed-1", { status: "ok", bytes: 800 * 1024 }], ["tab-c2", { status: "ok", bytes: 7 * MB }]]);
  const out = html(h(NotionCanvasSelector, { canvases, selected: new Set(["embed-1", "tab-c2"]), exports, limitBytes: 5 * MB, onToggle() {}, onSetAll() {} }));
  assert.ok(out.indexOf("Infrastructure") < out.indexOf("Data flow") && out.indexOf("Data flow") < out.indexOf("Sequence"), "original order");
  assert.match(out, /2 of 3 selected/);
  assert.match(out, /800 KB/);
  assert.match(out, /7.0 MB · over limit/);
  assert.match(out, /Select all/);
});

test("oversized images need an explicit decision: continue without them or cancel", () => {
  const out = html(h(NotionImageWarnings, { oversized: [{ key: "a", label: "Diagram “Infra”", bytes: 7 * MB }], limitBytes: 5 * MB, accepted: false, onAcceptChange() {} }));
  assert.match(out, /1 image is.*larger than 5.0 MB/);
  assert.match(out, /Diagram “Infra” — 7.0 MB/);
  assert.match(out, /never compresses or removes images without asking/);
  assert.match(out, /Continue without the oversized image/);
  assert.equal(html(h(NotionImageWarnings, { oversized: [], limitBytes: 5 * MB, accepted: false, onAcceptChange() {} })), "");
});

test("preview renders the stored snapshot: canvases in place, placeholders, and compatibility warnings", () => {
  const snapshot = {
    title: "System Architecture", documentVersion: 3,
    markdown: "# Overview\n\n**Bold** text\n\n```sketchizi-canvas\nembed-1\n```\n\n![big](sketchizi-omitted:7340032)\n\n- one\n- [x] done",
    canvases: [
      { canvasId: "embed-1", name: "Infra", order: 0, status: "INCLUDED", assetId: "a1", editUrl: "https://s.dev/?sketchiziTab=c1" },
      { canvasId: "tab-c2", name: "Flow", order: 1, status: "EXCLUDED_OVERSIZED", bytes: 9 * MB },
      { canvasId: "tab-c3", name: "Hidden", order: 2, status: "NOT_SELECTED" },
    ],
    warnings: [
      { code: "HEADING_LEVEL", severity: "DEGRADED", message: "Notion has three heading levels.", count: 2 },
      { code: "CANVAS_OVERSIZED", severity: "OMITTED", message: "Oversized diagrams are not published.", count: 1 },
    ],
    stats: { blocks: 9, images: 1, totalImageBytes: 1000, imageWarningLimitBytes: 5 * MB },
  };
  const out = html(h(NotionPublishPreview, { snapshot, assetUrls: new Map([["a1", "blob:infra"]]), destinationLabel: "New page in “Engineering”" }));
  assert.match(out, /<h1>System Architecture<\/h1>/);
  assert.match(out, /<strong>Bold<\/strong>/);
  assert.match(out, /<img src="blob:infra" alt="Infra"\/>/);
  assert.match(out, /Diagram “Flow” not published — its image is 9.0 MB/);
  assert.doesNotMatch(out, /Hidden/, "unselected canvases are not published");
  assert.match(out, /Image “big” not published \(7.0 MB/);
  assert.match(out, /Formatting that changes in Notion/);
  assert.match(out, /Notion has three heading levels\. \(2×\)/);
  assert.match(out, /Not published \(placeholders are shown instead\)/);
  assert.match(out, /New page in “Engineering”/);
  assert.match(out, /☑ done/);
});

test("linked destinations offer Open, Update, History and Remove link, and show unavailable workspaces", () => {
  const targets = [
    { id: "t1", notionPageTitle: "Architecture", notionPageUrl: "https://www.notion.so/abc", available: true, workspaceName: "Acme", lastPublishedVersion: 4, lastJobStatus: "SUCCESS" },
    { id: "t2", notionPageTitle: "Old wiki", notionPageUrl: "https://www.notion.so/def", available: false, availability: "workspace_disconnected", workspaceName: "Old Co", lastJobStatus: "PAUSED_AUTH" },
  ];
  const out = html(h(NotionPublishedDestinations, { targets, selectedTargetId: "t1" }));
  assert.match(out, /Architecture/);
  assert.match(out, /version 4/);
  assert.match(out, /href="https:\/\/www.notion.so\/abc"/);
  assert.equal((out.match(/>Remove link</g) || []).length, 2);
  assert.equal((out.match(/>Update</g) || []).length, 2);
  assert.match(out, /In workspace “Old Co”, which is not connected/);
  assert.match(out, /Paused/);
});

test("settings dialog explains token handling and never deleting pages", () => {
  const out = html(h(NotionIntegrationSettings, { onClose() {}, isDarkTheme: false }));
  assert.match(out, /Integrations › Notion/);
  assert.match(out, /stored encrypted on the Sketchizi server and is never sent to this browser/);
  assert.match(out, /Disconnecting never deletes Notion pages/);
});

test("frontend never handles Notion tokens and keeps the Settings entry point", () => {
  for (const file of ["notionClient.js", "NotionPublishDialog.jsx", "NotionIntegrationSettings.jsx", "notionSnapshot.js"]) {
    const src = read(`../src/features/notion/${file}`);
    assert.doesNotMatch(src, /access_token|refresh_token|accessToken|Bearer /, file);
  }
  const client = read("../src/features/notion/notionClient.js");
  assert.doesNotMatch(client.replace(/sketchizi\.notion\.publishedDocuments[\s\S]*?\n}/g, ""), /localStorage\.setItem\([^)]*token/i);
  const auth = read("../src/features/auth/AuthenticationControl.jsx");
  assert.match(auth, /<strong>Integrations<\/strong>/);
  assert.match(auth, /<NotionIntegrationSettings/);
});

test("Remove link never deletes the Notion page (client calls only the mapping endpoint)", () => {
  const client = read("../src/features/notion/notionClient.js");
  assert.match(client, /removeLink: \(targetId\) => request\(`\/targets\/\$\{enc\(targetId\)\}`, \{ method: "DELETE" \}\)/);
  assert.doesNotMatch(client, /\/pages\/[^`]*`, \{ method: "DELETE"/);
});

test("publishing reads a frozen capture: later edits are not part of the active snapshot", () => {
  const dialog = read("../src/features/notion/NotionPublishDialog.jsx");
  const start = dialog.slice(dialog.indexOf("const captureContent"), dialog.indexOf("const toggleCanvas"));
  assert.match(start, /const markdown = content \? String\(content\.markdown \|\| ""\) : String\(getMarkdown\?\.\(\) \?\? ""\)/);
  const save = dialog.slice(dialog.indexOf("const snapshotMarkdown"), dialog.indexOf("const onFinished"));
  assert.doesNotMatch(save, /getMarkdown\(|getContent\(/, "the snapshot uses the capture, never the live editor");
  assert.match(save, /buildSnapshotMarkdown\(snapshotMarkdown\(\)/);
  assert.match(save, /return capture\.markdown/);
});
