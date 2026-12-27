import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { invalidateCsrfToken } from "../src/features/auth/csrfClient.js";
import {
  STORAGE_MODES,
  __resetStorageTargetsForTests,
  getActiveStorageMode,
  getCustomBackendConfig,
  getStorageEpoch,
  resolveRemoteTarget,
  saveCustomBackendConfig,
  setActiveStorageMode,
  switchStorageTarget,
  waitForPendingWrites,
} from "../src/services/storage/storageTargets.js";
import {
  __resetOwnershipForTests,
  isStaleStorageError,
  isStorageMismatchError,
  ownerOf,
  registerTabOwners,
  stampTabOwners,
  tabBelongsToProvider,
} from "../src/features/workspace/diagramOwnership.js";
import { clearWorkspaceCache, readWorkspaceCache, workspaceClient, writeWorkspaceCache } from "../src/features/workspace/workspaceClient.js";
import { prepareTabsForPersistence } from "../src/features/workspace/tabSnapshot.js";
import { isRetryableSaveError } from "../src/features/workspace/syncView.js";
import { isRevisionConflict } from "../src/features/workspace/cloudSaveGuard.js";
import { describeTargetStatus } from "../src/features/workspace/storageTargetStatus.js";

const CUSTOM_URL = "http://localhost:8090";
const TASK_KEY = "sketchizi.taskManager.v1";

/* ------------------------------ test harness ------------------------------ */

function fakeLocalStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Two independent in-memory backends: Cloud (relative URL) and Custom Postgres (localhost sidecar). */
function makeBackends() {
  const stores = { cloud: { projects: [], diagrams: [], n: 0 }, custom: { projects: [], diagrams: [], n: 0 } };
  const calls = [];
  const holds = [];
  const down = { cloud: false, custom: false };

  const hold = (which, pattern) => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    holds.push({ which, pattern, gate });
    return release;
  };

  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url === "/api/auth/csrf") return json({ token: "t", headerName: "X-XSRF-TOKEN" });
    const which = url.startsWith(CUSTOM_URL) ? "custom" : "cloud";
    const path = url.replace(CUSTOM_URL, "").replace("/api/workspace", "");
    const method = init.method || "GET";
    calls.push({ which, method, path });
    if (down[which]) throw new TypeError("Failed to fetch");
    const held = holds.find((h) => h.which === which && h.pattern.test(`${method} ${path}`));
    if (held) await held.gate;
    const store = stores[which];
    const body = init.body ? JSON.parse(init.body) : undefined;
    let m;
    if (method === "GET" && path === "/projects") return json(store.projects);
    if (method === "POST" && path === "/projects") {
      const project = { id: `${which}-p${++store.n}`, name: body.name };
      store.projects.push(project);
      return json(project, 201);
    }
    if (method === "GET" && (m = /^\/projects\/([^/]+)\/diagrams$/.exec(path))) return json(store.diagrams.filter((d) => d.projectId === m[1]));
    if (method === "POST" && path === "/diagrams") {
      if (!store.projects.some((p) => p.id === body.projectId)) return json({ error: "Project not found" }, 404);
      const diagram = { id: `${which}-d${++store.n}`, projectId: body.projectId, name: body.name, revision: 1, document: body.document };
      store.diagrams.push(diagram);
      return json(diagram, 201);
    }
    if ((m = /^\/diagrams\/([^/]+)$/.exec(path))) {
      const diagram = store.diagrams.find((d) => d.id === m[1]);
      if (!diagram) return json({ error: "Not found" }, 404);
      if (method === "GET") return json(diagram);
      if (method === "PUT") { diagram.revision += 1; diagram.document = body; return json({ id: diagram.id, revision: diagram.revision }); }
    }
    return json({ error: `unhandled ${method} ${path}` }, 500);
  };
  return { stores, calls, down, hold, writes: (which) => calls.filter((c) => c.which === which && c.method !== "GET") };
}

const originalFetch = globalThis.fetch;
const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
let storage;

test.beforeEach(() => {
  storage = fakeLocalStorage();
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(globalThis, "window", { value: { localStorage: storage, dispatchEvent() {}, addEventListener() {} }, configurable: true, writable: true });
  __resetStorageTargetsForTests();
  __resetOwnershipForTests();
  invalidateCsrfToken();
});

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalLocalStorage) Object.defineProperty(globalThis, "localStorage", originalLocalStorage); else delete globalThis.localStorage;
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow); else delete globalThis.window;
  invalidateCsrfToken();
});

const useCustom = () => { saveCustomBackendConfig({ url: CUSTOM_URL }); setActiveStorageMode(STORAGE_MODES.CUSTOM); };
const useCloud = () => setActiveStorageMode(STORAGE_MODES.CLOUD);

/* ------------------------------ storage switching ------------------------------ */

test("Cloud -> Custom -> Cloud -> Custom -> This Device keeps every target's data separate and intact", async () => {
  const be = makeBackends();
  storage.setItem(TASK_KEY, JSON.stringify({ tasks: [{ id: "t1" }] }));

  useCloud();
  const cloudProject = await workspaceClient.createProject({ name: "Cloud Project" });
  const cloudDiagram = await workspaceClient.createDiagram({ projectId: cloudProject.id, name: "Cloud Diagram", format: "excalidraw", document: { elements: [] } });

  useCustom();
  assert.deepEqual(await workspaceClient.listProjects(), [], "Cloud's workspace is not shown as Custom Postgres data");
  const customProject = await workspaceClient.createProject({ name: "Custom Project" });
  await workspaceClient.createDiagram({ projectId: customProject.id, name: "Custom Diagram", format: "excalidraw", document: { elements: [] } });

  useCloud();
  assert.deepEqual((await workspaceClient.listProjects()).map((p) => p.name), ["Cloud Project"]);
  assert.equal((await workspaceClient.getDiagram(cloudDiagram.id)).name, "Cloud Diagram");

  useCustom();
  assert.deepEqual((await workspaceClient.listProjects()).map((p) => p.name), ["Custom Project"]);

  const callsBefore = be.calls.length;
  setActiveStorageMode(STORAGE_MODES.LOCAL);
  assert.equal(getActiveStorageMode(), STORAGE_MODES.LOCAL);
  assert.equal(be.calls.length, callsBefore, "switching sends no network requests at all");

  // Nothing was deleted anywhere, and the device's tasks were never touched.
  assert.equal(be.stores.cloud.projects.length, 1);
  assert.equal(be.stores.custom.projects.length, 1);
  assert.deepEqual(JSON.parse(storage.getItem(TASK_KEY)), { tasks: [{ id: "t1" }] });
});

test("Custom Postgres requests reach only the sidecar and Cloud requests reach only Cloud", async () => {
  const be = makeBackends();
  useCustom();
  await workspaceClient.listProjects();
  useCloud();
  await workspaceClient.listProjects();
  assert.deepEqual(be.calls.filter((c) => c.path === "/projects").map((c) => c.which), ["custom", "cloud"]);
});

test("This Device keeps routing Cloud canvases to Cloud (existing behaviour is preserved)", () => {
  setActiveStorageMode(STORAGE_MODES.LOCAL);
  assert.equal(resolveRemoteTarget().kind, "cloud");
});

/* ------------------------------ provider isolation ------------------------------ */

test("a Cloud diagram can never be read, saved or deleted through Custom Postgres, and nothing is sent", async () => {
  const be = makeBackends();
  useCloud();
  const project = await workspaceClient.createProject({ name: "P" });
  const diagram = await workspaceClient.createDiagram({ projectId: project.id, name: "D", format: "excalidraw", document: { elements: [] } });
  useCustom();
  const before = be.calls.length;

  for (const attempt of [
    () => workspaceClient.getDiagram(diagram.id),
    () => workspaceClient.saveDiagram(diagram.id, 1, { elements: [] }),
    () => workspaceClient.deleteDiagram(diagram.id),
    () => workspaceClient.listDiagrams(project.id),
    () => workspaceClient.createDiagram({ projectId: project.id, name: "X", format: "excalidraw", document: {} }),
  ]) {
    await assert.rejects(attempt, (error) => isStorageMismatchError(error));
  }
  assert.equal(be.calls.length, before, "the guard fires before any network call");
  assert.equal(be.stores.cloud.diagrams[0].revision, 1, "the Cloud diagram was not modified");
  assert.equal(be.writes("custom").length, 0);
});

test("a blocked cross-provider save is neither a revision conflict nor an endless auto-retry", async () => {
  makeBackends();
  useCloud();
  const project = await workspaceClient.createProject({ name: "P" });
  const diagram = await workspaceClient.createDiagram({ projectId: project.id, name: "D", format: "excalidraw", document: {} });
  useCustom();
  const error = await workspaceClient.saveDiagram(diagram.id, 1, {}).catch((e) => e);
  assert.equal(error.code, "storage_target_mismatch");
  assert.equal(isRevisionConflict(error), false);
  assert.equal(isRetryableSaveError(error), false);
  assert.match(error.message, /belongs to Saved Files/);
});

test("the reverse direction is guarded too: a Custom Postgres diagram is not saved to Cloud", async () => {
  const be = makeBackends();
  useCustom();
  const project = await workspaceClient.createProject({ name: "P" });
  const diagram = await workspaceClient.createDiagram({ projectId: project.id, name: "D", format: "excalidraw", document: {} });
  useCloud();
  await assert.rejects(() => workspaceClient.saveDiagram(diagram.id, 1, {}), isStorageMismatchError);
  assert.equal(be.writes("cloud").length, 0);
});

test("an unstamped legacy canvas is a Cloud canvas and is never reinterpreted as Custom Postgres", async () => {
  const be = makeBackends();
  const legacyTab = { id: "tab-1", snapshot: { cloudSession: { active: true, diagramId: "legacy-diagram-1", projectId: "legacy-p", revision: 4 } } };
  registerTabOwners([legacyTab]);
  assert.equal(ownerOf("d", "legacy-diagram-1"), "neon_cloud");

  useCustom();
  assert.equal(tabBelongsToProvider(legacyTab, resolveRemoteTarget().key), false);
  await assert.rejects(() => workspaceClient.saveDiagram("legacy-diagram-1", 4, {}), isStorageMismatchError);
  assert.equal(be.calls.length, 0);

  useCloud();
  assert.equal(tabBelongsToProvider(legacyTab, resolveRemoteTarget().key), true);
  const cloudResult = await workspaceClient.getDiagram("legacy-diagram-1").catch((e) => e);
  assert.equal(cloudResult.status, 404, "Cloud is asked (and simply does not have it in this fake)");
  assert.equal(be.calls.at(-1).which, "cloud");
});

test("tabs are stamped with their provider when persisted, existing stamps are never changed, legacy data is preserved", async () => {
  makeBackends();
  useCustom();
  const project = await workspaceClient.createProject({ name: "P" });
  const diagram = await workspaceClient.createDiagram({ projectId: project.id, name: "D", format: "excalidraw", document: {} });
  const customKey = resolveRemoteTarget().key;

  const tabs = [
    { id: "a", name: "a", snapshot: { elements: [{ id: "e1" }], cloudSession: { active: true, diagramId: diagram.id, projectId: project.id } } },
    { id: "b", name: "b", snapshot: { elements: [], cloudSession: { active: true, diagramId: "x", providerId: "neon_cloud" } } },
    { id: "c", name: "local draft", snapshot: { elements: [{ id: "e2" }] } },
  ];
  const stamped = stampTabOwners(tabs);
  assert.equal(stamped[0].snapshot.cloudSession.providerId, customKey);
  assert.equal(stamped[1].snapshot.cloudSession.providerId, "neon_cloud", "an existing stamp is kept");
  assert.equal(stamped[2], tabs[2], "non-cloud tabs are untouched");

  const persisted = prepareTabsForPersistence(tabs);
  assert.equal(persisted[0].snapshot.cloudSession.providerId, customKey);
  assert.deepEqual(persisted[0].snapshot.elements, [{ id: "e1" }], "canvas content is preserved");
  assert.equal(persisted.length, tabs.length, "no tab is dropped");
});

/* ------------------------------ cache isolation ------------------------------ */

test("the workspace cache is per provider: Cloud keeps its original key and Custom has its own", () => {
  useCloud();
  writeWorkspaceCache({ projects: [{ id: "cloud-p1", name: "Cloud" }] });
  assert.ok(storage.getItem("sketchizi.workspace.cache.v1"), "Cloud snapshot stays under the original key");

  useCustom();
  assert.deepEqual(readWorkspaceCache().projects, [], "Custom does not see Cloud's snapshot");
  writeWorkspaceCache({ projects: [{ id: "custom-p1", name: "Custom" }] });
  clearWorkspaceCache();
  assert.deepEqual(readWorkspaceCache().projects, []);

  useCloud();
  assert.deepEqual(readWorkspaceCache().projects.map((p) => p.id), ["cloud-p1"], "clearing Custom's snapshot did not touch Cloud's");
});

test("a late cache write is pinned to the provider the data came from", () => {
  useCloud();
  const cloudKey = resolveRemoteTarget().key;
  useCustom();
  writeWorkspaceCache({ projects: [{ id: "cloud-p1" }] }, cloudKey);
  assert.deepEqual(readWorkspaceCache().projects, [], "the active (Custom) cache is unaffected");
  assert.deepEqual(readWorkspaceCache(cloudKey).projects.map((p) => p.id), ["cloud-p1"]);
});

/* ------------------------------ epoch / in-flight protection ------------------------------ */

test("a read that finishes after a switch is discarded, never applied to the new target", async () => {
  const be = makeBackends();
  useCloud();
  const release = be.hold("cloud", /^GET \/projects$/);
  const pending = workspaceClient.listProjects();
  const epochBefore = getStorageEpoch();
  useCustom();
  assert.ok(getStorageEpoch() > epochBefore);
  release();
  await assert.rejects(pending, (error) => isStaleStorageError(error));
});

test("a write in flight completes against the target it started on, even if the user switches", async () => {
  const be = makeBackends();
  useCloud();
  const project = await workspaceClient.createProject({ name: "P" });
  const diagram = await workspaceClient.createDiagram({ projectId: project.id, name: "D", format: "excalidraw", document: {} });

  const release = be.hold("cloud", /^PUT /);
  const save = workspaceClient.saveDiagram(diagram.id, 1, { elements: [{ id: "late" }] });
  await new Promise((resolve) => setImmediate(resolve));
  useCustom();
  release();
  assert.equal((await save).revision, 2);
  assert.equal(be.stores.cloud.diagrams[0].revision, 2, "the save landed in Cloud");
  assert.equal(be.writes("custom").length, 0, "nothing leaked into Custom Postgres");
});

test("switchStorageTarget waits for pending writes before changing the active target", async () => {
  const be = makeBackends();
  useCloud();
  const release = be.hold("cloud", /^POST \/projects$/);
  const create = workspaceClient.createProject({ name: "Pending" });
  await new Promise((resolve) => setImmediate(resolve));

  let switched = false;
  const switching = switchStorageTarget(STORAGE_MODES.LOCAL).then(() => { switched = true; });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(switched, false, "still waiting for the in-flight write");
  assert.equal(getActiveStorageMode(), STORAGE_MODES.CLOUD);

  release();
  await create;
  await switching;
  assert.equal(getActiveStorageMode(), STORAGE_MODES.LOCAL);
  assert.equal(be.stores.cloud.projects.length, 1, "the pending write was not lost");
});

test("waitForPendingWrites never hangs on a stuck write", async () => {
  const be = makeBackends();
  useCloud();
  be.hold("cloud", /^POST \/projects$/);
  workspaceClient.createProject({ name: "Stuck" }).catch(() => {});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(await waitForPendingWrites(30), false);
});

/* ------------------------------ persistence ------------------------------ */

test("the selected target persists across a reload for all three targets", () => {
  for (const mode of [STORAGE_MODES.CUSTOM, STORAGE_MODES.CLOUD, STORAGE_MODES.LOCAL]) {
    if (mode === STORAGE_MODES.CUSTOM) saveCustomBackendConfig({ url: CUSTOM_URL });
    setActiveStorageMode(mode);
    __resetStorageTargetsForTests(); // a fresh page load: in-memory state is gone, localStorage remains
    assert.equal(getActiveStorageMode(), mode);
  }
});

test("an unknown or corrupt stored mode falls back to This Device, never to Cloud or Custom", () => {
  storage.setItem("sketchizi_storage_mode", "something-else");
  assert.equal(getActiveStorageMode(), STORAGE_MODES.LOCAL);
  assert.equal(setActiveStorageMode("bogus"), false);
});

test("switching away from Custom Postgres keeps its connection settings", () => {
  saveCustomBackendConfig({ url: CUSTOM_URL, dbUri: "postgresql://u:p@db.example.com:5432/app" });
  setActiveStorageMode(STORAGE_MODES.CUSTOM);
  setActiveStorageMode(STORAGE_MODES.CLOUD);
  setActiveStorageMode(STORAGE_MODES.LOCAL);
  assert.deepEqual(getCustomBackendConfig(), { url: CUSTOM_URL, dbUri: "postgresql://u:p@db.example.com:5432/app" });
});

test("saving Custom Postgres settings never changes the active target", () => {
  setActiveStorageMode(STORAGE_MODES.CLOUD);
  saveCustomBackendConfig({ url: CUSTOM_URL });
  assert.equal(getActiveStorageMode(), STORAGE_MODES.CLOUD);
});

test("the provider key never embeds a database password", () => {
  saveCustomBackendConfig({ dbUri: "postgresql://alice:s3cr3t-pass@db.example.com:5432/sketchizi" });
  setActiveStorageMode(STORAGE_MODES.CUSTOM);
  const { key } = resolveRemoteTarget();
  assert.ok(!key.includes("s3cr3t-pass") && !key.includes("alice"));
  assert.match(key, /db\.example\.com:5432\/sketchizi/);
});

/* ------------------------------ failure handling ------------------------------ */

test("with the sidecar down, Custom Postgres reports an error and never falls back to Cloud or creates data", async () => {
  const be = makeBackends();
  useCustom();
  be.down.custom = true;
  await assert.rejects(() => workspaceClient.listProjects(), TypeError);
  await assert.rejects(() => workspaceClient.createProject({ name: "Should not exist" }));
  assert.equal(be.calls.filter((c) => c.which === "cloud").length, 0, "no silent fallback to Cloud");
  assert.equal(be.stores.cloud.projects.length, 0);
  assert.equal(getActiveStorageMode(), STORAGE_MODES.CUSTOM, "the selection is not changed by the failure");

  be.down.custom = false;
  assert.deepEqual(await workspaceClient.listProjects(), [], "reconnects once the sidecar is back");
});

/* ------------------------------ UI contract & data safety ------------------------------ */

test("target status chips show which target is active, configured and reachable", () => {
  assert.deepEqual(describeTargetStatus("neon_cloud", "neon_cloud"), { label: "Active", tone: "active" });
  assert.equal(describeTargetStatus("custom_postgres", "neon_cloud", {}, false).label, "Not configured");
  assert.equal(describeTargetStatus("custom_postgres", "neon_cloud", { status: "connected" }, true).label, "Configured · connected");
  assert.equal(describeTargetStatus("custom_postgres", "neon_cloud", { status: "unavailable" }, true).tone, "warn");
  assert.equal(describeTargetStatus("local_browser", "neon_cloud").label, "Available");
});

test("migration is explicit: OFF by default, and switching code never migrates, clears or deletes", () => {
  const modal = readFileSync(new URL("../src/features/workspace/DeveloperStudioInspector.jsx", import.meta.url), "utf8");
  assert.match(modal, /useState\(false\)/);
  assert.doesNotMatch(modal, /\[migrateLocal, setMigrateLocal\] = useState\(true\)/);
  assert.match(modal, /if \(migrateLocal && hasLocalData\)/, "migration only runs when explicitly ticked");
  assert.match(modal, /verifiedSignature/, "entering Developer Mode requires connection verification");
  assert.match(modal, /disabled=\{busy \|\| verifying \|\| !isVerified\}/, "Enter Developer Mode CTA stays gated until verified");

  const store = readFileSync(new URL("../src/services/storage/storageTargets.js", import.meta.url), "utf8");
  assert.doesNotMatch(store, /^\s*import /m, "the store has no dependencies, so it cannot reach any data layer");
  assert.doesNotMatch(store, /indexedDB|deleteDatabase|localStorage\.clear|taskManager|fetch\(/, "switching cannot clear IndexedDB, tasks or call a backend");
  // The only preference the store ever removes is the Custom Postgres connection, and only when the person clears it.
  const removed = [...store.matchAll(/removePref\(([A-Z_]+)\)/g)].map((m) => m[1]).sort();
  assert.deepEqual(removed, ["CUSTOM_BACKEND_URL_KEY", "CUSTOM_DB_CONFIG_KEY"]);
});

test("tasks stay device-local and are shared by all storage modes: the task store has no storage-target dependency", () => {
  const tasks = readFileSync(new URL("../src/features/tasks/taskStore.js", import.meta.url), "utf8");
  assert.doesNotMatch(tasks, /storageTargets|storageAdapter|workspaceClient/);
  assert.match(tasks, /sketchizi\.taskManager\.v1/);
});

test("Developer Studio Inspector is docked (non-modal), orders sources correctly and has no provider presets", () => {
  const src = readFileSync(new URL("../src/features/workspace/DeveloperStudioInspector.jsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/features/workspace/developer-studio-inspector.css", import.meta.url), "utf8");
  assert.match(src, /centered = false/, "docked beside the canvas; a dimmed window only where it is asked for");
  assert.match(src, /return centered \? <div className=\{`byodb-backdrop/);
  assert.match(src, /aria-modal=\{centered\}/);
  assert.match(css, /\.byodb-inspector[\s\S]*?right: 0;[\s\S]*?width: min\(560px, 100vw\)/);
  assert.ok(src.indexOf("Local Sidecar</button>") < src.indexOf("Cloud / External URI</button>"), "Local Sidecar is tab 1, Cloud / External URI is tab 2");
  assert.match(src, /initial\.dbUri \? "uri" : "sidecar"/, "Local Sidecar is the default; a saved external URI reopens on the URI tab");
  assert.doesNotMatch(src, /Neon preset|provider presets?/i, "no provider preset chips (a plain provider hint is fine)");
  assert.match(src, /buildQuickStartText\(shell\)/, "sidecar tab renders the pre-built image quick start");
  assert.doesNotMatch(src, /docker compose up -d --build|git clone/, "no repo clone or compose build is required");
  assert.match(src, /More info &amp; full setup guide →/);
  assert.match(src, /Back to Verify &amp; Connect/);
  assert.match(css, /\.byodb-inspector\.is-guide \{ width: min\(560px, 100vw\)/, "guide view keeps the 560px drawer width");
  assert.match(src, /How isolation works/);
  assert.match(src, /role="tablist"/);
  assert.match(css, /\.byodb-segmented \{ display: grid; grid-template-columns: 1fr 1fr; gap: 6px;/);
  assert.match(css, /\.byodb-footer \{[^}]*border-top/, "footer is pinned with a hairline");
  assert.match(css, /\.byodb-scroll \{[^}]*flex: 1[^}]*overflow-y: auto[^}]*padding: 24px/);
  assert.match(src, /Switch to This Device \(IndexedDB\)/);
  assert.match(src, /Switch to Cloud \(Neon\)/);
  assert.match(src, /CustomPostgresAdapter\.healthCheck\(\{ overrideUrl: cleanEndpoint, overrideDbUri: cleanDbUri \}\)/);
});

test("public URI validation rejects private hosts with a pointer to the Local Sidecar tab and flags unencoded characters", async () => {
  const { validateByodbUri, maskDbUri, formatVerifiedLine, inspectDbUri } = await import("../src/features/workspace/developerInspectorModel.js");
  assert.equal(validateByodbUri("postgresql://u:p@db.example.com:5432/app?sslmode=require", false), "");
  for (const host of ["localhost", "127.0.0.1", "10.0.0.5", "192.168.1.9", "172.16.0.2"]) {
    assert.match(validateByodbUri(`postgresql://u:p@${host}:5432/app`, false), /Local Sidecar/);
  }
  assert.equal(validateByodbUri("postgresql://u:p@localhost:5432/app", true), "");
  assert.match(validateByodbUri("postgresql://u:p#1@db.example.com/app", false), /%23/);
  assert.match(validateByodbUri("postgresql://u:p@ss@db.example.com/app", false), /%40/);
  assert.equal(maskDbUri("postgresql://u:secret@db.example.com/app"), "postgresql://u:••••••••@db.example.com/app");
  assert.equal(formatVerifiedLine({ postgresVersion: "18.7", latencyMs: 142 }), "✓ Verified · PostgreSQL 18.7 · 142 ms");
  const meta = inspectDbUri("postgresql://user:secret@db.example.com/app?sslmode=require");
  assert.deepEqual(meta, { host: "db.example.com", port: "5432", db: "app", ssl: "require", sslOn: true, isPublic: true });
  assert.doesNotMatch(JSON.stringify(meta), /secret|user/, "pills never expose credentials");
  assert.equal(inspectDbUri("postgresql://u:p@10.0.0.4:6543/app").isPublic, false);
  assert.equal(inspectDbUri("postgresql://u:p@db.example.com/app").sslOn, false);
  assert.equal(inspectDbUri("not a uri"), null);
});

test("Local Sidecar quick start uses the pre-built image, a private network and no published database port", async () => {
  const { buildSidecarCommands, buildQuickStartText, buildGuideCommands, GUIDE_SECTIONS, SHELLS } = await import("../src/features/workspace/developerSidecarGuide.js");
  for (const shell of [SHELLS.BASH, SHELLS.POWERSHELL]) {
    const text = buildQuickStartText(shell);
    const { pull, postgres, sidecar, verify } = buildSidecarCommands(shell);
    assert.match(pull, /^docker pull ghcr\.io\/codebuffdev\/sketchizi-sidecar:latest\ndocker network create sketchizi-net$/);
    assert.match(postgres, /--name sketchizi-postgres --network sketchizi-net/);
    for (const flag of ["POSTGRES_DB=sketchizi", "POSTGRES_USER=sketchizi", "POSTGRES_PASSWORD=LocalDev12345", "-v sketchizi-pgdata:/var/lib/postgresql/data", "postgres:16-alpine"]) assert.ok(postgres.includes(flag), flag);
    assert.doesNotMatch(text, /5432:5432/, "Postgres port is never published");
    assert.match(sidecar, /--name sketchizi-sidecar --network sketchizi-net -p 127\.0\.0\.1:8090:8080/);
    for (const env of ["SKETCHIZI_MODE=local", "SPRING_PROFILES_ACTIVE=local", "DATABASE_URL=jdbc:postgresql://sketchizi-postgres:5432/sketchizi", "DATABASE_USERNAME=sketchizi", "DATABASE_PASSWORD=LocalDev12345", "FRONTEND_ORIGIN=https://sketchizi.pages.dev", "PUBLIC_BASE_URL=http://localhost:8090", "COOKIE_SECURE=false", "GOOGLE_CLIENT_ID=local-not-used", "GOOGLE_CLIENT_SECRET=local-not-used", "GROQ_API_KEY=local-not-used"]) assert.ok(sidecar.includes(env), env);
    assert.ok(sidecar.trimEnd().endsWith("ghcr.io/codebuffdev/sketchizi-sidecar:latest"));
    assert.equal(verify, shell === SHELLS.POWERSHELL ? "Invoke-RestMethod http://localhost:8090/actuator/health" : "curl http://localhost:8090/actuator/health");
  }
  const bash = buildSidecarCommands(SHELLS.BASH).sidecar;
  const ps = buildSidecarCommands(SHELLS.POWERSHELL).sidecar;
  assert.match(bash, / \\\n/);
  assert.doesNotMatch(bash, /`/);
  assert.match(ps, / `\n/);
  assert.doesNotMatch(ps, /\\\n/);
  assert.deepEqual(GUIDE_SECTIONS.map((x) => x.pill).filter((x) => /^\d\./.test(x) || x === "Security").length, 11);
  assert.equal(GUIDE_SECTIONS[0].pill, "0. Prereqs");
  assert.equal(GUIDE_SECTIONS.at(-2).pill, "9. Reset");
  assert.equal(GUIDE_SECTIONS.at(-1).pill, "Security");
  assert.match(buildGuideCommands().reset, /docker volume rm sketchizi-pgdata/);
});

test("the guide covers 28P01, port conflicts and mixed content, and the Public Reachable / Private IP pills are wired", async () => {
  const { TROUBLESHOOTING } = await import("../src/features/workspace/developerSidecarGuide.js");
  const all = TROUBLESHOOTING.map((t) => `${t.title} ${t.body}`).join("\n");
  assert.match(all, /28P01/);
  assert.match(all, /8090.*already in use/is);
  assert.match(all, /Mixed content/i);
  assert.match(all, /Apps on device/);
  assert.match(all, /loopback/);
  const src = readFileSync(new URL("../src/features/workspace/DeveloperStudioInspector.jsx", import.meta.url), "utf8");
  assert.match(src, /Public Reachable/);
  assert.match(src, /Private IP/);
  assert.match(src, /<span className="byodb-pill">DB <b>/);
});

test("the legacy DeveloperPostgresModal path re-exports the docked inspector instead of a centered dialog", () => {
  const src = readFileSync(new URL("../src/features/workspace/DeveloperPostgresModal.jsx", import.meta.url), "utf8");
  assert.match(src, /DeveloperStudioInspector\.jsx/);
  assert.doesNotMatch(src, /byodb-backdrop|byodb-modal/);
});

test("Custom Postgres DB drawer: spec structure, copy-friendly commands and status states", async () => {
  const src = readFileSync(new URL("../src/features/workspace/DeveloperStudioInspector.jsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/features/workspace/developer-studio-inspector.css", import.meta.url), "utf8");
  const guide = await import("../src/features/workspace/developerSidecarGuide.js");
  const model = await import("../src/features/workspace/developerInspectorModel.js");
  for (const text of ["Custom Postgres DB", "Developer Mode", "How isolation works", "How to run sidecar?", "Docker setup commands for Postgres 16 + Sketchizi sidecar", "Setup guide", "Copy All", "Sidecar Endpoint", "Default :8090", "Neon · Supabase · RDS", "Copy local workspaces &amp; tasks on entry", "Test Connection", "Re-test", "Enter Developer Mode →", "Copied ✓"]) {
    assert.ok(src.includes(text), `missing: ${text}`);
  }
  assert.match(src, /role="switch"/);
  assert.match(src, /const \[showHowToRun, setShowHowToRun\] = useState\(false\)/, "the How to run sidecar? dropdown is collapsed by default");
  assert.ok(src.indexOf('aria-label="How to run sidecar?"') < src.indexOf('aria-label="Sidecar Endpoint"'), "the dropdown sits above the Sidecar Endpoint card");
  assert.doesNotMatch(src, /byodb-num/, "no numbered section badges");
  assert.match(css, /\.byodb-cmd-wrap \{[^}]*white-space: pre-wrap[^}]*word-break: break-all[^}]*user-select: all/, "step commands wrap, never scroll");
  assert.match(css, /\.byodb-cmd-line \{[^}]*text-overflow: ellipsis/, "the one-click bar is a single truncated line");

  for (const shell of [guide.SHELLS.BASH, guide.SHELLS.POWERSHELL]) {
    const steps = guide.buildQuickStartSteps(shell);
    assert.deepEqual(steps.map((s) => s.number), ["01", "02", "03", "04"]);
    assert.deepEqual(steps.map((s) => s.title), ["Pull image & create network", "Start Postgres 16 (private network)", "Start Sketchizi sidecar (:8090)", "Verify sidecar health"]);
    const preview = guide.buildOneLinePreview(shell);
    assert.doesNotMatch(preview, /\n/, "the preview is one line");
    assert.doesNotMatch(preview, /5432:5432/);
    assert.ok(preview.includes("sketchizi-pgdata:/var/lib/postgresql/data") && preview.includes("/actuator/health"));
  }
  assert.equal(guide.SHELL_SHORT_LABELS.bash, "Mac / Linux");
  assert.equal(guide.SHELL_SHORT_LABELS.powershell, "Windows");

  assert.deepEqual(model.deriveConnectionStatus(), { tone: "idle", label: "Ready to verify", badge: "" });
  assert.deepEqual(model.deriveConnectionStatus({ verifying: true }), { tone: "pending", label: "Testing connection...", badge: "" });
  assert.deepEqual(model.deriveConnectionStatus({ isVerified: true, health: { postgresVersion: "16.4" } }), { tone: "ok", label: "Connected · Postgres 16 healthy", badge: "" });
  assert.equal(model.deriveConnectionStatus({ isVerified: true, health: { postgresVersion: "16.4" }, active: true }).badge, "Active ✓");
  assert.equal(model.deriveConnectionStatus({ error: "boom", active: true }).badge, "", "a failure never shows Active");
});
