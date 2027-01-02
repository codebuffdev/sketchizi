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
  assert.match(out, /never removes images without asking/);
  assert.match(out, /Continue without the oversized image/);
  assert.equal(html(h(NotionImageWarnings, { oversized: [], limitBytes: 5 * MB, accepted: false, onAcceptChange() {} })), "");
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
