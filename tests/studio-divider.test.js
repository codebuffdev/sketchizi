import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STUDIO_LEFT_MAX, STUDIO_LEFT_MIN, clampStudioShare, loadStudioShare, saveStudioShare } from "../src/features/devops/studioShare.js";

const memory = () => { const kept = new Map(); return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) }; };

test("the width of a studio's left side stays within reach, and nonsense means the normal width", () => {
  assert.equal(clampStudioShare(1), STUDIO_LEFT_MIN);
  assert.equal(clampStudioShare(99), STUDIO_LEFT_MAX);
  assert.equal(clampStudioShare("42.123"), 42.12);
  for (const nonsense of [null, undefined, "", "wide", NaN]) assert.equal(clampStudioShare(nonsense), null);
});

test("the width is kept, and forgotten again after a reset", () => {
  const store = memory();
  assert.equal(loadStudioShare("studio", store), null);
  saveStudioShare("studio", 33, store);
  assert.equal(loadStudioShare("studio", store), 33);
  assert.equal(loadStudioShare("practice", store), null, "practice has a width of its own");
  saveStudioShare("studio", null, store);
  assert.equal(loadStudioShare("studio", store), null);
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  assert.equal(loadStudioShare("studio", blocked), null);
  assert.doesNotThrow(() => saveStudioShare("studio", 33, blocked));
});

test("every studio has the line", () => {
  for (const file of ["devops/TextStudio", "docker-compose/ui/DockerComposeStudio", "kubernetes-studio/ui/KubernetesStudio", "sql-studio/ui/SqlStudio"]) {
    assert.match(readFileSync(new URL(`../src/features/${file}.jsx`, import.meta.url), "utf8"), /<StudioDivider\b/, file);
  }
});
