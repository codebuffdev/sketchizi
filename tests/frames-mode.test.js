import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_FRAME_SIZE, FRAME_GAP, formatFrameCounter, getBoardFrames, getCurrentFrameIndex,
  getFrameLabel, getFrameScreenRect, getFrameViewport, isFramesTab, nextFrameName, nextFrameOrder,
  planNewFramePlacement,
} from "../src/features/frames/frameModel.js";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const frame = (id, x, y, extra = {}) => ({ id, type: "frame", x, y, width: 1280, height: 720, ...extra });

test("board frames follow explicit order, then reading order; deleted and Pages frames are excluded", () => {
  const frames = getBoardFrames([
    frame("c", 0, 0),
    frame("b", 2000, 0, { customData: { frameOrder: 2 } }),
    frame("a", 4000, 0, { customData: { frameOrder: 1 } }),
    frame("row2", 0, 900),
    frame("gone", 0, 0, { isDeleted: true }),
    frame("page", 0, 0, { customData: { sketchiziPage: true } }),
    { id: "rect", type: "rectangle", x: 0, y: 0, width: 5, height: 5 },
  ]);
  assert.deepEqual(frames.map((f) => f.id), ["a", "b", "c", "row2"]);
});

test("labels, counter and naming", () => {
  assert.equal(getFrameLabel(frame("x", 0, 0, { name: "  Intro " }), 0), "Intro");
  assert.equal(getFrameLabel(frame("x", 0, 0, { name: null }), 3), "Frame 4");
  assert.equal(formatFrameCounter(0, 4), "01/04");
  assert.equal(formatFrameCounter(11, 12), "12/12");
  assert.equal(nextFrameName([frame("a", 0, 0, { name: "Frame 1" }), frame("b", 0, 0, { name: "Frame 3" })]), "Frame 4");
  assert.equal(nextFrameName([frame("a", 0, 0, { name: "Frame 1" }), frame("b", 0, 0, { name: "Frame 3" }), frame("c", 0, 0, { name: "Frame 4" })]), "Frame 5");
  assert.equal(nextFrameOrder([frame("a", 0, 0, { customData: { frameOrder: 7 } })]), 8);
  assert.equal(nextFrameOrder([]), 1);
});

test("a new frame lands right of the right-most frame with the reference size", () => {
  const frames = [frame("a", 0, 0), frame("b", 1400, 40, { width: 960, height: 600 })];
  assert.deepEqual(planNewFramePlacement(frames, frames[1]), { x: 1400 + 960 + FRAME_GAP, y: 40, width: 960, height: 600 });
  assert.deepEqual(planNewFramePlacement([], null), { x: 0, y: 0, ...DEFAULT_FRAME_SIZE });
});

test("current frame is the one under the viewport centre, else the nearest", () => {
  const frames = [frame("a", 0, 0), frame("b", 1400, 0)];
  const view = (scrollX) => ({ width: 1000, height: 800, zoom: { value: 1 }, scrollX, scrollY: 0 });
  assert.equal(getCurrentFrameIndex(frames, view(0)), 0);        // centre x=500 -> frame a
  assert.equal(getCurrentFrameIndex(frames, view(-1500)), 1);    // centre x=2000 -> frame b
  assert.equal(getCurrentFrameIndex(frames, view(-1300)), 1);    // between frames: nearest is b
  assert.equal(getCurrentFrameIndex([], view(0)), -1);
});

test("frame viewport centres the frame and never exceeds the viewport fit", () => {
  const f = frame("a", 300, 200);
  const size = { width: 1440, height: 900 };
  const v = getFrameViewport(f, size);
  assert.ok(v.zoom <= (1440 * 0.82) / 1280 + 1e-9);
  assert.ok(Math.abs((f.x + f.width / 2 + v.scrollX) * v.zoom - size.width / 2) < 1e-6);
  assert.ok(Math.abs((f.y + f.height / 2 + v.scrollY) * v.zoom - size.height / 2) < 1e-6);
  assert.equal(getFrameViewport(f, size, { maxZoom: 0.2 }).zoom, 0.2);
  assert.equal(getFrameViewport(f, { width: 0, height: 0 }), null);
});

test("screen rect maps scene coordinates through scroll, zoom and canvas offset", () => {
  const rect = getFrameScreenRect(frame("a", 100, 50), { zoom: { value: 0.5 }, scrollX: 20, scrollY: -10, offsetLeft: 8, offsetTop: 4 });
  assert.deepEqual(rect, { left: 8 + 120 * 0.5, top: 4 + 40 * 0.5, width: 640, height: 360 });
});

test("frames tab detection", () => {
  assert.ok(isFramesTab({ type: "frames" }));
  assert.ok(isFramesTab({ mode: "frames" }));
  assert.ok(!isFramesTab({ type: "canvas", mode: "infinity" }));
});

test("New Canvas menu lists Frames as the 4th option with the specified copy", () => {
  const tabs = read("src/components/app/CanvasTabs.jsx");
  const options = tabs.slice(tabs.indexOf("const NEW_CANVAS_OPTIONS"), tabs.indexOf("];", tabs.indexOf("const NEW_CANVAS_OPTIONS")));
  const modes = [...options.matchAll(/mode: "([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(modes, ["infinity", "pages", "system-design", "frames"]);
  assert.match(options, /title: "Frames", subtitle: "Frame-based boards & step-by-step walkthroughs"/);
});

test("tab pill icon and mode resolution know about frames", () => {
  const icon = read("src/features/workspace/WorkspaceModeIcon.jsx");
  assert.match(icon, /frames: \{/);
  assert.match(icon, /mode === 'frames' && </);
  assert.match(icon, /tab\?\.type === "frames" \|\| tab\?\.mode === "frames"\) return "frames"/);
});

test("new Frames tab is created with Frame 1 (1280x720) scaffold and persisted type/mode", () => {
  const tabs = read("src/hooks/useWorkspaceTabs.js");
  assert.match(tabs, /createFramesScaffold\(/);
  assert.match(tabs, /type: isPagesTab \? "pages" : requestedType,\s*mode: requestedMode/);
  const elements = read("src/features/frames/frameElements.js");
  assert.match(elements, /name: "Frame 1"/);
  assert.equal(DEFAULT_FRAME_SIZE.width, 1280);
  assert.equal(DEFAULT_FRAME_SIZE.height, 720);
});

test("navigator is mounted for Frames tabs only and takes part in HUD auto-fade", () => {
  const app = read("src/App.jsx");
  assert.match(app, /getWorkspaceTabMode\(canvasTabs\.find\(\(tab\) => tab\.id === activeCanvasId\)\) === "frames" && \(\s*<FrameNavigator/);
  assert.equal((app.match(/<FrameNavigator/g) || []).length, 1);
  assert.match(read("src/styles/compact-hud.css"), /\.sk-hud-dock, \.sk-zen-ai-capsule, \.sk-frame-nav/);
  assert.match(read("src/features/hud/hudAutoFade.js"), /"\.sk-frame-nav"/);
});

test("navigator exposes prev / picker / next / + Frame / Present", () => {
  const nav = read("src/features/frames/FrameNavigator.jsx");
  for (const label of ['aria-label="Previous frame"', 'aria-label="Next frame"', "<span>Frame</span>", "<span>Present</span>", 'aria-haspopup="listbox"']) {
    assert.ok(nav.includes(label), `missing ${label}`);
  }
});
