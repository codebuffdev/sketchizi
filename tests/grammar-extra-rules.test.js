import test from "node:test";
import assert from "node:assert/strict";
import { Dialect, LocalLinter, createBinaryModuleFromUrl } from "harper.js";
import { extraIssues } from "../src/features/writing/extraRules.js";
import { RULES_OFF, usefulIssues, withExtra } from "../src/features/writing/grammarRules.js";
import { VERBS, ingForm } from "../src/features/writing/verbForms.js";

const applied = (line, issues) => [...issues].sort((a, b) => b.start - a.start).reduce((text, issue) => text.slice(0, issue.start) + issue.fixes[0].text + text.slice(issue.end), line);

async function checker() {
  const linter = new LocalLinter({ binary: createBinaryModuleFromUrl(new URL("./harper_wasm_bg.wasm", import.meta.resolve("harper.js")).href), dialect: Dialect.Indian });
  await linter.setup();
  await linter.setLintConfig({ ...(await linter.getDefaultLintConfig()), ...Object.fromEntries(RULES_OFF.map((rule) => [rule, false])) });
  return async (line) => usefulIssues(line, withExtra((await linter.lint(line, { language: "plaintext" })).map((lint) => ({ start: lint.span().start, end: lint.span().end, kind: lint.lint_kind(), message: lint.message(), fixes: lint.suggestions().map((fix) => ({ type: "replace", text: fix.get_replacement_text() })) })), extraIssues(line)));
}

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
  const check = await checker();
  assert.equal(LIST.length, 20);
  for (const [wrong, right] of LIST) {
    assert.equal(applied(wrong, await check(wrong)), right);
    assert.deepEqual(await check(right), [], right);
  }
});
// The second list: how a sentence is built.
const BUILT = `Hardly I had reached the station when the train left.|Hardly had I reached the station when the train left.
If I would have studied harder, I would have passed the examination.|If I had studied harder, I would have passed the examination.
Neither the manager nor his employees was aware of the changes.|Neither the manager nor his employees were aware of the changes.
No sooner he had entered the room than everyone started laughing.|No sooner had he entered the room than everyone started laughing.
She is one of those people who always speaks the truth.|She is one of those people who always speak the truth.
By the time we will reach the airport, the flight will have departed.|By the time we reach the airport, the flight will have departed.
I would rather you don't tell anyone about this incident.|I would rather you didn't tell anyone about this incident.
Despite of being warned several times, he continued making the same mistake.|Despite being warned several times, he continued making the same mistake.
The book, along with several other documents, were missing from the office.|The book, along with several other documents, was missing from the office.
Not only he failed the examination, but he also lost his scholarship.|Not only did he fail the examination, but he also lost his scholarship.`.split("\n").map((row) => row.split("|"));

test("the ten sentences of the second list too, numbered as they were", async () => {
  const check = await checker();
  assert.equal(BUILT.length, 10);
  for (const [i, [wrong, right]] of BUILT.entries()) {
    assert.equal(applied(`${i + 1}. ${wrong}`, await check(`${i + 1}. ${wrong}`)), `${i + 1}. ${right}`);
    assert.deepEqual(await check(right), [], right);
  }
});

test("more mistakes in how a sentence is built", () => {
  for (const [wrong, right] of [
    ["Rarely she goes out.", "Rarely does she go out."], ["Never I have seen this.", "Never have I seen this."], ["No sooner did he arrive when it rained.", "No sooner did he arrive than it rained."],
    ["If I was you, I would go.", "If I were you, I would go."], ["I wish I have more time.", "I wish I had more time."], ["It is high time we leave.", "It is high time we left."], ["I would rather he comes tomorrow.", "I would rather he came tomorrow."],
    ["The number of students are growing.", "The number of students is growing."], ["The quality of these products are poor.", "The quality of these products is poor."], ["My friends, together with their teacher, has left.", "My friends, together with their teacher, have left."],
    ["Although he is rich, but he is unhappy.", "Although he is rich, he is unhappy."], ["You had better to leave now.", "You had better leave now."], ["She made me to cry.", "She made me cry."], ["You are taller than me, isn't it?", "You are taller than me, aren't you?"],
    ["Between you and I, this is bad.", "Between you and me, this is bad."], ["It stays between you and I.", "It stays between you and me."], ["Had I knew about it, I would have come.", "Had I known about it, I would have come."], ["Mathematics are my favourite subject.", "Mathematics is my favourite subject."],
    ["Do you know where does he live?", "Do you know where he lives?"], ["We discussed about the plan.", "We discussed the plan."],
  ]) assert.equal(applied(wrong, extraIssues(wrong)), right);
});

test("correct sentences built like those stay clean", () => {
  for (const line of [
    "Hardly anyone had seen it.", "Hardly had I sat down when the phone rang.", "Never mind.", "Not only she but also her brother was invited.", "Not only did he fail, but he also lost.", "You know how little he knew.",
    "I wonder if he would have come.", "Neither the students nor the teacher was there.", "Neither of us was there.", "The books, along with the pen, were lost.", "The list of names is long.", "A number of people were waiting.", "The number of errors is small.",
    "She is the only one of those people who speaks French.", "I would rather you came tomorrow.", "I would rather stay.", "He made it to work.", "He was denied to nobody.", "I won't go unless you don't want me to.", "The only problem I had was the noise.",
    "He is late, isn't he?", "By the time we arrive, it will be dark.", "I was there when he left.", "Let me know if it helps.", "They had better go.", "Although it is small, it works.", "The team, along with the coach, were happy.",
  ]) assert.deepEqual(extraIssues(line).map((issue) => `${line.slice(issue.start, issue.end)} > ${issue.fixes[0].text}`), [], line);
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
