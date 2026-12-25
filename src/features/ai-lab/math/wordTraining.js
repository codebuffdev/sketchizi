// A tiny word model (skip-gram): from one word it guesses the words next to it. To guess well it has to give words that are
// used alike similar numbers. Nothing here knows about workers or the screen.
import { SENTENCES, WORDS, idOf } from "./corpus.js";
import { dot } from "./vectors.js";
import { makeRandom } from "./random.js";

export const BATCH = 32; // pairs per step
export const REACH = 2; // how many words to each side count as neighbours
export const MAX_STEPS = 20000;
const MOST_POINTS = 400, COUNT = WORDS.length;

/** Every word with each of its neighbours, as numbers: `[word, neighbour]`. */
export const PAIRS = Object.freeze(SENTENCES.flatMap((sentence) => { const ids = sentence.split(" ").map(idOf); return ids.flatMap((id, at) => ids.map((other, place) => [id, other, Math.abs(place - at)]).filter(([, , far]) => far > 0 && far <= REACH).map(([word, other]) => [word, other])); }));
const TABLE = Array.from({ length: COUNT }, () => Array(COUNT).fill(0));
for (const [word, other] of PAIRS) TABLE[word][other] += 1;
const SUMS = TABLE.map((row) => row.reduce((sum, value) => sum + value, 0));
/** No model that sees only one word can get below this: several neighbours are really possible. */
export const BEST_LOSS = TABLE.reduce((sum, row, word) => sum - row.reduce((part, value) => part + (value ? value * Math.log(value / SUMS[word]) : 0), 0), 0) / PAIRS.length;
export const BLIND_LOSS = Math.log(COUNT);

/** `vectors` is the table of embeddings, one row for each word; `out` and `bias` turn a row into a score for every word. */
export function createModel({ size, seed }) {
  const random = makeRandom(seed * 17 + 3), table = () => Array.from({ length: COUNT }, () => Array.from({ length: size }, () => random.between(-0.5, 0.5)));
  return { vectors: table(), out: table(), bias: Array(COUNT).fill(0) };
}
export const softmax = (scores) => { const top = Math.max(...scores), raised = scores.map((score) => Math.exp(score - top)), sum = raised.reduce((all, value) => all + value, 0); return raised.map((value) => value / sum); };
/** For one word: the chance of every word to stand next to it. */
export const guess = (model, word) => softmax(model.out.map((row, other) => dot(row, model.vectors[word]) + model.bias[other]));
export const lossOf = (model, pairs) => pairs.reduce((sum, [word, other]) => sum - Math.log(guess(model, word)[other]), 0) / pairs.length;
/** The same over all pairs, faster: each word is guessed only once. */
const lossOfAll = (model) => TABLE.reduce((sum, row, word) => { const chances = guess(model, word); return sum - row.reduce((part, value, other) => part + (value ? value * Math.log(chances[other]) : 0), 0); }, 0) / PAIRS.length;

/** How the loss changes with every number. For a score it is again "guess minus right answer". */
export function gradients(model, pairs) {
  const size = model.vectors[0].length, zero = () => model.vectors.map(() => Array(size).fill(0)), vectors = zero(), out = zero(), bias = Array(COUNT).fill(0);
  for (const [word, right] of pairs) {
    const chances = guess(model, word), row = model.vectors[word];
    for (let other = 0; other < COUNT; other += 1) {
      const blame = (chances[other] - (other === right ? 1 : 0)) / pairs.length;
      bias[other] += blame;
      for (let at = 0; at < size; at += 1) { out[other][at] += blame * row[at]; vectors[word][at] += blame * model.out[other][at]; }
    }
  }
  return { vectors, out, bias };
}
const step = (rows, slopes, rate) => rows.map((row, index) => row.map((value, at) => value - rate * slopes[index][at]));
export const update = (model, slopes, rate) => ({ vectors: step(model.vectors, slopes.vectors, rate), out: step(model.out, slopes.out, rate), bias: model.bias.map((value, index) => value - rate * slopes.bias[index]) });
const isFine = (model) => [...model.vectors, ...model.out, model.bias].every((row) => row.every((value) => Number.isFinite(value) && Math.abs(value) < 1e6));

const point = (run) => ({ step: run.step, train: lossOfAll(run.model) });
/** `settings`: { size, seed, rate } */
export function createRun(settings) {
  const run = { settings, step: 0, broken: false, every: 10, history: [], model: createModel(settings), order: makeRandom(settings.seed * 31 + 5) };
  run.history.push(point(run));
  return run;
}
/** The result only depends on the settings and the total number of steps, not on how they were divided. */
export function train(run, steps = 1) {
  for (let count = 0; count < steps && !run.broken && run.step < MAX_STEPS; count += 1) {
    const pairs = Array.from({ length: BATCH }, () => PAIRS[run.order.pick(PAIRS.length)]), next = update(run.model, gradients(run.model, pairs), run.settings.rate);
    run.step += 1;
    if (isFine(next)) run.model = next; else run.broken = true;
    if (run.step % run.every === 0 || run.broken) {
      run.history.push(point(run));
      if (run.history.length > MOST_POINTS) { run.every *= 2; run.history = run.history.filter((item) => item.step % run.every === 0); }
    }
  }
  return run;
}
export const snapshot = (run) => ({ step: run.step, broken: run.broken, vectors: run.model.vectors, history: run.history, now: point(run), done: run.broken || run.step >= MAX_STEPS });
