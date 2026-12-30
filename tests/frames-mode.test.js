import { iconKind } from "../src/features/workspace/kindIcons.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CAMERA_DURATION_MS, DEFAULT_FRAME_SIZE, FRAME_BACKDROP, FRAME_FIT_FACTOR, FRAME_GAP, FRAME_GRID_SIZE,
  easeInOutCubic, formatFrameCounter, getBoardFrames, getCurrentFrameIndex, showsEveryFrame, getFrameBackdrop,
  getFrameLabel, getFrameScreenRect, getFrameViewport, getViewportCenter, interpolateViewport, isFramesTab,
  nextFrameName, nextFrameOrder, planNewFramePlacement,
} from "../src/features/frames/frameModel.js";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const frame = (id, x, y, extra = {}) => ({ id, type: "frame", x, y, width: 960, height: 560, ...extra });

test("board frames follow explicit order, then reading order; deleted frames are excluded", () => {
  const frames = getBoardFrames([
    frame("c", 0, 0),
    frame("b", 2000, 0, { customData: { frameOrder: 2 } }),
    frame("a", 4000, 0, { customData: { frameOrder: 1 } }),
    frame("row2", 0, 900),
    frame("gone", 0, 0, { isDeleted: true }),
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

test("frames are default-sized 960x560 and placed in one row at y = 0 with a 400px gap", () => {
  assert.deepEqual({ ...DEFAULT_FRAME_SIZE }, { width: 960, height: 560 });
  assert.equal(FRAME_GAP, 400);
  assert.deepEqual(planNewFramePlacement([]), { x: 0, y: 0, width: 960, height: 560 });
  const first = frame("a", 0, 0);
  assert.deepEqual(planNewFramePlacement([first]), { x: 960 + 400, y: 0, width: 960, height: 560 });
  // nextFrame.x = lastFrame.x + lastFrame.width + 400, even when the last frame was moved or resized.
  const last = frame("b", 1360, 75, { width: 800, height: 450 });
  assert.deepEqual(planNewFramePlacement([first, last]), { x: 1360 + 800 + 400, y: 0, width: 960, height: 560 });
});

test("a focused frame never shows its neighbour, on common window shapes", () => {
  const [a, b] = [frame("a", 0, 0), frame("b", 960 + FRAME_GAP, 0)];
  for (const [width, height] of [[1280, 720], [1440, 900], [1920, 1080], [2560, 1080], [2560, 1440], [800, 900]]) {
    const size = { width, height };
    const view = getFrameViewport(a, size, { maxZoom: 2, neighbourGap: FRAME_GAP });
    const rightEdgeScene = width / view.zoom - view.scrollX; // scene x at the right of the viewport
    assert.ok(rightEdgeScene < b.x, `${width}x${height}: viewport reaches ${rightEdgeScene}, neighbour starts at ${b.x}`);
    assert.ok(960 * view.zoom <= width + 1e-6 && 560 * view.zoom <= height + 1e-6, `${width}x${height}: frame stays fully visible`);
  }
  // Without the gap rule a 1920x1080 window at 100% would have shown the neighbour.
  const naive = getFrameViewport(a, { width: 1920, height: 1080 }, { maxZoom: 1 });
  assert.ok(1920 / naive.zoom - naive.scrollX > b.x);
});

test("camera easing is an ease-in-out cubic with fixed endpoints", () => {
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(1), 1);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.ok(easeInOutCubic(0.25) < 0.25 && easeInOutCubic(0.75) > 0.75); // slow in, slow out
  assert.equal(easeInOutCubic(-3), 0);
  assert.equal(easeInOutCubic(9), 1);
  assert.ok(CAMERA_DURATION_MS > 0);
});

test("interpolated viewports start and end exactly on the endpoints and glide horizontally", () => {
  const size = { width: 1440, height: 900 };
  const a = getFrameViewport(frame("a", 0, 0), size, { maxZoom: 1 });
  const b = getFrameViewport(frame("b", 1360, 0), size, { maxZoom: 1 });
  const at = (t) => interpolateViewport(a, b, t, size);
  for (const key of ["zoom", "scrollX", "scrollY"]) {
    assert.ok(Math.abs(at(0)[key] - a[key]) < 1e-9, `start ${key}`);
    assert.ok(Math.abs(at(1)[key] - b[key]) < 1e-9, `end ${key}`);
  }
  // Same zoom + same row: the centre moves only along x, and never backwards.
  let previous = -Infinity;
  for (let i = 0; i <= 10; i += 1) {
    const centre = getViewportCenter(at(i / 10), size);
    assert.ok(Math.abs(centre.y - 280) < 1e-6, "stays on the row");
    assert.ok(centre.x >= previous - 1e-9, "monotonic");
    previous = centre.x;
  }
});

test("current frame is the one under the viewport centre, else the nearest", () => {
  const frames = [frame("a", 0, 0), frame("b", 1400, 0)];
  const view = (scrollX) => ({ width: 1000, height: 800, zoom: { value: 1 }, scrollX, scrollY: 0 });
  assert.equal(getCurrentFrameIndex(frames, view(0)), 0);        // centre x=500 -> frame a
  assert.equal(getCurrentFrameIndex(frames, view(-1500)), 1);    // centre x=2000 -> frame b
  assert.equal(getCurrentFrameIndex(frames, view(-1300)), 1);    // between frames: nearest is b
  assert.equal(getCurrentFrameIndex([], view(0)), -1);
  // Presenting starts at the first slide when none of them stands out.
  const whole = { width: 1000, height: 1000, scrollX: 50, scrollY: 50, zoom: { value: 0.1 } };
  assert.equal(showsEveryFrame(frames, whole), true);
  assert.equal(showsEveryFrame(frames, { ...whole, scrollX: -1 }), false, "one is cut off");
  assert.equal(showsEveryFrame(frames, view(0)), false);
  assert.equal(showsEveryFrame(frames.slice(0, 1), whole), false);
});

test("frame viewport centres the frame and never exceeds the viewport fit", () => {
  const f = frame("a", 300, 200);
  const size = { width: 1440, height: 900 };
  const v = getFrameViewport(f, size);
  assert.ok(v.zoom <= (1440 * FRAME_FIT_FACTOR) / 960 + 1e-9);
  assert.ok(Math.abs((f.x + f.width / 2 + v.scrollX) * v.zoom - size.width / 2) < 1e-6);
  assert.ok(Math.abs((f.y + f.height / 2 + v.scrollY) * v.zoom - size.height / 2) < 1e-6);
  assert.equal(getFrameViewport(f, size, { maxZoom: 0.2 }).zoom, 0.2);
  assert.equal(getFrameViewport(f, { width: 0, height: 0 }), null);
});

test("screen rect maps scene coordinates through scroll, zoom and canvas offset", () => {
  const rect = getFrameScreenRect(frame("a", 100, 50), { zoom: { value: 0.5 }, scrollX: 20, scrollY: -10, offsetLeft: 8, offsetTop: 4 });
  assert.deepEqual(rect, { left: 8 + 120 * 0.5, top: 4 + 40 * 0.5, width: 480, height: 280 });
});

test("frames tab detection", () => {
  assert.ok(isFramesTab({ type: "frames" }));
  assert.ok(isFramesTab({ mode: "frames" }));
  assert.ok(!isFramesTab({ type: "canvas", mode: "infinity" }));
});

test("New Canvas menu has no Storyboards: any canvas has slides", () => {
  const tabs = read("src/components/app/CanvasTabs.jsx");
  const options = tabs.slice(tabs.indexOf("const NEW_CANVAS_OPTIONS"), tabs.indexOf("];", tabs.indexOf("const NEW_CANVAS_OPTIONS")));
  const modes = [...options.matchAll(/mode: "([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(modes, ["infinity", "thinking", "system-design", "network", "todo", "markdown"]);
});

test("a stored frames tab keeps its mode and shows the Infinity icon", () => {
  const icon = read("src/features/workspace/WorkspaceModeIcon.jsx");
  assert.equal(iconKind("frames"), "canvas");
  assert.match(icon, /tab\?\.type === "frames" \|\| tab\?\.mode === "frames"\) return "frames"/);
});

test("new Frames tab is created with Frame 1 (960x560) scaffold and persisted type/mode", () => {
  const tabs = read("src/hooks/useWorkspaceTabs.js");
  assert.match(tabs, /createFramesScaffold\(/);
  assert.match(tabs, /type: requestedType,\s*mode: requestedMode/);
  const elements = read("src/features/frames/frameElements.js");
  assert.match(elements, /name: "Frame 1"/);
  assert.equal(DEFAULT_FRAME_SIZE.width, 960);
  assert.equal(DEFAULT_FRAME_SIZE.height, 560);
  assert.match(elements, /DEFAULT_FRAME_SIZE, name: "Frame 1", order: 1/);
  assert.match(elements, /\{ x: 0, y: 0, \.\.\.DEFAULT_FRAME_SIZE/);
  assert.match(elements, /neighbourGap: FRAME_GAP/);
});

test("navigator is mounted for Storyboards and normal canvases only, and fades to 0.25 (not the shared 8%) while drawing", () => {
  const app = read("src/App.jsx");
  assert.match(app, /const canPresentFrames = frameTabMode === "frames" \|\| frameTabMode === "canvas";/);
  assert.match(app, /canPresentFrames && \(\s*<FrameNavigator key=\{frameTabMode\} storyboard=\{frameTabMode === "frames"\}/);
  assert.equal((app.match(/<FrameNavigator/g) || []).length, 1);
  assert.doesNotMatch(read("src/styles/compact-hud.css"), /sk-frame-nav/);
  assert.match(read("src/features/frames/frames.css"), /html\[data-hud-drawing="true"\] \.sk-frame-nav \{ opacity: 0\.25;/);
  assert.match(read("src/features/hud/hudAutoFade.js"), /"\.sk-frame-nav"/); // a gesture that starts on the pill never fades it
  assert.match(app, /<FrameNavigator [^>]*isDarkTheme=\{isDarkTheme\}/);
});

test("navigator exposes prev / picker / next / + Frame, and Present is on the tab", () => {
  const nav = read("src/features/frames/FrameNavigator.jsx");
  for (const label of ['aria-label="Previous frame"', 'aria-label="Next frame"', "<span>Frame</span>", 'aria-haspopup="listbox"']) {
    assert.ok(nav.includes(label), `missing ${label}`);
  }
  assert.ok(!nav.includes("<span>Present</span>"));
  assert.match(read("src/components/app/CanvasTabs.jsx"), /aria-label="Present"[\s\S]*?startPresenting\(\)/);
});

test("steel-mist palette: exact backdrops, glass surfaces and text colours; the one accent stays on + Frame", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(FRAME_BACKDROP)), {
    dark: { edit: "#0f1115", present: "#090a0d" },
    light: { edit: "#f8fafc", present: "#f1f5f9" },
  });
  assert.equal(getFrameBackdrop(true, false), "#0f1115");
  assert.equal(getFrameBackdrop(true, true), "#090a0d");
  assert.equal(getFrameBackdrop(false, false), "#f8fafc");
  assert.equal(getFrameBackdrop(false, true), "#f1f5f9");
  assert.equal(FRAME_GRID_SIZE, 28);

  const css = read("src/features/frames/frames.css");
  for (const token of [
    "rgba(22, 25, 32, 0.85)", "rgba(255, 255, 255, 0.09)", "0 12px 32px rgba(0, 0, 0, 0.45)", "blur(16px)",
    "#f1f5f9", "#94a3b8", "rgba(255, 255, 255, 0.07)", "rgba(255, 255, 255, 0.03)", "#090a0d",
    "rgba(255, 255, 255, 0.88)", "rgba(15, 23, 42, 0.09)", "#0f172a", "#64748b",
  ]) assert.ok(css.includes(token), `frames.css is missing ${token}`);

  const source = ["frames.css", "FrameNavigator.jsx", "FrameStage.jsx", "frameModel.js"].map((f) => read(`src/features/frames/${f}`)).join("\n");
  assert.doesNotMatch(source, /#(?:6d4fd0|8b6ff0|6965db)|purple|violet/i);
  // The toolbar redesign gave "+ Frame" a single indigo accent: it may tint that button and the bar's shadow, nothing else.
  assert.deepEqual([...source.matchAll(/--fn-accent: ([\d ]+);/g)].map(([, rgb]) => rgb), ["79 70 229", "129 140 248"]);
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g);
  const accented = [...rules].filter(([, , body]) => body.includes("var(--fn-accent)")).map(([, selector]) => selector.trim());
  assert.deepEqual(accented, [
    ".sk-frame-nav",
    ".sk-frame-nav .sk-frame-nav-action.is-add",
    ".sk-frame-nav button.sk-frame-nav-action.is-add:hover:not(:disabled)",
  ]);
  // No hex or rgb(a) colour whose hue sits in the purple band.
  const hues = [...source.matchAll(/#([0-9a-f]{6})\b/gi)].map(([, hex]) => {
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b); const min = Math.min(r, g, b);
    if (max - min < 0.12) return null; // neutral / slate
    const d = max - min;
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return ((h * 60) + 360) % 360;
  }).filter((h) => h !== null);
  for (const h of hues) assert.ok(h < 250 || h > 330, `purple-band hue ${h}`);
});

test("navigator is docked under the title bar and the framed view stays clear of it", () => {
  const css = read("src/features/frames/frames.css");
  const nav = css.slice(css.indexOf("\n.sk-frame-nav {", css.indexOf("Floating navigator pill")));
  assert.match(nav.slice(0, nav.indexOf("}")), /top: calc\(var\(--wco-h, 48px\) \+ 12px\);/);
  assert.match(read("src/features/frames/FrameNavigator.jsx"), /present \? presentViewport\(frame, size\) : getFrameViewport\([^;]*\.\.\.getEditInsets\(/);
});

test("present mode is a solid, grid-free slide stage that hides neighbours and frame chrome", () => {
  const css = read("src/features/frames/frames.css");
  assert.match(css, /\.app\.theme-dark \.sk-frame-mask \{ background: #090a0d; \}/);
  assert.match(css, /\.sk-frame-mask \{[^}]*background: #f1f5f9;/);
  assert.match(css, /data-frames-presenting="true"\] :is\([\s\S]*\.sketchizi-grid-spotlight, \.sk-frame-grid/);
  const stage = read("src/features/frames/FrameStage.jsx");
  assert.match(stage, /name: false, outline: false/);   // no frame label / outline on stage
  assert.match(stage, /clip: true/);                      // contents clipped to the frame
  assert.match(stage, /if \(presenting\) return null;/);  // grid + ring are unmounted
  const nav = read("src/features/frames/FrameNavigator.jsx");
  assert.match(nav, /present \? presentViewport\(frame, size\)/);
  assert.match(read("src/features/frames/frameModel.js"), /presentViewport = [^;]*factor: PRESENT_FIT_FACTOR/);
  assert.match(nav, /createCameraController/);
  assert.doesNotMatch(nav, /scrollToContent/);            // eased in-house camera, not Excalidraw's
});

test("camera honours reduced motion and yields to the user's hand", () => {
  const camera = read("src/features/frames/frameCamera.js");
  assert.match(camera, /prefers-reduced-motion: reduce/);
  assert.match(camera, /addEventListener\("pointerdown", interrupt, true\)/);
  assert.match(camera, /addEventListener\("wheel", interrupt/);
  assert.match(camera, /CaptureUpdateAction\.NEVER/);
});

test("Storyboards naming: stored type stays \"frames\"; legacy and new tab names display as Storyboard N", async () => {
  const { getTabLabel } = await import("../src/features/workspace/tabLabel.js");
  assert.equal(getTabLabel({ type: "frames", name: "Frames 3" }), "Storyboard 3");
  assert.equal(getTabLabel({ mode: "frames", name: "Storyboard 2" }), "Storyboard 2");
  assert.equal(getTabLabel({ type: "frames", name: "Launch plan" }), "Launch plan");
  assert.equal(getTabLabel({ type: "canvas", name: "Frames 1" }), "Frames 1", "only Storyboards tabs are relabelled");
  const tabs = read("src/hooks/useWorkspaceTabs.js");
  assert.match(tabs, /`Storyboard \$\{nextStoryboardNumber\}`/);
  assert.match(tabs, /\(\?:Frames\|Storyboards\?\) \(\\d\+\)/);
  assert.doesNotMatch(read("src/components/app/CanvasTabs.jsx"), /title: "Frames"/);
});
