import test from "node:test";
import assert from "node:assert/strict";
import { SCHEMA_VERSION, MAX_CODE, MAX_NOTES, aiLabInWords, answer, changeSettings, isNewer, readAiLab, setCode, setNotes, openChapter, settingsOf, solve, workOf } from "../src/features/ai-lab/aiLabModel.js";
import { createAiLab, describeAiLab, hasAiLabContent, setAiLabDescriber, sizeOfAiLab } from "../src/features/ai-lab/newAiLab.js";
import { CHAPTERS } from "../src/features/ai-lab/chapters/index.js";
import { buildAiContext } from "../src/features/ai/workspaceContextBuilder.js";
import { buildTabNotionContent } from "../src/features/notion/notionTabContent.js";
import { contentSignatures, mergeOwnContent } from "../src/features/offline/contentMerge.js";
import { resolveCloudTabMode, tabPatchForMode, withTabModeExtension } from "../src/features/workspace/cloudTabMode.js";
import { isPristineCanvas } from "../src/features/workspace/tabClose.js";
import { contentOf, describeContent, isContentTab } from "../src/features/workspace/tabContent.js";

const ID = "neural-networks";
const filled = () => {
  let lab = readAiLab(createAiLab({ title: "Mine" }));
  lab = changeSettings(lab, { network: { data: "spiral", hidden: [5, 3] }, training: { rate: 0.1 } });
  lab = answer(lab, "bias", 0);
  lab = answer(lab, "relu", 2);
  lab = solve(lab, "spiral", 25);
  return setCode(setNotes(lab, "a weight\nis a number"), "neuron", "function neuron() {}");
};
const documentOf = (aiLab) => ({ elements: [], extensions: withTabModeExtension({}, { type: "ai-lab", aiLab }) });

test("answers, challenges, notes, code and settings come back from a saved file and from the cloud", () => {
  const lab = filled(), back = JSON.parse(JSON.stringify(documentOf(lab)));
  assert.equal(resolveCloudTabMode(back), "ai-lab");
  assert.deepEqual(readAiLab(tabPatchForMode("ai-lab", back).aiLab), lab);
  assert.deepEqual(workOf(lab).answers, [{ id: "bias", choice: 0, correct: false, retried: false }, { id: "relu", choice: 2, correct: true, retried: false }]);
  assert.deepEqual(settingsOf(lab).network.hidden, [5, 3]);
  assert.equal(settingsOf(lab).neuron.w1, 1, "untouched settings have their starting values");
});

test("a second try is noted, and the best score is kept", () => {
  const lab = answer(filled(), "bias", 1);
  assert.deepEqual(workOf(lab).answers[0], { id: "bias", choice: 1, correct: true, retried: true });
  assert.equal(workOf(solve(solve(lab, "spiral", 21), "spiral", 25)).challenges[0].best, 21);
  const same = solve(lab, "spiral", 25);
  assert.equal(same, lab, "nothing new, nothing to save");
  assert.equal(answer(lab, "nothing", 0), lab);
});

test("damaged or hostile data never gets in", () => {
  for (const value of [null, undefined, 5, "x", [], { chapters: [] }, { chapters: { [ID]: null } }, { chapters: { [ID]: { settings: [], answers: {}, notes: 4, code: "x" } } }]) assert.deepEqual(settingsOf(readAiLab(value)), settingsOf(readAiLab(null)));
  const lab = readAiLab(JSON.parse(`{ "section": "<b>", "depth": "deep", "title": 9, "evil": 1, "chapters": { "__proto__": { "notes": "x" }, "other": { "notes": "x" }, "${ID}": {
    "settings": { "network": { "hidden": [900, -4, "a", 2, 2, 2, 2], "count": 1e99, "noise": null, "seed": 1.6, "data": "constructor", "x": 1 }, "training": { "rate": 77 }, "neuron": { "w1": "3" } },
    "answers": [{ "id": "bias", "choice": 0, "correct": true }, { "id": "bias", "choice": 1 }, { "id": "relu", "choice": 9 }, { "id": "toString", "choice": 0 }, null],
    "challenges": [{ "id": "line", "done": "yes", "best": "1" }], "code": [{ "id": "neuron", "text": 5 }, { "id": "loss", "text": "${"y".repeat(MAX_CODE + 50)}" }], "notes": "${"n".repeat(MAX_NOTES + 50)}" } } }`));
  assert.deepEqual(Object.keys(lab.chapters), [ID]);
  assert.deepEqual([lab.section, lab.depth, lab.title, lab.evil], ["neuron", "plain", "AI Lab", undefined]);
  const { network, training, neuron } = settingsOf(lab), work = workOf(lab);
  assert.deepEqual(network, { data: "circle", count: 200, noise: 0.03, hidden: [8, 1, 4], activation: "tanh", seed: 2 });
  assert.deepEqual([training.rate, neuron.w1], [0.3, 1]);
  assert.deepEqual(work.answers, [{ id: "bias", choice: 0, correct: false, retried: false }], "whether it was right is worked out, not believed");
  assert.deepEqual(work.challenges, [{ id: "line", done: false, best: null }]);
  assert.deepEqual([work.notes.length, work.code.length, work.code[0].text.length], [MAX_NOTES, 1, MAX_CODE]);
  assert.equal({}.notes, undefined);
});

test("a lab from a newer version is left alone", () => {
  assert.equal(isNewer({ schemaVersion: SCHEMA_VERSION + 1 }), true);
  for (const value of [null, {}, { schemaVersion: "9" }, createAiLab()]) assert.equal(isNewer(value), false);
});

test("closing asks only when there is something in it", () => {
  const tab = (aiLab) => ({ type: "ai-lab", mode: "ai-lab", name: "Learning", aiLab });
  assert.equal(isContentTab(tab()), true);
  assert.equal(isPristineCanvas({ tab: { ...tab(createAiLab()), name: "AI Lab 1" } }), true);
  assert.equal(isPristineCanvas({ tab: tab(filled()) }), false);
  assert.equal(describeContent(tab(filled())), "2 answers, 1 challenge, code, notes");
  assert.notEqual(contentOf(tab(filled())), contentOf(tab(createAiLab())));
  assert.equal(Boolean(hasAiLabContent({ chapters: { a: null, b: 4 } })), false);
  assert.equal(sizeOfAiLab(null), "Settings");
});

test("two computers: answers, settings and lines of the notes are merged", () => {
  const base = filled(), baseSigs = contentSignatures(documentOf(base).extensions);
  const here = answer(setNotes(changeSettings(base, { neuron: { w1: 2 } }), "a weight, written here\nis a number"), "stack", 1);
  const there = solve(setCode(answer(setNotes(changeSettings(base, { network: { seed: 9 } }), "a weight\nis a number\nand a line from there"), "bias", 1), "loss", "// loss"), "xor", 17);
  const stats = { contested: 0, bothKept: 0, remoteEdited: 0, remoteAdded: 0, localAdded: 0, remoteDeleted: 0, localDeleted: 0 }, contestedIds = [];
  const merged = readAiLab(mergeOwnContent({ local: documentOf(here).extensions, remote: documentOf(there).extensions, baseSigs, stats, contestedIds }).aiLab), work = workOf(merged);
  assert.deepEqual([stats.contested, contestedIds], [0, []]);
  assert.equal(work.notes, "a weight, written here\nis a number\nand a line from there");
  assert.deepEqual(work.answers.map(({ id, choice }) => [id, choice]).sort(), [["bias", 1], ["relu", 2], ["stack", 1]]);
  assert.deepEqual([settingsOf(merged).neuron.w1, settingsOf(merged).network.seed, settingsOf(merged).network.data], [2, 9, "spiral"]);
  assert.deepEqual([work.code.length, work.challenges.length], [2, 2]);
  assert.equal(merged.title, "Mine");
  assert.ok(mergeOwnContent({ local: documentOf({ chapters: 5 }).extensions, remote: documentOf(there).extensions, baseSigs, stats, contestedIds }), "a damaged side does not stop it");
});

test("AI Ask and Notion get the lab in words", () => {
  setAiLabDescriber(null);
  assert.deepEqual(describeAiLab(filled()), []);
  setAiLabDescriber(aiLabInWords);
  const context = buildAiContext({ mode: "ai-lab", lab: describeAiLab(filled()) });
  assert.ok(context.elementCount >= 5);
  const { markdown } = buildTabNotionContent({ aiLab: filled() }, "ai-lab");
  assert.match(markdown, /## My notes\n\na weight\nis a number/);
  assert.match(markdown, /Spiral, hidden layers 5-3/);
  assert.match(markdown, /My answer: It turns \(wrong\)/);
  assert.match(markdown, /```js\nfunction neuron/);
  setAiLabDescriber(null);
});

test("a chapter is complete: every part names a section and has what the screen needs", () => {
  for (const chapter of CHAPTERS) {
    const ids = chapter.sections.map(({ id }) => id);
    assert.equal(typeof chapter.load, "function");
    for (const item of [...chapter.questions, ...chapter.challenges, ...chapter.tour]) assert.ok(ids.includes(item.section), item.id || item.title);
    for (const question of chapter.questions) {
      assert.ok(question.options[question.correct] && question.why, question.id);
      const lab = openChapter(readAiLab(null), chapter.id), after = changeSettings(lab, question.show || {});
      for (const [group, patch] of Object.entries(question.show || {})) for (const [key, value] of Object.entries(patch)) assert.deepEqual(settingsOf(after)[group][key], value, `${question.id}: ${key} is allowed`);
    }
    for (const list of [chapter.questions, chapter.challenges, chapter.tasks]) assert.equal(new Set(list.map(({ id }) => id)).size, list.length);
  }
});
