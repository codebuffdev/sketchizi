import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("both studios adapt domain findings into shared diagnostics before rendering", async () => {
  const compose = await readFile(new URL("../src/features/docker-compose/ui/DockerComposeStudio.jsx", import.meta.url), "utf8");
  const kubernetes = await readFile(new URL("../src/features/kubernetes-studio/ui/KubernetesStudio.jsx", import.meta.url), "utf8");
  assert.match(compose, /normalizeStudioDiagnostics\("docker-compose", \[\.\.\.validation\.findings/);
  assert.match(kubernetes, /normalizeStudioDiagnostics\("kubernetes", parsed\.issues\)/);
  assert.match(compose, /<StudioFindings findings=\{diagnostics\}/);
  assert.match(kubernetes, /<StudioFindings findings=\{diagnostics\}/);
});

test("diagnostic navigation is explicit and does not auto-apply fixes", async () => {
  const compose = await readFile(new URL("../src/features/docker-compose/ui/DockerComposeStudio.jsx", import.meta.url), "utf8");
  const kubernetes = await readFile(new URL("../src/features/kubernetes-studio/ui/KubernetesStudio.jsx", import.meta.url), "utf8");
  const list = await readFile(new URL("../src/features/devops/StudioFindings.jsx", import.meta.url), "utf8");
  assert.match(list, /aria-label=\{`Show \$\{place\.resource\} in the YAML`\}/);
  assert.match(compose, /onOpen=\{\(path\) =>[^\n]*chooseService/);
  assert.match(kubernetes, /onOpen=\{\(name\) => showResource\(/);
});
