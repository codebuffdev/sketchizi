import test from "node:test";
import assert from "node:assert/strict";
import { UI_ICONS, UI_ICON_NAMES } from "../src/ui/icons/uiIconPaths.js";

test("UI icon family: every glyph uses the 24px grid primitives and stays inside the safe area", () => {
  assert.ok(UI_ICON_NAMES.length >= 40);
  for (const name of UI_ICON_NAMES) {
    const parts = UI_ICONS[name];
    assert.ok(Array.isArray(parts) && parts.length > 0, name);
    for (const [tag, attrs] of parts) {
      assert.ok(["path", "circle", "rect"].includes(tag), `${name}: ${tag}`);
      assert.equal(attrs.strokeWidth, undefined, `${name} must inherit the family stroke`);
      for (const key of ["cx", "cy", "x", "y"]) if (key in attrs) assert.ok(attrs[key] >= 1.5 && attrs[key] <= 22.5, `${name} ${key}`);
    }
  }
});

test("UI icon family covers the icon library chrome", () => {
  for (const name of ["search", "close", "grid", "list", "star", "star-filled", "plus", "check", "image-missing"]) {
    assert.ok(UI_ICONS[name], name);
  }
});
