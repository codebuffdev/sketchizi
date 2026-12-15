import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSnapshotMarkdown, canvasEditUrl, collectCanvasCandidates, dataUriToBytes, documentIdentity, extractDataImages,
  formatBytes, newIdempotencyKey, sizeReport,
} from "../src/features/notion/notionSnapshot.js";
import { buildEmbedCode } from "../src/features/links/embedPayload.js";

const ORIGIN = "https://sketchizi.pages.dev";
const CLOUD_ID = "0b6f1d4e-5a5b-4b0e-9d0e-3b6f1c2d3e4f";
const canvasTab = (id, name, elements = [{ id: "e1" }]) => ({ id, name, type: "canvas", snapshot: { elements } });

test("cloud documents publish under their workspace diagram id; local ones under their tab id", () => {
  const cloud = { id: "tab-1", snapshot: { cloudSession: { active: true, diagramId: CLOUD_ID, projectId: CLOUD_ID } } };
  assert.deepEqual(documentIdentity(cloud, { storageMode: "cloud", origin: ORIGIN }),
    { documentId: `cloud:${CLOUD_ID}`, editUrl: `${ORIGIN}/?cloudDiagramId=${CLOUD_ID}&cloudProjectId=${CLOUD_ID}`, cloud: true });
  // A custom Postgres (BYODB) document is not a Sketchizi cloud document.
  assert.equal(documentIdentity(cloud, { storageMode: "custom_postgres", origin: ORIGIN }).documentId, "local:tab-1");
  assert.deepEqual(documentIdentity({ id: "tab-9" }, { origin: `${ORIGIN}/` }), { documentId: "local:tab-9", editUrl: `${ORIGIN}/?sketchiziTab=tab-9`, cloud: false });
  // Detached cloud tabs fall back to the local identity.
  assert.equal(documentIdentity({ ...cloud, snapshot: { ...cloud.snapshot, cloudDetached: true } }, { storageMode: "cloud" }).documentId, "local:tab-1");
});

test("a duplicated document gets its own identity (never the original's mappings)", () => {
  const original = documentIdentity({ id: "tab-a" }, { origin: ORIGIN });
  const duplicate = documentIdentity({ id: "tab-b", snapshot: {} }, { origin: ORIGIN });
  assert.notEqual(original.documentId, duplicate.documentId);
});

test("canvas candidates keep embed order first, then other canvas tabs in tab order", () => {
  const tabs = [canvasTab("c1", "Infra"), canvasTab("c2", "Flow"), canvasTab("empty", "Empty", []), { id: "md", type: "markdown" }, canvasTab("c3", "Data")];
  const md = ["# Doc", "```sketchizi-diagram", "sketchizi://tab/c2", "```", "text", "```sketchizi-diagram", buildEmbedCode("static", { svg: "<svg/>", name: "Frozen" }), "```"].join("\n");
  const list = collectCanvasCandidates(md, tabs, { markdownTabId: "md" });
  assert.deepEqual(list.map((c) => [c.key, c.name, c.defaultSelected, c.order]), [
    ["embed-1", "Flow", true, 0],
    ["embed-2", "Frozen", true, 1],
    ["tab-c1", "Infra", false, 2],
    ["tab-c3", "Data", false, 3],
  ]);
});

test("snapshot Markdown swaps embeds for canvas fences, pictures for asset refs, and app links", () => {
  const embed = "sketchizi://tab/c2";
  const png = "data:image/png;base64,iVBORw0KGgo=";
  const big = "data:image/jpeg;base64,/9j/AAAA";
  const md = `Intro [see](sketchizi://tab/c2#el=x)\n\n\`\`\`sketchizi-diagram\n${embed}\n\`\`\`\n\n![small](${png}) and ![big](${big})\n\n\`\`\`js\nconst s = "data:image/png;base64,keep-in-code";\n\`\`\``;
  const out = buildSnapshotMarkdown(md, {
    canvasKeyForCode: new Map([[embed, "embed-1"]]),
    imageSrcForUri: new Map([[png, "sketchizi-asset:1111"], [big, "sketchizi-omitted:9000000"]]),
    linkForTab: (id) => (id === "c2" ? `${ORIGIN}/?sketchiziTab=c2` : ""),
  });
  assert.match(out, /```sketchizi-canvas\nembed-1\n```/);
  assert.doesNotMatch(out, /sketchizi-diagram/);
  assert.match(out, /!\[small\]\(sketchizi-asset:1111\)/);
  assert.match(out, /!\[big\]\(sketchizi-omitted:9000000\)/);
  assert.match(out, /\[see\]\(https:\/\/sketchizi\.pages\.dev\/\?sketchiziTab=c2\)/);
  assert.match(out, /keep-in-code/, "code blocks are untouched");
});

test("embedded pictures are found once each, with their decoded size", () => {
  const png = "data:image/png;base64,AAAAAA==";
  const images = extractDataImages(`![a](${png}) ![b](${png}) ![c](data:image/avif;base64,AAAA)`);
  assert.equal(images.length, 2);
  assert.equal(images[0].bytes, 4);
  assert.equal(images[0].publishable, true);
  assert.equal(images[1].publishable, false, "AVIF is not accepted by the upload endpoint");
  assert.deepEqual([...dataUriToBytes(png)], [0, 0, 0, 0]);
});

test("size report separates oversized images using the configured limit", () => {
  const report = sizeReport([{ bytes: 10 }, { bytes: 6_000_000 }, { bytes: 20 }], 5 * 1024 * 1024);
  assert.equal(report.oversized.length, 1);
  assert.equal(report.totalBytes, 30);
  assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");
  assert.equal(formatBytes(2048), "2 KB");
});

test("edit links point at the actual document, never the homepage", () => {
  const url = canvasEditUrl(canvasTab("c-7", "X"), { origin: ORIGIN });
  assert.equal(url, `${ORIGIN}/?sketchiziTab=c-7`);
  assert.notEqual(url, `${ORIGIN}/`);
});

test("idempotency keys are unique and accepted by the backend pattern", () => {
  const a = newIdempotencyKey();
  const b = newIdempotencyKey();
  assert.notEqual(a, b);
  assert.match(a, /^[A-Za-z0-9_.:-]{8,128}$/);
});
