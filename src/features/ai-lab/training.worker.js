// Trains away from the page, so that the page never waits. It rebuilds the run from its settings; no code comes in from outside.
import { createRun, snapshot, train } from "./math/training.js";

const TICK = 50; // ms between two pictures
let run = null, id = 0, timer = 0, perTick = 10;

const send = () => self.postMessage({ id, ...snapshot(run) });
const stop = () => { clearInterval(timer); timer = 0; };
const tick = () => { train(run, perTick); send(); if (snapshot(run).done) stop(); };

self.onmessage = ({ data }) => {
  if (data.type === "start") { stop(); id = data.id; run = train(createRun(data.settings), data.step || 0); send(); return; }
  if (!run || data.id !== id) return;
  if (data.type === "play") { stop(); perTick = data.perTick; timer = setInterval(tick, TICK); }
  if (data.type === "pause") { stop(); send(); }
  if (data.type === "step") { stop(); train(run, 1); send(); }
};
