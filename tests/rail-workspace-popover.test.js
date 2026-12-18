import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const header = readFileSync(new URL("../src/components/app/DesktopAppHeader.jsx", import.meta.url), "utf8");

test("closing the right-side rail closes the Cloud Workspace popover", () => {
  assert.match(header, /useEffect\(\(\) => \{\s*if \(!headerVisible\) setIsWorkspacePopoverOpen\(false\);\s*\}, \[headerVisible\]\);/);
});

test("the rail never auto-collapses while the popover is open", () => {
  assert.match(header, /if \(!headerPinned && !workspacePopoverOpenRef\.current\) setHeaderVisible\(false\);/);
  assert.match(header, /if \(headerPinned \|\| railStickyRef\.current \|\| workspacePopoverOpenRef\.current\) return;/);
  assert.match(header, /workspacePopoverOpenRef\.current = isWorkspacePopoverOpen;/);
});
