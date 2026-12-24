import test from "node:test";
import assert from "node:assert/strict";
import { buildComposeScene, composeFacts } from "../src/features/docker-compose/composeDiagramScene.js";
import { attachArrows } from "../src/features/devops/diagramParts.js";
import { planComposeDiagram } from "../src/features/docker-compose/composeDiagramLayout.js";

const compose = {
  services: {
    web: { image: "nginx:1.27", ports: ["8080:80"], depends_on: { api: { condition: "service_healthy" } }, networks: ["frontend"] },
    api: { build: { context: "./api" }, depends_on: ["database"], networks: ["frontend", "backend"], environment: { NODE_ENV: "production" } },
    database: { image: "postgres:17", networks: ["backend"], volumes: ["database-data:/var/lib/postgresql/data"] }
  },
  networks: { frontend: {}, backend: {} },
  volumes: { "database-data": {} }
};
test("dependency arrows follow web to api to database from left to right", () => {
  const plan = planComposeDiagram(compose);
  assert.ok(plan.positions.get("web").x < plan.positions.get("api").x);
  assert.ok(plan.positions.get("api").x < plan.positions.get("database").x);
  assert.deepEqual(plan.edges, [{ from: "web", to: "api" }, { from: "api", to: "database" }]);
});
test("networks and named volumes record actual service membership", () => {
  const plan = planComposeDiagram(compose);
  assert.deepEqual(plan.resources.find((item) => item.name === "frontend").members, ["web", "api"]);
  assert.deepEqual(plan.resources.find((item) => item.name === "backend").members, ["api", "database"]);
  assert.deepEqual(plan.resources.find((item) => item.name === "database-data").members, ["database"]);
});
test("environment values are counted, never shown, and long names are cut to fit the card", () => {
  const long = "a-service-with-a-name-that-is-much-too-long-for-its-card";
  assert.ok(buildComposeScene({ services: { [long]: { image: "x" } } }).skeleton.some((element) => element.text?.startsWith("a-service") && element.text.endsWith("…")));
  const details = composeFacts({ image: "registry.example.com/very/very/very/long/image-name:production", environment: { SECRET_TOKEN: "do-not-render" } });
  assert.deepEqual(details, ["image-name:production", "1 variable"]);
  assert.ok(!details.join(" ").includes("do-not-render"));
});
test("cycles and absent dependencies do not crash layout", () => {
  const plan = planComposeDiagram({ services: { a: { depends_on: ["b", "missing"] }, b: { depends_on: ["a"] } } });
  assert.equal(plan.positions.size, 2);
  assert.equal(plan.edges.length, 2);
});

test("resource nodes are positioned close to members and inside project bounds", () => {
  const plan = planComposeDiagram(compose);
  for (const resource of plan.resources) {
    const pos = plan.resourcePositions.get(resource.kind + ":" + resource.name);
    assert.ok(pos && pos.y >= plan.top + plan.cardHeight);
    assert.ok(pos.x + plan.resourceWidth <= plan.left + plan.width);
    assert.ok(pos.y + plan.resourceHeight <= plan.top + plan.height);
  }
});
test("the drawing uses explicit text and light colours: the canvas itself turns them dark in dark mode", () => {
  const { skeleton, files } = buildComposeScene(compose);
  const texts = skeleton.filter((element) => element.type === "text");
  assert.ok(texts.every((element) => element.fontFamily === 4 && element.strokeColor));
  assert.ok(skeleton.every((element) => !element.label), "no shape labels, whose colour follows the theme");
  assert.ok(files.every((file) => file.dataURL.startsWith("data:image/svg+xml,")), "icons need no download");
  assert.ok(skeleton.every((element) => element.customData.composeDiagram), "tagged, so the board is recognised as Compose");
});

test("arrows are attached to the service cards, and two diagrams on one canvas share no ids", () => {
  const [first, second] = [buildComposeScene(compose), buildComposeScene(compose)].map((scene) => attachArrows(scene.skeleton, scene.ties));
  const ids = new Set(first.map((element) => element.id).filter(Boolean));
  const arrows = first.filter((element) => element.type === "arrow");
  assert.ok(arrows.length && arrows.every((arrow) => ids.has(arrow.startBinding.elementId) && ids.has(arrow.endBinding.elementId)));
  assert.ok(second.every((element) => !element.id || !ids.has(element.id)));
});

test("a service declared without a body still gets a card", () => {
  assert.ok(buildComposeScene({ services: { web: null } }).skeleton.some((element) => element.text === "web"));
});

test("project boundary has safe clearance below every resource", () => {
  const plan = planComposeDiagram(compose);
  const boundaryBottom = plan.top - 90 + plan.height;
  for (const resource of plan.resources) {
    const pos = plan.resourcePositions.get(resource.kind + ":" + resource.name);
    assert.ok(pos.y + plan.resourceHeight + 20 < boundaryBottom);
  }
});
test("card geometry is compact and storage has its own lower row", () => {
  const plan = planComposeDiagram(compose);
  assert.ok(plan.cardHeight <= 120);
  assert.ok(plan.resourcePositions.get("VOLUME:database-data").y > plan.resourcePositions.get("NETWORK:backend").y);
});
