import test from "node:test";
import assert from "node:assert/strict";
import { FRAME_STYLE, applyDarkModeFilter } from "@excalidraw/common";
import "../src/features/frames/frameLook.js";

const light = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

test("the name of a frame is readable, and its quiet outline visible, on the light and the dark canvas", () => {
  assert.ok(contrast(FRAME_STYLE.strokeColor, "#ffffff") >= 2.5);
  assert.ok(contrast(applyDarkModeFilter(FRAME_STYLE.strokeColor), "#121212") >= 2.5);
  assert.ok(contrast(FRAME_STYLE.nameColorLightTheme, "#ffffff") >= 4.5);
  assert.ok(contrast(FRAME_STYLE.nameColorDarkTheme, "#121212") >= 4.5);
});
