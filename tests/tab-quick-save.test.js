import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const header = readFileSync(new URL("../src/components/app/DesktopAppHeader.jsx", import.meta.url), "utf8");
const tabs = readFileSync(new URL("../src/components/app/CanvasTabs.jsx", import.meta.url), "utf8");

test("active canvas tab always shows where it lives and a one-click save", () => {
  assert.match(header, /const activeTabStorageAction = !quickSaveSupported \|\| isCloudDocument \? null/);
  assert.match(header, /aria-label=\{currentDocumentFileBacked \? "Saved to a file on this device" : "Saved locally in this browser"\}/);
  assert.match(header, /aria-label=\{isCustomPostgres \? "Save to Postgres" : "Save to Cloud Workspace"\}/);
  assert.match(header, /canvas-tab-db-pill is-unsaved is-icon-only/);
  assert.match(header, /activeStorageAction=\{activeTabStorageAction\}/);
});

test("storage chip renders next to the tab name, outside the hover-only toolbar", () => {
  const chip = tabs.indexOf("activeId === tab.id && !tab.isTodoTab && activeStorageAction");
  const toolbar = tabs.indexOf('<div className="canvas-tab-actions">');
  assert.ok(chip > 0 && toolbar > 0 && chip < toolbar);
});

test("markdown, thinking and todo tabs get no cloud save chip", () => {
  assert.match(header, /activeTabMode !== "markdown" && activeTabMode !== "thinking"/);
  assert.match(header, /!activeWorkspaceTab\?\.isTodoTab/);
});
