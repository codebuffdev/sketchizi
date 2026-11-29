import test from "node:test";
import assert from "node:assert/strict";
import {
  installHudAutoFade, isCanvasPointerTarget, HUD_DRAWING_ATTRIBUTE, HUD_AUTO_FADE_STORAGE_KEY,
} from "../src/features/hud/hudAutoFade.js";

/* Minimal DOM: just enough for selector-driven target checks and event dispatch. */
function makeEnv({ modal = false, popover = false } = {}) {
  const attrs = new Map();
  const root = { setAttribute: (k, v) => attrs.set(k, v), removeAttribute: (k) => attrs.delete(k) };
  const listeners = { doc: new Map(), win: new Map() };
  const bus = (name) => ({
    addEventListener: (type, fn) => { (listeners[name].get(type) ?? listeners[name].set(type, new Set()).get(type)).add(fn); },
    removeEventListener: (type, fn) => listeners[name].get(type)?.delete(fn),
  });
  const doc = {
    documentElement: root,
    visibilityState: "visible",
    querySelector: (selector) => {
      if (selector.includes("aria-modal")) return modal ? {} : null;
      if (selector.includes("popover")) return popover ? {} : null;
      return null;
    },
    ...bus("doc"),
  };
  const win = bus("win");
  const fire = (target, type, event) => {
    for (const fn of listeners[target].get(type) ?? []) fn(event);
  };
  const el = (kind) => ({
    closest: (selector) => {
      const isCanvasQuery = selector.startsWith(".excalidraw canvas");
      if (isCanvasQuery) return kind === "canvas" ? {} : null;
      return kind === "hud" ? {} : null; // HUD selector
      return null;
    },
  });
  // A HUD element inside the Excalidraw tree matches BOTH selectors.
  const hudInsideCanvas = { closest: () => ({}) };
  return {
    doc, win, el, hudInsideCanvas, attrs, fire,
    fading: () => attrs.get(HUD_DRAWING_ATTRIBUTE) === "true",
    down: (target, extra = {}) => fire("doc", "pointerdown", { pointerId: 1, isPrimary: true, pointerType: "mouse", button: 0, clientX: 100, clientY: 100, target, ...extra }),
    move: (x, y, extra = {}) => fire("doc", "pointermove", { pointerId: 1, pointerType: "mouse", buttons: 1, clientX: x, clientY: y, ...extra }),
    up: (type = "pointerup") => fire("win", type, {}),
  };
}

const storage = (value) => ({ getItem: (k) => (k === HUD_AUTO_FADE_STORAGE_KEY ? value : null) });

test("a drag that starts on the canvas fades the HUD and pointerup restores it", () => {
  const env = makeEnv();
  const off = installHudAutoFade({ doc: env.doc, win: env.win, storage: storage(null) });
  env.down(env.el("canvas"));
  assert.equal(env.fading(), false, "press alone does not fade (plain clicks must not flicker the HUD)");
  env.move(101, 100);
  assert.equal(env.fading(), false, "sub-threshold jitter does not fade");
  env.move(130, 120);
  assert.equal(env.fading(), true);
  env.up("pointerup");
  assert.equal(env.fading(), false);
  off();
});

test("pointercancel restores the HUD immediately", () => {
  const env = makeEnv();
  installHudAutoFade({ doc: env.doc, win: env.win, storage: storage(null) });
  env.down(env.el("canvas")); env.move(150, 150);
  assert.equal(env.fading(), true);
  env.up("pointercancel");
  assert.equal(env.fading(), false);
});

test("gestures that start on a HUD control never fade the HUD", () => {
  const env = makeEnv();
  installHudAutoFade({ doc: env.doc, win: env.win, storage: storage(null) });
  env.down(env.el("hud")); env.move(200, 200);
  assert.equal(env.fading(), false);
  env.up();
  // HUD chrome nested inside the Excalidraw tree is still HUD.
  env.down(env.hudInsideCanvas); env.move(200, 200);
  assert.equal(env.fading(), false);
});

test("an open modal or popover keeps the HUD visible", () => {
  for (const flags of [{ modal: true }, { popover: true }]) {
    const env = makeEnv(flags);
    installHudAutoFade({ doc: env.doc, win: env.win, storage: storage(null) });
    env.down(env.el("canvas")); env.move(200, 200);
    assert.equal(env.fading(), false, JSON.stringify(flags));
  }
});

test("right/middle mouse buttons (pan, context menu) and non-primary pointers do not fade", () => {
  const env = makeEnv();
  installHudAutoFade({ doc: env.doc, win: env.win, storage: storage(null) });
  env.down(env.el("canvas"), { button: 2 }); env.move(200, 200);
  assert.equal(env.fading(), false);
  env.down(env.el("canvas"), { isPrimary: false }); env.move(200, 200);
  assert.equal(env.fading(), false);
});

test("a second finger (pinch zoom) cancels the fade", () => {
  const env = makeEnv();
  installHudAutoFade({ doc: env.doc, win: env.win, storage: storage(null) });
  env.down(env.el("canvas"), { pointerType: "touch" }); env.move(160, 160, { pointerType: "touch" });
  assert.equal(env.fading(), true);
  env.down(env.el("canvas"), { pointerId: 2, pointerType: "touch", isPrimary: false });
  assert.equal(env.fading(), false);
});

test("a missed pointerup (buttons === 0 on move) cannot leave the HUD stuck faded", () => {
  const env = makeEnv();
  installHudAutoFade({ doc: env.doc, win: env.win, storage: storage(null) });
  env.down(env.el("canvas")); env.move(160, 160);
  assert.equal(env.fading(), true);
  env.move(170, 170, { buttons: 0 });
  assert.equal(env.fading(), false);
});

test("window blur and a hidden tab clear the faded state", () => {
  const env = makeEnv();
  installHudAutoFade({ doc: env.doc, win: env.win, storage: storage(null) });
  env.down(env.el("canvas")); env.move(160, 160);
  env.fire("win", "blur", {});
  assert.equal(env.fading(), false);
  env.down(env.el("canvas")); env.move(160, 160);
  env.doc.visibilityState = "hidden";
  env.fire("doc", "visibilitychange", {});
  assert.equal(env.fading(), false);
});

test("auto-fade is on by default and can be turned off via storage", () => {
  const off = makeEnv();
  installHudAutoFade({ doc: off.doc, win: off.win, storage: storage("off") });
  off.down(off.el("canvas")); off.move(200, 200);
  assert.equal(off.fading(), false);
  const blocked = makeEnv();
  installHudAutoFade({ doc: blocked.doc, win: blocked.win, storage: { getItem() { throw new Error("blocked"); } } });
  blocked.down(blocked.el("canvas")); blocked.move(200, 200);
  assert.equal(blocked.fading(), true, "blocked storage falls back to the default (on)");
});

test("uninstall removes listeners and clears any faded state", () => {
  const env = makeEnv();
  const uninstall = installHudAutoFade({ doc: env.doc, win: env.win, storage: storage(null) });
  env.down(env.el("canvas")); env.move(160, 160);
  uninstall();
  assert.equal(env.fading(), false);
  env.down(env.el("canvas")); env.move(200, 200);
  assert.equal(env.fading(), false);
});

test("isCanvasPointerTarget rejects null and non-elements", () => {
  assert.equal(isCanvasPointerTarget(null, null), false);
  assert.equal(isCanvasPointerTarget({}, null), false);
});
