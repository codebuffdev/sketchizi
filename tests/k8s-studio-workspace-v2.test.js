import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");

test("Kubernetes preview separates resources and validation without losing inspection", async () => {
  const [studio, tabs, list, findings] = await Promise.all([
    read("src/features/kubernetes-studio/ui/KubernetesStudio.jsx"),
    read("src/features/devops/StudioTabs.jsx"),
    read("src/features/kubernetes-studio/ui/ResourceList.jsx"),
    read("src/features/devops/StudioFindings.jsx"),
  ]);
  assert.match(studio, /<StudioTabs label="Resource preview views"/);
  assert.match(tabs, /role="tablist" aria-label=\{label\}/);
  assert.match(studio, /previewTab === "resources"/);
  assert.match(studio, /previewTab === "validation"/);
  assert.match(studio, /onShow=\{showResource\} onEdit=\{inspectResource\}/);
  assert.match(list, /aria-label=\{`Edit \$\{resource\.kind\}/);
  assert.match(findings, /role="status">No problems found/);
});
