// Runs the grammar checker (Harper) away from the page, so typing never waits for it. Nothing leaves the browser.
import { Dialect, LocalLinter } from "harper.js";
import { binary } from "harper.js/binary";
import { extraIssues } from "./extraRules.js";
import { RULES_OFF, withExtra } from "./grammarRules.js";

let linter = null;

async function start(dialect) {
  const next = new LocalLinter({ binary, dialect: Dialect[dialect] });
  await next.setup();
  await next.setLintConfig({ ...(await next.getDefaultLintConfig()), ...Object.fromEntries(RULES_OFF.map((rule) => [rule, false])) });
  return next;
}

const FIX = ["replace", "remove", "insert"];
function plain(lint) {
  const { start: from, end: to } = lint.span();
  const fixes = lint.suggestions().map((fix) => ({ type: FIX[fix.kind()], text: fix.get_replacement_text() }));
  const result = { start: from, end: to, kind: lint.lint_kind(), message: lint.message(), fixes: fixes.filter((fix, i) => fixes.findIndex((other) => other.type === fix.type && other.text === fix.text) === i) };
  lint.free();
  return result;
}

self.onmessage = async ({ data }) => {
  try {
    linter ||= start(data.dialect);
    const ready = await linter;
    const results = [];
    for (const line of data.lines) results.push(withExtra((await ready.lint(line, { language: data.language })).map(plain), extraIssues(line)));
    self.postMessage({ id: data.id, results });
  } catch (error) {
    linter = null;
    self.postMessage({ id: data.id, error: String(error?.message || error) });
  }
};
