// A small model that learns where to look. Five cards lie in a row; each has a name and a thing. A question names
// a card, or a place in the row, or both; the answer is the thing on that card.
import { attend } from "./attention.js";
import { makeRandom } from "./random.js";
import { softmax } from "./wordTraining.js";

export const NAMES = Object.freeze(["Ada", "Ben", "Cleo", "Dan", "Eva", "Finn"]);
export const THINGS = Object.freeze(["apple", "book", "cup", "drum", "egg", "flute"]);
export const CARDS = 5, BATCH = 32, MAX_STEPS = 20000, TESTS = 200;
const MOST_POINTS = 400;
export const TASKS = Object.freeze(["name", "place", "both"]);
const asked = (task) => ({ name: task !== "place", place: task !== "name" });

const numbers = (count) => Array.from({ length: count }, (_, index) => index);
/** `{ names, things, byName, byPlace }`: what lies on each card, and which card each question means. */
export const makeRow = (random) => ({ names: random.shuffle(numbers(NAMES.length)).slice(0, CARDS), things: random.shuffle(numbers(THINGS.length)).slice(0, CARDS), byName: random.pick(CARDS), byPlace: random.pick(CARDS) });
export const TEST_ROWS = Object.freeze((() => { const random = makeRandom(4242); return Array.from({ length: TESTS }, () => makeRow(random)); })());

const table = (rows, size, fill) => Array.from({ length: rows }, () => Array.from({ length: size }, fill));
/** Each head has its own queries, keys and values: one row for each name, place and thing. `answers` turns the mix into scores. */
export function createModel({ size, heads, seed }) {
  const random = makeRandom(seed * 17 + 3), some = () => random.between(-0.5, 0.5);
  return {
    heads: Array.from({ length: heads }, () => ({ askName: table(NAMES.length, size, some), askPlace: table(CARDS, size, some), keyName: table(NAMES.length, size, some), keyPlace: table(CARDS, size, some), value: table(THINGS.length, size, some) })),
    answers: [0, 1].map(() => ({ weights: table(THINGS.length, size * heads, some), bias: Array(THINGS.length).fill(0) })),
  };
}
const sum = (a, b) => a.map((value, index) => value + b[index]);
const questionsOf = (row, task) => { const { name, place } = asked(task); return [...(name ? [{ part: 0, card: row.byName }] : []), ...(place ? [{ part: 1, card: row.byPlace }] : [])]; };

/** The whole way from a row of cards to the answers. */
export function guess(model, row, { task, places }) {
  const { name, place } = asked(task), who = row.names[row.byName];
  const looks = model.heads.map((head) => {
    const query = head.askName[0].map((_, at) => (name ? head.askName[who][at] : 0) + (place ? head.askPlace[row.byPlace][at] : 0));
    const keys = row.names.map((owner, card) => (places ? sum(head.keyName[owner], head.keyPlace[card]) : head.keyName[owner])), values = row.things.map((thing) => head.value[thing]);
    return { query, keys, values, ...attend(query, keys, values) };
  });
  const seen = looks.flatMap(({ out }) => out);
  const answers = questionsOf(row, task).map(({ part, card }) => { const { weights, bias } = model.answers[part]; return { part, right: row.things[card], chances: softmax(weights.map((line, thing) => line.reduce((all, weight, at) => all + weight * seen[at], bias[thing]))) }; });
  return { looks, seen, answers };
}
export const lossOf = (model, rows, settings) => rows.reduce((all, row) => { const { answers } = guess(model, row, settings); return all + answers.reduce((part, { chances, right }) => part - Math.log(chances[right]), 0) / answers.length; }, 0) / rows.length;

const emptyLike = (value) => (Array.isArray(value) ? value.map(emptyLike) : typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, part]) => [key, emptyLike(part)])) : 0);
/** How the mean loss changes with every number of the model. */
export function gradients(model, rows, settings) {
  const slopes = emptyLike(model), size = model.heads[0].value[0].length, { name, place } = asked(settings.task);
  for (const row of rows) {
    const { looks, seen, answers } = guess(model, row, settings), share = 1 / (rows.length * answers.length), back = seen.map(() => 0);
    for (const { part, right, chances } of answers) chances.forEach((chance, thing) => {
      const blame = (chance - (thing === right ? 1 : 0)) * share, line = slopes.answers[part].weights[thing];
      slopes.answers[part].bias[thing] += blame;
      for (let at = 0; at < seen.length; at += 1) { line[at] += blame * seen[at]; back[at] += blame * model.answers[part].weights[thing][at]; }
    });
    looks.forEach(({ query, keys, values, shares }, index) => {
      const own = back.slice(index * size, (index + 1) * size), slope = slopes.heads[index], pull = values.map((value) => value.reduce((all, number, at) => all + number * own[at], 0)), mean = pull.reduce((all, value, card) => all + value * shares[card], 0);
      keys.forEach((key, card) => {
        const blame = (shares[card] * (pull[card] - mean)) / Math.sqrt(size);
        for (let at = 0; at < size; at += 1) {
          slope.value[row.things[card]][at] += shares[card] * own[at];
          slope.keyName[row.names[card]][at] += blame * query[at];
          if (settings.places) slope.keyPlace[card][at] += blame * query[at];
          if (name) slope.askName[row.names[row.byName]][at] += blame * key[at];
          if (place) slope.askPlace[row.byPlace][at] += blame * key[at];
        }
      });
    });
  }
  return slopes;
}
export const update = (value, slope, rate) => (Array.isArray(value) ? value.map((part, index) => update(part, slope[index], rate)) : typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, part]) => [key, update(part, slope[key], rate)])) : value - rate * slope);

/** Mean loss and the share of right answers, with rows that the training never uses. */
export function test(model, settings) {
  let loss = 0, right = 0, all = 0;
  for (const row of TEST_ROWS) for (const { chances, right: thing } of guess(model, row, settings).answers) { loss -= Math.log(chances[thing]); right += chances.indexOf(Math.max(...chances)) === thing ? 1 : 0; all += 1; }
  return { train: loss / all, right: right / all };
}
/** How much each head looks at the card meant by name and at the card meant by place, as a mean over the test rows. */
export const habits = (model, settings) => {
  const sums = model.heads.map(() => ({ byName: 0, byPlace: 0 }));
  for (const row of TEST_ROWS) guess(model, row, settings).looks.forEach(({ shares }, index) => { sums[index].byName += shares[row.byName] / TESTS; sums[index].byPlace += shares[row.byPlace] / TESTS; });
  return sums;
};
const isFine = (value) => (typeof value === "object" ? Object.values(value).every(isFine) : Number.isFinite(value) && Math.abs(value) < 1e6);
const point = (run) => ({ step: run.step, ...test(run.model, run.settings) });

/** `settings`: { task, places, size, heads, seed, rate } */
export function createRun(settings) {
  const run = { settings, step: 0, broken: false, every: 10, history: [], model: createModel(settings), order: makeRandom(settings.seed * 31 + 5) };
  run.history.push(point(run));
  return run;
}
/** The result only depends on the settings and the total number of steps, not on how they were divided. */
export function train(run, steps = 1) {
  for (let count = 0; count < steps && !run.broken && run.step < MAX_STEPS; count += 1) {
    const rows = Array.from({ length: BATCH }, () => makeRow(run.order)), next = update(run.model, gradients(run.model, rows, run.settings), run.settings.rate);
    run.step += 1;
    if (isFine(next)) run.model = next; else run.broken = true;
    if (run.step % run.every === 0 || run.broken) {
      run.history.push(point(run));
      if (run.history.length > MOST_POINTS) { run.every *= 2; run.history = run.history.filter((item) => item.step % run.every === 0); }
    }
  }
  return run;
}
export const snapshot = (run) => ({ step: run.step, broken: run.broken, model: run.model, history: run.history, now: point(run), done: run.broken || run.step >= MAX_STEPS });
