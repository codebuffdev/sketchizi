import test from "node:test";
import assert from "node:assert/strict";
import { MAP_WORDS, SENTENCES, WORDS, idOf } from "../src/features/ai-lab/math/corpus.js";
import { countPairs, decode, encode, learnJoins, nameOf } from "../src/features/ai-lab/math/pieces.js";
import { flatten, nearest, similarity, turnTo } from "../src/features/ai-lab/math/vectors.js";
import { BEST_LOSS, BLIND_LOSS, PAIRS, createModel, createRun, gradients, lossOf, snapshot, softmax, train, update } from "../src/features/ai-lab/math/wordTraining.js";
import tokens, { PIECES_TEXT, PUZZLE_SIZE, SHORT_JOINS, SHORT_TOKENS, tokensOf } from "../src/features/ai-lab/chapters/tokens/content.js";
import { cut } from "../src/features/ai-lab/chapters/tokens/cut.js";
import { PUZZLES, atHome, solvedPuzzles, vectorOf, wordSum } from "../src/features/ai-lab/chapters/tokens/reading.js";
import { TASKS } from "../src/features/ai-lab/chapters/tokens/tasks.js";
import { checkTask } from "../src/features/ai-lab/parts/checkTask.js";
import { readReply, runInside } from "../src/features/ai-lab/codeRunner.js";
import { SCHEMA_VERSION, aiLabInWords, answer, changeSettings, isNewer, openChapter, readAiLab, setNotes, settingsOf, solve } from "../src/features/ai-lab/aiLabModel.js";
import { CHAPTERS } from "../src/features/ai-lab/chapters/index.js";
import { CHAPTER_VERSIONS, createAiLab } from "../src/features/ai-lab/newAiLab.js";
import { contentSignatures, mergeOwnContent } from "../src/features/offline/contentMerge.js";
import { withTabModeExtension } from "../src/features/workspace/cloudTabMode.js";

const question = (id) => tokens.questions.find((item) => item.id === id), chosen = (id) => question(id).options[question(id).correct];
const trained = new Map();
const after = (steps, { size = 8, seed = 1, rate = 1 } = {}) => { const key = [steps, size, seed, rate].join(); if (!trained.has(key)) trained.set(key, snapshot(train(createRun({ size, seed, rate }), steps))); return trained.get(key); };

test("cutting and putting together gives back exactly the same text, in every script", () => {
  const { joins } = learnJoins(PIECES_TEXT, question("back").show.pieces.picks);
  assert.equal(joins.length, 20);
  assert.match(question("back").ask, /After 20 joins/);
  for (const text of [PIECES_TEXT, "", " ", "  two  spaces \n\n\ta tab ", "héllo Straße", "नमस्ते दुनिया", "你好,世界", "👩‍🚀 🇮🇳 é", "\uFEFFx", "\u0000\u00a0"]) assert.equal(decode(encode(text, joins), joins), text);
  assert.equal(chosen("back"), "Yes, every letter and space");
  const { chunks, joins: own } = learnJoins(PIECES_TEXT, Array(20).fill(0));
  assert.deepEqual(chunks.flat(), encode(PIECES_TEXT, own), "learning and using the joins cut alike");
});

test("the most common pair is joined, and pairs never cross a word", () => {
  assert.deepEqual(countPairs([[1, 2, 1, 2], [2, 1]]), [{ a: 1, b: 2, count: 2 }, { a: 2, b: 1, count: 2 }]);
  const none = learnJoins(PIECES_TEXT, []), one = learnJoins(PIECES_TEXT, [0]);
  assert.equal(nameOf(256, one.joins), " s");
  assert.equal(one.joins[0].count, 11);
  assert.equal(tokensOf(none.chunks) - tokensOf(one.chunks), 11, "what the answer to the question says");
  const all = learnJoins(PIECES_TEXT, Array(200).fill(0));
  assert.equal(all.pairs.length, 0);
  for (const { id } of all.joins) assert.doesNotMatch(nameOf(id, all.joins), /\S\s/);
  assert.equal(nameOf(0xf0, []), "‹F0›", "a part of a letter has no look");
});

test("three ways to cut: what the questions about them say", () => {
  const text = question("unknown").show.cut.text;
  assert.deepEqual(cut(text, "words").filter(({ known }) => !known).map((item) => item.text), ["zebra"]);
  assert.equal(WORDS.length, 46);
  assert.match(question("unknown").ask, /46 words/);
  assert.equal(cut(text, "chars").length, 32);
  assert.match(question("letters").why, /32 tokens/);
  const pieces = cut(text, "pieces");
  assert.ok(pieces.length < 32 && pieces.length > 6 && pieces.every(({ known }) => known));
  assert.equal(pieces.map((item) => item.text).join(""), text);
});

test("every gradient of the word model equals the measured slope", () => {
  let worst = 0, compared = 0;
  for (const [size, seed] of [[2, 1], [5, 2]]) {
    // Also in the middle of a training, where the numbers are large.
    for (const model of [createModel({ size, seed }), train(createRun({ size, seed, rate: 1 }), 300).model]) {
      const pairs = PAIRS.filter((_, index) => index % 1721 === 0), slopes = gradients(model, pairs), h = 1e-5;
      const measure = (change) => { const plus = structuredClone(model), minus = structuredClone(model); change(plus, h); change(minus, -h); return (lossOf(plus, pairs) - lossOf(minus, pairs)) / (2 * h); };
      for (let word = 0; word < WORDS.length; word += 1) {
        for (let at = 0; at < size; at += 1) for (const part of ["vectors", "out"]) { worst = Math.max(worst, Math.abs(slopes[part][word][at] - measure((copy, by) => { copy[part][word][at] += by; }))); compared += 1; }
        worst = Math.max(worst, Math.abs(slopes.bias[word] - measure((copy, by) => { copy.bias[word] += by; }))); compared += 1;
      }
      assert.ok(lossOf(update(model, slopes, 0.05), pairs) < lossOf(model, pairs));
    }
  }
  assert.equal(compared, 2 * 46 * (2 * 2 + 1) + 2 * 46 * (2 * 5 + 1));
  assert.ok(worst < 1e-6, String(worst));
});

test("the same seed gives the same run, however the steps are divided", () => {
  const settings = { size: 4, seed: 3, rate: 1 }, parts = createRun(settings);
  for (const steps of [1, 249, 350]) train(parts, steps);
  assert.deepEqual(snapshot(parts), snapshot(train(createRun(settings), 600)));
  assert.notDeepEqual(createModel({ size: 4, seed: 4 }), createModel(settings));
});

test("the loss: blind guessing, the best possible, and in between", () => {
  assert.equal(BLIND_LOSS, Math.log(46));
  const { history } = after(3000), all = history.map((point) => point.train);
  assert.ok(Math.abs(all[0] - BLIND_LOSS) < 0.15 && all.at(-1) < all[0] - 1);
  assert.ok(Math.min(...all, after(8000).now.train) > BEST_LOSS && BEST_LOSS > 2);
  assert.ok(Math.abs(after(3000).now.train - lossOf(train(createRun({ size: 8, seed: 1, rate: 1 }), 3000).model, PAIRS)) < 1e-9, "the fast sum is the plain one");
  assert.equal(chosen("zero-loss"), "No, never");
  assert.deepEqual(softmax([1000, 1000]), [0.5, 0.5]);
});

test("words of one kind come together, and with enough numbers the sums with words mostly come out right", () => {
  assert.equal(chosen("no-hint"), "Yes, they have the same neighbours");
  assert.equal(chosen("king"), "queen");
  /** How often all three sums are right at the same time, looked at 20 times after 3,000 steps. */
  const share = (size, seed) => { const run = train(createRun({ size, seed, rate: 1 }), 3000); let right = 0; for (let round = 0; round < 20; round += 1) { const { vectors } = snapshot(train(run, 100)); if (size === 8) assert.equal(atHome(vectors).length, MAP_WORDS.length); right += solvedPuzzles(vectors) === PUZZLES.length ? 0.05 : 0; } return right; };
  const seeds = [1, 2, 3, 4], mean = (size) => seeds.reduce((sum, seed) => sum + share(size, seed), 0) / seeds.length;
  for (const seed of seeds) assert.ok(atHome(after(0, { seed }).vectors).length < 12, "nothing at the start");
  assert.ok(share(8, 1) > 0.99, "the settings that Show me uses");
  assert.ok(mean(8) > 0.7);
  assert.ok(mean(2) < 0.15 && mean(4) < 0.15);
});

test("bank has one row that is somewhat like both its meanings", () => {
  assert.equal(chosen("bank"), "In one place, somewhat like both");
  for (const seed of [1, 2, 3, 4]) {
    const { vectors } = after(3000, { seed }), alike = (a, b) => similarity(vectorOf(vectors, a), vectorOf(vectors, b));
    assert.ok(alike("bank", "river") > alike("river", "money") && alike("bank", "money") > alike("river", "money"), `seed ${seed}`);
  }
});

test("a row with a single 1 says nothing about likeness, and picks one row of the table", () => {
  const { vectors } = after(0), hot = (word) => WORDS.map((other) => (other === word ? 1 : 0));
  assert.equal(similarity(hot("cat"), hot("dog")), 0);
  assert.deepEqual(vectors[0].map((_, column) => hot("cat").reduce((sum, value, index) => sum + value * vectors[index][column], 0)), vectorOf(vectors, "cat"));
  assert.equal(chosen("look-up"), "Exactly one row of the table");
});

test("the flat map keeps distances, and turning it does not change it", () => {
  const plane = [[0, 0, 0], [3, 0, 0], [0, 4, 0], [-1, -2, 0]], { points, kept } = flatten(plane), far = ([a, b], [c, d]) => Math.hypot(a - c, b - d);
  assert.ok(Math.abs(kept - 1) < 1e-9);
  assert.ok(Math.abs(far(points[1], points[2]) - 5) < 1e-6);
  const turned = turnTo(points, points.map(([x, y]) => [-y, x]));
  turned.forEach(([x, y], index) => assert.ok(far([x, y], [-points[index][1], points[index][0]]) < 1e-9));
  const mirrored = turnTo(points, points.map(([x, y]) => [x, -y]));
  mirrored.forEach(([x, y], index) => assert.ok(far([x, y], [points[index][0], -points[index][1]]) < 1e-9));
  const some = after(3000), flat = flatten(MAP_WORDS.map((word) => vectorOf(some.vectors, word)));
  assert.ok(flat.kept > 0.5 && flat.kept < 1);
  assert.deepEqual(flatten([[1, 1], [1, 1]]).points, [[0, 0], [0, 0]]);
  assert.equal(nearest([[1, 0], [0, 1], [2, 0.1]], [1, 0], [0])[0].index, 2);
});

test("each challenge starts unsolved and has a real solution", () => {
  const [short, home, puzzles] = tokens.challenges, base = settingsOf(openChapter(readAiLab(null), "tokens")), given = (challenge, patch = {}) => { const out = structuredClone(base); for (const [group, values] of Object.entries({ ...challenge.setup, ...patch })) Object.assign(out[group], values); return out; };
  assert.equal(short.check({ settings: given(short) }).done, false);
  assert.deepEqual(short.check({ settings: given(short, { pieces: { picks: Array(SHORT_JOINS).fill(0) } }) }), { done: true, score: SHORT_JOINS });
  assert.equal(short.check({ settings: given(short, { pieces: { picks: Array(SHORT_JOINS - 1).fill(0) } }) }).done, false);
  assert.equal(short.check({ settings: given(short, { pieces: { text: "a a a", picks: [0] } }) }).done, false, "another text does not count");
  assert.equal(tokensOf(learnJoins(PIECES_TEXT, Array(SHORT_JOINS).fill(0)).chunks), SHORT_TOKENS);
  assert.equal(home.check({ settings: given(home), run: after(0) }).done, false);
  assert.equal(home.check({ settings: given(home), run: null }).done, false);
  assert.deepEqual(home.check({ settings: given(home, { words: { size: 8 } }), run: after(3000) }), { done: true, score: 8 });
  assert.equal(puzzles.check({ settings: given(puzzles, { words: { size: 8 } }), run: after(3000) }).done, false, "8 numbers are too many");
  for (const seed of [1, 2, 4]) assert.deepEqual(puzzles.check({ settings: given(puzzles, { words: { size: PUZZLE_SIZE } }), run: after(8000, { size: PUZZLE_SIZE, seed }) }), { done: true, score: PUZZLE_SIZE });
});

test("write it yourself: every answer passes, no starting text does, and the wrong number is named", () => {
  const check = (task, code) => { const { values, error } = readReply(runInside({ code, name: task.id, calls: task.calls }), task.calls.length); return error ? { error } : checkTask(task, values); };
  for (const task of TASKS) { assert.equal(check(task, task.solution).ok, true, task.id); assert.equal(check(task, task.starter).ok, false, task.id); }
  const join = TASKS.find(({ id }) => id === "join"), gradient = TASKS.find(({ id }) => id === "gradient");
  assert.equal(check(join, join.solution.replace("i++; // b is used up", "")).ok, false, "a token may be used only once");
  assert.match(check(gradient, "function gradient(chances, right) { return chances.map((p, i) => i === 2 ? 0 : p - (i === right ? 1 : 0)); }").text, /^Wrong: the 3rd slope\. Right: the 1st slope, the 2nd slope\./);
});

/* ---- saving ---- */
const documentOf = (aiLab) => ({ elements: [], extensions: withTabModeExtension({}, { type: "ai-lab", aiLab }) });
const second = () => setNotes(answer(changeSettings(openChapter(setNotes(readAiLab(createAiLab()), "one"), "tokens"), { cut: { text: "mine 👩‍🚀" }, pieces: { picks: [0, 3] } }), "back", 0), "two");

test("each chapter keeps its own work, and it all comes back", () => {
  const lab = second(), back = readAiLab(JSON.parse(JSON.stringify(lab)));
  assert.deepEqual(back, lab);
  assert.deepEqual([back.chapters["neural-networks"].notes, back.chapters.tokens.notes], ["one", "two"]);
  assert.deepEqual([settingsOf(back).cut.text, settingsOf(back).pieces.picks], ["mine 👩‍🚀", [0, 3]]);
  assert.equal(openChapter(lab, "neural-networks").section, "neuron");
  assert.equal(openChapter(lab, "none"), lab);
  assert.match(aiLabInWords(solve(back, "home", 4)).map(({ text }) => text).join("\n"), /Everyone at home \(4 numbers per word\)/);
});

test("only a lab with work in Chapter 2 is marked as newer, so that an older Sketchizi leaves it alone", () => {
  assert.equal(readAiLab(setNotes(readAiLab(null), "x")).schemaVersion, 1);
  assert.equal(openChapter(readAiLab(null), "tokens").schemaVersion, 1);
  assert.equal(second().schemaVersion, 2);
  assert.equal(isNewer(second()), false);
  assert.deepEqual(Object.keys(CHAPTER_VERSIONS), CHAPTERS.map(({ id }) => id));
  assert.equal(Math.max(...Object.values(CHAPTER_VERSIONS)), SCHEMA_VERSION);
});

test("two computers in different chapters: both keep their work and the newer mark", () => {
  const base = setNotes(readAiLab(createAiLab()), "one"), merge = (local, remote) => mergeOwnContent({ local: documentOf(local).extensions, remote: documentOf(remote).extensions, baseSigs: contentSignatures(documentOf(base).extensions), stats: { contested: 0, bothKept: 0, remoteEdited: 0, remoteAdded: 0, localAdded: 0, remoteDeleted: 0, localDeleted: 0 }, contestedIds: [] }).aiLab;
  const first = answer(base, "bias", 1), other = second();
  for (const merged of [merge(first, other), merge(other, first)]) {
    assert.equal(merged.schemaVersion, 2);
    const lab = readAiLab(merged);
    assert.deepEqual([lab.chapters["neural-networks"].answers.length, lab.chapters.tokens.answers.length, lab.chapters.tokens.notes], [1, 1, "two"]);
  }
  assert.equal(merge(first, { ...other, schemaVersion: 7 }).schemaVersion, 7, "a mark from an even newer version stays");
});

test("damaged text, joins and words do no harm", () => {
  const read = (settings) => settingsOf(readAiLab({ chapter: "tokens", chapters: { tokens: { settings } } }));
  const { cut: text, pieces, near, words } = read({ cut: { text: "x".repeat(9000), way: "__proto__" }, pieces: { text: 5, picks: [99, -1, "a", 1.4, null, ...Array(500).fill(0)] }, near: { word: "nothing", a: null }, words: { size: 900, seed: "x" } });
  assert.deepEqual([text.text.length, text.way, pieces.text, near.word, near.a, words.size, words.seed], [2000, "chars", PIECES_TEXT, "cat", "king", 8, 1]);
  assert.deepEqual([pieces.picks.length, ...pieces.picks.slice(0, 5)], [60, 9, 0, 0, 1, 0]);
  assert.equal(read({ cut: { text: `${"x".repeat(1999)}👩` } }).cut.text, "x".repeat(1999), "no half letter is kept");
  assert.equal(read({ cut: { text: "" } }).cut.text, "", "an empty text may stay empty");
});

test("the sentences are always the same", () => {
  assert.equal(SENTENCES.length, 360);
  assert.ok(MAP_WORDS.every((word) => idOf(word) >= 0));
  assert.equal(new Set(WORDS).size, WORDS.length);
  assert.equal(wordSum(after(3000).vectors, "king", "man", "woman").some(({ word }) => ["king", "man", "woman"].includes(word)), false);
});
