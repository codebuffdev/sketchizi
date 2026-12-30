import test from "node:test";
import assert from "node:assert/strict";
import { announcePanel, closeOpenPanels } from "../src/features/navigation/onePanel.js";

/** A panel as the hook keeps it: closing it also takes it off the list, as its effect does. */
const panel = (id, stays = false) => {
  const it = { isOpen: false, closed: 0 };
  const entry = { current: { stays, close: () => { it.closed += 1; it.isOpen = false; it.leave(); } } };
  it.entry = entry;
  it.open = () => { it.isOpen = true; it.leave = announcePanel(id, entry); };
  return it;
};

test("the panel that opens closes the one that was open, whatever pair it is", () => {
  const all = ["icon-library", "tool-menu", "files", "share", "tab-menu", "frames"].map((id) => panel(id));
  for (const one of all) { one.open(); assert.deepEqual(all.filter((other) => other.isOpen), [one]); }
  all.at(-1).entry.current.close();
});

test("a panel that stays is left open, but closes the others when it opens", () => {
  const files = panel("files"), pinned = panel("icon-library", true), menu = panel("tool-menu");
  files.open(); pinned.open();
  assert.deepEqual([files.isOpen, pinned.isOpen], [false, true]);
  menu.open();
  assert.deepEqual([pinned.isOpen, menu.isOpen], [true, true]);
  closeOpenPanels(); // picking a tool
  assert.deepEqual([pinned.isOpen, menu.isOpen], [true, false]);
  pinned.entry.current.stays = false; // unpinned while it is open
  files.open();
  assert.deepEqual([pinned.isOpen, files.isOpen], [false, true]);
  files.entry.current.close();
});

test("one place opening twice under the same name does not close itself, and a late goodbye forgets nobody else", () => {
  const first = panel("tool-menu"), second = panel("tool-menu"), other = panel("files");
  first.open(); second.open();
  assert.equal(first.closed, 0);
  first.leave(); // the old tab goes after the new one came
  other.open();
  assert.equal(second.isOpen, false);
  other.entry.current.close();
});
