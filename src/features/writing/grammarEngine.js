// The page's side of the grammar worker: starts it when there is something to check, remembers lines it has seen, and
// stops it after a while without writing, because it holds a lot of memory.
import { dialectFor } from "./grammarRules.js";
import { setGrammarStatus } from "./writingSettings.js";

const IDLE_MS = 5 * 60 * 1000;
const MAX_CACHED = 4000;

let worker = null, nextId = 0, idleTimer = 0, retryAt = 0;
const waiting = new Map();
const cache = new Map();

export function stopGrammarEngine() {
  clearTimeout(idleTimer);
  worker?.terminate();
  worker = null;
  waiting.forEach(({ reject }) => reject(new Error("stopped")));
  waiting.clear();
  setGrammarStatus("idle");
}

function failed(message) {
  console.warn("[grammar] The checker could not run:", message);
  stopGrammarEngine();
  retryAt = Date.now() + 30000;
  setGrammarStatus("failed");
}

function ask(lines, language, spelling) {
  if (!worker) {
    if (Date.now() < retryAt) return Promise.reject(new Error("unavailable"));
    setGrammarStatus("loading");
    worker = new Worker(new URL("./grammar.worker.js", import.meta.url), { type: "module" });
    worker.onerror = (event) => failed(event.message || "worker error");
    worker.onmessage = ({ data }) => {
      const entry = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) { entry?.reject(new Error(data.error)); failed(data.error); return; }
      setGrammarStatus("ready");
      entry?.resolve(data.results);
    };
  }
  clearTimeout(idleTimer);
  idleTimer = setTimeout(stopGrammarEngine, IDLE_MS);
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, lines, language, spelling, dialect: dialectFor(navigator.language) });
  });
}

/** The raw findings for each line, in order; with `spelling`, misspelled words too. */
export async function checkLines(lines, language, spelling = false) {
  const key = (line) => `${language}${spelling ? "+" : ""}\n${line}`;
  const missing = [...new Set(lines.filter((line) => !cache.has(key(line))))];
  if (missing.length) {
    const results = await ask(missing, language, spelling);
    missing.forEach((line, index) => cache.set(key(line), results[index]));
  }
  const found = lines.map((line) => cache.get(key(line)) || []);
  for (const old of cache.keys()) { if (cache.size <= MAX_CACHED) break; cache.delete(old); }
  return found;
}
