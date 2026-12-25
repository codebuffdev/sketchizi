// A training run: dots, a network and a repeatable order. Nothing here knows about workers or the screen.
import { makeData } from "./data.js";
import { createNetwork, gradients, isFine, measure, update } from "./network.js";
import { makeRandom } from "./random.js";

export const BATCH = 10; // dots per step
export const MAX_STEPS = 50000;
const MOST_POINTS = 400; // of the loss chart

const point = (run) => {
  const train = measure(run.network, run.data.train), test = measure(run.network, run.data.test);
  return { step: run.step, train: train.loss, test: test.loss, trainRight: train.accuracy, testRight: test.accuracy };
};

/** `settings`: { data, count, noise, seed, hidden, activation, rate } */
export function createRun(settings) {
  const run = {
    settings, step: 0, broken: false, every: 10, history: [],
    data: makeData(settings.data, settings), network: createNetwork(settings), order: makeRandom(settings.seed * 31 + 5), queue: [],
  };
  run.history.push(point(run));
  return run;
}

/** Trains `steps` steps further. The result only depends on the settings and the total number of steps, not on how they were divided. */
export function train(run, steps = 1) {
  for (let count = 0; count < steps && !run.broken && run.step < MAX_STEPS; count += 1) {
    if (run.queue.length < BATCH) run.queue = run.order.shuffle(run.data.train);
    const next = update(run.network, gradients(run.network, run.queue.splice(0, BATCH)), run.settings.rate);
    run.step += 1;
    if (isFine(next)) run.network = next; else run.broken = true;
    if (run.step % run.every === 0 || run.broken) {
      run.history.push(point(run));
      if (run.history.length > MOST_POINTS) { run.every *= 2; run.history = run.history.filter(({ step }) => step % run.every === 0); }
    }
  }
  return run;
}

/** What the screen needs; plain data, so that a worker can send it. */
export const snapshot = (run) => ({ step: run.step, broken: run.broken, network: run.network, history: run.history, now: point(run), done: run.broken || run.step >= MAX_STEPS });
