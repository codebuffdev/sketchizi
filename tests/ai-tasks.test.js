import test from "node:test";
import assert from "node:assert/strict";
import { WIREFRAME_QUESTION, drawQuestion, elementsForQuestion, isDrawQuestion, readLinks, shownQuestion } from "../src/features/ai/aiTasks.js";
import { buildLinksScene, columnsOf } from "../src/features/ai/linksScene.js";

test("a question for a drawing says how, and is shown as it was written", () => {
  const question = drawQuestion(" A sign-up flow ");
  assert.ok(isDrawQuestion(question));
  assert.equal(shownQuestion(question), "Draw this: A sign-up flow");
  assert.equal(shownQuestion("What is this?"), "What is this?");
  assert.ok(!isDrawQuestion("Draw this: x"));
});

test("links are read from an answer, whatever is around them", () => {
  const answer = "Here it is:\n```\n- **Visitor** -> Sign-up form\n2. Sign-up form --> Email valid? : sent\nEmail valid? → Account ready: yes\nA -> B -> C\nVisitor -> Sign-up form\nX -> X\n-> nothing\n```\nDone.";
  assert.deepEqual(readLinks(answer), [
    { from: "Visitor", to: "Sign-up form", label: "" }, { from: "Sign-up form", to: "Email valid?", label: "sent" },
    { from: "Email valid?", to: "Account ready", label: "yes" }, { from: "A", to: "B", label: "" }, { from: "B", to: "C", label: "" },
  ]);
  assert.deepEqual(readLinks("Nothing to draw."), []);
});

test("cards go from left to right, and a way back does not push them on", () => {
  const links = readLinks("Form -> Valid?\nValid? -> Ready: yes\nValid? -> Fix: no\nFix -> Form");
  assert.deepEqual([...columnsOf(links)], [["Form", 0], ["Valid?", 1], ["Ready", 2], ["Fix", 2]]);
  const { skeleton, ties } = buildLinksScene(links, { newId: () => "x" });
  assert.equal(skeleton.filter((part) => part.type === "arrow").length, 4);
  assert.deepEqual(skeleton.filter((part) => part.type !== "arrow").map((part) => [part.type, part.label.text]), [["rectangle", "Form"], ["diamond", "Valid?"], ["rectangle", "Ready"], ["rectangle", "Fix"]]);
  assert.equal(ties.length, 4);
  columnsOf(readLinks("A -> B\nB -> A")); // nothing but a circle ends too
});

test("for a wireframe only what is selected is sent, with its texts", () => {
  const elements = [{ id: "a" }, { id: "t", containerId: "a" }, { id: "b" }];
  assert.deepEqual(elementsForQuestion(WIREFRAME_QUESTION, elements, { a: true }).map((element) => element.id), ["a", "t"]);
  assert.equal(elementsForQuestion("Why?", elements, { a: true }), elements);
});
