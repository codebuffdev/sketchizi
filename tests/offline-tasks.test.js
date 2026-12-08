import test from "node:test";
import assert from "node:assert/strict";
import { mergeTaskPayloads } from "../src/features/offline/taskMerge.js";
import { syncTasks } from "../src/features/offline/taskSync.js";

const t = (id, title, updatedAt = 0, extra = {}) => ({ id, title, updatedAt, ...extra });
const titles = (payload) => payload.tasks.map((x) => `${x.id}:${x.title}`).join(",");

test("edits on different tasks from two devices are both kept", () => {
  const base = { tasks: [t("1", "a"), t("2", "b")], edges: [] };
  const local = { tasks: [t("1", "a!", 5), t("2", "b")], edges: [] };
  const remote = { tasks: [t("1", "a"), t("2", "b!", 6)], edges: [] };
  const r = mergeTaskPayloads({ base, local, remote });
  assert.equal(titles(r.merged), "1:a!,2:b!");
  assert.equal(r.changedLocal, true);
  assert.equal(r.changedRemote, true);
});

test("the same task edited on both sides: newest updatedAt wins, ties go to this device", () => {
  const base = { tasks: [t("1", "a")], edges: [] };
  const newer = mergeTaskPayloads({ base, local: { tasks: [t("1", "mine", 5)] }, remote: { tasks: [t("1", "theirs", 9)] } });
  assert.equal(newer.merged.tasks[0].title, "theirs");
  const tie = mergeTaskPayloads({ base, local: { tasks: [t("1", "mine", 5)] }, remote: { tasks: [t("1", "theirs", 5)] } });
  assert.equal(tie.merged.tasks[0].title, "mine");
  assert.equal(tie.stats.tasks.contested, 1);
});

test("a task deleted on one side disappears unless the other side edited it", () => {
  const base = { tasks: [t("1", "a"), t("2", "b")], edges: [] };
  const deletedRemotely = mergeTaskPayloads({ base, local: { tasks: [t("1", "a"), t("2", "b")] }, remote: { tasks: [t("2", "b")] } });
  assert.equal(titles(deletedRemotely.merged), "2:b");
  const editBeatsDelete = mergeTaskPayloads({ base, local: { tasks: [t("1", "a edited", 3), t("2", "b")] }, remote: { tasks: [t("2", "b")] } });
  assert.equal(titles(editBeatsDelete.merged), "1:a edited,2:b");
});

test("first sync (no base) keeps the union and never deletes", () => {
  const r = mergeTaskPayloads({ base: null, local: { tasks: [t("1", "a")] }, remote: { tasks: [t("2", "b")] } });
  assert.equal(titles(r.merged), "1:a,2:b");
});

test("edges follow their tasks: no dangling dependency survives a delete", () => {
  const base = { tasks: [t("1", "a"), t("2", "b")], edges: [{ id: "e1", from: "1", to: "2" }] };
  const r = mergeTaskPayloads({ base, local: base, remote: { tasks: [t("1", "a")], edges: [{ id: "e1", from: "1", to: "2" }] } });
  assert.deepEqual(r.merged.edges, []);
});

test("syncTasks writes only the side that changed and records the new base", async () => {
  const writes = { remote: 0, local: 0 };
  let base = { tasks: [t("1", "a")], edges: [] };
  const remote = { load: async () => ({ tasks: [t("1", "a"), t("2", "from phone")], edges: [] }), save: async () => { writes.remote += 1; } };
  const local = { load: async () => ({ tasks: [t("1", "a")], edges: [] }), save: async (p) => { writes.local += 1; assert.equal(p.tasks.length, 2); } };
  const result = await syncTasks({ remote, local, baseStore: { get: async () => base, set: async (v) => { base = v; } } });
  assert.deepEqual(writes, { remote: 0, local: 1 });
  assert.equal(result.wroteLocal, true);
  assert.equal(base.tasks.length, 2);
  // a second run is a no-op
  const again = await syncTasks({ remote: { ...remote, load: async () => base }, local: { ...local, load: async () => base }, baseStore: { get: async () => base, set: async (v) => { base = v; } } });
  assert.equal(again.wroteLocal || again.wroteRemote, false);
});
