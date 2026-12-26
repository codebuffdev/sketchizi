import test from "node:test";
import assert from "node:assert/strict";
import { isLightColor } from "../src/features/links/pictureTheme.js";

test("a picture on a light color, or on none, is light; one on a dark color is not", () => {
  for (const color of ["#ffffff", "#fff", "#fffce8", "#f8f9faff", "white", "", "rgb(255, 255, 255)"]) assert.equal(isLightColor(color), true, color);
  for (const color of ["#121212", "#000", "#1e1e2e", "black", "rgb(18, 18, 18)"]) assert.equal(isLightColor(color), false, color);
});
