import test from "node:test";
import assert from "node:assert/strict";
import { Dialect, LocalLinter, createBinaryModuleFromUrl } from "harper.js";
import { extraIssues } from "../src/features/writing/extraRules.js";
import { RULES_OFF, usefulIssues, withExtra } from "../src/features/writing/grammarRules.js";
import { VERBS, ingForm } from "../src/features/writing/verbForms.js";

const applied = (line, issues) => [...issues].sort((a, b) => b.start - a.start).reduce((text, issue) => text.slice(0, issue.start) + issue.fixes[0].text + text.slice(issue.end), line);

// The list a user wrote on a canvas to try the grammar check.
const LIST = `He don't like playing cricket.|He doesn't like playing cricket.
I am living here since 2020.|I have been living here since 2020.
She go to the office every day.|She goes to the office every day.
I didn't went to college yesterday.|I didn't go to college yesterday.
He is more taller than his brother.|He is taller than his brother.
I have seen him yesterday.|I saw him yesterday.
She is good in English.|She is good at English.
They was playing football.|They were playing football.
I am agree with you.|I agree with you.
He has a two brothers.|He has two brothers.
I didn't knew about this.|I didn't know about this.
She is married with a doctor.|She is married to a doctor.
One of my friend lives in Delhi.|One of my friends lives in Delhi.
I have completed my work just now.|I completed my work just now.
He can speaks English fluently.|He can speak English fluently.
I am looking forward to meet you.|I am looking forward to meeting you.
Neither of them are coming.|Neither of them is coming.
She told me that she will comes tomorrow.|She told me that she will come tomorrow.
I prefer tea than coffee.|I prefer tea to coffee.
Despite of working hard, he failed.|Despite working hard, he failed.`.split("\n").map((row) => row.split("|"));

test("all twenty sentences of the user's list are put right by the first suggestion, and the right ones are left alone", async () => {
  const linter = new LocalLinter({ binary: createBinaryModuleFromUrl(new URL("./harper_wasm_bg.wasm", import.meta.resolve("harper.js")).href), dialect: Dialect.Indian });
  await linter.setup();
  await linter.setLintConfig({ ...(await linter.getDefaultLintConfig()), ...Object.fromEntries(RULES_OFF.map((rule) => [rule, false])) });
  const check = async (line) => usefulIssues(line, withExtra((await linter.lint(line, { language: "plaintext" })).map((lint) => ({ start: lint.span().start, end: lint.span().end, kind: lint.lint_kind(), message: lint.message(), fixes: lint.suggestions().map((fix) => ({ type: "replace", text: fix.get_replacement_text() })) })), extraIssues(line)));
  assert.equal(LIST.length, 20);
  for (const [wrong, right] of LIST) {
    assert.equal(applied(wrong, await check(wrong)), right);
    assert.deepEqual(await check(right), [], right);
  }
});

test("more mistakes only our own rules know", () => {
  for (const [wrong, right] of [
    ["So the user go to the page.", "So the user goes to the page."],
    ["I'm waiting since two hours.", "I’ve been waiting for two hours."],
    ["I've seen him last week.", "I saw him last week."],
    ["I have not seen her yesterday", "I did not see her yesterday"],
    ["Every users need a pen", "Every user need a pen"],
    ["Every user need a pen", "Every user needs a pen"],
    ["Could you of done this earlier?", "Could you have done this earlier?"],
    ["Its raining, lets go home. Your welcome!", "It’s raining, let’s go home. You’re welcome!"],
    ["Please explain me this.", "Please explain this to me."],
    ["She is junior than me.", "She is junior to me."],
    ["When I will reach home, I will call you.", "When I reach home, I will call you."],
    ["I want that you come with me.", "I want you to come with me."],
    ["What you want?", "What do you want?"],
    ["Where you are going?", "Where are you going?"],
    ["He asked me where was I going.", "He asked me where I was going."],
    ["I am used to wake up early.", "I am used to waking up early."],
    ["The boys plays football.", "The boys play football."],
    ["This books are good.", "These books are good."],
  ]) assert.equal(applied(wrong, extraIssues(wrong)), right);
});

test("correct sentences that look like those mistakes stay clean", () => {
  for (const line of [
    "I should have called him yesterday.", "I have finished the report you sent yesterday.", "I have read yesterday's news.", "This has changed my last year in school.",
    "He is working here until 2026.", "I have worked here since last year.", "It has been two years since we met.", "He left two years ago, and since two days before that nobody saw him.",
    "She is married with two children.", "What he does works well.", "The trash can looks full.", "I prefer more sugar than usual.", "I prefer tea rather than coffee.",
    "One of the team is here.", "Should each of them have a key?", "Does the user go to the page?", "Let the user go to the page.", "The user click rate is high.", "User settings and every user account",
    "Mitch and his wife try to celebrate.", "He was best man at the wedding.", "If you will be using the car, tell me.", "I don't know when he will come.", "Do you know who they are?", "What you want is a rest.",
    "This works in every browser.", "The number of people is growing.", "It lets go of the lock.", "Read its not insignificant history.", "I used to wake up early.", "These days are long.", "How are you?", "May went home.",
  ]) assert.deepEqual(extraIssues(line).map((issue) => `${line.slice(issue.start, issue.end)} > ${issue.fixes[0].text}`), [], line);
});

test("verb forms", () => {
  assert.deepEqual(VERBS.get("study"), { s: "studies", past: "studied", participle: "studied" });
  assert.deepEqual(VERBS.get("go"), { s: "goes", past: "went", participle: "gone" });
  assert.deepEqual(["stop", "make", "see", "play"].map(ingForm), ["stopping", "making", "seeing", "playing"]);
  for (const [base, forms] of VERBS) assert.ok(forms.s && forms.past && forms.participle, base);
});
