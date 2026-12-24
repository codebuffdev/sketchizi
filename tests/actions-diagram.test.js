import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildWorkflowScene } from "../src/features/actions-studio/workflowDiagramScene.js";
import { joinWorkflowFiles } from "../src/features/actions-studio/workflowFiles.js";
import { checkWorkflows } from "../src/features/actions-studio/workflowFindings.js";
import { conditionWords, matrixOf, parseWorkflows, stepWords } from "../src/features/actions-studio/workflowModel.js";
import { WORKFLOW_STARTER } from "../src/features/actions-studio/workflowStarter.js";
import { describeWorkflowLink } from "../src/features/actions-studio/workflowWords.js";
import { colourYaml } from "../src/features/actions-studio/yamlColours.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const shop = parseWorkflows(WORKFLOW_STARTER);
const arrows = (model) => model.links.filter((link) => !link.implied).map(({ from, to }) => `${from} > ${to}`.replace(/\d+:job:/g, ""));
const workflow = (jobs, head = "on: push\npermissions: {}\n") => `${head}jobs:\n${jobs}`;
const messages = (text) => checkWorkflows(parseWorkflows(text)).map((finding) => `${finding.severity} ${finding.resource}:${finding.line + 1} ${finding.message}`).join("\n");

/** No card lies on another, every box holds its cards, no arrow runs through a card, and the tour names what exists. */
function assertReadable({ skeleton, ties, icons }) {
  const inside = ([x, y], rect) => x > rect.x + 1 && x < rect.x + rect.width - 1 && y > rect.y + 1 && y < rect.y + rect.height - 1;
  const cards = skeleton.filter((element) => element.type === "rectangle" && element.id);
  const boxes = skeleton.filter((element) => element.type === "rectangle" && !element.id);
  cards.forEach((a, i) => {
    cards.slice(i + 1).forEach((b) => assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `${a.id} on ${b.id}`));
    assert.equal(boxes.filter((box) => a.x >= box.x && a.y >= box.y && a.x + a.width <= box.x + box.width && a.y + a.height <= box.y + box.height).length, 1);
  });
  skeleton.filter((element) => element.type === "arrow").forEach((arrow) => {
    const points = arrow.points.map(([x, y]) => [arrow.x + x, arrow.y + y]);
    points.slice(1).forEach((end, i) => { for (let t = 0; t <= 1; t += 0.02) assert.ok(!cards.some((rect) => inside([points[i][0] + (end[0] - points[i][0]) * t, points[i][1] + (end[1] - points[i][1]) * t], rect)), `${arrow.id} runs through a card`); });
  });
  const ids = new Set(skeleton.map((element) => element.id).filter(Boolean));
  ties.forEach((tie) => assert.ok(ids.has(tie.id) && ids.has(tie.from) && ids.has(tie.to)));
  const files = new Set(icons.map((icon) => icon.fileId));
  skeleton.filter((element) => element.type === "image").forEach((element) => assert.ok(files.has(element.fileId)));
  const tour = skeleton.find((element) => element.customData.tour)?.customData.tour || [];
  tour.forEach((step) => { assert.ok(step.text && step.title); step.show.forEach((id) => assert.ok(ids.has(id))); step.links.forEach(([from, to]) => assert.ok(ties.some((tie) => tie.from === from && tie.to === to))); });
  return tour;
}

test("the example: triggers, order, matrix, files handed on and environments", () => {
  assert.deepEqual(checkWorkflows(shop), []);
  assert.deepEqual(shop.workflows[0].triggers.map((trigger) => trigger.words), ["Push to main", "Pull request", "Every Monday at 06:00 UTC"]);
  assert.deepEqual(arrows(shop), ["0:start > lint", "0:start > test", "lint > build", "test > build", "build > staging", "staging > production"]);
  assert.deepEqual(shop.jobs.map((job) => [job.key, job.depth, job.kind]), [["lint", 0, "check"], ["test", 0, "check"], ["build", 1, "build"], ["staging", 2, "deploy"], ["production", 3, "deploy"]]);
  assert.equal(shop.jobs[1].matrix.runs, 3);
  assert.deepEqual(shop.jobs[3].secrets, ["STAGING_TOKEN"]);
  assert.equal(WORKFLOW_STARTER.split("\n")[shop.jobs[2].line], "  build:");
  assert.equal(WORKFLOW_STARTER.split("\n")[shop.jobs[2].steps[3].line].trim(), "- run: npm run build");
  const named = (id) => shop.jobs.find((job) => job.id === id) || shop.workflows[0];
  assert.equal(describeWorkflowLink(shop.links.find((link) => link.to.endsWith("staging")), named), "Deploy to staging waits for build. It gets the files that build uploaded.");
  const scene = buildWorkflowScene(shop);
  const tour = assertReadable(scene);
  assert.equal(tour.length, 6);
  assert.match(tour.at(-1).text, /waits for Deploy to staging.*gets site from an earlier job.*deploys to production.*secret PRODUCTION_TOKEN/);
  assert.equal(scene.skeleton.filter((element) => element.type === "text" && element.text === "Environment").length, 2);
});

test("an arrow that others already say is left out", () => {
  const job = (name, needs) => `  ${name}:\n    needs: [${needs}]\n    runs-on: x\n    steps: [{ run: a }]\n`;
  const model = parseWorkflows(workflow(job("a", "") + job("b", "a") + job("c", "a, b") + job("d", "a, b, c")));
  assert.deepEqual(arrows(model), ["0:start > a", "a > b", "b > c", "c > d"]);
  assert.equal(model.links.length, 7, "the list still has them");
});

test("steps in plain words", () => {
  const words = [
    [{ uses: "actions/checkout@v5" }, "Check out the code"], [{ uses: "actions/setup-python@v6", with: { "python-version": "3.13" } }, "Set up Python 3.13"],
    [{ uses: "docker/build-push-action@v6", with: { push: true } }, "Build and push a Docker image"], [{ uses: "./.github/actions/set-up-tools" }, "Set up tools"], [{ uses: "$/actions/hello-world" }, "Hello world"],
    [{ run: "set -e\n# why\nnpm test\nnpm run x" }, "npm test"], [{ name: "Mine", run: "x" }, "Mine"], [{ uses: "some-one/fancy-deploy@v1" }, "Fancy deploy"], [{ uses: "docker://alpine:3" }, "Run the container alpine:3"],
    [{ wait: ["a", "b"] }, "Wait for a and b"], [{ "wait-all": null }, "Wait for everything in the background"], [{ cancel: "db" }, "Stop db"], [{ run: "npm start", background: true }, "npm start (in the background)"], [null, "Empty step"], [{}, "Empty step"],
  ];
  words.forEach(([step, expected]) => assert.equal(stepWords(step), expected));
  const model = parseWorkflows(workflow("  a:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - run: one\n      - parallel:\n          - run: two\n          - run: three\n      - run: four\n"));
  assert.deepEqual(model.jobs[0].steps.map((step) => `${step.label} ${step.words} ${step.line}`), ["1 one 7", "2a two 9", "2b three 10", "3 four 11"]);
  assert.deepEqual(checkWorkflows(model), []);
});

test("conditions in plain words, unusual ones as they are written", () => {
  const cases = { "github.ref == 'refs/heads/main'": "Only on main", "${{ github.event_name == 'push' && github.ref == 'refs/heads/main' }}": "Only on push and on main", "startsWith(github.ref, 'refs/tags/')": "Only for tags", "always()": "Even after a failure", "${{ !cancelled() }}": "Even after a failure", "failure()": "Only after a failure", "(!cancelled() && failure())": "Only after a failure", "a || b": "Only if a || b", "inputs.x": "Only if inputs.x" };
  Object.entries(cases).forEach(([condition, expected]) => assert.equal(conditionWords(condition), expected, condition));
  assert.equal(conditionWords(undefined), "");
});

test("how often a matrix runs, with include and exclude as GitHub counts them", () => {
  const runs = (matrix) => matrixOf({ strategy: { matrix } }).runs;
  assert.equal(runs({ os: ["a", "b"], node: [1, 2, 3] }), 6);
  assert.equal(runs({ os: ["a", "b"], node: [1, 2, 3], exclude: [{ os: "a", node: 1 }] }), 5);
  // The example of GitHub's documentation: four combinations, one entry that only adds, one that stands alone twice.
  assert.equal(runs({ fruit: ["apple", "pear"], animal: ["cat", "dog"], include: [{ color: "green" }, { color: "pink", animal: "cat" }, { fruit: "apple", shape: "circle" }, { fruit: "banana" }, { fruit: "banana", animal: "cat" }] }), 6);
  assert.equal(runs({ include: [{ a: 1 }, { a: 2 }] }), 2);
  assert.equal(runs("${{ fromJSON(x) }}"), null);
  assert.equal(runs({ os: "${{ x }}" }), null);
  assert.equal(matrixOf({}).runs, 1);
});

test("several workflows: one calls another, one starts after another", async () => {
  const file = (name, text) => ({ name, size: text.length, text: async () => text });
  const job = "    runs-on: ubuntu-latest\n    steps: [{ run: a }]\n";
  const joined = await joinWorkflowFiles([
    file("notes.md", "x"), file("release.yml", `name: Release\non: { workflow_run: { workflows: [CI], types: [completed] } }\njobs:\n  ship:\n${job}`),
    file("ci.yml", `---\nname: CI\non: push\njobs:\n  tests:\n    uses: ./.github/workflows/tests.yaml\n`), file("tests.yaml", `on: workflow_call\njobs:\n  unit:\n${job}`),
  ]);
  assert.deepEqual([joined.count, joined.skipped], [3, ["notes.md"]]);
  const model = parseWorkflows(joined.text);
  assert.deepEqual(model.errors, []);
  assert.deepEqual(model.workflows.map((item) => [item.name, item.file]), [["CI", "ci.yml"], ["Release", "release.yml"], ["tests.yaml", "tests.yaml"]]);
  assert.deepEqual(model.links.filter((link) => ["call", "after"].includes(link.kind)).map((link) => `${link.from} ${link.kind} ${link.to}`), ["0:job:tests call 2:start", "0:start after 1:start"]);
  const tour = assertReadable(buildWorkflowScene(model));
  assert.match(tour[0].text, /3 workflows with 3 jobs/);
  await assert.rejects(joinWorkflowFiles([file("a.txt", "")]), /\.github\/workflows/);
});

test("the checks find mistakes and risks, each at its line", () => {
  const job = (body) => workflow(`  a:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n${body}`);
  assert.equal(messages(job("      - uses: actions/checkout@v5\n")), "");
  assert.match(messages(job('      - run: echo "${{ github.event.pull_request.title }}"\n')), /warning a:8 Text from strangers/);
  assert.equal(messages(job('      - run: echo "$TITLE"\n        env:\n          TITLE: ${{ github.event.pull_request.title }}\n')), "");
  assert.match(messages(job("      - uses: actions/upload-artifact@v3\n")), /no longer works/);
  assert.equal(messages(job("      - uses: actions/upload-artifact@v4\n")), "");
  assert.match(messages(job("      - uses: some/thing@main\n")), /newest state/);
  assert.match(messages(job("      - name: x\n")), /error a:8 A step does nothing/);
  assert.match(messages(job("      - uses: $/x@v1\n")), /has a version/);
  assert.match(messages(job("      - run: a\n        env:\n          API_TOKEN: abcdef123\n")), /written in the file/);
  assert.match(messages(workflow("  a:\n    needs: b\n    runs-on: macos-13\n    steps: [{ run: a }]\n")), /error a:5 Waits for a job that does not exist: b[\s\S]*macos-13, which GitHub no longer offers/);
  assert.match(messages(workflow("  a:\n    needs: b\n    runs-on: x\n    steps: [{ run: a }]\n  b:\n    needs: a\n    runs-on: x\n    steps: [{ run: a }]\n")), /Waits for itself/);
  assert.match(messages("on: pull_request_target\npermissions: write-all\njobs:\n  a:\n    runs-on: x\n    steps:\n      - uses: actions/checkout@v5\n        with: { ref: '${{ github.event.pull_request.head.sha }}' }\n"), /change everything[\s\S]*code from strangers/);
  assert.match(messages("jobs:\n  a:\n    steps: []\n"), /never starts[\s\S]*no runs-on/);
});

test("text that is no workflow, or half of one, does no harm", () => {
  for (const text of ["", "a", "- a\n- b", "on:", "jobs:", "jobs: 5", "on: push\njobs:\n  a:", "on: push\njobs:\n  a: 3\n  b:\n    needs: [a, 7]\n    steps: 4", "on: [push\njobs", "a: *b", "on: { schedule: 5, push: [1] }\njobs: { a: { steps: [1, null, { with: 3, uses: 5 }], strategy: { matrix: 3 }, environment: 4, runs-on: { group: x } } }", "on: push\njobs:\n  a:\n    needs: a\n    steps: [{ run: x }]", ...Array.from({ length: 30 }, (_, i) => WORKFLOW_STARTER.slice(0, i * 70))]) {
    const model = parseWorkflows(text);
    checkWorkflows(model);
    assertReadable(buildWorkflowScene(model));
    assert.equal(colourYaml(text).map((line) => line.map((piece) => piece.text).join("")).join("\n"), text);
  }
});

test("a large workflow is drawn quickly", () => {
  const jobs = Array.from({ length: 80 }, (_, i) => `  j${i}:\n    needs: [${i ? [...new Set([Math.floor(i / 3), Math.floor(i / 2), i - 1])].filter((n) => n < i).map((n) => `j${n}`).join(", ") : ""}]\n    runs-on: x\n    steps: [{ run: a }]\n`).join("");
  const wide = Array.from({ length: 40 }, (_, i) => `  w${i}:\n    needs: [${i > 25 ? "w1, w2, w3, w4" : i > 3 ? `w${i % 4}` : ""}]\n    runs-on: x\n    steps: [{ run: a }]\n`).join("");
  const started = performance.now();
  buildWorkflowScene(parseWorkflows(workflow(jobs)));
  assertReadable(buildWorkflowScene(parseWorkflows(workflow(wide))));
  assert.ok(performance.now() - started < 8000);
});

test("the colours keep scripts apart from keys", () => {
  const [, script, after] = colourYaml("- run: |\n    a: b\n  name: 5");
  assert.deepEqual(script, [{ text: "    a: b", className: "docker-yaml-string" }]);
  assert.deepEqual(after.slice(1).map((piece) => piece.className), ["docker-yaml-key", "docker-yaml-punctuation", "docker-yaml-number"]);
});

test("the GitHub Actions studio can be found where the others are", async () => {
  const [app, tools, commands, studio, shared, frame] = await Promise.all(["src/App.jsx", "src/components/app/MoreTools.jsx", "src/features/commands/commandRegistry.js", "src/features/actions-studio/ui/ActionsStudio.jsx", "src/features/devops/devopsStudio.js", "src/features/devops/TextStudio.jsx"].map(read));
  assert.match(app, /const ActionsStudio = lazy\(/);
  assert.match(app, /setActionsStudioOpen\(id === "actions"\)/);
  assert.match(tools, /\["actions", "GitHub Actions Studio"/);
  assert.match(commands, /openActionsStudio\?\.\(\)/);
  assert.match(studio, /id: "actions"/);
  assert.match(shared, /\["actions", "GitHub Actions"\]/);
  assert.ok(frame.includes("if (text !== starter || readStudioDraft(id) !== null) writeStudioDraft(id, text);"));
});
