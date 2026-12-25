import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("canvas plus button opens a three-mode picker with accessible keyboard navigation", () => {
  const tabs = read("../src/components/app/CanvasTabs.jsx");
  for (const value of ["aria-haspopup=\"menu\"", "NEW CANVAS", "Infinity", "Pages", "System Design", "ArrowDown", "ArrowUp", "closeOnOutsideInteraction"]) {
    assert.ok(tabs.includes(value), value);
  }
  assert.ok(tabs.includes('onCreate?.({ type: option.type, mode: option.mode })'));
});

test("new canvas modes persist independently and System Design starts enabled", () => {
  const hook = read("../src/hooks/useWorkspaceTabs.js");
  assert.ok(hook.includes('const isPagesTab = requestedType === "pages"'));
  assert.ok(hook.includes('const requestedMode = requestedType === "canvas" ? "infinity" : requestedType'));
  assert.ok(hook.includes('type: isPagesTab ? "pages" : requestedType'));
  assert.ok(hook.includes("mode: requestedMode"));
  assert.ok(hook.includes("isSystemDesignTab ? { active: true } : {}"));
  assert.ok(hook.includes("isPagesTab ? createDefaultPagesSnapshot(apiRef.current)"));
  const systemDesign = read("../src/features/system-design/useSystemDesignWorkspace.js");
  assert.ok(systemDesign.includes("Hydrate it from its persisted snapshot"));
  assert.ok(systemDesign.includes("readSystemDesignTabState(canvasTabsRef?.current || [], activeCanvasId)"));
});

test("new canvas picker uses compact tab-bar styling and sits below the plus control", () => {
  const styles = read("../src/styles/canvas-tabs.css");
  assert.ok(styles.includes(".canvas-tabs-create-wrap { position:relative"));
  assert.ok(styles.includes("top:calc(100% + 8px); right:0; z-index:50"));
  assert.ok(styles.includes(".canvas-tabs-create-option:focus-visible"));
  assert.ok(styles.includes(".app.theme-dark .canvas-tabs-create-menu"));
});

test("New Canvas menu gives every canvas type its own icon accent (graphite layer must not flatten them)", () => {
  const tabs = read("../src/components/app/CanvasTabs.jsx");
  const graphite = read("../src/styles/canvas-tabs-graphite.css");
  const modes = [...tabs.matchAll(/\{ mode: "([a-z-]+)", type:/g)].map((m) => m[1]);
  assert.ok(modes.length >= 6);
  const accents = new Map();
  for (const mode of [...modes, "notion"]) {
    const dark = graphite.match(new RegExp(`^\\.app \\.canvas-tabs-bar(?:\\.canvas-tabs-bar){3} \\.canvas-tabs-create-option--${mode} \\{ --co: ([\\d ]+); \\}`, "m"));
    const light = graphite.match(new RegExp(`^\\.app\\.theme-light \\.canvas-tabs-bar(?:\\.canvas-tabs-bar){3} \\.canvas-tabs-create-option--${mode} \\{ --co: ([\\d ]+); \\}`, "m"));
    assert.ok(dark, `dark accent for ${mode}`);
    assert.ok(light, `light accent for ${mode}`);
    accents.set(mode, dark[1]);
  }
  assert.equal(new Set([...accents].filter(([m]) => m !== "notion").map(([, c]) => c)).size, modes.length, "no two canvas types share an accent");
  // The icon tile reads the per-type accent, at the same specificity as the shared graphite rule.
  assert.match(graphite, /\.canvas-tabs-create-option\[class\*="canvas-tabs-create-option--"\] \.canvas-tabs-create-option-icon \{\s*color: rgb\(var\(--co/);
});

test("tab icons (strip, overflow list, title-bar nav) carry the same per-type accents as the New Canvas menu", () => {
  const graphite = read("../src/styles/canvas-tabs-graphite.css");
  const block = graphite.slice(graphite.indexOf("per-type tab icons"));
  const types = ["canvas", "pages", "system-design", "network", "frames", "thinking", "markdown", "ai-lab"];
  const seen = new Set();
  for (const type of types) {
    const dark = block.match(new RegExp(`^\\.canvas-tab-icon--${type} \\{ --ti: ([\\d ]+); \\}`, "m"));
    const light = block.match(new RegExp(`^\\.app\\.theme-light \\.canvas-tab-icon--${type} \\{ --ti: ([\\d ]+); \\}`, "m"));
    assert.ok(dark && light, `accent for ${type}`);
    seen.add(dark[1]);
  }
  assert.equal(seen.size, types.length, "tab icon accents are distinct per type");
  assert.match(block, /^\.canvas-tab-todo-icon \{ --ti: /m);
  // Applies to inactive tabs too (the bug: only the active tab was tinted) and wins over the title-bar sheet's muted icons.
  assert.match(block, /\.canvas-tab-icon\[class\*="canvas-tab-icon--"\],[\s\S]*?color: rgb\(var\(--ti[^;]*!important/);
  // Same accent values as the New Canvas menu (infinity === canvas).
  const menu = (mode) => graphite.match(new RegExp(`^\\.app \\.canvas-tabs-bar(?:\\.canvas-tabs-bar){3} \\.canvas-tabs-create-option--${mode} \\{ --co: ([\\d ]+); \\}`, "m"))[1];
  const tab = (type) => block.match(new RegExp(`^\\.canvas-tab-icon--${type} \\{ --ti: ([\\d ]+); \\}`, "m"))[1];
  assert.equal(tab("canvas"), menu("infinity"));
  for (const m of ["pages", "system-design", "network", "frames", "thinking", "markdown", "ai-lab"]) assert.equal(tab(m), menu(m), m);
});
