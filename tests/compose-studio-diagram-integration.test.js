import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");

test("Compose Studio tab navigation and diagram generator coexist", async () => {
  const [studio, styles, app, planner, scene] = await Promise.all([
    read("src/features/docker-compose/ui/DockerComposeStudio.jsx"),
    read("src/features/docker-compose/ui/docker-compose-studio.css"),
    read("src/App.jsx"),
    read("src/features/docker-compose/composeDiagramLayout.js"),
    read("src/features/docker-compose/composeDiagramScene.js")
  ]);
  for (const tab of ["diagram", "services", "validation", "conversion"]) {
    assert.ok(studio.includes('workspaceTab === "' + tab + '"'), tab + " view must be present");
  }
  assert.match(studio, /aria-label="Dependency path explorer"/);
  assert.match(studio, /onCreateDiagram/);
  assert.match(studio, /<StudioTabs label="Docker Studio views"/);
  assert.match(styles, /docker-studio-resource-pane/);
  assert.match(app, /buildComposeScene\(composeDocument\)/);
  assert.match(scene, /planComposeDiagram\(composeDocument\)/);
  assert.match(scene, /layoutDiagram\(/);
  assert.match(planner, /resourcePositions/);
});

test("Services 2.0 keeps editable image field and accessible compact inspector", async () => {
  const [studio, styles] = await Promise.all([
    read("src/features/docker-compose/ui/DockerComposeStudio.jsx"),
    read("src/features/docker-compose/ui/docker-compose-studio.css")
  ]);
  assert.match(studio, /aria-label=\{"Service inspector for " \+ selectedService\}/);
  assert.match(studio, /docker-studio-inspector-grid/);
  assert.match(studio, /onBlur=\{\(event\) => updateSelectedServiceImage\(event\.target\.value\)\}/);
  assert.match(studio, /aria-pressed=\{selectedService === name\}/);
  assert.match(styles, /docker-studio-inspector-grid/);
});
