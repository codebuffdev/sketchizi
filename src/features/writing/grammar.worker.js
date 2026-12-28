// Runs the grammar checker (Harper) away from the page, so typing never waits for it. Nothing leaves the browser.
import { Dialect, LocalLinter } from "harper.js";
import { binary } from "harper.js/binary";
import { extraIssues } from "./extraRules.js";
import { RULES_OFF, withExtra } from "./grammarRules.js";
import { SPELLING, learnWords, misspelled } from "./spelling.js";
import words from "./words/words.txt?raw";

learnWords(words);

let linter = null;
let queue = Promise.resolve(); // one request at a time: grammar and spelling take turns on the same checker

async function start(dialect) {
  const next = new LocalLinter({ binary, dialect: Dialect[dialect] });
  await next.setup();
  const rules = await next.getDefaultLintConfig();
  const grammar = { ...rules, ...Object.fromEntries(RULES_OFF.map((rule) => [rule, false])) };
  const spelling = { ...Object.fromEntries(Object.keys(rules).map((rule) => [rule, false])), [SPELLING]: true };
  return { linter: next, grammar, spelling };
}

const FIX = ["replace", "remove", "insert"];
function plain(lint) {
  const { start: from, end: to } = lint.span();
  const fixes = lint.suggestions().map((fix) => ({ type: FIX[fix.kind()], text: fix.get_replacement_text() }));
  const result = { start: from, end: to, kind: lint.lint_kind(), message: lint.message(), fixes: fixes.filter((fix, i) => fixes.findIndex((other) => other.type === fix.type && other.text === fix.text) === i) };
  lint.free();
  return result;
}

async function answer(data) {
  try {
    linter ||= start(data.dialect);
    const { linter: ready, grammar, spelling } = await linter;
    const look = async (text, language) => (await ready.lint(text, { language })).map(plain);
    const results = [];
    await ready.setLintConfig(grammar);
    for (const line of data.lines) results.push(withExtra(await look(line, data.language), extraIssues(line)));
    if (data.spelling) {
      await ready.setLintConfig(spelling);
      for (const [index, line] of data.lines.entries()) results[index].push(...await misspelled(line, data.language === "markdown", (text) => look(text, "plaintext")));
    }
    self.postMessage({ id: data.id, results });
  } catch (error) {
    linter = null;
    self.postMessage({ id: data.id, error: String(error?.message || error) });
  }
}

self.onmessage = ({ data }) => { queue = queue.then(() => answer(data)); };
