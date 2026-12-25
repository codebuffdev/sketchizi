import test from "node:test";
import assert from "node:assert/strict";
import { attend, scoresOf } from "../src/features/ai-lab/math/attention.js";
import { CARDS, NAMES, TEST_ROWS, createModel, createRun, gradients, guess, habits, lossOf, makeRow, snapshot, test as measure, train, update } from "../src/features/ai-lab/math/attentionTraining.js";
import { makeRandom } from "../src/features/ai-lab/math/random.js";
import attention, { MOST_NUMBERS } from "../src/features/ai-lab/chapters/attention/content.js";
import { SENTENCES, VECTORS, askWith, lookAround, mixed, sharesOf, wordsOf } from "../src/features/ai-lab/chapters/attention/sentence.js";
import { TASKS } from "../src/features/ai-lab/chapters/attention/tasks.js";
import { checkTask } from "../src/features/ai-lab/parts/checkTask.js";
import { readReply, runInside } from "../src/features/ai-lab/codeRunner.js";
import { changeSettings, isNewer, openChapter, readAiLab, setNotes, settingsOf } from "../src/features/ai-lab/aiLabModel.js";

const question = (id) => attention.questions.find((item) => item.id === id), chosen = (id) => question(id).options[question(id).correct];
const close = (a, b, by = 1e-9) => a.length === b.length && a.every((value, index) => Math.abs(value - b[index]) < by);
const base = settingsOf(openChapter(readAiLab(null), "attention")), given = (patch) => { const out = structuredClone(base); for (const [group, values] of Object.entries(patch)) Object.assign(out[group], values); return out; };
const runs = new Map();
const after = (steps, model) => { const settings = attention.runs.settings(given({ model })), key = JSON.stringify([steps, settings]); if (!runs.has(key)) runs.set(key, snapshot(train(createRun(settings), steps))); return runs.get(key); };

test("attention: scores, shares and the mix by hand", () => {
  const { scores, shares, out } = attend([1, 0, 0, 0], [[2, 9, 9, 9], [0, 1, 1, 1]], [[10], [20]]);
  assert.deepEqual(scores, [1, 0]);
  assert.ok(close(shares, [Math.E / (Math.E + 1), 1 / (Math.E + 1)]));
  assert.ok(Math.abs(out[0] - (10 * shares[0] + 20 * shares[1])) < 1e-12);
  assert.deepEqual(attend([1, 1], [[1, 1], [5, 5]], [[3], [4]], 0).shares, [1, 0], "what may not be seen gets nothing");
  assert.equal(scoresOf([1000, 0], [[1000, 0]]).length, 1);
});

test("mixing by hand: what the questions say", () => {
  const words = wordsOf("river"), { amounts } = question("halfway").show.look, [x, y] = mixed(words, amounts);
  assert.deepEqual([words[4], words[5]], ["river", "bank"]);
  assert.ok(close([x, y], VECTORS.bank.map((value, index) => (value + VECTORS.river[index]) / 2)));
  const before = sharesOf(words, Array(7).fill(1)), more = sharesOf(words, question("shares").show.look.amounts);
  assert.ok(more.every((share, index) => (index === 4 ? share > before[index] : share < before[index])));
  assert.equal(chosen("shares"), "They get smaller");
  assert.deepEqual(sharesOf(words, Array(7).fill(0)), [0, 0, 0, 0, 0, 1], "nothing at all is only itself");
});

test("asking with a query: river wins, and a longer query makes it clearer", () => {
  const words = wordsOf("river"), at = (id) => { const { ask } = question(id).show; return askWith(words, [ask.water, ask.money]).shares; };
  const one = at("point"), two = at("longer");
  assert.equal(words[one.indexOf(Math.max(...one))], chosen("point"));
  assert.equal(question("longer").show.ask.water, 2 * question("point").show.ask.water, "twice as long");
  assert.ok(two[4] > one[4] + 0.1);
  assert.ok(close(askWith(words, [0, 0]).shares, Array(6).fill(1 / 6)));
});

test("order does not matter without places, and looking back hides what comes later", () => {
  for (const id of Object.keys(SENTENCES)) {
    const words = wordsOf(id), turned = [...words].reverse();
    assert.ok(close(lookAround(words, false)[words.indexOf("bank")].out, lookAround(turned, false)[turned.indexOf("bank")].out));
    const back = lookAround(words, true);
    assert.deepEqual(back[0].shares, words.map((_, index) => (index ? 0 : 1)));
    back.forEach(({ shares }, at) => { assert.ok(shares.every((share, index) => (index > at ? share === 0 : share > 0))); assert.ok(Math.abs(shares.reduce((sum, share) => sum + share, 0) - 1) < 1e-12); });
  }
  assert.equal(chosen("order"), "No, exactly the same");
  const both = wordsOf("both"), first = both.indexOf("bank"), last = both.lastIndexOf("bank"), all = lookAround(both, false), back = lookAround(both, true);
  assert.ok(close(all[first].out, all[last].out), "the two banks stay alike");
  assert.ok(back[first].out[0] - back[first].out[1] > 0.5 && !close(back[first].out, back[last].out, 0.1), "looking back they differ");
});

test("every gradient of the attention model equals the measured slope", () => {
  let worst = 0, compared = 0;
  for (const settings of [{ task: "name", places: false, heads: 1, size: 2 }, { task: "place", places: true, heads: 1, size: 3 }, { task: "both", places: true, heads: 2, size: 3 }, { task: "both", places: false, heads: 3, size: 2 }]) {
    const random = makeRandom(9), rows = Array.from({ length: 4 }, () => makeRow(random));
    for (const model of [createModel({ ...settings, seed: 3 }), train(createRun({ ...settings, seed: 3, rate: 1 }), 250).model]) {
      const slopes = gradients(model, rows, settings), h = 1e-5;
      const walk = (value, slope) => { for (const key of Object.keys(value)) { if (typeof value[key] === "object") { walk(value[key], slope[key]); continue; } const kept = value[key]; value[key] = kept + h; const up = lossOf(model, rows, settings); value[key] = kept - h; const down = lossOf(model, rows, settings); value[key] = kept; worst = Math.max(worst, Math.abs((up - down) / (2 * h) - slope[key])); compared += 1; } };
      walk(model, slopes);
      assert.ok(lossOf(update(model, slopes, 0.02), rows, settings) < lossOf(model, rows, settings));
    }
  }
  assert.ok(compared > 1000 && worst < 1e-6, `${compared} ${worst}`);
});

test("the rows of cards are fair, and the test rows are always the same", () => {
  assert.equal(TEST_ROWS.length, 200);
  for (const { names, things, byName, byPlace } of TEST_ROWS) assert.ok(new Set(names).size === CARDS && new Set(things).size === CARDS && byName < CARDS && byPlace < CARDS);
  assert.equal(new Set(TEST_ROWS.map(({ byPlace }) => byPlace)).size, CARDS);
  assert.ok(NAMES.includes("Ben"));
});

test("the same seed gives the same run, however the steps are divided", () => {
  const settings = { task: "both", places: true, heads: 2, size: 3, seed: 5, rate: 1 }, parts = createRun(settings);
  for (const steps of [1, 149, 250]) train(parts, steps);
  assert.deepEqual(snapshot(parts), snapshot(train(createRun(settings), 400)));
});

test("it learns where to look without being told, and without places it can only guess", () => {
  for (const seed of [1, 2, 3, 4]) {
    const model = { ...question("found").show.model, seed }, run = after(1000, model);
    assert.ok(measure(createModel({ ...model }), model).right < 0.35, "nothing at the start");
    assert.equal(run.now.right, 1);
    assert.ok(habits(run.model, model)[0].byName > 0.8, "it really looks at that card");
    const blind = after(1500, { ...question("no-places").show.model, seed }).now;
    assert.ok(blind.right < 0.3 && blind.train > Math.log(5) - 0.05, String(blind.right));
  }
});

test("one head gets about 6 in 10, two heads divide the work", () => {
  for (const seed of [1, 2, 3, 4]) {
    const one = { ...question("one-head").show.model, seed }, two = { ...question("divide").show.model, seed };
    const { right } = after(2000, one).now;
    assert.ok(right > 0.52 && right < 0.7, `seed ${seed}: ${right}`);
    const run = after(1500, two), looks = habits(run.model, two);
    assert.equal(run.now.right, 1);
    const [a, b] = looks[0].byName > looks[1].byName ? looks : [...looks].reverse();
    assert.ok(a.byName > 0.8 && b.byPlace > 0.8 && a.byPlace < 0.3 && b.byName < 0.3);
  }
});

test("each challenge starts unsolved and has a real solution", () => {
  const [fair, third, two] = attention.challenges, state = (challenge, patch = {}) => { const settings = given(challenge.setup); for (const [group, values] of Object.entries(patch)) Object.assign(settings[group], values); return settings; };
  assert.equal(fair.check({ settings: state(fair) }).done, false);
  assert.equal(fair.check({ settings: state(fair, { ask: { water: 4, money: 4 } }) }).done, true);
  assert.equal(fair.check({ settings: state(fair, { ask: { water: 4, money: 0 } }) }).done, false);
  assert.equal(fair.check({ settings: state(fair, { text: { sentence: "river" }, ask: { water: 4, money: 4 } }) }).done, false);
  const played = (challenge, patch, steps = 2000) => { const settings = state(challenge, { model: patch }); return challenge.check({ settings, run: after(steps, settings.model) }); };
  assert.equal(played(third, {}).done, false);
  assert.deepEqual(played(third, { places: true }), { done: true, score: 8 });
  assert.deepEqual(played(third, { places: true, size: 2 }), { done: true, score: 2 });
  assert.equal(played(two, {}).done, false);
  assert.deepEqual(played(two, { heads: 2, size: 3 }), { done: true, score: MOST_NUMBERS });
  assert.deepEqual(played(two, { heads: 2, size: 2, seed: 2 }), { done: true, score: 4 });
  assert.equal(played(two, { heads: 2, size: 4 }).done, false, "8 numbers are too many");
  for (const challenge of [third, two]) { assert.equal(challenge.check({ settings: state(challenge), run: null }).done, false); assert.equal(challenge.check({ settings: state(challenge), run: after(0, state(challenge).model) }).done, false); }
});

test("write it yourself: every answer passes and no starting text does", () => {
  const check = (task, code) => { const { values, error } = readReply(runInside({ code, name: task.id, calls: task.calls }), task.calls.length); return error ? { error } : checkTask(task, values); };
  for (const task of TASKS) { assert.equal(check(task, task.solution).ok, true, task.id); assert.equal(check(task, task.starter).ok, false, task.id); }
  const score = TASKS.find(({ id }) => id === "score");
  assert.equal(check(score, score.solution.replace(" / Math.sqrt(key.length)", "")).ok, false, "the root matters");
});

test("work in Chapter 3 is marked as version 3 and comes back; damaged settings do no harm", () => {
  const lab = setNotes(changeSettings(openChapter(readAiLab(null), "attention"), { look: { amounts: [0, 3] }, model: { places: false } }), "x");
  assert.equal(lab.schemaVersion, 3);
  assert.equal(isNewer(lab), false);
  assert.deepEqual(readAiLab(JSON.parse(JSON.stringify(lab))), lab);
  assert.equal(settingsOf(lab).model.places, false);
  const bad = settingsOf(readAiLab({ chapter: "attention", chapters: { attention: { settings: { text: { sentence: "__proto__" }, look: { amounts: [null, 1e99, "a"] }, ask: { water: NaN }, map: { back: "yes", word: 99 }, model: { heads: 50, size: -1, task: "constructor" }, row: { number: 1e9 } } } } }));
  assert.deepEqual([bad.text.sentence, bad.look.amounts, bad.ask.water, bad.map.back, bad.map.word, bad.model.heads, bad.model.size, bad.model.task, bad.row.number], ["river", [1, 10, 1], 0, false, 6, 3, 2, "name", 200]);
  assert.ok(guess(createModel(bad.model), TEST_ROWS[bad.row.number - 1], bad.model).answers.length);
});
