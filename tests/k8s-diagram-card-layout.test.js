import test from "node:test";
import assert from "node:assert/strict";
import { layoutDiagram } from "../src/features/devops/diagramLayout.js";
import { attachArrows, fitText, shortImage } from "../src/features/devops/diagramParts.js";
import { isKubernetesDiagramPart } from "../src/features/devops/devopsStudio.js";
import { productIcon } from "../src/features/devops/productIcons.js";
import { buildKubernetesScene, buildMissingArrows, kubernetesPartPatch } from "../src/features/kubernetes-studio/kubernetesDiagramScene.js";
import { scheduleWords } from "../src/features/kubernetes-studio/kubernetesFacts.js";

const make = (kind, name, spec = {}, more = {}) => ({
  id: `${kind}-${name}`, kind, name, namespace: "shop", apiVersion: "v1", manifest: { apiVersion: "v1", kind, metadata: { name }, spec, ...more }, ...(more.namespace ? { namespace: more.namespace } : {}),
});
const workload = (name, image, pod = {}) => make("Deployment", name, { replicas: 3, selector: { matchLabels: { app: name } }, template: { metadata: { labels: { app: name } }, spec: { containers: [{ name, image }], ...pod } } });
const shop = [
  make("Namespace", "shop"),
  make("Service", "web", { selector: { app: "web" }, ports: [{ port: 80, targetPort: 8080 }] }),
  workload("web", "registry.example.com/library/nginx:1.27", { volumes: [{ configMap: { name: "settings" } }], serviceAccountName: "web" }),
  make("ConfigMap", "settings", undefined, { data: { PASSWORD: "do-not-render" } }),
  make("ServiceAccount", "web"),
  make("StorageClass", "fast"),
];
const cardsIn = (skeleton) => new Map(skeleton.filter((item) => item.id?.startsWith("k8s-resource-")).map((item) => [item.customData.kubernetesManifestResource.properties.manifestResourceId, item]));
const boxesIn = (skeleton) => skeleton.filter((item) => item.id?.startsWith("k8s-box-"));
const inside = (a, b) => a.x > b.x && a.y > b.y && a.x + a.width < b.x + b.width && a.y + a.height < b.y + b.height;
const apart = (a, b) => a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height;

test("a namespace is a box around its resources, and what the whole cluster shares stands outside it", () => {
  const { skeleton } = buildKubernetesScene(shop);
  const cards = cardsIn(skeleton);
  const [namespace, cluster] = boxesIn(skeleton);
  assert.equal(cards.size, 5, "the namespace itself is the box, not a card");
  assert.equal(namespace.customData.kubernetesManifestResource.manifest.kind, "Namespace", "its manifest is kept for export and Inspect");
  for (const [id, card] of cards) assert.ok(inside(card, id === "StorageClass-fast" ? cluster : namespace), id);
  assert.ok(apart(namespace, cluster));
  const list = [...cards.values()];
  list.forEach((card, i) => list.slice(i + 1).forEach((other) => assert.ok(apart(card, other), "cards never overlap")));
});

test("all words are in Kalam, and values of a ConfigMap or Secret are never drawn", () => {
  const { skeleton } = buildKubernetesScene(shop);
  const texts = skeleton.filter((item) => item.type === "text");
  assert.ok(texts.every((item) => item.fontFamily === 4));
  assert.ok(!texts.some((item) => item.text.includes("do-not-render")));
  assert.ok(texts.some((item) => item.text === "nginx:1.27\n3 replicas"));
  assert.ok(skeleton.every((item) => !item.label), "arrows carry no words");
});

test("one arrow for each connection, tied to its cards, none for what the box shows", () => {
  const { skeleton, ties } = buildKubernetesScene(shop);
  const cards = cardsIn(skeleton);
  const arrows = skeleton.filter((item) => item.type === "arrow");
  assert.equal(arrows.length, 3);
  assert.ok(arrows.every((item) => item.id.startsWith("k8s-link-") && !item.customData.kubernetesRelationship), "that mark would block undo");
  const done = attachArrows(skeleton, ties);
  const first = done.find((item) => item.id === ties[0].id);
  assert.equal(first.startBinding.elementId, cards.get("Service-web").id);
  assert.deepEqual(first.startBinding.fixedPoint, [1, 0.5]);
  assert.ok(done.find((item) => item.id === cards.get("Service-web").id).boundElements.some((bound) => bound.id === first.id));
});

test("an update replaces every part, a Kube Lab drawing is not part of your manifests", () => {
  assert.ok(buildKubernetesScene(shop).skeleton.filter((item) => item.type !== "arrow").every(isKubernetesDiagramPart));
  assert.ok(!buildKubernetesScene(shop, { practice: true }).skeleton.some((item) => isKubernetesDiagramPart(item) || item.customData?.kubernetesManifestResource));
});

test("arrows go around cards in the columns they pass", () => {
  const card = (id, column) => ({ id, column, height: 100 });
  const links = [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "a", to: "c" }, { from: "a", to: "gone" }];
  const { cards, paths } = layoutDiagram([{ id: "box", header: 80, cards: [card("a", 0), card("b", 1), card("c", 2)] }], links);
  assert.equal(paths[3], null);
  const b = cards.get("b");
  paths[2].slice(1).forEach(([x, y], i) => {
    const [px, py] = paths[2][i];
    assert.ok(x === px || y === py, "right angles only");
    const hits = Math.max(x, px) > b.x && Math.min(x, px) < b.x + b.width && Math.max(y, py) > b.y && Math.min(y, py) < b.y + b.height;
    assert.ok(!hits, "not through the card between");
  });
});

test("a circle of connections, a loop and an empty box do not stop the layout", () => {
  const card = (id, column, under) => ({ id, column, height: 100, under });
  const plan = layoutDiagram([{ id: "x", header: 80, cards: [card("a", 0, "b"), card("b", 0, "a"), card("c", 1)] }, { id: "empty", header: 80, cards: [] }], [{ from: "a", to: "a" }, { from: "a", to: "c" }, { from: "c", to: "a" }]);
  assert.equal(plan.cards.size, 3);
  assert.ok([...plan.boxes.values()].every((box) => Object.values(box).every(Number.isFinite)));
});

test("an edited resource changes the words on its card, and its logo", () => {
  const { skeleton } = buildKubernetesScene(shop);
  const card = cardsIn(skeleton).get("Deployment-web");
  const part = (name) => skeleton.find((item) => item.customData?.kubernetesPart === name && item.customData.kubernetesManifestResource?.properties.manifestResourceId === "Deployment-web");
  const edited = { ...workload("shopfront", "redis:7") };
  assert.equal(kubernetesPartPatch(part("name"), edited, card).text, "shopfront");
  assert.equal(kubernetesPartPatch(part("details"), edited, card).text, "redis:7\n3 replicas");
  assert.deepEqual(kubernetesPartPatch(part("kind"), edited, card), {});
  assert.equal(kubernetesPartPatch(part("logo"), edited, card, "new").fileId, "new");
  assert.equal(kubernetesPartPatch(part("logo"), edited, card).isDeleted, true);
});

test("an arrow added by an edit runs from card to card where they stand now", () => {
  const at = (id, x, y) => ({ id, kind: "Service", element: { id: `card-${id}`, x, y, width: 100, height: 50 } });
  const { skeleton, ties } = buildMissingArrows([{ from: at("a", 0, 0), to: at("b", 300, 200), label: "routes to" }, { from: at("a", 0, 0), to: at("c", 10, 200), label: "uses" }]);
  assert.deepEqual([skeleton[0].x, skeleton[0].y, skeleton[0].points.at(-1)], [100, 25, [200, 200]]);
  assert.deepEqual([skeleton[1].x, skeleton[1].y, skeleton[1].points.at(-1)], [50, 50, [10, 150]]);
  assert.deepEqual([ties[0].from, ties[0].to], ["card-a", "card-b"]);
});

test("logos are recognised by the image's own name only", () => {
  assert.equal(productIcon("ghcr.io/bitnami/postgresql:17@sha256:abc").name, "PostgreSQL");
  assert.equal(productIcon("localhost:5000/nginx").id, "nginx");
  assert.equal(productIcon("nginx-exporter:1"), null);
  assert.equal(productIcon(undefined), null);
  assert.equal(shortImage("ghcr.io/me/shop/api:2.1@sha256:abc"), "api:2.1");
  assert.equal(fitText("abcdefghij", 10, 30, (text) => text.length * 5), "abcde…");
});

test("cards without connections stand in rows below the rest, quotas beside the title, all inside their box", () => {
  const pods = Array.from({ length: 11 }, (_, i) => make("Pod", `a-rather-long-pod-name-${i}`, { containers: [{ name: "x", image: "redis:7" }] }));
  for (const list of [[...shop, ...pods, make("ResourceQuota", "quota"), make("LimitRange", "limits")], [...pods, make("LimitRange", "limits")], [...shop, make("ResourceQuota", "quota")], [make("ResourceQuota", "quota")]]) {
    const { skeleton } = buildKubernetesScene(list);
    const cards = cardsIn(skeleton);
    const [box] = boxesIn(skeleton);
    const own = [...cards].filter(([id]) => id !== "StorageClass-fast").map(([, card]) => card);
    assert.equal(own.length, list.filter((item) => !["Namespace", "StorageClass"].includes(item.kind)).length);
    own.forEach((card, i) => { assert.ok(inside(card, box)); own.slice(i + 1).forEach((other) => assert.ok(apart(card, other))); });
    const loose = own.filter((card) => card.customData.iconName === "Pod");
    if (!loose.length) continue;
    const title = skeleton.find((item) => item.text === "Not connected");
    assert.ok(loose.every((card) => card.y > title.y));
    assert.ok(new Set(loose.map((card) => card.x)).size >= 3);
    assert.ok(skeleton.some((item) => item.text === "a-rather-long-pod-name-10"), "names are not cut off");
    assert.ok(own.filter((card) => /Quota|LimitRange/.test(card.customData.iconName)).every((card) => card.y - box.y < 40));
  }
});

test("an arrow to a card that hangs under another turns where the canvas would turn it", () => {
  const { cards, paths } = layoutDiagram([{ id: "box", header: 80, cards: [{ id: "a", column: 0, height: 112 }, { id: "b", column: 1, height: 64, under: "a" }] }], [{ from: "b", to: "a" }]);
  assert.equal(cards.get("b").x - paths[0][1][0], 42);
  assert.ok(paths[0][1][0] > cards.get("a").x);
});

test("cards that are almost level are made level", () => {
  const card = (id, column, height) => ({ id, column, height });
  const { paths } = layoutDiagram([{ id: "box", header: 80, cards: [card("a", 0, 112), card("b", 1, 92), card("c", 0, 112)] }], [{ from: "a", to: "b" }]);
  assert.equal(paths[0][0][1], paths[0].at(-1)[1]);
});

test("an edit keeps to the lines a short card has", () => {
  const pod = make("Pod", "one", { containers: [{ name: "x", image: "redis:7" }] });
  const { skeleton } = buildKubernetesScene([pod]);
  const card = cardsIn(skeleton).get("Pod-one");
  assert.equal(card.height, 92);
  const details = skeleton.find((item) => item.customData?.kubernetesPart === "details");
  assert.match(kubernetesPartPatch(details, { ...pod, kind: "DaemonSet", manifest: workload("one", "redis:8").manifest }, card).text, /^redis:8 · One on[^\n]*$/);
});

test("usual schedules are written in words", () => {
  const words = { "*/5 * * * *": "Every 5 minutes", "* * * * *": "Every minute", "0 * * * *": "Every hour", "0 */6 * * *": "Every 6 hours", "30 2 * * *": "Every day at 02:30", "0 9 * * 1": "Every Monday at 09:00", "0 0 1 * *": "Monthly on day 1 at 00:00", "@daily": "Every day", "*/7 * * * *": "Schedule */7 * * * *", "0 9 * * 1-5": "Schedule 0 9 * * 1-5", "61 9 * * *": "Schedule 61 9 * * *", "": "" };
  for (const [schedule, text] of Object.entries(words)) assert.equal(scheduleWords(schedule), text);
});
