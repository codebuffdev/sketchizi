import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { readReply, runInside } from "../src/features/ai-lab/codeRunner.js";
import { TASKS, checkTask } from "../src/features/ai-lab/chapters/neural-networks/tasks.js";

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const task = (id) => TASKS.find((item) => item.id === id);
const check = (id, code) => { const { values, error } = readReply(runInside({ code, name: id, calls: task(id).calls }), task(id).calls.length); return error ? { error } : checkTask(task(id), values); };

test("each answer passes, and no starting text does", () => {
  for (const item of TASKS) {
    assert.equal(check(item.id, item.solution).ok, true, item.id);
    assert.equal(check(item.id, item.starter).ok, false, item.id);
  }
});

test("the check names the number that is wrong", () => {
  const wrong = check("gradient", task("gradient").solution.replace("dz * x[1]", "dz * x[0]"));
  assert.equal(wrong.ok, false);
  assert.match(wrong.text, /^Wrong: dL\/dw₂\. Right: dL\/dw₁, dL\/db\./);
  assert.match(check("update", "function update(n, s, r) { return n.map((v, i) => i === 2 ? v : v - r * s[i]); }").text, /^Wrong: the new b\./);
  assert.match(check("loss", "function loss() {}").text, /returned nothing, not a number/);
  assert.match(check("gradient", "function gradient() { return 'x'; }").text, /returned string, not a list of 3 numbers/);
  assert.match(check("neuron", "function neuron(").error, /SyntaxError/);
  assert.match(check("neuron", "const a = 1;").error, /no function called neuron/);
  assert.match(check("neuron", "function neuron() { return nothing.here; }").error, /ReferenceError/);
});

test("what comes out of the box is checked too", () => {
  assert.match(readReply({ late: true }, 1).error, /did not finish/);
  assert.deepEqual(readReply({ values: [[1, "x"], { not: "y".repeat(99) }] }, 2), { values: [[1, null], { not: "y".repeat(20) }] });
  for (const reply of [null, { values: [1] }, { values: "ab" }, { error: {} }]) assert.equal(readReply(reply, 2).error, "The code gave no result.");
});

test("typed code runs in a closed box, and only after Run", () => {
  const runner = read("features/ai-lab/codeRunner.js"), screen = read("features/ai-lab/chapters/neural-networks/WriteSection.jsx");
  assert.match(runner, /setAttribute\("sandbox", "allow-scripts"\)/);
  assert.match(runner, /default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:/);
  assert.match(runner, /event\.source === frame\.contentWindow/);
  assert.equal(screen.match(/runCode\(/g).length, 1);
  assert.match(screen, /const run = async/);
  for (const effect of screen.matchAll(/useEffect\(\(\) => \{([^\n]*)/g)) assert.doesNotMatch(effect[1], /run\(/);
});

test("the tab loads with its first use and is saved like the other content tabs", () => {
  const app = read("App.jsx"), hook = read("hooks/useWorkspaceTabs.js"), tab = read("features/ai-lab/AiLabTab.jsx");
  assert.match(app, /const AiLabTab = lazy\(\(\) => import\("\.\/features\/ai-lab\/AiLabTab\.jsx"\)\)/);
  assert.match(app, /saveAiLabToCloud\(aiLabSaveTabId, aiLabForSave\)/);
  assert.match(hook, /isAiLabTab \? `AI Lab \$\{nextAiLabNumber\}`/);
  assert.match(tab, /useFlushOnLeave\(flush\)/);
  for (const path of ["App.jsx", "hooks/useWorkspaceTabs.js", "features/workspace/tabContent.js", "features/workspace/newFileDocument.js", "features/offline/contentMerge.js", "features/notion/notionTabContent.js", "features/ai/workspaceContextBuilder.js"]) assert.doesNotMatch(read(path), /^import .*ai-lab\/(?!newAiLab)/m, `${path} pulls the lab into the first load`);
  assert.doesNotMatch(read("features/ai-lab/newAiLab.js"), /^import /m);
});

test("the maths knows nothing about React, workers or the page", () => {
  const folder = new URL("../src/features/ai-lab/math/", import.meta.url);
  for (const file of readdirSync(folder)) assert.doesNotMatch(readFileSync(new URL(file, folder), "utf8"), /react|\bwindow\b|\bdocument\b|postMessage/i, file);
});

test("training stops when the tab is hidden or closed, and steps are never saved", () => {
  const hook = read("features/ai-lab/useTraining.js");
  assert.match(hook, /if \(document\.hidden\) pause\(\)/);
  assert.match(hook, /return \(\) => \{ worker\.current\?\.terminate\(\)/);
  assert.doesNotMatch(hook, /onChange|persist/);
});
