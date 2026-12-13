import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerFileNameDialogHost, requestFileName } from "../src/features/files/fileNameDialogService.js";
import { chooseFallbackSaveName } from "../src/fileSystem.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("requestFileName goes through the registered in-app dialog host", async () => {
  const seen = [];
  const unregister = registerFileNameDialogHost(async (options) => { seen.push(options); return "plan.sketchizi"; });
  assert.equal(await requestFileName({ title: "Save drawing as", defaultValue: "a.sketchizi" }), "plan.sketchizi");
  assert.equal(seen[0].defaultValue, "a.sketchizi");
  unregister();
});

test("without a host it falls back to window.prompt instead of hanging", async () => {
  const original = globalThis.window;
  globalThis.window = { prompt: (title, value) => `${title}|${value}` };
  try {
    assert.equal(await requestFileName({ title: "Save drawing as", defaultValue: "a.sketchizi" }), "Save drawing as|a.sketchizi");
  } finally { globalThis.window = original; }
});

test("the download-fallback save name comes from the dialog, adds the extension and honours Cancel", async () => {
  let answer = "  my plan  ";
  const unregister = registerFileNameDialogHost(async () => answer);
  assert.equal(await chooseFallbackSaveName("untitled"), "my plan.sketchizi");
  answer = null;
  await assert.rejects(chooseFallbackSaveName("untitled"), (error) => error.kind === "cancelled");
  answer = "   ";
  await assert.rejects(chooseFallbackSaveName("untitled"), (error) => error.kind === "invalid");
  unregister();
});

test("Ctrl+S no longer opens a native prompt: the host is mounted in App and the flow awaits it", () => {
  assert.doesNotMatch(read("../src/fileSystem.js"), /window\.prompt\(/);
  assert.match(read("../src/features/files/useFileManager.js"), /let name = await chooseFallbackSaveName\(suggested\)/);
  assert.match(read("../src/App.jsx"), /<FileNameDialogHost isDarkTheme=\{isDarkTheme\} \/>/);
  const dialog = read("../src/features/files/FileNameDialog.jsx");
  assert.match(dialog, /role="dialog" aria-modal="true"/);
  assert.match(dialog, /event\.key !== "Escape"/);
  assert.match(dialog, /<form onSubmit=\{submit\}>/, "Enter submits");
  assert.match(dialog, /setSelectionRange\(0, defaultValue\.length - extension\.length\)/, "the extension stays out of the selection");
});
