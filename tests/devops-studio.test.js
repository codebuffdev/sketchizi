import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  isDevOpsStudio, isDrawingTab, offsetBesideDrawing, readLastStudio, readStudioDraft, rememberLastStudio, suggestionPlacement, writeStudioDraft,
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

test("the last studio is remembered, and only a known one", () => {
  const store = memory();
  assert.equal(readLastStudio(store), "docker");
  rememberLastStudio("kubernetes", store);
  rememberLastStudio("terraform", store);
  assert.equal(readLastStudio(store), "kubernetes");
  assert.equal(readLastStudio(blocked), "docker");
  assert.equal(isDevOpsStudio(null), false);
});

test("diagrams go on canvas tabs only", () => {
  for (const type of ["canvas", "system-design", "frames", undefined]) assert.equal(isDrawingTab({ type }), true, String(type));
  for (const type of ["pages", "thinking", "markdown"]) assert.equal(isDrawingTab({ type }), false, type);
  assert.equal(isDrawingTab(undefined), false);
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
  assert.match(app, /\{ mode: "devops", accent: "devops"/);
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
