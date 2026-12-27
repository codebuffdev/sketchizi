import test from "node:test";
import assert from "node:assert/strict";
import { bodyBlocks, mergeItem, splitItem, startChecklist, withoutEmptyItems, writeItem, writeText } from "../src/features/thinking/cardBody.js";

test("a body is shown as items to tick with plain text between them", () => {
  assert.deepEqual(bodyBlocks("intro\n- point\n- [x] milk\n- [ ] eggs\nafter"), [
    { kind: "text", line: 0, lines: ["intro", "- point"] },
    { kind: "check", line: 2, text: "milk", checked: true },
    { kind: "check", line: 3, text: "eggs", checked: false },
    { kind: "text", line: 4, lines: ["after"] },
  ]);
  assert.deepEqual(bodyBlocks(""), [{ kind: "text", line: 0, lines: [""] }]);
});

test("Enter makes the next item, splits one in the middle, and ends the list on an empty one", () => {
  assert.deepEqual(splitItem("- [x] milk", 0, 4), { body: "- [x] milk\n- [ ] ", focus: { line: 1, caret: 0 } });
  assert.deepEqual(splitItem("- [ ] milk eggs\nend", 0, 4), { body: "- [ ] milk\n- [ ] eggs\nend", focus: { line: 1, caret: 0 } });
  assert.deepEqual(splitItem("- [ ] milk\n- [ ] ", 1, 0), { body: "- [ ] milk\n", focus: { line: 1, caret: 0 } });
});

test("Backspace at the start joins the item above, removes an empty one, or makes plain text", () => {
  assert.deepEqual(mergeItem("- [x] milk\n- [ ] ", 1), { body: "- [x] milk", focus: { line: 0, caret: 4 } });
  assert.deepEqual(mergeItem("- [ ] milk\n- [ ] eggs", 1), { body: "- [ ] milkeggs", focus: { line: 0, caret: 4 } });
  assert.deepEqual(mergeItem("intro\n- [ ] ", 1), { body: "intro", focus: { line: 0, caret: 5 } });
  assert.deepEqual(mergeItem("- [ ] milk", 0), { body: "milk", focus: { line: 0, caret: 0 } });
});

test("typing in an item keeps its tick; pasted lines become items without their marks", () => {
  assert.equal(writeItem("- [x] mil", 0, "milk").body, "- [x] milk");
  assert.deepEqual(writeItem("- [ ] ", 0, " a", 2), { body: "- [ ] a", focus: { line: 0, caret: 1 } });
  assert.deepEqual(writeItem("- [ ] \nend", 0, "- milk\r\n[ ] eggs\n\n* bread"), { body: "- [ ] milk\n- [ ] eggs\n- [ ] bread\nend", focus: { line: 2, caret: 5 } });
});

test("[] and a space start an item; ordinary text and brackets stay as typed", () => {
  assert.deepEqual(writeText("intro\n[]", 0, 2, "intro\n[] ", 9), { body: "intro\n- [ ] ", focus: { line: 1, caret: 0 } });
  assert.deepEqual(writeText("- [ ", 0, 1, "- [ ]", 5), { body: "- [ ] ", focus: { line: 0, caret: 0 } });
  assert.equal(writeText("", 0, 1, "see [1] and a[ ] b", 5).body, "see [1] and a[ ] b");
  assert.equal(writeText("a\nb\nc", 1, 1, "x\ny", 3).body, "a\nx\ny\nc");
});

test("the Checklist button: lines become items, an empty card gets a first one, a list gets one more", () => {
  assert.deepEqual(startChecklist(""), { body: "- [ ] ", focus: { line: 0, caret: 0 } });
  assert.deepEqual(startChecklist("milk\n\n- eggs"), { body: "- [ ] milk\n- [ ] eggs", focus: { line: 1, caret: 4 } });
  assert.deepEqual(startChecklist("- [x] milk\nnote"), { body: "- [x] milk\n- [ ] \nnote", focus: { line: 1, caret: 0 } });
  assert.deepEqual(startChecklist("- [x] milk\n- [ ] "), { body: "- [x] milk\n- [ ] ", focus: { line: 1, caret: 0 } });
});

test("items left empty are dropped, everything else stays exactly as it was", () => {
  assert.equal(withoutEmptyItems("- [ ] milk\n- [ ] \nend\n\n"), "- [ ] milk\nend\n\n");
  const body = "* [ ] odd marks\n\ntext  ";
  assert.equal(withoutEmptyItems(body), body);
});
