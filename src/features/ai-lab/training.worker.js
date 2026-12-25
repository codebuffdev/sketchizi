// Trains away from the page, so that the page never waits. It rebuilds the run from its settings; no code comes in from outside.
import { ENGINES } from "./math/engines.js";

const TICK = 50; // ms between two pictures
let engine = ENGINES.network, run = null, id = 0, timer = 0, perTick = 10;

const send = () => self.postMessage({ id, ...engine.snapshot(run) });
const stop = () => { clearInterval(timer); timer = 0; };
const tick = () => { engine.train(run, perTick); send(); if (engine.snapshot(run).done) stop(); };

self.onmessage = ({ data }) => {
  if (data.type === "start") { stop(); id = data.id; engine = ENGINES[data.engine]; run = engine.train(engine.createRun(data.settings), data.step || 0); send(); return; }
  if (!run || data.id !== id) return;
  if (data.type === "play") { stop(); perTick = data.perTick; timer = setInterval(tick, TICK); }
  if (data.type === "pause") { stop(); send(); }
  if (data.type === "step") { stop(); engine.train(run, 1); send(); }
};
