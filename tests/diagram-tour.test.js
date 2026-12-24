import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { arrowPath, boundsAround, findTours, litElements, presentSteps, resourcesOnCards, stepAbout } from "../src/features/diagram-tour/tourScene.js";
import { count, listOf, readingTime } from "../src/features/diagram-tour/tourWords.js";
import { buildComposeScene } from "../src/features/docker-compose/composeDiagramScene.js";
import { kubernetesTour } from "../src/features/kubernetes-studio/kubernetesTour.js";
import { buildSqlScene } from "../src/features/sql-studio/sqlDiagramScene.js";
import { parseSqlSchema } from "../src/features/sql-studio/sqlSchema.js";
import { SQL_STARTER } from "../src/features/sql-studio/sqlStarter.js";

const tourOf = (skeleton) => skeleton.find((element) => element.customData?.tour)?.customData.tour;
const resource = (kind, name, spec, extra = {}) => ({ id: `${kind}/${name}`, kind, name, namespace: "shop", manifest: { kind, metadata: { name, namespace: "shop" }, spec, ...extra } });
const template = (labels, spec = {}) => ({ metadata: { labels }, spec: { containers: [{ name: "main", image: "nginx:1.27", ...spec }] } });

test("the words: lists, counts and reading time", () => {
  assert.equal(listOf(["a"]), "a");
  assert.equal(listOf(["a", "b", "b", "c"]), "a, b and c");
  assert.equal(listOf(["a", "b", "c", "d", "e", "f", "g", "h"], 3), "a, b, c and 5 more");
  assert.equal(count(1, "table"), "1 table");
  assert.equal(readingTime("short"), 5000);
  assert.ok(readingTime("word ".repeat(30)) > 12000);
});

test("a database tour names every card it shows, and the arrows between them exist", () => {
  const { skeleton, ties } = buildSqlScene(parseSqlSchema(SQL_STARTER));
  const steps = tourOf(skeleton);
  const ids = new Set(skeleton.map((element) => element.id).filter(Boolean));
  const pairs = new Set(ties.map((tie) => `${tie.from}>${tie.to}`));
  assert.ok(steps.length > 5);
  for (const step of steps) {
    assert.ok(step.text.length > 20 && !/undefined|NaN|null|\s\s/.test(step.text), step.text);
    step.show.forEach((id) => assert.ok(ids.has(id), id));
    step.links.forEach((pair) => assert.ok(pairs.has(pair.join(">")), pair.join(">")));
  }
  assert.equal(skeleton.filter((element) => element.customData?.tour).length, 1);
  assert.match(steps.find((step) => step.title === "customers").text, /many rows in addresses and orders/);
  assert.match(steps.find((step) => step.title === "order_items").text, /connects orders and products/);
});

test("tables without any link have no tour", () => {
  assert.equal(tourOf(buildSqlScene(parseSqlSchema("create table a (id int); create table b (id int);")).skeleton), undefined);
});

test("a Compose tour says what a service waits for, opens and keeps", () => {
  const { skeleton } = buildComposeScene({
    name: "shop", volumes: { data: {} },
    services: {
      web: { image: "nginx:1.27", ports: ["127.0.0.1:8080:80", { published: 8443, target: 443 }, "9000"], depends_on: ["api"] },
      api: { build: "./api", depends_on: { db: { condition: "service_healthy" }, migrate: { condition: "service_completed_successfully" } } },
      migrate: { build: { context: "./db" } }, db: { image: "postgres:16", volumes: ["data:/var/lib/postgresql/data"] }, odd: null,
    },
  });
  const steps = tourOf(skeleton);
  const about = (title) => steps.find((step) => step.title === title);
  assert.match(about("web").text, /Open on port 8080 and 8443 of your computer\. Starts once api has started\./);
  assert.match(about("api").text, /Built from the code in \.\/api\. Starts once db is healthy and migrate has finished\./);
  assert.match(about("db").text, /kept in the volume data/);
  assert.equal(about("db").show.length, 2);
  assert.match(steps.at(-1).text, /^First .*db.*, then api, then web/);
});

const shop = [
  { id: "ns", kind: "Namespace", name: "shop", namespace: "default", manifest: { kind: "Namespace", metadata: { name: "shop" } } },
  resource("Ingress", "door", { rules: [{ host: "shop.example", http: { paths: [{ backend: { service: { name: "web" } } }] } }] }),
  resource("Service", "web", { selector: { app: "web" } }),
  resource("Service", "lost", { selector: { app: "nobody" } }),
  resource("Deployment", "web", { replicas: 1, template: template({ app: "web" }, { envFrom: [{ configMapRef: { name: "settings" } }] }) }),
  resource("ConfigMap", "settings", undefined, { data: {} }),
  resource("HorizontalPodAutoscaler", "web", { minReplicas: 2, maxReplicas: 9, scaleTargetRef: { kind: "Deployment", name: "web" } }),
  resource("Pod", "one", { containers: [{ image: "busybox:1.36" }] }), resource("Pod", "two", { containers: [{ image: "busybox:1.36" }] }),
];

test("a Kubernetes tour follows the traffic, then what the workload needs", () => {
  const steps = kubernetesTour(shop);
  assert.deepEqual(steps.map((step) => `${step.kicker}: ${step.title}`), ["Kubernetes: The whole picture", "Ingress: door", "Deployment: web", "Pod: 2 on their own", "Not connected: lost"]);
  assert.match(steps[1].text, /requests for shop\.example and passes them to the Service web\./);
  assert.match(steps[2].text, /runs 1 copy of nginx:1\.27\. Others reach it through the Service web\..*from the ConfigMap settings\..*between 2 and 9 copies/);
  assert.deepEqual(steps[2].show, ["Deployment/web", "Service/web", "ConfigMap/settings", "HorizontalPodAutoscaler/web"]);
  assert.deepEqual(kubernetesTour([]), []);
  // Every resource but the namespace comes up somewhere.
  assert.equal(new Set(steps.flatMap((step) => step.show)).size, shop.length - 1);
});

const box = (id, x, extra = {}) => ({ id, type: "rectangle", x, y: 0, width: 100, height: 50, groupIds: [], ...extra });
const arrow = (id, from, to) => ({ id, type: "arrow", x: 100, y: 25, points: [[0, 0], [50, 0], [50, 60], [100, 60]], startBinding: { elementId: from }, endBinding: { elementId: to }, groupIds: [] });

test("tours are found once each, and only while their cards are there", () => {
  const tour = [{ title: "All", text: "", show: [], links: [] }, { title: "a", text: "", show: ["a", "b"], links: [["a", "b"]] }];
  const frame = box("frame", -20, { customData: { tour } });
  const canvas = [frame, box("a", 0), box("b", 200), arrow("ab", "a", "b"), arrow("ba", "b", "a")];
  assert.deepEqual(findTours(canvas).map((found) => found.id), ["frame"]);
  assert.equal(findTours([...canvas, { ...frame, id: "copy" }]).length, 1);
  assert.equal(findTours([frame, { ...box("a", 0), isDeleted: true }]).length, 0);
  assert.deepEqual(presentSteps(tour, canvas.filter((element) => element.id !== "a"))[1].show, ["b"]);
  const lit = litElements(tour[1], canvas);
  assert.deepEqual([lit.cards.map((card) => card.id), lit.arrows.map((item) => item.id)], [["a", "b"], ["ab"]]);
  assert.deepEqual(boundsAround(lit), [0, 0, 300, 85]);
  assert.equal(boundsAround({ cards: [] }), null);
  assert.equal(stepAbout([{ show: ["b", "a"] }, { show: ["a"] }], "a"), 1);
  assert.equal(stepAbout([{ show: ["b", "a"] }], "a"), 0);
  assert.match(arrowPath(canvas[3], (x, y) => [x, y], 10), /^M100 25L140 25Q150 25 150 35L150 75Q150 85 160 85L200 85$/);
});

test("a Kubernetes diagram is read from the manifests on its cards, also in Kube Lab", () => {
  for (const key of ["kubernetesManifestResource", "kubernetesPracticeResource"]) {
    const data = ({ manifest, name, namespace }) => ({ customData: { [key]: { properties: { name, namespace }, manifest } } });
    const canvas = [box("k8s-box-1", 0, data(shop[0])), box("card", 10, data(shop[4])), { ...box("icon", 10, data(shop[4])), type: "image" }];
    assert.deepEqual(findTours(canvas).map((found) => [found.id, found.kind]), [["k8s-box-1", "kubernetes"]]);
    assert.deepEqual(resourcesOnCards(canvas).map((item) => [item.id, item.kind, item.name]), [["card", "Deployment", "web"]]);
    assert.equal(findTours(canvas.slice(0, 1)).length, 0);
  }
});

test("the player only ever changes the view", () => {
  const source = readFileSync(new URL("../src/components/app/DiagramTour.jsx", import.meta.url), "utf8");
  const updates = source.match(/updateScene\([^;]*/g);
  assert.equal(updates.length, 2);
  updates.forEach((update) => { assert.match(update, /captureUpdate: "NEVER"/); assert.doesNotMatch(update, /elements:/); });
});
