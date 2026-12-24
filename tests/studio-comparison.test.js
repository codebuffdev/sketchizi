import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildComparisonScene, STATUS_COLORS } from "../src/features/devops/compare/comparisonScene.js";
import { changeLines, valueChanges } from "../src/features/devops/compare/valueChanges.js";
import { compareCompose } from "../src/features/docker-compose/composeComparison.js";
import { buildComposeScene } from "../src/features/docker-compose/composeDiagramScene.js";
import { compareKubernetes } from "../src/features/kubernetes-studio/kubernetesComparison.js";
import { buildKubernetesScene } from "../src/features/kubernetes-studio/kubernetesDiagramScene.js";
import { compareSql } from "../src/features/sql-studio/sqlComparison.js";
import { buildSqlScene } from "../src/features/sql-studio/sqlDiagramScene.js";
import { SQL_STARTER } from "../src/features/sql-studio/sqlStarter.js";
import { compareTerraform } from "../src/features/terraform-studio/terraformComparison.js";
import { buildTerraformScene } from "../src/features/terraform-studio/terraformDiagramScene.js";
import { TERRAFORM_STARTER } from "../src/features/terraform-studio/terraformStarter.js";
import { compareWorkflows } from "../src/features/actions-studio/workflowComparison.js";
import { buildWorkflowScene } from "../src/features/actions-studio/workflowDiagramScene.js";
import { WORKFLOW_STARTER } from "../src/features/actions-studio/workflowStarter.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const kubernetesScene = ({ resources, links }, options) => buildKubernetesScene(resources, { ...options, links });
/** "changed service api: ~image: …; +…" for each item. */
const told = (comparison) => comparison.items.map((item) => `${item.status} ${item.kind} ${item.name}${item.notes.length ? `: ${item.notes.map((note) => note.sign + note.text).join("; ")}` : ""}`);
const links = (comparison, status) => [...comparison.links].filter(([, found]) => found === status).map(([pair]) => pair);

/** Every change is on the drawing in its colour, nothing overlaps, and the walkthrough names what exists. */
function drawn(build, comparison) {
  assert.equal(comparison.error, undefined);
  const scene = buildComparisonScene(build, comparison);
  const byId = new Map(scene.skeleton.filter((element) => element.id).map((element) => [element.id, element]));
  const cards = scene.skeleton.filter((element) => element.type === "rectangle" && element.groupIds?.length && element.strokeWidth !== 1);
  assert.equal(cards.length, comparison.cards.size);
  cards.forEach((a, i) => cards.slice(i + 1).forEach((b) => assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, "cards overlap")));
  Object.entries(STATUS_COLORS).forEach(([status, [line]]) => assert.equal(cards.filter((card) => card.strokeColor === line).length, [...comparison.cards.values()].filter((found) => found === status).length, status));
  scene.ties.forEach((tie) => [tie.id, tie.from, tie.to].forEach((id) => assert.ok(byId.has(id))));
  // Notes stay inside their card.
  scene.skeleton.filter((element) => element.type === "text" && element.groupIds).forEach((element) => { const card = cards.find((item) => item.groupIds[0] === element.groupIds[0]); assert.ok(element.y + element.fontSize <= card.y + card.height + 1); });
  assert.ok(scene.skeleton.every((element) => element.customData.comparison && Object.keys(element.customData).every((key) => ["comparison", "tour"].includes(key))), "no studio takes the drawing for one of its own");
  const tour = scene.skeleton.find((element) => element.customData.tour).customData.tour;
  tour.forEach((step) => { assert.ok(step.title && step.text); assert.ok(step.show.length || step === tour[0]); step.show.forEach((id) => assert.ok(byId.has(id))); step.links.flat().forEach((id) => assert.ok(byId.has(id))); });
  return { ...scene, tour, words: scene.skeleton.filter((element) => element.type === "text").map((element) => element.text) };
}

test("values: named things by their name, lists by what is new and gone, secrets never shown", () => {
  const lines = (a, b, options) => changeLines(a, b, options).map((line) => line.sign + line.text);
  assert.deepEqual(lines({ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 }), []);
  assert.deepEqual(lines({ c: [{ name: "x", v: 1 }, { name: "y", v: 1 }] }, { c: [{ name: "y", v: 2 }, { name: "z", v: 3 }] }), ["-c.x: name x, v 1", "~c.y.v: 1 → 2", "+c.z: name z, v 3"]);
  assert.deepEqual(lines({ p: ["80:80"] }, { p: ["81:80"] }), ["~p: 80:80 → 81:80"]);
  assert.deepEqual(lines({ p: ["a", "b"] }, { p: ["b", "c", "d"] }), ["-p: a", "+p: c", "+p: d"]);
  assert.deepEqual(lines({ r: [{ x: 1 }, { x: 2 }] }, { r: [{ x: 2 }, { x: 1 }, { x: 1 }] }), ["+r: x 1"]);
  assert.deepEqual(lines({ command: ["a", "b"] }, { command: ["b", "a"] }, { ordered: (path) => path[0] === "command" }), ["~command: a, b → b, a"]);
  assert.deepEqual(lines({ DB_PASSWORD: "one", URL: "postgres://me:abc@db/x", LOG: "a" }, { DB_PASSWORD: "two", URL: "postgres://me:def@db/x", LOG: "b", API_TOKEN: "zzz" }), ["~DB_PASSWORD changed (hidden)", "~URL changed (hidden)", "~LOG: a → b", "+API_TOKEN (hidden)"]);
  assert.deepEqual(lines({}, { env: { name: "x", DB_PASSWORD: "abc" } }).join().includes("abc"), false);
  assert.deepEqual(lines({ token: "${{ secrets.A }}" }, { token: "${{ secrets.B }}" }), ["~token: ${{ secrets.A }} → ${{ secrets.B }}"]);
  assert.deepEqual(lines({ image: "registry.example.com/shop/api:1" }, { image: "registry.example.com/shop/api:2" }), ["~image: …/api:1 → …/api:2"]);
  assert.deepEqual(lines({ t: "a\nb" }, { t: "a\nc" }), ["~t changed"]);
  assert.deepEqual(valueChanges(undefined, undefined), []);
});

test("Docker Compose", () => {
  const before = "services:\n  web:\n    image: nginx:1.27\n    ports: ['80:80']\n    depends_on: [api]\n  api:\n    image: shop/api:1\n    environment: [LOG=info, DB_PASSWORD=old]\n    depends_on: [db, cache]\n  db:\n    image: postgres:16\n    volumes: ['data:/var/lib/postgresql/data']\n  cache:\n    image: redis:7\nvolumes:\n  data: {}\nnetworks:\n  back: {}\n";
  const after = "services:\n  web:\n    depends_on:\n      api: { condition: service_started }\n    image: nginx:1.27\n    ports: ['80:80']\n  api:\n    image: shop/api:2\n    environment: { LOG: info, DB_PASSWORD: new }\n    depends_on: [db]\n  db:\n    image: postgres:16\n    volumes: ['data:/var/lib/postgresql/data']\n  jobs:\n    image: shop/api:2\n    depends_on: [db]\nvolumes:\n  data: {}\n";
  const comparison = compareCompose(before, after);
  assert.deepEqual(told(comparison), ["changed service api: ~image: shop/api:1 → shop/api:2; ~environment.DB_PASSWORD changed (hidden); -depends_on: cache", "added service jobs", "removed service cache", "removed network back"]);
  assert.deepEqual(links(comparison, "added"), ["service:jobs>service:db"]);
  assert.deepEqual(links(comparison, "removed"), ["service:api>service:cache"]);
  const { words, tour } = drawn(buildComposeScene, comparison);
  assert.ok(words.includes("~ image: shop/api:1 → shop/api:2") && words.includes("Added") && words.includes("Removed: network back") && words.includes("3 unchanged"));
  assert.ok(!JSON.stringify({ words, tour }).includes("old"), "no password in the drawing");
  assert.deepEqual(told(compareCompose(before, before)), []);
  assert.match(compareCompose("a: [", after).error, /^The old version: /);
});

test("Kubernetes", () => {
  const deployment = (name, image, replicas, extra = "") => `apiVersion: apps/v1\nkind: Deployment\nmetadata: { name: ${name}, namespace: shop }\nspec:\n  replicas: ${replicas}\n  selector: { matchLabels: { app: ${name} } }\n  template:\n    metadata: { labels: { app: ${name} } }\n    spec:\n      containers:\n        - name: ${name}\n          image: ${image}\n${extra}`;
  const service = (name) => `apiVersion: v1\nkind: Service\nmetadata: { name: ${name}, namespace: shop }\nspec: { selector: { app: ${name} }, ports: [{ port: 80 }] }\n`;
  const secret = (value) => `apiVersion: v1\nkind: Secret\nmetadata: { name: keys, namespace: shop }\nstringData: { plain: ${value} }\n`;
  const join = (...parts) => parts.join("---\n");
  const comparison = compareKubernetes(join(deployment("api", "api:1", 2), service("api"), deployment("old", "old:1", 1), service("old"), secret("abcdef")), join(service("api"), deployment("api", "api:2", 3, "          env:\n            - { name: LOG, value: debug }\n"), secret("ghijkl"), service("web"), deployment("web", "web:1", 1)));
  assert.deepEqual(told(comparison), ["changed Deployment api: ~replicas: 2 → 3; ~api.image: api:1 → api:2; +api.env: name LOG, value debug".replace("+api.env: name LOG, value debug", "+api.env"), "changed Secret keys: ~stringData.plain changed (hidden)", "added Service web", "added Deployment web", "removed Deployment old", "removed Service old"]);
  assert.equal(links(comparison, "added").length, 1);
  assert.equal(links(comparison, "removed").length, 1);
  assert.equal(comparison.same, 1);
  const { words } = drawn(kubernetesScene, comparison);
  assert.ok(words.includes("~ api.image: api:1 → api:2"));
  assert.ok(!words.join().includes("ghijkl"));
  // Written by the cluster into an export.
  assert.deepEqual(told(compareKubernetes(service("a"), service("a").replace("namespace: shop }", "namespace: shop, uid: x, resourceVersion: '5' }\nstatus: { a: 1 }"))), []);
});

test("SQL", () => {
  const after = `-- a comment does not count\n${SQL_STARTER}\nCREATE TABLE coupons (id int PRIMARY KEY, code text NOT NULL);`;
  assert.deepEqual(told(compareSql(SQL_STARTER, after)), ["added table coupons"]);
  const before = "CREATE TABLE users (id int PRIMARY KEY, email varchar(100), fax text, points int DEFAULT 0);\nCREATE TABLE posts (id int PRIMARY KEY, user_id int NOT NULL REFERENCES users(id));\nCREATE TABLE logs (id int, user_id int REFERENCES users(id));";
  const now = "CREATE TABLE public.users (id int NOT NULL, email varchar(255) NOT NULL UNIQUE, phone text, points int DEFAULT 10, PRIMARY KEY (id));\nCREATE TABLE posts (id int PRIMARY KEY, user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE);\nCREATE TABLE tags (id int PRIMARY KEY, post_id int NOT NULL REFERENCES posts(id));";
  const comparison = compareSql(before, now);
  assert.deepEqual(told(comparison), [
    "changed table users: ~email: varchar(100) → varchar(255); ~email: must be filled now; +phone text, may be empty; ~points default: 0 → 10; -fax text, may be empty; +unique (email)",
    "changed table posts: ~link user_id → users, on delete: no action → cascade", "added table tags", "removed table logs",
  ]);
  assert.deepEqual([links(comparison, "added"), links(comparison, "removed")], [["tags>posts"], ["logs>users"]]);
  drawn(buildSqlScene, comparison);
});

test("Terraform", () => {
  const variable = 'variable "size" { default = "db.t3.small" }\n';
  const base = `${variable}resource "aws_db_instance" "db" {\n  engine = "postgres"\n  instance_class = var.size\n  password = "hunter22"\n}\nresource "aws_lambda_function" "api" {\n  runtime = "nodejs20.x"\n  environment { variables = { DB = aws_db_instance.db.address } }\n}\nresource "aws_security_group" "web" {\n  ingress {\n    from_port = 443\n    to_port = 443\n  }\n}\n`;
  const next = base.replace("t3.small", "t3.large").replace("hunter22", "hunter33").replace("nodejs20.x", "nodejs22.x").replace("  ingress {", "  ingress {\n    from_port = 22\n    to_port   = 22\n  }\n  ingress {") + 'resource "aws_s3_bucket" "files" {}\n';
  const comparison = compareTerraform(base, next);
  assert.deepEqual(told(comparison), ["changed variable size: ~default: db.t3.small → db.t3.large", "changed RDS database db: ~password changed (hidden)", "changed Lambda function api: ~runtime: nodejs20.x → nodejs22.x", "changed Security group web: +ingress: from_port 22, to_port 22", "added S3 bucket files"]);
  assert.ok(comparison.items.find((item) => item.name === "web").card === null);
  const sized = compareTerraform(base, base.replace("t3.small", "t3.large"));
  assert.match(told(sized).join("\n"), /changed \S.* db: ~.*db\.t3\.small.* → .*db\.t3\.large/, "a variable changes the resource that uses it");
  const { words } = drawn(buildTerraformScene, comparison);
  assert.ok(words.some((text) => /^Changed: Security group web/.test(text)) && !words.join().includes("hunter"));
  const [half] = [TERRAFORM_STARTER.split(/\n(?=resource )/)].map((blocks) => blocks.filter((_, i) => i % 3).join("\n"));
  drawn(buildTerraformScene, compareTerraform(TERRAFORM_STARTER, half));
  drawn(buildTerraformScene, compareTerraform(half, TERRAFORM_STARTER));
});

test("GitHub Actions", () => {
  const after = WORKFLOW_STARTER.replace("name: Shop CI", "name: Shop pipeline").replace("  pull_request:\n", "").replace("node-version: 22", "node-version: 24").replace("actions/checkout@v5", "actions/checkout@v6").replace("      - run: npm run build", "      - run: npm run typecheck\n      - run: npm run build")
    .replace(/\n {2}lint:/, "\n  scan:\n    runs-on: ubuntu-latest\n    needs: build\n    steps:\n      - run: npm audit\n\n  lint:").replace(/\n {2}staging:[\s\S]*?(?=\n {2}production:)/, "").replace(/needs: staging/, "needs: build");
  const comparison = compareWorkflows(WORKFLOW_STARTER, after);
  const lines = told(comparison);
  assert.match(lines[0], /^changed workflow Shop pipeline: -starts with: Pull request; ~name: Shop CI → Shop pipeline$/);
  assert.ok(lines.includes("added job scan") && lines.includes("removed job Deploy to staging"));
  assert.match(lines.find((line) => line.startsWith("changed job lint")), /~actions\/checkout: v5 → v6.*node-version: 22 → 24/);
  assert.match(lines.find((line) => line.startsWith("changed job build")), /\+step: npm run typecheck/);
  assert.match(lines.find((line) => line.startsWith("changed job Deploy to production")), /waits for: staging → build/);
  assert.deepEqual(links(comparison, "removed"), ["0:job:build>0:job:staging", "0:job:staging>0:job:production"]);
  assert.deepEqual(links(comparison, "added"), ["0:job:build>0:job:scan", "0:job:build>0:job:production"]);
  drawn(buildWorkflowScene, comparison);
  drawn(buildWorkflowScene, compareWorkflows(after, WORKFLOW_STARTER));
  const file = (name, body) => `# ===== ${name} =====\n\n${body}`;
  const several = compareWorkflows([file("a.yml", WORKFLOW_STARTER), file("b.yml", WORKFLOW_STARTER)].join("\n---\n"), [file("c.yml", after), file("b.yml", WORKFLOW_STARTER)].join("\n---\n"));
  assert.equal(several.items.filter((item) => item.kind === "workflow").length, 2);
  drawn(buildWorkflowScene, several);
});

test("the same text twice, and texts that cannot be read", () => {
  [[compareSql, SQL_STARTER], [compareTerraform, TERRAFORM_STARTER], [compareWorkflows, WORKFLOW_STARTER]].forEach(([compare, text]) => {
    assert.deepEqual(told(compare(text, text)), []);
    [["", text], [text, ""], ["x", text], [text, "{{["], ...Array.from({ length: 25 }, (_, i) => [text.slice(0, i * 90), text])].forEach(([a, b]) => { const found = compare(a, b); assert.ok(found.error || Array.isArray(found.items)); });
  });
  [compareCompose, compareKubernetes].forEach((compare) => ["", "x", "- 1", "a: b", "{{["].forEach((text) => assert.ok(compare(text, text).error)));
});

test("half of a text against the whole one can be drawn in every studio", () => {
  for (let i = 4; i < 20; i += 3) {
    [[compareSql, buildSqlScene, SQL_STARTER], [compareWorkflows, buildWorkflowScene, WORKFLOW_STARTER]].forEach(([compare, build, text]) => {
      const found = compare(text.slice(0, Math.floor((text.length * i) / 20)), text);
      if (!found.error && found.items.length) drawn(build, found);
    });
  }
});

test("every studio offers it", async () => {
  const [app, ...studios] = await Promise.all(["src/App.jsx", "src/features/docker-compose/ui/DockerComposeStudio.jsx", "src/features/kubernetes-studio/ui/KubernetesStudio.jsx", "src/features/sql-studio/ui/SqlStudio.jsx", "src/features/devops/TextStudio.jsx"].map(read));
  studios.forEach((studio) => { assert.match(studio, /id: "compare", label: "Compare"/); assert.match(studio, /<StudioCompare /); });
  assert.equal(app.match(/onCompare=\{createComparison\}/g).length, 5);
});

test("the two versions stand next to each other, and each can be given as a file", async () => {
  const view = await read("src/features/devops/compare/StudioCompare.jsx");
  assert.match(view, /data-side="old"/);
  assert.match(view, /data-side="new"/);
  assert.match(view, /choose\("old"\)/);
  assert.match(view, /choose\("new"\)/);
  assert.match(view, /onText\(loaded\.before\)/); // a file that replaced the text of the editor can be taken back
});

test("while edits are tracked, a label says so", async () => {
  const view = await read("src/features/devops/compare/StudioCompare.jsx");
  assert.match(view, /old\?\.tracking && <span className="devops-compare-live"[^>]*>Tracking your edits<\/span>/);
  assert.match(view, /"Stop tracking" : "Remove"/);
});
