import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseAllDocuments } from "yaml";
import { kubernetesFix } from "../src/features/kubernetes-studio/kubernetesFixes.js";

test("both Studios show the same list of findings, which explains fixes and never edits the YAML", async () => {
  const read = (path) => readFile(new URL("../src/features/" + path, import.meta.url), "utf8");
  for (const path of ["docker-compose/ui/DockerComposeStudio.jsx", "kubernetes-studio/ui/KubernetesStudio.jsx"]) assert.match(await read(path), /<StudioFindings findings=\{diagnostics\}/);
  const list = await read("devops/StudioFindings.jsx");
  assert.match(list, /<summary>How to fix<\/summary>/);
  assert.doesNotMatch(list, /setYamlText/);
});

test("fixes for Kubernetes findings are YAML that can be read", () => {
  for (const message of ["Container 'web' has no readiness probe.", "Container 'web' has no CPU or memory limits.", "Container 'web' does not drop all Linux capabilities.", "A Service must define at least one port."]) {
    const fix = kubernetesFix(message);
    assert.ok(fix.text && fix.yaml, message);
    assert.deepEqual(parseAllDocuments(fix.yaml)[0].errors, []);
  }
  assert.equal(kubernetesFix("Service port must be an integer between 1 and 65535."), null, "says it all already");
});
