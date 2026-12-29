import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  diagramTabName, isDevOpsStudio, isDrawingTab, offsetBesideDrawing, offsetInPlace, replaceKubernetesDiagram, readStudioDraft, suggestionPlacement, writeStudioDraft,
} from "../src/features/devops/devopsStudio.js";
import { composeServiceType } from "../src/features/docker-compose/composeServiceType.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const memory = () => { const map = new Map(); return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }; };
const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("full"); } };

test("a diagram never lands on what is already drawn", () => {
  assert.deepEqual(offsetBesideDrawing([130, 90, 900, 700], null), [0, 0], "empty canvas");
  assert.deepEqual(offsetBesideDrawing([130, 90, 900, 700], [1000, 0, 1200, 50]), [0, 0], "free spot");
  const drawing = [0, 0, 500, 400];
  const [dx, dy] = offsetBesideDrawing([130, 90, 900, 700], drawing);
  assert.ok(130 + dx > drawing[2]);
  assert.equal(90 + dy, drawing[1], "tops line up");
});

test("the YAML of each studio is kept on its own, and blocked storage is not an error", () => {
  const store = memory();
  assert.equal(readStudioDraft("docker", store), null);
  assert.equal(writeStudioDraft("docker", "services: {}", store), true);
  writeStudioDraft("kubernetes", "", store);
  assert.equal(readStudioDraft("docker", store), "services: {}");
  assert.equal(readStudioDraft("kubernetes", store), "", "a cleared editor stays cleared");
  assert.equal(readStudioDraft("docker", blocked), null);
  assert.equal(writeStudioDraft("docker", "x", blocked), false);
});

test("drafts can hold passwords, so they stay in this browser tab", async () => {
  const source = await read("src/features/devops/devopsStudio.js");
  assert.match(source, /readStudioDraft\(id, store = storage\("sessionStorage"\)\)/);
  assert.match(source, /writeStudioDraft\(id, text, store = storage\("sessionStorage"\)\)/);
});

test("only a known studio opens", () => {
  assert.equal(isDevOpsStudio("sql"), true);
  assert.equal(isDevOpsStudio("ansible"), false);
  assert.equal(isDevOpsStudio(null), false);
});

test("diagrams go on canvas tabs only", () => {
  for (const type of ["canvas", "system-design", "frames", undefined]) assert.equal(isDrawingTab({ type }), true, String(type));
  for (const type of ["pages", "thinking", "markdown", "network"]) assert.equal(isDrawingTab({ type }), false, type);
  assert.equal(isDrawingTab(undefined), false);
});

test("a diagram's tab is named after the project, and no two tabs get the same name", () => {
  assert.equal(diagramTabName(" shop ", "Compose diagram", []), "shop");
  assert.equal(diagramTabName("", "Compose diagram", [{ name: "Canvas 1" }]), "Compose diagram");
  assert.equal(diagramTabName("shop", "x", [{ name: "shop" }, { name: "shop 2" }]), "shop 3");
});

test("the list chooses where the diagram goes, and the button names that place: a new tab or any open canvas tab", async () => {
  const actions = await read("src/features/devops/DiagramActions.jsx");
  assert.match(actions, /name: "New tab", checked: !tab/, "a new tab is the first choice and the default");
  assert.match(actions, /onPick=\{setChosen\}/, "choosing a tab draws nothing yet");
  assert.match(actions, /onClick=\{\(\) => \(comparing \? comparing\.draw : onCreate\)\(tab \? tab\.id : NEW_TAB\)\}/);
  assert.match(actions, /tab\.updates \? "Update" : verb\} <span>\{tab\.name\}<\/span>/);
  // One pair of buttons: on "Compare" those of the studio draw the comparison, so the view has none of its own.
  const compare = await read("src/features/devops/compare/StudioCompare.jsx");
  assert.doesNotMatch(compare, /<DiagramActions /);
  assert.match(compare, /onReady\(ready \? \{ draw/);
  for (const file of ["devops/TextStudio", "docker-compose/ui/DockerComposeStudio", "kubernetes-studio/ui/KubernetesStudio", "sql-studio/ui/SqlStudio"]) {
    const studio = await read(`src/features/${file}.jsx`);
    assert.match(studio, /comparing=\{\w+ === "compare" \? comparing \|\| \{\} : null\}/);
    assert.match(studio, /onReady=\{setComparing\}/);
  }
  for (const [file, prefix] of [["docker-compose/ui/DockerComposeStudio", "docker-studio"], ["kubernetes-studio/ui/KubernetesStudio", "k8s-studio"]]) {
    assert.match(await read(`src/features/${file}.jsx`), new RegExp(`<DiagramActions prefix="${prefix}"`));
  }
  const app = await read("src/App.jsx");
  assert.equal(app.match(/diagramTabs=\{studioTabs\}/g).length, 5);
  assert.match(app, /canvasTabs\.filter\(\(tab\) => isDrawingTab\(tab\)/);
  assert.match(app, /!holds \|\| api\.getSceneElements\(\)\.length/, "never drawn before the tab's own drawing is there");
  assert.match(app, /createComposeDiagram = useCallback\(async \(composeDocument, \{ target = "tab" \}/);
});

test("updating a Kubernetes diagram takes the old one away whole and leaves the rest alone", () => {
  const card = (id, x) => ({ id, type: "rectangle", x, y: 10, width: 100, height: 50, version: 1, customData: { kubernetesManifestResource: { importedFromYaml: true, properties: { manifestResourceId: `r-${id}` } } } });
  const mine = { id: "mine", type: "rectangle", x: 0, y: 0, width: 5, height: 5, boundElements: [{ id: "link", type: "arrow" }, { id: "own", type: "arrow" }] };
  const elements = [mine, card("a", 100), card("b", 300),
    { id: "link", type: "arrow", customData: { kubernetesRelationship: { fromResourceId: "r-a", toResourceId: "r-b" } } },
    { id: "words", type: "text", containerId: "link" }, { id: "k8s-link-old", type: "arrow", startBinding: { elementId: "a" } }, { id: "own", type: "arrow" }];
  const { kept, replacedBounds } = replaceKubernetesDiagram(elements);
  assert.deepEqual(kept.filter((element) => !element.isDeleted).map((element) => element.id), ["mine", "own"]);
  assert.deepEqual(kept[0].boundElements, [{ id: "own", type: "arrow" }]);
  assert.deepEqual(replacedBounds, [100, 10, 400, 60]);
  assert.deepEqual(replaceKubernetesDiagram([mine]), { kept: [mine], replacedBounds: null });
  assert.deepEqual(offsetInPlace([0, 0, 50, 50], replacedBounds), [100, 10]);
  assert.equal(offsetInPlace([0, 0, 50, 50], replacedBounds, [[120, 20, 130, 30]]), null, "something is in the way");
  assert.equal(offsetInPlace([0, 0, 50, 50], null), null);
});

test("suggestions open above the line when there is no room under it", () => {
  assert.equal(suggestionPlacement(12, 33, 600).top, 33);
  const low = suggestionPlacement(560, 581, 600);
  assert.deepEqual([low.top, low.bottom], ["auto", 40]);
  assert.equal(suggestionPlacement(60, 81, 180).maxHeight, 96, "a small editor still shows a few");
});

test("common images get the right kind of icon", () => {
  assert.equal(composeServiceType("web", { image: "nginx:1.27" }), "web");
  assert.equal(composeServiceType("db", { image: "postgres:17" }), "database");
  assert.equal(composeServiceType("jobs", { image: "me/worker" }), "worker");
});

test("both studios can be found: + menu, welcome screen, links from their pages, and each other", async () => {
  const [tabs, app, docker, k8s, dockerPage, k8sPage] = await Promise.all([
    "src/components/app/CanvasTabs.jsx", "src/App.jsx", "src/features/docker-compose/ui/DockerComposeStudio.jsx",
    "src/features/kubernetes-studio/ui/KubernetesStudio.jsx", "public/docker-compose-visualizer/index.html", "public/kubernetes-visualizer/index.html",
  ].map(read));
  assert.match(tabs, /onCreate\?\.\(\{ type: "studio", mode: studio \}\)/);
  assert.match(app, /options\?\.type === "studio"\) \{ openDevOpsStudio\(options\.mode\)/);
  assert.match(await read("src/features/workspace/welcomeChoices.js"), /DEVOPS_STUDIOS\.map\(\(\[mode, label, description\]\)/, "one button for each on the welcome screen");
  assert.match(app, /isDevOpsStudio\(mode\)\) \{ openDevOpsStudio\(mode\)/);
  assert.match(app, /searchParams\.get\("studio"\)/);
  assert.match(docker, /<StudioSwitch active="docker"/);
  assert.match(k8s, /<StudioSwitch active="kubernetes"/);
  assert.match(dockerPage, /href="\/\?editor=1&amp;studio=docker"/);
  assert.match(k8sPage, /href="\/\?editor=1&amp;studio=kubernetes"/);
});

test("studio colours follow the app's theme", async () => {
  const [shared, docker, k8s] = await Promise.all([
    read("src/features/devops/devops-studio.css"), read("src/features/docker-compose/ui/docker-compose-studio.css"), read("src/features/kubernetes-studio/ui/kubernetes-studio.css"),
  ]);
  assert.match(shared, /\.app\.theme-dark :is\(\.docker-studio-overlay, \.k8s-studio-overlay\) \{/);
  for (const css of [docker, k8s]) assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i, "no fixed colour in a studio's own sheet");
});

test("a studio shows its own name only; the others wait in a list", async () => {
  const source = await read("src/features/devops/StudioSwitch.jsx");
  assert.match(source, /others = DEVOPS_STUDIOS\.filter\(\(\[id\]\) => id !== active\)/);
  assert.match(source, /<StudioMenu items=\{others\}/);
  assert.match(source, /<StudioGlyph studio=\{active\} \/><span>\{name\}<\/span>/);
});
