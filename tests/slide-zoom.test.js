import test from "node:test";
import assert from "node:assert/strict";
import { SLIDE_MAX_ZOOM, fullSlide, isFull, moveSlide, rectOfView, viewOfRect, zoomSlide } from "../src/features/frames/slideZoom.js";

const frame = { id: "f", x: 300, y: -200, width: 400, height: 200 };
const size = { width: 1000, height: 800 };
const full = fullSlide(frame, size);
const slide = { frame, full, size };
const near = (a, b) => Object.keys(b).forEach((key) => assert.ok(Math.abs(a[key] - b[key]) < 0.01, `${key}: ${a[key]} is not ${b[key]}`));

test("the full slide is in the middle, and a place on the screen and a camera say the same", () => {
  near(full, { left: 40, top: 170, width: 920, height: 460 });
  near(rectOfView(frame, viewOfRect(frame, full)), full);
});

test("zooming keeps what is under the pointer in its place", () => {
  const point = { x: 500, y: 420 };
  const closer = zoomSlide(full, 3, point, slide);
  near(closer, { width: 2760 });
  near({ at: (point.x - closer.left) / closer.width }, { at: (point.x - full.left) / full.width });
  near({ at: (point.y - closer.top) / closer.height }, { at: (point.y - full.top) / full.height });
});

test("it stops at the closest look and at the full slide", () => {
  assert.equal(zoomSlide(full, 1000, { x: 0, y: 0 }, slide).width, full.width * SLIDE_MAX_ZOOM);
  const back = zoomSlide(zoomSlide(full, 4, { x: 900, y: 200 }, slide), 0, { x: 10, y: 10 }, slide);
  near(back, full);
  assert.equal(isFull(back, full), true);
  assert.equal(isFull(zoomSlide(full, 1.1, { x: 500, y: 400 }, slide), full), false);
});

test("a slide that is moved never leaves the screen", () => {
  const closer = zoomSlide(full, 2, { x: 500, y: 400 }, slide);
  assert.equal(moveSlide(closer, 5000, 0, slide).left, full.left);
  const end = moveSlide(closer, -5000, -5000, slide);
  near({ right: end.left + end.width }, { right: size.width - full.left });
  assert.ok(end.top + end.height >= size.height / 2);
});
