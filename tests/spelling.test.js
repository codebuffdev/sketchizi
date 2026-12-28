import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SPELLING, isCodeName, learnWords, misspelled, partsOf } from "../src/features/writing/spelling.js";
import { issuesOf } from "../src/features/writing/grammarRules.js";

/** Stands in for the checker: every one of these words is wrong. */
const WRONG = /\b(elment|recieve|htlm|knwon|js|color|softmx)\b/gi;
const look = async (text) => [...text.matchAll(WRONG)].map((match) => ({ start: match.index, end: match.index + match[0].length, fixes: [] }));
const wrong = async (line, markdown = false) => (await misspelled(line, markdown, look)).map((item) => line.slice(item.start, item.end));

test("a name from code is read part by part", async () => {
  assert.deepEqual(partsOf("HTMLElement").map((part) => part.text), ["HTML", "Element"]);
  assert.deepEqual(partsOf("getElementById").map((part) => part.text), ["get", "Element", "By", "Id"]);
  for (const name of ["htmlElement", "HtmlElement", "HTMLElement", "user_name"]) assert.ok(isCodeName(name), name);
  for (const word of ["React", "HTML", "hello", "URLs"]) assert.equal(isCodeName(word), false, word);
  assert.deepEqual(await wrong("on render HtmlElement, htmlElement and getElementById"), []);
  assert.deepEqual(await wrong("htmlElment, htlmElement, recieveData, recieve_data"), ["Elment", "htlm", "recieve", "recieve"]);
});

test("words of software, addresses, paths, commands and calls are not underlined; plain mistakes are", async () => {
  assert.deepEqual(await wrong("js color OSPF h2 https://recieve.io ./recieve/x --recieve @recieve recieve.yaml recieve(x)"), []);
  assert.deepEqual(await wrong("I recieve it. (recieve) \"recieve\" knwon-well recieve: ok"), ["recieve", "recieve", "recieve", "knwon", "recieve"]);
  assert.deepEqual(await wrong("use `recieveData` and <b id=\"recieve\">recieve</b> _recieve_ **recieve**", true), ["recieve", "recieve", "recieve"]);
});

test("grammar leaves names and everyday short forms alone, and a misspelled word is underlined once", () => {
  const lint = (line, words, kind, message) => ({ start: line.indexOf(words), end: line.indexOf(words) + words.length, kind, message, fixes: [{ type: "replace", text: "X" }] });
  const name = "createElement makes one. Then it is shown.";
  assert.deepEqual(issuesOf(name, [lint(name, "createElement", "Capitalization", "This sentence does not start with a capital letter")]), []);
  const js = "a js object";
  assert.deepEqual(issuesOf(js, [lint(js, "js", "Capitalization", "This word's canonical spelling is all-caps.")]), []);
  const both = "recieve it. Now.";
  const found = issuesOf(both, [lint(both, "recieve", "Capitalization", "This sentence does not start with a capital letter"), lint(both, "recieve", SPELLING, "?")]);
  assert.deepEqual(found.map((item) => item.kind), [SPELLING]);
});

test("the word list: software words in any case, names only with a capital, and no common mistakes", async () => {
  const text = readFileSync(new URL("../src/features/writing/words/words.txt", import.meta.url), "utf8");
  const words = text.split("\n").filter((line) => line && !line.startsWith("#"));
  assert.ok(words.length > 30_000);
  assert.deepEqual(words.filter((word) => !/^([a-z]+|[A-Z][a-z]+)$/.test(word)), []);
  const lower = new Set(words.map((word) => word.toLowerCase()));
  for (const mistake of ["teh", "recieve", "thier", "wich", "becuase", "adress", "seperate", "langauge", "fucntion", "retrun", "lenght", "wierd"]) assert.ok(!lower.has(mistake), mistake);
  learnWords(text);
  const all = async (line) => (await misspelled(line, false, async (part) => [...part.matchAll(/[A-Za-z']+/g)].map((match) => ({ start: match.index, end: match.index + match[0].length, fixes: [] })))).map((item) => line.slice(item.start, item.end));
  assert.deepEqual(await all("jsx vite transpiled Transpiled kubelet Rahul Rahul's Hyderabad rahul teh"), ["rahul", "teh"]);
});
