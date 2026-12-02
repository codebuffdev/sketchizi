import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// Stub the one Excalidraw export the camera needs so it runs in plain Node.
const stub = "export const CaptureUpdateAction = { NEVER: 'NEVER', IMMEDIATELY: 'IMMEDIATELY' };";
register(`data:text/javascript,${encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === "@excalidraw/excalidraw") return { url: "data:text/javascript,${encodeURIComponent(stub)}", shortCircuit: true };
    return next(specifier, context);
  }`)}`);

// Manual clock + rAF queue.
let queue = [];
let nextId = 1;
let reduced = false;
const listeners = new Map();
globalThis.requestAnimationFrame = (fn) => { const id = nextId++; queue.push({ id, fn }); return id; };
globalThis.cancelAnimationFrame = (id) => { queue = queue.filter((job) => job.id !== id); };
globalThis.window = {
  matchMedia: () => ({ matches: reduced }),
  addEventListener: (type, fn) => { listeners.set(type, [...(listeners.get(type) || []), fn]); },
  removeEventListener: (type, fn) => { listeners.set(type, (listeners.get(type) || []).filter((f) => f !== fn)); },
};
const runFrame = (time) => { const jobs = queue; queue = []; jobs.forEach((job) => job.fn(time)); };
const fire = (type) => (listeners.get(type) || []).slice().forEach((fn) => fn({}));

const { createCameraController } = await import("../src/features/frames/frameCamera.js");

const fakeApi = (view = { zoom: 1, scrollX: 0, scrollY: 0 }) => {
  const state = { width: 1440, height: 900, scrollX: view.scrollX, scrollY: view.scrollY, zoom: { value: view.zoom } };
  const updates = [];
  return {
    updates, state,
    getAppState: () => state,
    updateScene: ({ appState, captureUpdate }) => { Object.assign(state, appState); updates.push({ appState, captureUpdate }); },
  };
};
const target = { zoom: 1.2, scrollX: -1500, scrollY: 40 };

test("flyTo eases from the live viewport to the target and reports completion", () => {
  reduced = false; queue = [];
  const api = fakeApi();
  const camera = createCameraController({ current: api });
  const done = [];
  camera.flyTo(target, { duration: 500, onDone: (ok) => done.push(ok) });
  runFrame(1000);                       // first frame anchors the clock: t = 0
  assert.equal(api.state.scrollX, 0);
  runFrame(1250);                       // halfway in time => halfway in eased progress
  assert.ok(api.state.scrollX < 0 && api.state.scrollX > -1500);
  assert.ok(Math.abs(api.state.scrollX - -750) < 60, `midpoint ~ -750, got ${api.state.scrollX}`);
  assert.deepEqual(done, []);
  runFrame(1500);
  assert.deepEqual(done, [true]);
  assert.ok(Math.abs(api.state.scrollX - target.scrollX) < 1e-9);
  assert.ok(Math.abs(api.state.zoom.value - target.zoom) < 1e-9);
  assert.equal(queue.length, 0, "no stray frames after completion");
  assert.ok(api.updates.every((u) => u.captureUpdate === "NEVER"), "camera moves never enter undo history");
});

test("a newer flyTo supersedes the old one without firing its onDone", () => {
  reduced = false; queue = [];
  const api = fakeApi();
  const camera = createCameraController({ current: api });
  const first = []; const second = [];
  camera.flyTo(target, { duration: 400, onDone: (ok) => first.push(ok) });
  runFrame(0); runFrame(200);
  const midway = api.state.scrollX;
  camera.flyTo({ zoom: 1, scrollX: 500, scrollY: 0 }, { duration: 400, onDone: (ok) => second.push(ok) });
  runFrame(300); runFrame(700);
  assert.deepEqual(first, [], "superseded run stays silent");
  assert.deepEqual(second, [true]);
  assert.equal(api.state.scrollX, 500);
  assert.notEqual(midway, 500);
});

test("grabbing the canvas stops the glide where it is and reports onDone(false)", () => {
  reduced = false; queue = [];
  const api = fakeApi();
  const camera = createCameraController({ current: api });
  const done = [];
  camera.flyTo(target, { duration: 500, onDone: (ok) => done.push(ok) });
  runFrame(0); runFrame(200);
  const stoppedAt = api.state.scrollX;
  fire("pointerdown");
  assert.deepEqual(done, [false]);
  runFrame(500); runFrame(900);
  assert.equal(api.state.scrollX, stoppedAt, "camera no longer fights the user");
  assert.equal((listeners.get("pointerdown") || []).length, 0, "listeners are detached");
  assert.equal((listeners.get("wheel") || []).length, 0);
});

test("reduced motion cuts straight to the target", () => {
  reduced = true; queue = [];
  const api = fakeApi();
  const camera = createCameraController({ current: api });
  const done = [];
  camera.flyTo(target, { onDone: (ok) => done.push(ok) });
  assert.deepEqual(done, [true]);
  assert.equal(api.state.scrollX, target.scrollX);
  assert.equal(queue.length, 0);
  reduced = false;
});

test("cancel() halts an in-flight glide silently", () => {
  reduced = false; queue = [];
  const api = fakeApi();
  const camera = createCameraController({ current: api });
  const done = [];
  camera.flyTo(target, { duration: 500, onDone: (ok) => done.push(ok) });
  runFrame(0); runFrame(100);
  camera.cancel();
  const at = api.state.scrollX;
  runFrame(600);
  assert.deepEqual(done, []);
  assert.equal(api.state.scrollX, at);
});
