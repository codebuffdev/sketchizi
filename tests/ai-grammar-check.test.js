import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { AI_QUESTION, MAX_AI_CHARS, carryOver, findingsFrom, piecesFor, readFindings } from "../src/features/writing/aiFindings.js";
import { linesToCheck } from "../src/features/writing/grammarRules.js";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const TEXT = "First line is fine.\nHe is good in chess and he is good in maths.";
const { pieces } = piecesFor(linesToCheck(TEXT));
const answer = (list) => JSON.stringify(list);

test("an answer becomes findings on just the wrong words", () => {
  const [one, ...rest] = findingsFrom(answer([{ id: "part-2", from: "good in chess", to: "good at chess", why: "We say good at." }]), pieces);
  assert.equal(rest.length, 0);
  assert.equal(TEXT.slice(one.start, one.end), "in");
  assert.deepEqual([one.words, one.message, one.fixes], ["in", "We say good at.", [{ type: "replace", text: "at" }]]);
});

test("text around the JSON, curly quotes and a cut-off answer are read", () => {
  const text = "He don't know.\nShe go home.";
  const parts = piecesFor(linesToCheck(text)).pieces;
  assert.equal(findingsFrom("```json\n[{\"id\":\"part-1\",\"from\":\"don’t\",\"to\":\"doesn’t\",\"why\":\"x\"}]\n```", parts)[0].words, "don't");
  assert.equal(findingsFrom("[{\"id\":\"part-2\",\"from\":\"go\",\"to\":\"goes\",\"why\":\"x\"},{\"id\":\"part-1\",\"fr", parts).length, 1);
  assert.deepEqual(findingsFrom("[]", parts), []);
  assert.throws(() => findingsFrom("Your text is fine.", parts), { code: "unreadable_answer" });
});

test("what does not fit the text exactly is never offered", () => {
  const bad = [
    { id: "part-2", from: "good in", to: "good at" }, // twice in the line
    { id: "part-2", from: "aths", to: "x" }, // inside a word
    { id: "part-9", from: "chess", to: "x" }, { id: "part-2", from: "tennis", to: "x" },
    { id: "part-1", from: "line", to: "line" }, { id: "part-1", from: "line", to: "a\nb" }, { id: "part-1", from: "line", to: "y".repeat(200) },
    { id: "part-1", from: 4, to: "x" }, null, "text",
  ];
  assert.deepEqual(findingsFrom(answer(bad), pieces), []);
  assert.equal(findingsFrom(answer([{ id: "part-1", from: "First line", to: "One" }, { id: "part-1", from: "line is", to: "x" }]), pieces).length, 1, "no overlap");
});

test("long texts are sent in parts from the caret on, and places stay right", () => {
  const long = "She like tea. ".repeat(900).trim();
  const start = piecesFor([{ text: long, start: 10 }]);
  assert.equal(start.partial, true);
  assert.ok(start.pieces.every((piece) => piece.text.length <= 1500 && long.startsWith(piece.text, piece.start - 10)));
  assert.ok(start.pieces.reduce((sum, piece) => sum + piece.text.length, 0) <= MAX_AI_CHARS);
  const later = piecesFor([{ text: long, start: 10 }], 9000).pieces[0];
  assert.ok(later.start <= 9000 && later.start + later.text.length >= 9000);
  assert.ok(AI_QUESTION.length < 4000);
});

test("findings move along with the text until their own words change", () => {
  const found = findingsFrom(answer([{ id: "part-1", from: "fine", to: "good" }, { id: "part-2", from: "in maths", to: "at maths" }]), pieces);
  const after = TEXT.replace("fine", "good");
  const moved = carryOver(found, TEXT, `Oh. ${TEXT}`);
  assert.deepEqual(moved.map((item) => item.start - 4), found.map((item) => item.start));
  assert.deepEqual(carryOver(found, TEXT, after).map((item) => after.slice(item.start, item.end)), ["in"]);
  assert.equal(carryOver(found, TEXT, "").length, 0);
});

test("text only leaves the device when the button is pressed, and one press is one question", async () => {
  const [button, client, checker, card] = await Promise.all(["AiCheckButton.jsx", "aiCheck.js", "writingChecker.js", "WritingCheck.jsx"].map((name) => read(`../src/features/writing/${name}`)));
  assert.match(button, /onClick=\{run\}/);
  assert.equal(button.match(/checkWithAi\(field, checkWithAi\)/g).length, 1);
  assert.doesNotMatch(checker + card, /aiCheck\.js/);
  assert.equal(client.match(/createRequestId\(\)/g).length, 1);
  assert.match(client, /classifyChatFailure\(error, true\) !== "unknown"\) throw error;\s*response = await waitForAnswer\(requestId\)/);
});

test("a mistake that is there twice is found twice, and a wrong part number is put right", () => {
  const text = "She go home. We eat. She go home.\nI recieved it and he recieved it.\nWe was late – again.";
  const parts = piecesFor(linesToCheck(text)).pieces;
  const words = (list) => findingsFrom(answer(list), parts).map((item) => [item.start, item.words]);
  assert.deepEqual(words([{ id: "part-1", from: "She go home", to: "She goes home" }]), [[4, "go"], [25, "go"]]);
  const spelled = { id: "part-2", from: "recieved", to: "received" };
  assert.equal(words([spelled]).length, 0, "one entry for two places: which one is not certain");
  assert.equal(words([spelled, spelled]).length, 2);
  assert.deepEqual(words([{ id: "part-1", from: "We was late - again", to: "We were late - again" }]).map(([, word]) => word), ["was"]);
  assert.equal(words([{ id: "part-9", from: "late", to: "early" }]).length, 0, "one word is too little to go by");
  assert.match(AI_QUESTION, /spelling/);
});

test("mistakes that fit nowhere are an error, a clean text is not", () => {
  assert.throws(() => readFindings(answer([{ id: "part-1", from: "not there at all", to: "x" }]), pieces), { code: "unreadable_answer" });
  assert.deepEqual(readFindings("[]", pieces), []);
  assert.deepEqual(readFindings(answer([{ id: "part-1", from: "fine", to: "fine" }]), pieces), []);
});
