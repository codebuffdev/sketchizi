import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import {
  buildDiagramModel, buildDiagramMarkdown, toMermaid, findLocalImageRefs, buildZip, buildMarkdownPackage, crc32, safeBaseName, MAX_EMBED_CHARS,
} from "../src/features/export/markdownExport.js";

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 1, 2, 3, 4, 5]);
const DATA_URI = `data:image/png;base64,${Buffer.from(PNG).toString("base64")}`;

// Three different canvases: System Design graph, native Excalidraw shapes, and an empty/notes-only canvas.
const systemGraph = {
  nodes: [
    { id: "a", kind: "load-balancer", label: "Load Balancer", subtitle: "ALB" },
    { id: "b", kind: "service", label: "API [v2]", subtitle: "" },
    { id: "c", kind: "database", label: "Postgres | primary", subtitle: "" },
  ],
  edges: [{ id: "e1", from: "a", to: "b", protocol: "HTTPS", lineStyle: "solid" }, { id: "e2", from: "b", to: "c", protocol: "TCP", lineStyle: "dashed" }],
};
const nativeElements = [
  { id: "r1", type: "rectangle" }, { id: "t1", type: "text", containerId: "r1", text: "Client" },
  { id: "r2", type: "ellipse" }, { id: "t2", type: "text", containerId: "r2", text: "Cloud\ndiagram" },
  { id: "ar", type: "arrow", startBinding: { elementId: "r1" }, endBinding: { elementId: "r2" } },
  { id: "free", type: "text", text: "Free note" },
  { id: "gone", type: "text", text: "deleted", isDeleted: true },
  { id: "blank", type: "rectangle" },
];

test("no relative / local image references, for every diagram and every output form", () => {
  const models = [
    buildDiagramModel({ graph: systemGraph }),
    buildDiagramModel({ elements: nativeElements }),
    buildDiagramModel({ elements: [{ id: "n", type: "text", text: "just a note" }] }),
    buildDiagramModel({}),
  ];
  for (const model of models) {
    for (const title of ["Cloud diagram", "a (b) [c].png", "日本語 図", ""]) {
      const selfContained = buildDiagramMarkdown({ title, imageRef: DATA_URI, model });
      const textOnly = buildDiagramMarkdown({ title, model });
      const packaged = buildMarkdownPackage({ title, pngBytes: PNG, model }).markdown;
      assert.deepEqual(findLocalImageRefs(selfContained), [], "data URI form");
      assert.deepEqual(findLocalImageRefs(textOnly), [], "text-only form");
      // Package form is the ONLY one allowed a relative ref, and it must be the packaged asset.
      assert.deepEqual(findLocalImageRefs(packaged).filter((r) => !/^assets\/[A-Za-z0-9._-]+\.png$/.test(r)), []);
      assert.ok(!/\.\/|\.png\)/.test(selfContained.replace(DATA_URI, "")), "no ./name.png in self-contained output");
    }
  }
});

test("the old broken output is detected by the guard", () => {
  assert.deepEqual(findLocalImageRefs("![Cloud diagram](./Cloud diagram.png)"), ["./Cloud diagram.png"]);
});

test("System Design graph is preserved: components, connections, protocols, dashed links", () => {
  const model = buildDiagramModel({ graph: systemGraph });
  assert.equal(model.nodes.length, 3);
  const md = buildDiagramMarkdown({ title: "Cloud diagram", imageRef: DATA_URI, model });
  assert.match(md, /^# Cloud diagram\n/);
  assert.ok(md.includes(`![Cloud diagram](${DATA_URI})`));
  assert.ok(md.includes("```mermaid\nflowchart LR"));
  assert.match(md, /n1 -->\|"HTTPS"\| n2/);
  assert.match(md, /n2 -\.->\|"TCP"\| n3/);
  assert.match(md, /Load Balancer\*\* \(load-balancer\) — ALB/);
  assert.match(md, /Load Balancer → API \\\[v2\\\] \(HTTPS\)/);
  assert.ok(md.includes("Postgres \\| primary"), "table/list-breaking characters are escaped");
});

test("native Excalidraw shapes, bound labels, arrows and free text are preserved; deleted/blank are dropped", () => {
  const model = buildDiagramModel({ elements: nativeElements });
  assert.deepEqual(model.nodes.map((n) => n.label), ["Client", "Cloud diagram"]);
  assert.equal(model.edges.length, 1);
  assert.deepEqual(model.texts, ["Free note"]);
  const mermaid = toMermaid(model);
  assert.match(mermaid, /n1\["Client"\]/);
  assert.match(mermaid, /n1 --> n2/);
});

test("mermaid labels cannot break out of the quoted label", () => {
  const model = buildDiagramModel({ graph: { nodes: [{ id: "x", kind: "service", label: 'Bad "quote" <b>' }], edges: [] } });
  assert.ok(!/"quote"/.test(toMermaid(model)));
});

test("empty canvas still yields valid Markdown", () => {
  const md = buildDiagramMarkdown({ title: "Empty", model: buildDiagramModel({}) });
  assert.equal(md, "# Empty\n");
});

test("safeBaseName removes spaces and unsafe characters", () => {
  assert.equal(safeBaseName("Cloud diagram"), "Cloud-diagram");
  assert.equal(safeBaseName("../../etc/passwd"), "etc-passwd");
  assert.equal(safeBaseName(""), "diagram");
});

test("embed cap constant is sane", () => { assert.ok(MAX_EMBED_CHARS > 100_000 && MAX_EMBED_CHARS < 10_000_000); });

test("crc32 matches Node's zlib.crc32", () => {
  for (const s of ["", "a", "hello world", "x".repeat(10_000)]) assert.equal(crc32(new TextEncoder().encode(s)), zlib.crc32(s));
});

test("package ZIP is a valid archive containing the .md and assets/*.png, extractable with a real unzip", () => {
  const model = buildDiagramModel({ graph: systemGraph });
  const pkg = buildMarkdownPackage({ title: "Cloud diagram", pngBytes: PNG, model });
  assert.equal(pkg.mdName, "Cloud-diagram.md");
  assert.equal(pkg.zipName, "Cloud-diagram-markdown.zip");
  assert.ok(pkg.markdown.includes("![Cloud diagram](assets/Cloud-diagram.png)"));
  const dir = mkdtempSync(join(tmpdir(), "mdzip-"));
  const zipPath = join(dir, "p.zip");
  writeFileSync(zipPath, pkg.zip);
  let listing;
  try { listing = execFileSync("unzip", ["-t", zipPath], { encoding: "utf8" }); } catch (error) { if (error.code === "ENOENT") return; throw error; }
  assert.match(listing, /No errors detected/);
  execFileSync("unzip", ["-o", "-q", zipPath, "-d", dir]);
  assert.deepEqual(new Uint8Array(readFileSync(join(dir, "assets", "Cloud-diagram.png"))), PNG);
  assert.equal(readFileSync(join(dir, "Cloud-diagram.md"), "utf8"), pkg.markdown);
});

test("buildZip handles non-ASCII names and empty input", () => {
  const zip = buildZip([{ path: "日本語.md", data: "# hi" }]);
  assert.equal(new DataView(zip.buffer).getUint32(0, true), 0x04034b50);
  assert.equal(buildZip([]).length, 22);
});

test("Export Studio no longer emits a relative image reference and still exposes PNG/SVG/clipboard-image exports", () => {
  const modal = readFileSync(new URL("../src/components/app/ExportStudioModal.jsx", import.meta.url), "utf8");
  assert.ok(!modal.includes("](./"), "old ./name.png reference removed");
  for (const needle of ["handleDownloadPng", "handleDownloadSvg", "handleCopyToClipboard", "handleCopyMarkdown", "handleDownloadMarkdown", "Download .zip", "Download {name}", "Copy {name}"]) assert.ok(modal.includes(needle), needle);
});
