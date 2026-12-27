import test from "node:test";
import assert from "node:assert/strict";
import { createTaskCloud } from "../src/features/tasks/taskCloud.js";
import { createTaskStore } from "../src/features/tasks/taskStore.js";
import { syncTasks } from "../src/features/offline/taskSync.js";

const refuse = (status, code) => Object.assign(new Error(code), { status, code });
const copy = (value) => JSON.parse(JSON.stringify(value));

/** What the backend does (WorkspaceTasksController), with a hook to do something while a request is under way. */
function createServer() {
  const lists = new Map();
  const server = {
    reads: 0, writes: 0, session: "ana", down: null, during: null,
    list: (who) => lists.get(who) || { revision: 0, tasks: [], edges: [] },
    titles: (who) => server.list(who).tasks.map((t) => t.title),
    clear: () => lists.clear(),
  };
  server.api = {
    async loadTasks() {
      server.reads += 1;
      if (server.down) throw server.down;
      const answer = copy({ account: server.session, ...server.list(server.session) });
      await server.during?.("load");
      return answer;
    },
    async saveTasks(revision, body) {
      if (server.down) throw server.down;
      await server.during?.("save");
      if (body.account !== server.session) throw refuse(409, "account_changed");
      if (revision !== server.list(server.session).revision) throw refuse(409, "revision_conflict");
      server.writes += 1;
      lists.set(server.session, copy({ revision: revision + 1, tasks: body.tasks, edges: body.edges }));
    },
  };
  return server;
}

function createDevice(server, { signedIn = "ana", kept = new Map(), clock = { at: 1_000_000 } } = {}) {
  const device = { account: signedIn, online: true, kept, clock, timers: [] };
  const storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { if (device.full?.(k)) throw new Error("full"); kept.set(k, v); }, removeItem: (k) => kept.delete(k) };
  device.store = createTaskStore({ storage, now: () => (clock.at += 1) });
  device.cloud = createTaskCloud({
    store: device.store, api: server.api, storage, account: () => device.account, isOnline: () => device.online, now: () => clock.at,
    setTimer: (fn, ms) => { const timer = { fn, ms }; device.timers.push(timer); return timer; },
    clearTimer: (timer) => { device.timers = device.timers.filter((t) => t !== timer); },
  });
  device.titles = () => device.store.getState().tasks.map((t) => t.title);
  device.add = (title) => device.store.actions.addTask({ title });
  /** Lets the waiting write happen. */
  device.settle = async () => { while (device.timers.length) { device.timers.shift().fn(); await device.cloud.saveNow(); await new Promise((r) => setImmediate(r)); } };
  /** Looked at again after a while. */
  device.look = async () => { clock.at += 60_000; await device.cloud.check(); await new Promise((r) => setImmediate(r)); };
  return device;
}

test("what is added on one device is on the other when it is looked at again", async () => {
  const server = createServer();
  const laptop = createDevice(server);
  const phone = createDevice(server);
  await laptop.look(); await phone.look();
  laptop.add("Send the bill");
  assert.equal(laptop.cloud.status(), "waiting");
  await laptop.settle();
  assert.equal(laptop.cloud.status(), "saved");
  await phone.look();
  assert.deepEqual(phone.titles(), ["Send the bill"]);
  phone.store.actions.deleteTask(phone.store.getState().tasks[0].id);
  await phone.settle(); await laptop.look();
  assert.deepEqual(laptop.titles(), []);
});

test("nothing changed: nothing is written, and nothing is read before a while has passed", async () => {
  const server = createServer();
  const laptop = createDevice(server);
  laptop.add("One");
  await laptop.settle(); await laptop.look(); await laptop.look();
  assert.equal(server.writes, 1);
  const { reads } = server;
  await laptop.cloud.check();
  assert.equal(server.reads, reads);
  // Another tab of this browser wrote the same list again, as it does every second while a timer runs.
  laptop.store.actions.rehydrate();
  laptop.store.actions.rehydrate();
  assert.equal(laptop.timers.length, 0);
});

test("a task typed while a request is under way is kept, and sent", async () => {
  for (const moment of ["load", "save"]) {
    const server = createServer();
    const phone = createDevice(server);
    phone.add("From the phone"); await phone.settle();
    const laptop = createDevice(server);
    laptop.add("From the laptop");
    server.during = async (at) => { if (at === moment) { server.during = null; laptop.add("Typed meanwhile"); } };
    await laptop.settle();
    const all = ["From the laptop", "From the phone", "Typed meanwhile"];
    assert.deepEqual(laptop.titles().sort(), all, moment);
    assert.deepEqual(server.titles("ana").sort(), all, moment);
    assert.equal(laptop.cloud.status(), "saved");
  }
});

test("another device saves in between: both changes are there", async () => {
  const server = createServer();
  const laptop = createDevice(server);
  const phone = createDevice(server);
  laptop.add("Laptop"); phone.add("Phone");
  server.during = async (at) => { if (at === "save") { server.during = null; await phone.settle(); } };
  await laptop.settle();
  assert.deepEqual(server.titles("ana").sort(), ["Laptop", "Phone"]);
});

test("the same task changed on both: the newest change wins, whoever saves first", async () => {
  const clock = { at: 1_000_000 };
  for (const newest of ["laptop", "phone"]) {
    const server = createServer();
    const devices = { laptop: createDevice(server, { clock }), phone: createDevice(server, { clock }) };
    const task = devices.laptop.add("Old name");
    await devices.laptop.settle(); await devices.phone.look();
    const older = newest === "laptop" ? "phone" : "laptop";
    devices[older].store.actions.renameTask(task.id, "Older change");
    devices[newest].store.actions.renameTask(task.id, "Newest change");
    await devices.laptop.settle(); await devices.phone.settle(); await devices.laptop.look();
    assert.deepEqual([devices.laptop.titles(), devices.phone.titles(), server.titles("ana")], [["Newest change"], ["Newest change"], ["Newest change"]]);
  }
});

test("adding a task does not make the untouched ones look changed", async () => {
  const store = createTaskStore({ storage: null, now: () => 5 });
  const old = store.actions.addTask({ title: "Old" });
  const later = createTaskStore({ storage: { getItem: () => JSON.stringify({ tasks: store.getState().tasks }), setItem() {} }, now: () => 99 });
  later.actions.prependTasks([{ title: "New" }]);
  const times = Object.fromEntries(later.getState().tasks.map((t) => [t.title, t.updatedAt]));
  assert.deepEqual(times, { New: 99, Old: 5 });
  later.actions.renameTask(old.id, "Renamed");
  assert.equal(later.getState().tasks.find((t) => t.id === old.id).updatedAt, 99);
});

test("offline and with a server that is waking up, changes wait and go later", async () => {
  const server = createServer();
  const laptop = createDevice(server);
  laptop.online = false;
  laptop.add("On the train");
  await laptop.settle();
  assert.equal(laptop.cloud.status(), "waiting");
  assert.equal(server.reads, 0);
  laptop.online = true;
  server.down = refuse(502, "workspace_service_unavailable");
  await laptop.cloud.check();
  assert.equal(laptop.cloud.status(), "waiting");
  assert.equal(laptop.timers.length, 1);
  server.down = null;
  await laptop.settle();
  assert.deepEqual(server.titles("ana"), ["On the train"]);
  assert.equal(laptop.cloud.status(), "saved");
});

test("retries get rarer", async () => {
  const server = createServer();
  const laptop = createDevice(server);
  server.down = refuse(503, "down");
  const waits = [];
  await laptop.cloud.check();
  for (let i = 0; i < 7; i += 1) { const timer = laptop.timers.shift(); waits.push(timer.ms); timer.fn(); await new Promise((r) => setImmediate(r)); }
  assert.deepEqual(waits, [5000, 15000, 30000, 60000, 120000, 300000, 300000]);
});

test("tasks made before signing in join the account; nothing there is lost", async () => {
  const server = createServer();
  const phone = createDevice(server);
  phone.add("Already there"); await phone.settle();
  const laptop = createDevice(server, { signedIn: null });
  laptop.add("Made signed out");
  assert.equal(laptop.cloud.status(), "off");
  assert.equal(laptop.timers.length, 0);
  laptop.account = "ana";
  await laptop.look();
  assert.deepEqual(server.titles("ana").sort(), ["Already there", "Made signed out"]);
});

test("two people on one browser never see or get each other's tasks", async () => {
  const server = createServer();
  const browser = createDevice(server);
  const as = async (who) => { browser.account = who; server.session = who || "nobody"; await browser.look(); };
  await as("ana");
  browser.add("Ana's"); await browser.settle();
  await as("ben");
  assert.deepEqual(browser.titles(), []);
  assert.deepEqual([browser.cloud.status(), browser.timers.length], ["saved", 0], "putting a list in place is not a change to send");
  browser.add("Ben's"); await browser.settle();
  assert.deepEqual([server.titles("ana"), server.titles("ben")], [["Ana's"], ["Ben's"]]);
  // Signed out, Ben's list stays in the browser. What is changed then is still Ben's.
  await as(null);
  assert.deepEqual(browser.titles(), ["Ben's"]);
  browser.add("Ben's, signed out");
  await as("ana");
  assert.deepEqual(browser.titles(), ["Ana's"]);
  assert.deepEqual(server.titles("ana"), ["Ana's"]);
  await as("ben"); await browser.settle();
  assert.deepEqual(server.titles("ben"), ["Ben's", "Ben's, signed out"]);
});

test("changes not sent yet wait for their owner while somebody else uses the browser", async () => {
  const server = createServer();
  const browser = createDevice(server);
  await browser.look();
  browser.online = false;
  browser.add("Ana's, offline"); await browser.settle();
  browser.online = true; browser.account = server.session = "ben";
  await browser.look();
  assert.deepEqual([browser.titles(), server.titles("ana"), server.titles("ben")], [[], [], []]);
  browser.account = server.session = "ana";
  await browser.look();
  assert.deepEqual([browser.titles(), server.titles("ana")], [["Ana's, offline"], ["Ana's, offline"]]);
});

test("a list that could not be put aside is not replaced", async () => {
  const server = createServer();
  const browser = createDevice(server);
  browser.add("Ana's"); await browser.settle();
  browser.full = (key) => key.includes("aside");
  browser.account = server.session = "ben";
  await browser.look();
  assert.deepEqual([browser.titles(), server.titles("ben")], [["Ana's"], []]);
  assert.equal(browser.cloud.status(), "too-large");
});

test("a second tab that notices the sign-in late does not empty the account", async () => {
  const server = createServer();
  const kept = new Map();
  const first = createDevice(server, { kept });
  first.add("Ana's"); await first.settle();
  server.session = "ben"; first.account = "ben"; await first.look();
  first.add("Ben's"); await first.settle();
  server.session = "ana"; first.account = "ana"; await first.look();
  const second = createDevice(server, { kept, signedIn: "ana" });   // still holds Ana's list ...
  server.session = "ben"; first.account = "ben"; await first.look();
  second.account = "ben"; await second.look();                       // ... and only now hears about Ben
  assert.deepEqual([second.titles(), server.titles("ben"), server.titles("ana")], [["Ben's"], ["Ben's"], ["Ana's"]]);
});

test("the session belongs to somebody else than this browser thinks: nothing is read into the list or sent", async () => {
  const server = createServer();
  const laptop = createDevice(server);
  laptop.add("Ana's");
  server.session = "ben";
  await laptop.settle();
  assert.deepEqual([server.titles("ben"), laptop.titles(), laptop.cloud.status()], [[], ["Ana's"], "off"]);
});

test("signed in as somebody else while a request is under way", async () => {
  const server = createServer();
  const laptop = createDevice(server);
  laptop.add("Ana's");
  server.during = async (at) => { if (at === "load") { server.during = null; laptop.account = server.session = "ben"; } };
  laptop.timers.shift().fn();
  await laptop.cloud.saveNow(); await new Promise((r) => setImmediate(r));
  assert.deepEqual(server.titles("ben"), []);
  await laptop.look(); await laptop.settle();
  assert.deepEqual([laptop.titles(), server.titles("ben")], [[], []]);
});

test("an account whose list is gone gets the tasks back instead of losing them here", async () => {
  const server = createServer();
  const laptop = createDevice(server);
  laptop.add("Keep me"); await laptop.settle();
  server.clear();
  await laptop.look();
  assert.deepEqual([laptop.titles(), server.titles("ana")], [["Keep me"], ["Keep me"]]);
});

test("a server that does not save tasks yet, or refuses the list, leaves it as it was", async () => {
  const cases = [[refuse(404, "not_found"), "off"], [refuse(401, "unauthorized"), "off"], [refuse(413, "tasks_too_large"), "too-large"], [refuse(400, "invalid_tasks"), "refused"]];
  for (const [error, status] of cases) {
    const server = createServer();
    const laptop = createDevice(server);
    laptop.add("Mine");
    server.down = error;
    await laptop.settle();
    assert.deepEqual([laptop.titles(), laptop.cloud.status(), laptop.timers.length], [["Mine"], status, 0]);
  }
});

test("a running timer goes on through a merge", async () => {
  const server = createServer();
  const phone = createDevice(server);
  phone.add("Phone"); await phone.settle();
  const laptop = createDevice(server);
  const task = laptop.add("Focus");
  laptop.store.setState({ timer: { ...laptop.store.getState().timer, taskId: task.id, running: true, startedAt: 7 } });
  await laptop.settle();
  const { timer } = laptop.store.getState();
  assert.deepEqual([laptop.titles().length, timer.taskId, timer.running, timer.startedAt], [2, task.id, true, 7]);
});

test("pasted text with characters a database cannot hold is cleaned", () => {
  const store = createTaskStore();
  assert.equal(store.actions.addTask({ title: "a\0b", notes: "c\0d" }).title, "ab");
  assert.equal(store.getState().tasks[0].notes, "cd");
});

test("own database: this device's list is read after the answer, so nothing typed meanwhile is lost", async () => {
  const task = (id) => ({ id, title: id });
  let local = { tasks: [task("a")], edges: [] };
  const remote = { load: async () => { local = { ...local, tasks: [...local.tasks, task("typed")] }; return { tasks: [task("phone")], edges: [] }; }, save: async () => {} };
  await syncTasks({ remote, local: { load: async () => local, save: async (p) => { local = p; } }, baseStore: { get: async () => null, set: async () => {} } });
  assert.deepEqual(local.tasks.map((t) => t.id).sort(), ["a", "phone", "typed"]);
});
