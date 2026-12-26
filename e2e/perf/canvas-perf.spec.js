// Canvas performance harness (opt-in: PERF=1). Drives the real app in Chrome with CPU throttling and measures
// what a user feels: frame intervals, pointer-event-to-frame latency, long tasks and time spent per input event.
//   PERF=1 PERF_URL=http://localhost:4173 PERF_OUT=/tmp/out.json npx playwright test e2e/perf/canvas-perf.spec.js
import { test } from "@playwright/test";
import fs from "node:fs";

const RUN = process.env.PERF === "1";
const OUT = process.env.PERF_OUT || "/tmp/perf/result.json";
const THROTTLE = Number(process.env.PERF_THROTTLE || 4);
const ONLY = process.env.PERF_ONLY ? new RegExp(process.env.PERF_ONLY) : null;
const SCENES = {
  empty: null,
  medium: process.env.PERF_SCENE_MEDIUM || "/tmp/perf/scene-medium.json",
  large: process.env.PERF_SCENE_LARGE || "/tmp/perf/scene-large.json",
};

test.skip(!RUN, "performance harness runs only with PERF=1");
test.use({ baseURL: process.env.PERF_URL || "http://localhost:4173", viewport: { width: 1440, height: 900 } });

const instrument = () => {
  const perf = { on: false, frames: [], moves: [], longtasks: [] };
  window.__perf = perf;
  const loop = (t) => { if (perf.on) perf.frames.push(t); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  const onMove = (e) => {
    if (!perf.on) return;
    let coalesced = 1;
    try { coalesced = e.getCoalescedEvents?.().length || 1; } catch {}
    perf.moves.push({ ts: e.timeStamp, coalesced });
  };
  window.addEventListener("pointermove", onMove, { capture: true, passive: true });
  window.addEventListener("wheel", (e) => { if (perf.on) perf.moves.push({ ts: e.timeStamp, coalesced: 1 }); }, { capture: true, passive: true });
  try {
    new PerformanceObserver((list) => {
      if (!perf.on) return;
      for (const entry of list.getEntries()) perf.longtasks.push(entry.duration);
    }).observe({ type: "longtask", buffered: false });
  } catch {}
};

async function app(page) {
  return page.evaluate(() => {
    if (window.__skApp) return true;
    const el = document.querySelector(".excalidraw");
    const key = el && Object.keys(el).find((k) => k.startsWith("__reactFiber"));
    let fiber = key ? el[key] : null;
    while (fiber) { const n = fiber.stateNode; if (n && n.scene && n.state?.zoom) { window.__skApp = n; return true; } fiber = fiber.return; }
    return false;
  });
}

async function openCanvas(page) {
  await page.addInitScript(instrument);
  await page.goto("/");
  const chooser = page.locator(".startup-canvas-options .startup-canvas-option").first();
  if (await chooser.isVisible({ timeout: 5000 }).catch(() => false)) await chooser.click();
  await page.locator(".excalidraw").first().waitFor({ timeout: 30_000 });
  await page.waitForFunction(() => document.querySelector("canvas.excalidraw__canvas.interactive"));
  await page.waitForTimeout(800);
  await app(page);
}

async function loadScene(page, name) {
  const file = SCENES[name];
  const elements = file ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
  await page.evaluate((els) => {
    const a = window.__skApp;
    a.updateScene({ elements: els, appState: { scrollX: 0, scrollY: 0, zoom: { value: 1 } }, captureUpdate: "NEVER" });
  }, elements);
  await page.waitForTimeout(1500);
}

async function setTool(page, type) {
  await page.evaluate((t) => { window.__skApp.setActiveTool({ type: t }); window.__skApp.setState({ selectedElementIds: {} }); }, type);
  await page.waitForTimeout(200);
}

const strokePath = (n, cx = 720, cy = 450) => Array.from({ length: n }, (_, i) => {
  const t = i / n;
  return { x: cx + Math.cos(t * Math.PI * 10) * (120 + 220 * t), y: cy + Math.sin(t * Math.PI * 10) * (80 + 150 * t), p: 0.3 + 0.5 * Math.abs(Math.sin(t * 20)) };
});

async function measure(page, cdp, run) {
  await page.evaluate(() => { const p = window.__perf; p.frames.length = 0; p.moves.length = 0; p.longtasks.length = 0; p.on = true; });
  const t0 = Date.now();
  const extra = await run();
  const wallMs = Date.now() - t0;
  await page.waitForTimeout(600); // let the commit / settle frames land
  const raw = await page.evaluate(() => { const p = window.__perf; p.on = false; return { frames: [...p.frames], moves: [...p.moves], longtasks: [...p.longtasks] }; });
  const intervals = raw.frames.slice(1).map((t, i) => t - raw.frames[i]);
  // Latency: for each frame, how long the oldest unpainted input waited.
  const lat = []; let m = 0;
  for (const f of raw.frames) {
    let oldest = null;
    while (m < raw.moves.length && raw.moves[m].ts <= f) { if (oldest === null) oldest = raw.moves[m].ts; m++; }
    if (oldest !== null) lat.push(f - oldest);
  }
  const pct = (arr, q) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
  return {
    events: raw.moves.length,
    wallMs,
    msPerEvent: +(wallMs / Math.max(1, raw.moves.length)).toFixed(2),
    frames: raw.frames.length,
    frameP50: +pct(intervals, 0.5).toFixed(1),
    frameP95: +pct(intervals, 0.95).toFixed(1),
    frameMax: +Math.max(0, ...intervals).toFixed(1),
    slowFrames: intervals.filter((d) => d > 50).length,
    latencyP50: +pct(lat, 0.5).toFixed(1),
    latencyP95: +pct(lat, 0.95).toFixed(1),
    longTasks: raw.longtasks.length,
    longTaskMs: Math.round(raw.longtasks.reduce((a, b) => a + b, 0)),
    coalescedMax: Math.max(1, ...raw.moves.map((x) => x.coalesced)),
    ...extra,
  };
}

async function freehand(page, cdp, { points, pointerType = "mouse" }) {
  await setTool(page, "freedraw");
  const path = strokePath(points);
  return measure(page, cdp, async () => {
    const base = { button: "left", pointerType, clickCount: 1 };
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: path[0].x, y: path[0].y, force: path[0].p, ...base });
    for (const pt of path) {
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: pt.x, y: pt.y, force: pointerType === "pen" ? pt.p : undefined, buttons: 1, ...base });
    }
    const last = path[path.length - 1];
    const tUp = Date.now();
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: last.x, y: last.y, ...base });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    return { commitMs: Date.now() - tUp };
  });
}

async function dragShape(page, cdp, { create }) {
  await setTool(page, create ? "rectangle" : "selection");
  // Drag an existing shape that has bound connectors (the generated scene binds shape 0 -> 1, 2 -> 3, ...).
  const start = await page.evaluate((create) => {
    const a = window.__skApp; const s = a.state;
    if (create) return { x: 300, y: 300 };
    const shape = a.scene.getNonDeletedElements().find((e) => e.type === "rectangle" && e.boundElements?.length);
    return { x: (shape.x + shape.width / 2 + s.scrollX) * s.zoom.value + s.offsetLeft, y: (shape.y + 4 + s.scrollY) * s.zoom.value + s.offsetTop };
  }, create);
  return measure(page, cdp, async () => {
    const base = { button: "left", pointerType: "mouse", clickCount: 1 };
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: start.x, y: start.y, ...base });
    for (let i = 1; i <= 150; i++) {
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: start.x + i * 2, y: start.y + i * 1.2, buttons: 1, ...base });
    }
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: start.x + 300, y: start.y + 180, ...base });
  });
}

async function wheel(page, cdp, { zoom }) {
  await setTool(page, "selection");
  return measure(page, cdp, async () => {
    for (let i = 0; i < 60; i++) {
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 700, y: 450, deltaX: zoom ? 0 : 12, deltaY: zoom ? (i < 30 ? -20 : 20) : 25, modifiers: zoom ? 2 : 0 });
    }
  });
}

async function idle(page, cdp) {
  await setTool(page, "selection");
  return measure(page, cdp, async () => { await page.waitForTimeout(2000); });
}

const SCENARIOS = [
  ["idle 2s, empty", "empty", (p, c) => idle(p, c)],
  ["idle 2s, large", "large", (p, c) => idle(p, c)],
  ["freehand mouse short (150 pts), empty", "empty", (p, c) => freehand(p, c, { points: 150 })],
  ["freehand mouse long (1500 pts), empty", "empty", (p, c) => freehand(p, c, { points: 1500 })],
  ["freehand pen long (1500 pts), empty", "empty", (p, c) => freehand(p, c, { points: 1500, pointerType: "pen" })],
  ["freehand mouse long (1500 pts), large", "large", (p, c) => freehand(p, c, { points: 1500 })],
  ["freehand mouse long (1500 pts), large, zoom 0.4", "large", async (p, c) => {
    await p.evaluate(() => window.__skApp.updateScene({ appState: { zoom: { value: 0.4 } }, captureUpdate: "NEVER" }));
    await p.waitForTimeout(800);
    return freehand(p, c, { points: 1500 });
  }],
  ["rectangle create, large", "large", (p, c) => dragShape(p, c, { create: true })],
  ["drag shape with connectors, large", "large", (p, c) => dragShape(p, c, { create: false })],
  ["drag shape with connectors, medium", "medium", (p, c) => dragShape(p, c, { create: false })],
  ["pan (wheel), large", "large", (p, c) => wheel(p, c, { zoom: false })],
  ["zoom (ctrl+wheel), large", "large", (p, c) => wheel(p, c, { zoom: true })],
];

test("canvas performance", async ({ page }) => {
  test.setTimeout(30 * 60_000);
  const results = {};
  for (const [name, scene, run] of SCENARIOS) {
    if (ONLY && !ONLY.test(name)) continue;
    const fresh = await page.context().newPage();
    const cdp = await page.context().newCDPSession(fresh);
    await openCanvas(fresh);
    await loadScene(fresh, scene);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });
    const profile = process.env.PERF_PROFILE === "1";
    if (profile) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 200 }); await cdp.send("Profiler.start"); }
    results[name] = await run(fresh, cdp);
    if (profile) {
      const { profile: prof } = await cdp.send("Profiler.stop");
      const self = new Map(); const byId = new Map(prof.nodes.map((n) => [n.id, n]));
      const dt = prof.timeDeltas; const counts = new Map();
      prof.samples.forEach((id, i) => counts.set(id, (counts.get(id) || 0) + (dt[i] || 0)));
      for (const [id, us] of counts) {
        const n = byId.get(id); const cf = n.callFrame;
        const key = `${cf.functionName || "(anon)"} ${(cf.url || "").split("/").pop()}:${cf.lineNumber}`;
        self.set(key, (self.get(key) || 0) + us);
      }
      results[name].topSelf = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, us]) => `${(us / 1000).toFixed(0)}ms ${k}`);
      // Inclusive time per app frame (from the source map-less bundle): aggregate by short call chain.
      const parent = new Map(); for (const n of prof.nodes) for (const c of n.children || []) parent.set(c, n.id);
      const label = (n) => { const cf = n.callFrame; return `${cf.functionName || "(anon)"}@${(cf.url || "").split("/").pop()}:${cf.lineNumber}:${cf.columnNumber}`; };
      const chains = new Map();
      for (const [id, us] of counts) {
        const parts = []; let cur = id; let guard = 0;
        while (cur && guard++ < 60) { const n = byId.get(cur); if (!n) break; const cf = n.callFrame; if (cf.url && !/^\(/.test(cf.functionName)) parts.push(label(n)); cur = parent.get(cur); }
        // root-most app frames first: keep the outermost 3 app frames (the entry point) + the innermost frame
        const inner = parts[0]; const outer = parts.slice(-4).reverse();
        const key = `${outer.join(" > ")}  ...  ${inner || "(native)"}`;
        const native = byId.get(id).callFrame.functionName;
        const k2 = parts.length ? key : `(native ${native})`;
        chains.set(k2, (chains.get(k2) || 0) + us);
      }
      results[name].topChains = [...chains.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([k, us]) => `${(us / 1000).toFixed(0)}ms ${k}`);
    }
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    console.log(name, JSON.stringify(results[name]));
    await fresh.close();
  }
  fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
});
