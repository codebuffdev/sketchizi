import test from "node:test";
import assert from "node:assert/strict";
import { forgetAiKey, keepAiKeyOnlyFor, markAiKeyInUse, readAiKey, readGeminiLimit, rememberGeminiLimit, saveAiKey } from "../src/features/ai/aiKeyStore.js";

const KEY = "sketchizi.aiAsk.byokKey.v1";
const store = () => { const all = new Map(); return { all, getItem: (key) => all.get(key) ?? null, setItem: (key, value) => all.set(key, String(value)), removeItem: (key) => all.delete(key) }; };
const swap = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
test.beforeEach(() => { swap("localStorage", store()); swap("sessionStorage", store()); });
test.after(() => { swap("localStorage", undefined); swap("sessionStorage", undefined); });

test("the key stays until it is removed, and remembers whether it was in use", () => {
  assert.equal(saveAiKey("a", "k1"), true);
  assert.deepEqual(readAiKey("a"), { key: "k1", inUse: true });
  markAiKeyInUse("a", false);
  assert.deepEqual(readAiKey("a"), { key: "k1", inUse: false });
  keepAiKeyOnlyFor("a");
  assert.equal(readAiKey("a").key, "k1");
  forgetAiKey();
  assert.equal(readAiKey("a"), null);
});

test("nobody signed in, or someone else, removes the key", () => {
  saveAiKey("a", "k1"); keepAiKeyOnlyFor(null);
  assert.equal(localStorage.all.size, 0);
  saveAiKey("a", "k1"); keepAiKeyOnlyFor("b");
  assert.equal(localStorage.all.size, 0);
  assert.equal(readAiKey("a"), null);
});

test("a key kept for one tab by the version before is taken over", () => {
  sessionStorage.setItem(KEY, JSON.stringify({ schemaVersion: 1, accountId: "a", key: "old" }));
  assert.deepEqual(readAiKey("a"), { key: "old", inUse: true });
  assert.equal(sessionStorage.all.size, 0);
  assert.equal(localStorage.all.size, 1);
});

test("a browser that blocks storage keeps nothing and breaks nothing", () => {
  const no = () => { throw new Error("blocked"); };
  swap("localStorage", { getItem: no, setItem: no, removeItem: no });
  assert.equal(saveAiKey("a", "k1"), false);
  assert.equal(readAiKey("a"), null);
  forgetAiKey(); keepAiKeyOnlyFor(null);
});

test("the limit Google reported is kept with the key and goes with it", () => {
  saveAiKey("a", "k1");
  assert.equal(readGeminiLimit(), null);
  rememberGeminiLimit({ per: "minute", unit: "tokens", value: 250000, retrySeconds: 27 });
  assert.deepEqual(readGeminiLimit(), { per: "minute", unit: "tokens", value: 250000 });
  rememberGeminiLimit({ per: "day", unit: "requests", value: 20 });
  rememberGeminiLimit({ per: "minute", unit: "requests", value: 5 }); // the daily one says more
  rememberGeminiLimit({ per: "day", unit: "requests", value: 0 }); // nothing to count against
  rememberGeminiLimit({ retrySeconds: 9 });
  assert.deepEqual(readGeminiLimit(), { per: "day", unit: "requests", value: 20 });
  forgetAiKey();
  assert.equal(readGeminiLimit(), null);
  assert.equal(localStorage.all.size, 0);
});
