import test from "node:test";
import assert from "node:assert/strict";
import { DIVIDER_TEXT, applySlashCommand, detectSlash, filterSlashCommands, formatTimestamp } from "../src/features/canvas/richText/slashCommands.js";
import { blankChars, checklistItems } from "../src/features/canvas/richText/charModel.js";

const run = (id, text, start = text.lastIndexOf("/"), end = text.length) => applySlashCommand(id, { text, chars: blankChars(text.length), start, end, now: new Date(2026, 11, 7, 9, 5) });

test("detectSlash: at line start or after a space, lowercase query, not inside words or URLs", () => {
  assert.deepEqual(detectSlash("/", 1), { start: 0, query: "" });
  assert.deepEqual(detectSlash("hello /ch", 9), { start: 6, query: "ch" });
  assert.deepEqual(detectSlash("a\n/Co", 5), { start: 2, query: "co" });
  assert.equal(detectSlash("and/or", 6), null);
  assert.equal(detectSlash("https://x.io", 8), null);
  assert.equal(detectSlash("/a b", 4), null, "a space closes the menu");
});

test("filtering: empty query lists all five; prefix and keyword matches; unknown is empty", () => {
  assert.deepEqual(filterSlashCommands("").map((c) => c.id), ["code", "callout", "checklist", "divider", "timestamp"]);
  assert.deepEqual(filterSlashCommands("c").map((c) => c.id), ["code", "callout", "checklist"]);
  assert.deepEqual(filterSlashCommands("ca").map((c) => c.id), ["callout"]);
  assert.deepEqual(filterSlashCommands("todo").map((c) => c.id), ["checklist"]);
  assert.deepEqual(filterSlashCommands("zzz"), []);
});

test("/timestamp inserts YYYY-MM-DD HH:mm and leaves the caret after it", () => {
  assert.equal(formatTimestamp(new Date(2026, 11, 7, 9, 5)), "2026-12-07 09:05");
  const out = run("timestamp", "At /time");
  assert.equal(out.text, "At 2026-12-07 09:05");
  assert.equal(out.caret, out.text.length);
});

test("/checklist converts the line to a ☐ item, replacing an existing bullet", () => {
  const empty = run("checklist", "/check");
  assert.equal(empty.text, "☐ ");
  assert.equal(empty.caret, 2);
  const bullet = run("checklist", "● buy milk /check");
  assert.equal(checklistItems(bullet.text, bullet.chars).length, 1);
  assert.match(bullet.text, /^☐ buy milk/);
});

test("/divider on an empty line inserts a block-attributed rule and moves to the next line; on a text line it goes below", () => {
  const empty = run("divider", "/div");
  assert.equal(empty.text, `${DIVIDER_TEXT}\n`);
  assert.equal(empty.caret, DIVIDER_TEXT.length + 1);
  assert.equal(empty.chars[0].block, "divider");
  const below = run("divider", "title /div");
  assert.equal(below.text, `title\n${DIVIDER_TEXT}\n`.replace("title", "title "));
  assert.equal(below.chars[0].block, undefined);
});

test("/code and /callout mark the line as a block; an empty line gets a newline to carry it; /code on an empty node asks for mono", () => {
  const code = run("code", "/code");
  assert.equal(code.text, "\n");
  assert.equal(code.caret, 0);
  assert.equal(code.chars[0].block, "code");
  assert.equal(code.fontFamily, "mono");
  const callout = run("callout", "Heads up /call");
  assert.equal(callout.text, "Heads up ");
  assert.ok(callout.chars.every((a) => a.block === "callout"));
  assert.equal(callout.fontFamily, undefined);
  const second = run("code", "intro\n/code");
  assert.equal(second.fontFamily, undefined, "node already has content");
});
