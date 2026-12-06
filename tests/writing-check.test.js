import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ISSUE_KINDS, LONG_SENTENCE_WORDS, analyzeWriting, applyWritingFixes, gradeLabel, isFixable, looksLikeIdentifier, readingTimeLabel, textStats,
} from "../src/features/canvas/writingCheck.js";
import { applyTextContent, wrapToWidth } from "../src/features/canvas/textFormatting.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const kinds = (text) => analyzeWriting(text).issues.map((issue) => issue.kind);
const fixAll = (text) => applyWritingFixes(text, { ids: "all", only: "fix" });

/* ------------------------------------------------------------------ detectors */

test("typos and missing apostrophes get a replacement that keeps the original capitalisation", () => {
  assert.equal(fixAll("We recieve teh data"), "We receive the data");
  assert.equal(fixAll("Teh plan"), "The plan");
  assert.equal(fixAll("TEH PLAN"), "THE PLAN");
  assert.equal(fixAll("We dont know and cant say"), "We don't know and can't say");
  assert.equal(fixAll("please dont"), "please don't");
  assert.deepEqual(kinds("this is fine"), []);
});

test("words that are real words are never 'corrected'", () => {
  assert.deepEqual(kinds("He lets it go and it wont matter"), []);
  assert.deepEqual(kinds("Im here"), [], "only lowercase 'im' is treated as a missing apostrophe");
  assert.equal(fixAll("im here"), "I'm here");
});

test("standalone i becomes I, but i.e., i/o and identifiers are left alone", () => {
  // The lowercase opening "so" is advice, not an error, so Fix all leaves it to the author.
  assert.equal(fixAll("so do i. and i'm sure i will"), "so do I. And I'm sure I will");
  assert.deepEqual(kinds("Use i.e. this and i/o and a_i and i18n"), []);
});

test("repeated words on one line are collapsed; 'had had' and 'that that' are legitimate", () => {
  assert.equal(fixAll("this is is a test"), "this is a test");
  assert.equal(fixAll("the The cat sat"), "the cat sat");
  assert.deepEqual(kinds("he had had enough"), []);
  assert.deepEqual(kinds("said that that works"), []);
  assert.deepEqual(kinds("yes\nyes"), [], "a repeat across lines is a deliberate second line");
});

test("spacing: doubled spaces, space before punctuation, missing space after punctuation", () => {
  assert.equal(fixAll("one  two"), "one two");
  assert.equal(fixAll("well , it works ; ok"), "well, it works; ok");
  assert.equal(fixAll("so,we go"), "so, we go");
  assert.equal(fixAll("It ends.Next one"), "It ends. Next one");
  assert.deepEqual(kinds("    indented\n  another"), [], "indentation is not an error");
  assert.deepEqual(kinds("1,000 and 3.14 and 10:30"), []);
});

test("diagram labels and identifiers are left alone", () => {
  for (const label of ["api gateway", "GET,POST", "v1.Beta", "node.js", "user_id", "camelCaseName", "https://x.io/a_b", "db-primary"]) {
    assert.deepEqual(kinds(label), [], label);
  }
});

test("a mid-text sentence start is fixed; the first character is only advice and only for real prose", () => {
  const text = "this is a longer piece. and it continues here.";
  const issues = analyzeWriting(text).issues.filter((issue) => issue.kind === "capital");
  assert.deepEqual(issues.map((issue) => [issue.start, issue.severity]), [[0, "style"], [24, "fix"]]);
  assert.equal(fixAll(text), "this is a longer piece. And it continues here.", "Fix all leaves the first character to the author");
  assert.deepEqual(kinds("api gateway"), []);
  assert.deepEqual(kinds("two words"), []);
});

test("a sentence ending in the pronoun I still starts the next one with a capital", () => {
  assert.equal(fixAll("Maybe so do I. and then we go."), "Maybe so do I. And then we go.");
});

test("a missing space after a sentence end is fixed, but file-ish tokens like Next.JS are not split", () => {
  assert.equal(fixAll("It ends.Next one"), "It ends. Next one");
  assert.deepEqual(kinds("We use Next.JS daily"), []);
  assert.deepEqual(kinds("See report.Final2 and a/b.Cd"), []);
});

test("abbreviations and list markers do not trigger sentence-start capitalisation", () => {
  assert.deepEqual(kinds("Use tools e.g. hammers or i.e. things."), []);
  assert.deepEqual(kinds("1. apples\n2. pears"), []);
  assert.deepEqual(kinds("See a. item"), []);
});

test("wordy phrases carry a replacement and are style advice, not mechanical errors", () => {
  const issue = analyzeWriting("We did it in order to win.").issues.find((i) => i.kind === "wordy");
  assert.equal(issue.severity, "style");
  assert.equal(issue.replacement, "to");
  assert.equal(applyWritingFixes("In order to win, utilize it.", { ids: "all" }), "To win, use it.");
  assert.equal(fixAll("In order to win"), "In order to win", "Fix all never rewrites style");
});

test("weak words, passive voice and long sentences are advice only", () => {
  const filler = analyzeWriting("It is very good.").issues.find((i) => i.kind === "filler");
  assert.ok(filler && !isFixable(filler));
  assert.ok(kinds("The report was written by the team.").includes("passive"));
  assert.ok(!kinds("The color is red and the need is real.").includes("passive"));
  const long = `${"word ".repeat(LONG_SENTENCE_WORDS + 1).trim()}.`;
  const issue = analyzeWriting(long).issues.find((i) => i.kind === "long");
  assert.ok(issue && !isFixable(issue) && /26 words/.test(issue.message));
  assert.ok(!kinds(`${"word ".repeat(LONG_SENTENCE_WORDS).trim()}.`).includes("long"));
});

/* ------------------------------------------------------------------ applying fixes */

test("issue ids are stable, unique and never overlap", () => {
  const { issues } = analyzeWriting("i dont think teh the the plan is very good,so we should utilize it in order to win.");
  assert.equal(new Set(issues.map((i) => i.id)).size, issues.length);
  const spans = issues.filter((i) => i.kind !== "long").sort((a, b) => a.start - b.start);
  for (let i = 1; i < spans.length; i += 1) assert.ok(spans[i].start >= spans[i - 1].end, `${spans[i - 1].id} overlaps ${spans[i].id}`);
});

test("Fix all repeats until stable, so one fix can reveal the next", () => {
  assert.equal(fixAll("teh teh cat"), "the cat");
  assert.equal(fixAll("i dont think teh the the plan is good,ok"), "I don't think the plan is good, ok");
});

test("a single fix by id changes only that issue; unknown ids change nothing", () => {
  const text = "teh cat and teh dog";
  const [first] = analyzeWriting(text).issues;
  assert.equal(applyWritingFixes(text, { ids: [first.id] }), "the cat and teh dog");
  assert.equal(applyWritingFixes(text, { ids: ["typo:999"] }), text);
  assert.equal(applyWritingFixes("", { ids: "all" }), "");
});

test("fixing is idempotent: nothing mechanical remains after Fix all", () => {
  const messy = "i dont  think , teh the the plan is realy good.it works ;ok";
  const once = fixAll(messy);
  assert.equal(fixAll(once), once);
  assert.equal(analyzeWriting(once).issues.filter((i) => i.severity === "fix").length, 0);
});

/* ------------------------------------------------------------------ stats */

test("stats: words, sentences, reading time and a grade only when meaningful", () => {
  const s = textStats("The quick brown fox jumps over the lazy dog. It was a very sunny day, and everyone was happy.");
  assert.equal(s.words, 19);
  assert.equal(s.sentences, 2);
  assert.equal(typeof s.grade, "number");
  assert.equal(textStats("api gateway").grade, null, "withheld below 10 words");
  assert.deepEqual([textStats("").words, textStats("").sentences], [0, 0]);
  assert.equal(readingTimeLabel(5), "5 sec read");
  assert.equal(readingTimeLabel(0), "1 sec read");
  assert.equal(readingTimeLabel(150), "3 min read");
  assert.deepEqual([null, 4, 8, 12, 20].map(gradeLabel), [null, "Easy", "Clear", "Dense", "Hard"]);
  assert.ok(looksLikeIdentifier("snake_case") && looksLikeIdentifier("a/b") && !looksLikeIdentifier("plain"));
  assert.ok(Object.values(ISSUE_KINDS).every(Boolean));
});

/* ------------------------------------------------------------------ element application */

const meas = ({ text }) => ({ width: Math.max(...text.split("\n").map((l) => l.length)) * 10, height: text.split("\n").length * 25 });
const base = { type: "text", x: 0, y: 0, width: 110, height: 25, text: "teh cat sat", originalText: "teh cat sat", fontSize: 20, fontFamily: 5, lineHeight: 1.25, textAlign: "left" };

test("wrapToWidth fills lines greedily and keeps explicit newlines", () => {
  const m = (t) => t.length * 10;
  assert.equal(wrapToWidth("aa bb cc dd\nee", 50, m), "aa bb\ncc dd\nee");
  assert.equal(wrapToWidth("supercalifragilistic is long", 60, m), "supercalifragilistic\nis\nlong");
  assert.equal(wrapToWidth("hi", 0, m), "hi");
});

test("fixes on auto-width text re-measure; on fixed-width text they re-wrap and keep the width", () => {
  const auto = applyTextContent(base, "the cat sat", { measure: meas });
  assert.deepEqual([auto.text, auto.originalText, auto.width], ["the cat sat", "the cat sat", 110]);
  const fixed = applyTextContent({ ...base, autoResize: false, width: 60, height: 50, text: "teh\ncat\nsat", originalText: "teh cat sat" }, "the cat sat down", { measure: meas });
  assert.equal(fixed.originalText, "the cat sat down");
  assert.equal(fixed.width, 60);
  assert.ok(fixed.text.split("\n").every((line) => line.length * 10 <= 60), "no wrapped line is wider than the box");
  assert.equal(fixed.height, fixed.text.split("\n").length * 20 * 1.25);
});

test("content edits skip container-bound text and no-ops return the same reference", () => {
  const bound = { ...base, containerId: "c" };
  assert.equal(applyTextContent(bound, "changed", { measure: meas }), bound);
  assert.equal(applyTextContent(base, base.originalText, { measure: meas }), base);
  const rect = { type: "rectangle" };
  assert.equal(applyTextContent(rect, "x"), rect);
});

/* ------------------------------------------------------------------ wiring */

test("the Writing group is wired: one target, no apply while editing or inside shapes, Fix all = errors only", () => {
  const dock = read("../src/components/app/ToolOptionsDock.jsx");
  assert.match(dock, /<DockGroup label="Writing">\s*<WritingCheckButton text=\{writingText\} hasTarget=\{Boolean\(writingElement\)\} applyHint=\{writingApplyHint\}/);
  assert.match(dock, /isText && selected\.length <= 1 \? \(selected\[0\]\?\.type === "text" \? selected\[0\] : editingTextElement\) : null/);
  assert.match(dock, /Finish editing to apply fixes\./);
  assert.match(dock, /ids === "all" \? \{ ids: "all", only: "fix" \} : \{ ids \}/);
  assert.match(dock, /mapTextTargets\(\(element\) => applyTextContent\(/);
  assert.ok(!/TEXT_RUNS_CHANGED|applyColorToElement|withoutRuns|getTextEditSelection/.test(dock));
});

test("the panel is accessible, local-only and never bulk-applies style advice", () => {
  const panel = read("../src/components/app/WritingCheckButton.jsx");
  assert.match(panel, /role="dialog" aria-label="Writing check"/);
  assert.match(panel, /aria-live="polite"/);
  assert.match(panel, /event\.key !== "Escape"/);
  assert.match(panel, /Style suggestions are never changed automatically\./);
  assert.ok(!/fetch\(|aiApiRequest|XMLHttpRequest/.test(panel + read("../src/features/canvas/writingCheck.js")), "the checker makes no network calls");
  const css = read("../src/styles/contextual-dock-polish.css");
  for (const needle of [".sk-writing-panel", ".sk-tool-writing", "body:has(.app.theme-light) .sk-writing-panel", ".sk-writing-badge"]) assert.ok(css.includes(needle), needle);
});
