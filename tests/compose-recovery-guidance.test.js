import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Compose Studio excludes runtime recovery UI while retaining static configuration reports", async () => {
  const ui = await readFile(new URL("../src/features/docker-compose/ui/DockerComposeStudio.jsx", import.meta.url), "utf8");
  assert.match(ui, /const exportReport/);
  assert.match(ui, /exportComposeReadinessReport/);
  assert.doesNotMatch(ui, /getComposeRecoveryGuidance|Copy diagnostic report|Start services|Stop services|runnerResult/);
});
