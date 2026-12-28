import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Dialect, LocalLinter, createBinaryModuleFromUrl } from "harper.js";
import { RULES_OFF, dialectFor, explain, issueKey, linesToCheck, usefulIssues } from "../src/features/writing/grammarRules.js";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const lint = (line, words, more = {}) => ({ start: line.indexOf(words), end: line.indexOf(words) + words.length, kind: "Agreement", message: "wrong form", fixes: [{ type: "replace", text: "x" }], ...more });

test("the real checker finds the mistakes and leaves technical notes alone", async () => {
  const url = new URL("./harper_wasm_bg.wasm", import.meta.resolve("harper.js")).href;
  assert.ok(fileURLToPath(url));
  const linter = new LocalLinter({ binary: createBinaryModuleFromUrl(url), dialect: Dialect.Indian });
  await linter.setup();
  const rules = await linter.getDefaultLintConfig();
  for (const rule of RULES_OFF) assert.ok(rule in rules, `${rule} is still a rule`);
  await linter.setLintConfig({ ...rules, ...Object.fromEntries(RULES_OFF.map((rule) => [rule, false])) });
  const check = async (text) => {
    const [line] = linesToCheck(text);
    const found = (await linter.lint(line.text, { language: "plaintext" })).map((item) => ({ start: item.span().start, end: item.span().end, kind: item.lint_kind(), message: item.message(), fixes: item.suggestions().map((fix) => ({ type: "replace", text: fix.get_replacement_text() })) }));
    return usefulIssues(line.text, found).map((item) => `${line.text.slice(item.start, item.end)}>${item.fixes[0].text}`);
  };
  assert.deepEqual(await check("He go to school every day and she have a car."), ["go>goes", "have>has"]);
  assert.deepEqual(await check("She is more taller than her brother."), ["more taller>taller"]);
  assert.deepEqual(await check("I am agree with you"), ["am agree>agree"]);
  assert.deepEqual(await check("😀 He go home."), ["go>goes"], "places count like JavaScript does, also after an emoji");
  for (const quiet of ["TODO fix the login", "login flow", "deploy.yaml and api.example.com are the files", "Frontend (React), Backend (Spring Boot), DB", "API gateway → Auth service (JWT) → Postgres", "Buy: apples, milk and eggs", "Everything works fine and I am happy with the result."]) assert.deepEqual(await check(quiet), [], quiet);
});

test("a capital is only asked for in a sentence that starts there", () => {
  const capital = { kind: "Capitalization", message: "This sentence does not start with a capital letter" };
  assert.equal(usefulIssues("the plan", [lint("the plan", "the", capital)]).length, 0);
  assert.equal(usefulIssues("the plan works.", [lint("the plan works.", "the", capital)]).length, 1);
  assert.equal(usefulIssues("next day. Then we go.", [lint("next day.", "next", capital)], "We leave the").length, 0, "runs on from the line above");
  assert.equal(usefulIssues("next day we go.", [lint("next day", "next", capital)], "We wait.").length, 1);
  assert.equal(usefulIssues("jsx html like syntax.", [lint("jsx html like syntax.", "jsx", capital)]).length, 0, "jsx is written small");
  assert.equal(usefulIssues("python is nice.", [lint("python is nice.", "python", capital)]).length, 1);
});

test("words that are part of a file name, an address or a command are left alone, a full stop is not", () => {
  assert.equal(usefulIssues("open deploy.yaml now", [lint("open deploy.yaml now", "yaml")]).length, 0);
  assert.equal(usefulIssues("run it with --force today", [lint("run it with --force today", "force")]).length, 0);
  assert.equal(usefulIssues("So he go.", [lint("So he go.", "go")]).length, 1);
  assert.equal(usefulIssues("So he go", [lint("So he go", "go", { fixes: [] })]).length, 0, "nothing to offer");
});

test("Markdown source: code blocks, tables, HTML and front matter are not checked, places stay right", () => {
  const text = "---\ntitle: a\n---\n# He go\n```js\nhe go\n```\n| he go |\n<b>he go</b>\n\nLast line";
  const lines = linesToCheck(text, true);
  assert.deepEqual(lines.map((line) => line.text), ["# He go", "Last line"]);
  for (const line of lines) assert.equal(text.slice(line.start, line.start + line.text.length), line.text);
  assert.equal(linesToCheck("| he go |").length, 1, "only in Markdown source");
});

test("English of the place the browser is set to; ignoring counts for the same words and advice", () => {
  assert.equal(dialectFor("en-IN"), "Indian");
  assert.equal(dialectFor("en-GB"), "British");
  assert.equal(dialectFor("hi"), "American");
  assert.equal(issueKey({ words: "Go", message: "m" }), issueKey({ words: "go", message: "m" }));
});

test("the checker is only fetched for writing, runs in a worker, and never changes the page's text", async () => {
  const engine = await read("../src/features/writing/grammarEngine.js");
  assert.match(engine, /new Worker\(new URL\("\.\/grammar\.worker\.js", import\.meta\.url\), \{ type: "module" \}\)/);
  assert.doesNotMatch(engine, /from "harper/);
  const checker = await read("../src/features/writing/writingChecker.js");
  assert.match(checker, /hasSentence = \(list\) => list\.some\(\(field\) => wordsIn\(field\.value \?\? field\.textContent\) >= MIN_WORDS\);[\s\S]*if \(!hasSentence\(list\)\) return;\s*started = true;/);
  assert.match(checker, /CSS\.highlights\.set/);
  for (const place of [".sketchizi-rich-editor", ".excalidraw-textEditorContainer textarea", ".sk-md-live", ".mdt-root [contenteditable='true']", ".mdt-source"]) assert.ok(checker.includes(place), place);
  const app = await read("../src/App.jsx");
  assert.match(app, /const WritingCheck = lazy\(/);
});

test("the card explains the common mistakes in plain words", () => {
  assert.equal(explain("The form of the verb must agree in grammatical number with the pronoun."), "The verb doesn’t match the subject.");
  assert.equal(explain("Use the participle `gone`."), "Use the participle “gone”.");
});
